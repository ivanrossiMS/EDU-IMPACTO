import { NextResponse } from 'next/server'
import { resolveUserRole, resolveFamilyScope, isAdminStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getCachedEquipes, getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { extractEquipesEscolares, resolveEquipeMenuAccess } from '@/lib/agenda/equipePerfis'
import { getAlunoTurmaCursando } from '@/lib/studentTurmaUtils'
import { calculateLevel, calculateNewStreak, getPeriodKey, getStreakBonus } from './rewards'
export { getPeriodKey }
import {
  ensurePlayCatalogSeeded,
  evaluateLightweightProgressAchievements,
  getActiveMissionIdSetForPeriod,
  getCachedMissionsCatalog,
  syncAndEvaluateAchievements,
} from './achievementsEngine'
import { applyRewardMultiplier, getEffectiveRewardMultipliers, isPlayAdminRole } from './playConfig'
import { getImpactoPlayConfig } from './playConfigServer'
import type { PlayProfile } from './types'

export const GUARDIAN_PLAY_COOKIE = 'impacto_play_guardian_play_v2'
export const LEGACY_GUARDIAN_PLAY_COOKIE = 'impacto_play_guardian_play_aluno'
export const GUARDIAN_CONTEXT_COOKIE = 'impacto_play_guardian_context_aluno'
export const MIRROR_MODE_COOKIE = 'impacto_play_mirror_mode'
export const MIRROR_ALUNO_COOKIE = 'impacto_play_mirror_aluno'
export const MIRROR_RESP_COOKIE = 'impacto_play_mirror_responsavel'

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
  isMirrorSession?: boolean
  mirrorTarget?: 'student' | 'guardian'
  mirrorGuardianId?: string | null
  mirrorGuardianName?: string | null
}

function isStaffAdminRole(perfil: string, cargo: string): boolean {
  return isPlayAdminRole({ perfil, cargo, isStaff: true })
}

const TURMAS_CACHE_TTL_MS = 120_000
const ALUNOS_CACHE_TTL_MS = 120_000
const PROFILE_EXISTS_CACHE_TTL_MS = 60_000
const MIRROR_AUTH_CACHE_TTL_MS = 60_000

const gPlayAuth = globalThis as unknown as {
  __impactoPlayTurmasCache?: { rows: any[]; expiresAt: number } | null
  __impactoPlayTurmasInflight?: Promise<any[]> | null
  __impactoPlayAlunosCache?: Map<string, { rows: any[]; expiresAt: number }>
  __impactoPlayAlunosInflight?: Map<string, Promise<any[]>>
  __impactoPlayProfileExistsCache?: Map<string, { syncKey: string; expiresAt: number }>
  __impactoPlayMirrorAuthCache?: Map<string, { allowed: boolean; expiresAt: number }>
}

function getMirrorAuthCache() {
  if (!gPlayAuth.__impactoPlayMirrorAuthCache) gPlayAuth.__impactoPlayMirrorAuthCache = new Map()
  return gPlayAuth.__impactoPlayMirrorAuthCache
}

function normalizeMirrorRoleStr(s?: string | null): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

const MIRROR_ALLOWED_ROLES = new Set([
  'administrador',
  'administrador master',
  'gestor',
  'direcao',
  'diretor geral',
  'coordenador',
  'secretaria',
])

export async function canStaffMirrorAgenda(
  sb: any,
  resolved: { user?: any; dbUser?: any; isStaff?: boolean; perfil?: string; cargo?: string }
): Promise<boolean> {
  if (!resolved?.isStaff || !resolved?.dbUser) return false
  if (String(resolved.dbUser.status || 'ativo').trim().toLowerCase() === 'inativo') return false

  if (
    isAdminStaff(resolved) ||
    MIRROR_ALLOWED_ROLES.has(normalizeMirrorRoleStr(resolved.perfil)) ||
    MIRROR_ALLOWED_ROLES.has(normalizeMirrorRoleStr(resolved.cargo))
  ) {
    return true
  }

  const cacheKey = String(resolved.dbUser.id || resolved.user?.id || '')
  const cache = getMirrorAuthCache()
  if (cacheKey) {
    const hit = cache.get(cacheKey)
    if (hit && hit.expiresAt > Date.now()) return hit.allowed
  }

  let allowed = false
  try {
    const [{ data: cfgRow }, turmasGrupos, equipes] = await Promise.all([
      sb.from('configuracoes').select('valor').eq('chave', 'ad_config').maybeSingle(),
      getCachedTurmasAndGrupos(),
      getCachedEquipes(),
    ])
    const perfisEquipes = cfgRow?.valor?.perfisEquipes || {}
    const equipesEscolares = extractEquipesEscolares(turmasGrupos?.allGrupos || [], equipes || [])
    const access = resolveEquipeMenuAccess({
      user: {
        ...resolved.dbUser,
        auth_id: resolved.dbUser.auth_id || resolved.user?.id,
      },
      equipesEscolares,
      perfisEquipes,
    })
    allowed = Boolean(access.isRoleAdmin || access.canAccessAdminPage('admin:espelhar'))
  } catch {
    allowed = false
  }

  if (cacheKey) {
    if (cache.size > 300) cache.clear()
    cache.set(cacheKey, { allowed, expiresAt: Date.now() + MIRROR_AUTH_CACHE_TTL_MS })
  }
  return allowed
}

async function findMirroredStudentsByRef(sb: any, refs: string[]): Promise<any[]> {
  const cleanRefs = Array.from(new Set(refs.map(r => String(r || '').trim()).filter(Boolean)))
  if (cleanRefs.length === 0) return []
  const formatRef = (r: string) => (/[ ,()\/"]/.test(r) ? `"${r.replace(/"/g, '\\"')}"` : r)
  const formatted = cleanRefs.map(formatRef).join(',')
  const { data } = await sb
    .from('alunos')
    .select('id, nome, matricula, turma, serie, unidade, foto, status, dados')
    .or(`id.in.(${formatted}),matricula.in.(${formatted})`)
  return Array.isArray(data) ? data : []
}

export async function resolveMirroredGuardianScope(
  sb: any,
  responsavelId: string,
  fallbackAlunoRef?: string
): Promise<{
  responsavelNome: string
  alunos: any[]
}> {
  const cleanRespId = String(responsavelId || '').trim()
  const cleanFallbackRef = String(fallbackAlunoRef || '').trim()

  const [{ data: respRow }, { data: links }] = await Promise.all([
    cleanRespId
      ? sb.from('responsaveis').select('id, nome, email, dados').eq('id', cleanRespId).maybeSingle()
      : Promise.resolve({ data: null }),
    cleanRespId
      ? sb.from('aluno_responsavel').select('aluno_id').eq('responsavel_id', cleanRespId)
      : Promise.resolve({ data: [] }),
  ])

  const candidateIds = new Set<string>()
  for (const l of links || []) {
    if (l?.aluno_id) candidateIds.add(String(l.aluno_id).trim())
  }
  const vincs = respRow?.dados?.alunosVinculados || respRow?.dados?.alunos_vinculados
  if (Array.isArray(vincs)) {
    for (const item of vincs) {
      const aid = String(typeof item === 'object' ? item?.id || item?.aluno_id : item || '').trim()
      if (aid) candidateIds.add(aid)
    }
  }
  if (cleanFallbackRef) {
    candidateIds.add(cleanFallbackRef)
  }

  const alunos = await findMirroredStudentsByRef(sb, Array.from(candidateIds))
  let responsavelNome = String(respRow?.nome || '').trim()

  if (!responsavelNome && cleanRespId && alunos.length > 0) {
    for (const al of alunos) {
      const inlineList = [
        ...(Array.isArray(al?.dados?.responsaveis) ? al.dados.responsaveis : []),
        ...(Array.isArray(al?.dados?.responsaveisOutros) ? al.dados.responsaveisOutros : []),
      ]
      const match = inlineList.find((r: any) => String(r?.id || '').trim() === cleanRespId)
      if (match?.nome) {
        responsavelNome = String(match.nome).trim()
        break
      }
    }
  }

  return {
    responsavelNome: responsavelNome || 'Responsável',
    alunos,
  }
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

  const urlObj = (() => {
    try {
      return new URL(req.url)
    } catch {
      return null
    }
  })()
  const forceStaffEntry = urlObj?.searchParams.get('origem') === 'modulo'
  const cookieHeader = req.headers.get('cookie')
  const urlEspelharAluno = forceStaffEntry ? false : urlObj?.searchParams.get('espelhar_aluno') === 'true'
  const urlEspelharResp = forceStaffEntry
    ? ''
    : String(urlObj?.searchParams.get('espelhar_responsavel') || '').trim()
  const urlAlunoParam = forceStaffEntry
    ? ''
    : String(requestedAlunoId || urlObj?.searchParams.get('alunoId') || '').trim()

  const cleanPlayCookieVal = (name: string): string => {
    if (forceStaffEntry) return ''
    const raw = String(parseCookieValue(cookieHeader, name) || '').trim()
    if (!raw || ['0', 'false', 'off', 'null', 'undefined'].includes(raw.toLowerCase())) {
      return ''
    }
    return raw
  }

  const cookieMirrorMode = cleanPlayCookieVal(MIRROR_MODE_COOKIE)
  const cookieMirrorAluno = cleanPlayCookieVal(MIRROR_ALUNO_COOKIE)
  const cookieMirrorResp = cleanPlayCookieVal(MIRROR_RESP_COOKIE)

  const familyContextCookie = cleanPlayCookieVal(GUARDIAN_CONTEXT_COOKIE)
  const cookieAlunoId = cleanPlayCookieVal(GUARDIAN_PLAY_COOKIE)
  const cleanReq = forceStaffEntry ? '' : urlAlunoParam
  const effectiveFamilyRef = cleanReq || familyContextCookie || cookieAlunoId

  let preResolvedFamilyScope: { alunoIds: Set<string>; responsavelIds: Set<string> } | null = null
  let preResolvedAlunos: any[] | null = null

  const buildTurmaInfoResolver = (turmasList: any[]) => (al: any) => {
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

  // 1. Staff / Professor / Direção / Coordenação
  // Ordem de precedência:
  //   a) ?origem=modulo -> entrada explícita como docente/admin
  //   b) Modo Espelhar autorizado (espelhar_aluno / espelhar_responsavel via URL ou cookie)
  //   c) Papel duplo (colaborador que também é responsável pelos próprios filhos)
  //   d) Docente / Administrador padrão
  if (isStaff && dbUser) {
    const requestedMirrorMode: 'student' | 'guardian' | null = urlEspelharAluno
      ? 'student'
      : urlEspelharResp
        ? 'guardian'
        : cookieMirrorMode === 'student' || cookieMirrorMode === 'guardian'
          ? cookieMirrorMode
          : null

    if (!forceStaffEntry && requestedMirrorMode) {
      const effectiveMirrorRespId =
        requestedMirrorMode === 'guardian' ? urlEspelharResp || cookieMirrorResp : ''
      const effectiveMirrorAlunoRef = urlAlunoParam || cookieMirrorAluno || familyContextCookie || ''

      if (
        (requestedMirrorMode === 'student' && effectiveMirrorAlunoRef) ||
        (requestedMirrorMode === 'guardian' && effectiveMirrorRespId)
      ) {
        const canMirror = await canStaffMirrorAgenda(sb, resolved)
        if (canMirror) {
          if (requestedMirrorMode === 'student') {
            const [matchedAlunos, turmasList] = await Promise.all([
              findMirroredStudentsByRef(sb, [effectiveMirrorAlunoRef]),
              getCachedTurmasList(sb),
            ])
            const targetAluno =
              matchedAlunos.find(
                a =>
                  String(a.id) === effectiveMirrorAlunoRef ||
                  String(a.matricula || '') === effectiveMirrorAlunoRef
              ) || matchedAlunos[0]

            if (targetAluno) {
              const resolveTurmaInfo = buildTurmaInfoResolver(turmasList)
              const info = resolveTurmaInfo(targetAluno)
              return {
                actor: {
                  authUserId: user.id,
                  playerId: String(targetAluno.id),
                  actorRole: 'student',
                  isStaff: false,
                  isGuardianReadOnly: false,
                  isGuardianUser: false,
                  isGuardianPlayMode: false,
                  canHostClassroom: false,
                  displayName: String(targetAluno.nome || 'Estudante'),
                  alunoId: String(targetAluno.id),
                  turma: info.formattedTurma,
                  serie: info.nomeSerie,
                  unidade: String(targetAluno.unidade || ''),
                  linkedStudents: [
                    {
                      id: String(targetAluno.id),
                      nome: String(targetAluno.nome || 'Aluno'),
                      turma: info.formattedTurma,
                      serie: info.nomeSerie,
                      foto: targetAluno.foto || null,
                    },
                  ],
                  isMirrorSession: true,
                  mirrorTarget: 'student',
                  mirrorGuardianId: null,
                  mirrorGuardianName: null,
                },
                errorResponse: null,
              }
            }
          } else {
            const [mirroredScope, turmasList, cfg] = await Promise.all([
              resolveMirroredGuardianScope(sb, effectiveMirrorRespId, effectiveMirrorAlunoRef),
              getCachedTurmasList(sb),
              cookieAlunoId ? getImpactoPlayConfig() : Promise.resolve(null),
            ])

            if (mirroredScope.alunos.length > 0) {
              const resolveTurmaInfo = buildTurmaInfoResolver(turmasList)
              const targetAluno =
                (effectiveMirrorAlunoRef
                  ? mirroredScope.alunos.find(
                      a =>
                        String(a.id) === effectiveMirrorAlunoRef ||
                        String(a.matricula || '') === effectiveMirrorAlunoRef
                    )
                  : null) || mirroredScope.alunos[0]

              const info = resolveTurmaInfo(targetAluno)
              let isGuardianPlayMode = false
              if (
                cfg &&
                cookieAlunoId &&
                (String(targetAluno.id) === cookieAlunoId ||
                  String(targetAluno.matricula || '') === cookieAlunoId)
              ) {
                isGuardianPlayMode = Boolean(cfg.rules.guardianAccessEnabled)
              }
              const isGuardianReadOnly = !isGuardianPlayMode

              return {
                actor: {
                  authUserId: user.id,
                  playerId: String(targetAluno.id),
                  actorRole: isGuardianReadOnly ? 'guardian' : 'student',
                  isStaff: false,
                  isGuardianReadOnly,
                  isGuardianUser: true,
                  isGuardianPlayMode,
                  canHostClassroom: false,
                  displayName: String(targetAluno.nome || 'Estudante'),
                  alunoId: String(targetAluno.id),
                  turma: info.formattedTurma,
                  serie: info.nomeSerie,
                  unidade: String(targetAluno.unidade || ''),
                  linkedStudents: mirroredScope.alunos.map(a => {
                    const aInfo = resolveTurmaInfo(a)
                    return {
                      id: String(a.id),
                      nome: String(a.nome || 'Aluno'),
                      turma: aInfo.formattedTurma,
                      serie: aInfo.nomeSerie,
                      foto: a.foto || null,
                    }
                  }),
                  isMirrorSession: true,
                  mirrorTarget: 'guardian',
                  mirrorGuardianId: effectiveMirrorRespId,
                  mirrorGuardianName: mirroredScope.responsavelNome,
                },
                errorResponse: null,
              }
            }
          }
        }
      }
    }

    let enterAsDualRoleGuardian = false

    if (!forceStaffEntry && effectiveFamilyRef) {
      const candidateScope = await resolveFamilyScope(user)
      const candidateIds = Array.from(candidateScope.alunoIds)
      if (candidateIds.length > 0 && candidateScope.responsavelIds.size > 0) {
        const candidateAlunos = await getCachedAlunosRows(sb, candidateIds)
        const matched = candidateAlunos.find(
          a => String(a.id) === effectiveFamilyRef || String(a.matricula || '') === effectiveFamilyRef
        )
        if (matched) {
          enterAsDualRoleGuardian = true
          preResolvedFamilyScope = candidateScope
          preResolvedAlunos = candidateAlunos
        }
      }
    }

    if (!enterAsDualRoleGuardian) {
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
  }

  // 2. Família (Aluno, Responsável, ou Colaborador acessando pela Agenda Digital do filho)
  const familyScope = preResolvedFamilyScope || (await resolveFamilyScope(user))
  const allowedAlunoIds = Array.from(familyScope.alunoIds)
  if (allowedAlunoIds.length === 0) {
    return {
      actor: null,
      errorResponse: NextResponse.json({ error: 'Nenhum aluno ativo vinculado à sua conta.' }, { status: 403 }),
    }
  }

  const effectiveReq = effectiveFamilyRef
  const isGuardian =
    familyScope.responsavelIds.size > 0 && (isStaff || String(cargo).toLowerCase() !== 'aluno')

  const [alunos, turmasList, cfg] = await Promise.all([
    preResolvedAlunos ? Promise.resolve(preResolvedAlunos) : getCachedAlunosRows(sb, allowedAlunoIds),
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
  if (actor.isMirrorSession) return
  const cache = getProfileExistsCache()
  const syncKey = buildActorProfileSyncKey(actor)
  const cached = cache.get(actor.playerId)
  if (cached && cached.expiresAt > Date.now() && cached.syncKey === syncKey) {
    return
  }
  await ensurePlayProfile(actor)
}

export async function ensurePlayProfile(actor: PlayActorContext): Promise<PlayProfile> {
  const sb = getAdminClient()

  const { data: existing } = await sb
    .from('play_profiles')
    .select('*')
    .eq('player_id', actor.playerId)
    .maybeSingle()

  if (existing) {
    const needsSync = actor.isStaff
      ? existing.display_name !== actor.displayName ||
        (actor.unidade && existing.unidade !== actor.unidade) ||
        (existing.role !== 'teacher' && existing.role !== 'admin')
      : (actor.turma && existing.turma !== actor.turma) ||
        (actor.serie && existing.serie !== actor.serie) ||
        existing.display_name !== actor.displayName

    if (needsSync && !actor.isGuardianReadOnly && !actor.isMirrorSession) {
      await sb
        .from('play_profiles')
        .update(
          actor.isStaff
            ? {
                role: actor.actorRole === 'admin' ? 'admin' : 'teacher',
                display_name: actor.displayName,
                aluno_id: null,
                turma: '',
                serie: '',
                unidade: actor.unidade || existing.unidade,
                xp: 0,
                level: 1,
                streak: 0,
                best_streak: 0,
                duel_wins: 0,
                duels_played: 0,
                updated_at: new Date().toISOString(),
              }
            : {
                display_name: actor.displayName,
                turma: actor.turma || existing.turma,
                serie: actor.serie || existing.serie,
                unidade: actor.unidade || existing.unidade,
                updated_at: new Date().toISOString(),
              }
        )
        .eq('player_id', actor.playerId)
    }

    const existsCache = getProfileExistsCache()
    if (existsCache.size > 1000) existsCache.clear()
    existsCache.set(actor.playerId, {
      syncKey: buildActorProfileSyncKey(actor),
      expiresAt: Date.now() + PROFILE_EXISTS_CACHE_TTL_MS,
    })

    if (actor.isStaff) {
      return {
        ...existing,
        role: actor.actorRole === 'admin' ? 'admin' : 'teacher',
        display_name: actor.displayName,
        aluno_id: null,
        turma: '',
        serie: '',
        xp: 0,
        level: 1,
        streak: 0,
        best_streak: 0,
        duel_wins: 0,
        duels_played: 0,
      } as PlayProfile
    }

    return existing as PlayProfile
  }

  const cfg = await getImpactoPlayConfig()
  const profileRole: 'student' | 'teacher' | 'admin' = actor.isStaff
    ? actor.actorRole === 'admin'
      ? 'admin'
      : 'teacher'
    : actor.actorRole === 'guardian'
      ? 'student'
      : actor.actorRole

  const initialRow = {
    player_id: actor.playerId,
    auth_user_id: actor.authUserId,
    role: profileRole,
    display_name: actor.displayName,
    aluno_id: actor.isStaff ? null : actor.alunoId || null,
    turma: actor.isStaff ? '' : actor.turma || '',
    serie: actor.isStaff ? '' : actor.serie || '',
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

  // No modo espelhar, nunca cria ou persiste um perfil novo caso o aluno ainda não tenha entrado no Impacto Play
  if (actor.isMirrorSession) {
    return initialRow as unknown as PlayProfile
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

// getPeriodKey imported & re-exported from ./rewards to avoid circular imports with achievementsEngine

export async function awardPlayProgress(
  playerId: string,
  params: {
    xpToAdd?: number
    coinsToAdd?: number
    correctCount?: number
    isWin?: boolean
    isPerfectMatch?: boolean
    duelCompleted?: boolean
    duelMode?: 'solo' | 'realtime' | 'challenge'
    applyStreakBonus?: boolean
    avatarCustomized?: boolean
    lightweightAchievements?: boolean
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
    if (params.duelMode === 'challenge') {
      criteriaUpdates.push({ criteria: 'duel_challenge_completed', amount: 1 })
      criteriaUpdates.push({ criteria: 'duel_pvp_completed', amount: 1 })
    }
    if (params.duelMode === 'realtime') {
      criteriaUpdates.push({ criteria: 'duel_realtime_completed', amount: 1 })
      criteriaUpdates.push({ criteria: 'duel_pvp_completed', amount: 1 })
    }
  }
  if (params.isWin) {
    criteriaUpdates.push({ criteria: 'quiz_win', amount: 1 })
  }
  if (params.isPerfectMatch) {
    criteriaUpdates.push({ criteria: 'quiz_perfect_match', amount: 1 })
  }
  if (params.avatarCustomized) {
    criteriaUpdates.push({ criteria: 'avatar_customized', amount: 1 })
  }

  const [{ data: profile }, cfg, allActiveMissions] = await Promise.all([
    sb.from('play_profiles').select('*').eq('player_id', playerId).maybeSingle(),
    getImpactoPlayConfig(),
    criteriaUpdates.length > 0 ? getCachedMissionsCatalog(sb) : Promise.resolve([] as any[]),
  ])

  if (!profile) return null

  // Modo Colaborador (teacher/admin): credita apenas moedas para personalização.
  // NUNCA altera XP, nível, ofensiva, vitórias, partidas, missões ou conquistas.
  if (profile.role !== 'student') {
    const coinsDelta = Math.max(0, Math.round(Number(params.coinsToAdd || 0)))
    let finalProfile = profile as PlayProfile
    if (coinsDelta > 0) {
      const nextCoins = Math.max(0, Number(profile.coins || 0) + coinsDelta)
      const { data: updated } = await sb
        .from('play_profiles')
        .update({
          coins: nextCoins,
          updated_at: new Date().toISOString(),
        })
        .eq('player_id', playerId)
        .select('*')
        .maybeSingle()
      if (updated) finalProfile = updated as PlayProfile
    }
    return {
      profile: {
        ...finalProfile,
        xp: 0,
        level: 1,
        streak: 0,
        best_streak: 0,
        duel_wins: 0,
        duels_played: 0,
      } as PlayProfile,
      leveledUp: false,
      oldLevel: 1,
      newLevel: 1,
      newlyUnlockedAchievements: [] as string[],
      newlyUnlockedAchievementDetails: [] as any[],
      isStaffNoXp: true,
    }
  }

  const isGameplayActivity = Boolean(
    params.duelCompleted || (params.correctCount || 0) > 0 || params.applyStreakBonus
  )
  const newStreak = isGameplayActivity
    ? calculateNewStreak(profile.streak || 0, profile.last_study_date)
    : Number(profile.streak || 0)
  const streakChanged = isGameplayActivity && newStreak !== (profile.streak || 0)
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
  const rotatedMissionIds = getActiveMissionIdSetForPeriod(allActiveMissions)
  const activeMissions = allActiveMissions.filter(
    (m: any) => criteriaSet.has(m.criteria) && rotatedMissionIds.has(m.id)
  )
  const matchingMissionIds = activeMissions.map((m: any) => m.id)

  const profilePatch: Record<string, any> = {
    xp: nextXp,
    coins: nextCoins,
    level: nextLevel,
    streak: newStreak,
    best_streak: nextBestStreak,
    duel_wins: nextWins,
    duels_played: nextPlayed,
    updated_at: new Date().toISOString(),
  }
  if (isGameplayActivity) {
    profilePatch.last_study_date = new Date().toISOString()
  }

  const [{ data: updated }, existingMissionsRes] = await Promise.all([
    sb
      .from('play_profiles')
      .update(profilePatch)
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
    const batchUpserts: Array<{
      player_id: string
      mission_id: string
      period_key: string
      current_count: number
      completed_at: string | null
    }> = []
    for (const mission of activeMissions) {
      const inc = criteriaUpdates.find(c => c.criteria === mission.criteria)?.amount || 0
      if (!inc) continue
      const periodKey = getPeriodKey(mission.type)
      const prog = existingByKey.get(`${mission.id}:${periodKey}`)
      if (prog?.claimed_at) continue
      const target = Math.max(1, Number(mission.target_count || 1))
      if (prog?.completed_at && Number(prog.current_count || 0) >= target) continue
      const currentCount = (prog?.current_count || 0) + inc
      const completedAt = currentCount >= target ? nowIso : null

      // Do NOT include `id` in bulk upsert: mixing rows with/without `id` causes PostgREST to send id=NULL and fail the entire batch.
      batchUpserts.push({
        player_id: playerId,
        mission_id: mission.id,
        period_key: periodKey,
        current_count: currentCount,
        completed_at: completedAt,
      })
    }

    if (batchUpserts.length > 0) {
      const { error: missionUpsertErr } = await sb
        .from('play_student_missions')
        .upsert(batchUpserts, { onConflict: 'player_id,mission_id,period_key' })
      if (missionUpsertErr) {
        console.error('[impacto-play] Falha ao atualizar missões em awardPlayProgress:', missionUpsertErr)
      }
    }
  }

  const achMult = getEffectiveRewardMultipliers(cfg, 'achievements')

  if (params.lightweightAchievements) {
    const evalRes = await evaluateLightweightProgressAchievements(sb, playerId, {
      prefetchedProfile: updated || profile,
      achievementMultipliers: achMult,
      maxUnlock: 2,
    })
    const finalProfile = (evalRes.updatedProfile || updated || profile) as PlayProfile
    return {
      profile: finalProfile,
      leveledUp: (finalProfile.level || 1) > (profile.level || 1),
      oldLevel: profile.level || 1,
      newLevel: finalProfile.level || 1,
      newlyUnlockedAchievements: evalRes.newlyUnlockedIds,
      newlyUnlockedAchievementDetails: evalRes.newlyUnlockedAchievementDetails,
    }
  }

  // Avalia todas as conquistas do catálogo (incluindo disciplinas, submodos, ranking, loja, XP e nível)
  const evalRes = await syncAndEvaluateAchievements(sb, playerId, {
    prefetchedProfile: updated || profile,
    achievementMultipliers: achMult,
    maxUnlock: 2,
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
