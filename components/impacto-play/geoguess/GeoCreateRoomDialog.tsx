'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  Check,
  Clock,
  Compass,
  Flag,
  Footprints,
  Globe,
  Infinity as InfinityIcon,
  Layers,
  Loader2,
  Lock,
  Orbit,
  Plus,
  Search,
  Sparkles,
  Timer,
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
  }) => void
}

type MobileStep = 'mode' | 'config'
type ScopeTab = 'world' | 'continents' | 'country'

const MULTIPLAYER_CARD_MODES: Array<{
  id: GeoModeId
  label: string
  emoji: string
  sub: string
  activeClass: string
  iconActiveClass: string
  checkClass: string
}> = [
  {
    id: 'duelo_geografico',
    label: 'Duelo 1×1',
    emoji: '⚔️',
    sub: 'Quem pontuar mais vence',
    activeClass: 'bg-rose-500/[0.12] border-rose-400/55',
    iconActiveClass: 'bg-rose-500/20 border-rose-400/35',
    checkClass: 'bg-rose-400 text-slate-950',
  },
  {
    id: 'world_battle',
    label: 'Sala X×X',
    emoji: '🌐',
    sub: '2×2 até 6×6 ou FFA',
    activeClass: 'bg-violet-500/[0.13] border-violet-400/60',
    iconActiveClass: 'bg-violet-500/20 border-violet-400/35',
    checkClass: 'bg-violet-400 text-slate-950',
  },
  {
    id: 'sobrevivencia',
    label: 'Sobrevivência ∞',
    emoji: '🔥',
    sub: 'Eliminação até restar 1',
    activeClass: 'bg-cyan-500/[0.12] border-cyan-400/55',
    iconActiveClass: 'bg-cyan-500/20 border-cyan-400/35',
    checkClass: 'bg-cyan-300 text-slate-950',
  },
  {
    id: 'corrida_global',
    label: 'Corrida Global ∞',
    emoji: '⏱️',
    sub: 'Pontue contra o relógio',
    activeClass: 'bg-sky-500/[0.12] border-sky-400/55',
    iconActiveClass: 'bg-sky-500/20 border-sky-400/35',
    checkClass: 'bg-sky-300 text-slate-950',
  },
  {
    id: 'expedicao_cooperativa',
    label: 'Cooperativo',
    emoji: '🤝',
    sub: 'Equipes com chat',
    activeClass: 'bg-emerald-500/[0.12] border-emerald-400/55',
    iconActiveClass: 'bg-emerald-500/20 border-emerald-400/35',
    checkClass: 'bg-emerald-400 text-slate-950',
  },
  {
    id: 'interclasses',
    label: 'Interclasses',
    emoji: '🏆',
    sub: 'Turmas e segmentos',
    activeClass: 'bg-amber-500/[0.12] border-amber-400/55',
    iconActiveClass: 'bg-amber-500/20 border-amber-400/35',
    checkClass: 'bg-amber-300 text-slate-950',
  },
]

const TEAM_FORMATS: Array<{ id: GeoTeamFormat; label: string; size: number | null }> = [
  { id: '2v2', label: '2×2', size: 2 },
  { id: '3v3', label: '3×3', size: 3 },
  { id: '4v4', label: '4×4', size: 4 },
  { id: '5v5', label: '5×5', size: 5 },
  { id: '6v6', label: '6×6', size: 6 },
  { id: 'ffa', label: 'Livre (FFA)', size: null },
]

const RACE_TIME_PRESETS = [120, 180, 300, 420, 600]
const ROUND_PRESETS = [3, 5, 6, 8, 10]
const DURATION_PRESETS = [20, 30, 40, 45, 60, 75, 90, 120]
const SEGMENT_OPTIONS: Array<{ id: 'all' | GeoSegment; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'ef1', label: 'EF1' },
  { id: 'ef2', label: 'EF2' },
  { id: 'em', label: 'EM' },
]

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
    <div className="flex items-center justify-between gap-3 px-3.5 py-3 min-h-[58px]">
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
  initialMode = 'world_battle',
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
  const { withPlayContext } = usePlayContextParams()
  const modeRadioName = useId()
  const roomTitleInputId = useId()
  const inviteSearchId = useId()
  const countrySearchId = useId()
  const teacherThemeId = useId()
  const raceSliderId = useId()
  const prefersReducedMotion = Boolean(useReducedMotion())

  const [mobileStep, setMobileStep] = useState<MobileStep>('mode')
  const [mode, setMode] = useState<GeoModeId>(initialMode)
  const [title, setTitle] = useState('')
  const [roundCount, setRoundCount] = useState(5)
  const [roundDurationSec, setRoundDurationSec] = useState(45)
  const [totalMinutes, setTotalMinutes] = useState(3)
  const [teamFormat, setTeamFormat] = useState<GeoTeamFormat>('2v2')
  const [isPrivate, setIsPrivate] = useState(false)
  const [segment, setSegment] = useState<'all' | GeoSegment>('all')
  const [scopeTab, setScopeTab] = useState<ScopeTab>('world')
  const [scopeCountry, setScopeCountry] = useState<string>('world')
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
  const [useInfiniteEngine, setUseInfiniteEngine] = useState(infiniteEnabled)
  const [allowStreetWalk, setAllowStreetWalk] = useState(true)
  const [teacherThemeLabel, setTeacherThemeLabel] = useState('')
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
      setRoundDurationSec(45)
    } else if (m === 'world_battle') {
      setTeamFormat('2v2')
      setRoundCount(6)
      setRoundDurationSec(45)
    } else if (m === 'sobrevivencia') {
      setRoundDurationSec(40)
    } else if (m === 'corrida_global') {
      setTotalMinutes(3)
    } else {
      setRoundCount(5)
      setRoundDurationSec(60)
    }
  }

  useEffect(() => {
    if (open) {
      setMobileStep('mode')
      setTitle('')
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
  }, [initialMode, open])

  useEffect(() => {
    if (!infiniteEnabled) setUseInfiniteEngine(false)
  }, [infiniteEnabled])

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
    if (nextTab === 'world') {
      setScopeCountry('world')
      setAllowedContinents([])
    } else if (nextTab === 'continents') {
      setScopeCountry('world')
    } else if (nextTab === 'country') {
      setAllowedContinents([])
    }
  }

  const toggleContinent = (c: GeoContinent) => {
    playSfx.click()
    setScopeCountry('world')
    setAllowedContinents(prev => (prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c]))
  }

  const handleSubmit = () => {
    const countryMeta = scopeCountry !== 'world' ? countriesByCode.get(scopeCountry) : null
    const multiContinentLabel =
      allowedContinents.length > 1
        ? `${allowedContinents.length} continentes: ${allowedContinents.slice(0, 3).join(', ')}${allowedContinents.length > 3 ? '…' : ''}`
        : ''
    const geoScope: GeoScopeSelection | null = countryMeta
      ? { type: 'country', value: countryMeta.code, label: countryMeta.name, countryCode: countryMeta.code }
      : allowedContinents.length === 1
        ? { type: 'continent', value: allowedContinents[0], label: allowedContinents[0] }
        : allowedContinents.length > 1
          ? { type: 'world', value: 'world', label: multiContinentLabel }
          : { type: 'world', value: 'world', label: 'Todo o Mundo' }

    const effectivePowers = powersEnabled && powersAvailable
    const effectiveEvents = !isGlobalRace && eventsEnabled && eventsAvailable
    const effectiveInfinite = useInfiniteEngine && infiniteEnabled

    onSubmit({
      mode,
      title,
      roundCount: isGlobalRace ? 12 : isSurvival ? 6 : roundCount,
      roundDurationSec: isGlobalRace ? totalMinutes * 60 : roundDurationSec,
      isPrivate: effectivePrivate,
      allowBots: false,
      botCount: 0,
      botDifficulty: 'medium',
      segment,
      allowedContinents,
      geoScope,
      powersEnabled: effectivePowers,
      eventsEnabled: effectiveEvents,
      isLobbyRoom: true,
      teacherThemeLabel,
      invitedPlayerId: isDuel ? invitedPlayerId : null,
      invitedPlayerName: isDuel ? invitedPlayerName : null,
      allowedTurmas: isInterclasses && allowedTurmas.length > 0 ? allowedTurmas : undefined,
      useInfiniteEngine: effectiveInfinite,
      allowStreetWalk: effectiveInfinite ? allowStreetWalk : false,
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
    MULTIPLAYER_CARD_MODES[1]

  const selectedCountryMeta = scopeCountry !== 'world' ? countriesByCode.get(scopeCountry) : null
  const scopeSummaryLabel = selectedCountryMeta
    ? `${selectedCountryMeta.flag} ${selectedCountryMeta.name}`
    : allowedContinents.length === 1
      ? `${CONTINENT_META[allowedContinents[0]]?.emoji || '🧭'} ${CONTINENT_META[allowedContinents[0]]?.short || allowedContinents[0]}`
      : allowedContinents.length > 1
        ? `🧭 ${allowedContinents.length} continentes`
        : '🌍 Mundo'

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
          className="pointer-events-none h-[3px] w-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 shrink-0"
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

        {/* Header */}
        <header
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
          className="relative z-10 px-4 sm:px-6 pb-3 sm:pt-4 sm:pb-3.5 border-b border-white/[0.08] flex items-start justify-between gap-3 bg-gradient-to-r from-violet-950/45 via-transparent to-cyan-950/30 shrink-0"
        >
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
              className="text-lg sm:text-[1.45rem] font-black text-white play-display tracking-tight leading-tight [text-wrap:balance]"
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
            <p className="text-[11px] sm:text-xs text-slate-400 font-medium">
              Toda sala abre em Lobby de Espera — você controla quando iniciar.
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
        </header>

        {/* Mobile-First 2-Step Segmented Switcher (< lg) */}
        <div className="relative z-10 lg:hidden px-4 pt-3 pb-2 border-b border-white/[0.06] bg-slate-950/60 shrink-0">
          <div
            role="tablist"
            aria-label="Etapas de criação da sala"
            className="grid grid-cols-2 p-1 rounded-2xl bg-slate-950/90 border border-white/10 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileStep === 'mode'}
              onClick={() => {
                playSfx.click()
                setMobileStep('mode')
              }}
              className={cn(
                'relative z-10 min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                mobileStep === 'mode' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              )}
            >
              {mobileStep === 'mode' && (
                <motion.span
                  layoutId="geo-create-mobile-step"
                  transition={motionSpring}
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-violet-500/35 to-fuchsia-500/30 border border-violet-300/60 shadow-[0_0_18px_rgba(139,92,246,0.22)]"
                />
              )}
              <span aria-hidden="true">{activeModeCard.emoji}</span>
              <span className="truncate">1 · Modo & Sala</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mobileStep === 'config'}
              onClick={() => {
                playSfx.click()
                setMobileStep('config')
              }}
              className={cn(
                'relative z-10 min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                mobileStep === 'config' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              )}
            >
              {mobileStep === 'config' && (
                <motion.span
                  layoutId="geo-create-mobile-step"
                  transition={motionSpring}
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-cyan-500/35 to-emerald-500/30 border border-cyan-300/60 shadow-[0_0_18px_rgba(34,211,238,0.2)]"
                />
              )}
              <span className="truncate">2 · Regras & Mapa</span>
              <span className="px-1.5 py-0.5 rounded-full bg-black/35 border border-white/15 text-[10px] font-black text-cyan-200 tabular-nums shrink-0">
                👥 {humanFormatBadge}
              </span>
            </button>
          </div>
        </div>

        {/* Main 2-Pane Body */}
        <div className="relative z-10 flex-1 min-h-0 lg:grid lg:grid-cols-12 overflow-hidden">
          {/* LEFT PANE: 1 · Modo & Sala */}
          <section
            aria-label="Modo e configuração da sala"
            className={cn(
              'lg:col-span-6 h-full lg:h-auto lg:min-h-0 flex-col lg:border-r lg:border-white/[0.08]',
              mobileStep === 'mode' ? 'flex' : 'hidden lg:flex'
            )}
          >
            <div className="geo-create-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-3.5 space-y-3.5">
              {/* Section Heading (desktop) */}
              <div className="hidden lg:flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-violet-500/20 border border-violet-400/45 text-[10px] font-black text-violet-200 inline-flex items-center justify-center tabular-nums">
                    1
                  </span>
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-200">
                    Modo & Sala
                  </h2>
                </div>
                <span className="text-[10px] font-bold text-slate-500">
                  Escolha o formato da disputa
                </span>
              </div>

              {/* Mode Selector Cards */}
              <fieldset className="space-y-1.5">
                <legend className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Modo de Jogo
                </legend>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
                  {visibleCards.map(card => {
                    const active = mode === card.id
                    return (
                      <label
                        key={card.id}
                        className={cn(
                          'relative rounded-xl px-2.5 py-2 border transition-colors cursor-pointer flex items-center gap-2 min-h-[52px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-violet-300 has-[:focus-visible]:outline-offset-1',
                          active
                            ? card.activeClass
                            : 'bg-white/[0.025] border-white/[0.08] hover:bg-white/[0.055] hover:border-white/[0.16]'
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
                            'w-7 h-7 rounded-lg border flex items-center justify-center text-sm leading-none shrink-0',
                            active
                              ? card.iconActiveClass
                              : 'bg-white/[0.04] border-white/[0.08]'
                          )}
                        >
                          {card.emoji}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              'block text-[11px] sm:text-xs font-bold leading-tight truncate',
                              active ? 'text-white' : 'text-slate-200'
                            )}
                          >
                            {card.label}
                          </span>
                          <span className="block text-[10px] text-slate-400 leading-tight truncate mt-0.5">
                            {card.sub}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={cn(
                            'w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 transition-colors',
                            active ? card.checkClass : 'border border-white/15 bg-transparent'
                          )}
                        >
                          {active && <Check size={10} strokeWidth={3} />}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              {/* Mode Highlights Strip */}
              {(isSurvival || isGlobalRace || isDuel || isWorldBattle) && (
                <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                  {isSurvival && (
                    <>
                      <span className="px-2 py-0.5 rounded-full bg-sky-500/18 border border-sky-400/40 text-sky-100 inline-flex items-center gap-1">
                        <InfinityIcon size={11} aria-hidden="true" /> Sem limite de humanos
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/18 border border-rose-400/40 text-rose-100 inline-flex items-center gap-1">
                        <InfinityIcon size={11} aria-hidden="true" /> Rodadas ilimitadas até restar 1
                      </span>
                    </>
                  )}
                  {isGlobalRace && (
                    <>
                      <span className="px-2 py-0.5 rounded-full bg-sky-500/18 border border-sky-400/40 text-sky-100 inline-flex items-center gap-1">
                        <InfinityIcon size={11} aria-hidden="true" /> Sem limite de humanos
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/18 border border-amber-400/40 text-amber-100 inline-flex items-center gap-1">
                        <Clock size={11} aria-hidden="true" /> Sem timer por rodada
                      </span>
                    </>
                  )}
                  {isDuel && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/18 border border-rose-400/40 text-rose-100 inline-flex items-center gap-1">
                      ⚔️ Frente a frente • 1×1 exclusivo contra outro jogador
                    </span>
                  )}
                  {isWorldBattle && (
                    <span className="px-2 py-0.5 rounded-full bg-violet-500/18 border border-violet-400/40 text-violet-100 inline-flex items-center gap-1">
                      🌐 Equipes {selectedTeamMeta.label} • Lobby com PIN
                    </span>
                  )}
                </div>
              )}

              {/* Room Title */}
              <div className="space-y-1.5">
                <label
                  htmlFor={roomTitleInputId}
                  className="text-[10px] font-black uppercase tracking-wider text-slate-400 block"
                >
                  Nome da Sala{' '}
                  <span className="font-semibold normal-case tracking-normal text-slate-500">
                    (opcional)
                  </span>
                </label>
                <div className="relative">
                  <input
                    id={roomTitleInputId}
                    type="text"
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
              </div>

              {/* Access Toggle: Public vs Private */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                  Privacidade da Sala
                </span>
                <div
                  role="radiogroup"
                  aria-label="Privacidade da sala"
                  className="grid grid-cols-2 gap-2"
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
                      'rounded-2xl p-3 border text-left transition cursor-pointer flex items-center gap-2.5 min-h-[56px] focus-visible:outline-2 focus-visible:outline-emerald-300',
                      !effectivePrivate
                        ? 'bg-emerald-500/18 border-emerald-400/65 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.14)]'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:border-white/20 disabled:opacity-50 disabled:cursor-not-allowed'
                    )}
                  >
                    <Globe size={16} className="shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-black leading-tight">Sala Pública</div>
                      <div className="text-[10px] opacity-80 leading-snug mt-0.5">
                        Com ou sem PIN
                      </div>
                    </div>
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
                      'rounded-2xl p-3 border text-left transition cursor-pointer flex items-center gap-2.5 min-h-[56px] focus-visible:outline-2 focus-visible:outline-amber-300',
                      effectivePrivate
                        ? 'bg-amber-500/18 border-amber-400/65 text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.14)]'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:border-white/20'
                    )}
                  >
                    <Lock size={16} className="shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-black leading-tight">Sala Privada</div>
                      <div className="text-[10px] opacity-80 leading-snug mt-0.5">
                        {invitedPlayerId ? 'Automática c/ convite' : 'Somente com PIN'}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Contextual: Format X×X for world_battle */}
              {isWorldBattle && (
                <div className="rounded-2xl bg-violet-950/30 border border-violet-400/30 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-violet-200">
                      Formato da Sala (X×X)
                    </span>
                    <span className="text-[10px] font-bold text-violet-300/80 tabular-nums">
                      {selectedTeamMeta.size ? `${selectedTeamMeta.size * 2} vagas` : 'Livre'}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Formato de equipes"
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
                            'min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-black cursor-pointer transition',
                            active
                              ? 'bg-violet-500/35 border-violet-300 text-white shadow'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          )}
                        >
                          {fmt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Contextual: Invite friend for 1v1 */}
              {isDuel && (
                <div className="rounded-2xl bg-cyan-950/30 border border-cyan-400/25 p-3.5 space-y-2.5">
                  <label htmlFor={inviteSearchId} className="text-xs font-black text-cyan-200 block">
                    Convidar Colega 1×1 (opcional)
                  </label>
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
                        className="shrink-0 px-2 py-1 rounded-lg bg-black/25 hover:bg-black/40 text-cyan-200 hover:text-white font-bold cursor-pointer"
                      >
                        Remover
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search
                        size={14}
                        aria-hidden="true"
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        id={inviteSearchId}
                        type="text"
                        value={studentQuery}
                        onChange={e => setStudentQuery(e.target.value)}
                        placeholder="Buscar colega pelo nome..."
                        className="w-full rounded-xl pl-9 pr-9 py-2.5 min-h-[44px] text-base sm:text-sm"
                      />
                      {searchingStudents && (
                        <Loader2
                          size={14}
                          aria-hidden="true"
                          className="animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-cyan-300"
                        />
                      )}
                    </div>
                  )}
                  {!invitedPlayerId && studentResults.length > 0 && (
                    <div className="space-y-1 max-h-36 overflow-y-auto geo-create-scroll">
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
                          className="w-full text-left px-3 py-2 min-h-[42px] rounded-xl bg-white/[0.05] hover:bg-cyan-500/20 border border-transparent hover:border-cyan-400/35 text-xs flex items-center justify-between gap-2 cursor-pointer transition"
                        >
                          <span className="font-bold text-white truncate">{s.nome}</span>
                          <span className="text-[10px] font-bold text-slate-400 shrink-0">{s.turma}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Contextual: Turmas for interclasses */}
              {mode === 'interclasses' && (
                <div className="rounded-2xl bg-amber-950/25 border border-amber-400/25 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-amber-200">
                      Turmas Participantes (opcional)
                    </span>
                    {allowedTurmas.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          playSfx.click()
                          setAllowedTurmas([])
                        }}
                        className="text-[10px] font-black text-amber-300 hover:text-amber-100 cursor-pointer"
                      >
                        Limpar ({allowedTurmas.length})
                      </button>
                    )}
                  </div>
                  {availableTurmas.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Todas as turmas poderão entrar via PIN.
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
                              'min-h-[38px] px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition',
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

              {/* Contextual: Teacher Theme */}
              {isStaff && (
                <div>
                  <label htmlFor={teacherThemeId} className="text-xs font-bold text-cyan-300 block mb-1.5">
                    Tema da Aula (exibido aos alunos)
                  </label>
                  <input
                    id={teacherThemeId}
                    type="text"
                    value={teacherThemeLabel}
                    onChange={e => setTeacherThemeLabel(e.target.value)}
                    placeholder="Ex: Biomas Mundiais e Climas"
                    className="w-full rounded-xl px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm"
                  />
                </div>
              )}

              {/* Mobile helper button to jump to Step 2 */}
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  setMobileStep('config')
                }}
                className="lg:hidden w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 text-xs font-black text-cyan-200 inline-flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <span>Personalizar regras e mapa</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* RIGHT PANE: 2 · Regras & Mapa */}
          <section
            aria-label="Regras e território da sala"
            className={cn(
              'lg:col-span-6 h-full lg:h-auto lg:min-h-0 flex-col bg-slate-950/40',
              mobileStep === 'config' ? 'flex' : 'hidden lg:flex'
            )}
          >
            <div className="geo-create-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
              {/* Section Heading (desktop) */}
              <div className="hidden lg:flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-cyan-500/20 border border-cyan-400/45 text-[10px] font-black text-cyan-200 inline-flex items-center justify-center tabular-nums">
                    2
                  </span>
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-200">
                    Regras & Mapa
                  </h2>
                </div>
                <span className="text-[10px] font-bold text-slate-500">
                  Configuração rápida em 1 toque
                </span>
              </div>

              {/* Card 1: Ritmo da Partida */}
              <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-3.5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Ritmo da Partida
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-black text-cyan-200 tabular-nums">
                    {isGlobalRace
                      ? `${totalMinutes} min total`
                      : isSurvival
                        ? `∞ · ${formatDurationShort(roundDurationSec)}/palpite`
                        : `${roundCount}r · ${formatDurationShort(roundDurationSec)}`}
                  </span>
                </div>

                {isGlobalRace ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={raceSliderId} className="text-[11px] font-bold text-sky-200 inline-flex items-center gap-1.5">
                        <Clock size={12} aria-hidden="true" /> Tempo Total da Corrida
                      </label>
                      <span className="text-sm font-black text-white tabular-nums">{totalMinutes} min</span>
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
                              'min-h-[38px] py-1.5 rounded-lg text-[11px] font-black tabular-nums cursor-pointer transition',
                              active
                                ? 'bg-sky-500/30 border border-sky-300/70 text-white shadow'
                                : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
                            )}
                          >
                            {mins}m
                          </button>
                        )
                      })}
                    </div>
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
                  </div>
                ) : (
                  <div className="space-y-3">
                    {!isSurvival && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-300 inline-flex items-center gap-1.5">
                          <Layers size={12} className="text-cyan-300" aria-hidden="true" /> Rodadas
                        </span>
                        <div
                          role="radiogroup"
                          aria-label="Quantidade de rodadas"
                          className="grid grid-cols-5 p-1 rounded-xl bg-slate-950/85 border border-white/10 gap-1"
                        >
                          {ROUND_PRESETS.map(n => {
                            const active = roundCount === n
                            return (
                              <button
                                key={n}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => {
                                  playSfx.click()
                                  setRoundCount(n)
                                }}
                                className={cn(
                                  'min-h-[40px] py-2 rounded-lg text-xs font-black tabular-nums cursor-pointer transition',
                                  active
                                    ? 'bg-cyan-500/25 border border-cyan-400/60 text-white shadow'
                                    : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
                                )}
                              >
                                {n}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-slate-300 inline-flex items-center gap-1.5">
                        <Timer size={12} className="text-sky-300" aria-hidden="true" /> Tempo / Palpite
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Tempo por palpite"
                        className="grid grid-cols-4 p-1 rounded-xl bg-slate-950/85 border border-white/10 gap-1"
                      >
                        {DURATION_PRESETS.map(s => {
                          const active = roundDurationSec === s
                          return (
                            <button
                              key={s}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                playSfx.click()
                                setRoundDurationSec(s)
                              }}
                              className={cn(
                                'min-h-[38px] py-1.5 rounded-lg text-[11px] font-black tabular-nums cursor-pointer transition',
                                active
                                  ? 'bg-cyan-500/25 border border-cyan-400/60 text-white shadow'
                                  : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
                              )}
                            >
                              {formatDurationShort(s)}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Segmento Escolar */}
                <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                  <span className="text-[11px] font-bold text-slate-300 block">
                    Segmento Escolar
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Segmento escolar"
                    className="grid grid-cols-4 p-1 rounded-xl bg-slate-950/85 border border-white/10 gap-1"
                  >
                    {SEGMENT_OPTIONS.map(opt => {
                      const active = segment === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            playSfx.click()
                            setSegment(opt.id)
                          }}
                          className={cn(
                            'min-h-[38px] py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition',
                            active
                              ? 'bg-violet-500/30 border border-violet-300/60 text-white shadow'
                              : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
                          )}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Card 2: Território & Destinos */}
              <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Território & Destinos
                  </span>
                  <span className="text-[10px] font-black text-cyan-200 truncate max-w-[180px]">
                    {scopeSummaryLabel}
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Recorte geográfico"
                  className="grid grid-cols-3 p-1 rounded-xl bg-slate-950/85 border border-white/10 gap-1"
                >
                  {(
                    [
                      { id: 'world', label: 'Planeta', icon: <Globe size={12} aria-hidden="true" /> },
                      { id: 'continents', label: 'Continentes', icon: <Compass size={12} aria-hidden="true" /> },
                      { id: 'country', label: 'País', icon: <Flag size={12} aria-hidden="true" /> },
                    ] as Array<{ id: ScopeTab; label: string; icon: React.ReactNode }>
                  ).map(t => {
                    const active = scopeTab === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handleScopeTabChange(t.id)}
                        className={cn(
                          'min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer transition',
                          active
                            ? 'bg-cyan-500/25 border border-cyan-400/55 text-white shadow'
                            : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
                        )}
                      >
                        {t.icon}
                        <span className="truncate">{t.label}</span>
                      </button>
                    )
                  })}
                </div>

                {scopeTab === 'world' && (
                  <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 px-3 py-2.5 flex items-center gap-2.5 text-xs text-cyan-100">
                    <span className="text-lg shrink-0" aria-hidden="true">🌍</span>
                    <span className="font-bold leading-snug">
                      Destinos variados do planeta inteiro
                    </span>
                  </div>
                )}

                {scopeTab === 'continents' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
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
                              'min-h-[40px] px-3 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition',
                              active
                                ? 'bg-cyan-500/25 border-cyan-300/75 text-white shadow'
                                : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
                            )}
                          >
                            <span aria-hidden="true">{meta?.emoji || '🗺️'}</span>
                            <span>{c}</span>
                          </button>
                        )
                      })}
                    </div>
                    {allowedContinents.length > 0 ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            playSfx.click()
                            setAllowedContinents([])
                          }}
                          className="text-[11px] font-black text-cyan-300 hover:text-cyan-100 cursor-pointer"
                        >
                          Limpar (todos)
                        </button>
                      </div>
                    ) : (
                      <p className="text-[10px] text-slate-400">
                        Nenhum selecionado = planeta inteiro.
                      </p>
                    )}
                  </div>
                )}

                {scopeTab === 'country' && (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search
                        size={14}
                        aria-hidden="true"
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        id={countrySearchId}
                        type="text"
                        aria-label="Buscar país"
                        value={countrySearch}
                        onChange={e => setCountrySearch(e.target.value)}
                        placeholder="Buscar país pelo nome..."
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

                    {filteredCountries.length > 0 ? (
                      <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto geo-create-scroll pr-0.5">
                        {filteredCountries.map(c => {
                          const active = scopeCountry === c.code
                          return (
                            <button
                              key={c.code}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                playSfx.click()
                                setScopeCountry(active ? 'world' : c.code)
                                setAllowedContinents([])
                              }}
                              className={cn(
                                'min-h-[42px] px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-1.5 cursor-pointer transition',
                                active
                                  ? 'bg-cyan-500/22 border-cyan-300/75 text-white shadow'
                                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10 hover:border-white/20'
                              )}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="text-base leading-none shrink-0" aria-hidden="true">
                                  {c.flag}
                                </span>
                                <span className="text-[11px] font-bold truncate">{c.name}</span>
                              </span>
                              {active && (
                                <Check size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
                              )}
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-slate-950/60 border border-dashed border-white/15 py-5 px-3 text-center space-y-2">
                        <p className="text-[11px] font-bold text-slate-300">
                          Nenhum país encontrado.
                        </p>
                        <button
                          type="button"
                          onClick={() => setCountrySearch('')}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/45 text-[10px] font-black text-cyan-100 cursor-pointer"
                        >
                          Limpar busca
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Card 4: Recursos da Sala */}
              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block px-0.5">
                  Recursos da Sala
                </span>
                <div className="rounded-2xl bg-slate-900/75 border border-white/10 divide-y divide-white/[0.08] overflow-hidden">
                  <GeoSwitchRow
                    icon={
                      <Orbit
                        size={16}
                        className={useInfiniteEngine && infiniteEnabled ? 'text-cyan-300' : 'text-slate-500'}
                      />
                    }
                    iconContainerClass={
                      useInfiniteEngine && infiniteEnabled
                        ? 'bg-cyan-500/18 border-cyan-400/40'
                        : 'bg-slate-950/70 border-white/10'
                    }
                    title="Street View 360°"
                    description={
                      !infiniteEnabled
                        ? 'Desativado pela coordenação escolar'
                        : useInfiniteEngine
                          ? 'Ruas reais e exploração infinita'
                          : 'Modo lugares famosos e monumentos'
                    }
                    checked={useInfiniteEngine && infiniteEnabled}
                    disabled={!infiniteEnabled}
                    onColorClass="bg-cyan-400"
                    onChange={setUseInfiniteEngine}
                  />

                  <GeoSwitchRow
                    icon={
                      <Footprints
                        size={16}
                        className={
                          useInfiniteEngine && infiniteEnabled && allowStreetWalk
                            ? 'text-emerald-300'
                            : 'text-slate-500'
                        }
                      />
                    }
                    iconContainerClass={
                      useInfiniteEngine && infiniteEnabled && allowStreetWalk
                        ? 'bg-emerald-500/18 border-emerald-400/40'
                        : 'bg-slate-950/70 border-white/10'
                    }
                    title="Andar no 360°"
                    description={
                      !(useInfiniteEngine && infiniteEnabled)
                        ? 'Disponível com Street View 360° ativo'
                        : allowStreetWalk
                          ? 'Caminhada ilimitada e instantânea pelas ruas'
                          : 'Modo Fixo (No Move) — apenas girar 360°'
                    }
                    checked={useInfiniteEngine && infiniteEnabled && allowStreetWalk}
                    disabled={!(useInfiniteEngine && infiniteEnabled)}
                    onColorClass="bg-emerald-400"
                    onChange={setAllowStreetWalk}
                  />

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
            </div>
          </section>
        </div>

        {/* Sticky Pinned Footer */}
        <footer
          style={{ paddingBottom: 'max(0.875rem, env(safe-area-inset-bottom, 0px))' }}
          className="relative z-10 px-4 sm:px-6 pt-3 sm:py-3.5 border-t border-white/10 bg-[#040914]/98 sm:bg-[#040914]/95 backdrop-blur-md shrink-0"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Live Summary Chips */}
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className="w-10 h-10 rounded-xl sm:rounded-2xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-xl shrink-0"
              >
                {activeModeCard.emoji}
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs sm:text-sm font-black text-white truncate">
                    {activeModeCard.label}
                  </span>
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-full border text-[9px] font-black shrink-0',
                      effectivePrivate
                        ? 'bg-amber-500/18 border-amber-400/40 text-amber-200'
                        : 'bg-emerald-500/18 border-emerald-400/40 text-emerald-200'
                    )}
                  >
                    {effectivePrivate ? '🔒 PIN' : '🌐 Pública'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1 text-[10px] font-black tabular-nums">
                  <button
                    type="button"
                    onClick={() => setMobileStep('config')}
                    className="lg:cursor-default px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-200 cursor-pointer"
                  >
                    {isGlobalRace
                      ? `${totalMinutes}m total`
                      : isSurvival
                        ? `∞ · ${formatDurationShort(roundDurationSec)}`
                        : `${roundCount}r · ${formatDurationShort(roundDurationSec)}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileStep('mode')}
                    className="lg:cursor-default px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 cursor-pointer"
                  >
                    👥 {humanFormatBadge}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileStep('config')}
                    className="lg:cursor-default px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-200 cursor-pointer truncate max-w-[140px]"
                  >
                    {scopeSummaryLabel}
                  </button>
                  {useInfiniteEngine && infiniteEnabled && (
                    <button
                      type="button"
                      onClick={() => setMobileStep('config')}
                      className="lg:cursor-default px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 cursor-pointer"
                    >
                      🌍 360° · {allowStreetWalk ? 'Andar' : 'Fixo'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="hidden sm:inline-flex px-4 py-2.5 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-xs font-bold text-slate-200 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={handleSubmit}
                className="play-power-sheen w-full sm:w-auto min-h-[48px] sm:min-h-[42px] px-6 py-3 sm:py-2.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-slate-950 text-sm font-black inline-flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(34,211,238,0.32)] transition cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
              >
                {creating ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Plus size={16} aria-hidden="true" />
                )}
                <span>Abrir Lobby da Sala</span>
              </button>
            </div>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
