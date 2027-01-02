'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Compass,
  Eye,
  Flag,
  Flame,
  Footprints,
  Globe,
  Handshake,
  Infinity as InfinityIcon,
  Landmark,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Orbit,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Ticket,
  Timer,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { getAvailableCountries } from '@/lib/impacto-play/geoguess/scopes'
import {
  ALL_GEO_CONTINENTS,
  ALL_GEOGUESS_EVENT_IDS,
  ALL_GEOGUESS_POWER_IDS,
  CONTINENT_META,
  type GeoContinent,
  type GeoDifficulty,
  type GeoEventId,
  type GeoModeId,
  type GeoPowerId,
  type GeoScopeSelection,
  type GeoSegment,
  type GeoTeamFormat,
} from '@/lib/impacto-play/geoguess/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface GeoCreateRoomDialogProps {
  open: boolean
  initialMode?: GeoModeId
  isStaff?: boolean
  allowedModes: GeoModeId[]
  infiniteEnabled?: boolean
  schoolPowersEnabled?: boolean
  schoolEventsEnabled?: boolean
  availablePowers?: GeoPowerId[]
  availableEvents?: GeoEventId[]
  creating: boolean
  onClose: () => void
  onSubmit: (payload: {
    mode: GeoModeId
    title: string
    roundCount: number
    roundDurationSec: number
    isPrivate: boolean
    allowBots?: boolean
    botCount?: number
    botDifficulty?: GeoDifficulty
    segment: 'all' | GeoSegment
    allowedContinents: GeoContinent[]
    geoScope?: GeoScopeSelection | null
    powersEnabled: boolean
    eventsEnabled: boolean
    isLobbyRoom: boolean
    teacherThemeLabel?: string
    invitedPlayerId?: string | null
    invitedPlayerName?: string | null
    allowedTurmas?: string[]
    useInfiniteEngine?: boolean
    allowStreetWalk?: boolean
    teamFormat?: GeoTeamFormat | null
    teamSize?: number | null
    openHumanCapacity?: boolean
    unlimitedRounds?: boolean
    totalTimeSec?: number | null
    noRoundTimer?: boolean
    playAsSpectator?: boolean
  }) => void
}

type CreateWizardStep = 1 | 2 | 3 | 4
type ScopeTab = 'world' | 'famous' | 'continents' | 'country'

const CREATE_WIZARD_STEPS: Array<{
  id: CreateWizardStep
  label: string
  shortLabel: string
  subtitle: string
}> = [
  {
    id: 1,
    label: 'Modo & Sala',
    shortLabel: 'Modo',
    subtitle: 'Passo 1 de 4 · Escolha como vocês vão jogar e quem pode entrar',
  },
  {
    id: 2,
    label: 'Mapa & Visão',
    shortLabel: 'Mapa',
    subtitle: 'Passo 2 de 4 · Escolha onde explorar e se será 360° ou monumentos',
  },
  {
    id: 3,
    label: 'Regras',
    shortLabel: 'Regras',
    subtitle: 'Passo 3 de 4 · Ajuste tempo e extras da partida',
  },
  {
    id: 4,
    label: 'Resumo',
    shortLabel: 'Pronto',
    subtitle: 'Passo 4 de 4 · Confira tudo antes de abrir o Lobby com PIN',
  },
]

const MULTIPLAYER_CARD_MODES: Array<{
  id: GeoModeId
  label: string
  cardTitle: string
  infinite?: boolean
  emoji: string
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>
  sub: string
  activeClass: string
  iconIdleClass: string
  iconActiveClass: string
  accentBarClass: string
  checkClass: string
}> = [
  {
    id: 'duelo_geografico',
    label: 'Duelo 1×1',
    cardTitle: 'Duelo 1×1',
    emoji: '⚔️',
    icon: Swords,
    sub: 'Você contra 1 colega',
    activeClass:
      'bg-gradient-to-br from-rose-500/[0.20] via-rose-500/[0.08] to-slate-950/70 border-rose-400/70 shadow-[0_8px_22px_rgba(244,63,94,0.18),inset_0_1px_0_rgba(255,255,255,0.14)]',
    iconIdleClass: 'bg-rose-500/[0.10] border-rose-400/20 text-rose-300/85',
    iconActiveClass:
      'bg-rose-500/25 border-rose-300/55 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.28)]',
    accentBarClass: 'bg-rose-400',
    checkClass: 'bg-rose-400 text-slate-950',
  },
  {
    id: 'world_battle',
    label: 'Sala X×X',
    cardTitle: 'Sala X×X',
    emoji: '🌐',
    icon: Globe,
    sub: '2×2 até 6×6 ou Livre',
    activeClass:
      'bg-gradient-to-br from-violet-500/[0.22] via-violet-500/[0.09] to-slate-950/70 border-violet-400/70 shadow-[0_8px_22px_rgba(139,92,246,0.20),inset_0_1px_0_rgba(255,255,255,0.14)]',
    iconIdleClass: 'bg-violet-500/[0.10] border-violet-400/20 text-violet-300/85',
    iconActiveClass:
      'bg-violet-500/25 border-violet-300/55 text-violet-200 shadow-[0_0_12px_rgba(139,92,246,0.28)]',
    accentBarClass: 'bg-violet-400',
    checkClass: 'bg-violet-400 text-slate-950',
  },
  {
    id: 'sobrevivencia',
    label: 'Sobrevivência ∞',
    cardTitle: 'Sobrevivência',
    infinite: true,
    emoji: '🔥',
    icon: Flame,
    sub: 'Eliminação até restar 1',
    activeClass:
      'bg-gradient-to-br from-cyan-500/[0.20] via-cyan-500/[0.08] to-slate-950/70 border-cyan-400/70 shadow-[0_8px_22px_rgba(34,211,238,0.18),inset_0_1px_0_rgba(255,255,255,0.14)]',
    iconIdleClass: 'bg-cyan-500/[0.10] border-cyan-400/20 text-cyan-300/85',
    iconActiveClass:
      'bg-cyan-500/25 border-cyan-300/55 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.28)]',
    accentBarClass: 'bg-cyan-300',
    checkClass: 'bg-cyan-300 text-slate-950',
  },
  {
    id: 'corrida_global',
    label: 'Corrida Global ∞',
    cardTitle: 'Corrida Global',
    infinite: true,
    emoji: '⏱️',
    icon: Timer,
    sub: 'Pontos contra o relógio',
    activeClass:
      'bg-gradient-to-br from-sky-500/[0.20] via-sky-500/[0.08] to-slate-950/70 border-sky-400/70 shadow-[0_8px_22px_rgba(56,189,248,0.18),inset_0_1px_0_rgba(255,255,255,0.14)]',
    iconIdleClass: 'bg-sky-500/[0.10] border-sky-400/20 text-sky-300/85',
    iconActiveClass:
      'bg-sky-500/25 border-sky-300/55 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.28)]',
    accentBarClass: 'bg-sky-300',
    checkClass: 'bg-sky-300 text-slate-950',
  },
  {
    id: 'expedicao_cooperativa',
    label: 'Cooperativo',
    cardTitle: 'Cooperativo',
    emoji: '🤝',
    icon: Handshake,
    sub: 'Equipes juntas com chat',
    activeClass:
      'bg-gradient-to-br from-emerald-500/[0.20] via-emerald-500/[0.08] to-slate-950/70 border-emerald-400/70 shadow-[0_8px_22px_rgba(16,185,129,0.18),inset_0_1px_0_rgba(255,255,255,0.14)]',
    iconIdleClass: 'bg-emerald-500/[0.10] border-emerald-400/20 text-emerald-300/85',
    iconActiveClass:
      'bg-emerald-500/25 border-emerald-300/55 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.28)]',
    accentBarClass: 'bg-emerald-400',
    checkClass: 'bg-emerald-400 text-slate-950',
  },
  {
    id: 'interclasses',
    label: 'Interclasses',
    cardTitle: 'Interclasses',
    emoji: '🏆',
    icon: Trophy,
    sub: 'Disputa entre turmas',
    activeClass:
      'bg-gradient-to-br from-amber-500/[0.20] via-amber-500/[0.08] to-slate-950/70 border-amber-400/70 shadow-[0_8px_22px_rgba(245,158,11,0.18),inset_0_1px_0_rgba(255,255,255,0.14)]',
    iconIdleClass: 'bg-amber-500/[0.10] border-amber-400/20 text-amber-300/85',
    iconActiveClass:
      'bg-amber-500/25 border-amber-300/55 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.28)]',
    accentBarClass: 'bg-amber-300',
    checkClass: 'bg-amber-300 text-slate-950',
  },
]

const TEAM_FORMATS: Array<{
  id: GeoTeamFormat
  label: string
  subLabel: string
  size: number | null
}> = [
  { id: '2v2', label: '2×2', subLabel: '4 vagas', size: 2 },
  { id: '3v3', label: '3×3', subLabel: '6 vagas', size: 3 },
  { id: '4v4', label: '4×4', subLabel: '8 vagas', size: 4 },
  { id: '5v5', label: '5×5', subLabel: '10 vagas', size: 5 },
  { id: '6v6', label: '6×6', subLabel: '12 vagas', size: 6 },
  { id: 'ffa', label: 'Livre (FFA)', subLabel: 'Livre', size: null },
]

const RACE_TIME_PRESETS = [120, 180, 300, 420, 600]
const ROUND_PRESETS = [3, 5, 6, 8, 10]
const DURATION_PRESETS = [20, 30, 40, 45, 60, 75, 90, 120]

const ROUND_PACE_TAGS: Record<number, string> = {
  3: 'Expressa',
  5: 'Clássica',
  6: 'Equilibrada',
  8: 'Longa',
  10: 'Maratona',
}

const DURATION_PACE_TAGS: Record<number, string> = {
  20: 'Turbo',
  30: 'Relâmpago',
  40: 'Ágil',
  45: 'Rápido',
  60: 'Padrão',
  75: 'Estratégico',
  90: 'Calmo',
  120: 'Relaxado',
}

let cachedSupportsDisplayTransition: boolean | undefined

function canTransitionDisplay(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (cachedSupportsDisplayTransition !== undefined) return cachedSupportsDisplayTransition
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false
  }
  const probe = document.createElement('div')
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;'
  document.body.appendChild(probe)
  getComputedStyle(probe).display
  probe.style.display = 'none'
  cachedSupportsDisplayTransition = getComputedStyle(probe).display === 'block'
  probe.remove()
  return cachedSupportsDisplayTransition
}

function supportsTopLayerExit(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay()
}

function formatDurationShort(sec: number): string {
  return sec >= 120 ? `${sec / 60}m` : `${sec}s`
}

interface GeoSwitchRowProps {
  icon: React.ReactNode
  iconContainerClass: string
  title: string
  description: string
  checked: boolean
  disabled?: boolean
  onColorClass?: string
  onChange: (checked: boolean) => void
}

const GeoSwitchRow: React.FC<GeoSwitchRowProps> = ({
  icon,
  iconContainerClass,
  title,
  description,
  checked,
  disabled = false,
  onColorClass = 'bg-cyan-400',
  onChange,
}) => {
  const switchId = useId()
  const titleId = useId()
  const descId = useId()

  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-3 min-h-[60px]">
      <div
        onClick={() => {
          if (disabled) return
          playSfx.click()
          onChange(!checked)
        }}
        className={cn(
          'flex items-center gap-3 min-w-0 flex-1 select-none',
          disabled ? 'cursor-not-allowed opacity-65' : 'cursor-pointer'
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors',
            iconContainerClass
          )}
        >
          {icon}
        </span>
        <span className="min-w-0">
          <span id={titleId} className="block text-[13px] font-black text-white leading-tight">
            {title}
          </span>
          <span id={descId} className="block text-[11px] font-medium text-slate-400 leading-snug mt-0.5">
            {description}
          </span>
        </span>
      </div>

      <label
        htmlFor={switchId}
        className={cn(
          'relative inline-flex items-center justify-center min-w-[54px] min-h-[44px] shrink-0 select-none',
          disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
        )}
      >
        <input
          id={switchId}
          type="checkbox"
          role="switch"
          {...({ switch: '' } as any)}
          checked={checked}
          disabled={disabled}
          aria-labelledby={titleId}
          aria-describedby={descId}
          onChange={e => {
            playSfx.click()
            onChange(e.target.checked)
          }}
          className="sr-only peer"
        />
        <span
          aria-hidden="true"
          className={cn(
            'relative w-[52px] h-7 rounded-full transition-colors border peer-focus-visible:outline-2 peer-focus-visible:outline-violet-300 peer-focus-visible:outline-offset-2',
            checked ? cn(onColorClass, 'border-white/25') : 'bg-slate-800/95 border-white/15'
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-200',
              checked ? 'translate-x-[25px]' : 'translate-x-[3px]'
            )}
          />
        </span>
      </label>
    </div>
  )
}

export const GeoCreateRoomDialog: React.FC<GeoCreateRoomDialogProps> = ({
  open,
  initialMode = 'duelo_geografico',
  isStaff = false,
  allowedModes,
  infiniteEnabled = true,
  schoolPowersEnabled = true,
  schoolEventsEnabled = true,
  availablePowers,
  availableEvents,
  creating,
  onClose,
  onSubmit,
}) => {
  const dlgRef = useRef<HTMLDialogElement | null>(null)
  const bodyScrollRef = useRef<HTMLDivElement | null>(null)
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const scopeCardRef = useRef<HTMLDivElement | null>(null)
  const scopeFirstTabRef = useRef<HTMLButtonElement | null>(null)
  const focusScopePendingRef = useRef(false)
  const visionCardRef = useRef<HTMLDivElement | null>(null)
  const visionFirstBtnRef = useRef<HTMLButtonElement | null>(null)
  const focusVisionPendingRef = useRef(false)
  const hasNavigatedStepRef = useRef(false)
  const { withPlayContext } = usePlayContextParams()
  const modeRadioName = useId()
  const roomTitleInputId = useId()
  const roomTitleHelpId = useId()
  const inviteSearchId = useId()
  const inviteHelpId = useId()
  const countrySearchId = useId()
  const teacherThemeId = useId()
  const raceSliderId = useId()
  const roundSelectId = useId()
  const durationSelectId = useId()
  const scopeErrorId = useId()
  const visionErrorId = useId()
  const prefersReducedMotion = Boolean(useReducedMotion())

  const [step, setStep] = useState<CreateWizardStep>(1)
  const [stepDirection, setStepDirection] = useState<1 | -1>(1)
  const [mode, setMode] = useState<GeoModeId>(initialMode)
  const [title, setTitle] = useState('')
  const [roundCount, setRoundCount] = useState(5)
  const [roundDurationSec, setRoundDurationSec] = useState(60)
  const [totalMinutes, setTotalMinutes] = useState(3)
  const [teamFormat, setTeamFormat] = useState<GeoTeamFormat>('2v2')
  const [isPrivate, setIsPrivate] = useState(false)
  const [scopeTab, setScopeTab] = useState<ScopeTab | null>(null)
  const [scopeCountry, setScopeCountry] = useState<string | null>(null)
  const [scopeError, setScopeError] = useState(false)
  const [countrySearch, setCountrySearch] = useState('')
  const [allowedContinents, setAllowedContinents] = useState<GeoContinent[]>([])
  const schoolPowerPool = useMemo<GeoPowerId[]>(() => {
    if (Array.isArray(availablePowers)) {
      return ALL_GEOGUESS_POWER_IDS.filter(id => availablePowers.includes(id))
    }
    return [...ALL_GEOGUESS_POWER_IDS]
  }, [availablePowers])
  const schoolEventPool = useMemo<GeoEventId[]>(() => {
    if (Array.isArray(availableEvents)) {
      return ALL_GEOGUESS_EVENT_IDS.filter(id => availableEvents.includes(id))
    }
    return [...ALL_GEOGUESS_EVENT_IDS]
  }, [availableEvents])
  const powersAvailable = schoolPowersEnabled && schoolPowerPool.length > 0
  const eventsAvailable = schoolEventsEnabled && schoolEventPool.length > 0

  const [powersEnabled, setPowersEnabled] = useState(false)
  const [eventsEnabled, setEventsEnabled] = useState(false)
  const [useInfiniteEngine, setUseInfiniteEngine] = useState<boolean | null>(null)
  const [allowStreetWalk, setAllowStreetWalk] = useState(false)
  const [visionError, setVisionError] = useState(false)
  const requiresVisionSelection = scopeTab !== 'famous' && infiniteEnabled
  const visionSelectionMissing = requiresVisionSelection && useInfiniteEngine === null
  const [teacherThemeLabel, setTeacherThemeLabel] = useState('')
  const [playAsSpectator, setPlayAsSpectator] = useState(false)
  const [studentQuery, setStudentQuery] = useState('')
  const [studentResults, setStudentResults] = useState<Array<{ id: string; nome: string; turma?: string }>>([])
  const [searchingStudents, setSearchingStudents] = useState(false)
  const [invitedPlayerId, setInvitedPlayerId] = useState<string | null>(null)
  const [invitedPlayerName, setInvitedPlayerName] = useState<string | null>(null)
  const [availableTurmas, setAvailableTurmas] = useState<string[]>([])
  const [allowedTurmas, setAllowedTurmas] = useState<string[]>([])

  const countries = useMemo(() => getAvailableCountries(), [])
  const countriesByCode = useMemo(
    () => new Map(countries.map(c => [c.code, c])),
    [countries]
  )

  const hasValidScopeSelection =
    scopeTab === 'world' ||
    scopeTab === 'famous' ||
    (scopeTab === 'continents' && allowedContinents.length > 0) ||
    (scopeTab === 'country' && Boolean(scopeCountry && countriesByCode.has(scopeCountry)))
  const scopeSelectionMissing = !hasValidScopeSelection

  const selectableContinents = useMemo(
    () => ALL_GEO_CONTINENTS.filter(c => c !== 'Antártida'),
    []
  )

  const filteredCountries = useMemo(() => {
    const q = countrySearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
    if (!q) return countries
    return countries.filter(c => {
      const norm = c.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      return norm.includes(q) || c.code.toLowerCase().includes(q)
    })
  }, [countries, countrySearch])

  const applyDefaultsForMode = (m: GeoModeId) => {
    setMode(m)
    if (m === 'duelo_geografico') {
      setRoundCount(5)
      setRoundDurationSec(60)
    } else if (m === 'world_battle') {
      setTeamFormat('2v2')
      setRoundCount(6)
      setRoundDurationSec(60)
    } else if (m === 'sobrevivencia') {
      setRoundDurationSec(60)
    } else if (m === 'corrida_global') {
      setTotalMinutes(3)
    } else {
      setRoundCount(5)
      setRoundDurationSec(60)
    }
  }

  useEffect(() => {
    if (open) {
      setStep(1)
      setStepDirection(1)
      hasNavigatedStepRef.current = false
      setTitle('')
      setIsPrivate(false)
      setScopeTab(null)
      setScopeCountry(null)
      setAllowedContinents([])
      setScopeError(false)
      focusScopePendingRef.current = false
      setUseInfiniteEngine(null)
      setAllowStreetWalk(false)
      setVisionError(false)
      focusVisionPendingRef.current = false
      setTeacherThemeLabel('')
      setInvitedPlayerId(null)
      setInvitedPlayerName(null)
      setStudentQuery('')
      setStudentResults([])
      setCountrySearch('')
      setAllowedTurmas([])
      setPowersEnabled(false)
      setEventsEnabled(false)
      applyDefaultsForMode(initialMode)
    }
  }, [initialMode, open, infiniteEnabled])

  useEffect(() => {
    if ((focusVisionPendingRef.current || focusScopePendingRef.current) && step === 2) return
    bodyScrollRef.current?.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    })
    if (!hasNavigatedStepRef.current) return
    const raf = window.requestAnimationFrame(() => {
      stepHeadingRef.current?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(raf)
  }, [step, prefersReducedMotion])

  useEffect(() => {
    if (hasValidScopeSelection) setScopeError(false)
  }, [hasValidScopeSelection])

  useEffect(() => {
    if (!infiniteEnabled) {
      setUseInfiniteEngine(false)
      setVisionError(false)
    }
  }, [infiniteEnabled])

  useEffect(() => {
    if (!requiresVisionSelection) setVisionError(false)
  }, [requiresVisionSelection])

  useEffect(() => {
    if (!schoolPowersEnabled) setPowersEnabled(false)
  }, [schoolPowersEnabled])

  useEffect(() => {
    if (!schoolEventsEnabled) setEventsEnabled(false)
  }, [schoolEventsEnabled])

  const isDuel = mode === 'duelo_geografico'
  const isWorldBattle = mode === 'world_battle'
  const isSurvival = mode === 'sobrevivencia'
  const isGlobalRace = mode === 'corrida_global'
  const isInterclasses = mode === 'interclasses'
  const isCoop = mode === 'expedicao_cooperativa'
  const effectivePrivate = isPrivate || (isDuel && Boolean(invitedPlayerId))
  const selectedTeamMeta = TEAM_FORMATS.find(f => f.id === teamFormat) || TEAM_FORMATS[0]
  const humanFormatBadge = isDuel
    ? '1×1'
    : isWorldBattle
      ? selectedTeamMeta.id === 'ffa'
        ? 'FFA'
        : selectedTeamMeta.label
      : isSurvival || isGlobalRace
        ? 'Humanos ∞'
        : 'Equipes'

  const promptScopeSelection = () => {
    setScopeError(true)
    if (step !== 2) {
      focusScopePendingRef.current = true
      hasNavigatedStepRef.current = true
      setStepDirection(2 > step ? 1 : -1)
      setStep(2)
      return
    }
    window.requestAnimationFrame(() => {
      scopeCardRef.current?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      })
      scopeFirstTabRef.current?.focus({ preventScroll: true })
    })
  }

  const promptVisionSelection = () => {
    setVisionError(true)
    if (step !== 2) {
      focusVisionPendingRef.current = true
      hasNavigatedStepRef.current = true
      setStepDirection(2 > step ? 1 : -1)
      setStep(2)
      return
    }
    window.requestAnimationFrame(() => {
      visionCardRef.current?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      })
      visionFirstBtnRef.current?.focus({ preventScroll: true })
    })
  }

  const handleStepChange = (nextStep: CreateWizardStep) => {
    if (nextStep === step) return
    if (nextStep > 2 && scopeSelectionMissing) {
      playSfx.click()
      promptScopeSelection()
      return
    }
    if (nextStep > 2 && visionSelectionMissing) {
      playSfx.click()
      promptVisionSelection()
      return
    }
    playSfx.click()
    hasNavigatedStepRef.current = true
    setStepDirection(nextStep > step ? 1 : -1)
    setStep(nextStep)
  }

  useEffect(() => {
    if (!open || mode !== 'interclasses') return
    let cancelled = false
    apiFetch(withPlayContext('/api/impacto-play/snake/turmas'))
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (cancelled || !json) return
        const list = Array.isArray(json.turmas)
          ? json.turmas
              .map((t: any) => (typeof t === 'string' ? t : t?.turma || t?.nome || ''))
              .filter(Boolean)
          : []
        setAvailableTurmas(list)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open, mode, withPlayContext])

  useEffect(() => {
    if (!open || mode !== 'duelo_geografico') return
    const q = studentQuery.trim()
    if (q.length < 2) {
      setStudentResults([])
      return
    }
    const timer = setTimeout(async () => {
      setSearchingStudents(true)
      try {
        const res = await apiFetch(
          withPlayContext(`/api/impacto-play/snake/students?search=${encodeURIComponent(q)}`)
        )
        if (res.ok) {
          const json = await res.json()
          const rows = Array.isArray(json.students) ? json.students : Array.isArray(json) ? json : []
          setStudentResults(
            rows
              .slice(0, 6)
              .map((s: any) => ({
                id: String(s.player_id || s.id || ''),
                nome: String(s.display_name || s.nome || 'Colega'),
                turma: String(s.turma || ''),
              }))
              .filter((s: any) => s.id)
          )
        }
      } catch {
      } finally {
        setSearchingStudents(false)
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [open, mode, studentQuery, withPlayContext])

  // Native top-layer showModal / animated close fallback (Firefox & Safari)
  useEffect(() => {
    const dlg = dlgRef.current
    if (!dlg) return

    let cancelled = false

    const closeAnimated = async () => {
      if (!dlg.open) return
      if (!supportsTopLayerExit()) {
        dlg.setAttribute('data-closing', '')
        const animations = dlg.getAnimations({ subtree: true })
        if (animations.length > 0) {
          await Promise.race([
            Promise.allSettled(animations.map(a => a.finished)),
            new Promise<void>(resolve => setTimeout(resolve, 300)),
          ])
        }
        if (cancelled || !dlg.hasAttribute('data-closing')) return
        dlg.removeAttribute('data-closing')
      }
      if (dlg.open) dlg.close()
    }

    if (open) {
      dlg.removeAttribute('data-closing')
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      void closeAnimated()
    }

    return () => {
      cancelled = true
    }
  }, [open])

  // Light-dismiss pointer fallback for Safari
  useEffect(() => {
    const dlg = dlgRef.current
    if (!dlg || typeof window === 'undefined') return
    if ('closedBy' in HTMLDialogElement.prototype) return
    const outside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    let pressedOutside = false
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e)
    }
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e) && dlg.open) onClose()
    }
    dlg.addEventListener('pointerdown', onDown)
    dlg.addEventListener('pointerup', onUp)
    return () => {
      dlg.removeEventListener('pointerdown', onDown)
      dlg.removeEventListener('pointerup', onUp)
    }
  }, [onClose])

  const handleScopeTabChange = (nextTab: ScopeTab) => {
    playSfx.click()
    setScopeTab(nextTab)
    setScopeError(false)
    if (nextTab === 'world' || nextTab === 'famous') {
      setScopeCountry(null)
      setAllowedContinents([])
    } else if (nextTab === 'continents') {
      setScopeCountry(null)
    } else if (nextTab === 'country') {
      setAllowedContinents([])
    }
  }

  const toggleContinent = (c: GeoContinent) => {
    playSfx.click()
    setScopeCountry(null)
    setScopeError(false)
    setAllowedContinents(prev => (prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c]))
  }

  const handleSubmit = () => {
    if (scopeSelectionMissing) {
      playSfx.click()
      promptScopeSelection()
      return
    }
    if (visionSelectionMissing) {
      playSfx.click()
      promptVisionSelection()
      return
    }
    const countryMeta = scopeCountry ? countriesByCode.get(scopeCountry) || null : null
    const multiContinentLabel =
      allowedContinents.length > 1
        ? `${allowedContinents.length} continentes: ${allowedContinents.slice(0, 3).join(', ')}${allowedContinents.length > 3 ? '…' : ''}`
        : ''
    const isFamousScope = scopeTab === 'famous'
    const geoScope: GeoScopeSelection | null = isFamousScope
      ? { type: 'famous', value: 'famous', label: 'Lugares Famosos' }
      : countryMeta
        ? { type: 'country', value: countryMeta.code, label: countryMeta.name, countryCode: countryMeta.code }
        : allowedContinents.length === 1
          ? { type: 'continent', value: allowedContinents[0], label: allowedContinents[0] }
          : allowedContinents.length > 1
            ? { type: 'world', value: 'world', label: multiContinentLabel }
            : { type: 'world', value: 'world', label: 'Todo o Mundo' }

    const effectivePowers = powersEnabled && powersAvailable
    const effectiveEvents = !isGlobalRace && eventsEnabled && eventsAvailable
    const effectiveInfinite = !isFamousScope && useInfiniteEngine === true && infiniteEnabled

    onSubmit({
      mode,
      title,
      roundCount: isGlobalRace ? 12 : isSurvival ? 6 : roundCount,
      roundDurationSec: isGlobalRace ? totalMinutes * 60 : roundDurationSec,
      isPrivate: effectivePrivate,
      allowBots: false,
      botCount: 0,
      botDifficulty: 'medium',
      segment: 'all',
      allowedContinents: isFamousScope ? [] : allowedContinents,
      geoScope,
      powersEnabled: effectivePowers,
      eventsEnabled: effectiveEvents,
      isLobbyRoom: true,
      playAsSpectator: isStaff ? playAsSpectator : false,
      teacherThemeLabel,
      invitedPlayerId: isDuel ? invitedPlayerId : null,
      invitedPlayerName: isDuel ? invitedPlayerName : null,
      allowedTurmas: isInterclasses && allowedTurmas.length > 0 ? allowedTurmas : undefined,
      useInfiniteEngine: effectiveInfinite,
      allowStreetWalk: effectiveInfinite,
      teamFormat: isDuel ? '1v1' : isWorldBattle ? teamFormat : isSurvival || isGlobalRace ? 'ffa' : null,
      teamSize: isWorldBattle ? selectedTeamMeta.size : null,
      openHumanCapacity: isSurvival || isGlobalRace,
      unlimitedRounds: isSurvival || isGlobalRace,
      totalTimeSec: isGlobalRace ? totalMinutes * 60 : null,
      noRoundTimer: isGlobalRace,
    })
  }

  const allowedSet = new Set(allowedModes)
  const visibleCards = MULTIPLAYER_CARD_MODES.filter(c => isStaff || allowedSet.has(c.id))
  const activeModeCard =
    visibleCards.find(c => c.id === mode) ||
    MULTIPLAYER_CARD_MODES.find(c => c.id === mode) ||
    MULTIPLAYER_CARD_MODES[0]

  const selectedCountryMeta = scopeCountry ? countriesByCode.get(scopeCountry) || null : null
  const scopeSummaryEmoji =
    scopeTab === 'famous'
      ? '🏛️'
      : selectedCountryMeta
        ? selectedCountryMeta.flag
        : allowedContinents.length === 1
          ? CONTINENT_META[allowedContinents[0]]?.emoji || '🧭'
          : allowedContinents.length > 1
            ? '🧭'
            : '🌍'
  const scopeSummaryText =
    scopeTab === 'famous'
      ? 'Lugares Famosos'
      : selectedCountryMeta
        ? selectedCountryMeta.name
        : allowedContinents.length === 1
          ? allowedContinents[0]
          : allowedContinents.length > 1
            ? `${allowedContinents.length} continentes: ${allowedContinents.map(c => CONTINENT_META[c]?.short || c).join(', ')}`
            : 'Todo o Mundo'
  const scopeSummaryLabel = scopeSelectionMissing
    ? 'Escolha um território'
    : scopeTab === 'famous'
      ? '🏛️ Lugares Famosos'
      : selectedCountryMeta
        ? `${selectedCountryMeta.flag} ${selectedCountryMeta.name}`
        : allowedContinents.length === 1
          ? `${CONTINENT_META[allowedContinents[0]]?.emoji || '🧭'} ${CONTINENT_META[allowedContinents[0]]?.short || allowedContinents[0]}`
          : allowedContinents.length > 1
            ? `🧭 ${allowedContinents.length} continentes`
            : '🌍 Mundo'

  const activeStepMeta = CREATE_WIZARD_STEPS.find(s => s.id === step) || CREATE_WIZARD_STEPS[0]
  const progressPct = (step / 4) * 100
  const hasAnyExtras = powersAvailable || (!isGlobalRace && eventsAvailable)

  const motionSpring = prefersReducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 460, damping: 36, mass: 0.85 }

  return (
    <dialog
      ref={dlgRef}
      aria-labelledby="geo-create-room-title"
      {...({ closedby: 'any' } as any)}
      onClose={() => {
        if (open) onClose()
      }}
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      className="geo-create-dialog"
    >
      <div className="relative flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92dvh] rounded-none sm:rounded-[2rem] bg-[#050c1a]/98 sm:bg-[#050c1a]/95 border-0 sm:border border-violet-400/30 text-white shadow-[0_32px_90px_rgba(2,6,23,0.92),0_0_54px_rgba(139,92,246,0.18)] overflow-hidden">
        {/* Ambient Decorative Layers */}
        <div
          aria-hidden="true"
          className="hidden sm:block pointer-events-none h-[3px] w-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 shrink-0"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none play-arena-grid-bg absolute inset-0 opacity-[0.12]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 w-72 h-72 rounded-full bg-violet-500/18 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 w-72 h-72 rounded-full bg-cyan-500/15 blur-3xl"
        />

        {/* Header + 4-Step Visual Stepper */}
        <header
          className="geo-modal-header relative z-10 px-4 sm:px-6 pt-3 pb-3 sm:pt-4 border-b border-white/[0.08] space-y-3 bg-gradient-to-r from-violet-950/45 via-transparent to-cyan-950/30 shrink-0"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/40 text-[10px] font-black uppercase tracking-wider text-violet-200">
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="geo-solo-beacon-ping absolute inline-flex h-full w-full rounded-full bg-violet-300 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-400" />
                </span>
                <Users size={11} className="shrink-0" aria-hidden="true" />
                <span>{isStaff ? 'Professor • Expedição da Turma' : 'Multiplayer • Lobby com PIN'}</span>
              </div>

              <h2
                id="geo-create-room-title"
                className="text-lg sm:text-[1.4rem] font-black text-white play-display tracking-tight leading-tight [text-wrap:balance]"
              >
                {isStaff ? (
                  <>
                    Criar Expedição da{' '}
                    <span className="bg-gradient-to-r from-violet-300 via-fuchsia-200 to-cyan-300 bg-clip-text text-transparent">
                      Turma
                    </span>
                  </>
                ) : (
                  <>
                    Criar Sala{' '}
                    <span className="bg-gradient-to-r from-violet-300 via-fuchsia-200 to-cyan-300 bg-clip-text text-transparent">
                      Multiplayer
                    </span>
                  </>
                )}
              </h2>

              <p className="text-[11px] sm:text-xs text-slate-300/90 font-medium leading-snug">
                {activeStepMeta.subtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-9 sm:h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 sm:border-white/10 text-slate-200 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-violet-300"
            >
              <X size={18} className="sm:w-4 sm:h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Interactive 4-Step Navigation */}
          <nav aria-label="Passos de criação da sala" className="space-y-1.5">
            <ol className="grid grid-cols-4 gap-1 sm:gap-1.5 p-1 rounded-2xl bg-slate-950/80 border border-white/10 list-none m-0">
              {CREATE_WIZARD_STEPS.map(s => {
                const isActive = step === s.id
                const isDone = s.id < step
                return (
                  <li key={s.id} className="min-w-0">
                    <button
                      type="button"
                      aria-current={isActive ? 'step' : undefined}
                      onClick={() => handleStepChange(s.id)}
                      className={cn(
                        'relative z-10 w-full px-1.5 sm:px-2 py-2 min-h-[38px] rounded-xl text-[10.5px] sm:text-xs font-black inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-violet-300',
                        isActive
                          ? 'text-white'
                          : isDone
                            ? 'text-emerald-200 hover:text-white'
                            : 'text-slate-400 hover:text-slate-200'
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="geo-create-step-pill"
                          transition={motionSpring}
                          aria-hidden="true"
                          className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-violet-500/35 via-fuchsia-500/28 to-cyan-500/28 border border-violet-300/60 shadow-[0_0_20px_rgba(139,92,246,0.24)]"
                        />
                      )}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-[18px] h-[18px] sm:w-5 sm:h-5 rounded-full text-[9.5px] sm:text-[10px] font-black inline-flex items-center justify-center shrink-0 border tabular-nums',
                          isActive
                            ? 'bg-violet-400/30 border-violet-200/70 text-white'
                            : isDone
                              ? 'bg-emerald-500/25 border-emerald-400/55 text-emerald-200'
                              : 'bg-white/[0.06] border-white/12 text-slate-400'
                        )}
                      >
                        {isDone ? <Check size={11} strokeWidth={3} /> : s.id}
                      </span>
                      <span className="sm:hidden truncate">{s.shortLabel}</span>
                      <span className="hidden sm:inline truncate">{s.label}</span>
                    </button>
                  </li>
                )
              })}
            </ol>

            <div
              role="progressbar"
              aria-valuenow={step}
              aria-valuemin={1}
              aria-valuemax={4}
              aria-label="Progresso da criação da sala"
              className="h-1 rounded-full bg-white/[0.07] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 transition-[width] duration-300 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </nav>
        </header>

        {/* Single Scrollable Step Body */}
        <div
          ref={bodyScrollRef}
          className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain geo-create-scroll px-4 sm:px-6 py-4"
        >
          <AnimatePresence mode="wait" initial={false}>
            {/* STEP 1: MODO & SALA */}
            {step === 1 && (
              <motion.section
                key="wizard-step-1"
                aria-label="Passo 1: Modo e sala"
                initial={prefersReducedMotion ? false : { opacity: 0, x: stepDirection * 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: stepDirection * -14 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-violet-500/20 border border-violet-400/45 text-[10px] font-black text-violet-200 inline-flex items-center justify-center tabular-nums shrink-0">
                      1
                    </span>
                    <h3
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="text-xs font-black uppercase tracking-wider text-slate-100 focus:outline-none truncate"
                    >
                      Como vocês vão jogar?
                    </h3>
                  </div>
                  <span className="text-[10.5px] font-bold text-slate-400 shrink-0 hidden sm:inline">
                    Toque no modo favorito
                  </span>
                </div>

                {/* Mode Selector Cards */}
                <fieldset className="border-0 p-0 m-0">
                  <legend className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
                    Modo de Jogo
                  </legend>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2">
                    {visibleCards.map(card => {
                      const active = mode === card.id
                      const Icon = card.icon
                      return (
                        <label
                          key={card.id}
                          className={cn(
                            'group relative overflow-hidden rounded-xl sm:rounded-2xl pl-2.5 pr-2 py-2 sm:px-3 sm:py-2.5 border transition-[background-color,border-color,box-shadow,transform] duration-200 cursor-pointer flex items-center gap-2 sm:gap-2.5 min-h-[54px] sm:min-h-[62px] select-none active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-violet-300 has-[:focus-visible]:outline-offset-2',
                            active
                              ? card.activeClass
                              : 'bg-slate-900/55 border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] hover:bg-slate-800/75 hover:border-white/[0.18]'
                          )}
                        >
                          <input
                            type="radio"
                            name={modeRadioName}
                            value={card.id}
                            checked={active}
                            onChange={() => {
                              playSfx.click()
                              applyDefaultsForMode(card.id)
                            }}
                            className="sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={cn(
                              'absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full transition-opacity duration-200 motion-reduce:transition-none',
                              card.accentBarClass,
                              active ? 'opacity-100' : 'opacity-0'
                            )}
                          />
                          <span
                            aria-hidden="true"
                            className={cn(
                              'w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border flex items-center justify-center shrink-0 transition-[background-color,border-color,color,box-shadow] duration-200 motion-reduce:transition-none',
                              active
                                ? card.iconActiveClass
                                : cn(card.iconIdleClass, 'group-hover:border-white/20')
                            )}
                          >
                            <Icon size={16} strokeWidth={2.25} className="sm:w-[18px] sm:h-[18px]" />
                          </span>
                          <span className="min-w-0 flex-1 block">
                            <span
                              className={cn(
                                'block pr-4 sm:pr-4.5 text-[11.5px] sm:text-xs font-extrabold leading-tight tracking-tight [overflow-wrap:break-word]',
                                active ? 'text-white' : 'text-slate-100'
                              )}
                            >
                              {card.cardTitle}
                              {card.infinite && (
                                <span
                                  aria-label="infinito"
                                  className={cn(
                                    'inline-flex items-center justify-center align-middle ml-1 px-1 py-px rounded text-[9px] font-black leading-none border',
                                    active
                                      ? 'bg-white/15 border-white/30 text-white'
                                      : 'bg-white/[0.06] border-white/12 text-slate-300'
                                  )}
                                >
                                  ∞
                                </span>
                              )}
                            </span>
                            <span
                              className={cn(
                                'block text-[10px] sm:text-[11px] font-medium leading-[1.25] mt-0.5 [overflow-wrap:break-word]',
                                active ? 'text-slate-200/90' : 'text-slate-400'
                              )}
                            >
                              {card.sub}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'absolute top-1.5 right-1.5 sm:top-2 sm:right-2 w-4 h-4 sm:w-[18px] sm:h-[18px] rounded-full inline-flex items-center justify-center transition-[opacity,transform] duration-200 motion-reduce:transition-none',
                              card.checkClass,
                              active
                                ? 'opacity-100 scale-100 shadow-sm'
                                : 'opacity-0 scale-75 pointer-events-none'
                            )}
                          >
                            <Check size={10} strokeWidth={3.25} />
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </fieldset>

                {/* Contextual Block per Mode */}
                {isWorldBattle && (
                  <div className="rounded-2xl bg-violet-950/30 border border-violet-400/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-violet-100">
                        Tamanho dos Times (X×X)
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/35 text-[10px] font-black text-violet-200 tabular-nums">
                        {selectedTeamMeta.size
                          ? `${selectedTeamMeta.size * 2} jogadores`
                          : 'Todos contra todos'}
                      </span>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Tamanho dos times"
                      className="grid grid-cols-3 gap-1.5"
                    >
                      {TEAM_FORMATS.map(fmt => {
                        const active = teamFormat === fmt.id
                        return (
                          <button
                            key={fmt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              playSfx.click()
                              setTeamFormat(fmt.id)
                            }}
                            className={cn(
                              'min-h-[44px] px-2.5 py-2 rounded-xl border cursor-pointer transition flex flex-col items-center justify-center leading-tight focus-visible:outline-2 focus-visible:outline-violet-300',
                              active
                                ? 'bg-violet-500/35 border-violet-300 text-white shadow'
                                : 'bg-white/[0.05] border-white/10 text-slate-200 hover:bg-white/10'
                            )}
                          >
                            <span className="text-xs font-black">{fmt.label}</span>
                            <span
                              className={cn(
                                'text-[9.5px] font-bold mt-0.5',
                                active ? 'text-violet-100' : 'text-slate-400'
                              )}
                            >
                              {fmt.subLabel}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {isDuel && (
                  <div className="rounded-2xl bg-cyan-950/30 border border-cyan-400/25 p-3.5 space-y-2.5">
                    <div className="space-y-0.5">
                      <label htmlFor={inviteSearchId} className="text-xs font-black text-cyan-200 block">
                        Convidar um Colega{' '}
                        <span className="font-semibold text-cyan-200/70">(opcional)</span>
                      </label>
                      <p id={inviteHelpId} className="text-[11px] font-medium text-slate-400">
                        Se deixar vazio, qualquer colega entra com o PIN.
                      </p>
                    </div>
                    {invitedPlayerId ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-cyan-500/20 border border-cyan-400/45 px-3 py-2.5 min-h-[44px] text-xs">
                        <span className="font-black text-cyan-100 truncate">⚔️ {invitedPlayerName}</span>
                        <button
                          type="button"
                          onClick={() => {
                            playSfx.click()
                            setInvitedPlayerId(null)
                            setInvitedPlayerName(null)
                          }}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-black/25 hover:bg-black/40 text-cyan-100 hover:text-white font-bold cursor-pointer"
                        >
                          Remover
                        </button>
                      </div>
                    ) : (
                      <search>
                        <div className="relative">
                          <Search
                            size={15}
                            aria-hidden="true"
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                          />
                          <input
                            id={inviteSearchId}
                            type="search"
                            value={studentQuery}
                            aria-describedby={inviteHelpId}
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            enterKeyHint="search"
                            onChange={e => setStudentQuery(e.target.value)}
                            placeholder="Buscar colega pelo nome..."
                            className="w-full rounded-xl pl-9 pr-9 py-2.5 min-h-[44px] text-base sm:text-sm"
                          />
                          {searchingStudents && (
                            <Loader2
                              size={15}
                              aria-hidden="true"
                              className="animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-cyan-300"
                            />
                          )}
                        </div>
                      </search>
                    )}
                    {!invitedPlayerId && studentResults.length > 0 && (
                      <div className="space-y-1 max-h-40 overflow-y-auto geo-create-scroll">
                        {studentResults.map(s => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              playSfx.click()
                              setInvitedPlayerId(s.id)
                              setInvitedPlayerName(s.nome)
                              setStudentQuery('')
                              setStudentResults([])
                            }}
                            className="w-full text-left px-3 py-2 min-h-[44px] rounded-xl bg-white/[0.05] hover:bg-cyan-500/20 border border-transparent hover:border-cyan-400/35 text-xs flex items-center justify-between gap-2 cursor-pointer transition"
                          >
                            <span className="font-bold text-white truncate">{s.nome}</span>
                            <span className="text-[10px] font-bold text-slate-400 shrink-0">{s.turma}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {isInterclasses && (
                  <div className="rounded-2xl bg-amber-950/25 border border-amber-400/25 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-amber-200">
                        Turmas Participantes{' '}
                        <span className="font-semibold text-amber-200/70">(opcional)</span>
                      </span>
                      {allowedTurmas.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            playSfx.click()
                            setAllowedTurmas([])
                          }}
                          className="text-[11px] font-black text-amber-300 hover:text-amber-100 cursor-pointer"
                        >
                          Limpar ({allowedTurmas.length})
                        </button>
                      )}
                    </div>
                    {availableTurmas.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        Todas as turmas poderão entrar com o PIN.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto geo-create-scroll">
                        {availableTurmas.map(t => {
                          const active = allowedTurmas.includes(t)
                          return (
                            <button
                              key={t}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                playSfx.click()
                                setAllowedTurmas(prev =>
                                  prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]
                                )
                              }}
                              className={cn(
                                'min-h-[40px] px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition',
                                active
                                  ? 'bg-amber-500/28 border-amber-300/70 text-amber-100'
                                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                              )}
                            >
                              {t}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {(isSurvival || isGlobalRace || isCoop) && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-slate-900/70 border border-white/[0.08] px-3 py-2.5 text-[11px] font-bold">
                    {isSurvival && (
                      <>
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/18 border border-sky-400/40 text-sky-100 inline-flex items-center gap-1">
                          <InfinityIcon size={12} aria-hidden="true" /> Sem limite de jogadores
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/18 border border-rose-400/40 text-rose-100 inline-flex items-center gap-1">
                          <InfinityIcon size={12} aria-hidden="true" /> Rodadas até restar 1 vencedor
                        </span>
                      </>
                    )}
                    {isGlobalRace && (
                      <>
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/18 border border-sky-400/40 text-sky-100 inline-flex items-center gap-1">
                          <InfinityIcon size={12} aria-hidden="true" /> Sem limite de jogadores
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/18 border border-amber-400/40 text-amber-100 inline-flex items-center gap-1">
                          <Clock size={12} aria-hidden="true" /> Faça pontos até o tempo acabar
                        </span>
                      </>
                    )}
                    {isCoop && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/40 text-emerald-100 inline-flex items-center gap-1">
                        🤝 Jogue em equipe e converse pelo chat da sala
                      </span>
                    )}
                  </div>
                )}

                {/* Privacy Toggle */}
                <div className="space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    Quem pode entrar?
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Quem pode entrar na sala"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!effectivePrivate}
                      disabled={Boolean(invitedPlayerId)}
                      onClick={() => {
                        playSfx.click()
                        setIsPrivate(false)
                      }}
                      className={cn(
                        'rounded-2xl p-3 border text-left transition cursor-pointer flex items-center gap-3 min-h-[62px] focus-visible:outline-2 focus-visible:outline-emerald-300',
                        !effectivePrivate
                          ? 'bg-emerald-500/16 border-emerald-400/65 text-emerald-50 shadow-[0_0_20px_rgba(16,185,129,0.14)]'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:border-white/20 disabled:opacity-50 disabled:cursor-not-allowed'
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0',
                          !effectivePrivate
                            ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                            : 'bg-white/[0.05] border-white/10 text-slate-400'
                        )}
                      >
                        <Globe size={17} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-black leading-tight">Sala Pública</span>
                        <span className="block text-[10.5px] opacity-80 leading-snug mt-0.5">
                          Aparece no lobby e aceita PIN
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0',
                          !effectivePrivate
                            ? 'bg-emerald-400 text-slate-950'
                            : 'border border-white/20'
                        )}
                      >
                        {!effectivePrivate && <Check size={11} strokeWidth={3} />}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={effectivePrivate}
                      onClick={() => {
                        playSfx.click()
                        setIsPrivate(true)
                      }}
                      className={cn(
                        'rounded-2xl p-3 border text-left transition cursor-pointer flex items-center gap-3 min-h-[62px] focus-visible:outline-2 focus-visible:outline-amber-300',
                        effectivePrivate
                          ? 'bg-amber-500/16 border-amber-400/65 text-amber-50 shadow-[0_0_20px_rgba(245,158,11,0.14)]'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:border-white/20'
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0',
                          effectivePrivate
                            ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                            : 'bg-white/[0.05] border-white/10 text-slate-400'
                        )}
                      >
                        <Lock size={17} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-black leading-tight">Sala Privada</span>
                        <span className="block text-[10.5px] opacity-80 leading-snug mt-0.5">
                          {invitedPlayerId ? 'Ativada pelo convite 1×1' : 'Só entra quem tiver o PIN'}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0',
                          effectivePrivate
                            ? 'bg-amber-400 text-slate-950'
                            : 'border border-white/20'
                        )}
                      >
                        {effectivePrivate && <Check size={11} strokeWidth={3} />}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Room Title (Optional) */}
                <div className="space-y-1.5">
                  <label
                    htmlFor={roomTitleInputId}
                    className="text-[10px] font-black uppercase tracking-wider text-slate-400 block"
                  >
                    Nome da Sala{' '}
                    <span className="font-semibold normal-case tracking-normal text-slate-500">
                      (Opcional)
                    </span>
                  </label>
                  <div className="relative">
                    <input
                      id={roomTitleInputId}
                      type="text"
                      maxLength={60}
                      enterKeyHint="next"
                      aria-describedby={roomTitleHelpId}
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      placeholder={
                        isDuel
                          ? 'Ex: Duelo Relâmpago 1×1'
                          : isWorldBattle
                            ? `Ex: Arena ${teamFormat.replace('v', '×')} da Turma`
                            : isSurvival
                              ? 'Ex: Sobrevivência Aberta'
                              : isGlobalRace
                                ? `Ex: Corrida Global ${totalMinutes} min`
                                : 'Ex: Expedição de Geografia'
                      }
                      className="w-full rounded-xl pl-3.5 pr-10 py-2.5 min-h-[44px] text-base sm:text-sm"
                    />
                    {title && (
                      <button
                        type="button"
                        onClick={() => setTitle('')}
                        aria-label="Limpar nome da sala"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <p id={roomTitleHelpId} className="text-[10.5px] font-medium text-slate-500">
                    Se deixar vazio, criamos um nome automático.
                  </p>
                </div>

                {/* Contextual: Teacher Theme & Participation Mode */}
                {isStaff && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-amber-200 block">
                        Sua Participação (Modo Colaborador)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          aria-pressed={!playAsSpectator}
                          onClick={() => {
                            playSfx.click()
                            setPlayAsSpectator(false)
                          }}
                          className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                            !playAsSpectator
                              ? 'bg-emerald-500/18 border-emerald-400/55 text-emerald-100'
                              : 'bg-white/[0.04] border-white/12 text-slate-300 hover:bg-white/[0.08]'
                          }`}
                        >
                          <div className="text-xs font-black">🎮 Jogar na Sala</div>
                          <div className="text-[10.5px] opacity-80">Ganha moedas • Sem XP / Ranking</div>
                        </button>
                        <button
                          type="button"
                          aria-pressed={playAsSpectator}
                          onClick={() => {
                            playSfx.click()
                            setPlayAsSpectator(true)
                          }}
                          className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                            playAsSpectator
                              ? 'bg-amber-500/18 border-amber-400/55 text-amber-100'
                              : 'bg-white/[0.04] border-white/12 text-slate-300 hover:bg-white/[0.08]'
                          }`}
                        >
                          <div className="text-xs font-black">📺 Apenas Telão</div>
                          <div className="text-[10.5px] opacity-80">Espectador e controlador da sala</div>
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor={teacherThemeId} className="text-xs font-bold text-cyan-300 block">
                        Tema da Aula (exibido aos alunos)
                      </label>
                      <input
                        id={teacherThemeId}
                        type="text"
                        enterKeyHint="next"
                        value={teacherThemeLabel}
                        onChange={e => setTeacherThemeLabel(e.target.value)}
                        placeholder="Ex: Biomas Mundiais e Climas"
                        className="w-full rounded-xl px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm"
                      />
                    </div>
                  </div>
                )}
              </motion.section>
            )}

            {/* STEP 2: MAPA & VISÃO */}
            {step === 2 && (
              <motion.section
                key="wizard-step-2"
                aria-label="Passo 2: Mapa e visão"
                initial={prefersReducedMotion ? false : { opacity: 0, x: stepDirection * 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: stepDirection * -14 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-cyan-500/20 border border-cyan-400/45 text-[10px] font-black text-cyan-200 inline-flex items-center justify-center tabular-nums shrink-0">
                      2
                    </span>
                    <h3
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="text-xs font-black uppercase tracking-wider text-slate-100 focus:outline-none truncate"
                    >
                      Onde a partida vai acontecer?
                    </h3>
                  </div>
                  <span className="text-[10.5px] font-black text-cyan-200 truncate max-w-[160px] shrink-0">
                    {scopeSummaryLabel}
                  </span>
                </div>

                {/* Card: Território & Destinos */}
                <div
                  ref={scopeCardRef}
                  className={cn(
                    'rounded-2xl border p-3.5 space-y-3 transition-colors',
                    scopeError
                      ? 'bg-rose-950/20 border-rose-400/70 ring-2 ring-rose-400/25'
                      : 'bg-slate-900/70 border-white/10'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Território & Destinos
                    </span>
                    {scopeSelectionMissing ? (
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full border text-[9.5px] font-black uppercase tracking-wide shrink-0',
                          scopeError
                            ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                            : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                        )}
                      >
                        Obrigatório
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-emerald-500/15 border-emerald-400/35 text-emerald-200 text-[9.5px] font-black uppercase tracking-wide shrink-0">
                        <Check size={10} strokeWidth={3} aria-hidden="true" />
                        <span>Selecionado</span>
                      </span>
                    )}
                  </div>

                  {/* Animated Scope Tabs */}
                  <div
                    role="tablist"
                    aria-label="Recorte geográfico"
                    aria-invalid={scopeError ? 'true' : 'false'}
                    aria-describedby={scopeError ? scopeErrorId : undefined}
                    className="grid grid-cols-2 sm:grid-cols-4 p-1 rounded-xl bg-slate-950/85 border border-white/10 gap-1"
                  >
                    {(
                      [
                        { id: 'world', label: 'Planeta', icon: <Globe size={13} aria-hidden="true" /> },
                        { id: 'famous', label: 'Famosos', icon: <Landmark size={13} aria-hidden="true" /> },
                        { id: 'continents', label: 'Continentes', icon: <Compass size={13} aria-hidden="true" /> },
                        { id: 'country', label: 'País', icon: <Flag size={13} aria-hidden="true" /> },
                      ] as Array<{ id: ScopeTab; label: string; icon: React.ReactNode }>
                    ).map((t, idx) => {
                      const active = scopeTab === t.id
                      return (
                        <button
                          key={t.id}
                          ref={
                            idx === 0
                              ? el => {
                                  scopeFirstTabRef.current = el
                                  if (el && focusScopePendingRef.current) {
                                    focusScopePendingRef.current = false
                                    scopeCardRef.current?.scrollIntoView({
                                      behavior: prefersReducedMotion ? 'auto' : 'smooth',
                                      block: 'center',
                                    })
                                    el.focus({ preventScroll: true })
                                  }
                                }
                              : undefined
                          }
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleScopeTabChange(t.id)}
                          className={cn(
                            'relative z-10 min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300',
                            active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="geo-create-scope-pill"
                              transition={motionSpring}
                              aria-hidden="true"
                              className="absolute inset-0 -z-10 rounded-lg bg-gradient-to-r from-cyan-500/32 to-emerald-500/25 border border-cyan-400/60 shadow-[0_0_18px_rgba(34,211,238,0.18)]"
                            />
                          )}
                          <span className={active ? 'text-cyan-200' : 'text-slate-400'}>{t.icon}</span>
                          <span className="truncate">{t.label}</span>
                        </button>
                      )
                    })}
                  </div>

                  <AnimatePresence mode="wait" initial={false}>
                    {scopeTab === null && (
                      <motion.div
                        key="scope-empty"
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: prefersReducedMotion ? 0.08 : 0.16 }}
                        className="rounded-xl bg-slate-950/55 border border-dashed border-white/15 px-4 py-5 text-center space-y-1.5"
                      >
                        <Compass size={20} className="mx-auto text-cyan-300/80" aria-hidden="true" />
                        <p className="text-xs font-bold text-slate-200">
                          Escolha Planeta, Famosos, Continentes ou País acima para definir o mapa da sala.
                        </p>
                      </motion.div>
                    )}
                    {scopeTab === 'world' && (
                      <motion.div
                        key="scope-world"
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: prefersReducedMotion ? 0.08 : 0.16 }}
                        className="rounded-2xl bg-gradient-to-br from-cyan-500/18 via-slate-950/75 to-emerald-950/45 border border-cyan-400/40 p-4 flex items-center gap-3.5"
                      >
                        <span
                          aria-hidden="true"
                          className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-300/35 flex items-center justify-center text-3xl shrink-0"
                        >
                          🌍
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-black text-white">Todo o Mundo</span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/45 text-[10px] font-black text-emerald-100">
                              <Check size={10} strokeWidth={3} aria-hidden="true" /> Selecionado
                            </span>
                          </div>
                          <p className="text-[11.5px] font-medium text-cyan-100/85 leading-snug">
                            Destinos surpresa de todos os continentes do planeta!
                          </p>
                        </div>
                      </motion.div>
                    )}

                    {scopeTab === 'famous' && (
                      <motion.div
                        key="scope-famous"
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: prefersReducedMotion ? 0.08 : 0.16 }}
                        className="rounded-2xl bg-gradient-to-br from-amber-500/18 via-slate-950/75 to-orange-950/45 border border-amber-400/40 p-4 flex items-center gap-3.5"
                      >
                        <span
                          aria-hidden="true"
                          className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-300/35 flex items-center justify-center text-3xl shrink-0"
                        >
                          🏛️
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-black text-white">Lugares Famosos</span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-[10px] font-black text-amber-100">
                              2D com Zoom
                            </span>
                          </div>
                          <p className="text-[11.5px] font-medium text-amber-100/85 leading-snug">
                            Monumentos e ícones mundiais em fotos 2D ajustadas à tela (sem cortes), com zoom e lupa!
                          </p>
                        </div>
                      </motion.div>
                    )}

                    {scopeTab === 'continents' && (
                      <motion.div
                        key="scope-continents"
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: prefersReducedMotion ? 0.08 : 0.16 }}
                        className="space-y-2.5"
                      >
                        <p className="text-[11px] font-medium text-slate-300">
                          Toque nos continentes que quiser incluir (pode marcar vários!).
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {selectableContinents.map(c => {
                            const meta = CONTINENT_META[c]
                            const active = allowedContinents.includes(c)
                            return (
                              <button
                                key={c}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggleContinent(c)}
                                className={cn(
                                  'relative overflow-hidden min-h-[52px] px-3 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-all focus-visible:outline-2 focus-visible:outline-cyan-300',
                                  active
                                    ? 'bg-cyan-500/20 border-cyan-300/75 text-white shadow-[0_6px_20px_rgba(34,211,238,0.16)]'
                                    : 'bg-slate-950/55 border-white/10 text-slate-200 hover:bg-white/[0.08] hover:border-white/20'
                                )}
                              >
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-x-0 top-0 h-[3px]"
                                  style={{ backgroundColor: meta?.color || '#22d3ee', opacity: active ? 0.95 : 0.4 }}
                                />
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="text-xl leading-none shrink-0" aria-hidden="true">
                                    {meta?.emoji || '🗺️'}
                                  </span>
                                  <span className="text-xs font-black truncate">{c}</span>
                                </span>
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0',
                                    active ? 'bg-cyan-400 text-slate-950' : 'border border-white/20'
                                  )}
                                >
                                  {active && <Check size={11} strokeWidth={3} />}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                          <span className="font-bold text-slate-400">
                            {allowedContinents.length === 0
                              ? 'Selecione ao menos 1 continente.'
                              : `${allowedContinents.length} ${allowedContinents.length === 1 ? 'continente marcado' : 'continentes marcados'}.`}
                          </span>
                          {allowedContinents.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                playSfx.click()
                                setAllowedContinents([])
                              }}
                              className="font-black text-cyan-300 hover:text-cyan-100 cursor-pointer"
                            >
                              Limpar seleção
                            </button>
                          )}
                        </div>
                      </motion.div>
                    )}

                    {scopeTab === 'country' && (
                      <motion.div
                        key="scope-country"
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: prefersReducedMotion ? 0.08 : 0.16 }}
                        className="space-y-2.5"
                      >
                        {selectedCountryMeta && (
                          <div className="flex items-center justify-between gap-2 rounded-xl bg-cyan-500/18 border border-cyan-400/45 px-3 py-2 text-xs">
                            <span className="font-black text-cyan-100 truncate inline-flex items-center gap-1.5">
                              <span className="text-base" aria-hidden="true">{selectedCountryMeta.flag}</span>
                              <span>País escolhido: {selectedCountryMeta.name}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                playSfx.click()
                                setScopeCountry(null)
                              }}
                              className="shrink-0 px-2 py-1 rounded-lg bg-black/25 hover:bg-black/40 text-[10.5px] font-black text-cyan-100 cursor-pointer"
                            >
                              Limpar
                            </button>
                          </div>
                        )}

                        <search>
                          <div className="relative">
                            <Search
                              size={15}
                              aria-hidden="true"
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            />
                            <input
                              id={countrySearchId}
                              type="search"
                              aria-label="Buscar país"
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              enterKeyHint="search"
                              value={countrySearch}
                              onChange={e => setCountrySearch(e.target.value)}
                              placeholder="Buscar país pelo nome (ex: Brasil, Japão)..."
                              className="w-full rounded-xl pl-9 pr-9 py-2.5 min-h-[44px] text-base sm:text-sm"
                            />
                            {countrySearch && (
                              <button
                                type="button"
                                onClick={() => setCountrySearch('')}
                                aria-label="Limpar busca de país"
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 cursor-pointer"
                              >
                                <X size={13} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </search>

                        {filteredCountries.length > 0 ? (
                          <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto geo-create-scroll pr-0.5">
                            {filteredCountries.map(c => {
                              const active = scopeCountry === c.code
                              return (
                                <button
                                  key={c.code}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    playSfx.click()
                                    setScopeCountry(active ? null : c.code)
                                    setAllowedContinents([])
                                    setScopeError(false)
                                  }}
                                  className={cn(
                                    'min-h-[44px] px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-1.5 cursor-pointer transition',
                                    active
                                      ? 'bg-cyan-500/22 border-cyan-300/75 text-white shadow'
                                      : 'bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/10 hover:border-white/20'
                                  )}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span className="text-lg leading-none shrink-0" aria-hidden="true">
                                      {c.flag}
                                    </span>
                                    <span className="text-xs font-bold truncate">{c.name}</span>
                                  </span>
                                  {active && (
                                    <Check size={13} className="text-cyan-300 shrink-0" strokeWidth={3} aria-hidden="true" />
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        ) : (
                          <div className="rounded-xl bg-slate-950/60 border border-dashed border-white/15 py-6 px-3 text-center space-y-2">
                            <p className="text-xs font-bold text-slate-300">
                              Nenhum país encontrado.
                            </p>
                            <button
                              type="button"
                              onClick={() => setCountrySearch('')}
                              className="px-3.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/45 text-[11px] font-black text-cyan-100 cursor-pointer"
                            >
                              Limpar busca
                            </button>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                  {scopeError && (
                    <p
                      id={scopeErrorId}
                      role="alert"
                      className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5"
                    >
                      <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
                      <span>
                        {scopeTab === 'continents'
                          ? 'Selecione ao menos 1 continente para continuar.'
                          : scopeTab === 'country'
                            ? 'Selecione um país para continuar.'
                            : 'Escolha onde a partida vai acontecer para continuar.'}
                      </span>
                    </p>
                  )}
                </div>

                {/* Card: Modo de Visão */}
                {scopeTab === 'famous' ? (
                  <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3.5 flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-200 shrink-0"
                    >
                      <Maximize2 size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-black text-amber-100">
                        Imagens 2D Ajustadas à Tela com Zoom
                      </div>
                      <p className="text-[11px] text-amber-100/75 leading-snug mt-0.5">
                        Toda a sala vê monumentos inteiros sem cortes, com presets de zoom (1×, 2×, 3×).
                      </p>
                    </div>
                  </div>
                ) : infiniteEnabled ? (
                  <div
                    ref={visionCardRef}
                    className={cn(
                      'rounded-2xl border p-3.5 space-y-2.5 transition-colors',
                      visionError
                        ? 'bg-rose-950/20 border-rose-400/70 ring-2 ring-rose-400/25'
                        : 'bg-slate-900/70 border-white/10'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Modo de Visão · Como vocês vão explorar?
                      </span>
                      {useInfiniteEngine === null ? (
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full border text-[9.5px] font-black uppercase tracking-wide shrink-0',
                            visionError
                              ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                              : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                          )}
                        >
                          Obrigatório
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-emerald-500/15 border-emerald-400/35 text-emerald-200 text-[9.5px] font-black uppercase tracking-wide shrink-0">
                          <Check size={10} strokeWidth={3} aria-hidden="true" />
                          <span>Selecionado</span>
                        </span>
                      )}
                    </div>

                    <div
                      role="radiogroup"
                      aria-label="Modo de visão da sala"
                      aria-required="true"
                      aria-invalid={visionError ? 'true' : 'false'}
                      aria-describedby={visionError ? visionErrorId : undefined}
                      className="grid grid-cols-2 p-1 rounded-xl bg-slate-950/85 border border-white/10 gap-1"
                    >
                      <button
                        ref={el => {
                          visionFirstBtnRef.current = el
                          if (el && focusVisionPendingRef.current) {
                            focusVisionPendingRef.current = false
                            visionCardRef.current?.scrollIntoView({
                              behavior: prefersReducedMotion ? 'auto' : 'smooth',
                              block: 'center',
                            })
                            el.focus({ preventScroll: true })
                          }
                        }}
                        type="button"
                        role="radio"
                        aria-checked={useInfiniteEngine === true}
                        onClick={() => {
                          playSfx.click()
                          setUseInfiniteEngine(true)
                          setAllowStreetWalk(true)
                          setVisionError(false)
                        }}
                        className={cn(
                          'relative z-10 px-2.5 py-2.5 min-h-[52px] rounded-lg text-left flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300',
                          useInfiniteEngine === true ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                        )}
                      >
                        {useInfiniteEngine === true && (
                          <motion.span
                            layoutId="geo-create-vision-pill"
                            transition={motionSpring}
                            aria-hidden="true"
                            className="absolute inset-0 -z-10 rounded-lg bg-gradient-to-r from-cyan-500/35 to-emerald-500/30 border border-cyan-400/60 shadow-[0_0_20px_rgba(34,211,238,0.2)]"
                          />
                        )}
                        <Orbit
                          size={18}
                          className={useInfiniteEngine === true ? 'text-cyan-300 shrink-0' : 'text-slate-500 shrink-0'}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 leading-tight">
                          <span className="block text-[11.5px] sm:text-xs font-black truncate">
                            Andar 360°
                          </span>
                          <span className="block text-[10px] font-bold opacity-80 truncate">
                            Ruas reais · Caminhada livre
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={useInfiniteEngine === false}
                        onClick={() => {
                          playSfx.click()
                          setUseInfiniteEngine(false)
                          setAllowStreetWalk(false)
                          setVisionError(false)
                        }}
                        className={cn(
                          'relative z-10 px-2.5 py-2.5 min-h-[52px] rounded-lg text-left flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300',
                          useInfiniteEngine === false ? 'text-amber-50' : 'text-slate-400 hover:text-slate-200'
                        )}
                      >
                        {useInfiniteEngine === false && (
                          <motion.span
                            layoutId="geo-create-vision-pill"
                            transition={motionSpring}
                            aria-hidden="true"
                            className="absolute inset-0 -z-10 rounded-lg bg-gradient-to-r from-amber-500/35 to-orange-500/25 border border-amber-400/60 shadow-[0_0_20px_rgba(251,191,36,0.2)]"
                          />
                        )}
                        <Eye
                          size={18}
                          className={useInfiniteEngine === false ? 'text-amber-300 shrink-0' : 'text-slate-500 shrink-0'}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 leading-tight">
                          <span className="block text-[11.5px] sm:text-xs font-black truncate">
                            Sem Mover
                          </span>
                          <span className="block text-[10px] font-bold opacity-80 truncate">
                            Imagens 2D · Ajustado c/ zoom
                          </span>
                        </span>
                      </button>
                    </div>
                    {visionError && (
                      <p
                        id={visionErrorId}
                        role="alert"
                        className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5"
                      >
                        <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
                        <span>Selecione um modo de visão (Andar 360° ou Sem Mover) para continuar.</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-900/65 border border-white/10 px-3.5 py-3 flex items-center gap-3 text-xs text-slate-300">
                    <span
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0"
                    >
                      <Landmark size={17} />
                    </span>
                    <span className="leading-snug">
                      A partida usará <strong className="text-white">Lugares Famosos e Monumentos</strong>{' '}
                      (Street View 360° desativado pela coordenação escolar).
                    </span>
                  </div>
                )}
              </motion.section>
            )}

            {/* STEP 3: REGRAS & EXTRAS */}
            {step === 3 && (
              <motion.section
                key="wizard-step-3"
                aria-label="Passo 3: Regras e extras"
                initial={prefersReducedMotion ? false : { opacity: 0, x: stepDirection * 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: stepDirection * -14 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-black text-emerald-200 inline-flex items-center justify-center tabular-nums shrink-0">
                        3
                      </span>
                      <h3
                        ref={stepHeadingRef}
                        tabIndex={-1}
                        className="text-xs font-black uppercase tracking-wider text-slate-100 focus:outline-none truncate"
                      >
                        Ajuste as regras da partida
                      </h3>
                    </div>
                    <p className="text-[11px] text-slate-400 font-medium pl-7">
                      Já vem tudo pronto — mude só o que quiser!
                    </p>
                  </div>
                  <SlidersHorizontal size={15} className="text-emerald-300/80 shrink-0 mt-0.5" aria-hidden="true" />
                </div>

                {/* Card 1: Ritmo da Partida */}
                <div className="rounded-2xl bg-gradient-to-b from-slate-900/80 to-slate-950/85 border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Ritmo da Partida
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-black text-cyan-200 tabular-nums">
                      {isGlobalRace
                        ? `${totalMinutes} min total`
                        : isSurvival
                          ? `∞ · ${formatDurationShort(roundDurationSec)}/palpite`
                          : `${roundCount} rodadas · ${formatDurationShort(roundDurationSec)}`}
                    </span>
                  </div>

                  {isGlobalRace ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={raceSliderId}
                          className="text-xs font-bold text-sky-200 inline-flex items-center gap-1.5"
                        >
                          <Clock size={13} aria-hidden="true" /> Tempo Total da Corrida
                        </label>
                        <span className="text-base font-black text-white tabular-nums">
                          {totalMinutes} min
                        </span>
                      </div>
                      <div
                        role="radiogroup"
                        aria-label="Atalhos de tempo total"
                        className="grid grid-cols-5 p-1 rounded-xl bg-slate-950/85 border border-white/10 gap-1"
                      >
                        {RACE_TIME_PRESETS.map(sec => {
                          const mins = sec / 60
                          const active = totalMinutes === mins
                          return (
                            <button
                              key={sec}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                playSfx.click()
                                setTotalMinutes(mins)
                              }}
                              className={cn(
                                'min-h-[42px] py-1.5 rounded-lg text-xs font-black tabular-nums cursor-pointer transition',
                                active
                                  ? 'bg-sky-500/35 border border-sky-300/75 text-white shadow'
                                  : 'border border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]'
                              )}
                            >
                              {mins}m
                            </button>
                          )
                        })}
                      </div>
                      <div className="space-y-0.5">
                        <input
                          id={raceSliderId}
                          type="range"
                          min={1}
                          max={15}
                          step={1}
                          value={totalMinutes}
                          aria-valuetext={`${totalMinutes} minutos`}
                          onChange={e => setTotalMinutes(Number(e.target.value))}
                          style={
                            {
                              '--attr-min': 1,
                              '--attr-max': 15,
                              '--control-value': totalMinutes,
                              '--slider-fill-color': '#38bdf8',
                            } as React.CSSProperties
                          }
                          className="geo-range-slider"
                        />
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 tabular-nums -mt-1">
                          <span>1 min</span>
                          <span>15 min</span>
                        </div>
                      </div>
                    </div>
                  ) : isSurvival ? (
                    <div className="space-y-2.5">
                      <div className="rounded-xl bg-rose-500/10 border border-rose-400/25 px-3 py-2.5 text-xs font-bold text-rose-100 flex items-center gap-2">
                        <span aria-hidden="true">♾️</span>
                        <span>Rodadas ilimitadas até restar apenas 1 vencedor!</span>
                      </div>
                      <div className="space-y-1.5 min-w-0">
                        <label
                          htmlFor={durationSelectId}
                          className="text-[11px] font-bold text-slate-200 inline-flex items-center gap-1.5 max-w-full"
                        >
                          <span className="w-5 h-5 rounded-md bg-sky-500/15 border border-sky-400/25 inline-flex items-center justify-center shrink-0">
                            <Timer size={12} className="text-sky-300 shrink-0" aria-hidden="true" />
                          </span>
                          <span className="truncate">Tempo por palpite</span>
                        </label>
                        <select
                          id={durationSelectId}
                          name="roundDurationSec"
                          value={roundDurationSec}
                          onChange={e => {
                            playSfx.click()
                            setRoundDurationSec(Number(e.target.value))
                          }}
                          className="geo-modern-select geo-modern-select--sky"
                        >
                          {DURATION_PRESETS.map(s => (
                            <option key={s} value={s} data-tag={DURATION_PACE_TAGS[s]}>
                              {formatDurationShort(s)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1.5 min-w-0">
                        <label
                          htmlFor={roundSelectId}
                          className="text-[11px] font-bold text-slate-200 inline-flex items-center gap-1.5 max-w-full"
                        >
                          <span className="w-5 h-5 rounded-md bg-cyan-500/15 border border-cyan-400/25 inline-flex items-center justify-center shrink-0">
                            <Layers size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
                          </span>
                          <span className="truncate">Rodadas</span>
                        </label>
                        <select
                          id={roundSelectId}
                          name="roundCount"
                          value={roundCount}
                          onChange={e => {
                            playSfx.click()
                            setRoundCount(Number(e.target.value))
                          }}
                          className="geo-modern-select geo-modern-select--cyan"
                        >
                          {ROUND_PRESETS.map(n => (
                            <option key={n} value={n} data-tag={ROUND_PACE_TAGS[n]}>
                              {n} rodadas
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5 min-w-0">
                        <label
                          htmlFor={durationSelectId}
                          className="text-[11px] font-bold text-slate-200 inline-flex items-center gap-1.5 max-w-full"
                        >
                          <span className="w-5 h-5 rounded-md bg-sky-500/15 border border-sky-400/25 inline-flex items-center justify-center shrink-0">
                            <Timer size={12} className="text-sky-300 shrink-0" aria-hidden="true" />
                          </span>
                          <span className="truncate">Tempo por palpite</span>
                        </label>
                        <select
                          id={durationSelectId}
                          name="roundDurationSec"
                          value={roundDurationSec}
                          onChange={e => {
                            playSfx.click()
                            setRoundDurationSec(Number(e.target.value))
                          }}
                          className="geo-modern-select geo-modern-select--sky"
                        >
                          {DURATION_PRESETS.map(s => (
                            <option key={s} value={s} data-tag={DURATION_PACE_TAGS[s]}>
                              {formatDurationShort(s)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {/* Card 2: Extras da Partida */}
                {hasAnyExtras ? (
                  <div className="rounded-2xl bg-slate-900/70 border border-white/10 overflow-hidden">
                    <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2 border-b border-white/[0.06]">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Extras da Partida
                      </span>
                      <span className="text-[10px] font-bold text-slate-500">
                        Opcional · OFF por padrão
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.08]">
                      {powersAvailable && (
                        <GeoSwitchRow
                          icon={
                            <Zap
                              size={16}
                              className={powersEnabled ? 'text-amber-300' : 'text-slate-500'}
                            />
                          }
                          iconContainerClass={
                            powersEnabled
                              ? 'bg-amber-500/18 border-amber-400/40'
                              : 'bg-slate-950/70 border-white/10'
                          }
                          title="Poderes Ativos"
                          description={
                            powersEnabled
                              ? 'Radar, bússola, tempo extra e mais'
                              : 'Partida pura sem poderes (padrão)'
                          }
                          checked={powersEnabled}
                          onColorClass="bg-amber-400"
                          onChange={setPowersEnabled}
                        />
                      )}

                      {!isGlobalRace && eventsAvailable && (
                        <GeoSwitchRow
                          icon={
                            <Sparkles
                              size={16}
                              className={eventsEnabled ? 'text-violet-300' : 'text-slate-500'}
                            />
                          }
                          iconContainerClass={
                            eventsEnabled
                              ? 'bg-violet-500/18 border-violet-400/40'
                              : 'bg-slate-950/70 border-white/10'
                          }
                          title="Eventos Especiais"
                          description={
                            eventsEnabled
                              ? 'Efeitos de arena e bônus dinâmicos'
                              : 'Rodadas padrão sem eventos (padrão)'
                          }
                          checked={eventsEnabled}
                          onColorClass="bg-violet-400"
                          onChange={setEventsEnabled}
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-900/60 border border-white/10 px-3.5 py-3 flex items-center gap-2.5 text-xs text-slate-300">
                    <Sparkles size={15} className="text-cyan-300 shrink-0" aria-hidden="true" />
                    <span>
                      Os poderes e eventos estão desativados — esta partida será no{' '}
                      <strong className="text-white">modo puro</strong>!
                    </span>
                  </div>
                )}
              </motion.section>
            )}

            {/* STEP 4: RESUMO & ABRIR LOBBY */}
            {step === 4 && (
              <motion.section
                key="wizard-step-4"
                aria-label="Passo 4: Resumo da sala"
                initial={prefersReducedMotion ? false : { opacity: 0, x: stepDirection * 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: stepDirection * -14 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-cyan-500/20 border border-cyan-400/45 text-[10px] font-black text-cyan-200 inline-flex items-center justify-center tabular-nums shrink-0">
                      4
                    </span>
                    <h3
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="text-xs font-black uppercase tracking-wider text-slate-100 focus:outline-none truncate"
                    >
                      Tudo pronto! Confira sua sala
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-400 font-medium pl-7">
                    Toque em Alterar se quiser ajustar qualquer detalhe.
                  </p>
                </div>

                {/* Main Summary Card */}
                <div className="rounded-2xl bg-gradient-to-br from-violet-500/[0.11] via-slate-900/90 to-cyan-500/[0.09] border border-violet-400/30 p-4 space-y-3.5">
                  {/* Bloco 1: Modo & Sala */}
                  <div className="rounded-xl bg-slate-950/65 border border-white/[0.09] p-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-11 h-11 rounded-xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-2xl shrink-0"
                        >
                          {activeModeCard.emoji}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-black text-white truncate">
                            {activeModeCard.label}
                          </div>
                          <div className="text-[11px] font-medium text-slate-400 truncate">
                            {title.trim() ? title.trim() : 'Nome automático'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleStepChange(1)}
                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[10.5px] font-black text-violet-200 transition cursor-pointer shrink-0"
                      >
                        Alterar
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full border',
                          effectivePrivate
                            ? 'bg-amber-500/18 border-amber-400/40 text-amber-200'
                            : 'bg-emerald-500/18 border-emerald-400/40 text-emerald-200'
                        )}
                      >
                        {effectivePrivate ? '🔒 Privada · PIN' : '🌐 Pública'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-violet-500/18 border border-violet-400/35 text-violet-100 tabular-nums">
                        {isDuel
                          ? '⚔️ 1×1'
                          : isWorldBattle
                            ? `👥 ${selectedTeamMeta.label}${selectedTeamMeta.size ? ` · ${selectedTeamMeta.size * 2} vagas` : ''}`
                            : `👥 ${humanFormatBadge}`}
                      </span>
                      {invitedPlayerName && (
                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/18 border border-cyan-400/40 text-cyan-100">
                          ⚔️ Convite: {invitedPlayerName}
                        </span>
                      )}
                      {isInterclasses && allowedTurmas.length > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/18 border border-amber-400/35 text-amber-100">
                          🏫 {allowedTurmas.length}{' '}
                          {allowedTurmas.length === 1 ? 'turma' : 'turmas'}
                        </span>
                      )}
                      {isStaff && teacherThemeLabel.trim() && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/18 border border-sky-400/35 text-sky-100 truncate max-w-full">
                          📚 {teacherThemeLabel.trim()}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Bloco 2: Mapa & Visão */}
                  <div className="rounded-xl bg-slate-950/65 border border-white/[0.09] p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-11 h-11 rounded-xl bg-cyan-500/12 border border-cyan-400/25 flex items-center justify-center text-2xl shrink-0"
                      >
                        {scopeSummaryEmoji}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs sm:text-sm font-black text-white truncate">
                          {scopeSummaryText}
                        </div>
                        <div className="text-[11px] font-medium text-slate-400 truncate">
                          {scopeTab === 'famous'
                            ? 'Lugares Famosos (2D) · Ajustado c/ zoom'
                            : useInfiniteEngine === true && infiniteEnabled
                              ? 'Andar 360° · Ruas reais'
                              : 'Sem Mover (2D) · Ajustado c/ zoom'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStepChange(2)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[10.5px] font-black text-cyan-200 transition cursor-pointer shrink-0"
                    >
                      Alterar
                    </button>
                  </div>

                  {/* Bloco 3: Grade 2x2 de Regras & Extras */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Regras e extras
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStepChange(3)}
                        className="text-[10.5px] font-black text-cyan-300 hover:text-cyan-200 transition cursor-pointer"
                      >
                        Editar
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-slate-950/60 border border-white/[0.08] px-3 py-2.5 min-w-0">
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          Ritmo
                        </div>
                        <div className="text-xs font-black text-white tabular-nums mt-0.5 truncate">
                          {isGlobalRace
                            ? `${totalMinutes} min total`
                            : isSurvival
                              ? 'Rodadas ∞'
                              : `${roundCount} rodadas`}
                        </div>
                        <div className="text-[10.5px] font-semibold text-slate-400 tabular-nums truncate">
                          {isGlobalRace
                            ? 'Sem timer por rodada'
                            : `${formatDurationShort(roundDurationSec)} por palpite`}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-950/60 border border-white/[0.08] px-3 py-2.5 min-w-0">
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          Extras
                        </div>
                        <div className="text-[11px] font-black text-white mt-0.5 truncate">
                          ⚡ Poderes {powersEnabled && powersAvailable ? 'ON' : 'OFF'}
                        </div>
                        <div className="text-[10.5px] font-semibold text-slate-400 truncate">
                          ✨{' '}
                          {isGlobalRace
                            ? 'Sem eventos'
                            : `Eventos ${eventsEnabled && eventsAvailable ? 'ON' : 'OFF'}`}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Friendly Lobby Hint */}
                <div className="rounded-2xl bg-cyan-500/[0.09] border border-cyan-400/28 px-3.5 py-3 flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="w-9 h-9 rounded-xl bg-cyan-500/18 border border-cyan-400/35 flex items-center justify-center text-cyan-200 shrink-0"
                  >
                    <Ticket size={17} />
                  </span>
                  <p className="text-xs font-semibold text-cyan-50/95 leading-snug">
                    🎟️ A sala abre no <strong>Lobby de Espera</strong> com código PIN. A partida só
                    começa quando você apertar <strong>Iniciar</strong>!
                  </p>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        {/* Sticky Step-Aware Footer */}
        <footer
          className="geo-modal-footer relative z-10 px-4 sm:px-6 pt-3 pb-3.5 sm:py-3.5 border-t border-white/10 bg-[#040914]/98 sm:bg-[#040914]/95 backdrop-blur-md shrink-0"
        >
          {step === 1 && (
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/12 text-xs font-black text-white max-w-[170px] sm:max-w-[240px]">
                  <span className="text-base leading-none shrink-0" aria-hidden="true">
                    {activeModeCard.emoji}
                  </span>
                  <span className="truncate">{activeModeCard.label}</span>
                  {isWorldBattle && (
                    <span className="px-1.5 py-0.5 rounded-md bg-violet-500/25 border border-violet-400/40 text-[9.5px] font-black text-violet-100 shrink-0">
                      {humanFormatBadge}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="hidden sm:inline-flex px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-300 hover:text-white transition cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleStepChange(2)}
                className="min-h-[46px] px-5 sm:px-6 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(34,211,238,0.28)] transition cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
              >
                <span>Próximo: Mapa</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="flex items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => handleStepChange(1)}
                className="min-h-[46px] px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-xs sm:text-sm font-black text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Voltar</span>
              </button>
              <button
                type="button"
                aria-disabled={scopeSelectionMissing || visionSelectionMissing || undefined}
                onClick={() => handleStepChange(3)}
                className={cn(
                  'flex-1 sm:flex-initial min-h-[46px] px-5 sm:px-6 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(34,211,238,0.28)] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2',
                  (scopeSelectionMissing || visionSelectionMissing) && 'opacity-75 hover:opacity-95'
                )}
              >
                <span>Próximo: Regras</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          {step === 3 && (
            <div className="flex items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => handleStepChange(2)}
                className="min-h-[46px] px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-xs sm:text-sm font-black text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Voltar</span>
              </button>
              <button
                type="button"
                onClick={() => handleStepChange(4)}
                className="flex-1 sm:flex-initial min-h-[46px] px-5 sm:px-6 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(34,211,238,0.28)] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
              >
                <span>Próximo: Resumo</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          {step === 4 && (
            <div className="flex items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => handleStepChange(3)}
                className="min-h-[46px] px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-xs sm:text-sm font-black text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Voltar</span>
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={handleSubmit}
                className="play-power-sheen flex-1 sm:flex-initial min-h-[46px] px-5 sm:px-7 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-slate-950 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(34,211,238,0.32)] transition cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
              >
                {creating ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Plus size={16} aria-hidden="true" />
                )}
                <span>Abrir Lobby da Sala</span>
              </button>
            </div>
          )}
        </footer>
      </div>
    </dialog>
  )
}
