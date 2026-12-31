import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import {
  listActiveTurmaClassmates,
  searchActiveClassmates,
  type SearchableClassmateResult,
} from '@/lib/impacto-play/classmatesSearch'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { loadAllSnakeStatsMap } from '@/lib/impacto-play/snake/snakeStatsServer'
import { getTierByWins, getTotalCompetitiveWins } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

let snakeStudentsCache: { rows: any[]; ts: number } | null = null
let snakeStudentsInflight: Promise<any[]> | null = null
const CACHE_TTL_MS = 60 * 1000

async function getAllActiveStudents(sb: any): Promise<any[]> {
  const now = Date.now()
  if (snakeStudentsCache && now - snakeStudentsCache.ts < CACHE_TTL_MS) {
    return snakeStudentsCache.rows
  }
  if (snakeStudentsInflight) return snakeStudentsInflight

  snakeStudentsInflight = (async () => {
    try {
      const rows: any[] = []
      const PAGE_SIZE = 1000
      for (let page = 0; page < 15; page++) {
        const from = page * PAGE_SIZE
        const to = from + PAGE_SIZE - 1
        const { data, error } = await sb
          .from('alunos')
          .select(
            'id, nome, turma, serie, turno, status, situacaoAlt:dados->>situacao, statusAlt:dados->>status, anoLetivo:dados->>anoLetivo, anoLetivoAlt:dados->>ano_letivo, serieAlt:dados->>serie, turnoAlt:dados->>turno, historicoTurmas:dados->historicoTurmas'
          )
          .or('status.neq.inativo,status.is.null')
          .order('nome', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)

        if (error) throw error
        const batch = Array.isArray(data) ? data : []
        rows.push(...batch)
        if (batch.length < PAGE_SIZE) break
      }
      snakeStudentsCache = { rows, ts: Date.now() }
      return rows
    } finally {
      snakeStudentsInflight = null
    }
  })()

  return snakeStudentsInflight
}

async function enrichResults(sb: any, items: SearchableClassmateResult[]) {
  const ids = items.map(i => i.id).filter(Boolean)
  const profileMap = new Map<string, any>()
  let snakeStatsMap = new Map<string, any>()
  if (ids.length > 0) {
    const [{ data: profs }, loadedSnakeMap] = await Promise.all([
      sb
        .from('play_profiles')
        .select('player_id, level, duel_wins, selected_avatar_url, selected_background_url, selected_border_url')
        .in('player_id', ids),
      loadAllSnakeStatsMap(sb),
    ])
    snakeStatsMap = loadedSnakeMap
    for (const p of profs || []) {
      profileMap.set(String(p.player_id), p)
    }
  }
  return items.map(item => {
    const p = profileMap.get(item.id)
    const snakeWins = snakeStatsMap.get(item.id)?.wins || 0
    const totalWins = getTotalCompetitiveWins(p?.duel_wins, snakeWins)
    const tier = getTierByWins(totalWins).tier
    return {
      ...item,
      level: p?.level || 1,
      tierName: tier.name,
      tierEmoji: tier.emoji,
      avatarUrl: p?.selected_avatar_url || null,
      backgroundUrl: p?.selected_background_url || null,
      borderUrl: p?.selected_border_url || null,
    }
  })
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const search = (searchParams.get('search') || searchParams.get('q') || '').trim()
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const sb = getAdminClient()
    const [activeAlunos, { allTurmas }, cfg] = await Promise.all([
      getAllActiveStudents(sb),
      getCachedTurmasAndGrupos(),
      getImpactoPlayConfig(),
    ])

    if (search.length < 2) {
      if (actor.isStaff) {
        return NextResponse.json({
          myTurma: '',
          turmaClassmates: [],
          students: [],
          totalMatched: 0,
        })
      }

      const turmaRes = listActiveTurmaClassmates({
        students: activeAlunos,
        turmasList: allTurmas,
        myPlayerId: actor.playerId,
        myTurma: actor.turma,
        mySerie: actor.serie,
        anoVigente: '',
      })
      const enriched = await enrichResults(sb, turmaRes.classmates.slice(0, 40))
      return NextResponse.json({
        myTurma: turmaRes.turmaLabel || actor.turma || '',
        turmaClassmates: enriched,
        students: enriched,
        totalMatched: enriched.length,
      })
    }

    const { matches: rawMatches, totalMatched: rawTotal } = searchActiveClassmates({
      students: activeAlunos,
      turmasList: allTurmas,
      myPlayerId: actor.playerId,
      myTurma: actor.turma,
      mySerie: actor.serie,
      anoVigente: '',
      query: search,
      limit: 30,
    })

    const matches =
      !actor.isStaff && cfg.rules.restrictDuelsToSameGrade
        ? rawMatches.filter(m => m.sameSerie || m.sameTurma)
        : rawMatches

    const enriched = await enrichResults(sb, matches)
    return NextResponse.json({
      myTurma: actor.turma || '',
      turmaClassmates: [],
      students: enriched,
      totalMatched: !actor.isStaff && cfg.rules.restrictDuelsToSameGrade ? matches.length : rawTotal,
    })
  } catch (err: any) {
    console.error('[impacto-play/snake/students GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao buscar alunos.' }, { status: 500 })
  }
}
