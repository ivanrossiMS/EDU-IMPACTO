import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import {
  listActiveTurmaClassmates,
  resolveActiveClassForStudent,
  searchActiveClassmates,
  type SearchableClassmateResult,
} from '@/lib/impacto-play/classmatesSearch'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getQuestionsForMatch } from '@/lib/impacto-play/questionEngine'
import { normalizePlayDifficulty } from '@/lib/impacto-play/matchCalibration'
import { resolveStudentGradeInfo } from '@/lib/impacto-play/gradeResolution'
import { packOptionsWithQuestionImages } from '@/lib/impacto-play/questionMedia'
import {
  loadDuelBalanceConfigsBatch,
  resolveDuelQuestionBalancing,
  saveDuelBalanceConfig,
} from '@/lib/impacto-play/roomBalancing'
import {
  loadMatchPowerConfigsBatch,
  normalizeMatchPowerConfig,
  saveMatchPowerConfig,
} from '@/lib/impacto-play/powerConfig'
import { applyRulesToPowerSelection, capEquippedStickers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { notifyDuelCreated } from '@/lib/impacto-play/pushEngine'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import { getTierByWins, getTotalCompetitiveWins, isValidPlayTheme, type PlayDifficulty, type PlayTheme } from '@/lib/impacto-play/types'
import { getPlayerSnakeStats, loadAllSnakeStatsMap } from '@/lib/impacto-play/snake/snakeStatsServer'

export const dynamic = 'force-dynamic'

let studentsDirectoryCache: { rows: any[]; ts: number } | null = null
let inflightDirectory: Promise<any[]> | null = null
const DIRECTORY_CACHE_TTL_MS = 60 * 1000

async function getAllActiveStudentsDirectory(sb: any): Promise<any[]> {
  const now = Date.now()
  if (studentsDirectoryCache && now - studentsDirectoryCache.ts < DIRECTORY_CACHE_TTL_MS) {
    return studentsDirectoryCache.rows
  }
  if (inflightDirectory) return inflightDirectory

  inflightDirectory = (async () => {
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
      studentsDirectoryCache = { rows, ts: Date.now() }
      return rows
    } finally {
      inflightDirectory = null
    }
  })()

  return inflightDirectory
}

const PROFILE_LIST_SELECT =
  'player_id, display_name, level, xp, duel_wins, duels_played, streak, serie, selected_avatar_url, selected_background_url, selected_border_url, equipped_sticker_urls'

async function attachProfilesToDuels(sb: any, duels: any[]) {
  if (!duels || duels.length === 0) return []
  const ids = Array.from(
    new Set(
      duels
        .flatMap((d: any) => [d.challenger_id, d.challenged_id])
        .filter((id: any) => Boolean(id))
        .map(String)
    )
  )
  const { data: profs } = ids.length
    ? await sb.from('play_profiles').select(PROFILE_LIST_SELECT).in('player_id', ids)
    : { data: [] as any[] }

  const profMap = new Map<string, any>((profs || []).map((p: any) => [String(p.player_id), p]))

  const buildFallback = (id: string, name: string) => ({
    player_id: id,
    display_name: name || 'Estudante',
    level: 1,
    duel_wins: 0,
    serie: '',
    selected_avatar_url: '/play/avatars/default-impacto.png',
    selected_background_url: null,
    selected_border_url: null,
    equipped_sticker_urls: [],
  })

  const [powerConfigs, balanceConfigs, passivesMap, cfg] = await Promise.all([
    loadMatchPowerConfigsBatch(sb, duels, 'challenge'),
    loadDuelBalanceConfigsBatch(sb, duels),
    loadPlayerPassivesBatch(sb, ids),
    getImpactoPlayConfig(),
  ])

  const capStickers = (p: any) => ({
    ...p,
    equipped_sticker_urls: capEquippedStickers(p.equipped_sticker_urls, cfg.rules.maxEquippedStickers),
  })

  return duels.map((d: any) => {
    const pCfg = powerConfigs.get(String(d.id))
    const bCfg = balanceConfigs.get(String(d.id))
    const cProf = capStickers(
      profMap.get(String(d.challenger_id)) || buildFallback(d.challenger_id, d.challenger_name)
    )
    const dProf = capStickers(
      profMap.get(String(d.challenged_id)) || buildFallback(d.challenged_id, d.challenged_name)
    )
    return {
      ...d,
      powers_enabled: pCfg?.powersEnabled ?? true,
      allowed_powers: pCfg?.allowedPowers,
      auto_balance: bCfg?.autoBalance ?? true,
      auto_balance_grade: bCfg?.autoBalanceGrade ?? null,
      challengerProfile: { ...cProf, equipped_passive_powers: passivesMap.get(String(d.challenger_id)) || [] },
      challengedProfile: { ...dProf, equipped_passive_powers: passivesMap.get(String(d.challenged_id)) || [] },
    }
  })
}

async function enrichClassmatesWithProfiles(
  sb: any,
  matches: SearchableClassmateResult[]
) {
  const profileById = new Map<string, any>()
  const matchIds = matches.map(m => m.id).filter(Boolean)
  let passivesMap = new Map<string, string[]>()
  let snakeStatsMap = new Map<string, any>()
  if (matchIds.length > 0) {
    const [{ data: profs }, loadedPassives, loadedSnakeMap] = await Promise.all([
      sb
        .from('play_profiles')
        .select('player_id, level, duel_wins, selected_avatar_url, selected_background_url, selected_border_url')
        .in('player_id', matchIds),
      loadPlayerPassivesBatch(sb, matchIds),
      loadAllSnakeStatsMap(sb),
    ])
    for (const p of profs || []) {
      profileById.set(String(p.player_id), p)
    }
    passivesMap = loadedPassives
    snakeStatsMap = loadedSnakeMap
  }

  return matches.map(m => {
    const p = profileById.get(m.id)
    const wins = getTotalCompetitiveWins(p?.duel_wins, snakeStatsMap.get(m.id)?.wins)
    const tier = getTierByWins(wins).tier
    return {
      ...m,
      hasPlayProfile: Boolean(p),
      level: p?.level || 1,
      tierName: tier.name,
      tierEmoji: tier.emoji,
      avatarUrl: p?.selected_avatar_url || null,
      backgroundUrl: p?.selected_background_url || null,
      borderUrl: p?.selected_border_url || null,
      passivePowers: passivesMap.get(m.id) || [],
    }
  })
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const search = (searchParams.get('search') || '').trim()
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isStaff) {
    return NextResponse.json(
      { error: 'Perfis docentes e administrativos não participam de duelos de jogadores.' },
      { status: 403 }
    )
  }

  try {
    const sb = getAdminClient()

    const duelsPromise = sb
      .from('play_duels')
      .select('*')
      .eq('mode', 'challenge')
      .or(`challenger_id.eq."${actor.playerId}",challenged_id.eq."${actor.playerId}"`)
      .order('created_at', { ascending: false })
      .limit(40)

    // Antes da busca: retorna a turma do aluno e os colegas ativos da mesma turma para seleção direta
    if (search.length < 2) {
      if (actor.isGuardianReadOnly) {
        const [{ data: duels }, { data: myProfile }, myPassivesMap, mySnakeStats] = await Promise.all([
          duelsPromise,
          sb.from('play_profiles').select(PROFILE_LIST_SELECT).eq('player_id', actor.playerId).maybeSingle(),
          loadPlayerPassivesBatch(sb, [actor.playerId]),
          getPlayerSnakeStats(sb, actor.playerId),
        ])
        const enrichedDuels = await attachProfilesToDuels(sb, duels || [])
        return NextResponse.json({
          duels: enrichedDuels,
          myProfile: myProfile
            ? {
                ...myProfile,
                snake_wins: mySnakeStats.wins,
                total_wins: getTotalCompetitiveWins(myProfile.duel_wins, mySnakeStats.wins),
                equipped_passive_powers: myPassivesMap.get(actor.playerId) || [],
              }
            : null,
          myTurma: actor.turma || '',
          mySerie: actor.serie || '',
          turmaClassmates: [],
          classmates: [],
          totalMatched: 0,
          myPlayerId: actor.playerId,
          isReadOnly: actor.isGuardianReadOnly,
          isMirrorSession: Boolean(actor.isMirrorSession),
        })
      }

      const [{ data: duels }, { data: myProfile }, activeAlunos, { allTurmas }] = await Promise.all([
        duelsPromise,
        sb.from('play_profiles').select(PROFILE_LIST_SELECT).eq('player_id', actor.playerId).maybeSingle(),
        getAllActiveStudentsDirectory(sb),
        getCachedTurmasAndGrupos(),
      ])

      const turmaResult = listActiveTurmaClassmates({
        students: activeAlunos,
        turmasList: allTurmas,
        myPlayerId: actor.playerId,
        myTurma: actor.turma,
        mySerie: actor.serie,
        anoVigente: '',
      })

      const [enrichedDuels, enrichedTurmaClassmates, myPassivesMap, mySnakeStats] = await Promise.all([
        attachProfilesToDuels(sb, duels || []),
        enrichClassmatesWithProfiles(sb, turmaResult.classmates),
        loadPlayerPassivesBatch(sb, [actor.playerId]),
        getPlayerSnakeStats(sb, actor.playerId),
      ])

      return NextResponse.json({
        duels: enrichedDuels,
        myProfile: myProfile
          ? {
              ...myProfile,
              snake_wins: mySnakeStats.wins,
              total_wins: getTotalCompetitiveWins(myProfile.duel_wins, mySnakeStats.wins),
              equipped_passive_powers: myPassivesMap.get(actor.playerId) || [],
            }
          : null,
        myTurma: turmaResult.turmaLabel || actor.turma || '',
        mySerie: turmaResult.serieLabel || actor.serie || '',
        turmaClassmates: enrichedTurmaClassmates,
        classmates: [],
        totalMatched: 0,
        myPlayerId: actor.playerId,
        isReadOnly: actor.isGuardianReadOnly,
        isMirrorSession: Boolean(actor.isMirrorSession),
      })
    }

    const cfg = await getImpactoPlayConfig()
    const [{ data: duels }, { data: myProfile }, activeAlunos, { allTurmas }] = await Promise.all([
      duelsPromise,
      sb.from('play_profiles').select(PROFILE_LIST_SELECT).eq('player_id', actor.playerId).maybeSingle(),
      getAllActiveStudentsDirectory(sb),
      getCachedTurmasAndGrupos(),
    ])
    const { matches: rawMatches, totalMatched: rawTotalMatched } = searchActiveClassmates({
      students: activeAlunos,
      turmasList: allTurmas,
      myPlayerId: actor.playerId,
      myTurma: actor.turma,
      mySerie: actor.serie,
      anoVigente: '',
      query: search,
      limit: 40,
    })

    const matches =
      !actor.isStaff && cfg.rules.restrictDuelsToSameGrade
        ? rawMatches.filter(m => m.sameSerie || m.sameTurma)
        : rawMatches
    const totalMatched =
      !actor.isStaff && cfg.rules.restrictDuelsToSameGrade ? matches.length : rawTotalMatched

    const [enrichedDuels, enrichedClassmates, myPassivesMap, mySnakeStats] = await Promise.all([
      attachProfilesToDuels(sb, duels || []),
      enrichClassmatesWithProfiles(sb, matches),
      loadPlayerPassivesBatch(sb, [actor.playerId]),
      getPlayerSnakeStats(sb, actor.playerId),
    ])

    return NextResponse.json({
      duels: enrichedDuels,
      myProfile: myProfile
        ? {
            ...myProfile,
            snake_wins: mySnakeStats.wins,
            total_wins: getTotalCompetitiveWins(myProfile.duel_wins, mySnakeStats.wins),
            equipped_passive_powers: myPassivesMap.get(actor.playerId) || [],
          }
        : null,
      myTurma: actor.turma || '',
      mySerie: actor.serie || '',
      classmates: enrichedClassmates,
      totalMatched,
      myPlayerId: actor.playerId,
      isReadOnly: actor.isGuardianReadOnly,
      isMirrorSession: Boolean(actor.isMirrorSession),
    })
  } catch (err: any) {
    console.error('[impacto-play/duels GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar duelos.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível criar desafios pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Responsáveis não podem criar desafios.' }, { status: 403 })
  }

  if (actor.isStaff) {
    return NextResponse.json(
      { error: 'Perfis docentes e administrativos não participam de duelos de jogadores.' },
      { status: 403 }
    )
  }

  try {
    const cfg = await getImpactoPlayConfig()
    if (!actor.isStaff && !cfg.rules.duelsEnabled) {
      return NextResponse.json(
        { error: 'Os Duelos 1v1 estão temporariamente pausados pela coordenação.' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const {
      challengedId,
      theme: rawTheme,
      difficulty: rawDifficulty = 'medium',
      questionCount = 5,
      autoBalance = true,
      powersEnabled,
      allowedPowers,
    } = body as {
      challengedId: string
      theme?: PlayTheme | string
      difficulty?: PlayDifficulty | string
      questionCount?: 5 | 8 | 10
      autoBalance?: boolean
      powersEnabled?: boolean
      allowedPowers?: string[]
    }
    const difficulty = normalizePlayDifficulty(rawDifficulty)

    if (!isValidPlayTheme(rawTheme)) {
      return NextResponse.json(
        { error: 'Selecione um tema válido antes de enviar o desafio.' },
        { status: 400 }
      )
    }
    const theme = rawTheme

    const governedPowerInput = applyRulesToPowerSelection(
      { powersEnabled, allowedPowers },
      cfg,
      actor.isStaff
    )
    const powerConfig = normalizeMatchPowerConfig({
      powersEnabled: governedPowerInput.powersEnabled,
      allowedPowers: governedPowerInput.allowedPowers,
      mode: 'challenge',
    })

    if (!challengedId || challengedId === actor.playerId) {
      return NextResponse.json({ error: 'Selecione um colega válido para desafiar.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const profile = await ensurePlayProfile(actor)
    const [{ data: oppAluno }, { allTurmas }] = await Promise.all([
      sb.from('alunos').select('id, nome, serie, turno, turma, status, dados').eq('id', challengedId).maybeSingle(),
      getCachedTurmasAndGrupos(),
    ])

    const oppResolved = oppAluno ? resolveActiveClassForStudent(oppAluno, '', allTurmas) : null
    if (!oppAluno || !oppResolved?.active) {
      return NextResponse.json({ error: 'Colega não está com matrícula ativa.' }, { status: 400 })
    }

    const count = Math.min(10, Math.max(5, Number(questionCount || 5))) as 5 | 8 | 10
    const effectiveAutoBalance = autoBalance !== false
    const balancing = resolveDuelQuestionBalancing({
      autoBalance: effectiveAutoBalance,
      challenger: {
        serie: actor.serie,
        turma: actor.turma,
        profileSerie: profile.serie,
      },
      challenged: {
        serie: oppResolved.serieLabel,
        turma: oppResolved.turmaLabel,
      },
    })

    const challengerInfo = resolveStudentGradeInfo({
      serie: actor.serie,
      turma: actor.turma,
      profileSerie: profile.serie,
    })
    const challengedInfo = resolveStudentGradeInfo({
      serie: oppResolved.serieLabel,
      turma: oppResolved.turmaLabel,
    })

    const cEffYear = challengerInfo.isEarlyChildhood ? 0 : challengerInfo.year
    const oEffYear = challengedInfo.isEarlyChildhood ? 0 : challengedInfo.year
    const gradeGap =
      challengerInfo.isExplicit && challengedInfo.isExplicit ? Math.abs(cEffYear - oEffYear) : 0

    // When autoBalance is OFF, never blend or leak the opponent's grade into the prompt/calibration!
    const participantGradesLabel = balancing.autoBalance
      ? balancing.hasGradeDifference
        ? `${balancing.challengerGradeLabel} vs ${balancing.challengedGradeLabel} (calibrado para ${balancing.resolvedGrade})`
        : balancing.resolvedGrade
      : balancing.resolvedGrade

    const questions = await getQuestionsForMatch({
      theme,
      difficulty,
      count: count + 1,
      playerId: actor.playerId,
      playerIds: [actor.playerId, challengedId],
      grade: balancing.resolvedGrade,
      participantGrades: participantGradesLabel,
      participantGradeContexts: balancing.autoBalance
        ? [
            {
              playerId: actor.playerId,
              gradeYear: challengerInfo.year,
              isEarlyChildhood: challengerInfo.isEarlyChildhood,
            },
            {
              playerId: challengedId,
              gradeYear: challengedInfo.year,
              isEarlyChildhood: challengedInfo.isEarlyChildhood,
            },
          ]
        : [
            {
              playerId: actor.playerId,
              gradeYear: challengerInfo.year,
              isEarlyChildhood: challengerInfo.isEarlyChildhood,
            },
          ],
      gradeGap: balancing.autoBalance ? gradeGap : 0,
      autoBalance: balancing.autoBalance,
      strictGradeMatch: true,
      turmaNome: balancing.resolvedTurma,
      includeSimulados: theme === 'simulados',
      mode: 'challenge',
    })

    const mainCount = Math.min(count, questions.length)

    const { data: duel, error } = await sb
      .from('play_duels')
      .insert({
        mode: 'challenge',
        challenger_id: actor.playerId,
        challenger_name: actor.displayName,
        challenged_id: challengedId,
        challenged_name: oppAluno?.nome || 'Colega',
        turma_nome: balancing.resolvedTurma || '',
        theme,
        difficulty,
        question_count: mainCount,
        status: 'pending',
      })
      .select('*')
      .single()

    if (error || !duel) throw new Error(error?.message || 'Erro ao criar desafio.')

    await sb.from('play_duel_questions').insert(
      questions.map((q, idx) => ({
        duel_id: duel.id,
        sort_order: idx,
        question_text: q.questionText,
        options: packOptionsWithQuestionImages(q.options, q.questionImages),
        hint: q.hint || '',
        explanation: q.explanation || '',
        bank_question_id: q.bankQuestionId || null,
      }))
    )

    await Promise.all([
      saveMatchPowerConfig(sb, 'play_duels', duel.id, powerConfig, 'challenge'),
      saveDuelBalanceConfig(sb, duel.id, {
        autoBalance: balancing.autoBalance,
        autoBalanceGrade: balancing.balancedGradeLabel,
      }),
    ])

    void notifyDuelCreated({ duel })

    return NextResponse.json({
      duel: {
        ...duel,
        powers_enabled: powerConfig.powersEnabled,
        allowed_powers: powerConfig.allowedPowers,
        auto_balance: balancing.autoBalance,
        auto_balance_grade: balancing.balancedGradeLabel,
      },
    })
  } catch (err: any) {
    console.error('[impacto-play/duels POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao criar desafio.' }, { status: 500 })
  }
}
