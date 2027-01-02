import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { calculateLevel } from '@/lib/impacto-play/rewards'
import { syncAndEvaluateAchievements } from '@/lib/impacto-play/achievementsEngine'
import { getImpactoPlayConfig, getPlayAdminAuditLogs, recordPlayAdminAudit } from '@/lib/impacto-play/playConfigServer'
import { notifyBatchTurmaBonus } from '@/lib/impacto-play/pushEngine'
import { isStudentAccessBlocked } from '@/lib/server/studentStatusHelper'
import { clearPlayerPassives, loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import { createEmptyQuizStats, loadAllQuizStatsMap } from '@/lib/impacto-play/quizStatsServer'
import { createEmptySnakeStats, loadAllSnakeStatsMap } from '@/lib/impacto-play/snake/snakeStatsServer'
import { readVirtualSnakeRooms, writeVirtualSnakeRooms } from '@/lib/impacto-play/snake/snakeRoomServer'
import { getTotalCompetitiveWins } from '@/lib/impacto-play/types'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'

export const dynamic = 'force-dynamic'

function normalizeText(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export async function GET(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.actorRole !== 'admin') {
    return NextResponse.json({ error: 'Operação restrita a administradores.' }, { status: 403 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const search = normalizeText(searchParams.get('q') || '')
    const turmaFilter = normalizeText(searchParams.get('turma') || '')
    const sb = getAdminClient()

    const [
      { data: profiles },
      { allTurmas },
      { count: totalProfilesCount },
      { count: activeBankCount },
      { data: bankOriginRows },
      { count: totalDuelsCount },
      { count: finishedRoomsCount },
      { count: activeRoomsCount },
      snakeMatchesCountRes,
      activeSnakeRoomsCountRes,
      { count: aiCacheHitsCount },
      { count: aiCallsCount },
      auditLogs,
      snakeStatsMap,
    ] = await Promise.all([
      sb
        .from('play_profiles')
        .select(
          'player_id, role, display_name, aluno_id, turma, serie, unidade, level, xp, coins, streak, best_streak, duel_wins, duels_played, solo_duels_today, solo_duels_date, selected_avatar_url, selected_background_url, selected_border_url, updated_at'
        )
        .eq('role', 'student')
        .order('xp', { ascending: false })
        .limit(500),
      getCachedTurmasAndGrupos(),
      sb.from('play_profiles').select('player_id', { count: 'exact', head: true }).eq('role', 'student'),
      sb.from('play_question_bank').select('id', { count: 'exact', head: true }).eq('is_active', true),
      sb.from('play_question_bank').select('origin').eq('is_active', true).limit(3000),
      sb.from('play_duels').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
      sb.from('play_live_rooms').select('id', { count: 'exact', head: true }).eq('status', 'finished'),
      sb.from('play_live_rooms').select('id', { count: 'exact', head: true }).neq('status', 'finished'),
      sb
        .from('play_snake_match_players')
        .select('id', { count: 'exact', head: true })
        .then((r: any) => r, () => ({ count: 0 })),
      sb
        .from('play_snake_rooms')
        .select('id', { count: 'exact', head: true })
        .in('status', ['waiting', 'starting', 'playing'])
        .then((r: any) => r, () => ({ count: 0 })),
      sb
        .from('play_ai_logs')
        .select('id', { count: 'exact', head: true })
        .eq('feature', 'match_questions')
        .eq('cache_hit', true),
      sb
        .from('play_ai_logs')
        .select('id', { count: 'exact', head: true })
        .eq('feature', 'generate_questions')
        .eq('success', true),
      getPlayAdminAuditLogs(40),
      loadAllSnakeStatsMap(sb),
    ])

    const list = Array.isArray(profiles) ? profiles : []
    const filtered = list.filter(p => {
      if (turmaFilter && turmaFilter !== 'all') {
        const pTurma = normalizeText(p.turma)
        if (!pTurma.includes(turmaFilter)) return false
      }
      if (search) {
        const hay = `${normalizeText(p.display_name)} ${normalizeText(p.turma)} ${normalizeText(p.serie)} ${normalizeText(p.player_id)}`
        return search.split(/\s+/).every(tok => hay.includes(tok))
      }
      return true
    })

    const turmaNames = Array.from(
      new Set([
        ...list.map(p => String(p.turma || '').trim()).filter(t => t && !/^\d+$/.test(t)),
        ...(allTurmas || []).map((t: any) => String(t.nome || '').trim()).filter(Boolean),
      ])
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'))

    const byOrigin = { ai: 0, simulados: 0, manual: 0 }
    for (const row of bankOriginRows || []) {
      const o = String(row.origin || 'ai')
      if (o === 'simulados') byOrigin.simulados++
      else if (o === 'manual' || o === 'teacher') byOrigin.manual++
      else byOrigin.ai++
    }

    const pagePlayers = filtered.slice(0, 60)
    const [passivesMap, quizStatsMap] = await Promise.all([
      loadPlayerPassivesBatch(sb, pagePlayers.map(p => String(p.player_id))),
      loadAllQuizStatsMap(sb, pagePlayers),
    ])

    const studentIdsSet = new Set(list.map(p => String(p.player_id)))
    const snakeMatchesFromMap = Array.from(snakeStatsMap.entries()).reduce(
      (sum, [pid, s]) => (studentIdsSet.has(pid) ? sum + Number(s.matchesPlayed || 0) : sum),
      0
    )

    return NextResponse.json({
      players: pagePlayers.map(p => {
        const pid = String(p.player_id)
        const sStats = snakeStatsMap.get(pid) || createEmptySnakeStats()
        const qStats = quizStatsMap.get(pid) || createEmptyQuizStats()
        return {
          ...p,
          total_wins: getTotalCompetitiveWins(p.duel_wins, sStats.wins),
          quiz_stats: qStats,
          snake_stats: sStats,
          equipped_passive_powers: passivesMap.get(pid) || [],
        }
      }),
      totalMatched: filtered.length,
      turmas: turmaNames,
      auditLogs,
      stats: {
        totalStudents: totalProfilesCount ?? list.length,
        activeBankQuestions: activeBankCount ?? 0,
        byOrigin,
        completedDuels: totalDuelsCount ?? 0,
        finishedLiveRooms: finishedRoomsCount ?? 0,
        activeLiveRooms: activeRoomsCount ?? 0,
        completedSnakeMatches: Math.max(Number(snakeMatchesCountRes?.count || 0), snakeMatchesFromMap),
        activeSnakeRooms: Number(activeSnakeRoomsCountRes?.count || 0),
        aiCacheHits: aiCacheHitsCount ?? 0,
        aiCalls: aiCallsCount ?? 0,
      },
    })
  } catch (err: any) {
    console.error('[impacto-play/admin/players GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar jogadores.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.actorRole !== 'admin') {
    return NextResponse.json({ error: 'Operação restrita a administradores.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const action = String(body.action || '')
    const sb = getAdminClient()

    if (action === 'adjust_player') {
      const playerId = String(body.playerId || '').trim()
      const xpDelta = Math.max(-50000, Math.min(50000, Math.round(Number(body.xpDelta || 0))))
      const coinsDelta = Math.max(-50000, Math.min(50000, Math.round(Number(body.coinsDelta || 0))))
      const setStreak =
        body.setStreak !== undefined && body.setStreak !== null && body.setStreak !== ''
          ? Math.max(0, Math.min(3650, Math.round(Number(body.setStreak))))
          : null
      const resetSoloToday = Boolean(body.resetSoloToday)
      const reason = String(body.reason || '').trim().slice(0, 140) || 'Ajuste administrativo manual'

      if (!playerId) {
        return NextResponse.json({ error: 'Selecione um estudante.' }, { status: 400 })
      }
      if (xpDelta === 0 && coinsDelta === 0 && setStreak === null && !resetSoloToday) {
        return NextResponse.json({ error: 'Informe ao menos um ajuste para aplicar.' }, { status: 400 })
      }

      const { data: profile } = await sb
        .from('play_profiles')
        .select('*')
        .eq('player_id', playerId)
        .maybeSingle()

      if (!profile) {
        return NextResponse.json({ error: 'Perfil do estudante não encontrado.' }, { status: 404 })
      }

      const nextXp = Math.max(0, Number(profile.xp || 0) + xpDelta)
      const nextCoins = Math.max(0, Number(profile.coins || 0) + coinsDelta)
      const nextLevel = calculateLevel(nextXp)
      const nextStreak = setStreak !== null ? setStreak : Number(profile.streak || 0)
      const nextBestStreak = Math.max(Number(profile.best_streak || 0), nextStreak)

      const patch: Record<string, any> = {
        xp: nextXp,
        coins: nextCoins,
        level: nextLevel,
        streak: nextStreak,
        best_streak: nextBestStreak,
        updated_at: new Date().toISOString(),
      }
      if (resetSoloToday) {
        patch.solo_duels_today = 0
      }

      const { data: savedProf, error: upErr } = await sb
        .from('play_profiles')
        .update(patch)
        .eq('player_id', playerId)
        .select('*')
        .single()

      if (upErr) throw upErr

      const evalRes = await syncAndEvaluateAchievements(sb, playerId)
      const finalProfile = evalRes.updatedProfile || savedProf

      const parts: string[] = []
      if (xpDelta !== 0) parts.push(`${xpDelta > 0 ? '+' : ''}${xpDelta} XP`)
      if (coinsDelta !== 0) parts.push(`${coinsDelta > 0 ? '+' : ''}${coinsDelta} moedas`)
      if (setStreak !== null) parts.push(`ofensiva ${setStreak}d`)
      if (resetSoloToday) parts.push('limite diário Solo zerado')

      const auditLogs = await recordPlayAdminAudit({
        adminId: actor.playerId,
        adminName: actor.displayName,
        action: 'adjust_player',
        summary: `${profile.display_name}: ${parts.join(', ')} (${reason})`,
        details: { playerId, xpDelta, coinsDelta, setStreak, resetSoloToday, reason },
      })

      return NextResponse.json({
        success: true,
        profile: finalProfile,
        auditLogs,
      })
    }

    if (action === 'reset_player') {
      const playerId = String(body.playerId || '').trim()
      const grantStarterCoins = Boolean(body.grantStarterCoins)
      const reason = String(body.reason || '').trim().slice(0, 140) || 'Reinício completo do progresso do aluno (do 0)'

      if (!playerId) {
        return NextResponse.json({ error: 'Selecione um estudante.' }, { status: 400 })
      }

      const [{ data: profile }, cfg] = await Promise.all([
        sb.from('play_profiles').select('*').eq('player_id', playerId).maybeSingle(),
        getImpactoPlayConfig(),
      ])

      if (!profile) {
        return NextResponse.json({ error: 'Perfil do estudante não encontrado.' }, { status: 404 })
      }
      if (profile.role !== 'student') {
        return NextResponse.json({ error: 'Somente perfis de estudantes podem ser zerados.' }, { status: 400 })
      }

      // 1. Limpar histórico de questões, inventário da loja, missões, conquistas, Quiz, Snake e Caixas
      await Promise.all([
        clearPlayerPassives(sb, playerId),
        sb.from('play_student_question_history').delete().eq('player_id', playerId),
        sb.from('play_student_avatars').delete().eq('player_id', playerId),
        sb.from('play_student_missions').delete().eq('player_id', playerId),
        sb.from('play_student_achievements').delete().eq('player_id', playerId),
        sb.from('play_live_players').delete().eq('player_id', playerId),
        sb
          .from('play_duels')
          .delete()
          .or(`challenger_id.eq."${playerId}",challenged_id.eq."${playerId}"`),
        sb
          .from('play_live_rooms')
          .delete()
          .eq('host_player_id', playerId)
          .eq('host_role', 'student'),
        sb
          .from('play_player_game_stats')
          .delete()
          .eq('player_id', playerId)
          .then(() => undefined, () => undefined),
        sb
          .from('play_snake_match_players')
          .delete()
          .eq('player_id', playerId)
          .then(() => undefined, () => undefined),
        sb
          .from('play_snake_rooms')
          .delete()
          .eq('host_player_id', playerId)
          .eq('host_role', 'student')
          .then(() => undefined, () => undefined),
        sb
          .from('configuracoes')
          .delete()
          .in('chave', [
            `snake_player_stats_${playerId}`,
            `quiz_player_stats_${playerId}`,
            `snake_cosmetics_${playerId}`,
            `geoguess_player_stats_${playerId}`,
            `geoguess_passport_${playerId}`,
            `geoguess_cosmetics_${playerId}`,
          ])
          .then(() => undefined, () => undefined),
        sb
          .from('configuracoes')
          .delete()
          .like('chave', `play_snake_match_receipt:${playerId}:%`)
          .then(() => undefined, () => undefined),
        sb
          .from('configuracoes')
          .delete()
          .like('chave', `play_crate:${playerId}:%`)
          .then(() => undefined, () => undefined),
        sb
          .from('configuracoes')
          .delete()
          .like('chave', `play_crate_roll:${playerId}:%`)
          .then(() => undefined, () => undefined),
      ])

      // 2. Re-vincular apenas os itens iniciais gratuitos que ainda existam no catálogo
      const starterIds = ['capy-default', 'capy-base', 'bg-blue-gradient', 'border-simple']
      const { data: existingStarterCatalog } = await sb
        .from('play_avatar_catalog')
        .select('id, type, asset_url, is_active')
        .in('id', starterIds)

      const validStarterRows = (existingStarterCatalog || []).map((row: any) => ({
        player_id: playerId,
        catalog_item_id: row.id,
        acquisition_type: 'starter',
      }))

      if (validStarterRows.length > 0) {
        await sb
          .from('play_student_avatars')
          .upsert(validStarterRows, { onConflict: 'player_id,catalog_item_id', ignoreDuplicates: true })
      }

      const defaultAvatarItem = (existingStarterCatalog || []).find(
        (r: any) => r.id === 'capy-default' && r.is_active !== false
      )
      let fallbackAvatarUrl = defaultAvatarItem?.asset_url || '/play/avatars/default-impacto.png'
      if (!defaultAvatarItem) {
        const { data: anyActiveAvatar } = await sb
          .from('play_avatar_catalog')
          .select('asset_url')
          .eq('type', 'avatar')
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .limit(1)
          .maybeSingle()
        if (anyActiveAvatar?.asset_url) {
          fallbackAvatarUrl = anyActiveAvatar.asset_url
        }
      }

      // 3. Zerar completamente o perfil do aluno para o marco inicial (Quiz + Snake)
      const starterCoins = grantStarterCoins ? Math.max(0, Number(cfg.firstLoginCoins || 0)) : 0
      const baseResetPatch: Record<string, any> = {
        level: 1,
        xp: 0,
        coins: starterCoins,
        streak: 0,
        best_streak: 0,
        duel_wins: 0,
        duels_played: 0,
        solo_duels_today: 0,
        solo_duels_date: '',
        last_study_date: null,
        selected_avatar_url: fallbackAvatarUrl,
        selected_background_url: null,
        selected_border_url: null,
        equipped_sticker_urls: [],
        updated_at: new Date().toISOString(),
      }
      const snakeResetPatch: Record<string, any> = {
        ...baseResetPatch,
        selected_snake_skin_id: 'aurora_cyber',
        selected_snake_head_id: 'classic',
        selected_snake_hat_id: 'none',
        selected_snake_trail_id: 'neon_sparks',
        snake_unlocked_cosmetics: ['aurora_cyber', 'pearl_lunar', 'classic', 'capybara', 'none', 'neon_sparks'],
      }
      let { data: resetProfile, error: resetErr } = await sb
        .from('play_profiles')
        .update(snakeResetPatch)
        .eq('player_id', playerId)
        .select('*')
        .single()
      if (resetErr) {
        const retry = await sb
          .from('play_profiles')
          .update(baseResetPatch)
          .eq('player_id', playerId)
          .select('*')
          .single()
        resetProfile = retry.data
        resetErr = retry.error
      }

      if (resetErr) throw resetErr

      const auditLogs = await recordPlayAdminAudit({
        adminId: actor.playerId,
        adminName: actor.displayName,
        action: 'reset_player',
        summary: `${profile.display_name}: dados zerados do 0 (${starterCoins} moedas iniciais — ${reason})`,
        details: {
          playerId,
          previousXp: profile.xp,
          previousCoins: profile.coins,
          previousLevel: profile.level,
          grantStarterCoins,
          starterCoins,
          reason,
        },
      })

      return NextResponse.json({
        success: true,
        profile: resetProfile,
        auditLogs,
      })
    }

    if (action === 'batch_turma_bonus') {
      const turmaNome = String(body.turmaNome || '').trim()
      const xpDelta = Math.max(-20000, Math.min(20000, Math.round(Number(body.xpDelta || 0))))
      const coinsDelta = Math.max(-20000, Math.min(20000, Math.round(Number(body.coinsDelta || 0))))
      const reason = String(body.reason || '').trim().slice(0, 140) || 'Bonificação coletiva por turma'

      if (!turmaNome) {
        return NextResponse.json({ error: 'Selecione uma turma.' }, { status: 400 })
      }
      if (xpDelta === 0 && coinsDelta === 0) {
        return NextResponse.json({ error: 'Informe XP e/ou moedas para distribuir à turma.' }, { status: 400 })
      }

      const normTarget = normalizeText(turmaNome)
      const [{ data: existingProfiles }, { data: alunosRows }, { allTurmas }, cfg] = await Promise.all([
        sb.from('play_profiles').select('*').eq('role', 'student').limit(1500),
        sb.from('alunos').select('id, nome, turma, serie, unidade, status, dados').limit(3000),
        getCachedTurmasAndGrupos(),
        getImpactoPlayConfig(),
      ])

      const matchingTurmaIds = new Set(
        (allTurmas || [])
          .filter((t: any) => normalizeText(t.nome) === normTarget || normalizeText(t.nome).includes(normTarget))
          .map((t: any) => String(t.id))
      )

      const profileById = new Map<string, any>((existingProfiles || []).map((p: any) => [String(p.player_id), p]))
      const targetIds = new Set<string>()

      for (const p of existingProfiles || []) {
        if (normalizeText(p.turma) === normTarget || normalizeText(p.turma).includes(normTarget)) {
          targetIds.add(String(p.player_id))
        }
      }

      const alunosToCreate: any[] = []
      for (const al of alunosRows || []) {
        if (isStudentAccessBlocked(al)) continue
        const rawTurma = String(al.turma || '').trim()
        const rawTurmaCursando = String(al.dados?.turmaCursando || al.dados?.turma || '').trim()
        const matches =
          matchingTurmaIds.has(rawTurma) ||
          matchingTurmaIds.has(rawTurmaCursando) ||
          normalizeText(rawTurma) === normTarget ||
          normalizeText(rawTurmaCursando) === normTarget
        if (!matches) continue
        const sid = String(al.id)
        targetIds.add(sid)
        if (!profileById.has(sid)) {
          alunosToCreate.push(al)
        }
      }

      if (alunosToCreate.length > 0) {
        const nowIso = new Date().toISOString()
        const seedRows = alunosToCreate.map(al => ({
          player_id: String(al.id),
          role: 'student',
          display_name: String(al.nome || 'Estudante'),
          aluno_id: String(al.id),
          turma: turmaNome,
          serie: String(al.serie || al.dados?.serie || ''),
          unidade: String(al.unidade || ''),
          level: 1,
          xp: 0,
          coins: cfg.firstLoginCoins,
          streak: 1,
          best_streak: 1,
          duel_wins: 0,
          duels_played: 0,
          selected_avatar_url: '/play/avatars/default-impacto.png',
          equipped_sticker_urls: [],
          last_study_date: nowIso,
        }))
        const { data: created } = await sb
          .from('play_profiles')
          .upsert(seedRows, { onConflict: 'player_id' })
          .select('*')
        for (const c of created || []) {
          profileById.set(String(c.player_id), c)
        }
      }

      if (targetIds.size === 0) {
        return NextResponse.json({ error: 'Nenhum estudante ativo encontrado para esta turma.' }, { status: 404 })
      }

      let updatedCount = 0
      const nowIso = new Date().toISOString()
      const targetList = Array.from(targetIds)
      for (let i = 0; i < targetList.length; i += 10) {
        const chunk = targetList.slice(i, i + 10)
        await Promise.all(
          chunk.map(async pid => {
            const prof = profileById.get(pid)
            if (!prof) return
            const nextXp = Math.max(0, Number(prof.xp || 0) + xpDelta)
            const nextCoins = Math.max(0, Number(prof.coins || 0) + coinsDelta)
            const nextLevel = calculateLevel(nextXp)
            await sb
              .from('play_profiles')
              .update({ xp: nextXp, coins: nextCoins, level: nextLevel, updated_at: nowIso })
              .eq('player_id', pid)
            updatedCount++
          })
        )
      }

      const parts: string[] = []
      if (xpDelta !== 0) parts.push(`${xpDelta > 0 ? '+' : ''}${xpDelta} XP`)
      if (coinsDelta !== 0) parts.push(`${coinsDelta > 0 ? '+' : ''}${coinsDelta} moedas`)

      const auditLogs = await recordPlayAdminAudit({
        adminId: actor.playerId,
        adminName: actor.displayName,
        action: 'batch_turma_bonus',
        summary: `Turma "${turmaNome}" (${updatedCount} aluno(s)): ${parts.join(', ')} (${reason})`,
        details: { turmaNome, updatedCount, xpDelta, coinsDelta, reason },
      })

      if (xpDelta > 0 || coinsDelta > 0) {
        void notifyBatchTurmaBonus({
          turmaNome,
          studentIds: targetList,
          xpDelta,
          coinsDelta,
          reason,
        })
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        auditLogs,
      })
    }

    if (action === 'recalculate_levels') {
      const { data: allProfiles } = await sb
        .from('play_profiles')
        .select('player_id, xp, level')
        .eq('role', 'student')
        .limit(2000)

      const toFix = (allProfiles || [])
        .map(p => ({ player_id: p.player_id, current: Number(p.level || 1), expected: calculateLevel(Number(p.xp || 0)) }))
        .filter(item => item.expected !== item.current)

      for (let i = 0; i < toFix.length; i += 10) {
        const chunk = toFix.slice(i, i + 10)
        await Promise.all(
          chunk.map(item =>
            sb
              .from('play_profiles')
              .update({ level: item.expected, updated_at: new Date().toISOString() })
              .eq('player_id', item.player_id)
          )
        )
      }
      const fixedCount = toFix.length

      const auditLogs = await recordPlayAdminAudit({
        adminId: actor.playerId,
        adminName: actor.displayName,
        action: 'recalculate_levels',
        summary: `Sincronizou níveis com XP de todos os alunos (${fixedCount} ajustado(s)).`,
        details: { fixedCount },
      })

      return NextResponse.json({ success: true, fixedCount, auditLogs })
    }

    if (action === 'close_stale_rooms') {
      const cutoffMs = Date.now() - 30 * 60 * 1000
      const cutoff = new Date(cutoffMs).toISOString()

      const [{ data: staleLive }, staleSnakeRes, virtualSnakeRooms] = await Promise.all([
        sb
          .from('play_live_rooms')
          .select('id')
          .neq('status', 'finished')
          .lt('created_at', cutoff),
        sb
          .from('play_snake_rooms')
          .select('id')
          .in('status', ['waiting', 'starting', 'playing'])
          .lt('created_at', cutoff)
          .then((r: any) => r, () => ({ data: [] })),
        readVirtualSnakeRooms(sb).catch(() => []),
      ])

      const staleLiveIds = (staleLive || []).map((r: any) => r.id)
      if (staleLiveIds.length > 0) {
        await sb.from('play_live_rooms').update({ status: 'finished' }).in('id', staleLiveIds)
      }

      const staleSnakeIds = (staleSnakeRes?.data || []).map((r: any) => r.id)
      if (staleSnakeIds.length > 0) {
        await sb
          .from('play_snake_rooms')
          .update({ status: 'finished' })
          .in('id', staleSnakeIds)
          .then(() => undefined, () => undefined)
      }

      const activeVirtual = (virtualSnakeRooms || []).filter((r: any) => {
        const createdMs = Date.parse(String(r?.created_at || ''))
        return Number.isNaN(createdMs) || createdMs >= cutoffMs
      })
      const closedVirtualCount = Math.max(0, (virtualSnakeRooms || []).length - activeVirtual.length)
      if (closedVirtualCount > 0) {
        await writeVirtualSnakeRooms(sb, activeVirtual).catch(() => undefined)
      }

      const closedSnakeCount = staleSnakeIds.length + closedVirtualCount
      const closedCount = staleLiveIds.length + closedSnakeCount

      const auditLogs = await recordPlayAdminAudit({
        adminId: actor.playerId,
        adminName: actor.displayName,
        action: 'close_stale_rooms',
        summary: `Encerrou ${closedCount} sala(s) inativa(s) há mais de 30 min (${staleLiveIds.length} Quiz • ${closedSnakeCount} Snake).`,
        details: {
          closedCount,
          closedLiveCount: staleLiveIds.length,
          closedSnakeCount,
        },
      })

      return NextResponse.json({
        success: true,
        closedCount,
        closedLiveCount: staleLiveIds.length,
        closedSnakeCount,
        auditLogs,
      })
    }

    return NextResponse.json({ error: 'Ação administrativa inválida.' }, { status: 400 })
  } catch (err: any) {
    console.error('[impacto-play/admin/players POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao executar ação.' }, { status: 500 })
  }
}
