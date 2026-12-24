import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server/authGuard'
import { createProtectedClient } from '@/lib/server/supabaseAuthFactory'
import { getCachedActiveAlunos, getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { resolveSystemSchoolYears } from '@/lib/schoolYearUtils'

export const dynamic = 'force-dynamic'

const pedidosSummaryCache = new Map<string, { data: any; expires: number }>()
const inflightPedidosSummary = new Map<string, Promise<any>>()

const EVENTOS_LIVROS = ['livros', 'apostilas em', 'apostilas fund2', 'apostila em', 'apostila fund2', 'apostilas ens. médio', 'liv', 'itinerário', 'itinerario', 'arte', 'inglês', 'ingles']

function normKey(s?: string): string {
  return String(s || '').toLowerCase().trim()
}

function isEventoLivro(descricao?: string): boolean {
  if (!descricao) return false
  const lowerDesc = descricao.toLowerCase()
  return EVENTOS_LIVROS.some(e => lowerDesc.includes(e))
}

function extractYearFromDateStr(val?: unknown): string | null {
  if (!val) return null
  const str = String(val).trim()
  const iso = str.match(/^(\d{4})/)
  if (iso) return iso[1]
  const br = str.match(/^\d{2}\/\d{2}\/(\d{4})/)
  if (br) return br[1]
  return null
}

const resolverDesc = (raw: any): string => {
  if (raw.evento?.trim()) return raw.evento.trim()
  if (raw.eventoDescricao?.trim()) return raw.eventoDescricao.trim()
  return raw.descricao?.trim() ?? ''
}

export async function GET(request: Request) {
  const { errorResponse } = await requireAuth()
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const anoParam = (searchParams.get('ano') || '').trim()
    const supabase = await createProtectedClient()

    let targetAno = ''
    if (anoParam === 'todos') {
      targetAno = 'todos'
    } else if (/^\d{4}$/.test(anoParam)) {
      targetAno = anoParam
    } else {
      const { data: calRow } = await supabase
        .from('configuracoes')
        .select('valor')
        .eq('chave', 'cfgCalendarioLetivo')
        .maybeSingle()
      const calList = Array.isArray(calRow?.valor) ? calRow.valor : []
      const { anoVigente } = resolveSystemSchoolYears({ cfgCalendarioLetivo: calList, fallbackYears: [] })
      targetAno = anoVigente
    }

    const cacheKey = targetAno
    const nowMs = Date.now()
    const cached = pedidosSummaryCache.get(cacheKey)
    if (cached && cached.expires > nowMs) {
      return NextResponse.json(cached.data, {
        headers: { 'Cache-Control': 'private, max-age=15, stale-while-revalidate=60' }
      })
    }

    let promise = inflightPedidosSummary.get(cacheKey)
    if (!promise) {
      promise = (async () => {
        // Buscamos em paralelo os dados estritamente necessários, reutilizando o cache de alunos e turmas
        const [resTitulos, resPedidos, resManuais, activeAlunos, { allTurmas }] = await Promise.all([
          supabase.from('titulos').select('id, aluno, evento_descricao, descricao, valor, created_at, vencimento, dados'),
          supabase.from('adm_pedidos_livros').select('id, dados'),
          supabase.from('adm_pedidos_livros_manuais').select('id, dados'),
          getCachedActiveAlunos(),
          getCachedTurmasAndGrupos()
        ])

        const titulos = resTitulos.data || []
        const pedidosMeta = (resPedidos.data || []).map(row => ({ id: row.id, ...(row.dados || {}) }))
        const pedidosManuais = (resManuais.data || []).map(row => ({ id: row.id, ...(row.dados || {}) }))
        const alunos = activeAlunos || []
        const turmas = allTurmas || []

        // HashMaps para O(1) Lookups
        const turmasMap = new Map<string, any>()
        for (const t of turmas) {
          if (t.id) turmasMap.set(String(t.id), t)
          if (t.codigo) turmasMap.set(String(t.codigo), t)
        }

        const alunosMapByNome = new Map<string, any>()
        const alunosMapById = new Map<string, any>()
        for (const a of alunos) {
          if (a.nome) alunosMapByNome.set(a.nome, a)
          if (a.id) alunosMapById.set(String(a.id), a)
        }

        const pedidosMetaMap = new Map<string, any>()
        for (const p of pedidosMeta) {
          if (p.tituloId) pedidosMetaMap.set(String(p.tituloId), p)
          if (p.id) pedidosMetaMap.set(String(p.id), p)
        }

        // Helper para resolver anos vinculados ao aluno e turma correspondente ao ano do pedido
        const getStudentYears = (alu: any): string[] => {
          if (!alu) return []
          const set = new Set<string>()
          const hist = alu.historicoTurmas || alu.dados?.historicoTurmas || []
          if (Array.isArray(hist)) {
            for (const h of hist) {
              const y = String(h?.anoLetivo || h?.ano || '').trim()
              if (/^\d{4}$/.test(y)) set.add(y)
            }
          }
          const tObj = alu.turma ? turmasMap.get(String(alu.turma)) : null
          if (tObj?.ano && /^\d{4}$/.test(String(tObj.ano).trim())) set.add(String(tObj.ano).trim())
          const aAno = String(alu.anoLetivo || alu.dados?.anoLetivo || alu.ano_letivo || '').trim()
          if (/^\d{4}$/.test(aAno)) set.add(aAno)
          return Array.from(set)
        }

        const resolveTurmaForYear = (alu: any, year: string, explicitTurmaId?: string, explicitTurmaNome?: string): string => {
          if (explicitTurmaNome && explicitTurmaNome !== 'S/T' && explicitTurmaNome !== '—') return explicitTurmaNome
          if (explicitTurmaId) {
            const tExplicit = turmasMap.get(String(explicitTurmaId))
            if (tExplicit?.nome) return tExplicit.nome
          }
          if (alu) {
            const hist = alu.historicoTurmas || alu.dados?.historicoTurmas || []
            if (Array.isArray(hist) && year) {
              const matchHist = hist.filter((h: any) => String(h?.anoLetivo || h?.ano || '').trim() === year)
              if (matchHist.length > 0) {
                const lastH = matchHist[matchHist.length - 1]
                const tH = turmasMap.get(String(lastH.serieTurma || lastH.turma || ''))
                if (tH?.nome) return tH.nome
                if (lastH.turmaNome || lastH.serieTurma) return String(lastH.turmaNome || lastH.serieTurma)
              }
            }
            const tObj = alu.turma ? turmasMap.get(String(alu.turma)) : null
            if (tObj?.nome) return tObj.nome
            if (alu.turma) return String(alu.turma)
          }
          return 'S/T'
        }

        // Fonte 1: parcelas[] dentro de cada aluno (mesma prioridade da tela /administrativo/pedidos-livros)
        const parcelasDeAlunos: any[] = []
        const alunosComParcDiretas = new Set<string>()
        for (const alu of alunos) {
          const parcs: any[] = alu.parcelas || alu.dados?.parcelas || []
          if (!Array.isArray(parcs)) continue
          for (let i = 0; i < parcs.length; i++) {
            const p = parcs[i]
            const desc = resolverDesc(p)
            if (!isEventoLivro(desc)) continue
            alunosComParcDiretas.add(alu.nome)
            parcelasDeAlunos.push({
              id: `alu-${alu.id}-p-${p.num ?? p.codigo ?? `idx-${i}`}`,
              aluno: alu.nome,
              alunoId: alu.id,
              turmaId: p.turmaId || p.turma_id,
              turma: p.turma,
              anoLetivo: p.anoLetivo || p.ano_letivo || p.ano,
              eventoDescricao: desc,
              valor: Number(p.valor) || 0,
              dataLancamento: p.dataLancamento || p.created_at,
              created_at: p.created_at,
              vencimento: p.vencimento ?? ''
            })
          }
        }

        // Fonte 2: titulos (para alunos sem parcelas diretas no objeto aluno)
        const parcelasDeTitulos: any[] = []
        for (const t of titulos) {
          if (alunosComParcDiretas.has(t.aluno)) continue
          const desc = resolverDesc({
            evento: t.dados?.evento,
            eventoDescricao: t.evento_descricao || t.dados?.eventoDescricao,
            descricao: t.descricao
          })
          if (!isEventoLivro(desc)) continue
          const matchingAluno = alunosMapByNome.get(t.aluno) || alunosMapById.get(String(t.dados?.alunoId || ''))
          parcelasDeTitulos.push({
            id: t.id,
            aluno: t.aluno,
            alunoId: matchingAluno?.id || t.dados?.alunoId,
            turmaId: t.dados?.turmaId || t.dados?.turma_id,
            turma: t.dados?.turma,
            anoLetivo: t.dados?.anoLetivo || t.dados?.ano_letivo || t.dados?.ano,
            eventoDescricao: desc,
            valor: Number(t.valor) || 0,
            dataLancamento: t.dados?.dataLancamento || t.dados?.data_lancamento || t.created_at,
            created_at: t.created_at,
            vencimento: t.vencimento
          })
        }

        const todasParcelas = [...parcelasDeAlunos, ...parcelasDeTitulos, ...pedidosManuais]

        const mapOrders = new Map<string, any>()
        let totalValue = 0, entregueCount = 0, preparadoCount = 0, pendenteCount = 0

        for (const p of todasParcelas) {
          const matchingAluno = alunosMapByNome.get(p.aluno) || (p.alunoId ? alunosMapById.get(String(p.alunoId)) : undefined)
          const explicitTurmaObj = p.turmaId ? turmasMap.get(String(p.turmaId)) : null

          const yearFromParc = extractYearFromDateStr(p.anoLetivo || p.ano_letivo || p.ano)
          const yearFromExplicitTurma = explicitTurmaObj?.ano ? String(explicitTurmaObj.ano).trim() : null
          const yearFromVenc = extractYearFromDateStr(p.vencimento)
          const yearFromDataLanc = extractYearFromDateStr(p.dataLancamento || p.created_at)
          const studentYears = getStudentYears(matchingAluno)

          let anoLetivoCalculado = yearFromParc || yearFromExplicitTurma
          if (!anoLetivoCalculado) {
            if (yearFromVenc && studentYears.includes(yearFromVenc)) {
              anoLetivoCalculado = yearFromVenc
            } else if (studentYears.length === 1) {
              anoLetivoCalculado = studentYears[0]
            } else {
              anoLetivoCalculado = yearFromVenc || yearFromDataLanc || studentYears[0] || new Date().getFullYear().toString()
            }
          }

          if (targetAno !== 'todos' && anoLetivoCalculado !== targetAno) {
            continue
          }

          const finalTurma = resolveTurmaForYear(matchingAluno, anoLetivoCalculado, p.turmaId, p.turma)
          const key = `${p.aluno}__${p.eventoDescricao}__${anoLetivoCalculado}`

          const compositeMetaKey = `ped-${normKey(p.aluno)}__${normKey(p.eventoDescricao)}__${normKey(finalTurma)}`
          const compositeNoTurmaKey = `ped-${normKey(p.aluno)}__${normKey(p.eventoDescricao)}__`
          const pMeta = pedidosMetaMap.get(String(p.id)) || pedidosMetaMap.get(compositeMetaKey) || pedidosMetaMap.get(compositeNoTurmaKey)

          if (!mapOrders.has(key)) {
            mapOrders.set(key, {
              id: p.id,
              aluno: p.aluno,
              turma: finalTurma || 'S/T',
              anoLetivo: anoLetivoCalculado,
              material: p.eventoDescricao,
              valor: 0,
              feito: pMeta?.feito ?? false,
              entregue: pMeta?.entregue ?? false,
              timestamp: new Date(p.dataLancamento || p.created_at || p.vencimento || 0).getTime()
            })
          } else {
            const existing = mapOrders.get(key)
            if (pMeta?.feito) existing.feito = true
            if (pMeta?.entregue) existing.entregue = true
            if (finalTurma && (!existing.turma || existing.turma === 'S/T' || existing.turma === '—')) {
              existing.turma = finalTurma
            }
          }

          const val = Number(p.valor) || 0
          mapOrders.get(key).valor += val
          totalValue += val
        }

        const uniqueOrders = Array.from(mapOrders.values())
        for (const o of uniqueOrders) {
          if (o.entregue) entregueCount++
          else if (o.feito) preparadoCount++
          else pendenteCount++
        }

        const sortedOrders = uniqueOrders.sort((a, b) => b.timestamp - a.timestamp)
        const recentOrders = sortedOrders.slice(0, 50)

        const payload = {
          anoVigente: targetAno,
          totalOrders: uniqueOrders.length,
          totalValue,
          entregueCount,
          preparadoCount,
          pendenteCount,
          recentOrders
        }
        pedidosSummaryCache.set(cacheKey, { data: payload, expires: Date.now() + 15_000 })
        return payload
      })().finally(() => {
        inflightPedidosSummary.delete(cacheKey)
      })
      inflightPedidosSummary.set(cacheKey, promise)
    }

    const payload = await promise
    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'private, max-age=15, stale-while-revalidate=60' }
    })
  } catch (err: any) {
    console.error('Error fetching pedidos-summary:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
