import { NextResponse } from 'next/server'
import { resolveUserRole, resolveFamilyScope } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getAlunoTurmaCursando } from '@/lib/studentTurmaUtils'
import { calculateLevel, calculateNewStreak, getStreakBonus } from './rewards'
import { ensurePlayCatalogSeeded, getCachedMissionsCatalog, syncAndEvaluateAchievements } from './achievementsEngine'
import { applyRewardMultiplier, getEffectiveRewardMultipliers, isPlayAdminRole } from './playConfig'
import { getImpactoPlayConfig } from './playConfigServer'
import type { PlayProfile } from './types'

export const GUARDIAN_PLAY_COOKIE = 'impacto_play_guardian_play_aluno'

export function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null
  const prefix = `${name}=`
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      const raw = trimmed.slice(prefix.length)
      try {
        return decodeURIComponent(raw)
      } catch {
        return raw
      }
    }
  }
  return null
}

export interface PlayActorContext {
  authUserId: string
  playerId: string
  actorRole: 'student' | 'guardian' | 'teacher' | 'admin'
  isStaff: boolean
  isGuardianReadOnly: boolean
  isGuardianUser?: boolean
  isGuardianPlayMode?: boolean
  canHostClassroom: boolean
  displayName: string
  alunoId?: string | null
  turma?: string
  serie?: string
  unidade?: string
  linkedStudents?: { id: string; nome: string; turma: string; serie: string; foto?: string | null }[]
}

function isStaffAdminRole(perfil: string, cargo: string): boolean {
  return isPlayAdminRole({ perfil, cargo, isStaff: true })
}

const TURMAS_CACHE_TTL_MS = 120_000
const ALUNOS_CACHE_TTL_MS = 30_000
const PROFILE_EXISTS_CACHE_TTL_MS = 60_000

const gPlayAuth = globalThis as unknown as {
  __impactoPlayTurmasCache?: { rows: any[]; expiresAt: number } | null
  __impactoPlayTurmasInflight?: Promise<any[]> | null
  __impactoPlayAlunosCache?: Map<string, { rows: any[]; expiresAt: number }>
  __impactoPlayAlunosInflight?: Map<string, Promise<any[]>>
  __impactoPlayProfileExistsCache?: Map<string, { syncKey: string; expiresAt: number }>
}

function getAlunosCache() {
  if (!gPlayAuth.__impactoPlayAlunosCache) gPlayAuth.__impactoPlayAlunosCache = new Map()
  return gPlayAuth.__impactoPlayAlunosCache
}

function getAlunosInflight() {
  if (!gPlayAuth.__impactoPlayAlunosInflight) gPlayAuth.__impactoPlayAlunosInflight = new Map()
  return gPlayAuth.__impactoPlayAlunosInflight
}

function getProfileExistsCache() {
  if (!gPlayAuth.__impactoPlayProfileExistsCache) gPlayAuth.__impactoPlayProfileExistsCache = new Map()
  return gPlayAuth.__impactoPlayProfileExistsCache
}

function buildActorProfileSyncKey(actor: PlayActorContext): string {
  return `${actor.displayName}|${actor.turma || ''}|${actor.serie || ''}|${actor.unidade || ''}`
}

async function getCachedTurmasList(sb: any): Promise<any[]> {
  const now = Date.now()
  if (gPlayAuth.__impactoPlayTurmasCache && gPlayAuth.__impactoPlayTurmasCache.expiresAt > now) {
    return gPlayAuth.__impactoPlayTurmasCache.rows
  }
  if (gPlayAuth.__impactoPlayTurmasInflight) {
    return gPlayAuth.__impactoPlayTurmasInflight
  }
  const p = (async () => {
    const { data } = await sb.from('turmas').select('id, codigo, nome, serie, turno')
    const rows = Array.isArray(data) ? data : []
    gPlayAuth.__impactoPlayTurmasCache = { rows, expiresAt: Date.now() + TURMAS_CACHE_TTL_MS }
    return rows
  })().finally(() => {
    gPlayAuth.__impactoPlayTurmasInflight = null
  })
  gPlayAuth.__impactoPlayTurmasInflight = p
  return p
}

async function getCachedAlunosRows(sb: any, allowedAlunoIds: string[]): Promise<any[]> {
  const sortedKey = [...allowedAlunoIds].sort().join(',')
  const cache = getAlunosCache()
  const now = Date.now()
  const hit = cache.get(sortedKey)
  if (hit && hit.expiresAt > now) {
    return hit.rows
  }
  const inflightMap = getAlunosInflight()
  const inflight = inflightMap.get(sortedKey)
  if (inflight) {
    return inflight
  }
  const p = (async () => {
    const { data } = await sb
      .from('alunos')
      .select('id, nome, matricula, turma, serie, unidade, foto, status, dados')
      .in('id', allowedAlunoIds)
    const rows = Array.isArray(data) ? data : []
    if (cache.size > 500) cache.clear()
    cache.set(sortedKey, { rows, expiresAt: Date.now() + ALUNOS_CACHE_TTL_MS })
    return rows
  })().finally(() => {
    inflightMap.delete(sortedKey)
  })
  inflightMap.set(sortedKey, p)
  return p
}

export async function resolvePlayActor(req: Request, requestedAlunoId?: string | null): Promise<{
  actor: PlayActorContext | null
  errorResponse: NextResponse | null
}> {
  const resolved = await resolveUserRole(req)
  if (resolved.errorResponse || !resolved.user) {
    return {
      actor: null,
      errorResponse: resolved.errorResponse || NextResponse.json({ error: 'Não autorizado.' }, { status: 401 }),
    }
  }

  const sb = getAdminClient()
  const { user, dbUser, isStaff, perfil, cargo } = resolved

  // 1. Staff / Professor / Direção / Coordenação
  if (isStaff && dbUser) {
    const isAdmin = isStaffAdminRole(perfil, cargo)
    return {
      actor: {
        authUserId: user.id,
        playerId: String(dbUser.id),
        actorRole: isAdmin ? 'admin' : 'teacher',
        isStaff: true,
        isGuardianReadOnly: false,
        canHostClassroom: true,
        displayName: String(dbUser.nome || user.email || 'Professor(a)'),
        alunoId: null,
        turma: '',
        serie: '',
        unidade: String((dbUser.dados as any)?.unidade || ''),
      },
      errorResponse: null,
    }
  }

  // 2. Família (Aluno ou Responsável)
  const familyScope = await resolveFamilyScope(user)
  const allowedAlunoIds = Array.from(familyScope.alunoIds)
  if (allowedAlunoIds.length === 0) {
    return {
      actor: null,
      errorResponse: NextResponse.json({ error: 'Nenhum aluno ativo vinculado à sua conta.' }, { status: 403 }),
    }
  }

  const cookieAlunoId = String(parseCookieValue(req.headers.get('cookie'), GUARDIAN_PLAY_COOKIE) || '').trim()
  const cleanReq = String(requestedAlunoId || '').trim()
  const effectiveReq = cleanReq || cookieAlunoId
  const isGuardian = familyScope.responsavelIds.size > 0 && String(cargo).toLowerCase() !== 'aluno'

  const [alunos, turmasList, cfg] = await Promise.all([
    getCachedAlunosRows(sb, allowedAlunoIds),
    getCachedTurmasList(sb),
    isGuardian && cookieAlunoId ? getImpactoPlayConfig() : Promise.resolve(null),
  ])

  if (alunos.length === 0) {
    return {
      actor: null,
      errorResponse: NextResponse.json({ error: 'Cadastro do aluno não encontrado.' }, { status: 404 }),
    }
  }

  const targetAluno =
    (effectiveReq
      ? alunos.find(a => String(a.id) === effectiveReq || String(a.matricula || '') === effectiveReq)
      : null) || alunos[0]

  const resolveTurmaInfo = (al: any) => {
    const rawRef = getAlunoTurmaCursando(al) || String(al.turma || '').trim()
    const match = turmasList.find(
      (t: any) =>
        String(t.id || '').trim() === rawRef ||
        String(t.codigo || '').trim() === rawRef ||
        String(t.nome || '').trim().toLowerCase() === rawRef.toLowerCase()
    )
    const nomeTurma = match?.nome || (rawRef && !/^\d+$/.test(rawRef) ? rawRef : '')
    const nomeSerie = String(al.serie || al.dados?.serie || match?.serie || '').trim()
    const rawTurno = String(al.turno || al.dados?.turno || match?.turno || '').trim()
    const turno = /^[-–—_\s]+$/.test(rawTurno) ? '' : rawTurno
    const formattedTurma = nomeTurma
      ? turno && !nomeTurma.toLowerCase().includes(turno.toLowerCase())
        ? `${nomeTurma} • ${turno}`
        : nomeTurma
      : nomeSerie || 'Turma não informada'
    return { formattedTurma, nomeSerie }
  }

  const targetTurmaInfo = resolveTurmaInfo(targetAluno)

  let isGuardianPlayMode = false
  if (
    cfg &&
    isGuardian &&
    cookieAlunoId &&
    (String(targetAluno.id) === cookieAlunoId || String(targetAluno.matricula || '') === cookieAlunoId)
  ) {
    isGuardianPlayMode = Boolean(cfg.rules.guardianAccessEnabled)
  }

  const isGuardianReadOnly = isGuardian && !isGuardianPlayMode

  return {
    actor: {
      authUserId: user.id,
      playerId: String(targetAluno.id),
      actorRole: isGuardianReadOnly ? 'guardian' : 'student',
      isStaff: false,
      isGuardianReadOnly,
      isGuardianUser: isGuardian,
      isGuardianPlayMode,
      canHostClassroom: false,
      displayName: String(targetAluno.nome || 'Estudante'),
      alunoId: String(targetAluno.id),
      turma: targetTurmaInfo.formattedTurma,
      serie: targetTurmaInfo.nomeSerie,
      unidade: String(targetAluno.unidade || ''),
      linkedStudents: alunos.map(a => {
        const info = resolveTurmaInfo(a)
        return {
          id: String(a.id),
          nome: String(a.nome || 'Aluno'),
          turma: info.formattedTurma,
          serie: info.nomeSerie,
          foto: a.foto || null,
        }
      }),
    },
    errorResponse: null,
  }
}

export async function ensurePlayProfileExists(actor: PlayActorContext): Promise<void> {
  if (actor.isStaff) return
  const cache = getProfileExistsCache()
  const syncKey = buildActorProfileSyncKey(actor)
  const cached = cache.get(actor.playerId)
  if (cached && cached.expiresAt > Date.now() && cached.syncKey === syncKey) {
    return
  }
  await ensurePlayProfile(actor)
}

export async function ensurePlayProfile(actor: PlayActorContext): Promise<PlayProfile> {
  if (actor.isStaff) {
    throw new Error('Docentes e administradores não possuem perfil de jogador.')
  }
  const sb = getAdminClient()

  const { data: existing } = await sb
    .from('play_profiles')
    .select('*')
    .eq('player_id', actor.playerId)
    .maybeSingle()

  if (existing) {
    const needsSync =
      (actor.turma && existing.turma !== actor.turma) ||
      (actor.serie && existing.serie !== actor.serie) ||
      existing.display_name !== actor.displayName

    if (needsSync && !actor.isGuardianReadOnly) {
      await sb
        .from('play_profiles')
        .update({
          display_name: actor.displayName,
          turma: actor.turma || existing.turma,
          serie: actor.serie || existing.serie,
          unidade: actor.unidade || existing.unidade,
          updated_at: new Date().toISOString(),
        })
        .eq('player_id', actor.playerId)
    }

    const existsCache = getProfileExistsCache()
    if (existsCache.size > 1000) existsCache.clear()
    existsCache.set(actor.playerId, {
      syncKey: buildActorProfileSyncKey(actor),
      expiresAt: Date.now() + PROFILE_EXISTS_CACHE_TTL_MS,
    })

    return existing as PlayProfile
  }

  const cfg = await getImpactoPlayConfig()
  const profileRole: 'student' | 'teacher' | 'admin' =
    actor.actorRole === 'guardian' ? 'student' : actor.actorRole

  const initialRow = {
    player_id: actor.playerId,
    auth_user_id: actor.authUserId,
    role: profileRole,
    display_name: actor.displayName,
    aluno_id: actor.alunoId || null,
    turma: actor.turma || '',
    serie: actor.serie || '',
    unidade: actor.unidade || '',
    level: 1,
    xp: 0,
    coins: cfg.firstLoginCoins,
    streak: 0,
    best_streak: 0,
    duel_wins: 0,
    duels_played: 0,
    selected_avatar_url: '/play/avatars/default-impacto.png',
    equipped_sticker_urls: [],
    last_study_date: null,
  }

  const { data: inserted, error } = await sb
    .from('play_profiles')
    .upsert(initialRow, { onConflict: 'player_id' })
    .select('*')
    .single()

  if (error || !inserted) {
    return initialRow as unknown as PlayProfile
  }

  // Unlock free default starter items cleanly before achievement evaluation
  try {
    await sb.from('play_student_avatars').upsert(
      [
        { player_id: actor.playerId, catalog_item_id: 'capy-default', acquisition_type: 'starter' },
        { player_id: actor.playerId, catalog_item_id: 'capy-base', acquisition_type: 'starter' },
        { player_id: actor.playerId, catalog_item_id: 'bg-blue-gradient', acquisition_type: 'starter' },
        { player_id: actor.playerId, catalog_item_id: 'border-simple', acquisition_type: 'starter' },
      ],
      { onConflict: 'player_id,catalog_item_id', ignoreDuplicates: true }
    )
  } catch {
    // non-fatal
  }

  return inserted as PlayProfile
}

export function getPeriodKey(type: string): string {
  const now = new Date()
  if (type === 'daily') {
    return now.toISOString().slice(0, 10)
  }
  if (type === 'weekly') {
    const start = new Date(now.getFullYear(), 0, 1)
    const days = Math.floor((now.getTime() - start.getTime()) / 86400000)
    const week = Math.ceil((days + start.getDay() + 1) / 7)
    return `${now.getFullYear()}-W${String(week).padStart(2, '0')}`
  }
  return 'all'
}

export async function awardPlayProgress(
  playerId: string,
  params: {
    xpToAdd?: number
    coinsToAdd?: number
    correctCount?: number
    isWin?: boolean
    duelCompleted?: boolean
    duelMode?: 'solo' | 'realtime' | 'challenge'
    applyStreakBonus?: boolean
    avatarCustomized?: boolean
  }
) {
  const sb = getAdminClient()
  const criteriaUpdates: { criteria: string; amount: number }[] = []
  if ((params.correctCount || 0) > 0) {
    criteriaUpdates.push({ criteria: 'question_correct', amount: params.correctCount! })
  }
  if (params.duelCompleted) {
    criteriaUpdates.push({ criteria: 'duel_completed', amount: 1 })
    if (params.duelMode === 'solo') criteriaUpdates.push({ criteria: 'duel_solo_completed', amount: 1 })
    if (params.duelMode === 'challenge') criteriaUpdates.push({ criteria: 'duel_challenge_completed', amount: 1 })
    if (params.duelMode === 'realtime') criteriaUpdates.push({ criteria: 'duel_realtime_completed', amount: 1 })
  }
  if (params.avatarCustomized) {
    criteriaUpdates.push({ criteria: 'avatar_customized', amount: 1 })
  }

  const [{ data: profile }, cfg, allActiveMissions] = await Promise.all([
    sb.from('play_profiles').select('*').eq('player_id', playerId).maybeSingle(),
    getImpactoPlayConfig(),
    criteriaUpdates.length > 0 ? getCachedMissionsCatalog(sb) : Promise.resolve([] as any[]),
  ])

  if (!profile || profile.role !== 'student') return null

  const newStreak = calculateNewStreak(profile.streak || 0, profile.last_study_date)
  const streakChanged = newStreak !== (profile.streak || 0)
  const streakMult = getEffectiveRewardMultipliers(cfg, 'streak')

  let streakBonusXp = 0
  let streakBonusCoins = 0
  if (params.applyStreakBonus && streakChanged) {
    const b = getStreakBonus(newStreak)
    if (b) {
      streakBonusXp = applyRewardMultiplier(b.xp, streakMult.xpMultiplier)
      streakBonusCoins = applyRewardMultiplier(b.coins, streakMult.coinsMultiplier)
    }
  }

  const nextXp = Math.max(0, (profile.xp || 0) + (params.xpToAdd || 0) + streakBonusXp)
  const nextCoins = Math.max(0, (profile.coins || 0) + (params.coinsToAdd || 0) + streakBonusCoins)
  const nextLevel = calculateLevel(nextXp)
  const nextWins = (profile.duel_wins || 0) + (params.isWin ? 1 : 0)
  const nextPlayed = (profile.duels_played || 0) + (params.duelCompleted ? 1 : 0)
  const nextBestStreak = Math.max(profile.best_streak || 0, newStreak)

  const criteriaSet = new Set(criteriaUpdates.map(c => c.criteria))
  const activeMissions = allActiveMissions.filter((m: any) => criteriaSet.has(m.criteria))
  const matchingMissionIds = activeMissions.map((m: any) => m.id)

  const [{ data: updated }, existingMissionsRes] = await Promise.all([
    sb
      .from('play_profiles')
      .update({
        xp: nextXp,
        coins: nextCoins,
        level: nextLevel,
        streak: newStreak,
        best_streak: nextBestStreak,
        duel_wins: nextWins,
        duels_played: nextPlayed,
        last_study_date: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('player_id', playerId)
      .select('*')
      .single(),
    matchingMissionIds.length > 0
      ? sb
          .from('play_student_missions')
          .select('*')
          .eq('player_id', playerId)
          .in('mission_id', matchingMissionIds)
      : Promise.resolve({ data: [] as any[] }),
  ])

  if (activeMissions.length > 0) {
    const existingByKey = new Map<string, any>()
    for (const row of existingMissionsRes?.data || []) {
      existingByKey.set(`${row.mission_id}:${row.period_key}`, row)
    }

    const nowIso = new Date().toISOString()
    const batchUpserts: any[] = []
    for (const mission of activeMissions) {
      const inc = criteriaUpdates.find(c => c.criteria === mission.criteria)?.amount || 0
      if (!inc) continue
      const periodKey = getPeriodKey(mission.type)
      const prog = existingByKey.get(`${mission.id}:${periodKey}`)
      if (prog?.completed_at) continue
      const currentCount = (prog?.current_count || 0) + inc
      const completedAt = currentCount >= mission.target_count ? nowIso : null

      batchUpserts.push({
        ...(prog?.id ? { id: prog.id } : {}),
        player_id: playerId,
        mission_id: mission.id,
        period_key: periodKey,
        current_count: currentCount,
        completed_at: completedAt,
      })
    }

    if (batchUpserts.length > 0) {
      await sb
        .from('play_student_missions')
        .upsert(batchUpserts, { onConflict: 'player_id,mission_id,period_key' })
    }
  }

  // Avalia todas as conquistas do catálogo (incluindo disciplinas, submodos, ranking, loja, XP e nível)
  const evalRes = await syncAndEvaluateAchievements(sb, playerId, {
    prefetchedProfile: updated || profile,
    achievementMultipliers: getEffectiveRewardMultipliers(cfg, 'achievements'),
  })
  const finalProfile = (evalRes.updatedProfile || updated || profile) as PlayProfile
  const newlyUnlockedSet = new Set(evalRes.newlyUnlockedIds)
  const newlyUnlockedAchievementDetails = evalRes.achievements.filter(a => newlyUnlockedSet.has(a.id))

  return {
    profile: finalProfile,
    leveledUp: (finalProfile.level || 1) > (profile.level || 1),
    oldLevel: profile.level || 1,
    newLevel: finalProfile.level || 1,
    newlyUnlockedAchievements: evalRes.newlyUnlockedIds,
    newlyUnlockedAchievementDetails,
  }
}
