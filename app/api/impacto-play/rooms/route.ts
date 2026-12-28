import { NextResponse } from 'next/server'
import crypto from 'node:crypto'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { sanitizeRoomForClient } from '@/lib/impacto-play/roomBalancing'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getQuestionsForMatch, gradeToYear } from '@/lib/impacto-play/questionEngine'
import { normalizePlayDifficulty } from '@/lib/impacto-play/matchCalibration'
import { resolveStudentGradeInfo } from '@/lib/impacto-play/gradeResolution'
import { normalizeManualQuestionsBatch } from '@/lib/impacto-play/manualQuestions'
import { packOptionsWithQuestionImages, unpackOptionsAndQuestionImages } from '@/lib/impacto-play/questionMedia'
import { hydrateAndPersistQuestionMedia } from '@/lib/impacto-play/questionMediaServer'
import {
  loadMatchPowerConfigsBatch,
  normalizeMatchPowerConfig,
  saveMatchPowerConfig,
} from '@/lib/impacto-play/powerConfig'
import { applyRulesToPowerSelection, capEquippedStickers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { notifyClassroomRoomOpened } from '@/lib/impacto-play/pushEngine'
import { resolveEffectiveActivePassivesForMatch } from '@/lib/impacto-play/passivePowersServer'
import { getVisibleLiveRoomsForActor, triggerStaleWaitingRoomCleanup } from '@/lib/impacto-play/sidebarBadges'
import { isValidPlayTheme, type PlayDifficulty, type PlayRoomMode, type PlayTheme } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

function genPin(length: number): string {
  return Array.from({ length }, () => Math.floor(Math.random() * 10)).join('')
}

export async function GET(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const { searchParams } = new URL(request.url)
    const onlyMine = searchParams.get('mine') === '1'
    const sb = getAdminClient()

    if (!onlyMine) {
      const visibleRooms = await getVisibleLiveRoomsForActor(sb, actor, {
        includePowerConfig: true,
        limit: 25,
      })
      return NextResponse.json({ rooms: visibleRooms })
    }

    triggerStaleWaitingRoomCleanup(sb)
    const roomsQuery = sb
      .from('play_live_rooms')
      .select('*')
      .eq('host_player_id', actor.playerId)
      .neq('status', 'finished')
      .order('created_at', { ascending: false })
      .limit(15)

    const { data: rooms } = await roomsQuery

    const roomIds = (rooms || []).map((r: any) => r.id)
    let playerMap: Record<string, any[]> = {}
    if (roomIds.length > 0) {
      const { data: players } = await sb
        .from('play_live_players')
        .select('room_id, player_id, player_name, level, avatar_compose, is_ready')
        .in('room_id', roomIds)
      for (const p of players || []) {
        if (!playerMap[p.room_id]) playerMap[p.room_id] = []
        playerMap[p.room_id].push(p)
      }
    }

    const visibleRaw = (rooms || []).filter((r: any) => !r.is_private || r.host_player_id === actor.playerId)
    const powerConfigs = await loadMatchPowerConfigsBatch(sb, visibleRaw)

    const visibleRooms = visibleRaw.map((r: any) => {
      const pCfg = powerConfigs.get(String(r.id))
      return sanitizeRoomForClient({
        ...r,
        isHost: r.host_player_id === actor.playerId,
        powers_enabled: pCfg?.powersEnabled ?? true,
        allowed_powers: pCfg?.allowedPowers,
        players: playerMap[r.id] || [],
        playerCount: (playerMap[r.id] || []).length,
      })
    })

    return NextResponse.json({ rooms: visibleRooms })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao listar salas.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível criar salas pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Responsáveis não podem criar salas.' }, { status: 403 })
  }

  try {
    const cfg = await getImpactoPlayConfig()
    const body = await request.json().catch(() => ({}))
    const mode = (body.mode || '1v1') as PlayRoomMode

    if (!actor.isStaff && !cfg.rules.liveRoomsStudentCreateEnabled) {
      return NextResponse.json(
        { error: 'A criação de salas por alunos está pausada pela coordenação. Entre via PIN da turma!' },
        { status: 403 }
      )
    }

    const questionIds: string[] = Array.isArray(body.questionIds) ? body.questionIds.map(String).filter(Boolean) : []
    const manualQuestionsRaw: any[] = Array.isArray(body.manualQuestions) ? body.manualQuestions : []
    const hasExplicitSelection = manualQuestionsRaw.length > 0 || questionIds.length > 0

    if (!hasExplicitSelection && !isValidPlayTheme(body.theme)) {
      return NextResponse.json(
        { error: 'Selecione um tema válido antes de criar a sala.' },
        { status: 400 }
      )
    }

    const theme: PlayTheme = isValidPlayTheme(body.theme) ? body.theme : 'simulados'
    const difficulty = normalizePlayDifficulty(body.difficulty)
    const isPrivate = Boolean(body.isPrivate)
    const turmaNome = String(body.turmaNome || actor.turma || '').trim()
    const serieNome = String(body.serieNome || actor.serie || '').trim()
    const autoBalance =
      typeof body.autoBalance === 'boolean'
        ? body.autoBalance
        : mode === 'classroom' && !turmaNome && !serieNome && !hasExplicitSelection
    const totalQuestions = Math.min(20, Math.max(5, Number(body.questionCount || cfg.rules.defaultQuestionCount || 8)))
    const timePerQuestion = Math.min(60, Math.max(10, Number(body.timePerQuestion || cfg.rules.defaultTimePerQuestion || 30)))
    const title = String(body.title || '').trim()
    const customTopic = String(body.customTopic || '').trim()
    const saveManualToBank = body.saveManualToBank !== false
    const governedPowerInput = applyRulesToPowerSelection(
      { powersEnabled: body.powersEnabled, allowedPowers: body.allowedPowers },
      cfg,
      actor.isStaff
    )
    const powerConfig = normalizeMatchPowerConfig({
      powersEnabled: governedPowerInput.powersEnabled,
      allowedPowers: governedPowerInput.allowedPowers,
      mode,
    })

    if (mode !== 'classroom' && actor.isStaff) {
      return NextResponse.json(
        { error: 'Docentes e administradores podem criar apenas Arenas da Turma (Modo Kahoot).' },
        { status: 403 }
      )
    }

    if (mode === 'classroom' && !actor.canHostClassroom) {
      return NextResponse.json(
        { error: 'Apenas professores e administradores podem criar uma Arena da Turma (Modo Kahoot).' },
        { status: 403 }
      )
    }

    if (manualQuestionsRaw.length > 0 && !actor.canHostClassroom) {
      return NextResponse.json(
        { error: 'Apenas professores e administradores podem criar salas com questões manuais.' },
        { status: 403 }
      )
    }

    const profile = actor.isStaff ? null : await ensurePlayProfile(actor)
    const sb = getAdminClient()

    const needsPin = mode === 'classroom' || isPrivate
    let code: string | null = null
    if (needsPin) {
      const pinLength = mode === 'classroom' ? 6 : 4
      code = genPin(pinLength)
      for (let attempt = 0; attempt < 10; attempt++) {
        const { data: existing } = await sb
          .from('play_live_rooms')
          .select('id')
          .eq('code', code)
          .maybeSingle()
        if (!existing) break
        code = genPin(pinLength)
      }
    }

    // Build questions before opening room so students never wait indefinitely
    let roomQuestions: Array<{
      questionText: string
      questionImages?: string[]
      options: any[]
      hint?: string
      explanation?: string
      bankQuestionId?: string
    }> = []

    const resolvedGradeInfo = resolveStudentGradeInfo({
      serie: serieNome,
      turma: turmaNome,
      profileSerie: profile?.serie,
    })

    if (questionIds.length > 0 && manualQuestionsRaw.length === 0) {
      const { data: picked } = await sb
        .from('play_question_bank')
        .select('*')
        .in('id', questionIds.slice(0, 30))
      const byId = new Map<string, any>((picked || []).map((q: any) => [String(q.id), q]))
      for (const qId of questionIds.slice(0, 30)) {
        const q = byId.get(qId)
        if (!q) continue
        const unpacked = unpackOptionsAndQuestionImages(q.options, q.question_images)
        roomQuestions.push({
          questionText: q.question_text,
          questionImages: unpacked.questionImages,
          options: unpacked.options,
          hint: q.hint || '',
          explanation: q.explanation || '',
          bankQuestionId: q.id,
        })
      }
    }

    if (manualQuestionsRaw.length > 0) {
      const validated = normalizeManualQuestionsBatch(manualQuestionsRaw)
      if (!validated.ok) {
        return NextResponse.json({ error: validated.error }, { status: 400 })
      }
      const gradeYear = resolvedGradeInfo.isExplicit
        ? resolvedGradeInfo.year
        : serieNome
          ? gradeToYear(serieNome)
          : null
      const uploadCache = new Map<string, string>()

      const preparedManual = []
      for (const mq of validated.questions) {
        const persistedMedia = await hydrateAndPersistQuestionMedia(sb, {
          questionImages: mq.questionImages,
          options: mq.options,
          uploadCache,
        })
        preparedManual.push({
          ...mq,
          questionImages: persistedMedia.questionImages,
          options: persistedMedia.options,
        })
      }

      if (saveManualToBank) {
        const bankRows = preparedManual.map(mq => ({
          theme: mq.theme || theme || 'simulados',
          disciplina_nome: mq.disciplinaNome || 'Manual do Professor',
          grade_min: gradeYear ? Math.max(1, gradeYear - 1) : mq.gradeMin,
          grade_max: gradeYear ? Math.min(12, gradeYear + 1) : mq.gradeMax,
          difficulty: mq.difficulty || difficulty,
          question_text: mq.questionText,
          options: packOptionsWithQuestionImages(mq.options, mq.questionImages),
          hint: mq.hint,
          explanation: mq.explanation,
          origin: 'manual',
          created_by: actor.playerId,
          is_active: true,
        }))

        const { data: savedRows, error: saveErr } = await sb
          .from('play_question_bank')
          .upsert(bankRows, { onConflict: 'question_text' })
          .select('id, question_text')

        if (saveErr) {
          throw new Error(saveErr.message || 'Erro ao salvar questões manuais no banco.')
        }

        const savedIdByText = new Map<string, string>(
          (savedRows || []).map((r: any) => [String(r.question_text), String(r.id)])
        )
        for (const mq of preparedManual) {
          roomQuestions.push({
            questionText: mq.questionText,
            questionImages: mq.questionImages,
            options: mq.options,
            hint: mq.hint,
            explanation: mq.explanation,
            bankQuestionId: savedIdByText.get(mq.questionText),
          })
        }
      } else {
        for (const mq of preparedManual) {
          roomQuestions.push({
            questionText: mq.questionText,
            questionImages: mq.questionImages,
            options: mq.options,
            hint: mq.hint,
            explanation: mq.explanation,
          })
        }
      }
    }

    if (!hasExplicitSelection) {
      const fetched = await getQuestionsForMatch({
        theme,
        difficulty,
        count: totalQuestions + 1,
        playerId: actor.playerId,
        playerIds: mode === 'classroom' ? [] : [actor.playerId],
        grade: resolvedGradeInfo.label,
        participantGrades: turmaNome
          ? `${resolvedGradeInfo.label} (Turma: ${turmaNome})`
          : resolvedGradeInfo.label,
        participantGradeContexts:
          mode === 'classroom'
            ? undefined
            : [
                {
                  playerId: actor.playerId,
                  gradeYear: resolvedGradeInfo.year,
                  isEarlyChildhood: resolvedGradeInfo.isEarlyChildhood,
                },
              ],
        autoBalance,
        strictGradeMatch: true,
        includeSimulados: (mode === 'classroom' && theme !== 'aleatorio') || theme === 'simulados',
        topic: customTopic || undefined,
        mode,
        turmaNome,
      })
      roomQuestions = fetched.map(q => ({
        questionText: q.questionText,
        questionImages: q.questionImages,
        options: q.options,
        hint: q.hint,
        explanation: q.explanation,
        bankQuestionId: q.bankQuestionId,
      }))
    }

    if (hasExplicitSelection) {
      const explicitBankIds = roomQuestions
        .map(q => q.bankQuestionId)
        .filter((id): id is string => Boolean(id))
      if (explicitBankIds.length > 0) {
        await Promise.allSettled(
          explicitBankIds.map(qId => sb.rpc('increment_play_question_usage', { p_question_id: qId }))
        )
      }
    }

    if (roomQuestions.length === 0) {
      return NextResponse.json(
        { error: 'Nenhuma questão disponível para iniciar esta sala.' },
        { status: 400 }
      )
    }

    const effectiveTotal = hasExplicitSelection
      ? Math.min(30, roomQuestions.length)
      : Math.min(totalQuestions, roomQuestions.length)

    const initialHostGrade = resolvedGradeInfo.isExplicit
      ? resolvedGradeInfo.label
      : serieNome || profile?.serie || ''
    const roomPayload: Record<string, any> = {
      code,
      host_player_id: actor.playerId,
      host_name: actor.displayName,
      host_role: actor.actorRole === 'admin' ? 'admin' : actor.actorRole === 'teacher' ? 'teacher' : 'student',
      mode,
      title: title || (mode === 'classroom' ? `Arena ${turmaNome || 'da Turma'}` : ''),
      theme,
      difficulty,
      turma_nome: turmaNome,
      serie_nome: initialHostGrade,
      is_private: isPrivate,
      auto_balance: autoBalance,
      auto_balance_grade: autoBalance && initialHostGrade ? initialHostGrade : null,
      status: 'waiting',
      current_question: 0,
      total_questions: effectiveTotal,
      time_per_question: timePerQuestion,
    }

    let { data: room, error: roomErr } = await sb
      .from('play_live_rooms')
      .insert(roomPayload)
      .select('*')
      .single()

    // Fallback seguro caso a coluna `code` ainda tenha constraint NOT NULL no Supabase
    if (roomErr && !needsPin && (roomErr.code === '23502' || String(roomErr.message || '').includes('null value'))) {
      const openMarker = `OPEN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
      const retry = await sb
        .from('play_live_rooms')
        .insert({ ...roomPayload, code: openMarker })
        .select('*')
        .single()
      room = retry.data
      roomErr = retry.error
    }

    if (roomErr || !room) {
      throw new Error(roomErr?.message || 'Erro ao criar sala.')
    }

    // Insert questions
    if (roomQuestions.length > 0) {
      await sb.from('play_live_questions').insert(
        roomQuestions.map((q, idx) => ({
          room_id: room.id,
          sort_order: idx,
          question_text: q.questionText,
          options: packOptionsWithQuestionImages(q.options, q.questionImages),
          hint: q.hint || '',
          explanation: q.explanation || '',
          bank_question_id: q.bankQuestionId || null,
        }))
      )
    }

    // If host is a student (1v1/2v2), add host as player #1
    if (mode !== 'classroom' && profile) {
      const activePassives = await resolveEffectiveActivePassivesForMatch(sb, actor.playerId, mode)
      await sb.from('play_live_players').insert({
        room_id: room.id,
        player_id: actor.playerId,
        player_name: actor.displayName,
        class_name: actor.turma || profile.turma || '',
        level: profile.level || 1,
        avatar_compose: {
          avatarUrl: profile.selected_avatar_url,
          backgroundUrl: profile.selected_background_url || undefined,
          borderUrl: profile.selected_border_url || undefined,
          stickerUrls: capEquippedStickers(profile.equipped_sticker_urls, cfg.rules.maxEquippedStickers),
          passivePowers: activePassives,
          serie: initialHostGrade,
        },
        team: 'A',
        is_ready: false,
      })
    }

    // Persiste configuração de poderes da partida (colunas nativas ou fallback sem downtime)
    await saveMatchPowerConfig(sb, 'play_live_rooms', room.id, powerConfig, mode)

    if (mode === 'classroom' && !isPrivate) {
      void notifyClassroomRoomOpened({ room, hostName: actor.displayName })
    }

    return NextResponse.json({
      room: sanitizeRoomForClient({
        ...room,
        powers_enabled: powerConfig.powersEnabled,
        allowed_powers: powerConfig.allowedPowers,
      }),
    })
  } catch (err: any) {
    console.error('[impacto-play/rooms POST]', err)
    return NextResponse.json({ error: err?.message || 'Falha ao criar sala.' }, { status: 500 })
  }
}
