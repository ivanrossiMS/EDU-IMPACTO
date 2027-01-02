import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton';
import { extractAccessTokenFromCookieList, isJwtTokenExpired } from '@/lib/server/supabaseServerFactory';
import { verifyTokenWithDedup } from '@/lib/server/authGuard';
import {
  isStudentAccessBlocked,
  isResponsavelAccessBlocked,
  checkResponsavelHasActiveStudent,
} from '@/lib/server/studentStatusHelper';
import { quotePostgrestValue } from '@/lib/server/postgrestSanitize';

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: Request) {
  const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '127.0.0.1';

  const authHeader = request.headers.get('authorization');
  const hasBearer = authHeader ? authHeader.toLowerCase().startsWith('bearer ') : false;
  const bearerToken = hasBearer ? authHeader!.substring(7).trim() : null;

  const cookieStore = await cookies();
  const SAFE_SESSION_SECONDS = 31536000; // 1 ano (365 dias)
  const expiresDate = new Date(Date.now() + SAFE_SESSION_SECONDS * 1000);
  const isSessionOnly = cookieStore.get('edu_keep_connected')?.value === '0';

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cookiesToSet) {
          try { 
            cookiesToSet.forEach(({ name, value, options }) => {
              if (options?.maxAge === 0 || value === '') {
                cookieStore.set(name, '', { ...options, maxAge: 0, path: '/' })
                return
              }
              const nextOpts: any = {
                ...options,
                path: options?.path || '/',
                sameSite: options?.sameSite || 'lax',
              };
              if (isSessionOnly) {
                delete nextOpts.maxAge;
                delete nextOpts.expires;
              } else {
                nextOpts.maxAge = SAFE_SESSION_SECONDS;
                nextOpts.expires = expiresDate;
              }
              cookieStore.set(name, value, nextOpts)
            }) 
          } catch {}
        },
      },
    }
  );

  let user = null;
  let isNetworkError = false;

  if (bearerToken) {
    if (!isJwtTokenExpired(bearerToken, 0)) {
      user = await verifyTokenWithDedup(bearerToken);
    }
  } else {
    const cookieToken = extractAccessTokenFromCookieList(cookieStore.getAll());
    if (cookieToken) {
      if (!isJwtTokenExpired(cookieToken, 0)) {
        user = await verifyTokenWithDedup(cookieToken);
      }
      // Se cookieToken existe mas expirou, retorna 401 em 0ms para que o cliente
      // renove de forma centralizada (refreshSessionCentralized), evitando
      // race conditions (409 Conflict / 429) de refresh simultâneo Servidor vs Browser.
    } else {
      try {
        const res = await supabase.auth.getUser();
        if (res.error) {
          const msg = res.error.message?.toLowerCase() || '';
          const name = res.error.name || '';
          const cause = (res.error as any).cause?.message?.toLowerCase() || '';
          if (
            name === 'AuthRetryableFetchError' ||
            msg.includes('fetch failed') ||
            msg.includes('enotfound') ||
            msg.includes('load failed') ||
            msg.includes('timeout') ||
            msg.includes('econnrefused') ||
            cause.includes('enotfound') ||
            cause.includes('fetch failed')
          ) {
            isNetworkError = true;
          }
        }
        user = res.data?.user || null;
      } catch (err: any) {
        const msg = err?.message?.toLowerCase() || '';
        const name = err?.name || '';
        const cause = err?.cause?.message?.toLowerCase() || '';
        if (
          name === 'AuthRetryableFetchError' ||
          msg.includes('fetch failed') ||
          msg.includes('enotfound') ||
          msg.includes('load failed') ||
          msg.includes('timeout') ||
          msg.includes('econnrefused') ||
          cause.includes('enotfound') ||
          cause.includes('fetch failed')
        ) {
          isNetworkError = true;
        }
      }
    }
  }

  const NO_CACHE_HEADERS = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    'Pragma': 'no-cache',
  };

  if (!user) {
    if (isNetworkError) {
      return NextResponse.json(
        { error: 'Serviço de autenticação temporariamente indisponível (falha de rede/DNS)', isNetworkError: true },
        { status: 503, headers: NO_CACHE_HEADERS }
      );
    }
    return NextResponse.json({ error: 'Unauthorized', ip }, { status: 401, headers: NO_CACHE_HEADERS });
  }

  // Fetch latest profile data in parallel: check system_users, responsaveis, and alunos
  const supabaseAdmin = getAdminClient();
  const cleanUserEmail = (user.email || '').trim().toLowerCase();
  const isVirtualStudentEmail = cleanUserEmail.endsWith('@impactoedu.local');

  const fetchDbUser = async () => {
    try {
      const { data } = await supabaseAdmin
        .from('system_users')
        .select('*')
        .or(`id.eq.${quotePostgrestValue(user.id)},auth_id.eq.${quotePostgrestValue(user.id)}${user.email ? `,email.eq.${quotePostgrestValue(user.email)}` : ''}`)
        .maybeSingle();
      if (data && (isVirtualStudentEmail || !data.email || String(data.email).trim().toLowerCase() === cleanUserEmail)) {
        return data;
      }
    } catch (e) {
      if (user.email) {
        const { data } = await supabaseAdmin
          .from('system_users')
          .select('*')
          .ilike('email', user.email)
          .maybeSingle();
        return data;
      }
    }
    return null;
  };

  const fetchDbResp = async (extraRespId?: string): Promise<any> => {
    const targetRespId = extraRespId || user.app_metadata?.responsavel_id;
    try {
      const respConds: string[] = [`auth_id.eq."${String(user.id).replace(/"/g, '')}"`, `id.eq."${String(user.id).replace(/"/g, '')}"`];
      if (targetRespId) respConds.push(`id.eq."${String(targetRespId).replace(/"/g, '')}"`);
      if (user.email) respConds.push(`email.ilike."${user.email.trim().replace(/"/g, '')}"`);
      if (respConds.length > 0) {
        const { data } = await supabaseAdmin
          .from('responsaveis')
          .select('id, auth_id, nome, email, dados')
          .or(respConds.join(','))
          .limit(5);
        const rows = Array.isArray(data) ? data : [];
        return (
          rows.find((r: any) => String(r.auth_id || '').trim() === String(user.id).trim() || String(r.id).trim() === String(user.id).trim()) ||
          rows.find((r: any) => String(r.email || '').trim().toLowerCase() === cleanUserEmail) ||
          rows.find((r: any) => !r.email && targetRespId && String(r.id) === String(targetRespId)) ||
          null
        );
      }
    } catch (e) {}
    return null;
  };

  const fetchDbAluno = async (extraAlunoId?: string): Promise<any> => {
    const targetAlunoId = extraAlunoId || user.app_metadata?.aluno_id;
    try {
      const alunoConds: string[] = [`id.eq."${String(user.id).replace(/"/g, '')}"`, `dados->>auth_id.eq."${String(user.id).replace(/"/g, '')}"`];
      if (targetAlunoId) alunoConds.push(`id.eq."${String(targetAlunoId).replace(/"/g, '')}"`);
      if (user.email && !isVirtualStudentEmail) alunoConds.push(`email.ilike."${user.email.trim().replace(/"/g, '')}"`);
      if (alunoConds.length > 0) {
        const { data } = await supabaseAdmin
          .from('alunos')
          .select('id, nome, email, status, foto, dados')
          .or(alunoConds.join(','))
          .limit(5);
        const rows = Array.isArray(data) ? data : [];
        return (
          rows.find((a: any) => {
            const aEmail = String(a.email || a.dados?.email || '').trim().toLowerCase();
            return isVirtualStudentEmail
              ? String(a.id) === String(targetAlunoId)
              : String(a.id) === String(user.id) || String(a.dados?.auth_id || '') === String(user.id) || aEmail === cleanUserEmail || (!aEmail && targetAlunoId && String(a.id) === String(targetAlunoId));
          }) || null
        );
      }
    } catch (e) {}
    return null;
  };

  let [dbUser, dbResp, dbAluno] = await Promise.all([
    fetchDbUser(),
    fetchDbResp(),
    fetchDbAluno()
  ]);

  if (dbUser?.dados?.responsavel_id && !dbResp && dbUser.dados.responsavel_id !== user.app_metadata?.responsavel_id) {
    dbResp = await fetchDbResp(dbUser.dados.responsavel_id);
  }
  if (dbUser?.dados?.aluno_id && !dbAluno && dbUser.dados.aluno_id !== user.app_metadata?.aluno_id) {
    dbAluno = await fetchDbAluno(dbUser.dados.aluno_id);
  }

  // Bloqueia acesso se o registro estiver inativo (colaborador inativo, aluno inativo ou responsável sem alunos ativos)
  if (dbUser && String(dbUser.status || '').trim().toLowerCase() === 'inativo') {
    dbUser = null;
  }
  if (dbAluno && isStudentAccessBlocked(dbAluno)) {
    dbAluno = null;
  }
  if (dbResp) {
    if (isResponsavelAccessBlocked(dbResp)) {
      dbResp = null;
    } else {
      const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(dbResp.id), {
        requireFinOrPed: true,
        supabaseClient: supabaseAdmin,
      });
      if (!hasActiveStudent) {
        dbResp = null;
      }
    }
  }

  if (!dbUser && !dbResp && !dbAluno) {
    await supabase.auth.signOut().catch(() => {});
    return NextResponse.json(
      { error: 'Acesso bloqueado: Usuário ou matrícula inativa.', code: 'account_inactive', ip },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  // Combine top-level auth data (id, email) with user_metadata and database fields
  const hasStaffRole = Boolean(dbUser && (dbUser.perfil || dbUser.cargo) && String(dbUser.status || 'ativo').trim().toLowerCase() !== 'inativo');
  const ownAluno = (!hasStaffRole && !dbResp) ? dbAluno : null;
  const hasFamilyRole = Boolean(dbResp || ownAluno);
  const isDualRole = Boolean(hasStaffRole && Boolean(dbResp));

  // Resolve user photo: colaborador/responsável nunca deve herdar foto do aluno por e-mail compartilhado
  const rawMetaPhoto = user.user_metadata?.foto || user.user_metadata?.fotoUrl || null;
  const studentPhotosToExclude = new Set(
    (hasStaffRole || dbResp)
      ? [dbAluno?.foto, dbAluno?.dados?.foto].filter(Boolean).map(String)
      : []
  );
  const safeMetaPhoto = rawMetaPhoto && !studentPhotosToExclude.has(String(rawMetaPhoto))
    ? rawMetaPhoto
    : null;

  const resolvedPhoto = hasStaffRole
    ? (dbUser?.dados?.foto || dbUser?.foto || dbResp?.foto || dbResp?.dados?.foto || safeMetaPhoto || null)
    : dbResp
      ? (dbResp?.foto || dbResp?.dados?.foto || safeMetaPhoto || null)
      : (ownAluno?.foto || ownAluno?.dados?.foto || rawMetaPhoto || null);

  // Auto-sync between user_metadata and database tables (only short/hosted URLs to prevent JWT overflow)
  const isShortUrl = Boolean(resolvedPhoto && !resolvedPhoto.startsWith('data:') && resolvedPhoto.length <= 500);
  const currentMetaFoto = user.user_metadata?.foto || null;
  const pollutedMetaFoto = Boolean(currentMetaFoto && studentPhotosToExclude.has(String(currentMetaFoto)));

  if (isShortUrl && (!currentMetaFoto || pollutedMetaFoto)) {
    void supabaseAdmin.auth.admin
      .updateUserById(user.id, { user_metadata: { ...(user.user_metadata || {}), foto: resolvedPhoto } })
      .catch(() => {});
  } else if (
    pollutedMetaFoto ||
    (currentMetaFoto && (currentMetaFoto.startsWith('data:') || currentMetaFoto.length > 500))
  ) {
    // Purge bloated base64 or student-polluted photo from auth user metadata
    void supabaseAdmin.auth.admin
      .updateUserById(user.id, { user_metadata: { ...(user.user_metadata || {}), foto: null } })
      .catch(() => {});
  }

  if (dbUser && resolvedPhoto && !studentPhotosToExclude.has(String(resolvedPhoto))) {
    if (dbUser.dados?.foto !== resolvedPhoto) {
      const updatedDados = { ...(dbUser.dados || {}), foto: resolvedPhoto };
      void (async () => {
        try {
          await supabaseAdmin
            .from('system_users')
            .update({ 
              dados: updatedDados,
              ...(dbUser.auth_id ? {} : { auth_id: user.id })
            })
            .eq('id', dbUser.id);
        } catch (err: any) {
          console.warn('[Auth /me auto-sync photo to db]', err?.message);
        }
      })();
    }
  }

  const effectivePerfil = hasStaffRole && dbUser?.perfil
    ? dbUser.perfil
    : (dbResp || ownAluno ? 'Família' : (user.user_metadata?.perfil || 'Família'));
  const effectiveCargo = hasStaffRole && dbUser?.cargo
    ? dbUser.cargo
    : (dbResp ? 'Responsável' : (ownAluno ? 'Aluno' : (user.user_metadata?.cargo || 'Responsável')));

  const userData = {
    ...user.user_metadata,
    id: user.id,
    email: user.email,
    nome: dbResp?.nome || ownAluno?.nome || dbUser?.nome || user.user_metadata?.nome || user.email?.split('@')[0],
    foto: resolvedPhoto,
    perfil: effectivePerfil,
    cargo: effectiveCargo,
    status: hasStaffRole ? (dbUser?.status || 'ativo') : (ownAluno?.status ? ownAluno.status : 'ativo'),
    colaborador_id: hasStaffRole && dbUser?.id ? dbUser.id : '',
    system_user_id: hasStaffRole && dbUser?.id ? dbUser.id : '',
    hasDualRole: isDualRole,
    responsavel_id: dbResp?.id || '',
    aluno_id: ownAluno?.id || '',
  };

  // Corrige app_metadata e user_metadata no Supabase Auth sempre que houver dessincronização (ex: colaborador inativado)
  const expectedRoleType = hasStaffRole ? 'staff' : (ownAluno && !dbResp ? 'aluno' : 'responsavel');
  const expectedSysId = hasStaffRole && dbUser?.id ? dbUser.id : null;
  const expectedAlunoId = ownAluno?.id || null;
  const currentMeta = user.user_metadata || {};
  const currentAppMeta = user.app_metadata || {};
  const metadataOutOfSync =
    currentMeta.hasDualRole !== isDualRole ||
    currentMeta.perfil !== effectivePerfil ||
    currentMeta.cargo !== effectiveCargo ||
    (currentMeta.colaborador_id || null) !== expectedSysId ||
    (currentMeta.system_user_id || null) !== expectedSysId ||
    (currentMeta.aluno_id || null) !== expectedAlunoId ||
    currentAppMeta.role_type !== expectedRoleType ||
    currentAppMeta.perfil !== effectivePerfil ||
    currentAppMeta.cargo !== effectiveCargo ||
    (currentAppMeta.system_user_id || null) !== expectedSysId ||
    (currentAppMeta.colaborador_id || null) !== expectedSysId ||
    (currentAppMeta.aluno_id || null) !== expectedAlunoId;

  if (metadataOutOfSync) {
    void supabaseAdmin.auth.admin
      .updateUserById(user.id, {
        app_metadata: {
          ...currentAppMeta,
          role_type: expectedRoleType,
          perfil: effectivePerfil,
          cargo: effectiveCargo,
          system_user_id: expectedSysId,
          colaborador_id: expectedSysId,
          ...(dbResp?.id ? { responsavel_id: dbResp.id } : {}),
          aluno_id: expectedAlunoId,
        },
        user_metadata: {
          ...currentMeta,
          perfil: effectivePerfil,
          cargo: effectiveCargo,
          colaborador_id: expectedSysId,
          system_user_id: expectedSysId,
          hasDualRole: isDualRole,
          ...(dbResp?.id ? { responsavel_id: dbResp.id } : {}),
          aluno_id: expectedAlunoId,
        },
      })
      .catch(() => {});
  }

  return NextResponse.json({ user: userData, ip }, {
    headers: NO_CACHE_HEADERS
  });
}

