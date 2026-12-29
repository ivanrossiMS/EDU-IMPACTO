import { NextResponse, after } from 'next/server'
import { createProtectedClient } from '@/lib/server/supabaseServerFactory'
import { supabaseServer } from '@/lib/supabaseServer'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getLoggedUserAccessStartDate } from '@/lib/server/visibility'
import { requireStaff, resolveUserRole } from '@/lib/server/authGuard'
import { sendAgendaPushNotification, getComentariosComunicadosConfig } from '@/lib/server/agendaNotifications'
import { getResponsavelIdsForTargets, getStudentTargetsForComunicados, checkResponsavelRelationship, cleanEntityPrefix } from '@/lib/server/notificationHelper'
import { deleteStorageFilesByUrls } from '@/lib/upload/storageServer'
import { isAlunoCursandoTurma, getAlunoTodasTurmasEGruposComHistorico, getAlunoVinculosComPeriodo, canStudentReceiveTurmaContent, canStudentViewComunicado, resolveTurmaForGrupo } from '@/lib/studentTurmaUtils'
import { formatFriendlyStudentName } from '@/lib/studentNameHelper'
import { getCachedTurmasAndGrupos, getCachedEquipes, getCachedSystemUsers } from '@/lib/server/turmasGruposCache'
import { sanitizeAutorizacaoForViewer } from '@/lib/autorizacoes/autorizacaoUtils'
import { sanitizeEnqueteForViewer } from '@/lib/enquetes/enqueteUtils'
import { recordFeedDeliveries } from '@/lib/server/comunicadoDeliveryService'
import {
  normalizeCurtidasList,
  mergeCurtidasLists,
  buildCandidateViewerIds,
  isCurtidaFromViewer,
} from '@/lib/comunicadosCurtidasUtils'
export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 60

// Cache de resolução de relatórios individuais associados a relatórios consolidados (TTL 30 min)
const colabToStuIdsCache = new Map<string, { stuIds: string[]; timestamp: number }>();

// Cache de system_users por id/email (TTL 60s)
const sysUsersCache = new Map<string, { users: any[]; timestamp: number }>();

// Cache de autores/cargos de comunicados (TTL 60s) para evitar varredura repetida da tabela
let autoresCache: { authors: string[]; roles: string[]; timestamp: number } | null = null;

function normalizeText(str?: string | null): string {
  if (!str) return '';
  return str
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function stripInlineBase64FromAnexos(anexos: any[]): any[] {
  if (!Array.isArray(anexos) || anexos.length === 0) return [];
  return anexos.map((item) => {
    if (typeof item !== 'string' || !item.includes('payload:') || !item.includes('data:image')) {
      return item;
    }
    try {
      const parts = item.split('|');
      const pIdx = parts.findIndex((p) => p.startsWith('payload:'));
      if (pIdx === -1) return item;
      const parsed = JSON.parse(parts[pIdx].substring(8));
      if (parsed?.studentInfo?.avatarUrl && String(parsed.studentInfo.avatarUrl).startsWith('data:')) {
        parsed.studentInfo.avatarUrl = null;
        parts[pIdx] = `payload:${JSON.stringify(parsed)}`;
        return parts.join('|');
      }
    } catch {}
    return item;
  });
}

function normalizeRow(row: any) {
  const merged = { ...row, ...(row.dados || {}) }
  // Ensure critical fields are always safe types
  merged.leituras = merged.leituras && typeof merged.leituras === 'object' && !Array.isArray(merged.leituras) ? merged.leituras : {}
  merged.ciencias = merged.ciencias && typeof merged.ciencias === 'object' && !Array.isArray(merged.ciencias) ? merged.ciencias : {}
  merged.curtidas = normalizeCurtidasList(merged.curtidas)
  merged.curtidas_count = merged.curtidas.length
  merged.turmas = Array.isArray(merged.turmas) ? merged.turmas : []
  merged.alunosIds = Array.isArray(merged.alunosIds) ? merged.alunosIds : []
  merged.status = merged.status || 'enviado'
  merged.prioridade = merged.prioridade || 'normal'
  merged.fixado = Boolean(merged.fixado)
  merged.exigeCiencia = Boolean(merged.exigeCiencia)
  merged.permiteResposta = Boolean(merged.permiteResposta)
  merged.anexos = stripInlineBase64FromAnexos(Array.isArray(merged.anexos) ? merged.anexos : [])
  if (merged.dados && Array.isArray(merged.dados.anexos)) {
    merged.dados = { ...merged.dados, anexos: merged.anexos }
  }
  merged.enquete = merged.enquete || row.dados?.enquete || row.enquete || null
  merged.autorizacao = merged.autorizacao || row.dados?.autorizacao || row.autorizacao || null
  merged.cobrancas = Array.isArray(merged.cobrancas) ? merged.cobrancas : (Array.isArray(row.dados?.cobrancas) ? row.dados.cobrancas : (merged.cobranca || row.dados?.cobranca ? [merged.cobranca || row.dados?.cobranca] : []))
  merged.cobranca = merged.cobranca || row.dados?.cobranca || row.cobranca || merged.cobrancas[0] || null
  // Map DB column names to app field names
  if (!merged.conteudo && merged.texto) merged.conteudo = merged.texto
  if (!merged.dataEnvio && merged.data) merged.dataEnvio = merged.data
  return merged
}
export async function GET(request: Request) {
  const roleCtx = await resolveUserRole(request)
  if (roleCtx.errorResponse || !roleCtx.user) return roleCtx.errorResponse!
  const user = roleCtx.user

  // Usa supabaseServer pois a rota aplica validação estrita de autenticação (requireAuth) e blindagem anti-IDOR abaixo,
  // evitando overhead de avaliação de RLS linha a linha e statement timeout (57014) em tabelas grandes.
  const supabase = supabaseServer;
  const { searchParams } = new URL(request.url);
  const limitParam = searchParams.get('limit');
  const offsetParam = searchParams.get('offset');
  const turmaId = searchParams.get('turma_id');
  const alunoId = searchParams.get('aluno_id');
  const idParam = searchParams.get('id');
  const sinceParam = searchParams.get('since');
  const colaboradorId = searchParams.get('colaborador_id') || searchParams.get('espelhar_colaborador');
  const autorParam = searchParams.get('autor');
  const autorIdParam = searchParams.get('autor_id');
  const cargoParam = searchParams.get('cargo');
  const statusParam = searchParams.get('status');
  const searchParam = searchParams.get('search');
  const scopeParam = searchParams.get('scope') || searchParams.get('admin');
  const temComentariosParam = searchParams.get('tem_comentarios') || searchParams.get('tem_conversas');
  const tipoParam = searchParams.get('tipo');
  const filtroRelatorioParam = searchParams.get('filtro_relatorio');
  
  // VERIFICAÇÃO DE PERFIL — usa resolveUserRole autoritativo (ignora metadados legados se colaborador estiver inativo)
  const perfil = roleCtx.perfil || user.user_metadata?.perfil || user.app_metadata?.perfil || '';
  const cargo = roleCtx.cargo || user.user_metadata?.cargo || user.app_metadata?.cargo || '';
  const hasDualRole = Boolean(user.user_metadata?.hasDualRole || user.user_metadata?.responsavel_id);
  const isFamilyOrStudent = roleCtx.isFamilyOrStudent || (Boolean(alunoId) && hasDualRole);
  const perfisAdmin = ['Diretor Geral', 'Administrador', 'Admin', 'Coordenador', 'Gestor', 'Direção', 'Diretor(a)', 'ADM'];
  const cargosAdmin = ['Administrador Master', 'Diretor Geral', 'Auxiliar Administrativo', 'Coordenador(a) Pedagógico(a)', 'Direção', 'Diretor(a)', 'Administrador', 'ADM'];
  const isAdmin = Boolean(
    !isFamilyOrStudent &&
    roleCtx.isStaff &&
    (perfisAdmin.includes(perfil) || cargosAdmin.includes(cargo))
  );

  // BLINDAGEM IDOR: Famílias/Alunos ou colaboradores inativos não podem consultar feeds de colaborador
  if (colaboradorId && (roleCtx.isFamilyOrStudent || !roleCtx.isStaff)) {
    return NextResponse.json({ error: 'Acesso negado: Você não tem permissão para visualizar dados de colaboradores.' }, { status: 403 });
  }
  if (colaboradorId && !isAdmin) {
    const myIds = [user.id, user.user_metadata?.id, user.user_metadata?.auth_id, user.user_metadata?.colaborador_id].filter(Boolean).map(String);
    if (!myIds.includes(colaboradorId)) {
      return NextResponse.json({ error: 'Acesso negado: Você não tem permissão para visualizar dados deste colaborador.' }, { status: 403 });
    }
  }

  // BLINDAGEM IDOR: Se for família, DEVE informar um aluno_id (a validação de vínculo roda em paralelo abaixo com a busca do aluno)
  if (isFamilyOrStudent && !alunoId) {
    return NextResponse.json({ error: 'Acesso negado: ID do aluno não informado.' }, { status: 403 });
  }

  const typeParam = searchParams.get('type');
  if (typeParam === 'autores') {
    if (autoresCache && Date.now() - autoresCache.timestamp < 60_000) {
      return NextResponse.json({ authors: autoresCache.authors, roles: autoresCache.roles }, {
        headers: {
          'Cache-Control': 'private, max-age=60, stale-while-revalidate=120'
        }
      });
    }

    // Evita descomprimir blobs TOAST (40KB-735KB) de AD-COM-REL-COLAB-% e AD-COM-REL-STU-% ao ler dados->>autorCargo
    const [normalRes, colabRelRes] = await Promise.all([
      supabaseServer
        .from('comunicados')
        .select('autor, dados->>autorCargo')
        .not('id', 'like', 'AD-COM-REL-STU-%')
        .not('id', 'like', 'AD-COM-REL-COLAB-%')
        .order('data', { ascending: false })
        .limit(500),
      supabaseServer
        .from('comunicados')
        .select('autor')
        .like('id', 'AD-COM-REL-COLAB-%')
        .order('data', { ascending: false })
        .limit(300)
    ]);

    if (normalRes.error) {
      return NextResponse.json({ error: normalRes.error.message }, { status: 500 });
    }

    const normalRows = normalRes.data || [];
    const colabRows = colabRelRes.data || [];
    const authors = Array.from(new Set([
      ...normalRows.map((c: any) => (c.autor || '').trim()),
      ...colabRows.map((c: any) => (c.autor || '').trim())
    ].filter(Boolean)));
    const roles = Array.from(new Set(normalRows.map((c: any) => (c['dados->>autorCargo'] || '').trim()).filter(Boolean)));
    autoresCache = { authors, roles, timestamp: Date.now() };

    return NextResponse.json({ authors, roles }, {
      headers: {
        'Cache-Control': 'private, max-age=60, stale-while-revalidate=120'
      }
    });
  }

  const resolveCommentedComunicadoIds = async (): Promise<string[]> => {
    const { data: respRows, error: respErr } = await supabaseServer
      .from('comunicados_respostas')
      .select('comunicado_id');

    if (respErr || !respRows) return [];

    const allRespComIds = Array.from(new Set(respRows.map((r: any) => String(r.comunicado_id || '')).filter(Boolean)));
    const rawDirectIds = allRespComIds.filter(id => !id.startsWith('AD-COM-REL-STU-'));
    const stuIds = allRespComIds.filter(id => id.startsWith('AD-COM-REL-STU-'));

    const [directCheckRes, stuRowsRes, colabsRes] = await Promise.all([
      rawDirectIds.length > 0
        ? supabaseServer.from('comunicados').select('id').in('id', rawDirectIds)
        : Promise.resolve({ data: [] as any[] }),
      stuIds.length > 0
        ? supabaseServer.from('comunicados').select('id, autor').in('id', stuIds)
        : Promise.resolve({ data: [] as any[] }),
      stuIds.length > 0
        ? supabaseServer.from('comunicados').select('id, autor').like('id', 'AD-COM-REL-COLAB-%')
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const validDirectIds = (directCheckRes.data || []).map((r: any) => String(r.id));
    const stuMetaList = (stuRowsRes.data || []).map((s: any) => {
      const m = String(s.id).match(/AD-COM-REL-STU-(\d+)/);
      return {
        id: String(s.id),
        ts: m ? parseInt(m[1], 10) : null,
        autorNorm: normalizeText(s.autor || '')
      };
    }).filter(s => s.ts !== null) as { id: string; ts: number; autorNorm: string }[];

    const matchedColabs: string[] = [];
    if (stuMetaList.length > 0) {
      (colabsRes.data || []).forEach((c: any) => {
        const m = String(c.id).match(/AD-COM-REL-COLAB-(\d+)/);
        if (!m) return;
        const colabTs = parseInt(m[1], 10);
        const colabAutorNorm = normalizeText(c.autor || '');
        const hasMatch = stuMetaList.some(stu => {
          const sameAutor = Boolean(colabAutorNorm && stu.autorNorm && colabAutorNorm === stu.autorNorm);
          return sameAutor && Math.abs(stu.ts - colabTs) < 15000;
        });
        if (hasMatch) {
          matchedColabs.push(String(c.id));
        }
      });
    }

    return Array.from(new Set([...validDirectIds, ...matchedColabs]));
  };

  if (typeParam === 'comentarios_ids') {
    const allCommentedIds = await resolveCommentedComunicadoIds();
    return NextResponse.json({ ids: allCommentedIds }, {
      headers: {
        'Cache-Control': 'private, max-age=15, stale-while-revalidate=30'
      }
    });
  }

  // ── Resolução paralela de turma, grupos, vínculo IDOR e data de acesso ────
  let resolvedTurmas: string[] = [];
  if (turmaId) resolvedTurmas.push(turmaId);
  const queryTurmaNamesSet = new Set<string>();
  const queryTurmaIdsSet = new Set<string>();
  const queryYearTodosSet = new Set<string>();
  const studentCustomGroupNames = new Set<string>();
  const studentCustomGroupIds = new Set<string>();
  const studentGroupsIds: string[] = [];
  let studentGroups: string[] = [];
  const isAdminScopeRequest = (scopeParam === 'admin' || scopeParam === 'true') && isAdmin;
  // Só consulta getLoggedUserAccessStartDate quando NÃO há alunoId (pois quando há alunoId, a data vem do próprio aluno)
  let accessStartDate = (isAdminScopeRequest || alunoId) ? null : await getLoggedUserAccessStartDate(false, user);
  let alunoDataForFilter: any = null;
  let allTurmasForFilter: any[] = [];

  if (alunoId) {
    const checkId = user.app_metadata?.responsavel_id || user.app_metadata?.aluno_id || user.id;
    // Busca validação IDOR, dados do aluno e turmas/grupos em PARALELO (economiza 1 roundtrip inteiro ao banco)
    const [isOwner, alunoRes, { allTurmas, allGrupos }] = await Promise.all([
      isFamilyOrStudent ? checkResponsavelRelationship(checkId, alunoId, user.email) : Promise.resolve(true),
      supabase.from('alunos').select('id, turma, created_at, updated_at, dados').eq('id', alunoId).maybeSingle(),
      getCachedTurmasAndGrupos()
    ]);

    if (isFamilyOrStudent && !isOwner) {
      return NextResponse.json({ error: 'Acesso negado: Você não tem permissão para visualizar dados deste aluno.' }, { status: 403 });
    }

    const alunoData = alunoRes.data;
    alunoDataForFilter = alunoData;
    allTurmasForFilter = allTurmas;

    if (alunoData) {
      const vinculos = getAlunoVinculosComPeriodo(alunoData, undefined, allTurmas);
      vinculos.forEach(v => {
        if (v.turmaNome) queryTurmaNamesSet.add(String(v.turmaNome).trim());
        if (v.turmaId) queryTurmaIdsSet.add(String(v.turmaId).trim());
        if (v.anoLetivo && /^\d{4}$/.test(String(v.anoLetivo).trim())) {
          queryYearTodosSet.add(String(v.anoLetivo).trim());
        }
      });

      // 1. Resolver todas as turmas que o aluno está cursando ou já cursou (histórico completo)
      const todasTurmasEGrupos = getAlunoTodasTurmasEGruposComHistorico(alunoData, allTurmas, allGrupos);
      todasTurmasEGrupos.forEach(item => {
        if (!resolvedTurmas.includes(item)) {
          resolvedTurmas.push(item);
        }
      });

      allTurmas.forEach((t: any) => {
        if (isAlunoCursandoTurma(alunoData, t, t.ano, allTurmas)) {
          if (t.nome) {
            if (!resolvedTurmas.includes(t.nome)) resolvedTurmas.push(t.nome);
            queryTurmaNamesSet.add(String(t.nome).trim());
          }
          if (t.id != null) {
            const tIdStr = String(t.id).trim();
            if (!resolvedTurmas.includes(tIdStr)) resolvedTurmas.push(tIdStr);
            queryTurmaIdsSet.add(tIdStr);
          }
          if (t.codigo) {
            const tCodStr = String(t.codigo).trim();
            if (!resolvedTurmas.includes(tCodStr)) resolvedTurmas.push(tCodStr);
            queryTurmaIdsSet.add(tCodStr);
          }
          if (t.ano && /^\d{4}$/.test(String(t.ano).trim())) {
            queryYearTodosSet.add(String(t.ano).trim());
          }
        }
      });

      // Também incluir nomes/IDs das turmas históricas cadastradas em allTurmas (para compatibilidade com nome legado)
      vinculos.forEach(v => {
        if (!v.turmaId) return;
        const tObj = allTurmas.find((t: any) => t && (String(t.id) === String(v.turmaId) || (t.codigo && String(t.codigo) === String(v.turmaId))));
        if (tObj) {
          if (tObj.nome) queryTurmaNamesSet.add(String(tObj.nome).trim());
          if (tObj.id != null) queryTurmaIdsSet.add(String(tObj.id).trim());
          if (tObj.codigo) queryTurmaIdsSet.add(String(tObj.codigo).trim());
        }
      });

      if (alunoData.turma) {
        const rawTurmaStr = String(alunoData.turma).trim();
        if (!resolvedTurmas.includes(rawTurmaStr)) resolvedTurmas.push(rawTurmaStr);
        queryTurmaIdsSet.add(rawTurmaStr);
        queryTurmaNamesSet.add(rawTurmaStr);
      }

      // 2. Resolver data de acesso inicial do aluno na instituição (o mais antigo entre matrícula, criação e vínculos)
      let earliestDateStr = alunoData.dados?.data_matricula || alunoData.dados?.data_ingresso || alunoData.created_at;
      const hist = (alunoData as any).historicoTurmas || alunoData.dados?.historicoTurmas;
      if (Array.isArray(hist) && hist.length > 0) {
        hist.forEach((h: any) => {
          const hStart = h.dataInicio || h.dataEntrada || h.dataIngresso || h.created_at;
          if (hStart) {
            if (!earliestDateStr || new Date(hStart).getTime() < new Date(earliestDateStr).getTime()) {
              earliestDateStr = hStart;
            }
          }
        });
      }
      if (earliestDateStr) {
        const studentEntryDate = new Date(earliestDateStr);
        if (!isNaN(studentEntryDate.getTime())) {
          // Quando alunoId é fornecido, a data de início da consulta é exclusivamente a do aluno
          accessStartDate = studentEntryDate;
        }
      } else {
        accessStartDate = null;
      }

      // 3. Resolver grupos do aluno em agenda_grupos (distinguindo grupos personalizados de grupos sincronizados de turmas)
      const cleanId = alunoId.replace(/^(a_|_ALU)/, '');
      const studentYears = new Set(vinculos.map(v => String(v.anoLetivo || '').trim()).filter(Boolean));
      allGrupos.forEach((g: any) => {
        let gAlunosIds = g.alunosIds || g.dados?.alunosIds || [];
        if (typeof gAlunosIds === 'string') {
          try { gAlunosIds = JSON.parse(gAlunosIds); } catch { gAlunosIds = []; }
        }
        const isMember = (Array.isArray(gAlunosIds) ? gAlunosIds : []).some(
          (aId: any) => String(aId).replace(/^(a_|_ALU)/, '') === cleanId
        );

        const gSyncRaw = String(g.dados?.syncId || g.syncId || '').trim();
        const isSyncedGroup = Boolean(gSyncRaw || String(g.id || '').startsWith('sync-'));
        const gTurmaRef = resolveTurmaForGrupo(g, allTurmas);
        const gAno = String(g.dados?.ano || g.ano || gTurmaRef?.ano || '').trim();
        const isCursandoGrupo = gTurmaRef ? isAlunoCursandoTurma(alunoData, gTurmaRef, gAno || undefined, allTurmas) : false;
        const isHistoricalSyncedGroup = Boolean(
          (isSyncedGroup || gTurmaRef) &&
          vinculos.some(v =>
            (gSyncRaw && (gSyncRaw === `sync-${v.turmaId}` || gSyncRaw.replace(/^sync-/, '') === String(v.turmaId))) ||
            (gTurmaRef && String(gTurmaRef.id) === String(v.turmaId))
          )
        );

        const gNome = g.nome || g.dados?.nome;
        const gIdStr = g.id != null ? String(g.id).trim() : '';

        // Grupo personalizado (não vinculado a uma turma acadêmica)
        if (isMember && !isSyncedGroup && !gTurmaRef) {
          const yearOk = !gAno || studentYears.size === 0 || studentYears.has(gAno);
          if (yearOk) {
            if (gNome) studentCustomGroupNames.add(String(gNome).trim());
            if (gIdStr) studentCustomGroupIds.add(gIdStr);
          }
        }

        if (isMember || isCursandoGrupo || isHistoricalSyncedGroup) {
          if (gNome && !studentGroups.includes(gNome)) {
            studentGroups.push(gNome);
          }
          if (gIdStr && !studentGroupsIds.includes(gIdStr)) {
            studentGroupsIds.push(gIdStr);
          }
        }
      });
    }
  } else if (turmaId) {
    const { data: tData } = await supabase.from('turmas').select('id, nome').or(`id.eq."${turmaId}",codigo.eq."${turmaId}",nome.eq."${turmaId}"`).maybeSingle();
    if (tData) {
      if (tData.nome) resolvedTurmas.push(tData.nome);
      if (tData.id) resolvedTurmas.push(String(tData.id));
    } else {
      resolvedTurmas.push(turmaId);
    }
  }

  // Evita COUNT(*) exato em toda a tabela no feed infinito de alunos/colaboradores (só calcula count exato no painel Admin)
  const needsExactCount = isAdminScopeRequest || searchParams.get('include_count') === 'true';

  const dateParam = searchParams.get('date') || searchParams.get('data_dia');
  const commentedIdsForFilter = temComentariosParam === 'true' ? await resolveCommentedComunicadoIds() : null;

  const applyCommonQueryFilters = (q: any) => {
    if (accessStartDate) {
      const cappedMs = Math.min(accessStartDate.getTime(), Date.now());
      const adjustedStartDate = new Date(cappedMs - 60000); // 1 min buffer para clock skew
      q = q.gte('data', adjustedStartDate.toISOString());
    }

    if (sinceParam) {
      q = q.gt('created_at', sinceParam);
    }

    // Filtros adicionais: autor, cargo, status, busca
    if (autorParam || autorIdParam) {
      const authorConds: string[] = [];
      if (autorIdParam) {
        const cleanId = String(autorIdParam).replace(/[^a-zA-Z0-9_-]/g, '').trim();
        if (cleanId) {
          authorConds.push(`dados->>autorId.eq."${cleanId}"`);
          authorConds.push(`dados->>autorId.eq."f_${cleanId}"`);
        }
      }
      if (autorParam) {
        const cleanName = autorParam.trim().replace(/["\\]/g, '');
        if (cleanName) {
          authorConds.push(`autor.ilike."%${cleanName}%"`);
        }
      }
      if (authorConds.length > 0) {
        q = q.or(authorConds.join(','));
      }
    }

    if (cargoParam && cargoParam.trim()) {
      const cleanCargo = cargoParam.trim().replace(/["\\]/g, '');
      if (cleanCargo) {
        q = q.ilike('dados->>autorCargo', `%${cleanCargo}%`);
      }
    }

    if (statusParam && statusParam.trim()) {
      const s = statusParam.trim().toLowerCase();
      if (s === 'enviado') {
        q = q.or('dados->>status.eq.enviado,dados->>status.is.null');
      } else if (s === 'agendado') {
        q = q.eq('dados->>status', 'agendado');
      } else if (s === 'rascunho') {
        q = q.eq('dados->>status', 'rascunho');
      }
    }

    if (searchParam && searchParam.trim()) {
      const s = searchParam.trim().replace(/[%_",()\\]/g, ' ').replace(/\s+/g, ' ').trim();
      if (s) {
        q = q.or(`titulo.ilike.%${s}%,texto.ilike.%${s}%,dados->>conteudo.ilike.%${s}%`);
      }
    }

    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam.trim())) {
      const dStr = dateParam.trim();
      const startRange = `${dStr}T00:00:00.000Z`;
      const nextDay = new Date(`${dStr}T12:00:00Z`);
      nextDay.setDate(nextDay.getDate() + 1);
      const yNext = nextDay.getFullYear();
      const mNext = String(nextDay.getMonth() + 1).padStart(2, '0');
      const dNext = String(nextDay.getDate()).padStart(2, '0');
      const endRange = `${yNext}-${mNext}-${dNext}T04:59:59.999Z`;
      q = q.gte('data', startRange).lte('data', endRange);
    }

    if (tipoParam === 'relatorio' || filtroRelatorioParam === 'true') {
      q = q.or('id.like.AD-COM-REL-%,dados->>tipo.eq.relatorio,titulo.ilike.%relat%');
    }

    if (commentedIdsForFilter !== null) {
      if (commentedIdsForFilter.length > 0) {
        q = q.in('id', commentedIdsForFilter);
      } else {
        q = q.eq('id', '__nenhum_comunicado_com_comentario__');
      }
    }

    return q;
  };

  let data: any[] | null = null;
  let error: any = null;
  let count: number | null = null;
  let hasMoreForClient: boolean | null = null;

  if (alunoId && !idParam) {
    const cleanAlunoId = String(alunoId).replace(/^(a_|_ALU)/, '').trim();
    const esc = (v: string) => v.replace(/["\\]/g, '');

    const nonRelConditionsSet = new Set<string>([
      'destino.eq.todos',
      'dados->turmas.cs.["Todos"]',
      'dados->turmas.cs.["todos"]',
      'dados->turmas.cs.["TODOS"]',
      'dados->turmas.cs.["Toda a escola"]',
      'dados->turmas.cs.["Toda a Escola"]',
    ]);

    queryYearTodosSet.forEach(anoStr => {
      nonRelConditionsSet.add(`dados->turmas.cs.["TODOS:${esc(anoStr)}"]`);
      nonRelConditionsSet.add(`dados->turmas.cs.["todos:${esc(anoStr)}"]`);
    });

    queryTurmaNamesSet.forEach(tName => {
      if (tName) nonRelConditionsSet.add(`dados->turmas.cs.["${esc(tName)}"]`);
    });

    queryTurmaIdsSet.forEach(tId => {
      if (!tId) return;
      const cleanTId = tId.replace(/^(?:t_|g_|sync-)+/i, '').trim();
      nonRelConditionsSet.add(`dados->turmasIds.cs.["${esc(tId)}"]`);
      if (cleanTId) {
        nonRelConditionsSet.add(`dados->turmasIds.cs.["${esc(cleanTId)}"]`);
        if (/^\d+$/.test(cleanTId)) {
          nonRelConditionsSet.add(`dados->turmasIds.cs.["t_${cleanTId}"]`);
        }
      }
      nonRelConditionsSet.add(`dados->turmas.cs.["${esc(tId)}"]`);
    });

    studentGroups.forEach(gNome => {
      if (gNome) nonRelConditionsSet.add(`dados->grupos.cs.["${esc(gNome)}"]`);
    });

    studentGroupsIds.forEach(gId => {
      if (!gId) return;
      const cleanGId = gId.replace(/^(?:t_|g_|sync-)+/i, '').trim();
      nonRelConditionsSet.add(`dados->gruposIds.cs.["${esc(gId)}"]`);
      if (cleanGId) {
        nonRelConditionsSet.add(`dados->gruposIds.cs.["${esc(cleanGId)}"]`);
      }
    });

    if (cleanAlunoId) {
      nonRelConditionsSet.add(`dados->alunosIds.cs.["${esc(cleanAlunoId)}"]`);
      nonRelConditionsSet.add(`dados->alunosIds.cs.["a_${esc(cleanAlunoId)}"]`);
      nonRelConditionsSet.add(`dados->alunosIds.cs.["_ALU${esc(cleanAlunoId)}"]`);
    }

    const nonRelOrFilter = Array.from(nonRelConditionsSet).join(',');
    const metaSelect = 'id, data, destino, created_at, autor, turmas:dados->turmas, turmasIds:dados->turmasIds, grupos:dados->grupos, gruposIds:dados->gruposIds, alunosIds:dados->alunosIds, status:dados->>status, dataEnvio:dados->>dataEnvio, dados_destino:dados->>destino';

    const fetchAllNonRelMeta = async () => {
      const collected: any[] = [];
      const batchSize = 1000;
      for (let batchIdx = 0; batchIdx < 5; batchIdx++) {
        let q = supabase
          .from('comunicados')
          .select(metaSelect)
          .or(nonRelOrFilter)
          .not('id', 'like', 'AD-COM-REL-COLAB-%')
          .not('id', 'like', 'AD-COM-REL-TURMA-%')
          .not('id', 'like', 'AD-COM-REL-STU-%')
          .neq('destino', 'interno')
          .neq('destino', 'funcionarios');
        q = applyCommonQueryFilters(q);
        q = q
          .order('data', { ascending: false })
          .order('id', { ascending: false })
          .range(batchIdx * batchSize, (batchIdx + 1) * batchSize - 1);
        const { data: batchData, error: batchErr } = await q;
        if (batchErr) return { data: null, error: batchErr };
        if (batchData && batchData.length > 0) collected.push(...batchData);
        if (!batchData || batchData.length < batchSize) break;
      }
      return { data: collected, error: null };
    };

    const stuContainsQuery = applyCommonQueryFilters(
      supabase
        .from('comunicados')
        .select(metaSelect)
        .like('id', 'AD-COM-REL-STU-%')
        .contains('dados', { alunosIds: [cleanAlunoId] })
    )
      .order('data', { ascending: false })
      .order('id', { ascending: false })
      .limit(1000);

    const stuIdLikeQuery = applyCommonQueryFilters(
      supabase
        .from('comunicados')
        .select('id, data, destino, created_at, autor, status:dados->>status, dataEnvio:dados->>dataEnvio, alunosIds:dados->alunosIds')
        .like('id', `AD-COM-REL-STU-%-${cleanAlunoId}-%`)
    )
      .order('data', { ascending: false })
      .order('id', { ascending: false })
      .limit(1000);

    const [nonRelRes, stuContainsRes, stuIdLikeRes] = await Promise.all([
      fetchAllNonRelMeta(),
      stuContainsQuery,
      stuIdLikeQuery,
    ]);

    if (nonRelRes.error) {
      error = nonRelRes.error;
    } else if (stuContainsRes.error) {
      error = stuContainsRes.error;
    } else {
      const mergedById = new Map<string, any>();
      for (const row of (nonRelRes.data || [])) {
        if (row?.id) mergedById.set(String(row.id), row);
      }
      for (const row of (stuContainsRes.data || [])) {
        if (row?.id) mergedById.set(String(row.id), row);
      }
      for (const row of (stuIdLikeRes.data || [])) {
        if (row?.id && !mergedById.has(String(row.id))) {
          mergedById.set(String(row.id), row);
        }
      }

      const sortedMeta = Array.from(mergedById.values()).sort((a, b) => {
        const ta = a.data ? new Date(a.data).getTime() : 0;
        const tb = b.data ? new Date(b.data).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return String(b.id).localeCompare(String(a.id));
      });

      const allowDraftsOrScheduled = Boolean(statusParam && statusParam.trim().toLowerCase() !== 'enviado');
      const validMeta = sortedMeta.filter(m =>
        canStudentViewComunicado({
          comunicado: m,
          aluno: alunoDataForFilter,
          cleanAlunoId,
          turmasList: allTurmasForFilter,
          studentCustomGroupNames,
          studentCustomGroupIds,
          allowDraftsOrScheduled,
        })
      );

      const reqLimit = limitParam ? (parseInt(limitParam, 10) || 5) : 30;
      const reqOffset = (limitParam && offsetParam) ? (parseInt(offsetParam, 10) || 0) : 0;

      count = validMeta.length;
      hasMoreForClient = validMeta.length > reqOffset + reqLimit;
      const pageMeta = validMeta.slice(reqOffset, reqOffset + reqLimit);
      const pageIds = pageMeta.map(m => String(m.id));

      if (pageIds.length > 0) {
        const fullRowsMap = new Map<string, any>();
        const FETCH_CHUNK = 80;
        for (let i = 0; i < pageIds.length; i += FETCH_CHUNK) {
          const chunk = pageIds.slice(i, i + FETCH_CHUNK);
          const { data: chunkRows, error: chunkErr } = await supabase
            .from('comunicados')
            .select('*')
            .in('id', chunk);
          if (chunkErr) {
            error = chunkErr;
            break;
          }
          for (const r of (chunkRows || [])) {
            if (r?.id) fullRowsMap.set(String(r.id), r);
          }
        }
        if (!error) {
          data = pageIds.map(pid => fullRowsMap.get(pid)).filter(Boolean);
        }
      } else {
        data = [];
      }
    }
  } else {
    let query = needsExactCount
      ? supabase.from('comunicados').select('*', { count: 'exact' })
      : supabase.from('comunicados').select('*');

    if (turmaId) {
      const conditions = [`destino.eq.todos`];
      const uniqueTurmas = Array.from(new Set(resolvedTurmas.filter(Boolean)));
      uniqueTurmas.forEach(tName => {
        conditions.push(`dados->turmas.cs.["${tName}"]`);
      });
      studentGroups.forEach(gNome => {
        conditions.push(`dados->grupos.cs.["${gNome}"]`);
      });
      query = query.or(conditions.join(','));
    } else if ((scopeParam === 'admin' || scopeParam === 'true') && isAdmin) {
      // Escopo Administrativo Geral (/agenda-digital/admin/comunicados):
      // Administradores Master / Direção visualizam todos os comunicados da instituição para fins de gestão/auditoria.
    } else if (!isFamilyOrStudent) {
    // Feed do Colaborador (inclui Administrador Master acessando a agenda de colaborador):
    // O Administrador Master não recebe tudo no feed; apenas o que foi MARCADO diretamente
    // (colaboradoresIds, funcionariosIds), o que ele próprio criou (autorId), seus grupos/turmas, ou destino === 'todos'.
    const candidateUserIds = new Set<string>();
    let targetEmail = '';

    if (colaboradorId) {
      candidateUserIds.add(String(colaboradorId));
      const { data: colabUsers } = await supabaseServer
        .from('system_users')
        .select('id, email, nome, auth_id, status, dados')
        .or(`id.eq."${colaboradorId}",auth_id.eq."${colaboradorId}"`)
        .or('status.is.null,status.not.ilike.inativo')
        .limit(5);

      if (colabUsers && colabUsers.length > 0) {
        colabUsers.forEach((cu: any) => {
          if (cu.id) candidateUserIds.add(String(cu.id));
          if (cu.auth_id) candidateUserIds.add(String(cu.auth_id));
          if (cu.email) targetEmail = String(cu.email).trim().toLowerCase();
          if (cu.dados?.auth_id) candidateUserIds.add(String(cu.dados.auth_id));
          if (cu.dados?.uid_legacy) candidateUserIds.add(String(cu.dados.uid_legacy));
          if (cu.dados?.id) candidateUserIds.add(String(cu.dados.id));
        });
      }
    } else {
      candidateUserIds.add(String(user.id));
      if (user.user_metadata?.uid_legacy) candidateUserIds.add(String(user.user_metadata.uid_legacy));
      if (user.user_metadata?.id) candidateUserIds.add(String(user.user_metadata.id));

      const userEmail = (user.email || user.user_metadata?.email || '').trim().toLowerCase();
      targetEmail = userEmail;
      
      let sysUsers: any[] = [];
      const cacheKey = `${user.id}_${userEmail}`;
      const cachedSys = sysUsersCache.get(cacheKey);
      if (cachedSys && Date.now() - cachedSys.timestamp < 60000) {
        sysUsers = cachedSys.users;
      } else {
        let sysUserQuery = supabaseServer
          .from('system_users')
          .select('id, email, nome, auth_id, status, dados')
          .or('status.is.null,status.not.ilike.inativo');
        if (userEmail) {
          sysUserQuery = sysUserQuery.or(`id.eq."${user.id}",email.ilike."${userEmail}"`);
        } else {
          sysUserQuery = sysUserQuery.eq('id', user.id);
        }
        const { data: fetchedSysUsers } = await sysUserQuery.limit(5);
        sysUsers = (fetchedSysUsers || []).filter((su: any) => String(su?.status || 'ativo').trim().toLowerCase() !== 'inativo');
        sysUsersCache.set(cacheKey, { users: sysUsers, timestamp: Date.now() });
      }

      if (sysUsers && sysUsers.length > 0) {
        sysUsers.forEach((su: any) => {
          if (su.id) candidateUserIds.add(String(su.id));
          if (su.auth_id) candidateUserIds.add(String(su.auth_id));
          if (su.dados?.auth_id) candidateUserIds.add(String(su.dados.auth_id));
          if (su.dados?.uid_legacy) candidateUserIds.add(String(su.dados.uid_legacy));
        });
      }
    }

    const colaboradorConditionsSet = new Set<string>();
    colaboradorConditionsSet.add(`destino.eq.todos`);

    const cleanCandidateIds = new Set<string>();
    candidateUserIds.forEach(cId => {
      if (!cId) return;
      const str = String(cId).trim();
      if (!str) return;
      cleanCandidateIds.add(str);
      const clean = str.replace(/^f_?/, '').trim();
      if (clean) {
        cleanCandidateIds.add(clean);
        cleanCandidateIds.add(`f_${clean}`);
      }
    });

    cleanCandidateIds.forEach(id => {
      colaboradorConditionsSet.add(`dados->"funcionariosIds".cs.["${id}"]`);
      colaboradorConditionsSet.add(`dados->"colaboradoresIds".cs.["${id}"]`);
      const unescaped = id.replace(/["\\]/g, '');
      colaboradorConditionsSet.add(`dados->>autorId.eq.${unescaped}`);
    });

    // Buscar grupos da agenda e turmas com cache de memória (TTL 60s) para evitar consultas pesadas repetidas
    const { allTurmas, allGrupos } = await getCachedTurmasAndGrupos();
    const matchedGroupNames = new Set<string>();
    const matchedNonSyncGroupNames = new Set<string>();
    const matchedTurmaSyncIds = new Set<string>();

    if (allGrupos && allGrupos.length > 0) {
      allGrupos.forEach((g: any) => {
        const gDados = g.dados || {};
        let colabs = gDados.colaboradoresIds || g.colaboradoresIds || [];
        if (typeof colabs === 'string') {
          try { colabs = JSON.parse(colabs); } catch { colabs = []; }
        }
        if (!Array.isArray(colabs)) colabs = [];

        const isMember = colabs.some((cId: any) => {
          const cleanCId = String(cId).replace(/^f_?/, '').trim().toLowerCase();
          return Array.from(candidateUserIds).some(uid => {
            const cleanUid = String(uid).replace(/^f_?/, '').trim().toLowerCase();
            return cleanCId === cleanUid || (targetEmail && cleanCId === targetEmail);
          });
        });

        if (isMember) {
          const gNome = gDados.nome || g.nome;
          const syncId = String(gDados.syncId || g.syncId || g.id || '');
          const isSyncedGroup = syncId.startsWith('sync-');
          if (isSyncedGroup) {
            matchedTurmaSyncIds.add(syncId.replace('sync-', ''));
          } else if (gNome) {
            matchedNonSyncGroupNames.add(gNome);
          }
          if (gNome && !isSyncedGroup) matchedGroupNames.add(gNome);
        }
      });
    }

    matchedGroupNames.forEach(gNome => {
      if (gNome) {
        colaboradorConditionsSet.add(`dados->grupos.cs.["${gNome.replace(/"/g, '')}"]`);
      }
    });

    if (matchedTurmaSyncIds.size > 0 || matchedNonSyncGroupNames.size > 0) {
      if (allTurmas && allTurmas.length > 0) {
        allTurmas.forEach((t: any) => {
          const tId = String(t.id);
          const tNomeLower = String(t.nome || '').trim().toLowerCase();
          if (matchedTurmaSyncIds.has(tId) || Array.from(matchedNonSyncGroupNames).some(gn => gn.trim().toLowerCase() === tNomeLower)) {
            if (t.nome) {
              colaboradorConditionsSet.add(`dados->turmas.cs.["${t.nome.replace(/"/g, '')}"]`);
            }
          }
        });
      }
    }

    query = query.or(Array.from(colaboradorConditionsSet).join(','));
  }
  
  query = applyCommonQueryFilters(query);

  if (idParam) {
    query = query.eq('id', idParam);
  }

  // Ocultar envios individuais de relatorios para admins e colaboradores no feed (eles veem apenas o resumo/pai)
  if (!isFamilyOrStudent && !idParam && !alunoId) {
    query = query.not('id', 'like', 'AD-COM-REL-STU-%');
  }

  // Ocultar relatórios de colaboradores (COLAB), turmas e comunicados internos do feed de alunos e famílias
  if ((alunoId || isFamilyOrStudent) && !idParam) {
    query = query.not('id', 'like', 'AD-COM-REL-COLAB-%');
    query = query.not('id', 'like', 'AD-COM-REL-TURMA-%');
    query = query.neq('destino', 'interno');
    query = query.neq('destino', 'funcionarios');
  }

  // No escopo administrativo (/agenda-digital/admin/comunicados), ocultar cópias individuais de alunos (STU) do Feed
  // para que a paginação não seja consumida por cópias de alunos, preservando as cópias de resumo (COLAB / TURMA)
  if (scopeParam === 'admin' || scopeParam === 'true') {
    query = query.not('id', 'like', 'AD-COM-REL-STU-%');
  }
  
  query = query.order('data', { ascending: false }).order('id', { ascending: false });
  
  if (limitParam) {
     const limit = parseInt(limitParam) || 5;
     const offset = offsetParam ? (parseInt(offsetParam) || 0) : 0;
     query = query.range(offset, offset + limit - 1);
  } else {
     query = query.limit(30);
  }

  const singleRes = await query;
  data = singleRes.data;
  error = singleRes.error;
  count = singleRes.count;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Blindagem rigorosa para comunicados do aluno (quando consultado por ?id=...):
  if (alunoId && idParam && data) {
    const cleanCurrentAlunoId = String(alunoId).replace(/^(a_|_ALU)/, '').trim();
    const allowDraftsOrScheduled = Boolean(statusParam && statusParam.trim().toLowerCase() !== 'enviado');
    data = data.filter((c: any) =>
      canStudentViewComunicado({
        comunicado: c,
        aluno: alunoDataForFilter,
        cleanAlunoId: cleanCurrentAlunoId,
        turmasList: allTurmasForFilter,
        studentCustomGroupNames,
        studentCustomGroupIds,
        allowDraftsOrScheduled,
      })
    );
  }

  const itemIds = data ? data.map((d: any) => String(d.id)) : [];
  let allReads: any[] = [];
  let allCiencias: any[] = [];
  let allRespostas: any[] = [];
  let cachedSysUsers: any[] = [];
  const colabToStuIds = new Map<string, string[]>();
  const extraCurtidasByColab = new Map<string, any[]>();

  if (itemIds.length > 0) {
     // 1. Identificar relatórios consolidados (COLAB / TURMA) que necessitam de agregação dos relatórios de alunos (STU)
     const colabs = (data || []).filter((d: any) => 
       d.id && (
         String(d.id).startsWith('AD-COM-REL-COLAB-') || 
         String(d.id).startsWith('AD-COM-REL-TURMA-') || 
         (String(d.id).startsWith('AD-COM-REL-') && !String(d.id).startsWith('AD-COM-REL-STU-'))
       )
     );

     const uncachedColabs: any[] = [];

     if (colabs.length > 0) {
       for (const colab of colabs) {
         const colabId = String(colab.id);
         const parseDados = (dados: any) => {
           if (!dados) return {};
           if (typeof dados === 'string') {
             try { return JSON.parse(dados); } catch { return {}; }
           }
           return dados;
         };
         const colabDados = parseDados(colab.dados);
         
         // Se o comunicado já possui stuIds gravados no próprio dados, usa direto sem consulta (0ms)
         if (Array.isArray(colabDados.stuIds) && colabDados.stuIds.length > 0) {
           colabToStuIds.set(colabId, colabDados.stuIds);
           continue;
         }

         // Se já está no cache em memória do servidor, usa direto (0ms)
         const cached = colabToStuIdsCache.get(colabId);
         if (cached && Date.now() - cached.timestamp < 1000 * 60 * 30) {
           colabToStuIds.set(colabId, cached.stuIds);
           continue;
         }

         uncachedColabs.push({ colab, colabDados });
       }

       // Se há relatórios não cacheados, resolvemos todos em UMA ÚNICA consulta em lote ultrarrápida
       if (uncachedColabs.length > 0) {
         try {
           const prefixes = new Set<string>();
           let minTimestamp: number | null = null;
           let maxTimestamp: number | null = null;

           for (const { colab, colabDados } of uncachedColabs) {
             const idMatch = String(colab.id).match(/AD-COM-REL-[A-Za-z]+-(\d+)/);
             const colabTs = idMatch ? parseInt(idMatch[1], 10) : null;
             const dateStr = colab.created_at || colab.data || colab.dataEnvio || colabDados.dataEnvio;
             const baseTime = colabTs || (dateStr ? new Date(dateStr).getTime() : null);

             if (colabTs) {
               prefixes.add(String(colabTs).substring(0, 8));
             }
             if (baseTime) {
               if (minTimestamp === null || baseTime - 15 * 60000 < minTimestamp) minTimestamp = baseTime - 15 * 60000;
               if (maxTimestamp === null || baseTime + 15 * 60000 > maxTimestamp) maxTimestamp = baseTime + 15 * 60000;
             }
           }

           const orFilters: string[] = [];
           Array.from(prefixes).forEach(p => {
             orFilters.push(`id.like.AD-COM-REL-STU-${p}%`);
           });

           // Seleciona apenas colunas de topo (id, autor, created_at) sem tocar em dados (evita TOAST de 40KB-100KB)
           let stuQuery = supabaseServer
             .from('comunicados')
             .select('id, autor, created_at');

           if (minTimestamp && maxTimestamp) {
             stuQuery = stuQuery
               .gte('created_at', new Date(minTimestamp).toISOString())
               .lte('created_at', new Date(maxTimestamp).toISOString());
           }

           if (orFilters.length > 0) {
             stuQuery = stuQuery.or(orFilters.join(','));
           } else {
             stuQuery = stuQuery.like('id', 'AD-COM-REL-STU-%');
           }

           const { data: candidateStus } = await stuQuery.limit(1000);

           // Associar cada stu ao seu respectivo colab em memória (tempo de CPU < 1ms)
           for (const { colab, colabDados } of uncachedColabs) {
             const colabId = String(colab.id);
             const idMatch = colabId.match(/AD-COM-REL-[A-Za-z]+-(\d+)/);
             const colabTs = idMatch ? parseInt(idMatch[1], 10) : null;
             const colabAutorNorm = normalizeText(colab.autor || colabDados.autor || '');

             const matchedStuIds: string[] = [];
             (candidateStus || []).forEach((s: any) => {
               const sMatch = String(s.id).match(/AD-COM-REL-STU-(\d+)/);
               let tsMatches = false;
               if (sMatch && colabTs) {
                 const sTs = parseInt(sMatch[1], 10);
                 if (!isNaN(sTs) && Math.abs(sTs - colabTs) < 15000) {
                   tsMatches = true;
                 }
               }

               const sAutorNorm = normalizeText(s.autor || '');
               const sameAutor = Boolean(!colabAutorNorm || !sAutorNorm || colabAutorNorm === sAutorNorm);

               if (tsMatches && sameAutor) {
                 matchedStuIds.push(String(s.id));
               } else if (!colabTs && colabAutorNorm && sAutorNorm && colabAutorNorm === sAutorNorm) {
                 matchedStuIds.push(String(s.id));
               }
             });

             colabToStuIds.set(colabId, matchedStuIds);
             colabToStuIdsCache.set(colabId, { stuIds: matchedStuIds, timestamp: Date.now() });
           }
         } catch (e) {
           console.error('[comunicados:route] Erro na resolução em lote de relatórios individuais:', e);
         }
       }
     }

     // Coleta todos os stuIds de todos os relatórios consolidados
     const allStuIdsSet = new Set<string>();
     colabToStuIds.forEach(ids => ids.forEach(id => allStuIdsSet.add(id)));
     const allStuIds = Array.from(allStuIdsSet);

     // 2. BUSCA UNIFICADA EM LOTES + system_users em PARALELO (evita UND_ERR_HEADERS_OVERFLOW e economiza roundtrip)
     const combinedReadsAndRespostasIds = Array.from(new Set([...itemIds, ...allStuIds]));
     const CHUNK_SIZE = 120;
     const idChunks: string[][] = [];
     for (let i = 0; i < combinedReadsAndRespostasIds.length; i += CHUNK_SIZE) {
       idChunks.push(combinedReadsAndRespostasIds.slice(i, i + CHUNK_SIZE));
     }

     const stuIdChunks: string[][] = [];
     for (let i = 0; i < allStuIds.length; i += CHUNK_SIZE) {
       stuIdChunks.push(allStuIds.slice(i, i + CHUNK_SIZE));
     }

     const [readsChunks, cienciasRes, respostasChunks, sysUsersRes, stuCurtidasChunks] = await Promise.all([
       Promise.all(
         idChunks.map(chunk =>
           supabaseServer
             .from('agenda_notification_reads')
             .select('content_id, usuario_id, read_at, aluno_id')
             .in('content_id', chunk)
         )
       ),
       supabaseServer.from('agenda_ciencias').select('content_id, usuario_id, ciente_em, aluno_id').in('content_id', itemIds),
       Promise.all(
         idChunks.map(chunk =>
           supabaseServer
             .from('comunicados_respostas')
             .select('id, comunicado_id, remetente_id, remetente_nome, conteudo, anexos, is_admin, created_at')
             .in('comunicado_id', chunk)
             .order('created_at', { ascending: true })
         )
       ),
       getCachedSystemUsers().catch(() => [] as any[]),
       stuIdChunks.length > 0
         ? Promise.all(
             stuIdChunks.map(chunk =>
               supabaseServer
                 .from('comunicados')
                 .select('id, curtidas:dados->curtidas')
                 .in('id', chunk)
             )
           )
         : Promise.resolve([] as any[])
     ]);
     allReads = readsChunks.flatMap(r => r.data || []);
     allCiencias = cienciasRes.data || [];
     allRespostas = respostasChunks
       .flatMap(r => r.data || [])
       .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
     cachedSysUsers = sysUsersRes;
     const stuCurtidasById = new Map<string, any[]>();
     stuCurtidasChunks.flatMap((r: any) => r?.data || []).forEach((s: any) => {
       if (s?.id && Array.isArray(s.curtidas) && s.curtidas.length > 0) {
         stuCurtidasById.set(String(s.id), s.curtidas);
       }
     });

     // 3. Replicar leituras, respostas e curtidas dos relatórios individuais (STU) para os seus respectivos consolidados (COLAB)
     if (colabToStuIds.size > 0) {
       const extraReads: any[] = [];
       const extraRespostas: any[] = [];

       colabToStuIds.forEach((stuIds, colabId) => {
         if (stuIds.length === 0) return;
         const stuIdSet = new Set(stuIds);
         const colabCurtidasAcc: any[] = [];

         stuIds.forEach(sId => {
           const cList = stuCurtidasById.get(String(sId));
           if (cList && cList.length > 0) colabCurtidasAcc.push(...cList);
         });
         if (colabCurtidasAcc.length > 0) {
           extraCurtidasByColab.set(colabId, colabCurtidasAcc);
         }

         allReads.forEach(r => {
           if (stuIdSet.has(String(r.content_id))) {
             const stuMatch = String(r.content_id).match(/AD-COM-REL-STU-\d+-([^-]+)-/);
             const inferredAlunoId = r.aluno_id || (stuMatch ? stuMatch[1] : null);
             extraReads.push({
               content_id: colabId,
               usuario_id: r.usuario_id,
               read_at: r.read_at,
               aluno_id: inferredAlunoId
             });
           }
         });

         allRespostas.forEach(resp => {
           if (stuIdSet.has(String(resp.comunicado_id))) {
             extraRespostas.push({
               ...resp,
               comunicado_id: colabId,
               original_comunicado_id: resp.comunicado_id
             });
           }
         });
       });

       if (extraReads.length > 0) allReads.push(...extraReads);
       if (extraRespostas.length > 0) allRespostas.push(...extraRespostas);
     }
  }

  const currentUserId = String(user.id);
  const studentParamId = alunoId ? String(alunoId) : '';
  const responsavelParamId = user.user_metadata?.responsavel_id ? String(user.user_metadata.responsavel_id) : '';
  const alunoMetaId = user.user_metadata?.aluno_id ? String(user.user_metadata.aluno_id) : '';
  const colabMetaId = colaboradorId ? String(colaboradorId) : (user.user_metadata?.colaborador_id ? String(user.user_metadata.colaborador_id) : '');
  const userSlugMeta = user.user_metadata?.slug ? String(user.user_metadata.slug) : '';
  const comentariosCfg = await getComentariosComunicadosConfig();
  const visibilidadeComentarios = comentariosCfg.visibilidadeComentariosComunicados || 'autor';

  // Resolver registro do colaborador/admin logado (ou espelhado) em cachedSysUsers (0ms em memória)
  const userEmailLower = String(user.email || user.user_metadata?.email || '').trim().toLowerCase();
  const matchedSysUsersForViewer = (cachedSysUsers || []).filter((su: any) => {
    if (!su || String(su.status || 'ativo').trim().toLowerCase() === 'inativo') return false;
    if (colaboradorId) {
      const cleanColab = String(colaboradorId).replace(/^f_?/, '').trim().toLowerCase();
      return (
        String(su.id || '').replace(/^f_?/, '').trim().toLowerCase() === cleanColab ||
        String(su.auth_id || '').trim().toLowerCase() === cleanColab ||
        String(su.dados?.colaborador_id || '').replace(/^f_?/, '').trim().toLowerCase() === cleanColab
      );
    }
    return (
      String(su.id || '').toLowerCase() === currentUserId.toLowerCase() ||
      String(su.auth_id || '').toLowerCase() === currentUserId.toLowerCase() ||
      (userEmailLower && String(su.email || '').trim().toLowerCase() === userEmailLower)
    );
  });

  const masterRolesList = ['administrador master', 'administrador', 'admin', 'diretor geral', 'diretora geral', 'direcao', 'diretor(a)', 'master', 'adm'];
  const effectiveViewerPerfilNorm = normalizeText(matchedSysUsersForViewer[0]?.perfil || perfil);
  const effectiveViewerCargoNorm = normalizeText(matchedSysUsersForViewer[0]?.cargo || cargo);
  const isMasterAdminViewer = !colaboradorId && !isFamilyOrStudent && (
    masterRolesList.includes(effectiveViewerPerfilNorm) ||
    masterRolesList.includes(effectiveViewerCargoNorm) ||
    effectiveViewerPerfilNorm.includes('administrador master') ||
    effectiveViewerCargoNorm.includes('administrador master') ||
    effectiveViewerPerfilNorm.includes('diretor geral') ||
    effectiveViewerCargoNorm.includes('diretor geral')
  );

  const viewerStaffCandidateIds = new Set<string>(
    (colaboradorId
      ? [
          String(colaboradorId),
          String(colaboradorId).replace(/^f_?/, ''),
          ...matchedSysUsersForViewer.flatMap((su: any) => [
            String(su.id || ''),
            String(su.id || '').replace(/^f_?/, ''),
            String(su.auth_id || ''),
            String(su.dados?.colaborador_id || ''),
            String(su.dados?.colaborador_id || '').replace(/^f_?/, ''),
            String(su.dados?.uid_legacy || ''),
          ]),
        ]
      : [
          currentUserId,
          currentUserId.replace(/^f_?/, ''),
          colabMetaId,
          colabMetaId.replace(/^f_?/, ''),
          userSlugMeta,
          userSlugMeta.replace(/^f_?/, ''),
          String(user.user_metadata?.system_user_id || ''),
          String(user.user_metadata?.system_user_id || '').replace(/^f_?/, ''),
          String(user.user_metadata?.uid_legacy || ''),
          String(user.user_metadata?.uid_legacy || '').replace(/^f_?/, ''),
          ...matchedSysUsersForViewer.flatMap((su: any) => [
            String(su.id || ''),
            String(su.id || '').replace(/^f_?/, ''),
            String(su.auth_id || ''),
            String(su.dados?.colaborador_id || ''),
            String(su.dados?.colaborador_id || '').replace(/^f_?/, ''),
            String(su.dados?.uid_legacy || ''),
          ]),
        ]
    ).filter(Boolean).map(s => s.toLowerCase())
  );
  const viewerStaffName = normalizeText(
    matchedSysUsersForViewer[0]?.nome || user.user_metadata?.nome || user.user_metadata?.name || ''
  );
  const sysPhotoByKey = new Map<string, string>();
  for (const su of cachedSysUsers) {
    const f = su?.dados?.foto || su?.dados?.fotoUrl || su?.dados?.avatarUrl || su?.dados?.avatar;
    if (f && typeof f === 'string') {
      if (su.id) sysPhotoByKey.set(String(su.id).replace(/^f_?/, '').toLowerCase(), f);
      if (su.auth_id) sysPhotoByKey.set(String(su.auth_id).toLowerCase(), f);
      if (su.email) sysPhotoByKey.set(String(su.email).trim().toLowerCase(), f);
      if (su.nome) sysPhotoByKey.set(normalizeText(su.nome), f);
    }
  }

  const normalized = (data || []).map((row: any) => {
     const merged = normalizeRow(row);
     const rowAutorIdKey = String(merged.autorId || merged.autor_id || '').replace(/^f_?/, '').trim().toLowerCase();
     const rowAutorNameKey = normalizeText(merged.autor || merged.autorNome || '');
     const livePhoto = (rowAutorIdKey && sysPhotoByKey.get(rowAutorIdKey)) || (rowAutorNameKey && sysPhotoByKey.get(rowAutorNameKey)) || null;
     if (livePhoto) {
       merged.autorFoto = livePhoto;
       if (merged.dados) merged.dados = { ...merged.dados, autorFoto: livePhoto };
     } else if (typeof merged.autorFoto === 'string' && merged.autorFoto.includes('1790121540306_IMG_5891.jpg')) {
       merged.autorFoto = null;
       if (merged.dados) merged.dados = { ...merged.dados, autorFoto: null };
     }
     
     // Merge das novas tabelas sobre o que eventualmente já estava no JSON (fallback para históricos)
      const itemReads = allReads.filter(r => r.content_id === String(row.id));
      const studentIdsReadByGuardian = new Set<string>();
      const studentIdsReadByStudent = new Set<string>();
      const readStudentIdsSet = new Set<string>();

      itemReads.forEach(r => {
         const rawUserParts = r.usuario_id ? String(r.usuario_id).split('#') : [''];
         const cleanUsuarioId = rawUserParts[0] || '';
         const hashAlunoId = rawUserParts[1] ? String(rawUserParts[1]).replace(/^(a_|_ALU|_)/i, '').trim() : '';
         const cleanAlunoId = r.aluno_id
           ? String(r.aluno_id).replace(/^(a_|_ALU|_)/i, '').trim()
           : hashAlunoId;
         const key = cleanAlunoId ? `${cleanUsuarioId}_${cleanAlunoId}` : cleanUsuarioId;
         if (key) merged.leituras[key] = r.read_at;
         if (cleanUsuarioId) merged.leituras[cleanUsuarioId] = r.read_at;

         if (cleanAlunoId) {
           readStudentIdsSet.add(cleanAlunoId);
           if (cleanUsuarioId === cleanAlunoId || cleanUsuarioId === `aluno_${cleanAlunoId}`) {
             studentIdsReadByStudent.add(cleanAlunoId);
             merged.leituras[cleanAlunoId] = r.read_at;
             merged.leituras[`${cleanAlunoId}_${cleanAlunoId}`] = r.read_at;
           } else {
             studentIdsReadByGuardian.add(cleanAlunoId);
           }
         }
      });

      // Higienizar chaves legadas [alunoId] em dados.leituras que foram gravadas por leitura de responsável
      // sem que o próprio aluno tenha aberto o comunicado
      Object.keys(merged.leituras).forEach(k => {
        if (k.includes('_')) {
          const [prefix, suffix] = k.split('_');
          const cleanSuffix = suffix ? String(suffix).replace(/^(a_|_ALU|_)/i, '').trim() : '';
          if (cleanSuffix) readStudentIdsSet.add(cleanSuffix);
          if (suffix && (prefix === suffix || prefix === 'aluno')) {
            studentIdsReadByStudent.add(suffix);
          } else if (suffix && prefix) {
            studentIdsReadByGuardian.add(suffix);
          }
        }
      });
      studentIdsReadByGuardian.forEach(alId => {
        if (!studentIdsReadByStudent.has(alId) && merged.leituras[alId]) {
          delete merged.leituras[alId];
        }
      });

      merged.leituras_alunos_ids = Array.from(readStudentIdsSet);

      const resolvedColabStuIds = colabToStuIds.get(String(row.id));
      if (resolvedColabStuIds && resolvedColabStuIds.length > 0) {
        const extractedStuTargetIds = Array.from(
          new Set(
            resolvedColabStuIds
              .map(sId => {
                const m = String(sId).match(/AD-COM-REL-STU-\d+-([^-]+)-/);
                return m ? String(m[1]).replace(/^(a_|_ALU|_)/i, '').trim() : '';
              })
              .filter(Boolean)
          )
        );
        if (extractedStuTargetIds.length > 0) {
          merged.stu_target_ids = extractedStuTargetIds;
        }
      }

      const itemCiencias = allCiencias.filter(c => c.content_id === String(row.id));
      itemCiencias.forEach(c => {
         const cleanUsuarioId = c.usuario_id ? c.usuario_id.split('#')[0] : c.usuario_id;
         const key = c.aluno_id ? `${cleanUsuarioId}_${c.aluno_id}` : cleanUsuarioId;
         merged.ciencias[key] = c.ciente_em;
         if (cleanUsuarioId) merged.ciencias[cleanUsuarioId] = c.ciente_em;
         if (c.aluno_id) merged.ciencias[c.aluno_id] = c.ciente_em;
      });

      // Cálculo de conversas privadas e novas mensagens (status de leitura e indicador de chat)
      const comRespostas = allRespostas.filter(r => String(r.comunicado_id) === String(row.id));
      let temConversas = false;
      let hasUnread = false;
      let unreadCount = 0;
      let totalConversas = 0;
      let ultimaRespostaAt: string | null = null;

      const isThreadOwnedByGuardianViewer = (threadMsgs: any[]): boolean => {
        const nonAdmin = threadMsgs.filter((m: any) => !m.is_admin);
        if (nonAdmin.length === 0) return true;
        const myGuardianIds = new Set<string>([
          currentUserId.toLowerCase(),
          userEmailLower,
          responsavelParamId.toLowerCase(),
          userSlugMeta.toLowerCase(),
        ].filter(Boolean));
        const myGuardianNameNorm = normalizeText(user.user_metadata?.nome || user.user_metadata?.name || '');

        return nonAdmin.some((m: any) => {
          const anx = Array.isArray(m.anexos) ? m.anexos : [];
          const authMeta = anx.find((a: any) => typeof a === 'object' && a !== null && a.__author__)?.__author__;
          if (authMeta) {
            const mAuthId = String(authMeta.auth_id || '').toLowerCase().trim();
            const mRespId = String(authMeta.responsavel_id || '').toLowerCase().trim();
            const mEmail = String(authMeta.email || '').toLowerCase().trim();
            const mId = String(authMeta.id || '').toLowerCase().trim();
            if ((mAuthId && myGuardianIds.has(mAuthId)) || (mRespId && myGuardianIds.has(mRespId)) || (mEmail && myGuardianIds.has(mEmail)) || (mId && myGuardianIds.has(mId))) {
              return true;
            }
            if (mAuthId || mRespId || mEmail) {
              return false;
            }
          }
          const mNomeNorm = normalizeText(m.remetente_nome || '');
          if (mNomeNorm && myGuardianNameNorm) {
            return mNomeNorm === myGuardianNameNorm;
          }
          return true;
        });
      };

      if (isFamilyOrStudent) {
        const studentKeys = new Set([studentParamId, alunoMetaId, responsavelParamId, currentUserId, userSlugMeta].filter(Boolean));
        const candidateThreadMessages = comRespostas.filter(r => studentKeys.has(String(r.remetente_id)));
        const myThreadMessages = isThreadOwnedByGuardianViewer(candidateThreadMessages) ? candidateThreadMessages : [];
        totalConversas = myThreadMessages.length;
        temConversas = totalConversas > 0;

        if (temConversas) {
          ultimaRespostaAt = myThreadMessages[myThreadMessages.length - 1].created_at;
          const isViewerStudent = Boolean(
            user.user_metadata?.perfil === 'Aluno' ||
            user.user_metadata?.cargo === 'Aluno' ||
            (alunoMetaId && !responsavelParamId && user.user_metadata?.cargo !== 'Responsável')
          );
          const viewerReadKeys = new Set<string>(
            isViewerStudent
              ? [
                  alunoMetaId,
                  studentParamId,
                  studentParamId ? `${studentParamId}_${studentParamId}` : '',
                  studentParamId ? `aluno_${studentParamId}` : '',
                  currentUserId,
                  studentParamId && currentUserId ? `${currentUserId}_${studentParamId}` : ''
                ].filter(Boolean)
              : [
                  responsavelParamId,
                  studentParamId && responsavelParamId ? `${responsavelParamId}_${studentParamId}` : '',
                  currentUserId,
                  studentParamId && currentUserId ? `${currentUserId}_${studentParamId}` : '',
                  userSlugMeta,
                  studentParamId && userSlugMeta ? `${userSlugMeta}_${studentParamId}` : ''
                ].filter(Boolean)
          );

          let readTime = 0;
          viewerReadKeys.forEach(k => {
            if (merged.leituras[k]) {
              const t = new Date(merged.leituras[k]).getTime();
              if (t > readTime) readTime = t;
            }
          });

          const incomingMessages = myThreadMessages.filter(r => r.is_admin || !studentKeys.has(String(r.remetente_id)));
          const unreads = incomingMessages.filter(r => new Date(r.created_at).getTime() > readTime);
          unreadCount = unreads.length;
          hasUnread = unreadCount > 0;

          if (hasUnread) {
            viewerReadKeys.forEach(k => {
              delete merged.leituras[k];
            });
            merged._has_unread_reply = true;
          }
        }
      } else {
        const userStaffCandidateIds = viewerStaffCandidateIds;
        const userStaffName = viewerStaffName;
        const rowAutorId = String(row.dados?.autorId || row.autorId || row.dados?.autor_id || '').replace(/^f_?/, '').trim().toLowerCase();
        const rowAutorNome = normalizeText(row.autor || row.dados?.autor || row.dados?.autorNome || '');

        const isAuthorOfRow = Boolean(
          (rowAutorId && userStaffCandidateIds.has(rowAutorId)) ||
          (rowAutorNome && userStaffName && rowAutorNome === userStaffName)
        );

        const rowMarkedColabs = [
          ...(Array.isArray(row.dados?.colaboradoresIds) ? row.dados.colaboradoresIds : []),
          ...(Array.isArray(row.dados?.funcionariosIds) ? row.dados.funcionariosIds : []),
          ...(Array.isArray(row.colaboradoresIds) ? row.colaboradoresIds : []),
          ...(Array.isArray(row.funcionariosIds) ? row.funcionariosIds : []),
        ].map((id: any) => String(id || '').replace(/^f_?/, '').trim().toLowerCase()).filter(Boolean);
        const isMarkedColabOfRow = rowMarkedColabs.some((mId: string) => userStaffCandidateIds.has(mId));

        let canManageConversas = false;
        if (visibilidadeComentarios === 'autor') {
          canManageConversas = Boolean(isAuthorOfRow);
        } else if (visibilidadeComentarios === 'autor_admin') {
          canManageConversas = Boolean(isAuthorOfRow || isMasterAdminViewer);
        } else if (visibilidadeComentarios === 'todos_marcados') {
          canManageConversas = Boolean(isAuthorOfRow || isMasterAdminViewer || isMarkedColabOfRow);
        } else {
          canManageConversas = Boolean(isAuthorOfRow);
        }

        if (canManageConversas) {
          totalConversas = comRespostas.length;
          temConversas = totalConversas > 0;

          if (temConversas) {
            ultimaRespostaAt = comRespostas[comRespostas.length - 1].created_at;
            let readTime = 0;
            const staffKeys = new Set([colabMetaId, userSlugMeta, currentUserId].filter(Boolean));
            staffKeys.forEach(k => {
              if (merged.leituras[k]) {
                const t = new Date(merged.leituras[k]).getTime();
                if (t > readTime) readTime = t;
              }
            });

            const incomingMessages = comRespostas.filter(r => !r.is_admin);
            const unreads = incomingMessages.filter(r => new Date(r.created_at).getTime() > readTime);
            unreadCount = unreads.length;
            hasUnread = unreadCount > 0;

            if (hasUnread) {
              staffKeys.forEach(k => {
                delete merged.leituras[k];
              });
              merged._has_unread_reply = true;
            }
          }
        } else {
          // Colaborador que NÃO enviou o comunicado:
          // A lógica de conversa individual deve aparecer somente para o colaborador que enviou e quem comentou
          const myThreadMessages = comRespostas.filter(r => 
            userStaffCandidateIds.has(String(r.remetente_id).replace(/^f_?/, '').toLowerCase()) ||
            (r.is_admin && userStaffCandidateIds.has(String(r.destinatario_id || '').replace(/^f_?/, '').toLowerCase()))
          );

          totalConversas = myThreadMessages.length;
          temConversas = totalConversas > 0;

          if (temConversas) {
            ultimaRespostaAt = myThreadMessages[myThreadMessages.length - 1].created_at;
            let readTime = 0;
            const staffKeys = new Set([colabMetaId, userSlugMeta, currentUserId].filter(Boolean));
            staffKeys.forEach(k => {
              if (merged.leituras[k]) {
                const t = new Date(merged.leituras[k]).getTime();
                if (t > readTime) readTime = t;
              }
            });

            const incomingMessages = myThreadMessages.filter(r => r.is_admin);
            const unreads = incomingMessages.filter(r => new Date(r.created_at).getTime() > readTime);
            unreadCount = unreads.length;
            hasUnread = unreadCount > 0;

            if (hasUnread) {
              staffKeys.forEach(k => {
                delete merged.leituras[k];
              });
              merged._has_unread_reply = true;
            }
          }
        }
      }

      const formattedRespostas = comRespostas.map((r: any) => {
        let reacoes = Array.isArray(r.reacoes) ? r.reacoes : [];
        let anexos = Array.isArray(r.anexos) ? r.anexos : [];
        if (reacoes.length === 0 && anexos.length > 0) {
          const rxItem = anexos.find((a: any) => typeof a === 'object' && a !== null && a.__reactions__);
          if (rxItem && Array.isArray(rxItem.__reactions__)) {
            reacoes = rxItem.__reactions__;
          }
        }
        const cleanAnexos = anexos.filter((a: any) => !(typeof a === 'object' && a !== null && (a.__reactions__ || a.__author__)));
        return {
          ...r,
          anexos: cleanAnexos,
          reacoes
        };
      });

      if (isFamilyOrStudent) {
        const studentKeys = new Set([studentParamId, alunoMetaId, responsavelParamId, currentUserId, userSlugMeta].filter(Boolean));
        const rawStudentThread = comRespostas.filter((r: any) =>
          studentKeys.has(String(r.remetente_id)) ||
          studentKeys.has(String(r.remetente_id || '').replace(/^f_?/, '')) ||
          Boolean(r.destinatario_id && studentKeys.has(String(r.destinatario_id)))
        );
        merged.respostas = isThreadOwnedByGuardianViewer(rawStudentThread)
          ? formattedRespostas.filter((r: any) => 
              studentKeys.has(String(r.remetente_id)) ||
              studentKeys.has(String(r.remetente_id || '').replace(/^f_?/, '')) ||
              Boolean(r.destinatario_id && studentKeys.has(String(r.destinatario_id)))
            )
          : [];
        if (merged.autorizacao) {
          merged.autorizacao = sanitizeAutorizacaoForViewer(merged.autorizacao, studentKeys);
          if (merged.dados?.autorizacao) {
            merged.dados = { ...merged.dados, autorizacao: merged.autorizacao };
          }
        }
        if (merged.enquete) {
          merged.enquete = sanitizeEnqueteForViewer(merged.enquete, studentKeys);
          if (merged.dados?.enquete) {
            merged.dados = { ...merged.dados, enquete: merged.enquete };
          }
        }
        // Enxugar payload de leituras/ciencias para contas familiares (não trafegar centenas de recibos de outros alunos da escola)
        if (!isAdmin) {
          const isViewerKey = (k: string) => {
            if (studentKeys.has(k)) return true;
            for (const sk of studentKeys) {
              if (k === `aluno_${sk}` || k.startsWith(`${sk}_`) || k.endsWith(`_${sk}`)) return true;
            }
            return false;
          };
          if (merged.leituras && typeof merged.leituras === 'object') {
            const scopedLeituras: Record<string, any> = {};
            for (const [k, v] of Object.entries(merged.leituras)) {
              if (isViewerKey(k)) scopedLeituras[k] = v;
            }
            merged.leituras = scopedLeituras;
            if (merged.dados?.leituras) {
              merged.dados = { ...merged.dados, leituras: scopedLeituras };
            }
          }
          if (merged.ciencias && typeof merged.ciencias === 'object') {
            const scopedCiencias: Record<string, any> = {};
            for (const [k, v] of Object.entries(merged.ciencias)) {
              if (isViewerKey(k)) scopedCiencias[k] = v;
            }
            merged.ciencias = scopedCiencias;
            if (merged.dados?.ciencias) {
              merged.dados = { ...merged.dados, ciencias: scopedCiencias };
            }
          }
          if (Array.isArray(merged.leituras_alunos_ids)) {
            merged.leituras_alunos_ids = merged.leituras_alunos_ids.filter((id: string) => studentKeys.has(String(id)));
          }
        }
      } else {
        const userStaffCandidateIds = viewerStaffCandidateIds;
        const userStaffName = viewerStaffName;
        const rowAutorId = String(row.dados?.autorId || row.autorId || row.dados?.autor_id || '').replace(/^f_?/, '').trim().toLowerCase();
        const rowAutorNome = normalizeText(row.autor || row.dados?.autor || row.dados?.autorNome || '');

        const isAuthorOfRow = Boolean(
          (rowAutorId && userStaffCandidateIds.has(rowAutorId)) ||
          (rowAutorNome && userStaffName && rowAutorNome === userStaffName)
        );

        const rowMarkedColabs = [
          ...(Array.isArray(row.dados?.colaboradoresIds) ? row.dados.colaboradoresIds : []),
          ...(Array.isArray(row.dados?.funcionariosIds) ? row.dados.funcionariosIds : []),
          ...(Array.isArray(row.colaboradoresIds) ? row.colaboradoresIds : []),
          ...(Array.isArray(row.funcionariosIds) ? row.funcionariosIds : []),
        ].map((id: any) => String(id || '').replace(/^f_?/, '').trim().toLowerCase()).filter(Boolean);
        const isMarkedColabOfRow = rowMarkedColabs.some((mId: string) => userStaffCandidateIds.has(mId));

        let canManageConversas = false;
        if (visibilidadeComentarios === 'autor') {
          canManageConversas = Boolean(isAuthorOfRow);
        } else if (visibilidadeComentarios === 'autor_admin') {
          canManageConversas = Boolean(isAuthorOfRow || isMasterAdminViewer);
        } else if (visibilidadeComentarios === 'todos_marcados') {
          canManageConversas = Boolean(isAuthorOfRow || isMasterAdminViewer || isMarkedColabOfRow);
        } else {
          canManageConversas = Boolean(isAuthorOfRow);
        }

        if (canManageConversas) {
          merged.respostas = formattedRespostas;
        } else {
          // Colaborador/Admin sem permissão de visualizar comentários alheios neste comunicado: só recebe sua própria conversa se tiver comentado
          merged.respostas = formattedRespostas.filter((r: any) => 
            userStaffCandidateIds.has(String(r.remetente_id).replace(/^f_?/, '').toLowerCase()) ||
            (r.is_admin && userStaffCandidateIds.has(String(r.destinatario_id || '').replace(/^f_?/, '').toLowerCase()))
          );
        }
      }

      // Consolidar curtidas (incluindo relatórios filhos STU -> COLAB) e calcular contagem/status para o viewer
      const colabExtraCurtidas = extraCurtidasByColab.get(String(row.id)) || [];
      const fullCurtidas = colabExtraCurtidas.length > 0
        ? mergeCurtidasLists(merged.curtidas, colabExtraCurtidas)
        : normalizeCurtidasList(merged.curtidas);

      const viewerCurtidaIds = isFamilyOrStudent
        ? buildCandidateViewerIds([studentParamId, alunoMetaId, responsavelParamId, currentUserId, userSlugMeta])
        : buildCandidateViewerIds(Array.from(viewerStaffCandidateIds));

      merged.curtidas_count = fullCurtidas.length;
      merged.curtido_por_mim = fullCurtidas.some(entry => isCurtidaFromViewer(entry, viewerCurtidaIds));
      if (isFamilyOrStudent && !isAdmin) {
        const ownCurtidas = fullCurtidas.filter(entry => isCurtidaFromViewer(entry, viewerCurtidaIds));
        merged.curtidas = ownCurtidas;
        if (merged.dados) {
          merged.dados = {
            ...merged.dados,
            curtidas: ownCurtidas,
            curtidas_count: fullCurtidas.length,
            curtido_por_mim: merged.curtido_por_mim,
          };
        }
      } else {
        merged.curtidas = fullCurtidas;
        if (merged.dados) {
          merged.dados = {
            ...merged.dados,
            curtidas: fullCurtidas,
            curtidas_count: fullCurtidas.length,
            curtido_por_mim: merged.curtido_por_mim,
          };
        }
      }

      merged.conversas_info = {
        tem_conversas: temConversas || totalConversas > 0 || (Array.isArray(merged.respostas) && merged.respostas.length > 0),
        has_unread: hasUnread,
        nao_lidas: unreadCount,
        total: Math.max(totalConversas, merged.respostas?.length || 0),
        ultima_resposta_at: ultimaRespostaAt
      };

     return merged;
  });

  let filtered = normalized;
  if (isFamilyOrStudent) {
    filtered = normalized.filter((c: any) =>
      c.destino !== 'interno' &&
      c.destino !== 'funcionarios' &&
      (!c.status || c.status === 'enviado')
    );
  } else if (!isAdmin) {
    filtered = normalized.filter((c: any) => !c.isSaudacao && !c.dados?.isSaudacao && c.titulo !== 'Mensagem de Boas-vindas');
  }

  // Optimization disabled: Modals rely on the complete payload
  // if (!idParam) {
  //   filtered = filtered.map((c: any) => {
  //     delete c.conteudo;
  //     delete c.texto;
  //     delete c.anexos;
  //     if (c.dados) {
  //       delete c.dados.conteudo;
  //       delete c.dados.texto;
  //       delete c.dados.anexos;
  //       delete c.dados.respostas;
  //     }
  //     return c;
  //   });
  // }

  // Enriquecer nome da turma nas respostas de autorizações caso esteja gravado como código/ID da turma
  const hasAutorizacaoRespostas = filtered.some(
    (c: any) => (c.autorizacao?.respostas && Object.keys(c.autorizacao.respostas).length > 0) ||
               (c.dados?.autorizacao?.respostas && Object.keys(c.dados.autorizacao.respostas).length > 0)
  );
  if (hasAutorizacaoRespostas) {
    try {
      const { allTurmas } = await getCachedTurmasAndGrupos();
      if (allTurmas && allTurmas.length > 0) {
        const turmaNameByIdOrCode = new Map<string, string>();
        for (const t of allTurmas) {
          const tNome = String(t?.nome || t?.dados?.nome || '').trim();
          if (!tNome) continue;
          if (t.id) turmaNameByIdOrCode.set(String(t.id).trim(), tNome);
          if (t.codigo) turmaNameByIdOrCode.set(String(t.codigo).trim(), tNome);
          if (t.dados?.codigo) turmaNameByIdOrCode.set(String(t.dados.codigo).trim(), tNome);
        }
        filtered = filtered.map((c: any) => {
          const aut = c.autorizacao || c.dados?.autorizacao;
          if (!aut?.respostas) return c;
          let changed = false;
          const nextRespostas: Record<string, any> = {};
          for (const [k, resp] of Object.entries(aut.respostas as Record<string, any>)) {
            if (resp && resp.alunoTurma) {
              const rawT = String(resp.alunoTurma).trim();
              const resolvedT = turmaNameByIdOrCode.get(rawT);
              if (resolvedT && resolvedT !== rawT) {
                nextRespostas[k] = { ...resp, alunoTurma: resolvedT };
                changed = true;
                continue;
              }
            }
            nextRespostas[k] = resp;
          }
          if (!changed) return c;
          const nextAut = { ...aut, respostas: nextRespostas };
          return {
            ...c,
            autorizacao: nextAut,
            dados: c.dados ? { ...c.dados, autorizacao: nextAut } : c.dados
          };
        });
      }
    } catch (_) {}
  }

  // Registra em segundo plano o recebimento efetivo no feed (não bloqueante, ignora espelhamentos)
  const isEspelhamento = Boolean(searchParams.get('espelhar_colaborador') || searchParams.get('espelhar_aluno'));
  if (!isEspelhamento && !isAdminScopeRequest && filtered.length > 0) {
    const deliveredItems = filtered
      .filter((c: any) => !c.status || c.status === 'enviado')
      .slice(0, 30);

    if (deliveredItems.length > 0) {
      if (isFamilyOrStudent && alunoId) {
        const readerUid = responsavelParamId || alunoMetaId || currentUserId;
        const viewerPerfil: 'familiar' | 'aluno' =
          user.user_metadata?.perfil === 'Aluno' || user.user_metadata?.cargo === 'Aluno'
            ? 'aluno'
            : 'familiar';
        const cleanStu = String(alunoId).replace(/^(a_|_ALU)/i, '').trim();
        after(async () => {
          await recordFeedDeliveries(
            deliveredItems.map((c: any) => ({
              usuario_id: readerUid,
              perfil: viewerPerfil,
              content_type: 'comunicado',
              content_id: String(c.id),
              aluno_id: cleanStu || null,
              channel: 'feed',
            }))
          );
        });
      } else if (!isFamilyOrStudent && !isMasterAdminViewer) {
        const staffUid = colabMetaId || currentUserId;
        if (staffUid) {
          after(async () => {
            await recordFeedDeliveries(
              deliveredItems.map((c: any) => ({
                usuario_id: staffUid,
                perfil: 'colaborador',
                content_type: 'comunicado',
                content_id: String(c.id),
                aluno_id: null,
                channel: 'feed',
              }))
            );
          });
        }
      }
    }
  }

  return NextResponse.json(filtered, {
    headers: {
      'Cache-Control': 'private, max-age=5, stale-while-revalidate=15',
      'X-Total-Count': String(count ?? filtered.length),
      ...(hasMoreForClient !== null ? { 'X-Has-More': hasMoreForClient ? 'true' : 'false' } : {}),
    },
  })
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireStaff(request)
  if (errorResponse || !user) return errorResponse!

  const authHeader = request.headers.get('authorization') || ''
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.substring(7).trim() : undefined
  const authClient = await createProtectedClient(bearerToken)
  const supabase = authClient;

  const roleCtx = await resolveUserRole(request);
  if (!roleCtx.isStaff) {
    return NextResponse.json({ error: 'Acesso negado: Apenas colaboradores podem criar comunicados.' }, { status: 403 });
  }

  console.log("==> POST /api/comunicados CALLED!");
  try {
    const body = await request.json()
    console.log("==> POST body length:", Array.isArray(body) ? body.length : 'not array');
    if (Array.isArray(body)) {
      if (body.length === 0) {
        return NextResponse.json({ ok: true, count: 0 })
      }
      
      const builtRows = body.map(c => buildRow(c))
      const rows = await Promise.all(builtRows.map(async r => await enrichGruposRecipients(r)))
      let upsertRes = await supabase.from('comunicados').upsert(rows)
      if (upsertRes.error) {
        console.warn("==> authClient upsert warning, tentando supabaseServer:", upsertRes.error.message)
        upsertRes = await supabaseServer.from('comunicados').upsert(rows)
      }
      if (upsertRes.error) {
        console.error("==> UPSERT ERROR:", upsertRes.error);
        return NextResponse.json({ error: upsertRes.error.message }, { status: 400 })
      }
      console.log("==> UPSERT SUCCESS");
      
      after(async () => {
        const pushTasks: Array<() => Promise<any>> = [];
        for (const row of rows) {
          const rowStatus = row.dados?.status || (row as any).status || 'enviado';
          if (rowStatus !== 'enviado') continue;
          const isInterno = row.destino === 'interno';
          const isIndividualStudentReport = Boolean(
            (row.id && String(row.id).startsWith('AD-COM-REL-STU-')) ||
            row.tipoRelatorio === 'individual' ||
            row.dados?.tipoRelatorio === 'individual'
          );
          const { students, directColaboradores } = await getStudentTargetsForComunicados({
            ...(row.dados || {}),
            id: row.id,
            destino: row.destino,
            tipoRelatorio: row.tipoRelatorio || row.dados?.tipoRelatorio
          });
          
          if (!isInterno) {
            if (isIndividualStudentReport) {
              for (const student of students) {
                if (student.responsaveis_ids.length > 0) {
                  pushTasks.push(() =>
                    sendAgendaPushNotification({
                      type: 'comunicados',
                      itemId: String(row.id),
                      title: `📢 ${row.titulo}`,
                      message: `${row.autor} disponibilizou o relatório diário de ${formatFriendlyStudentName(student.aluno_nome)}. Confira!`,
                      targetUserIds: student.responsaveis_ids,
                      targetUrl: `/agenda-digital/${student.aluno_id}/comunicados?id=${row.id}`,
                      senderUserId: user.id,
                      metadata: {
                        aluno_id: student.aluno_id,
                        perfil_destino: 'familiar',
                        item_id: String(row.id),
                        rota: 'comunicados',
                        author: row.autor || user.user_metadata?.nome,
                        author_id: row.dados?.autorId || user.id,
                        author_cargo: row.dados?.autorCargo || user.user_metadata?.cargo,
                        author_foto: row.dados?.autorFoto || user.user_metadata?.foto,
                      }
                    }).catch(err => console.error("Push Error Report Batch:", err))
                  );
                }
              }
            } else if (students.length <= 5) {
              for (const student of students) {
                if (student.responsaveis_ids.length > 0) {
                  pushTasks.push(() =>
                    sendAgendaPushNotification({
                      type: 'comunicados',
                      itemId: String(row.id),
                      title: `📢 ${row.titulo}`,
                      message: `${row.autor} enviou uma mensagem para ${student.aluno_nome}`,
                      targetUserIds: student.responsaveis_ids,
                      targetUrl: `/agenda-digital/${student.aluno_id}/comunicados?id=${row.id}`,
                      senderUserId: user.id,
                      metadata: {
                        aluno_id: student.aluno_id,
                        perfil_destino: 'familiar',
                        item_id: String(row.id),
                        rota: 'comunicados',
                        author: row.autor || user.user_metadata?.nome,
                        author_id: row.dados?.autorId || user.id,
                        author_cargo: row.dados?.autorCargo || user.user_metadata?.cargo,
                        author_foto: row.dados?.autorFoto || user.user_metadata?.foto,
                      }
                    }).catch(err => console.error("Push Error:", err))
                  );
                }
              }
            } else {
              // Comunicado para a turma (> 5 alunos): personalizar com o nome de cada aluno
              for (const student of students) {
                if (student.responsaveis_ids && student.responsaveis_ids.length > 0) {
                  const nomeAluno = formatFriendlyStudentName(student.aluno_nome)
                  pushTasks.push(() =>
                    sendAgendaPushNotification({
                      type: 'comunicados',
                      itemId: String(row.id),
                      title: `📢 ${row.titulo}`,
                      message: `${row.autor} enviou um novo comunicado para a turma de ${nomeAluno}. Confira!`,
                      targetUserIds: student.responsaveis_ids,
                      targetUrl: `/agenda-digital/${student.aluno_id}/comunicados?id=${row.id}`,
                      senderUserId: user.id,
                      metadata: {
                        aluno_id: student.aluno_id,
                        perfil_destino: 'familiar',
                        item_id: String(row.id),
                        rota: 'comunicados',
                        author: row.autor || user.user_metadata?.nome,
                        author_id: row.dados?.autorId || user.id,
                        author_cargo: row.dados?.autorCargo || user.user_metadata?.cargo,
                        author_foto: row.dados?.autorFoto || user.user_metadata?.foto,
                      }
                    }).catch(err => console.error("Push Error Turma Batch:", err))
                  );
                }
              }
            }
          }

          if (directColaboradores.length > 0 && !isIndividualStudentReport) {
            pushTasks.push(() =>
              sendAgendaPushNotification({
                type: 'comunicados',
                itemId: String(row.id),
                title: `📢 ${row.titulo}`,
                message: `Você tem uma nova mensagem enviada por ${row.autor}.`,
                targetUserIds: directColaboradores,
                targetUrl: `/agenda-digital/colaborador/comunicados?id=${row.id}`,
                senderUserId: user.id,
                metadata: {
                  perfil_destino: 'colaborador',
                  item_id: String(row.id),
                  rota: 'comunicados',
                  targetUrl: `/agenda-digital/colaborador/comunicados?id=${row.id}`,
                  author: row.autor || user.user_metadata?.nome,
                  author_id: row.dados?.autorId || user.id,
                  author_cargo: row.dados?.autorCargo || user.user_metadata?.cargo,
                  author_foto: row.dados?.autorFoto || user.user_metadata?.foto,
                }
              }).catch(err => console.error("Push Error Colab:", err))
            );
          }
        }
        const BATCH_SIZE = 35;
        for (let i = 0; i < pushTasks.length; i += BATCH_SIZE) {
          await Promise.allSettled(pushTasks.slice(i, i + BATCH_SIZE).map(fn => fn()));
        }
      });
      
      return NextResponse.json({ ok: true, count: rows.length })
    }
    const builtRow = buildRow(body)
    const row = await enrichGruposRecipients(builtRow)
    const { data, error } = await supabase.from('comunicados').upsert(row).select().single()
    if (error) {
      console.error("UPSERT SINGLE ERROR:", error);
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    
    // 1. Criar Cobrança Asaas se existir (Pseudo-Rollback)
    let cobrancaError = false;
    let cobrancaErrorMessage = '';
    
    const cobrancasToSave: any[] = [];
    if (Array.isArray(body.cobrancas) && body.cobrancas.length > 0) {
      cobrancasToSave.push(...body.cobrancas);
    } else if (body.cobranca && body.cobranca.valor) {
      cobrancasToSave.push(body.cobranca);
    }

    if (cobrancasToSave.length > 0 && data.destino !== 'interno') {
       try {
         const { students } = await getStudentTargetsForComunicados({
           ...(data.dados || {}),
           id: data.id,
           destino: data.destino
         });

         // Limpar cobranças antigas se for edição para evitar duplicatas
         const { data: existingCobs } = await supabaseServer
           .from('agenda_cobrancas')
           .select('id')
           .eq('comunicado_id', String(data.id));

         if (existingCobs && existingCobs.length > 0) {
           const existingCobIds = existingCobs.map((c: any) => c.id);
           await supabaseServer.from('agenda_cobrancas_destinatarios').delete().in('cobranca_id', existingCobIds);
           await supabaseServer.from('agenda_cobrancas').delete().eq('comunicado_id', String(data.id));
         }

         for (const cob of cobrancasToSave) {
           if (!cob || !cob.valor) continue;
           const cobrancaObj = {
             comunicado_id: String(data.id),
             titulo: cob.titulo || 'Cobrança',
             valor: typeof cob.valor === 'string' ? parseFloat(cob.valor.replace(',', '.')) : Number(cob.valor),
             vencimento: cob.vencimento
           };
           
           const { data: cobrancaSalva, error: cobrancaErr } = await supabaseServer.from('agenda_cobrancas').insert(cobrancaObj).select().single();
           
           if (cobrancaErr) {
              cobrancaError = true;
              cobrancaErrorMessage = cobrancaErr.message;
              break;
           } else if (cobrancaSalva && students.length > 0) {
              const destinatariosToInsert = students.map((s: any) => ({
                cobranca_id: cobrancaSalva.id,
                destinatario_id: s.aluno_id,
                destinatario_nome: s.aluno_nome,
                status: 'PENDING'
              }));
              
              const { error: destErr } = await supabaseServer.from('agenda_cobrancas_destinatarios').insert(destinatariosToInsert);
              if (destErr) {
                cobrancaError = true;
                cobrancaErrorMessage = destErr.message;
                break;
              }
           }
         }
       } catch (err: any) {
         console.error('Erro ao salvar cobranças anexadas:', err);
         cobrancaError = true;
         cobrancaErrorMessage = err.message || 'Erro desconhecido ao salvar cobranças';
       }
    }

    // 2. Se a cobrança falhou, faz Rollback do Comunicado e aborta!
    if (cobrancaError) {
      await supabase.from('comunicados').delete().eq('id', data.id);
      console.error("ROLLBACK APLICADO: Comunicado deletado pois a cobrança falhou.", cobrancaErrorMessage);
      return NextResponse.json({ error: `Falha ao criar cobrança anexada. O comunicado foi cancelado. Erro: ${cobrancaErrorMessage}` }, { status: 400 });
    }

    // 3. Disparar Push em background apenas se tudo deu certo e o comunicado está enviado
    const singleStatus = data.dados?.status || data.status || 'enviado';
    if (singleStatus === 'enviado') {
      after(async () => {
        const isInterno = data.destino === 'interno';
        const isIndividualStudentReport = Boolean(
          (data.id && String(data.id).startsWith('AD-COM-REL-STU-')) ||
          data.tipoRelatorio === 'individual' ||
          data.dados?.tipoRelatorio === 'individual'
        );
        const { students, directColaboradores } = await getStudentTargetsForComunicados({
          ...(data.dados || {}),
          id: data.id,
          destino: data.destino,
          tipoRelatorio: data.tipoRelatorio || data.dados?.tipoRelatorio
        });
        console.log(`[Push Comunicado][${data.id}] students=${students.length} colaboradores=${directColaboradores.length} destino=${data.destino} funcionariosIds=${JSON.stringify(data.dados?.funcionariosIds || [])}`);
        const pushTasks: Array<() => Promise<any>> = [];
        
        if (!isInterno) {
          if (isIndividualStudentReport) {
            for (const student of students) {
              if (student.responsaveis_ids.length > 0) {
                pushTasks.push(() =>
                  sendAgendaPushNotification({
                    type: 'comunicados',
                    itemId: String(data.id),
                    title: `📢 ${data.titulo}`,
                    message: `${data.autor} disponibilizou o relatório diário de ${formatFriendlyStudentName(student.aluno_nome)}. Confira!`,
                    targetUserIds: student.responsaveis_ids,
                    targetUrl: `/agenda-digital/${student.aluno_id}/comunicados?id=${data.id}`,
                    senderUserId: user.id,
                    metadata: {
                      aluno_id: student.aluno_id,
                      perfil_destino: 'familiar',
                      item_id: String(data.id),
                      rota: 'comunicados',
                      author: data.autor || user.user_metadata?.nome,
                      author_id: data.dados?.autorId || user.id,
                      author_cargo: data.dados?.autorCargo || user.user_metadata?.cargo,
                      author_foto: data.dados?.autorFoto || user.user_metadata?.foto,
                    }
                  }).catch(err => console.error("Push Error Report Single:", err))
                );
              }
            }
          } else if (students.length <= 5) {
            for (const student of students) {
              if (student.responsaveis_ids.length > 0) {
                pushTasks.push(() =>
                  sendAgendaPushNotification({
                    type: 'comunicados',
                    itemId: String(data.id),
                    title: `📢 ${data.titulo}`,
                    message: `${data.autor} enviou uma mensagem para ${student.aluno_nome}`,
                    targetUserIds: student.responsaveis_ids,
                    targetUrl: `/agenda-digital/${student.aluno_id}/comunicados?id=${data.id}`,
                    senderUserId: user.id,
                    metadata: {
                      aluno_id: student.aluno_id,
                      perfil_destino: 'familiar',
                      item_id: String(data.id),
                      rota: 'comunicados',
                      author: data.autor || user.user_metadata?.nome,
                      author_id: data.dados?.autorId || user.id,
                      author_cargo: data.dados?.autorCargo || user.user_metadata?.cargo,
                      author_foto: data.dados?.autorFoto || user.user_metadata?.foto,
                    }
                  }).catch(err => console.error("Push Error:", err))
                );
              }
            }
          } else {
            // Comunicado para a turma (> 5 alunos): personalizar com o nome de cada aluno
            for (const student of students) {
              if (student.responsaveis_ids && student.responsaveis_ids.length > 0) {
                const nomeAluno = formatFriendlyStudentName(student.aluno_nome)
                pushTasks.push(() =>
                  sendAgendaPushNotification({
                    type: 'comunicados',
                    itemId: String(data.id),
                    title: `📢 ${data.titulo}`,
                    message: `${data.autor} enviou um novo comunicado para a turma de ${nomeAluno}. Confira!`,
                    targetUserIds: student.responsaveis_ids,
                    targetUrl: `/agenda-digital/${student.aluno_id}/comunicados?id=${data.id}`,
                    senderUserId: user.id,
                    metadata: {
                      aluno_id: student.aluno_id,
                      perfil_destino: 'familiar',
                      item_id: String(data.id),
                      rota: 'comunicados',
                      author: data.autor || user.user_metadata?.nome,
                      author_id: data.dados?.autorId || user.id,
                      author_cargo: data.dados?.autorCargo || user.user_metadata?.cargo,
                      author_foto: data.dados?.autorFoto || user.user_metadata?.foto,
                    }
                  }).catch(err => console.error("Push Error Turma:", err))
                );
              }
            }
          }
        }

        if (directColaboradores.length > 0 && !isIndividualStudentReport) {
          console.log(`[Push Comunicado][${data.id}] Enviando push para ${directColaboradores.length} colaboradores:`, directColaboradores.slice(0, 10));
          pushTasks.push(() =>
            sendAgendaPushNotification({
              type: 'comunicados',
              itemId: String(data.id),
              title: `📢 ${data.titulo}`,
              message: `Você tem uma nova mensagem enviada por ${data.autor}.`,
              targetUserIds: directColaboradores,
              targetUrl: `/agenda-digital/colaborador/comunicados?id=${data.id}`,
              senderUserId: user.id,
              metadata: {
                perfil_destino: 'colaborador',
                item_id: String(data.id),
                rota: 'comunicados',
                targetUrl: `/agenda-digital/colaborador/comunicados?id=${data.id}`,
                author: data.autor || user.user_metadata?.nome,
                author_id: data.dados?.autorId || user.id,
                author_cargo: data.dados?.autorCargo || user.user_metadata?.cargo,
                author_foto: data.dados?.autorFoto || user.user_metadata?.foto,
              }
            }).catch(err => console.error("Push Error Colab:", err))
          );
        } else {
          console.log(`[Push Comunicado][${data.id}] Nenhum colaborador para push. dados.funcionariosIds=${JSON.stringify(data.dados?.funcionariosIds)}, dados.colaboradoresIds=${JSON.stringify(data.dados?.colaboradoresIds)}`);
        }
        
        const BATCH_SIZE = 35;
        for (let i = 0; i < pushTasks.length; i += BATCH_SIZE) {
          await Promise.allSettled(pushTasks.slice(i, i + BATCH_SIZE).map(fn => fn()));
        }
      });
    }

    return NextResponse.json(normalizeRow(data), { status: 201 })
  } catch (e: any) {
    console.error("POST CATCH ERROR:", e);
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function PUT(request: Request) {
  const { user, perfil: authPerfil, cargo: authCargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !user) return errorResponse!

  const authClient = await createProtectedClient();
  const supabase = authClient;

  const perfil = authPerfil || '';
  const cargo = authCargo || '';
  if (perfil === 'Família' || perfil === 'Responsável' || cargo === 'Responsável' || cargo === 'Aluno' || perfil === 'Aluno') {
    return NextResponse.json({ error: 'Acesso negado: Permissão insuficiente.' }, { status: 403 });
  }

  try {
    const body = await request.json()
    const id = body?.id
    const incomingDados = body?.dados && typeof body.dados === 'object' ? body.dados : body
    if (!id || (!incomingDados && !body?.updatedStudentReport)) {
      return NextResponse.json({ error: 'id and dados required' }, { status: 400 })
    }

    const { data: existingCom } = await supabaseServer
      .from('comunicados')
      .select('id, titulo, texto, autor, data, destino, fixado, dados, created_at')
      .eq('id', id)
      .maybeSingle()

    if (!existingCom) {
      return NextResponse.json({ error: 'Comunicado não encontrado.' }, { status: 404 })
    }

    const normalize = (s?: string) =>
      (s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const pNorm = normalize(perfil);
    const cNorm = normalize(cargo);
    const adminRoles = [
      'administrador', 'admin', 'administrador master', 'master',
      'diretor geral', 'diretora geral', 'diretor', 'diretora', 'direcao', 'diretoria',
      'coordenador', 'coordenadora', 'coordenador(a) pedagogico(a)', 'gestor', 'auxiliar administrativo'
    ];
    let isAdmin = adminRoles.some(r => 
      pNorm === r || cNorm === r || 
      pNorm.includes('administrador') || cNorm.includes('administrador master') || 
      pNorm.includes('diretor geral') || cNorm.includes('diretor geral') ||
      pNorm.includes('coordenad') || cNorm.includes('coordenad')
    );

    if (!isAdmin) {
      const userCandidateIds = new Set<string>([
        String(user.id),
        String(user.user_metadata?.id || ''),
        String(user.user_metadata?.colaborador_id || ''),
        String(user.user_metadata?.system_user_id || ''),
        String(user.user_metadata?.uid_legacy || '')
      ].filter(Boolean).map(s => s.replace(/^f_?/, '').trim().toLowerCase()));

      const userCandidateNames = new Set<string>(
        [user.user_metadata?.nome, user.user_metadata?.name]
          .filter(Boolean)
          .map((n: any) => normalize(String(n)))
      );

      const comAutorId = String(existingCom?.dados?.autorId || (existingCom as any)?.autor_id || '').replace(/^f_?/, '').trim().toLowerCase();
      const comAutorNome = normalize(existingCom?.autor || existingCom?.dados?.autorNome || existingCom?.dados?.autor);

      let isAuthor = Boolean(
        (comAutorId && userCandidateIds.has(comAutorId)) ||
        (comAutorNome && userCandidateNames.has(comAutorNome))
      );

      if (!isAuthor) {
        // Fallback: buscar vínculo em system_users caso user_metadata não tenha o ID legado do colaborador
        const userEmail = (user.email || user.user_metadata?.email || '').trim().toLowerCase();
        let sysQuery = supabaseServer
          .from('system_users')
          .select('id, email, nome, perfil, cargo, status, auth_id, dados')
          .or('status.is.null,status.not.ilike.inativo');
        if (userEmail) {
          sysQuery = sysQuery.or(`id.eq."${user.id}",auth_id.eq."${user.id}",email.ilike."${userEmail}"`);
        } else {
          sysQuery = sysQuery.or(`id.eq."${user.id}",auth_id.eq."${user.id}"`);
        }
        const { data: sysRows } = await sysQuery.limit(5);
        for (const su of sysRows || []) {
          if (String(su.status || 'ativo').trim().toLowerCase() === 'inativo') continue;
          const suPerfil = normalize(su.perfil);
          const suCargo = normalize(su.cargo);
          if (adminRoles.some(r => suPerfil === r || suCargo === r || suPerfil.includes('administrador') || suCargo.includes('administrador master') || suPerfil.includes('diretor geral') || suCargo.includes('diretor geral') || suPerfil.includes('coordenad') || suCargo.includes('coordenad'))) {
            isAdmin = true;
            break;
          }
          [su.id, su.auth_id, su.dados?.id, su.dados?.auth_id, su.dados?.uid_legacy, su.dados?.colaborador_id]
            .filter(Boolean)
            .forEach((cid: any) => userCandidateIds.add(String(cid).replace(/^f_?/, '').trim().toLowerCase()));
          if (su.nome) userCandidateNames.add(normalize(su.nome));
        }
        if (!isAdmin) {
          isAuthor = Boolean(
            (comAutorId && userCandidateIds.has(comAutorId)) ||
            (comAutorNome && userCandidateNames.has(comAutorNome))
          );
        }
      }

      if (!isAdmin && !isAuthor) {
        return NextResponse.json({ error: 'Acesso negado: Apenas quem enviou o comunicado ou um administrador pode editá-lo.' }, { status: 403 });
      }
    }

    // Edição cirúrgica de relatório individual de um aluno (sincroniza o comunicado consolidado COLAB e o individual STU)
    if (body?.updatedStudentReport) {
      const { studentId, studentPayload, updatedAnexoStr } = body.updatedStudentReport;
      if (!studentId || !studentPayload) {
        return NextResponse.json({ error: 'studentId and studentPayload required' }, { status: 400 });
      }

      const cleanTargetStuId = String(studentId).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase();

      const sanitizedStudentPayload = {
        ...studentPayload,
        studentInfo: studentPayload.studentInfo ? {
          ...studentPayload.studentInfo,
          avatarUrl: (studentPayload.studentInfo.avatarUrl && String(studentPayload.studentInfo.avatarUrl).startsWith('data:'))
            ? null
            : studentPayload.studentInfo.avatarUrl
        } : studentPayload.studentInfo
      };

      const matchesAnexoStudent = (anexoItem: any): boolean => {
        const aStr = typeof anexoItem === 'string' ? anexoItem : String(anexoItem?.url || '');
        if (!aStr.includes('payload:')) return false;
        try {
          const parts = aStr.split('|');
          const pPart = parts.find((p: string) => p.startsWith('payload:'));
          if (!pPart) return false;
          const parsed = JSON.parse(pPart.substring(8));
          const pStuId = String(parsed?.studentInfo?.id || Object.keys(parsed?.values || {})[0] || '')
            .replace(/^a_?/, '')
            .replace(/^_*(ALU)?/, '')
            .trim()
            .toLowerCase();
          return Boolean(pStuId && pStuId === cleanTargetStuId);
        } catch {
          return false;
        }
      };

      const buildUpdatedAnexoFromExisting = (existingAnexoStr: string, fallbackPrefix: string) => {
        const parts = String(existingAnexoStr || '').split('|');
        const prefix = parts[0] || fallbackPrefix;
        return `${prefix}|payload:${JSON.stringify(sanitizedStudentPayload)}|report-payload`;
      };

      const existingDados = typeof existingCom.dados === 'string'
        ? (() => { try { return JSON.parse(existingCom.dados); } catch { return {}; } })()
        : (existingCom.dados || {});
      const currentAnexos = Array.isArray(existingDados.anexos) ? [...existingDados.anexos] : [];

      let previousStudentPayload: any = null;
      let replacedInPrimary = false;
      const updatedPrimaryAnexos = currentAnexos.map((item: any) => {
        if (matchesAnexoStudent(item)) {
          replacedInPrimary = true;
          const aStr = typeof item === 'string' ? item : String(item?.url || '');
          try {
            const pPart = aStr.split('|').find((p: string) => p.startsWith('payload:'));
            if (pPart) previousStudentPayload = JSON.parse(pPart.substring(8));
          } catch {}
          return updatedAnexoStr
            ? stripInlineBase64FromAnexos([updatedAnexoStr])[0]
            : buildUpdatedAnexoFromExisting(aStr, `Relatório Personalizado: ${sanitizedStudentPayload?.studentInfo?.name || 'Aluno'}`);
        }
        return item;
      });

      if (!replacedInPrimary && currentAnexos.length === 1 && String(id).startsWith('AD-COM-REL-STU-')) {
        const aStr = typeof currentAnexos[0] === 'string' ? currentAnexos[0] : '';
        try {
          const pPart = aStr.split('|').find((p: string) => p.startsWith('payload:'));
          if (pPart) previousStudentPayload = JSON.parse(pPart.substring(8));
        } catch {}
        updatedPrimaryAnexos[0] = updatedAnexoStr
          ? stripInlineBase64FromAnexos([updatedAnexoStr])[0]
          : buildUpdatedAnexoFromExisting(aStr, `Relatório Personalizado: ${sanitizedStudentPayload?.template?.name || 'Relatório Diário'}`);
      }

      const newPrimaryDados = {
        ...existingDados,
        anexos: stripInlineBase64FromAnexos(updatedPrimaryAnexos)
      };

      const { data: updatedPrimaryRow, error: primaryErr } = await supabaseServer
        .from('comunicados')
        .update({
          dados: newPrimaryDados,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (primaryErr) {
        return NextResponse.json({ error: primaryErr.message }, { status: 400 });
      }

      const isConsolidated = String(id).startsWith('AD-COM-REL-COLAB-') || String(id).startsWith('AD-COM-REL-TURMA-') || (String(id).startsWith('AD-COM-REL-') && !String(id).startsWith('AD-COM-REL-STU-'));
      if (isConsolidated) {
        try {
          const candidateStuIds = new Set<string>();
          if (Array.isArray(existingDados.stuIds)) {
            existingDados.stuIds.forEach((sId: string) => {
              if (sId) candidateStuIds.add(String(sId));
            });
          }

          let stuRowsToInspect: any[] = [];
          if (candidateStuIds.size > 0) {
            const directMatchIds = Array.from(candidateStuIds).filter(sId => {
              const parts = sId.split('-');
              if (parts.length >= 6) {
                const embId = String(parts[5] || '').replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase();
                return embId === cleanTargetStuId;
              }
              return false;
            });

            const idsToQuery = directMatchIds.length > 0 ? directMatchIds : Array.from(candidateStuIds);
            const { data: fetchedStus } = await supabaseServer
              .from('comunicados')
              .select('id, dados')
              .in('id', idsToQuery);
            if (fetchedStus) stuRowsToInspect = fetchedStus;
          }

          if (stuRowsToInspect.length === 0) {
            const idMatch = String(id).match(/AD-COM-REL-[A-Za-z]+-(\d+)/);
            const colabTs = idMatch ? parseInt(idMatch[1], 10) : null;
            const baseTime = colabTs || ((existingCom as any).created_at ? new Date((existingCom as any).created_at).getTime() : (existingDados.dataEnvio ? new Date(existingDados.dataEnvio).getTime() : Date.now()));
            const minDate = new Date(baseTime - 15 * 60000).toISOString();
            const maxDate = new Date(baseTime + 15 * 60000).toISOString();

            const { data: stusByDate } = await supabaseServer
              .from('comunicados')
              .select('id, dados, created_at, autor')
              .ilike('id', 'AD-COM-REL-STU-%')
              .gte('created_at', minDate)
              .lte('created_at', maxDate);

            let stusByPrefix: any[] = [];
            if (colabTs) {
              const tsPrefix = String(colabTs).substring(0, 8);
              const { data: prefixData } = await supabaseServer
                .from('comunicados')
                .select('id, dados, created_at, autor')
                .ilike('id', `AD-COM-REL-STU-${tsPrefix}%`);
              if (prefixData) stusByPrefix = prefixData;
            }

            const map = new Map<string, any>();
            (stusByDate || []).forEach((s: any) => map.set(s.id, s));
            stusByPrefix.forEach((s: any) => map.set(s.id, s));
            stuRowsToInspect = Array.from(map.values());
          }

          for (const stuRow of stuRowsToInspect) {
            const stuDados = typeof stuRow.dados === 'string'
              ? (() => { try { return JSON.parse(stuRow.dados); } catch { return {}; } })()
              : (stuRow.dados || {});

            const stuParts = String(stuRow.id || '').split('-');
            const stuAluId = stuParts.length >= 6
              ? String(stuParts[5] || '').replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase()
              : '';
            const stuDadosAlunos = (stuDados.alunosIds || []).map((aId: any) =>
              String(aId).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase()
            );
            const stuAnexos = Array.isArray(stuDados.anexos) ? stuDados.anexos : [];

            const isMatchingStudent =
              (stuAluId && stuAluId === cleanTargetStuId) ||
              stuDadosAlunos.includes(cleanTargetStuId) ||
              stuAnexos.some((a: any) => matchesAnexoStudent(a));

            if (isMatchingStudent) {
              const templateName = sanitizedStudentPayload?.template?.name || 'Relatório de Rotina';
              const existingFirstAnexo = typeof stuAnexos[0] === 'string' ? stuAnexos[0] : '';
              const updatedStuAnexo = buildUpdatedAnexoFromExisting(
                existingFirstAnexo,
                `Relatório Personalizado: ${templateName}`
              );
              const updatedStuDados = {
                ...stuDados,
                anexos: stripInlineBase64FromAnexos([updatedStuAnexo])
              };
              await supabaseServer
                .from('comunicados')
                .update({
                  dados: updatedStuDados,
                  updated_at: new Date().toISOString()
                })
                .eq('id', stuRow.id);
            }
          }
        } catch (syncErr) {
          console.error('Erro ao sincronizar relatório individual do aluno (STU):', syncErr);
        }
      } else if (String(id).startsWith('AD-COM-REL-STU-')) {
        try {
          const sMatch = String(id).match(/AD-COM-REL-STU-(\d+)-/);
          const stuTs = sMatch ? parseInt(sMatch[1], 10) : null;
          if (stuTs) {
            const tsPrefix = String(stuTs).substring(0, 7);
            const { data: colabCandidates } = await supabaseServer
              .from('comunicados')
              .select('id, dados')
              .ilike('id', `AD-COM-REL-COLAB-${tsPrefix}%`);

            for (const colabRow of colabCandidates || []) {
              const colabDados = typeof colabRow.dados === 'string'
                ? (() => { try { return JSON.parse(colabRow.dados); } catch { return {}; } })()
                : (colabRow.dados || {});
              const colabAnexos = Array.isArray(colabDados.anexos) ? colabDados.anexos : [];
              let foundInColab = false;
              const newColabAnexos = colabAnexos.map((item: any) => {
                if (matchesAnexoStudent(item)) {
                  foundInColab = true;
                  const aStr = typeof item === 'string' ? item : String(item?.url || '');
                  return buildUpdatedAnexoFromExisting(aStr, `Relatório Personalizado: ${sanitizedStudentPayload?.studentInfo?.name || 'Aluno'}`);
                }
                return item;
              });
              if (foundInColab) {
                await supabaseServer
                  .from('comunicados')
                  .update({
                    dados: { ...colabDados, anexos: stripInlineBase64FromAnexos(newColabAnexos) },
                    updated_at: new Date().toISOString()
                  })
                  .eq('id', colabRow.id);
              }
            }
          }
        } catch (revSyncErr) {
          console.error('Erro ao sincronizar relatório consolidado (COLAB):', revSyncErr);
        }
      }

      // Sincronizar campo de Ocorrências do relatório com a tabela de ocorrencias
      // (refletindo imediatamente em /agenda-digital/colaborador/ocorrencias, /agenda-digital/[slug]/ocorrencias e /academico/ocorrencias)
      try {
        const templateSections = sanitizedStudentPayload?.template?.sections || previousStudentPayload?.template?.sections || [];
        const allTemplateFields: any[] = [];
        templateSections.forEach((sec: any) => {
          (sec.fields || []).forEach((f: any) => allTemplateFields.push(f));
        });
        const ocorrenciaFields = allTemplateFields.filter((f: any) => normalize(f.label).includes('ocorrencia'));

        if (ocorrenciaFields.length > 0) {
          const extractOcorrenciaText = (payloadObj: any): string => {
            if (!payloadObj?.values || typeof payloadObj.values !== 'object') return '';
            const valKeys = Object.keys(payloadObj.values);
            const stuKey = valKeys.find(k =>
              String(k).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase() === cleanTargetStuId
            ) || valKeys[0];
            const stuAnswers = (stuKey ? payloadObj.values[stuKey] : {}) || {};
            const texts: string[] = [];
            ocorrenciaFields.forEach((ocField: any) => {
              const rawVal = stuAnswers[ocField.id];
              if (rawVal === undefined || rawVal === null) return;
              const textVal = Array.isArray(rawVal) ? rawVal.join(', ').trim() : String(rawVal).trim();
              if (
                textVal !== '' &&
                textVal.toLowerCase() !== 'não preenchido' &&
                textVal.toLowerCase() !== 'nao preenchido'
              ) {
                texts.push(textVal);
              }
            });
            return texts.join('\n\n').trim();
          };

          const prevOcorrenciaText = extractOcorrenciaText(previousStudentPayload);
          const newOcorrenciaText = extractOcorrenciaText(sanitizedStudentPayload);

          const idTsMatch = String(id).match(/AD-COM-REL-[A-Za-z]+-(\d+)/);
          const reportTs = idTsMatch
            ? parseInt(idTsMatch[1], 10)
            : ((existingCom as any).created_at ? new Date((existingCom as any).created_at).getTime() : (existingDados.dataEnvio ? new Date(existingDados.dataEnvio).getTime() : Date.now()));
          const reportDateStr = sanitizedStudentPayload?.dataReferencia
            || (existingCom.data ? String(existingCom.data).split('T')[0] : new Date(reportTs).toISOString().split('T')[0]);

          const { data: studentOcs } = await supabaseServer
            .from('ocorrencias')
            .select('*')
            .or(`aluno_id.eq.${cleanTargetStuId},dados->>alunoId.eq.${cleanTargetStuId},dados->>aluno_id.eq.${cleanTargetStuId}`)
            .order('created_at', { ascending: false })
            .limit(50);

          const getCleanOcBody = (desc?: string) => {
            if (!desc) return '';
            return String(desc)
              .split('\n')
              .filter(line => !line.startsWith('[Lançado por:') && !line.startsWith('[Editado por:') && !line.startsWith('[Confirmado por:'))
              .join('\n')
              .trim();
          };

          const reportOcs = (studentOcs || []).filter((oc: any) =>
            String(oc.id || '').startsWith('OC-REL-') || oc.dados?.origem === 'relatorio_agenda'
          );

          const matchedOc =
            reportOcs.find((oc: any) => oc.dados?.comunicadoColabId === String(id) || oc.dados?.comunicadoStuId === String(id)) ||
            reportOcs.find((oc: any) => {
              const ocMatch = String(oc.id || '').match(/^OC-REL-(\d+)-/);
              if (ocMatch && reportTs) {
                const ocTs = parseInt(ocMatch[1], 10);
                if (!isNaN(ocTs) && Math.abs(ocTs - reportTs) < 15 * 60 * 1000) return true;
              }
              return false;
            }) ||
            reportOcs.find((oc: any) => {
              if (oc.created_at && reportTs) {
                const ocTime = new Date(oc.created_at).getTime();
                if (!isNaN(ocTime) && Math.abs(ocTime - reportTs) < 15 * 60 * 1000) return true;
              }
              return false;
            }) ||
            (prevOcorrenciaText
              ? reportOcs.find((oc: any) => getCleanOcBody(oc.descricao) === prevOcorrenciaText && (!oc.data || oc.data === reportDateStr))
              : null) ||
            reportOcs.find((oc: any) => oc.data === reportDateStr);

          if (newOcorrenciaText) {
            if (matchedOc) {
              const existingLines = String(matchedOc.descricao || '').split('\n');
              const lancadoLine = existingLines.find((l: string) => l.startsWith('[Lançado por:'))
                || `[Lançado por: ${existingCom.autor || existingDados.autor || 'Colaborador'} em ${new Date(reportTs).toLocaleDateString('pt-BR')} às ${new Date(reportTs).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}]`;
              const confirmadoLine = existingLines.find((l: string) => l.startsWith('[Confirmado por:'));
              const descParts = [lancadoLine];
              if (confirmadoLine) descParts.push(confirmadoLine);
              descParts.push(newOcorrenciaText);

              const ocDados = typeof matchedOc.dados === 'object' && matchedOc.dados ? matchedOc.dados : {};
              await supabaseServer
                .from('ocorrencias')
                .update({
                  descricao: descParts.join('\n'),
                  dados: {
                    ...ocDados,
                    comunicadoColabId: String(id)
                  }
                })
                .eq('id', matchedOc.id);
            } else {
              // O relatório não tinha ocorrência antes e agora passou a ter: cria registro em ocorrencias
              const now = new Date();
              const dataHora = now.toLocaleDateString('pt-BR') + ' às ' + now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
              const responsavelNome = String(existingCom.autor || existingDados.autor || user.user_metadata?.nome || 'Colaborador').trim();
              const rawTurmaStr = String(sanitizedStudentPayload?.studentInfo?.turma || existingDados.turmas?.[0] || '').split(' - ')[0].trim();
              const turmaAno = String(sanitizedStudentPayload?.anoLetivo || now.getFullYear());
              const newOcId = `OC-REL-${reportTs || Date.now()}-${cleanTargetStuId}-${Math.random().toString(36).slice(2, 6)}`;
              const newOcDescricao = `[Lançado por: ${responsavelNome} em ${dataHora}]\n${newOcorrenciaText}`;

              await supabaseServer
                .from('ocorrencias')
                .upsert({
                  id: newOcId,
                  aluno_id: cleanTargetStuId,
                  tipo_id: '',
                  descricao: newOcDescricao,
                  data: reportDateStr,
                  status: 'aberta',
                  dados: {
                    alunoId: cleanTargetStuId,
                    aluno_id: cleanTargetStuId,
                    alunoNome: String(sanitizedStudentPayload?.studentInfo?.name || 'Aluno').trim(),
                    turma: rawTurmaStr,
                    turma_id: rawTurmaStr,
                    ano: turmaAno,
                    responsavel: responsavelNome,
                    ciencia_responsavel: false,
                    origem: 'relatorio_agenda',
                    relatorioNome: sanitizedStudentPayload?.template?.name || 'Relatório de Rotina',
                    comunicadoColabId: String(id)
                  }
                });

              try {
                const { notifyOcorrenciaToColaboradores } = await import('@/lib/server/ocorrenciasPushHelper');
                await notifyOcorrenciaToColaboradores({
                  action: 'nova_ocorrencia',
                  ocorrenciaId: newOcId,
                  alunoId: cleanTargetStuId,
                  alunoNome: String(sanitizedStudentPayload?.studentInfo?.name || 'Aluno').trim(),
                  turmaNome: rawTurmaStr,
                  senderUserId: user.id,
                  senderId: user.id,
                  senderName: responsavelNome,
                });
              } catch (ocPushErr) {
                console.warn('Aviso ao notificar colaboradores sobre ocorrência do relatório:', ocPushErr);
              }
            }
          } else if (matchedOc) {
            // O campo de ocorrência foi limpo no relatório: remove a ocorrência vinculada
            await supabaseServer
              .from('ocorrencias')
              .delete()
              .eq('id', matchedOc.id);
          }
        }
      } catch (ocSyncErr) {
        console.error('Erro ao sincronizar ocorrência do relatório individual:', ocSyncErr);
      }

      return NextResponse.json(normalizeRow(updatedPrimaryRow));
    }

    const origAutor = existingCom.autor || existingCom.dados?.autor || incomingDados.autor || '';
    const origAutorId = existingCom.dados?.autorId || (existingCom as any).autorId || incomingDados.autorId || '';
    const origAutorCargo = existingCom.dados?.autorCargo || (existingCom as any).autorCargo || incomingDados.autorCargo || '';
    const origAutorFoto = existingCom.dados?.autorFoto ?? (existingCom as any).autorFoto ?? incomingDados.autorFoto ?? null;
    const origDataEnvio = existingCom.dados?.dataEnvio || existingCom.data || incomingDados.dataEnvio || incomingDados.data;
    const isRelColab = String(id).startsWith('AD-COM-REL-COLAB-');
    const { dados: incomingNestedDados, ...incomingTopLevel } = incomingDados || {};

    const mergedPayload = {
      ...(existingCom || {}),
      ...(existingCom?.dados || {}),
      ...(incomingNestedDados || {}),
      ...incomingTopLevel,
      dados: undefined,
      id,
      autor: origAutor,
      autorId: origAutorId,
      autorCargo: origAutorCargo,
      autorFoto: origAutorFoto,
      data: existingCom.data || origDataEnvio,
      dataEnvio: origDataEnvio,
      destino: isRelColab ? 'interno' : (incomingTopLevel.destino || existingCom.destino),
      stuIds: Array.isArray(existingCom?.dados?.stuIds) && existingCom.dados.stuIds.length > 0
        ? existingCom.dados.stuIds
        : (incomingTopLevel.stuIds || incomingNestedDados?.stuIds || []),
      leituras: incomingTopLevel.leituras ?? incomingNestedDados?.leituras ?? existingCom?.dados?.leituras ?? {},
      ciencias: incomingTopLevel.ciencias ?? incomingNestedDados?.ciencias ?? existingCom?.dados?.ciencias ?? {},
      curtidas: incomingTopLevel.curtidas ?? incomingNestedDados?.curtidas ?? existingCom?.dados?.curtidas ?? [],
    }
    const built = await enrichGruposRecipients(buildRow(mergedPayload))
    const dados = built.dados

    if (id && String(id).startsWith('AD-COM-REL-STU-') && dados) {
      if (Array.isArray(dados.turmas) && dados.turmas.length > 0) {
        if (!(dados as any).turma_nome) (dados as any).turma_nome = dados.turmas[0];
        dados.turmas = [];
      }
      dados.turmasIds = [];
    }

    const updateFields: Record<string, any> = {
      titulo: built.titulo,
      texto: built.texto,
      autor: built.autor,
      destino: built.destino,
      fixado: built.fixado,
      dados,
      updated_at: new Date().toISOString()
    }

    const { data, error } = await supabase.from('comunicados').update(updateFields).eq('id', id).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    // Sincronizar cobranças anexadas em caso de edição ou publicação de rascunho
    const cobrancasToSync: any[] = Array.isArray(dados?.cobrancas) && dados.cobrancas.length > 0
      ? dados.cobrancas
      : (dados?.cobranca && dados.cobranca.valor ? [dados.cobranca] : []);

    if (cobrancasToSync.length > 0 && data.destino !== 'interno') {
      try {
        const { students } = await getStudentTargetsForComunicados({
          ...(data.dados || {}),
          id: data.id,
          destino: data.destino
        });

        const { data: existingCobs } = await supabaseServer
          .from('agenda_cobrancas')
          .select('*, agenda_cobrancas_destinatarios(*)')
          .eq('comunicado_id', String(data.id))
          .order('created_at', { ascending: true });

        if (!existingCobs || existingCobs.length === 0) {
          for (const cob of cobrancasToSync) {
            if (!cob || !cob.valor) continue;
            const cobrancaObj = {
              comunicado_id: String(data.id),
              titulo: cob.titulo || 'Cobrança',
              valor: typeof cob.valor === 'string' ? parseFloat(cob.valor.replace(',', '.')) : Number(cob.valor),
              vencimento: cob.vencimento
            };
            const { data: cobrancaSalva } = await supabaseServer
              .from('agenda_cobrancas')
              .insert(cobrancaObj)
              .select()
              .single();

            if (cobrancaSalva && students.length > 0) {
              const destinatariosToInsert = students.map((s: any) => ({
                cobranca_id: cobrancaSalva.id,
                destinatario_id: s.aluno_id,
                destinatario_nome: s.aluno_nome,
                status: 'PENDING'
              }));
              await supabaseServer.from('agenda_cobrancas_destinatarios').insert(destinatariosToInsert);
            }
          }
        } else if (students.length > 0) {
          for (const existingCob of existingCobs) {
            const existingDestSet = new Set(
              (existingCob.agenda_cobrancas_destinatarios || []).map((d: any) =>
                String(d.destinatario_id || '').replace(/^(a_|_ALU)/, '').trim()
              )
            );
            const missingStudents = students.filter((s: any) => {
              const cleanId = String(s.aluno_id || '').replace(/^(a_|_ALU)/, '').trim();
              return cleanId && !existingDestSet.has(cleanId);
            });
            if (missingStudents.length > 0) {
              await supabaseServer.from('agenda_cobrancas_destinatarios').insert(
                missingStudents.map((s: any) => ({
                  cobranca_id: existingCob.id,
                  destinatario_id: s.aluno_id,
                  destinatario_nome: s.aluno_nome,
                  status: 'PENDING'
                }))
              );
            }
          }
        }
      } catch (syncCobErr) {
        console.error('Erro ao sincronizar cobranças na edição do comunicado:', syncCobErr);
      }
    }

    return NextResponse.json(normalizeRow(data))
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function DELETE(request: Request) {
  const { user, perfil: authPerfil, cargo: authCargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !user) return errorResponse!

  const perfil = authPerfil || '';
  const cargo = authCargo || '';
  if (perfil === 'Família' || perfil === 'Responsável' || cargo === 'Responsável' || cargo === 'Aluno' || perfil === 'Aluno') {
    return NextResponse.json({ error: 'Acesso negado: Permissão insuficiente.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  const idsParam = searchParams.get('ids')

  let initialIds: string[] = []
  if (idsParam) {
    initialIds = idsParam.split(',').map(s => s.trim()).filter(Boolean)
  } else if (id) {
    initialIds = [id.trim()]
  }

  if (initialIds.length === 0) {
    return NextResponse.json({ error: 'id or ids required' }, { status: 400 })
  }

  const adminClient = getAdminClient()

  const { data: comunicados, error: fetchError } = await adminClient
    .from('comunicados')
    .select('id, dados, created_at, titulo, autor')
    .in('id', initialIds)

  if (fetchError) {
    console.error('Erro ao buscar comunicados para exclusão:', fetchError)
  }

  const normalize = (s?: string) =>
    (s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const pNorm = normalize(perfil);
  const cNorm = normalize(cargo);
  const adminRoles = [
    'administrador', 'admin', 'administrador master', 'master',
    'diretor geral', 'diretora geral', 'diretor', 'diretora', 'direcao', 'diretoria'
  ];
  const isAdmin = adminRoles.some(r => 
    pNorm === r || cNorm === r || 
    pNorm.includes('administrador') || cNorm.includes('administrador master') || 
    pNorm.includes('diretor geral') || cNorm.includes('diretor geral')
  );

  if (!isAdmin && comunicados && comunicados.length > 0) {
    const userCandidateIds = new Set<string>([
      String(user.id),
      String(user.user_metadata?.colaborador_id || ''),
      String(user.user_metadata?.system_user_id || ''),
      String(user.user_metadata?.uid_legacy || '')
    ].filter(Boolean).map(s => s.replace(/^f_?/, '').trim().toLowerCase()));

    const userNome = normalize(user.user_metadata?.nome || user.user_metadata?.name);

    for (const com of comunicados) {
      const comAutorId = String(com.dados?.autorId || (com as any)?.autor_id || '').replace(/^f_?/, '').trim().toLowerCase();
      const comAutorNome = normalize(com.autor || com.dados?.autorNome);

      const isAuthor = Boolean(
        (comAutorId && userCandidateIds.has(comAutorId)) ||
        (comAutorNome && userNome && comAutorNome === userNome)
      );

      if (!isAuthor) {
        return NextResponse.json({ error: 'Acesso negado: Apenas quem enviou o comunicado ou um administrador pode excluí-lo.' }, { status: 403 });
      }
    }
  }

  const urlsToDelete: string[] = []
  const idsToDelete = new Set<string>(initialIds)
  const ocorrenciaIdsToDelete = new Set<string>()

  if (comunicados) {
    for (const com of comunicados) {
      if (com.dados?.anexos && Array.isArray(com.dados.anexos)) {
        urlsToDelete.push(...com.dados.anexos)
      }

      if (com.id && (String(com.id).startsWith('AD-COM-REL-COLAB-') || String(com.id).startsWith('AD-COM-REL-TURMA-') || (String(com.id).startsWith('AD-COM-REL-') && !String(com.id).startsWith('AD-COM-REL-STU-')))) {
        // 1. Extrair timestamp do ID do comunicado colab
        const idMatch = String(com.id).match(/AD-COM-REL-[A-Za-z]+-(\d+)/);
        const colabTs = idMatch ? parseInt(idMatch[1], 10) : null;

        // 2. Extrair todos os IDs de alunos nos anexos do comunicado consolidado
        const studentIdsFromAnexos = new Set<string>();
        if (com.dados?.anexos && Array.isArray(com.dados.anexos)) {
          com.dados.anexos.forEach((a: any) => {
            const aStr = typeof a === 'string' ? a : String(a?.url || '');
            if (aStr.includes('payload:')) {
              try {
                const pIdx = aStr.indexOf('payload:');
                const endIdx = aStr.lastIndexOf('|');
                const jsonStr = aStr.substring(pIdx + 8, endIdx !== -1 && endIdx > pIdx ? endIdx : undefined);
                const parsed = JSON.parse(jsonStr);
                if (parsed.studentInfo?.id) {
                  studentIdsFromAnexos.add(String(parsed.studentInfo.id).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase());
                }
                if (parsed.values && typeof parsed.values === 'object') {
                  Object.keys(parsed.values).forEach(k => {
                    studentIdsFromAnexos.add(String(k).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase());
                  });
                }
              } catch (e) {}
            }
          });
        }
        if (com.dados?.alunosIds && Array.isArray(com.dados.alunosIds)) {
          com.dados.alunosIds.forEach((id: any) => {
            studentIdsFromAnexos.add(String(id).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase());
          });
        }

        // 3. Janela de tempo expandida para localizar os relatórios individuais
        const baseTime = colabTs || (com.created_at ? new Date(com.created_at).getTime() : (com.dados?.dataEnvio ? new Date(com.dados.dataEnvio).getTime() : Date.now()));
        const minDate = new Date(baseTime - 15 * 60000).toISOString();
        const maxDate = new Date(baseTime + 15 * 60000).toISOString();

        // 4. Buscar candidatos no banco sem descomprimir o campo dados completo (TOAST)
        const { data: stusByDate } = await adminClient
          .from('comunicados')
          .select('id, titulo, created_at, autor')
          .ilike('id', 'AD-COM-REL-STU-%')
          .gte('created_at', minDate)
          .lte('created_at', maxDate);

        let stusByPrefix: any[] = [];
        if (colabTs) {
          const tsPrefix = String(colabTs).substring(0, 8); // ~1.6 min window prefix
          const { data: prefixData } = await adminClient
            .from('comunicados')
            .select('id, titulo, created_at, autor')
            .ilike('id', `AD-COM-REL-STU-${tsPrefix}%`);
          if (prefixData) stusByPrefix = prefixData;
        }

        const candidateStusMap = new Map<string, any>();
        (stusByDate || []).forEach((s: any) => candidateStusMap.set(s.id, s));
        stusByPrefix.forEach((s: any) => candidateStusMap.set(s.id, s));
        const candidateStus = Array.from(candidateStusMap.values());

        // 5. Normalizar textos para matching robusto
        const normalizeText = (t: string) => (t || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/º/g, '°')
          .replace(/^relatorio:\s*/g, '')
          .replace(/\s+/g, ' ')
          .trim();

        const cleanColabTitle = normalizeText(com.titulo || com.dados?.titulo || '');
        const comAutorId = String(com.dados?.autorId || (com as any).autor_id || '').replace(/^f_?/, '').trim().toLowerCase();
        const comAutorName = normalizeText(com.autor || com.dados?.autor || '');

        const matchedStus = candidateStus.filter((stu: any) => {
          // A) Timestamp do ID próximo (menos de 60s)
          const sMatch = stu.id.match(/AD-COM-REL-STU-(\d+)-/);
          if (sMatch && colabTs) {
            const sTs = parseInt(sMatch[1], 10);
            if (!isNaN(sTs) && Math.abs(sTs - colabTs) < 60000) {
              return true;
            }
          }

          // B) Aluno presente na lista de anexos do relatório
          const stuParts = stu.id.split('-');
          let stuAluId = '';
          if (stuParts.length >= 6) {
            stuAluId = String(stuParts[5] || '').replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase();
          }
          const stuDadosAlunos = (stu.dados?.alunosIds || []).map((id: any) => 
            String(id).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase()
          );
          const matchesStudent = (stuAluId && studentIdsFromAnexos.has(stuAluId)) || stuDadosAlunos.some((id: string) => studentIdsFromAnexos.has(id));

          if (matchesStudent) {
            const stuAutorId = String(stu.dados?.autorId || stu.autor_id || '').replace(/^f_?/, '').trim().toLowerCase();
            const stuAutorName = normalizeText(stu.autor || stu.dados?.autor || '');
            if (!comAutorId || !stuAutorId || comAutorId === stuAutorId || stuAutorId.includes(comAutorId) || comAutorId.includes(stuAutorId)) {
              return true;
            }
            if (!comAutorName || !stuAutorName || comAutorName === stuAutorName || stuAutorName.includes(comAutorName) || comAutorName.includes(stuAutorName)) {
              return true;
            }
            return true;
          }

          // C) Prefixo do título coincide
          const cleanStuTitle = normalizeText(stu.titulo || stu.dados?.titulo || '');
          if (cleanColabTitle && cleanStuTitle && cleanStuTitle.startsWith(cleanColabTitle)) {
            return true;
          }

          return false;
        });

        for (const stu of matchedStus) {
          idsToDelete.add(stu.id);
          if (stu.dados?.anexos && Array.isArray(stu.dados.anexos)) {
            urlsToDelete.push(...stu.dados.anexos);
          }
          const stuParts = String(stu.id || '').split('-');
          if (stuParts.length >= 6) {
            studentIdsFromAnexos.add(
              String(stuParts[5] || '').replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase()
            );
          }
        }

        // 6. Localizar ocorrências disciplinares (OC-REL-...) geradas por este relatório para exclusão em cascata
        try {
          const ocMap = new Map<string, any>();

          const { data: ocsByColabId } = await adminClient
            .from('ocorrencias')
            .select('id, aluno_id, dados, created_at')
            .eq('dados->>comunicadoColabId', String(com.id));
          (ocsByColabId || []).forEach((o: any) => ocMap.set(o.id, o));

          if (colabTs) {
            const tsPrefix = String(colabTs).substring(0, 7);
            const { data: ocsByPrefix } = await adminClient
              .from('ocorrencias')
              .select('id, aluno_id, dados, created_at')
              .ilike('id', `OC-REL-${tsPrefix}%`);
            (ocsByPrefix || []).forEach((o: any) => ocMap.set(o.id, o));
          }

          const { data: ocsByDate } = await adminClient
            .from('ocorrencias')
            .select('id, aluno_id, dados, created_at')
            .ilike('id', 'OC-REL-%')
            .gte('created_at', minDate)
            .lte('created_at', maxDate);
          (ocsByDate || []).forEach((o: any) => ocMap.set(o.id, o));

          for (const oc of ocMap.values()) {
            if (oc.dados?.comunicadoColabId === String(com.id) || idsToDelete.has(String(oc.dados?.comunicadoStuId || ''))) {
              ocorrenciaIdsToDelete.add(oc.id);
              continue;
            }
            const ocMatch = String(oc.id || '').match(/^OC-REL-(\d+)-([^-]+)-/);
            const ocStuId = String(
              (ocMatch ? ocMatch[2] : '') || oc.aluno_id || oc.dados?.alunoId || oc.dados?.aluno_id || ''
            )
              .replace(/^a_?/, '')
              .replace(/^_*(ALU)?/, '')
              .trim()
              .toLowerCase();

            if (ocMatch && colabTs) {
              const ocTs = parseInt(ocMatch[1], 10);
              if (!isNaN(ocTs) && Math.abs(ocTs - colabTs) < 60000) {
                if (studentIdsFromAnexos.size === 0 || (ocStuId && studentIdsFromAnexos.has(ocStuId))) {
                  ocorrenciaIdsToDelete.add(oc.id);
                  continue;
                }
              }
            }

            if (oc.created_at && ocStuId && studentIdsFromAnexos.has(ocStuId)) {
              const ocTime = new Date(oc.created_at).getTime();
              if (!isNaN(ocTime) && Math.abs(ocTime - baseTime) < 60000) {
                ocorrenciaIdsToDelete.add(oc.id);
              }
            }
          }
        } catch (ocErr) {
          console.error('Erro ao localizar ocorrências vinculadas ao relatório para exclusão:', ocErr);
        }
      } else if (com.id && String(com.id).startsWith('AD-COM-REL-STU-')) {
        // Caso um relatório individual de aluno (AD-COM-REL-STU-...) seja excluído diretamente
        try {
          const sMatch = String(com.id).match(/^AD-COM-REL-STU-(\d+)-([^-]+)-/);
          const stuTs = sMatch ? parseInt(sMatch[1], 10) : null;
          const stuId = sMatch
            ? String(sMatch[2]).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase()
            : '';
          if (stuTs && stuId) {
            const tsPrefix = String(stuTs).substring(0, 7);
            const { data: stuOcs } = await adminClient
              .from('ocorrencias')
              .select('id, aluno_id, dados')
              .ilike('id', `OC-REL-${tsPrefix}%`);
            for (const oc of stuOcs || []) {
              const ocMatch = String(oc.id || '').match(/^OC-REL-(\d+)-([^-]+)-/);
              if (!ocMatch) continue;
              const ocTs = parseInt(ocMatch[1], 10);
              const ocStu = String(ocMatch[2]).replace(/^a_?/, '').replace(/^_*(ALU)?/, '').trim().toLowerCase();
              if (ocStu === stuId && !isNaN(ocTs) && Math.abs(ocTs - stuTs) < 60000) {
                ocorrenciaIdsToDelete.add(oc.id);
              }
            }
          }
        } catch (stuOcErr) {
          console.error('Erro ao localizar ocorrência individual para exclusão:', stuOcErr);
        }
      }
    }
  }

  const finalIdsToDelete = Array.from(idsToDelete)
  const finalOcorrenciaIdsToDelete = Array.from(ocorrenciaIdsToDelete)

  // 1. Buscar eventuais anexos em respostas de comunicados antes de deletar
  try {
    const { data: respostas } = await adminClient
      .from('comunicados_respostas')
      .select('anexos')
      .in('comunicado_id', finalIdsToDelete);
    if (respostas) {
      for (const resp of respostas) {
        if (Array.isArray(resp.anexos)) {
          for (const item of resp.anexos) {
            const url = typeof item === 'string' ? (item.split('|')[1] || item) : item?.url;
            if (url && typeof url === 'string') urlsToDelete.push(url);
          }
        }
      }
    }
  } catch (err) {
    console.error('Erro ao verificar anexos de comunicados_respostas:', err);
  }

  // 2. Cascata: remover registros em tabelas filhas/associadas (incluindo ocorrências de relatório)
  await Promise.allSettled([
    adminClient.from('comunicados_respostas').delete().in('comunicado_id', finalIdsToDelete),
    adminClient.from('agenda_notification_reads').delete().in('content_id', finalIdsToDelete),
    adminClient.from('agenda_ciencias').delete().in('content_id', finalIdsToDelete),
    adminClient.from('agenda_cobrancas').delete().in('comunicado_id', finalIdsToDelete),
    ...(finalOcorrenciaIdsToDelete.length > 0
      ? [
          adminClient.from('ocorrencias').delete().in('id', finalOcorrenciaIdsToDelete),
          adminClient.from('agenda_notification_reads').delete().in('content_id', finalOcorrenciaIdsToDelete),
          adminClient.from('agenda_ciencias').delete().in('content_id', finalOcorrenciaIdsToDelete),
        ]
      : []),
  ]);

  // 3. Excluir comunicados do banco com privilégio de admin
  const { error: deleteError, count } = await adminClient
    .from('comunicados')
    .delete({ count: 'exact' })
    .in('id', finalIdsToDelete);

  if (deleteError) {
    console.error('Erro ao deletar comunicados do banco:', deleteError);
    return NextResponse.json({ error: deleteError.message }, { status: 400 });
  }

  // 4. Limpeza assíncrona de arquivos do Storage
  if (urlsToDelete.length > 0) {
    deleteStorageFilesByUrls(urlsToDelete).catch(err => console.error('Erro ao deletar arquivos do storage:', err));
  }

  return NextResponse.json({ ok: true, deletedCount: count ?? finalIdsToDelete.length, deletedIds: finalIdsToDelete }, {
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    },
  })
}

// Removed deprecated config export

async function enrichGruposRecipients(row: any) {
  if (!row.dados?.grupos || !Array.isArray(row.dados.grupos) || row.dados.grupos.length === 0) {
    return row;
  }
  try {
    const [turmasGruposRes, equipesRes] = await Promise.allSettled([
      getCachedTurmasAndGrupos(),
      getCachedEquipes(),
    ]);
    const allGrupos = turmasGruposRes.status === 'fulfilled' ? (turmasGruposRes.value.allGrupos || []) : [];
    const allEquipes = equipesRes.status === 'fulfilled' && Array.isArray(equipesRes.value) ? equipesRes.value : [];

    if (allGrupos.length === 0 && allEquipes.length === 0) return row;

    const grupoNames = row.dados.grupos.map((g: string) => String(g).trim().toLowerCase());
    const extraColabs = new Set<string>();
    const extraAlunos = new Set<string>();

    allGrupos.forEach((g: any) => {
      const gDados = g.dados || {};
      const gNome = String(gDados.nome || g.nome || '').trim().toLowerCase();
      const gId = String(g.id || '').trim().toLowerCase();
      if (grupoNames.includes(gNome) || grupoNames.includes(gId) || grupoNames.includes(`g_${gId}`)) {
        let cIds = gDados.colaboradoresIds || gDados.funcionariosIds || g.colaboradoresIds || g.funcionariosIds || [];
        if (typeof cIds === 'string') {
          try { cIds = JSON.parse(cIds); } catch { cIds = []; }
        }
        if (Array.isArray(cIds)) {
          cIds.forEach((id: any) => {
            const clean = cleanEntityPrefix(id);
            if (clean) extraColabs.add(clean);
          });
        }

        let aIds = gDados.alunosIds || g.alunosIds || [];
        if (typeof aIds === 'string') {
          try { aIds = JSON.parse(aIds); } catch { aIds = []; }
        }
        if (Array.isArray(aIds)) {
          aIds.forEach((id: any) => {
            const clean = cleanEntityPrefix(id);
            if (clean) extraAlunos.add(clean);
          });
        }
      }
    });

    allEquipes.forEach((e: any) => {
      const eDados = e.dados || {};
      const eNome = String(eDados.nome || e.nome || '').trim().toLowerCase();
      const eId = String(e.id || '').trim().toLowerCase();
      if (grupoNames.includes(eNome) || grupoNames.includes(eId) || grupoNames.includes(`eq_${eId}`) || grupoNames.includes(`g_${eId}`)) {
        let mIds = eDados.membrosIds || eDados.colaboradoresIds || eDados.funcionariosIds || e.membrosIds || e.colaboradoresIds || [];
        if (typeof mIds === 'string') {
          try { mIds = JSON.parse(mIds); } catch { mIds = []; }
        }
        if (Array.isArray(mIds)) {
          mIds.forEach((id: any) => {
            const clean = cleanEntityPrefix(id);
            if (clean) extraColabs.add(clean);
          });
        }
      }
    });

    if (extraColabs.size > 0) {
      const existingFuncs = new Set(row.dados.funcionariosIds || []);
      extraColabs.forEach(id => existingFuncs.add(id));
      row.dados.funcionariosIds = Array.from(existingFuncs);
      row.dados.colaboradoresIds = Array.from(existingFuncs);
    }

    if (extraAlunos.size > 0) {
      const existingAlunos = new Set(row.dados.alunosIds || []);
      extraAlunos.forEach(id => existingAlunos.add(id));
      row.dados.alunosIds = Array.from(existingAlunos);
    }
  } catch (err) {
    console.warn('[EnrichGruposRecipients] Erro ao enriquecer destinatários:', err);
  }
  return row;
}

function buildRow(c: any) {
  const source = { ...c, ...(c.dados || {}) }
  delete source.dados
  const { id, titulo, conteudo, texto, autor, dataEnvio, data, destino, fixado, ...rest } = source
  // Ensure safe defaults for JSONB fields stored in dados
  const dados = {
    ...rest,
    status: rest.status || 'enviado',
    prioridade: rest.prioridade || 'normal',
    turmas: Array.isArray(rest.turmas) ? rest.turmas : [],
    turmasIds: Array.isArray(rest.turmasIds) ? rest.turmasIds : [],
    grupos: Array.isArray(rest.grupos) ? rest.grupos : [],
    alunosIds: Array.isArray(rest.alunosIds) ? rest.alunosIds : [],
    funcionariosIds: Array.isArray(rest.funcionariosIds) ? rest.funcionariosIds : [],
    colaboradoresIds: Array.isArray(rest.colaboradoresIds) ? rest.colaboradoresIds : (Array.isArray(rest.funcionariosIds) ? rest.funcionariosIds : []),
    stuIds: Array.isArray(rest.stuIds) ? rest.stuIds : (Array.isArray(c.stuIds) ? c.stuIds : []),
    leituras: (rest.leituras && typeof rest.leituras === 'object' && !Array.isArray(rest.leituras)) ? rest.leituras : {},
    ciencias: (rest.ciencias && typeof rest.ciencias === 'object' && !Array.isArray(rest.ciencias)) ? rest.ciencias : {},
    curtidas: normalizeCurtidasList(rest.curtidas),
    anexos: stripInlineBase64FromAnexos(Array.isArray(rest.anexos) ? rest.anexos : []),
    enquete: rest.enquete || c.enquete || null,
    autorizacao: rest.autorizacao || c.autorizacao || null,
    cobranca: rest.cobranca || c.cobranca || (Array.isArray(rest.cobrancas) ? rest.cobrancas[0] : null) || (Array.isArray(c.cobrancas) ? c.cobrancas[0] : null) || null,
    cobrancas: Array.isArray(rest.cobrancas) ? rest.cobrancas : (Array.isArray(c.cobrancas) ? c.cobrancas : (rest.cobranca || c.cobranca ? [rest.cobranca || c.cobranca] : [])),
    tipo: ((Array.isArray(rest.cobrancas) && rest.cobrancas.length > 0) || (Array.isArray(c.cobrancas) && c.cobrancas.length > 0) || rest.cobranca || c.cobranca) ? 'cobrança' : (rest.autorizacao || c.autorizacao) ? 'autorização' : (rest.enquete || c.enquete) ? 'enquete' : (rest.tipo || 'texto'),
    exigeCiencia: Boolean(rest.exigeCiencia),
    permiteResposta: Boolean(rest.permiteResposta),
  }

  // Se for relatório individual de aluno, NUNCA associar a turmas inteiras
  if (id && String(id).startsWith('AD-COM-REL-STU-')) {
    if (dados.turmas.length > 0) {
      if (!(dados as any).turma_nome) (dados as any).turma_nome = dados.turmas[0];
      dados.turmas = [];
    }
    dados.turmasIds = [];
  }

  const hasTargets = dados.turmas.length > 0 || dados.alunosIds.length > 0 || dados.grupos.length > 0 || dados.funcionariosIds.length > 0
  const merged = {
    id: id || `COM-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
    titulo: titulo || '', 
    texto: conteudo || texto || '', 
    autor: autor || '',
    data: dataEnvio || data || new Date().toISOString(),
    destino: destino || (hasTargets ? 'selecionados' : 'todos'), 
    fixado: Boolean(fixado),
    dados: {
      ...dados,
      conteudo: conteudo || texto || '',
      dataEnvio: dataEnvio || data || new Date().toISOString()
    },
    updated_at: new Date().toISOString(),
  }
  
  return merged
}
