import { NextResponse } from 'next/server'
import { resolveUserRole } from '@/lib/server/authGuard'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import { isAlunoIntegralIntermediario } from '@/lib/studentTurmaUtils'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { isStudentAccessBlocked } from '@/lib/server/studentStatusHelper'
import { runWithMeusAlunosInflight } from '@/lib/server/meusAlunosServerCache'
import { attachResolvedBiometriaStatus } from '@/lib/server/portariaFotoStatusSync'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const ALUNO_LIGHT_SELECT = [
  'id',
  'nome',
  'turma',
  'status',
  'foto',
  'foto_url',
  'serie',
  'unidade',
  'matricula',
  'dados_ativo:dados->ativo',
  'dados_status:dados->>status',
  'dados_inativo:dados->inativo',
  'dados_acesso_inativo:dados->acesso_inativo',
  'dados_acesso_bloqueado:dados->acesso_bloqueado',
  'dados_auth_status:dados->>auth_status',
  'dados_codigo:dados->>codigo',
  'dados_turno:dados->>turno',
  'dados_modalidade:dados->>modalidade',
  'dados_isIntegralIntermediario:dados->isIntegralIntermediario',
  'dados_integral_tipo:dados->integral_tipo',
  'dados_anoLetivo:dados->>anoLetivo',
  'dados_ano_letivo:dados->>ano_letivo',
  'dados_historicoTurmas:dados->historicoTurmas',
  'dados_foto:dados->>foto',
  'dados_avatarUrl:dados->>avatarUrl',
  'dados_fotoUrl:dados->>fotoUrl',
  'dados_autorizadoSairSozinho:dados->autorizadoSairSozinho',
  'dados_fotoBiometriaStatus:dados->fotoBiometriaStatus',
  'dados_fotoAtualizadaEm:dados->>fotoAtualizadaEm',
].join(',')

function normalizeProjectedAluno(row: any) {
  if (!row) return null
  const foto =
    row.foto ||
    row.foto_url ||
    row.dados_foto ||
    row.dados_avatarUrl ||
    row.dados_fotoUrl ||
    null

  const dados: Record<string, any> = {}
  if (row.dados_ativo !== undefined && row.dados_ativo !== null) dados.ativo = row.dados_ativo
  if (row.dados_status !== undefined && row.dados_status !== null) dados.status = row.dados_status
  if (row.dados_inativo !== undefined && row.dados_inativo !== null) dados.inativo = row.dados_inativo
  if (row.dados_acesso_inativo !== undefined && row.dados_acesso_inativo !== null) dados.acesso_inativo = row.dados_acesso_inativo
  if (row.dados_acesso_bloqueado !== undefined && row.dados_acesso_bloqueado !== null) dados.acesso_bloqueado = row.dados_acesso_bloqueado
  if (row.dados_auth_status !== undefined && row.dados_auth_status !== null) dados.auth_status = row.dados_auth_status
  if (row.dados_codigo !== undefined && row.dados_codigo !== null) dados.codigo = row.dados_codigo
  if (row.dados_turno !== undefined && row.dados_turno !== null) dados.turno = row.dados_turno
  if (row.dados_modalidade !== undefined && row.dados_modalidade !== null) dados.modalidade = row.dados_modalidade
  if (row.dados_isIntegralIntermediario !== undefined && row.dados_isIntegralIntermediario !== null) dados.isIntegralIntermediario = row.dados_isIntegralIntermediario
  if (row.dados_integral_tipo !== undefined && row.dados_integral_tipo !== null) dados.integral_tipo = row.dados_integral_tipo
  if (row.dados_anoLetivo !== undefined && row.dados_anoLetivo !== null) dados.anoLetivo = row.dados_anoLetivo
  if (row.dados_ano_letivo !== undefined && row.dados_ano_letivo !== null) dados.ano_letivo = row.dados_ano_letivo
  if (row.dados_historicoTurmas !== undefined && row.dados_historicoTurmas !== null) dados.historicoTurmas = row.dados_historicoTurmas
  if (row.dados_autorizadoSairSozinho !== undefined && row.dados_autorizadoSairSozinho !== null) dados.autorizadoSairSozinho = row.dados_autorizadoSairSozinho
  if (row.dados_fotoBiometriaStatus !== undefined) dados.fotoBiometriaStatus = row.dados_fotoBiometriaStatus
  if (row.dados_fotoAtualizadaEm !== undefined && row.dados_fotoAtualizadaEm !== null) dados.fotoAtualizadaEm = row.dados_fotoAtualizadaEm

  return {
    id: row.id,
    nome: row.nome,
    turma: row.turma,
    status: row.status,
    foto,
    serie: row.serie,
    unidade: row.unidade,
    matricula: row.matricula,
    dados,
  }
}

export async function GET(request: Request) {
  const roleCtx = await resolveUserRole(request)
  if (roleCtx.errorResponse) return roleCtx.errorResponse
  const user = roleCtx.user!

  try {
    const url = new URL(request.url)
    const queryAlunoId = url.searchParams.get('aluno_id') || ''
    const cacheKey = `${user.id}:${queryAlunoId}`

    const result = await runWithMeusAlunosInflight(cacheKey, async () => {
      // ── CORREÇÃO IDOR: Identidade derivada 100% da sessão autenticada ──────────
      const perfil = roleCtx.perfil || user.user_metadata?.perfil || ''
      const cargo  = roleCtx.cargo  || user.user_metadata?.cargo  || ''
      const dbRespId = roleCtx.dbUser?.dados?.responsavel_id || roleCtx.dbUser?.dados?.responsavelId || ''
      const metaRespId = user.user_metadata?.responsavel_id || dbRespId || ''
      const hasDualRole = Boolean(roleCtx.isStaff && (user.user_metadata?.hasDualRole || metaRespId))
      const isFamilyOrStudent =
        !roleCtx.isStaff ||
        roleCtx.isFamilyOrStudent ||
        perfil === 'Família'     ||
        perfil === 'Responsável' ||
        perfil === 'Aluno'       ||
        cargo  === 'Responsável' ||
        cargo  === 'Aluno'       ||
        hasDualRole

      // ─── Admins/Colaboradores ativos: acesso por aluno_id explícito (opcional) ────────
      if (roleCtx.isStaff && !isFamilyOrStudent && queryAlunoId) {
        const { data: alunoRow } = await supabase
          .from('alunos')
          .select(ALUNO_LIGHT_SELECT)
          .eq('id', queryAlunoId)
          .maybeSingle()

        const aluno = normalizeProjectedAluno(alunoRow)
        if (!aluno) return []

        const turmaIds = [aluno.turma].filter(Boolean)
        const { data: turmasData } = turmaIds.length > 0
          ? await supabase.from('turmas').select('id,nome,ano,codigo').in('id', turmaIds)
          : { data: [] }
        const turmasMap: Record<string, { nome: string; ano: number }> = {}
        ;(turmasData || []).forEach((t: any) => {
          turmasMap[t.id] = { nome: t.nome, ano: t.ano || new Date().getFullYear() }
        })
        const turmaInfo = turmasMap[aluno.turma] || { nome: aluno.turma || 'S/T', ano: new Date().getFullYear() }
        return [{
          ...aluno,
          pendenciasAtrasadas: 0,
          turmaNome: turmaInfo.nome,
          anoLetivo: turmaInfo.ano
        }]
      }

      let alunosRaw: any[] = []

      // ─── FAST-PATH 1: Perfil Aluno direto (aluno_id presente na sessão) ───────
      const directAlunoId = user.user_metadata?.aluno_id
      if ((cargo === 'Aluno' || perfil === 'Aluno') && directAlunoId) {
        const { data: directAluno } = await supabase
          .from('alunos')
          .select(ALUNO_LIGHT_SELECT)
          .eq('id', directAlunoId)
          .maybeSingle()
        const normalized = normalizeProjectedAluno(directAluno)
        if (normalized) {
          alunosRaw = [normalized]
        }
      }

      // ─── FAST-PATH 2: Responsável com responsavel_id conhecido (JWT ou dbUser) ─────
      // PostgREST Resource Embedding: busca vínculo e dados enxutos do aluno em 1 única query
      if (alunosRaw.length === 0 && metaRespId) {
        const { data: links } = await supabase
          .from('aluno_responsavel')
          .select(`aluno_id, alunos(${ALUNO_LIGHT_SELECT})`)
          .eq('responsavel_id', String(metaRespId))

        if (links && links.length > 0) {
          alunosRaw = links
            .map((l: any) => normalizeProjectedAluno(Array.isArray(l.alunos) ? l.alunos[0] : l.alunos))
            .filter(Boolean)
        }
      }

      // ─── SLOW-PATH (Fallback): Executa apenas se não encontrou pelo FAST-PATH ─
      if (alunosRaw.length === 0) {
        const candidateRespIds = new Set<string>()
        if (metaRespId) candidateRespIds.add(String(metaRespId))
        if (user.id) candidateRespIds.add(String(user.id))

        const safeUid = user.id ? String(user.id).replace(/"/g, '') : ''
        const respOrConds: string[] = []
        if (safeUid) {
          respOrConds.push(`id.eq."${safeUid}"`)
          respOrConds.push(`auth_id.eq."${safeUid}"`)
          respOrConds.push(`dados->>auth_id.eq."${safeUid}"`)
          respOrConds.push(`dados->>user_id.eq."${safeUid}"`)
        }
        if (user.email) {
          const em = user.email.toLowerCase().trim().replace(/"/g, '')
          if (em) respOrConds.push(`email.ilike."${em}"`)
        }

        // Busca responsaveis + vínculos diretos por user.id/metaRespId em PARALELO (sem re-consultar system_users e sem LIKE '%nome%')
        const initialRespIds = Array.from(candidateRespIds)
        const [respRowsRes, initialLinksRes] = await Promise.all([
          respOrConds.length > 0
            ? supabase.from('responsaveis').select('id').or(respOrConds.join(',')).limit(10)
            : Promise.resolve({ data: [] }),
          initialRespIds.length > 0
            ? supabase
                .from('aluno_responsavel')
                .select(`aluno_id, alunos(${ALUNO_LIGHT_SELECT})`)
                .in('responsavel_id', initialRespIds)
            : Promise.resolve({ data: [] })
        ])

        if (initialLinksRes.data && initialLinksRes.data.length > 0) {
          alunosRaw = initialLinksRes.data
            .map((l: any) => normalizeProjectedAluno(Array.isArray(l.alunos) ? l.alunos[0] : l.alunos))
            .filter(Boolean)
        }

        if (alunosRaw.length === 0 && respRowsRes.data) {
          const extraRespIds: string[] = []
          respRowsRes.data.forEach((r: any) => {
            if (r.id) {
              const rid = String(r.id)
              if (!candidateRespIds.has(rid)) {
                candidateRespIds.add(rid)
                extraRespIds.push(rid)
              }
            }
          })

          if (extraRespIds.length > 0) {
            const { data: links } = await supabase
              .from('aluno_responsavel')
              .select(`aluno_id, alunos(${ALUNO_LIGHT_SELECT})`)
              .in('responsavel_id', extraRespIds)

            if (links && links.length > 0) {
              alunosRaw = links
                .map((l: any) => normalizeProjectedAluno(Array.isArray(l.alunos) ? l.alunos[0] : l.alunos))
                .filter(Boolean)
            }
          }
        }

        // Apenas para contas não-staff: checa login direto de aluno via dados->auth_id
        if (alunosRaw.length === 0 && !roleCtx.isStaff && safeUid) {
          const { data: alunoRow } = await supabase
            .from('alunos')
            .select(ALUNO_LIGHT_SELECT)
            .or(`dados->>auth_id.eq."${safeUid}",dados->>user_id.eq."${safeUid}"`)
            .maybeSingle()
          const normalized = normalizeProjectedAluno(alunoRow)
          if (normalized) {
            alunosRaw = [normalized]
          }
        }
      }

      if (!alunosRaw || alunosRaw.length === 0) {
        return []
      }

      // Deduplica alunos caso existam múltiplos vínculos repetidos e remove alunos inativos/bloqueados
      const seenAlunos = new Set<string>()
      const alunos = alunosRaw.filter((a: any) => {
        if (!a || isStudentAccessBlocked(a)) return false
        const idStr = String(a.id)
        if (seenAlunos.has(idStr)) return false
        seenAlunos.add(idStr)
        return true
      })

      if (alunos.length === 0) {
        return []
      }

      // Monta filtro específico dos alunos do responsável para não varrer títulos da escola inteira
      const tituloOrSet = new Set<string>()
      alunos.forEach((a: any) => {
        if (a.id) {
          const safeId = String(a.id).replace(/["%,]/g, '')
          tituloOrSet.add(`aluno.eq."${safeId}"`)
          tituloOrSet.add(`dados->>alunoId.eq."${safeId}"`)
          tituloOrSet.add(`dados->>aluno_id.eq."${safeId}"`)
        }
        if (a.nome) {
          const safeNome = String(a.nome).replace(/["%,]/g, '')
          tituloOrSet.add(`aluno.eq."${safeNome}"`)
        }
        if (a.matricula) {
          const safeMat = String(a.matricula).replace(/["%,]/g, '')
          tituloOrSet.add(`aluno.eq."${safeMat}"`)
          tituloOrSet.add(`dados->>alunoId.eq."${safeMat}"`)
        }
      })
      const tituloOrConds = Array.from(tituloOrSet)

      // Busca turmas (via cache em memória 60s) e títulos atrasados (projeção enxuta, sem htmlBoleto) em paralelo
      const [turmasGruposResult, titulosResult] = await Promise.allSettled([
        getCachedTurmasAndGrupos(),
        tituloOrConds.length > 0
          ? supabase
              .from('titulos')
              .select('id,status,aluno,dados_alunoId:dados->>alunoId,dados_aluno_id:dados->>aluno_id')
              .eq('status', 'atrasado')
              .or(tituloOrConds.join(','))
              .limit(50)
          : Promise.resolve({ data: [] })
      ])

      const allTurmas      = turmasGruposResult.status === 'fulfilled' ? (turmasGruposResult.value.allTurmas || []) : []
      const allGrupos      = turmasGruposResult.status === 'fulfilled' ? (turmasGruposResult.value.allGrupos || []) : []
      const pendingTitulos = titulosResult.status === 'fulfilled' && titulosResult.value.data ? titulosResult.value.data : []

      const turmasMap: Record<string, { nome: string; ano: number }> = {}
      allTurmas.forEach((t: any) => {
        if (t?.id) turmasMap[t.id] = { nome: t.nome, ano: t.ano || new Date().getFullYear() }
        if (t?.codigo) turmasMap[t.codigo] = { nome: t.nome, ano: t.ano || new Date().getFullYear() }
      })

      await attachResolvedBiometriaStatus(alunos)

      return alunos.map((a: any) => {
        const pendentesAluno = pendingTitulos.filter((t: any) => {
          const tAlunoId = t.dados_alunoId || t.dados_aluno_id || t.alunoId || t.aluno
          return (
            tAlunoId === a.id ||
            t.aluno === a.nome ||
            (a.matricula && (tAlunoId === a.matricula || t.aluno === a.matricula))
          )
        })
        const turmaInfo = turmasMap[a.turma] || { nome: a.turma || 'S/T', ano: new Date().getFullYear() }
        const isIntegral = isAlunoIntegralIntermediario(a, allTurmas, allGrupos)

        let finalTurmaNome = turmaInfo.nome
        if (isIntegral && finalTurmaNome && !finalTurmaNome.toUpperCase().includes('INTEGRAL') && !finalTurmaNome.toUpperCase().includes('INTERMEDIÁRIO')) {
          finalTurmaNome = `${finalTurmaNome} - INTEGRAL/INTERMEDIÁRIO`
        }

        return {
          ...a,
          isIntegralIntermediario: isIntegral,
          modalidade: isIntegral ? 'INTEGRAL/INTERMEDIÁRIO' : (a.modalidade || a.dados?.modalidade || ''),
          turno_nome: isIntegral ? 'Integral/Intermediário' : (a.turno_nome || a.turno || ''),
          pendenciasAtrasadas: pendentesAluno.length,
          turmaNome: finalTurmaNome,
          anoLetivo: turmaInfo.ano
        }
      })
    })

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store, max-age=0' }
    })
  } catch (e: any) {
    console.error('Erro em meus-alunos API:', e)
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
