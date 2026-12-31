import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  getGeoApiUsageSummary,
  getGeoInfiniteProviderStatus,
  loadGeoRecentMatchesSafe,
  loadGeoTournaments,
  upsertGeoTournament,
} from '@/lib/impacto-play/geoguess/storageServer'
import type { GeoTournament } from '@/lib/impacto-play/geoguess/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (!actor.isStaff) return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 })

  try {
    const sb = getAdminClient()
    const cfg = await getImpactoPlayConfig()
    const [tournaments, apiUsage, recentMatches, infiniteEngine] = await Promise.all([
      loadGeoTournaments(sb),
      getGeoApiUsageSummary(sb),
      loadGeoRecentMatchesSafe(sb, null, 200),
      getGeoInfiniteProviderStatus(sb, cfg),
    ])

    // Aggregate pedagogical analytics by class (turma)
    const turmaStatsMap = new Map<string, { turma: string; matches: number; totalScore: number; totalError: number; countriesHit: number; students: Set<string> }>()
    for (const m of recentMatches) {
      const turma = String(m.turma || 'Sem turma').trim()
      const entry = turmaStatsMap.get(turma) || {
        turma,
        matches: 0,
        totalScore: 0,
        totalError: 0,
        countriesHit: 0,
        students: new Set<string>(),
      }
      entry.matches++
      entry.totalScore += Number(m.total_score || 0)
      entry.totalError += Number(m.avg_error_km || 0)
      entry.countriesHit += Number(m.countries_hit || 0)
      if (m.player_id) entry.students.add(String(m.player_id))
      turmaStatsMap.set(turma, entry)
    }

    const turmaAnalytics = Array.from(turmaStatsMap.values()).map(t => ({
      turma: t.turma,
      matches: t.matches,
      studentsCount: t.students.size,
      avgScore: Math.round(t.totalScore / Math.max(1, t.matches)),
      avgErrorKm: Math.round(t.totalError / Math.max(1, t.matches)),
      countriesHit: t.countriesHit,
    }))

    return NextResponse.json({
      tournaments,
      apiUsage,
      infiniteEngine,
      turmaAnalytics,
      recentMatches: recentMatches.slice(0, 40).map(m => ({
        playerName: m.player_name,
        turma: m.turma,
        mode: m.mode,
        totalScore: m.total_score,
        avgErrorKm: m.avg_error_km,
        countriesHit: m.countries_hit,
        perfectGuesses: m.perfect_guesses,
        finishedAt: m.finished_at || m.joined_at,
      })),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar torneios e métricas.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!
  if (!actor.isStaff) return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 })

  try {
    const body = await request.json().catch(() => ({}))
    const title = String(body?.title || '').trim()
    if (!title) return NextResponse.json({ error: 'Informe o título do torneio.' }, { status: 400 })

    const t: GeoTournament = {
      id: body?.id || crypto.randomUUID(),
      title,
      description: String(body?.description || ''),
      mode: body?.mode || 'interclasses',
      segment: body?.segment || 'all',
      turmas: Array.isArray(body?.turmas) ? body.turmas : [],
      status: body?.status === 'active' || body?.status === 'finished' ? body.status : 'scheduled',
      rewardXp: Number(body?.rewardXp || 250),
      rewardCoins: Number(body?.rewardCoins || 120),
      rewardTitle: String(body?.rewardTitle || 'Campeão Interclasses Geo'),
      startsAt: body?.startsAt || null,
      endsAt: body?.endsAt || null,
      standings: Array.isArray(body?.standings) ? body.standings : [],
      createdBy: actor.displayName,
      createdAt: new Date().toISOString(),
    }
    const sb = getAdminClient()
    const saved = await upsertGeoTournament(sb, t)
    return NextResponse.json({ tournament: saved })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao criar torneio.' }, { status: 500 })
  }
}
