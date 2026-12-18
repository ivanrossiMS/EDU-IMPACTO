import { NextResponse } from 'next/server'
import { requireAuth, resolveUserRole, isAdminStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { createProtectedClient } from '@/lib/server/supabaseAuthFactory'

function returnPhoto(foto: string | null, status = 200) {
  return NextResponse.json({ foto }, {
    status,
    headers: {
      'Cache-Control': foto 
        ? 'private, max-age=180, stale-while-revalidate=360' 
        : 'private, max-age=30'
    }
  })
}

async function resolveFotoValue(id: string | null, name: string | null): Promise<string | null> {
  const supabaseAdmin = getAdminClient()

  if (id) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

    // 1. Se for UUID, busca no Supabase Auth
    if (isUuid) {
      const { data, error } = await supabaseAdmin.auth.admin.getUserById(id)
      if (!error && data?.user) {
        const authFoto = data.user.user_metadata?.foto || data.user.user_metadata?.fotoUrl || null
        if (authFoto) return authFoto
      }
    }

    // 2. Busca na tabela system_users (por id, auth_id ou email)
    const sysUserFilter = isUuid
      ? `id.eq.${id},auth_id.eq.${id},email.eq.${id}`
      : `id.eq.${id},email.eq.${id}`
    const { data: sysUser } = await supabaseAdmin
      .from('system_users')
      .select('dados')
      .or(sysUserFilter)
      .maybeSingle()

    if (sysUser?.dados?.foto) {
      return sysUser.dados.foto
    }

    // 3. Se não encontrou, busca na tabela alunos (caso seja ID de aluno)
    const { data: alunoData } = await supabaseAdmin
      .from('alunos')
      .select('foto, foto_url, dados_foto:dados->>foto, dados_avatar:dados->>avatarUrl, dados_foto_url:dados->>fotoUrl')
      .eq('id', id)
      .maybeSingle()

    const resolvedAlunoFoto =
      alunoData?.foto ||
      (alunoData as any)?.foto_url ||
      (alunoData as any)?.dados_foto ||
      (alunoData as any)?.dados_avatar ||
      (alunoData as any)?.dados_foto_url ||
      null
    if (resolvedAlunoFoto) {
      return resolvedAlunoFoto
    }

    // 4. Busca na tabela responsaveis
    const { data: respData } = await supabaseAdmin
      .from('responsaveis')
      .select('dados')
      .eq('id', id)
      .maybeSingle()

    if (respData?.dados?.foto) {
      return respData.dados.foto
    }
  }

  // 5. Se foi passado name, busca na tabela system_users / alunos por nome
  if (name && typeof name === 'string' && name.trim()) {
    const trimmedName = name.trim()
    const { data: sysByName } = await supabaseAdmin
      .from('system_users')
      .select('dados')
      .ilike('nome', `%${trimmedName}%`)
      .limit(1)
      .maybeSingle()

    if (sysByName?.dados?.foto) {
      return sysByName.dados.foto
    }

    const { data: alunoByName } = await supabaseAdmin
      .from('alunos')
      .select('foto, foto_url, dados_foto:dados->>foto, dados_avatar:dados->>avatarUrl, dados_foto_url:dados->>fotoUrl')
      .ilike('nome', `%${trimmedName}%`)
      .limit(1)
      .maybeSingle()

    const resolvedByName =
      alunoByName?.foto ||
      (alunoByName as any)?.foto_url ||
      (alunoByName as any)?.dados_foto ||
      (alunoByName as any)?.dados_avatar ||
      (alunoByName as any)?.dados_foto_url ||
      null
    if (resolvedByName) {
      return resolvedByName
    }
  }

  return null
}

async function returnRawPhoto(foto: string | null): Promise<NextResponse> {
  if (!foto) {
    return new NextResponse(null, { status: 404 })
  }

  if (foto.startsWith('data:image/')) {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(foto)
    if (match) {
      const buf = Buffer.from(match[2], 'base64')
      return new NextResponse(buf, {
        status: 200,
        headers: {
          'Content-Type': match[1],
          'Cache-Control': 'private, max-age=180',
        },
      })
    }
  }

  if (/^https?:\/\//i.test(foto)) {
    try {
      const imgRes = await fetch(foto, { signal: AbortSignal.timeout(5000) })
      const ct = imgRes.headers.get('content-type') || 'image/jpeg'
      if (imgRes.ok && ct.toLowerCase().startsWith('image/')) {
        const ab = await imgRes.arrayBuffer()
        return new NextResponse(ab, {
          status: 200,
          headers: {
            'Content-Type': ct,
            'Cache-Control': 'private, max-age=180',
          },
        })
      }
    } catch {
      // fallback abaixo
    }
  }

  return new NextResponse(null, { status: 404 })
}

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const name = searchParams.get('name')
    const raw = searchParams.get('raw') === '1'

    if (!id && !name) {
      return raw ? new NextResponse(null, { status: 400 }) : returnPhoto(null, 400)
    }

    const foto = await resolveFotoValue(id, name)

    if (raw) {
      return await returnRawPhoto(foto)
    }

    // Retorna 200 com foto: null em vez de 404 para evitar loops de requisição no cliente
    return returnPhoto(foto)
  } catch (err) {
    return returnPhoto(null, 500)
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const { userId, fotoUrl } = await request.json();
    if (!userId || !fotoUrl) {
      return NextResponse.json({ error: 'Faltam parâmetros obrigatórios: userId, fotoUrl' }, { status: 400 });
    }

    const loggedUser = user;
    const roleCtx = await resolveUserRole(request);
    const isMasterAdmin = roleCtx ? isAdminStaff(roleCtx) : false;
    const isSelf = loggedUser.id === userId ||
      loggedUser.email?.toLowerCase() === String(userId).toLowerCase() ||
      loggedUser.user_metadata?.system_user_id === userId ||
      loggedUser.user_metadata?.colaborador_id === userId ||
      roleCtx?.dbUser?.id === userId ||
      roleCtx?.dbUser?.auth_id === userId;

    if (!isSelf && !isMasterAdmin) {
      return NextResponse.json({ error: 'Proibido atualizar dados de outro usuário' }, { status: 403 });
    }

    const supabaseAdmin = getAdminClient();

    // 1. Localizar registro correspondente em system_users (por id, auth_id ou email)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    const postFilter = isSelf
      ? (isUuid
          ? `id.eq.${userId},auth_id.eq.${userId},auth_id.eq.${loggedUser.id},email.eq.${loggedUser.email}`
          : `id.eq.${userId},auth_id.eq.${loggedUser.id},email.eq.${loggedUser.email}`)
      : (isUuid
          ? `id.eq.${userId},auth_id.eq.${userId}`
          : `id.eq.${userId},email.eq.${userId}`);

    const { data: currentSysUser } = await supabaseAdmin
      .from('system_users')
      .select('id, auth_id, email, dados')
      .or(postFilter)
      .maybeSingle();

    // 2. Determinar o authId correto para atualizar auth metadata
    const targetAuthId = isUuid ? userId : (currentSysUser?.auth_id || (isSelf ? loggedUser.id : null));

    if (targetAuthId) {
      const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(targetAuthId, {
        user_metadata: { foto: fotoUrl }
      });
      if (authErr) console.warn('[API user-photo POST] Auth update warning:', authErr.message);
    }

    // 3. Atualizar tabela system_users (sempre salvar em dados.foto)
    if (currentSysUser) {
      const newDados = { ...(currentSysUser.dados || {}), foto: fotoUrl };
      const { error: updateSysErr } = await supabaseAdmin
        .from('system_users')
        .update({ 
          dados: newDados,
          ...(targetAuthId && !currentSysUser.auth_id ? { auth_id: targetAuthId } : {})
        })
        .eq('id', currentSysUser.id);

      if (updateSysErr) {
        console.warn('[API user-photo POST] system_users update error:', updateSysErr.message);
      }
    }

    // 4. Se for responsável, sincroniza também em responsaveis preservando o JSONB existente
    try {
      const respFilter = isSelf && loggedUser.email
        ? `id.eq.${userId},email.eq.${loggedUser.email}`
        : `id.eq.${userId}`;
      const { data: respRows } = await supabaseAdmin
        .from('responsaveis')
        .select('id, dados')
        .or(respFilter);

      for (const resp of respRows || []) {
        const mergedRespDados = { ...(resp.dados || {}), foto: fotoUrl, avatar: fotoUrl };
        await supabaseAdmin
          .from('responsaveis')
          .update({ dados: mergedRespDados })
          .eq('id', resp.id);
      }
    } catch {}

    return NextResponse.json({ ok: true, fotoUrl });
  } catch (err: any) {
    console.error('[API user-photo POST] Error:', err);
    return NextResponse.json({ error: err.message || 'Erro interno' }, { status: 500 });
  }
}

