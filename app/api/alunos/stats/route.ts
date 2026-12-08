import { NextResponse } from 'next/server'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import { requireStaff } from '@/lib/server/authGuard'
import { isAlunoIntegralIntermediario } from '@/lib/studentTurmaUtils'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'

export const dynamic = 'force-dynamic'

const STATS_CACHE_TTL_MS = 45 * 1000
const gStats = globalThis as unknown as {
  __alunosStatsCache?: { data: any; expires: number }
  __alunosStatsInflight?: Promise<any> | null
}

export async function GET(request: Request) {
  try {
    const { user, errorResponse } = await requireStaff(request)
    if (errorResponse) return errorResponse

    const now = Date.now()
    if (gStats.__alunosStatsCache && gStats.__alunosStatsCache.expires > now) {
      return NextResponse.json(gStats.__alunosStatsCache.data, {
        headers: {
          'Cache-Control': 'private, max-age=30, stale-while-revalidate=60'
        }
      })
    }

    if (!gStats.__alunosStatsInflight) {
      gStats.__alunosStatsInflight = (async () => {
        // Projeção mínima necessária para estatísticas e modalidade integral (sem fotos base64 ou parcelas)
        const [{ data: students, error }, { allTurmas, allGrupos }] = await Promise.all([
          supabase
            .from('alunos')
            .select(
              'id, status, turno, turma, serie, unidade, historicoTurmas:dados->historicoTurmas, isIntegralIntermediario:dados->isIntegralIntermediario, modalidade:dados->modalidade, anoLetivo:dados->>anoLetivo, ano_letivo:dados->>ano_letivo, turnoDados:dados->>turno'
            ),
          getCachedTurmasAndGrupos()
        ])

        if (error) {
          throw new Error(error.message)
        }

        const allStudents = students || []
        const total = allStudents.length
        let ativos = 0
        let inativos = 0
        let integral = 0
        let integralAtivos = 0

        for (const raw of allStudents as any[]) {
          const s = raw.turno ? raw : { ...raw, turno: raw.turnoDados || '' }
          const isAtivo = s.status !== 'inativo' && s.status !== 'Inativo'
          if (isAtivo) {
            ativos++
          } else {
            inativos++
          }

          const isIntegral = isAlunoIntegralIntermediario(s, allTurmas || [], allGrupos || [])
          if (isIntegral) {
            integral++
            if (isAtivo) {
              integralAtivos++
            }
          }
        }

        const payload = {
          total,
          ativos,
          inativos,
          integral: integralAtivos,
          integralAtivos,
          integralTotal: integral
        }
        gStats.__alunosStatsCache = { data: payload, expires: Date.now() + STATS_CACHE_TTL_MS }
        return payload
      })().finally(() => {
        gStats.__alunosStatsInflight = null
      })
    }

    const payload = await gStats.__alunosStatsInflight

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'private, max-age=30, stale-while-revalidate=60'
      }
    })
  } catch (e: any) {
    console.error('[API alunos/stats] Exception:', e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
