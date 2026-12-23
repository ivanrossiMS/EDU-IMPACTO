import { NextResponse } from 'next/server'
import { createProtectedClient } from '@/lib/server/supabaseServerFactory'
import { requireAuth } from '@/lib/server/authGuard'
import { getAlunoTurmaCursando, resolveTurmaFromList } from '@/lib/studentTurmaUtils'

export const dynamic = 'force-dynamic'

const RESTRITOS_CACHE_TTL_MS = 45_000
const restritosMemoryCache = new Map<string, { data: any[]; expires: number }>()
const restritosInflight = new Map<string, Promise<any[]>>()

export async function GET(request: Request) {
  const { errorResponse } = await requireAuth(request)
  if (errorResponse) return errorResponse

  try {
    const url = new URL(request.url)
    const dateParam = url.searchParams.get('date')
    const forceRefresh = url.searchParams.get('force') === 'true'
    let refDate: Date
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const [y, m, d] = dateParam.split('-').map(Number)
      refDate = new Date(y, m - 1, d, 12, 0, 0)
    } else {
      const spDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
      const [y, m, d] = spDateStr.split('-').map(Number)
      refDate = new Date(y, m - 1, d, 12, 0, 0)
    }

    const DIAS_LABEL = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab']
    const todayK = DIAS_LABEL[refDate.getDay()]

    if (forceRefresh) {
      restritosMemoryCache.delete(todayK)
    } else {
      const cached = restritosMemoryCache.get(todayK)
      if (cached && cached.expires > Date.now()) {
        return NextResponse.json(
          { data: cached.data },
          {
            headers: {
              'Cache-Control': 'private, max-age=30, stale-while-revalidate=60',
            },
          }
        )
      }
    }

    let computePromise = restritosInflight.get(todayK)
    if (!computePromise) {
      computePromise = (async () => {
        const supabase = await createProtectedClient()

        // Função auxiliar para buscar todos os registros burlando o limite de 1000 do PostgREST
        const fetchAll = async (queryBuilder: any) => {
          let allData: any[] = []
          let from = 0
          const limit = 1000
          while (true) {
            const { data, error } = await queryBuilder.range(from, from + limit - 1)
            if (error) throw error
            if (!data || data.length === 0) break
            allData = allData.concat(data)
            if (data.length < limit) break
            from += limit
          }
          return allData
        }

        const [responsaveis, alunos, turmas] = await Promise.all([
          // 1. Fetch responsáveis restritos — apenas os campos necessários
          fetchAll(
            supabase
              .from('responsaveis')
              .select('id, nome, proibido, dias_acesso')
              .or('proibido.eq.true,dias_acesso.neq.{}')
          ),

          // 2. Fetch alunos com projeção JSONB cirúrgica
          fetchAll(
            supabase
              .from('alunos')
              .select(
                'id, nome, turma,' +
                'anoLetivo:dados->>anoLetivo,' +
                'anoLetivoAlt:dados->>ano_letivo,' +
                'historicoTurmas:dados->historicoTurmas,' +
                'autorizados:dados->saude->autorizados,' +
                'responsaveisJson:dados->responsaveis'
              )
              .or('status.eq.ativo,status.eq.matriculado,status.is.null')
          ),

          // 3. Fetch turmas para resolver o nome amigável da turma do aluno
          fetchAll(
            supabase
              .from('turmas')
              .select('id, nome, codigo, ano')
          ).catch(() => []),
        ])

        // ── Monta mapa de responsáveis restritos ──────────────────────────────────
        const restritosMap = new Map<string, { id: string; nome: string; motivo: string }>()
        for (const r of responsaveis) {
          let isRestrito = false
          let motivo = ''
          if (r.proibido === true) {
            isRestrito = true
            motivo = 'Proibido'
          } else if (r.dias_acesso && r.dias_acesso.length > 0) {
            if (!r.dias_acesso.includes(todayK)) {
              isRestrito = true
              motivo = 'Dia Restrito'
            }
          }
          if (isRestrito) {
            restritosMap.set(r.id, { id: r.id, nome: r.nome, motivo })
          }
        }

        // ── Fetch links apenas para os responsáveis restritos encontrados ─────────
        const restritosIds = Array.from(restritosMap.keys())
        let links: any[] = []
        if (restritosIds.length > 0) {
          const chunkSize = 200
          for (let i = 0; i < restritosIds.length; i += chunkSize) {
            const chunk = restritosIds.slice(i, i + chunkSize)
            const { data: lData } = await supabase
              .from('aluno_responsavel')
              .select('aluno_id, responsavel_id, parentesco')
              .in('responsavel_id', chunk)
              .limit(20000)
            
            if (lData) {
              links.push(...lData)
            }
          }
        }

        // ── Pré-indexa links por aluno_id para O(1) lookup (evita .filter() em loop) ──
        const linksByAluno = new Map<string, typeof links>()
        for (const link of links) {
          const arr = linksByAluno.get(link.aluno_id) || []
          arr.push(link)
          linksByAluno.set(link.aluno_id, arr)
        }

        // ── Combina dados ─────────────────────────────────────────────────────────
        const studentsResult: any[] = []

        for (const aluno of alunos) {
          const restritosDoAluno: { nome: string; parentesco: string; motivo: string }[] = []

          // Check linked responsaveis (tabela aluno_responsavel)
          const alunoLinks = linksByAluno.get(String(aluno.id)) || []
          for (const l of alunoLinks) {
            const rData = restritosMap.get(l.responsavel_id)
            if (rData) {
              restritosDoAluno.push({
                nome: rData.nome,
                parentesco: l.parentesco || 'Responsável',
                motivo: rData.motivo,
              })
            }
          }

          // Check JSON autorizados (dados->saude->autorizados) — agora projetado diretamente
          const autorizados: any[] = (aluno as any).autorizados || []
          for (const aut of autorizados) {
            let isRestrito = false
            let motivo = ''
            if (aut.proibido === true) {
              isRestrito = true
              motivo = 'Proibido'
            } else if (aut.diasSemana && aut.diasSemana.length > 0) {
              if (!aut.diasSemana.includes(todayK)) {
                isRestrito = true
                motivo = 'Dia Restrito'
              }
            }
            if (isRestrito) {
              restritosDoAluno.push({
                nome: aut.nome,
                parentesco: aut.parentesco || 'Autorizado',
                motivo,
              })
            }
          }

          // Check JSON responsaveis (dados->responsaveis) — legacy/fallback — projetado diretamente
          const resps: any[] = (aluno as any).responsaveisJson || []
          for (const r of resps) {
            let isRestrito = false
            let motivo = ''
            if (r.proibido === true) {
              isRestrito = true
              motivo = 'Proibido'
            } else if (r.diasAcesso && r.diasAcesso.length > 0) {
              if (!r.diasAcesso.includes(todayK)) {
                isRestrito = true
                motivo = 'Dia Restrito'
              }
            }
            if (isRestrito) {
              restritosDoAluno.push({
                nome: r.nome,
                parentesco: r.parentesco || 'Responsável',
                motivo,
              })
            }
          }

          if (restritosDoAluno.length > 0) {
            const seen = new Set<string>()
            const uniqueRestritos = restritosDoAluno.filter(v => {
              if (seen.has(v.nome)) return false
              seen.add(v.nome)
              return true
            })

            const alunoAno = (aluno as any).anoLetivo || (aluno as any).anoLetivoAlt || undefined
            const turmaRef = getAlunoTurmaCursando(aluno, alunoAno) || String(aluno.turma || '').trim()
            const resolvedTurma = turmaRef ? resolveTurmaFromList(turmas, turmaRef, alunoAno) : null
            const turmaNome = resolvedTurma?.nome || turmaRef || ''

            studentsResult.push({
              id: aluno.id,
              nome: aluno.nome,
              turma: aluno.turma,
              turmaNome,
              foto: aluno.foto,
              restritos: uniqueRestritos,
            })
          }
        }

        if (studentsResult.length > 0) {
          const studentIds = studentsResult.map(s => s.id)
          const { data: photosData } = await supabase
            .from('alunos')
            .select('id, foto, foto_url, dados_foto:dados->>foto, dados_avatar:dados->>avatarUrl, dados_foto_url:dados->>fotoUrl')
            .in('id', studentIds)
          
          const photoMap = new Map(
            photosData?.map((p: any) => [
              p.id,
              p.foto || p.foto_url || p.dados_foto || p.dados_avatar || p.dados_foto_url || null
            ]) || []
          )
          for (const s of studentsResult) {
            s.foto = photoMap.get(s.id) || null
          }
        }

        restritosMemoryCache.set(todayK, { data: studentsResult, expires: Date.now() + RESTRITOS_CACHE_TTL_MS })
        return studentsResult
      })().finally(() => {
        restritosInflight.delete(todayK)
      })
      restritosInflight.set(todayK, computePromise)
    }

    const studentsResult = await computePromise

    return NextResponse.json(
      { data: studentsResult },
      {
        headers: {
          'Cache-Control': 'private, max-age=30, stale-while-revalidate=60',
        },
      }
    )
  } catch (err: any) {
    console.error('[API portaria/restritos-hoje] Erro:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
