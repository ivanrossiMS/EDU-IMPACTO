import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import {
  isIgnoredSubjectName,
  normalizeSubjectKey,
  normStr,
  resolveVinculoAlunoTurma,
} from '@/lib/ataResultadosEngine'
import { isBoletimMediaAnual } from '@/lib/notasEngine'

export const dynamic = 'force-dynamic'

function normId(v: any): string {
  const s = String(v ?? '').trim()
  if (!s) return ''
  return s.replace(/^0+/, '') || s
}

function parseDados(raw: any): Record<string, any> {
  if (!raw) return {}
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) || {}
    } catch {
      return {}
    }
  }
  return typeof raw === 'object' ? raw : {}
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const turmaIdParam = (searchParams.get('turma_id') || '').trim()
    const anoParam = (searchParams.get('ano') || '').trim()

    if (!turmaIdParam) {
      return NextResponse.json({ error: 'turma_id é obrigatório' }, { status: 400 })
    }

    // 1. Buscar todas as turmas (id, codigo, nome, ano) para resolver ano letivo e destino de remanejamento com precisão
    const { data: allTurmasRows } = await supabase
      .from('turmas')
      .select('id, codigo, nome, serie, turno, ano, unidade, dados')

    const allTurmas = allTurmasRows || []
    const turmasYearMap = new Map<string, string>()
    const turmasNameMap = new Map<string, string>()
    for (const t of allTurmas) {
      const anoT = t.ano ? String(t.ano).trim() : ''
      const nomeT = String(t.nome || '').trim()
      for (const tok of [t.id, t.codigo, t.nome]) {
        const key = normStr(tok)
        if (!key) continue
        if (anoT && !turmasYearMap.has(key)) turmasYearMap.set(key, anoT)
        if (nomeT && !turmasNameMap.has(key)) turmasNameMap.set(key, nomeT)
      }
    }

    let turma = allTurmas.find((t) => String(t.id) === turmaIdParam) || null
    if (!turma) {
      turma =
        allTurmas.find(
          (t) =>
            normStr(t.nome) === normStr(turmaIdParam) &&
            (!anoParam || String(t.ano) === String(anoParam))
        ) ||
        allTurmas.find((t) => normStr(t.nome) === normStr(turmaIdParam)) ||
        null
    }

    if (!turma) {
      return NextResponse.json({ error: 'Turma não encontrada' }, { status: 404 })
    }

    const anoStr = anoParam || String(turma.ano || '')

    // 2. Buscar todos os boletins vinculados diretamente à turma_id
    let turmaBoletins: any[] = []
    {
      let page = 0
      const pageSize = 1000
      while (page < 6) {
        const { data: bPage, error: bErr } = await supabase
          .from('boletins')
          .select('*')
          .eq('turma_id', turma.id)
          .order('created_at', { ascending: false })
          .range(page * pageSize, (page + 1) * pageSize - 1)
        if (bErr) throw bErr
        if (!bPage || bPage.length === 0) break
        turmaBoletins = turmaBoletins.concat(bPage)
        if (bPage.length < pageSize) break
        page++
      }
    }

    // Filtrar boletins pelo ano letivo se especificado
    const turmaBoletinsAno = turmaBoletins.filter((b: any) => {
      const d = parseDados(b.dados)
      const bAno = d.ano ? String(d.ano).trim() : ''
      return !anoStr || !bAno || bAno === anoStr
    })

    // 3. Buscar todos os alunos vinculados à turma (incluindo INATIVOS e histórico)
    const turmaTokens = Array.from(
      new Set([turma.id, turma.codigo, turma.nome].filter(Boolean).map((v) => String(v).trim()))
    )

    const orClauses: string[] = []
    for (const tok of turmaTokens) {
      const safe = /[ ,()\/]/.test(tok) ? `"${tok.replace(/"/g, '\\"')}"` : tok
      orClauses.push(`turma.eq.${safe}`)
      orClauses.push(`dados->>turma.eq.${safe}`)
      const jsonSafe = tok.replace(/"/g, '\\"')
      orClauses.push(`dados->historicoTurmas.cs.[{"serieTurma":"${jsonSafe}"}]`)
      orClauses.push(`dados->historicoTurmas.cs.[{"turma":"${jsonSafe}"}]`)
      orClauses.push(`dados->historicoTurmas.cs.[{"turmaId":"${jsonSafe}"}]`)
      orClauses.push(`dados->historicoTurmas.cs.[{"turma_id":"${jsonSafe}"}]`)
    }

    const { data: alunosByTurma, error: alunosErr } = await supabase
      .from('alunos')
      .select('id, nome, matricula, turma, serie, turno, status, unidade, dados, updated_at, created_at')
      .or(orClauses.join(','))
      .order('nome', { ascending: true })
      .limit(2000)

    if (alunosErr) throw alunosErr

    const alunosMap = new Map<string, any>()
    for (const a of alunosByTurma || []) {
      const key = normId(a.id)
      if (key) alunosMap.set(key, a)
    }

    // Garantir que alunos com boletim na turma também sejam carregados mesmo se o campo turma mudou sem histórico
    const boletimAlunoIds = Array.from(
      new Set(
        turmaBoletinsAno
          .map((b: any) => String(b.aluno_id || '').trim())
          .filter(Boolean)
      )
    )
    const missingIds = boletimAlunoIds.filter((bid) => !alunosMap.has(normId(bid)))

    if (missingIds.length > 0) {
      const paddedAndRaw = Array.from(
        new Set(missingIds.flatMap((id) => [id, normId(id)]).filter(Boolean))
      )
      for (let i = 0; i < paddedAndRaw.length; i += 100) {
        const chunk = paddedAndRaw.slice(i, i + 100)
        const { data: extraAlunos } = await supabase
          .from('alunos')
          .select('id, nome, matricula, turma, serie, turno, status, unidade, dados, updated_at, created_at')
          .in('id', chunk)
        for (const a of extraAlunos || []) {
          const key = normId(a.id)
          if (key && !alunosMap.has(key)) {
            alunosMap.set(key, a)
          }
        }
      }
    }

    // 4. Buscar também boletins do mesmo ano por aluno_id (para que alunos trocados de turma exibam suas notas na turma atual!)
    const allStudentIdRefs = Array.from(
      new Set(
        Array.from(alunosMap.values()).flatMap((a: any) => [
          String(a.id || '').trim(),
          normId(a.id),
          String(a.matricula || '').trim(),
        ]).filter(Boolean)
      )
    )

    const allBoletinsMap = new Map<string, any>()
    for (const b of turmaBoletinsAno) {
      allBoletinsMap.set(String(b.id), b)
    }

    if (allStudentIdRefs.length > 0) {
      for (let i = 0; i < allStudentIdRefs.length; i += 120) {
        const chunk = allStudentIdRefs.slice(i, i + 120)
        const { data: extraBols } = await supabase
          .from('boletins')
          .select('*')
          .in('aluno_id', chunk)
          .order('created_at', { ascending: false })
        for (const b of extraBols || []) {
          const d = parseDados(b.dados)
          const bTurmaAno = b.turma_id ? turmasYearMap.get(normStr(b.turma_id)) || '' : ''
          const bAno = d.ano ? String(d.ano).trim() : bTurmaAno
          // Nunca mistura boletins de outro ano letivo
          if (anoStr && bAno && bAno !== anoStr) continue
          if (!allBoletinsMap.has(String(b.id))) {
            allBoletinsMap.set(String(b.id), b)
          }
        }
      }
    }

    const allBoletins = Array.from(allBoletinsMap.values())
    const boletinsByAlunoNorm = new Map<string, any[]>()
    for (const b of allBoletins) {
      const ref = normId(b.aluno_id)
      if (!ref) continue
      const list = boletinsByAlunoNorm.get(ref) || []
      list.push(b)
      boletinsByAlunoNorm.set(ref, list)
    }

    // 5. Filtrar e resolver vínculo exato de cada aluno na turma
    const turmaBoletinsStudentSet = new Set(
      turmaBoletinsAno.map((b: any) => normId(b.aluno_id)).filter(Boolean)
    )

    const alunosFinais: any[] = []
    const disciplinasDetectadasSet = new Map<string, string>()

    for (const aluno of alunosMap.values()) {
      const aNorm = normId(aluno.id)
      const matNorm = normId(aluno.matricula)
      const hasBoletimNaTurma =
        turmaBoletinsStudentSet.has(aNorm) || (matNorm ? turmaBoletinsStudentSet.has(matNorm) : false)

      const vinculo = resolveVinculoAlunoTurma({
        aluno,
        turma,
        anoStr,
        turmasYearMap,
        turmasNameMap,
        hasBoletimNaTurma,
      })

      if (!vinculo.belongsToTurmaInYear) {
        continue
      }

      const rawBols = [
        ...(boletinsByAlunoNorm.get(aNorm) || []),
        ...(matNorm && matNorm !== aNorm ? boletinsByAlunoNorm.get(matNorm) || [] : []),
      ]

      // Se está cursando nesta turma: prioriza os boletins da turma atual e inclui eventuais boletins do mesmo ano (ex: bimestres antes do remanejamento).
      // Se foi remanejado ou transferido: não mistura notas da turma nova nem polui disciplinasDetectadas da turma antiga.
      const bolsDaTurma = rawBols.filter((b) => String(b.turma_id) === String(turma.id))
      const hasAnualNaTurma = bolsDaTurma.some((b) => isBoletimMediaAnual(b))
      const bolsEfetivos =
        vinculo.status === 'cursando'
          ? hasAnualNaTurma
            ? bolsDaTurma
            : bolsDaTurma.length > 0
              ? [...bolsDaTurma, ...rawBols.filter((b) => String(b.turma_id) !== String(turma.id))]
              : rawBols
          : []

      // Coletar nomes de disciplinas detectadas apenas dos boletins efetivos de alunos cursando
      for (const b of bolsEfetivos) {
        const d = parseDados(b.dados)
        const discs = Array.isArray(d.disciplinas) ? d.disciplinas : []
        for (const disc of discs) {
          const nomeDisc = String(disc?.nome || '').trim()
          if (!nomeDisc || isIgnoredSubjectName(nomeDisc)) continue
          const key = normalizeSubjectKey(nomeDisc)
          if (key && !disciplinasDetectadasSet.has(key)) {
            disciplinasDetectadasSet.set(key, nomeDisc)
          }
        }
      }

      alunosFinais.push({
        id: String(aluno.id),
        nome: String(aluno.nome || '').trim(),
        matricula: String(aluno.matricula || aluno.id || '').trim(),
        status: aluno.status || 'ativo',
        turma: aluno.turma || '',
        vinculoTurma: {
          status: vinculo.status,
          situacaoLabel: vinculo.situacaoLabel,
          destinoTurma: vinculo.destinoTurma,
        },
        boletins: bolsEfetivos,
      })
    }

    // Ordenar estritamente em ordem alfabética (A-Z pt-BR)
    alunosFinais.sort((a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
    )

    return NextResponse.json(
      {
        turma,
        ano: anoStr,
        alunos: alunosFinais,
        disciplinasDetectadas: Array.from(disciplinasDetectadasSet.values()),
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    )
  } catch (e: any) {
    console.error('GET /api/academico/ata-resultados error:', e)
    return NextResponse.json({ error: e.message || 'Erro interno' }, { status: 500 })
  }
}
