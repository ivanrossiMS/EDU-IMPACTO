'use client'

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Compass,
  Eye,
  Flag,
  Footprints,
  Globe,
  Landmark,
  Layers,
  Loader2,
  Maximize2,
  Orbit,
  Play,
  Search,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import {
  GEO_MEDAL_ORDER,
  GEO_MEDAL_TIERS,
  getAvailableCountries,
  getMedalMeta,
  getNextMedalInfo,
  reconcileSoloMedals,
  type GeoScopeSelection,
  type GeoSoloMedalRecord,
} from '@/lib/impacto-play/geoguess/scopes'
import { GEO_EVENT_MAP_VISION_IDS } from '@/lib/impacto-play/geoguess/geoEffectsConfig'
import {
  ALL_GEOGUESS_EVENT_IDS,
  ALL_GEOGUESS_POWER_IDS,
  ALL_GEO_CONTINENTS,
  CONTINENT_META,
  GEOGUESS_EVENTS,
  GEOGUESS_POWERS,
  countryCodeToFlagEmoji,
  type GeoContinent,
  type GeoEventId,
  type GeoModeId,
  type GeoPowerId,
} from '@/lib/impacto-play/geoguess/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

export type GeoSoloSetupTab = 'world' | 'famous' | 'continents' | 'countries'

type SoloWizardStep = 1 | 2 | 3

const WIZARD_STEPS: Array<{ id: SoloWizardStep; label: string; shortLabel: string; subtitle: string }> = [
  {
    id: 1,
    label: 'Destino',
    shortLabel: 'Destino',
    subtitle: 'Passo 1 de 3 · Escolha onde você quer explorar no planeta',
  },
  {
    id: 2,
    label: 'Partida',
    shortLabel: 'Partida',
    subtitle: 'Passo 2 de 3 · Escolha como quer jogar a partida',
  },
  {
    id: 3,
    label: 'Resumo',
    shortLabel: 'Resumo',
    subtitle: 'Passo 3 de 3 · Confira todas as configurações antes de iniciar',
  },
]

type CountrySortFilter = 'all' | 'medaled' | 'highest'

type PowerCategoryPreset = 'all' | 'mapa' | 'pistas' | 'taticos'
type EventCategoryPreset = 'all' | 'mapa_visao' | 'bonus_turbo'

const POWER_CATEGORY_MAP: Record<GeoPowerId, Exclude<PowerCategoryPreset, 'all'>> = {
  radar_continental: 'mapa',
  bussola_magica: 'mapa',
  distancia_fantasma: 'mapa',
  raio_geografico: 'mapa',
  palpite_duplo: 'mapa',
  detector_clima: 'pistas',
  dna_geografico: 'pistas',
  detetive_transito: 'pistas',
  rastreador_solar: 'pistas',
  passaporte_secreto: 'pistas',
  visao_historica: 'pistas',
  tempo_extra: 'taticos',
}

const POWER_PRESETS: Array<{ id: PowerCategoryPreset; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'mapa', label: 'Mapa' },
  { id: 'pistas', label: 'Pistas' },
  { id: 'taticos', label: 'Táticos' },
]

const EVENT_PRESETS: Array<{ id: EventCategoryPreset; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'mapa_visao', label: 'Mapa & Visão' },
  { id: 'bonus_turbo', label: 'Bônus & Ritmo' },
]

function getEventShortTag(eventId: GeoEventId): string {
  if (eventId === 'sinal_intermitente') return '10/20/30s'
  if (eventId === 'chefao_geografico') return '👑 Chefão'
  if (eventId === 'expedicao_continental') return 'Continente'
  if (eventId === 'planeta_em_chamas') return '🔥 Fogo'
  if (eventId === 'nevoa_misteriosa') return '🌫️ Névoa'
  if (eventId === 'mundo_sem_cores') return '🎞️ P&B'
  const ev = GEOGUESS_EVENTS[eventId]
  if (ev.scoreMultiplier && ev.scoreMultiplier > 1) return `${String(ev.scoreMultiplier).replace('.', ',')}× pts`
  if (ev.timeOverrideSec) return `${ev.timeOverrideSec}s`
  if (ev.isMapModifier) return 'Mapa'
  if (ev.isVisualModifier) return 'Visão'
  return 'Filtro'
}

interface GeoSoloSetupDialogProps {
  open: boolean
  initialTab?: GeoSoloSetupTab
  initialScope?: GeoScopeSelection | null
  allowedModes?: GeoModeId[]
  isStaff?: boolean
  soloMedals?: Record<string, GeoSoloMedalRecord>
  infiniteEnabled?: boolean
  defaultUseInfinite?: boolean
  schoolPowersEnabled?: boolean
  schoolEventsEnabled?: boolean
  availablePowers?: GeoPowerId[]
  availableEvents?: GeoEventId[]
  launching?: boolean
  onClose: () => void
  onStart: (payload: {
    mode: GeoModeId
    geoScope: GeoScopeSelection
    roundCount: number
    roundDurationSec: number
    useInfiniteEngine: boolean
    allowStreetWalk: boolean
    powersEnabled: boolean
    eventsEnabled: boolean
    allowedPowers: GeoPowerId[]
    allowedEvents: GeoEventId[]
  }) => void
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

function formatPts(value: number): string {
  return Math.max(0, Math.round(Number(value || 0))).toLocaleString('pt-BR')
}

function formatDurationLabel(sec: number): string {
  return sec >= 120 ? `${sec / 60}m` : `${sec}s`
}

const SOLO_ROUND_PACE_TAGS: Record<number, string> = {
  3: 'Expressa',
  5: 'Clássica',
  8: 'Longa',
  10: 'Maratona',
}

const SOLO_DURATION_PACE_TAGS: Record<number, string> = {
  30: 'Relâmpago',
  45: 'Ágil',
  60: 'Padrão',
  90: 'Calmo',
  120: 'Relaxado',
}

interface GeoOptionSwitchRowProps {
  icon: React.ReactNode
  iconContainerClass: string
  title: string
  description: string
  checked: boolean
  disabled?: boolean
  onColorClass?: string
  trailingAction?: React.ReactNode
  onChange: (checked: boolean) => void
}

const GeoOptionSwitchRow: React.FC<GeoOptionSwitchRowProps> = ({
  icon,
  iconContainerClass,
  title,
  description,
  checked,
  disabled = false,
  onColorClass = 'bg-cyan-400',
  trailingAction,
  onChange,
}) => {
  const switchId = useId()
  const titleId = useId()
  const descId = useId()

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-3">
      <div
        onClick={() => {
          if (disabled) return
          playSfx.click()
          onChange(!checked)
        }}
        className={cn(
          'flex items-center gap-3 min-w-0 flex-1 select-none',
          disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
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
          <span
            id={titleId}
            className="block text-[13px] font-black text-white leading-tight"
          >
            {title}
          </span>
          <span
            id={descId}
            className="block text-[11px] font-medium text-slate-400 leading-snug mt-0.5"
          >
            {description}
          </span>
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0 ml-auto">
        {trailingAction}

        <label
          htmlFor={switchId}
          className={cn(
            'relative inline-flex items-center shrink-0 select-none',
            disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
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
              'relative w-[54px] h-7 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-300 peer-focus-visible:outline-offset-2 border',
              checked
                ? cn(onColorClass, 'border-white/25')
                : 'bg-slate-800/95 border-white/15'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-200',
                checked ? 'translate-x-[27px]' : 'translate-x-[3px]'
              )}
            />
          </span>
        </label>
      </div>
    </div>
  )
}

const MedalBadge: React.FC<{
  record?: GeoSoloMedalRecord
  compact?: boolean
}> = ({ record, compact = false }) => {
  if (!record || record.medal === 'none') {
    return (
      <span className="inline-flex items-center whitespace-nowrap shrink-0 px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[10px] font-bold text-slate-400 leading-tight">
        Sem medalha
      </span>
    )
  }
  const meta = getMedalMeta(record.medal)
  if (!meta) return null
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-black leading-tight ${meta.badgeClass}`}
    >
      <span aria-hidden="true">{meta.emoji}</span>
      {!compact && <span>{meta.label}</span>}
      <span className="opacity-90 tabular-nums">{record.bestPct}%</span>
    </span>
  )
}

const ScoreProgressBar: React.FC<{
  pct: number
  accentColor?: string
  showTicks?: boolean
  size?: 'xs' | 'sm'
}> = ({ pct, accentColor, showTicks = false, size = 'xs' }) => {
  const safePct = Math.max(0, Math.min(100, Number(pct || 0)))
  const heightClass = size === 'sm' ? 'h-2' : 'h-1.5'
  const fillStyle: React.CSSProperties = accentColor
    ? {
        width: `${safePct}%`,
        background: `linear-gradient(90deg, ${accentColor}, #34d399)`,
      }
    : { width: `${safePct}%` }

  return (
    <div className={`relative w-full ${heightClass} rounded-full bg-white/[0.08] overflow-hidden`}>
      <div
        className={`h-full rounded-full transition-[width] duration-500 ease-out ${
          accentColor ? '' : 'bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400'
        }`}
        style={fillStyle}
      />
      {showTicks &&
        GEO_MEDAL_TIERS.map(tier => (
          <span
            key={tier.id}
            aria-hidden="true"
            title={`${tier.label} (≥ ${tier.minPct}%)`}
            className="absolute top-0 bottom-0 w-px bg-white/35 pointer-events-none"
            style={{ left: `${tier.minPct}%` }}
          />
        ))}
    </div>
  )
}

export const GeoSoloSetupDialog: React.FC<GeoSoloSetupDialogProps> = ({
  open,
  initialTab = 'world',
  initialScope = null,
  allowedModes,
  isStaff = false,
  soloMedals = {},
  infiniteEnabled = true,
  defaultUseInfinite = true,
  schoolPowersEnabled = true,
  schoolEventsEnabled = true,
  availablePowers,
  availableEvents,
  launching = false,
  onClose,
  onStart,
}) => {
  const dlgRef = useRef<HTMLDialogElement | null>(null)
  const bodyScrollRef = useRef<HTMLDivElement | null>(null)
  const scopeSectionRef = useRef<HTMLDivElement | null>(null)
  const scopeFirstTabRef = useRef<HTMLButtonElement | null>(null)
  const focusScopePendingRef = useRef(false)
  const visionCardRef = useRef<HTMLDivElement | null>(null)
  const visionFirstBtnRef = useRef<HTMLButtonElement | null>(null)
  const focusVisionPendingRef = useRef(false)
  const powerPickerId = useId()
  const eventPickerId = useId()
  const roundSelectId = useId()
  const durationSelectId = useId()
  const scopeErrorId = useId()
  const visionErrorId = useId()
  const prefersReducedMotion = Boolean(useReducedMotion())

  const [step, setStep] = useState<SoloWizardStep>(1)
  const [tab, setTab] = useState<GeoSoloSetupTab | null>(null)
  const [selectedScope, setSelectedScope] = useState<GeoScopeSelection | null>(null)
  const [scopeError, setScopeError] = useState(false)
  const [countrySearch, setCountrySearch] = useState('')
  const [continentFilter, setContinentFilter] = useState<'all' | GeoContinent>('all')
  const [countrySort, setCountrySort] = useState<CountrySortFilter>('all')
  const [roundCount, setRoundCount] = useState(5)
  const [roundDurationSec, setRoundDurationSec] = useState(60)
  const [useInfinite, setUseInfinite] = useState<boolean | null>(null)
  const [allowStreetWalk, setAllowStreetWalk] = useState(false)
  const [visionError, setVisionError] = useState(false)

  const scopeSelectionMissing = selectedScope === null
  const requiresVisionSelection = selectedScope?.type !== 'famous' && infiniteEnabled
  const visionSelectionMissing = requiresVisionSelection && useInfinite === null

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

  const schoolPowerKey = schoolPowerPool.join(',')
  const schoolEventKey = schoolEventPool.join(',')

  const [powersEnabled, setPowersEnabled] = useState<boolean>(false)
  const [selectedPowers, setSelectedPowers] = useState<GeoPowerId[]>(() => [...schoolPowerPool])
  const [showPowerPicker, setShowPowerPicker] = useState(false)

  const [eventsEnabled, setEventsEnabled] = useState<boolean>(false)
  const [selectedEvents, setSelectedEvents] = useState<GeoEventId[]>(() => [...schoolEventPool])
  const [showEventPicker, setShowEventPicker] = useState(false)

  // Keep user toggles intact across open/close, only syncing when school rules/pools actually change
  useEffect(() => {
    if (!schoolPowersEnabled || schoolPowerPool.length === 0) {
      setPowersEnabled(false)
      setSelectedPowers([])
      setShowPowerPicker(false)
    } else {
      setSelectedPowers(prev => {
        const filtered = prev.filter(id => schoolPowerPool.includes(id))
        return filtered.length > 0 ? filtered : [...schoolPowerPool]
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolPowersEnabled, schoolPowerKey])

  useEffect(() => {
    if (!schoolEventsEnabled || schoolEventPool.length === 0) {
      setEventsEnabled(false)
      setSelectedEvents([])
      setShowEventPicker(false)
    } else {
      setSelectedEvents(prev => {
        const filtered = prev.filter(id => schoolEventPool.includes(id))
        return filtered.length > 0 ? filtered : [...schoolEventPool]
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolEventsEnabled, schoolEventKey])

  const countries = useMemo(() => getAvailableCountries(), [])
  const countriesByCode = useMemo(
    () => new Map(countries.map(c => [c.code, c])),
    [countries]
  )

  const continentStats = useMemo(() => {
    const map = new Map<GeoContinent, { countryCount: number; areaCount: number }>()
    for (const cont of ALL_GEO_CONTINENTS) {
      map.set(cont, { countryCount: 0, areaCount: 0 })
    }
    for (const c of countries) {
      const entry = map.get(c.continent)
      if (entry) {
        entry.countryCount += 1
        entry.areaCount += c.totalCount
      }
    }
    return map
  }, [countries])

  const totalTargets = 2 + ALL_GEO_CONTINENTS.length + countries.length
  const matchMaxPossible = roundCount * 5000

  useEffect(() => {
    if (!open) return
    setStep(1)
    setTab(null)
    setSelectedScope(null)
    setScopeError(false)
    focusScopePendingRef.current = false
    setCountrySearch('')
    setRoundCount(5)
    setRoundDurationSec(60)
    setPowersEnabled(false)
    setShowPowerPicker(false)
    setEventsEnabled(false)
    setShowEventPicker(false)
    setUseInfinite(null)
    setAllowStreetWalk(false)
    setVisionError(false)
    focusVisionPendingRef.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialScope])

  useEffect(() => {
    if ((focusVisionPendingRef.current && step === 2) || (focusScopePendingRef.current && step === 1)) return
    bodyScrollRef.current?.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    })
  }, [step, prefersReducedMotion])

  useEffect(() => {
    if (!requiresVisionSelection) setVisionError(false)
  }, [requiresVisionSelection])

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

  // Light-dismiss pointer fallback for browsers without <dialog closedby="any"> (Safari)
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

  const normalizedSoloMedals = useMemo(
    () => reconcileSoloMedals(soloMedals),
    [soloMedals]
  )

  const filteredCountries = useMemo(() => {
    const q = countrySearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    const list = countries.filter(c => {
      if (continentFilter !== 'all' && c.continent !== continentFilter) return false
      if (countrySort === 'medaled') {
        const rec = normalizedSoloMedals[`country:${c.code}`]
        if (!rec || rec.medal === 'none') return false
      }
      if (!q) return true
      const normName = c.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      return normName.includes(q) || c.code.toLowerCase().includes(q)
    })

    if (countrySort === 'highest') {
      return [...list].sort((a, b) => {
        const recA = normalizedSoloMedals[`country:${a.code}`]
        const recB = normalizedSoloMedals[`country:${b.code}`]
        const pctDiff = (recB?.bestPct || 0) - (recA?.bestPct || 0)
        if (pctDiff !== 0) return pctDiff
        const scoreDiff = (recB?.bestScore || 0) - (recA?.bestScore || 0)
        if (scoreDiff !== 0) return scoreDiff
        return a.name.localeCompare(b.name, 'pt-BR')
      })
    }

    if (useInfinite === false) {
      return [...list].sort((a, b) => {
        if (a.code === 'BR') return -1
        if (b.code === 'BR') return 1
        if (a.curatedCount > 0 && b.curatedCount === 0) return -1
        if (b.curatedCount > 0 && a.curatedCount === 0) return 1
        if (b.curatedCount !== a.curatedCount) return b.curatedCount - a.curatedCount
        return a.name.localeCompare(b.name, 'pt-BR')
      })
    }

    return list
  }, [countries, countrySearch, continentFilter, countrySort, normalizedSoloMedals, useInfinite])

  const medalCounts = useMemo(() => {
    const counts = { platinum: 0, gold: 0, silver: 0, bronze: 0, total: 0 }
    for (const [key, r] of Object.entries(normalizedSoloMedals || {})) {
      if (!r?.medal || r.medal === 'none') continue
      if (key.startsWith('brazil_region:') || key.startsWith('challenge:')) continue
      counts[r.medal] += 1
      counts.total += 1
    }
    return counts
  }, [normalizedSoloMedals])

  const conqueredContinentsCount = useMemo(() => {
    return ALL_GEO_CONTINENTS.filter(cont => {
      const rec = normalizedSoloMedals[`continent:${cont}`]
      return rec && rec.medal !== 'none'
    }).length
  }, [normalizedSoloMedals])

  const selectedKey = selectedScope
    ? selectedScope.type === 'country' && selectedScope.countryCode
      ? `country:${selectedScope.countryCode.toUpperCase()}`
      : selectedScope.type === 'continent'
        ? `continent:${selectedScope.value}`
        : selectedScope.type === 'famous'
          ? 'famous'
          : 'world'
    : null
  const selectedRecord = selectedKey ? normalizedSoloMedals[selectedKey] : undefined
  const famousRecord = normalizedSoloMedals.famous
  const famousBestPct = famousRecord?.bestPct || 0
  const famousNextInfo = getNextMedalInfo(famousBestPct)
  const famousNextPctGap = famousNextInfo.nextTier
    ? Math.max(1, famousNextInfo.minPct - famousBestPct)
    : 0
  const worldRecord = normalizedSoloMedals.world
  const worldBestPct = worldRecord?.bestPct || 0
  const worldNextInfo = getNextMedalInfo(worldBestPct)
  const worldHasConsistentPair = Boolean(
    worldRecord &&
      Number(worldRecord.maxPossibleScore || 0) > 0 &&
      Number(worldRecord.bestScore || 0) <= Number(worldRecord.maxPossibleScore || 0)
  )
  const worldNextPctGap = worldNextInfo.nextTier
    ? Math.max(1, worldNextInfo.minPct - worldBestPct)
    : 0
  const worldNextTargetPts = worldNextInfo.nextTier
    ? Math.ceil((matchMaxPossible * worldNextInfo.minPct) / 100)
    : 0

  const selectedBadgeIcon = useMemo(() => {
    if (!selectedScope) return '🧭'
    if (selectedScope.type === 'famous') {
      return '🏛️'
    }
    if (selectedScope.type === 'country' && selectedScope.countryCode) {
      return countryCodeToFlagEmoji(selectedScope.countryCode)
    }
    if (selectedScope.type === 'continent') {
      const meta = CONTINENT_META[selectedScope.value as GeoContinent]
      return meta?.emoji || '🗺️'
    }
    return '🌍'
  }, [selectedScope])

  const selectedSubMeta = useMemo(() => {
    if (!selectedScope) return null
    if (selectedScope.type === 'famous') {
      return 'Monumentos e ícones mundiais • 2D com zoom'
    }
    if (selectedScope.type === 'country' && selectedScope.countryCode) {
      const info = countriesByCode.get(selectedScope.countryCode.toUpperCase())
      if (!info) return null
      return useInfinite !== false && infiniteEnabled && info.infiniteCount > 0
        ? `${info.continent} • ${info.curatedCount} famosos · ${info.infiniteCount} zonas 360°`
        : `${info.continent} • ${info.curatedCount} famosos`
    }
    if (selectedScope.type === 'continent') {
      const stats = continentStats.get(selectedScope.value as GeoContinent)
      return stats
        ? `${stats.countryCount} ${stats.countryCount === 1 ? 'país' : 'países'} • ${stats.areaCount} áreas`
        : null
    }
    return 'Planeta inteiro'
  }, [selectedScope, countriesByCode, continentStats, useInfinite, infiniteEnabled])

  const handleTabChange = useCallback(
    (nextTab: GeoSoloSetupTab) => {
      playSfx.click()
      setTab(nextTab)
      setScopeError(false)
      if (nextTab === 'world') {
        setSelectedScope({ type: 'world', value: 'world', label: 'Todo o Mundo' })
      } else if (nextTab === 'famous') {
        setSelectedScope({ type: 'famous', value: 'famous', label: 'Lugares Famosos' })
      } else if (nextTab === 'continents') {
        setSelectedScope(prev => (prev?.type === 'continent' ? prev : null))
      } else if (nextTab === 'countries') {
        setSelectedScope(prev => (prev?.type === 'country' ? prev : null))
      }
    },
    []
  )

  // Power toggles & presets
  const handleMasterPowersToggle = (checked: boolean) => {
    if (!schoolPowersEnabled || schoolPowerPool.length === 0) return
    if (!checked) {
      setPowersEnabled(false)
      setShowPowerPicker(false)
    } else {
      setPowersEnabled(true)
      setSelectedPowers(prev => (prev.length > 0 ? prev : [...schoolPowerPool]))
    }
  }

  const handleTogglePower = (powerId: GeoPowerId) => {
    playSfx.click()
    if (!powersEnabled) {
      setPowersEnabled(true)
      setSelectedPowers([powerId])
      return
    }
    setSelectedPowers(prev => {
      const exists = prev.includes(powerId)
      const next = exists ? prev.filter(p => p !== powerId) : [...prev, powerId]
      if (next.length === 0) {
        setPowersEnabled(false)
        setShowPowerPicker(false)
      }
      return next
    })
  }

  const handlePowerPreset = (preset: PowerCategoryPreset) => {
    playSfx.click()
    const next =
      preset === 'all'
        ? [...schoolPowerPool]
        : schoolPowerPool.filter(id => POWER_CATEGORY_MAP[id] === preset)
    if (next.length === 0) return
    setPowersEnabled(true)
    setSelectedPowers(next)
  }

  // Event (Arena Effects) toggles & presets
  const handleMasterEventsToggle = (checked: boolean) => {
    if (!schoolEventsEnabled || schoolEventPool.length === 0) return
    if (!checked) {
      setEventsEnabled(false)
      setShowEventPicker(false)
    } else {
      setEventsEnabled(true)
      setSelectedEvents(prev => (prev.length > 0 ? prev : [...schoolEventPool]))
    }
  }

  const handleToggleEvent = (eventId: GeoEventId) => {
    playSfx.click()
    if (!eventsEnabled) {
      setEventsEnabled(true)
      setSelectedEvents([eventId])
      return
    }
    setSelectedEvents(prev => {
      const exists = prev.includes(eventId)
      const next = exists ? prev.filter(ev => ev !== eventId) : [...prev, eventId]
      if (next.length === 0) {
        setEventsEnabled(false)
        setShowEventPicker(false)
      }
      return next
    })
  }

  const handleEventPreset = (preset: EventCategoryPreset) => {
    playSfx.click()
    const next =
      preset === 'all'
        ? [...schoolEventPool]
        : schoolEventPool.filter(id => {
            if (preset === 'mapa_visao') return GEO_EVENT_MAP_VISION_IDS.includes(id)
            return !GEO_EVENT_MAP_VISION_IDS.includes(id)
          })
    if (next.length === 0) return
    setEventsEnabled(true)
    setSelectedEvents(next)
  }

  const promptScopeSelection = () => {
    setScopeError(true)
    if (step !== 1) {
      focusScopePendingRef.current = true
      setStep(1)
      return
    }
    window.requestAnimationFrame(() => {
      scopeSectionRef.current?.scrollIntoView({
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

  const handleStepChange = (nextStep: SoloWizardStep) => {
    if (nextStep === step) return
    if (nextStep > 1 && scopeSelectionMissing) {
      playSfx.click()
      promptScopeSelection()
      return
    }
    if (nextStep === 3 && visionSelectionMissing) {
      playSfx.click()
      promptVisionSelection()
      return
    }
    playSfx.click()
    setStep(nextStep)
  }

  const handleLaunch = () => {
    if (!selectedScope) {
      playSfx.click()
      promptScopeSelection()
      return
    }
    if (visionSelectionMissing) {
      playSfx.click()
      promptVisionSelection()
      return
    }
    const dlg = dlgRef.current
    if (dlg?.open) {
      dlg.removeAttribute('data-closing')
      dlg.close()
    }
    const isFamousScope = selectedScope.type === 'famous'
    const wantsBrazil =
      selectedScope.type === 'country' && selectedScope.countryCode === 'BR'
    const brazilAllowed =
      isStaff || !Array.isArray(allowedModes) || allowedModes.includes('brasil_explorer')
    const mode: GeoModeId = wantsBrazil && brazilAllowed ? 'brasil_explorer' : 'explorador_mundial'
    const finalPowersOn = powersEnabled && schoolPowersEnabled && selectedPowers.length > 0
    const finalEventsOn = eventsEnabled && schoolEventsEnabled && selectedEvents.length > 0
    const effective360 = !isFamousScope && infiniteEnabled && useInfinite === true
    onStart({
      mode,
      geoScope: selectedScope,
      roundCount,
      roundDurationSec,
      useInfiniteEngine: effective360,
      allowStreetWalk: effective360,
      powersEnabled: finalPowersOn,
      eventsEnabled: finalEventsOn,
      allowedPowers: finalPowersOn ? selectedPowers : [],
      allowedEvents: finalEventsOn ? selectedEvents : [],
    })
  }

  const tabs: Array<{ id: GeoSoloSetupTab; label: string; mobileLabel: string; icon: React.ReactNode; count?: number }> = [
    { id: 'world', label: 'Todo o Mundo', mobileLabel: 'Mundo', icon: <Globe size={13} className="shrink-0" /> },
    { id: 'famous', label: 'Lugares Famosos', mobileLabel: 'Famosos', icon: <Landmark size={13} className="shrink-0" /> },
    { id: 'continents', label: 'Continentes', mobileLabel: 'Continentes', icon: <Compass size={13} className="shrink-0" />, count: ALL_GEO_CONTINENTS.length },
    { id: 'countries', label: 'Países', mobileLabel: 'Países', icon: <Flag size={13} className="shrink-0" />, count: countries.length },
  ]

  const motionSpring = prefersReducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 460, damping: 36, mass: 0.85 }

  const activePowersCount = powersEnabled ? selectedPowers.length : 0
  const activeEventsCount = eventsEnabled ? selectedEvents.length : 0
  const powersAvailable = schoolPowersEnabled && schoolPowerPool.length > 0
  const eventsAvailable = schoolEventsEnabled && schoolEventPool.length > 0

  const activeStepMeta = WIZARD_STEPS.find(s => s.id === step) || WIZARD_STEPS[0]
  const progressPct = (step / 3) * 100

  return (
    <dialog
      ref={dlgRef}
      aria-labelledby="geo-solo-setup-title"
      {...({ closedby: 'any' } as any)}
      onClose={() => {
        if (open) onClose()
      }}
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      className="geo-solo-dialog"
    >
      <div className="relative flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92dvh] rounded-none sm:rounded-[2rem] bg-[#050c1a]/98 sm:bg-[#050c1a]/95 border-0 sm:border border-cyan-400/30 text-white shadow-[0_32px_90px_rgba(2,6,23,0.92),0_0_54px_rgba(6,182,212,0.16)] overflow-hidden">
        {/* Ambient Decorative Layers */}
        <div
          aria-hidden="true"
          className="hidden sm:block pointer-events-none h-[3px] w-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-300 shrink-0"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none play-arena-grid-bg absolute inset-0 opacity-[0.12]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 w-72 h-72 rounded-full bg-cyan-500/18 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 w-72 h-72 rounded-full bg-emerald-500/14 blur-3xl"
        />

        {/* Header + 3-Step Visual Stepper */}
        <header
          className="geo-modal-header relative z-10 px-4 sm:px-6 pt-3 pb-3 sm:pt-4 border-b border-white/[0.08] space-y-3 bg-gradient-to-r from-cyan-950/45 via-transparent to-emerald-950/30 shrink-0"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-[10px] font-black uppercase tracking-wider text-cyan-200">
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="geo-solo-beacon-ping absolute inline-flex h-full w-full rounded-full bg-cyan-300 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
                </span>
                <Compass size={11} className="shrink-0" aria-hidden="true" />
                <span>Modo Solo</span>
              </div>

              <h2
                id="geo-solo-setup-title"
                className="text-lg sm:text-[1.4rem] font-black text-white play-display tracking-tight leading-tight [text-wrap:balance]"
              >
                Nova Expedição{' '}
                <span className="bg-gradient-to-r from-cyan-300 via-sky-200 to-emerald-300 bg-clip-text text-transparent">
                  Solo
                </span>
              </h2>

              <p className="text-[11px] sm:text-xs text-slate-300/90 font-medium leading-snug">
                {activeStepMeta.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950/80 border border-white/10 text-[11px] font-black tabular-nums"
                aria-label="Resumo de medalhas conquistadas"
              >
                <span className="text-cyan-200 inline-flex items-center gap-0.5" title="Platina">
                  <span aria-hidden="true">💎</span>
                  {medalCounts.platinum}
                </span>
                <span className="text-amber-300 inline-flex items-center gap-0.5" title="Ouro">
                  <span aria-hidden="true">🥇</span>
                  {medalCounts.gold}
                </span>
                <span className="text-slate-200 inline-flex items-center gap-0.5" title="Prata">
                  <span aria-hidden="true">🥈</span>
                  {medalCounts.silver}
                </span>
                <span className="text-orange-300 inline-flex items-center gap-0.5" title="Bronze">
                  <span aria-hidden="true">🥉</span>
                  {medalCounts.bronze}
                </span>
                <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />
                <span className="text-[10px] font-bold text-slate-300">
                  {medalCounts.total}/{totalTargets}
                </span>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-9 sm:h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-slate-200 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mobile compact medal tally */}
          <div
            className="flex sm:hidden items-center justify-between px-2.5 py-1 rounded-xl bg-slate-950/75 border border-white/[0.08] text-[10.5px] font-black tabular-nums"
            aria-label="Resumo de medalhas conquistadas"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-cyan-200 inline-flex items-center gap-0.5">
                <span aria-hidden="true">💎</span>
                {medalCounts.platinum}
              </span>
              <span className="text-amber-300 inline-flex items-center gap-0.5">
                <span aria-hidden="true">🥇</span>
                {medalCounts.gold}
              </span>
              <span className="text-slate-200 inline-flex items-center gap-0.5">
                <span aria-hidden="true">🥈</span>
                {medalCounts.silver}
              </span>
              <span className="text-orange-300 inline-flex items-center gap-0.5">
                <span aria-hidden="true">🥉</span>
                {medalCounts.bronze}
              </span>
            </div>
            <span className="text-[10px] font-bold text-slate-300">
              {medalCounts.total}/{totalTargets}
            </span>
          </div>

          {/* Interactive 3-Step Navigation */}
          <nav aria-label="Passos da configuração" className="space-y-1.5">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-950/80 border border-white/10">
              {WIZARD_STEPS.map(s => {
                const isActive = step === s.id
                const isDone = s.id < step
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-current={isActive ? 'step' : undefined}
                    onClick={() => handleStepChange(s.id)}
                    className={cn(
                      'relative z-10 px-2 py-2 min-h-[38px] rounded-xl text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300',
                      isActive
                        ? 'text-white'
                        : isDone
                          ? 'text-emerald-200 hover:text-white'
                          : 'text-slate-400 hover:text-slate-200'
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="geo-solo-step-pill"
                        transition={motionSpring}
                        aria-hidden="true"
                        className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-cyan-500/30 via-sky-500/25 to-emerald-500/25 border border-cyan-400/55 shadow-[0_0_20px_rgba(34,211,238,0.2)]"
                      />
                    )}
                    <span
                      className={cn(
                        'w-5 h-5 rounded-full text-[10px] font-black inline-flex items-center justify-center shrink-0 border tabular-nums',
                        isActive
                          ? 'bg-cyan-400/25 border-cyan-300/60 text-cyan-100'
                          : isDone
                            ? 'bg-emerald-500/25 border-emerald-400/55 text-emerald-200'
                            : 'bg-white/[0.06] border-white/12 text-slate-400'
                      )}
                    >
                      {isDone ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : s.id}
                    </span>
                    <span className="sm:hidden truncate">{s.shortLabel}</span>
                    <span className="hidden sm:inline truncate">{s.label}</span>
                  </button>
                )
              })}
            </div>
            <div className="h-1 rounded-full bg-white/[0.07] overflow-hidden" aria-hidden="true">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-[width] duration-300 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </nav>
        </header>

        {/* Single Scrollable Step Body */}
        <div
          ref={bodyScrollRef}
          className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain geo-solo-scroll px-4 sm:px-6 py-4"
        >
          <AnimatePresence mode="wait" initial={false}>
            {/* STEP 1: DESTINO NO PLANETA */}
            {step === 1 && (
              <motion.section
                key="wizard-step-1"
                aria-label="Passo 1: Escolha o destino no planeta"
                initial={prefersReducedMotion ? false : { opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 12 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-cyan-500/20 border border-cyan-400/45 text-[10px] font-black text-cyan-200 inline-flex items-center justify-center tabular-nums shrink-0">
                      1
                    </span>
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-200 truncate">
                      Onde você quer explorar?
                    </h3>
                    {selectedScope === null ? (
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
                  <span className="text-[10px] font-bold text-slate-500 hidden sm:inline shrink-0">
                    Medalha & recorde próprio por destino
                  </span>
                </div>

                {/* Animated Segmented Tabs */}
                <div ref={scopeSectionRef} className="space-y-2">
                  <div
                    role="tablist"
                    aria-label="Tipo de destino"
                    aria-invalid={scopeError ? 'true' : 'false'}
                    aria-describedby={scopeError ? scopeErrorId : undefined}
                    className={cn(
                      'grid grid-cols-2 sm:grid-cols-4 p-1 rounded-2xl bg-slate-950/85 border gap-1 transition-colors',
                      scopeError
                        ? 'border-rose-400/70 ring-2 ring-rose-400/25'
                        : 'border-white/10'
                    )}
                  >
                    {tabs.map((t, idx) => {
                      const active = tab === t.id
                      return (
                        <button
                          key={t.id}
                          ref={
                            idx === 0
                              ? el => {
                                  scopeFirstTabRef.current = el
                                  if (el && focusScopePendingRef.current) {
                                    focusScopePendingRef.current = false
                                    scopeSectionRef.current?.scrollIntoView({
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
                          onClick={() => handleTabChange(t.id)}
                          className={`relative z-10 px-1.5 sm:px-3 py-2 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="geo-solo-tab-pill"
                              transition={motionSpring}
                              aria-hidden="true"
                              className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-cyan-500/30 via-sky-500/25 to-emerald-500/25 border border-cyan-400/55 shadow-[0_0_24px_rgba(34,211,238,0.22)]"
                            />
                          )}
                          <span className={active ? 'text-cyan-300 hidden min-[390px]:inline-flex' : 'text-slate-400 hidden min-[390px]:inline-flex'}>
                            {t.icon}
                          </span>
                          <span className="sm:hidden">{t.mobileLabel}</span>
                          <span className="hidden sm:inline">{t.label}</span>
                          {typeof t.count === 'number' && (
                            <span
                              className={`px-1 sm:px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] font-black tabular-nums leading-none ${
                                active
                                  ? 'bg-cyan-400/25 text-cyan-100'
                                  : 'bg-white/[0.06] text-slate-400'
                              }`}
                            >
                              {t.count}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                  {scopeError && (
                    <p
                      id={scopeErrorId}
                      role="alert"
                      className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5"
                    >
                      <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
                      <span>
                        {tab === 'continents'
                          ? 'Selecione um continente para continuar.'
                          : tab === 'countries'
                            ? 'Selecione um país para continuar.'
                            : 'Escolha onde você quer explorar para continuar.'}
                      </span>
                    </p>
                  )}
                </div>

                {/* Tab Content */}
                <AnimatePresence mode="wait" initial={false}>
                {tab === null && (
                  <motion.div
                    key="tab-empty"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className={cn(
                      'rounded-2xl sm:rounded-3xl border border-dashed py-12 px-5 text-center space-y-3 transition-colors',
                      scopeError
                        ? 'bg-rose-950/15 border-rose-400/60'
                        : 'bg-slate-900/45 border-white/15'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mx-auto w-12 h-12 rounded-2xl border flex items-center justify-center',
                        scopeError
                          ? 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                          : 'bg-cyan-500/12 border-cyan-400/30 text-cyan-300'
                      )}
                    >
                      <Compass size={24} />
                    </span>
                    <div className="space-y-1 max-w-sm mx-auto">
                      <h4 className="text-sm font-black text-white">
                        Selecione um destino acima
                      </h4>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Escolha <strong className="text-slate-200">Todo o Mundo</strong>,{' '}
                        <strong className="text-slate-200">Lugares Famosos</strong>, um{' '}
                        <strong className="text-slate-200">Continente</strong> ou um{' '}
                        <strong className="text-slate-200">País</strong> para continuar.
                      </p>
                    </div>
                  </motion.div>
                )}
                {/* TAB: TODO O MUNDO */}
                {tab === 'world' && (
                  <motion.div
                    key="tab-world"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-3"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setScopeError(false)
                        setSelectedScope({ type: 'world', value: 'world', label: 'Todo o Mundo' })
                      }}
                      className={`group relative w-full text-left rounded-2xl sm:rounded-3xl p-4 sm:p-5 border overflow-hidden transition cursor-pointer bg-gradient-to-br from-cyan-500/20 via-[#0a1d35]/92 to-emerald-950/60 ${
                        selectedScope?.type === 'world'
                          ? 'border-cyan-300/80 ring-2 ring-cyan-400/35 shadow-[0_18px_48px_rgba(6,182,212,0.22)]'
                          : 'border-white/15 hover:border-cyan-400/55'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none hidden sm:flex absolute -right-8 -top-8 w-44 h-44 items-center justify-center opacity-50"
                      >
                        <div className="geo-orbit-spin absolute inset-2 rounded-full border border-dashed border-cyan-300/35" />
                        <div className="geo-orbit-spin-reverse absolute inset-7 rounded-full border border-emerald-300/30" />
                        <div className="w-20 h-20 rounded-full bg-gradient-to-br from-cyan-400/25 via-sky-500/15 to-emerald-400/25 blur-md" />
                        <span className="absolute text-5xl drop-shadow-[0_0_24px_rgba(56,189,248,0.5)]">
                          🌍
                        </span>
                      </div>

                      <div className="relative z-10 space-y-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-2.5">
                          <div className="space-y-1 max-w-md sm:pr-24">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="sm:hidden text-xl" aria-hidden="true">🌍</span>
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-400/20 border border-cyan-300/40 text-[10px] font-black uppercase tracking-wider text-cyan-100">
                                <Sparkles size={10} /> Desafio Global
                              </span>
                              {selectedScope?.type === 'world' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/45 text-[10px] font-black text-emerald-100">
                                  <Check size={10} /> Selecionado
                                </span>
                              )}
                            </div>
                            <h3 className="text-xl sm:text-2xl font-black text-white play-display tracking-tight">
                              Todo o Mundo
                            </h3>
                            <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
                              Qualquer continente, qualquer país! Conquiste sua medalha global somando a maior precisão possível.
                            </p>
                          </div>

                          <div className="sm:pr-20">
                            <MedalBadge record={worldRecord} />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5 min-w-0">
                            <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                              Recorde Máximo
                            </div>
                            <div className="mt-0.5 text-sm sm:text-lg font-black text-emerald-300 tabular-nums leading-tight truncate">
                              {formatPts(worldRecord?.bestScore || 0)}{' '}
                              <span className="hidden sm:inline text-[10px] font-bold text-slate-400">pts</span>
                            </div>
                            <div className="text-[9px] sm:text-[10px] font-bold text-slate-500 tabular-nums truncate">
                              {!worldRecord ? (
                                `de ${formatPts(matchMaxPossible)}`
                              ) : worldHasConsistentPair ? (
                                <>
                                  de {formatPts(worldRecord.maxPossibleScore)}
                                  {worldRecord.maxPossibleScore % 5000 === 0 && (
                                    <span className="hidden sm:inline">
                                      {' '}· {worldRecord.maxPossibleScore / 5000} rod.
                                    </span>
                                  )}
                                </>
                              ) : (
                                `${worldBestPct}% de precisão`
                              )}
                            </div>
                          </div>

                          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5 min-w-0">
                            <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                              Melhor Precisão
                            </div>
                            <div className="mt-0.5 text-sm sm:text-lg font-black text-cyan-200 tabular-nums leading-tight">
                              {worldBestPct}%
                            </div>
                            <div className="text-[9px] sm:text-[10px] font-bold text-slate-500 truncate">
                              {worldRecord?.medal === 'platinum' || !worldNextInfo.nextTier
                                ? 'Nível máximo'
                                : `Meta: ${worldNextInfo.emoji} ${worldNextInfo.minPct}%`}
                            </div>
                          </div>

                          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5 min-w-0">
                            <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                              Expedições
                            </div>
                            <div className="mt-0.5 text-sm sm:text-lg font-black text-white tabular-nums leading-tight">
                              {worldRecord?.attempts || 0}
                            </div>
                            <div className="text-[9px] sm:text-[10px] font-bold text-slate-500 truncate">
                              {(worldRecord?.attempts || 0) === 1 ? 'partida' : 'partidas'}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <ScoreProgressBar pct={worldBestPct} size="sm" showTicks />
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-slate-300">
                            <span className="leading-snug">
                              {worldRecord?.medal === 'platinum' || !worldNextInfo.nextTier
                                ? '💎 Platina Máxima alcançada no Mundo!'
                                : worldBestPct > 0
                                  ? `Faltam +${worldNextPctGap}% para ${worldNextInfo.emoji} ${worldNextInfo.label} (meta ≥${worldNextInfo.minPct}% · ${formatPts(worldNextTargetPts)} pts em ${roundCount} rod.)`
                                  : `Alcance ≥${worldNextInfo.minPct}% para ${worldNextInfo.emoji} ${worldNextInfo.label} (${formatPts(worldNextTargetPts)} pts em ${roundCount} rod.)`}
                            </span>
                            <span className="tabular-nums text-cyan-200 shrink-0">{worldBestPct}%</span>
                          </div>
                        </div>
                      </div>
                    </button>

                    {/* 4 Medal Tier Cards */}
                    <section
                      aria-label="Metas de medalhas"
                      className="rounded-xl bg-slate-950/45 border border-white/[0.06] px-2.5 py-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[9.5px] font-bold text-slate-400/90 px-0.5">
                        <span className="uppercase tracking-wider font-extrabold truncate">
                          Metas por precisão (%) • {roundCount} rod. (máx. {formatPts(matchMaxPossible)} pts)
                        </span>
                        <span className="hidden sm:inline text-slate-500 shrink-0">
                          Mundo, Continentes e Países
                        </span>
                      </div>
                      <ul className="grid grid-cols-4 gap-1.5">
                        {GEO_MEDAL_TIERS.map(m => {
                          const requiredPts = Math.ceil((matchMaxPossible * m.minPct) / 100)
                          const achieved =
                            worldRecord &&
                            GEO_MEDAL_ORDER[worldRecord.medal] >= GEO_MEDAL_ORDER[m.id]
                          return (
                            <li
                              key={m.id}
                              title={`${m.label}: ≥${m.minPct}% (${formatPts(requiredPts)} pts)`}
                              className={`relative rounded-lg border px-1.5 py-1.5 sm:px-2 text-center overflow-hidden transition min-w-0 ${
                                achieved
                                  ? 'bg-white/[0.045] text-white'
                                  : 'bg-slate-950/55 border-white/[0.06] text-slate-300'
                              }`}
                              style={
                                achieved
                                  ? {
                                      borderColor: `${m.color}38`,
                                    }
                                  : undefined
                              }
                            >
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px]"
                                style={{
                                  backgroundColor: m.color,
                                  opacity: achieved ? 0.65 : 0.22,
                                }}
                              />
                              <div className="inline-flex items-center justify-center gap-0.5 max-w-full min-w-0">
                                <span className="text-[11px] leading-none shrink-0" aria-hidden="true">
                                  {m.emoji}
                                </span>
                                <span
                                  className="text-[10px] font-bold tracking-tight truncate"
                                  style={{ color: achieved ? '#ffffff' : `${m.color}cc` }}
                                >
                                  {m.label}
                                </span>
                                {achieved && (
                                  <Check
                                    size={9}
                                    className="text-emerald-300 shrink-0"
                                    aria-label="Conquistada"
                                  />
                                )}
                              </div>
                              <div className="text-[10.5px] sm:text-[11px] font-black text-white/95 tabular-nums leading-tight mt-0.5 truncate">
                                ≥{m.minPct}%
                              </div>
                              <div className="text-[9px] font-semibold text-slate-400 tabular-nums leading-none mt-0.5 truncate">
                                {formatPts(requiredPts)}
                                <span className="ml-0.5 hidden sm:inline">pts</span>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  </motion.div>
                )}

                {/* TAB: LUGARES FAMOSOS (2D ajustado à tela com zoom) */}
                {tab === 'famous' && (
                  <motion.div
                    key="tab-famous"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-3"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setScopeError(false)
                        setSelectedScope({ type: 'famous', value: 'famous', label: 'Lugares Famosos' })
                      }}
                      className={`group relative w-full text-left rounded-2xl sm:rounded-3xl p-4 sm:p-5 border overflow-hidden transition cursor-pointer bg-gradient-to-br from-amber-500/20 via-[#1d1607]/90 to-orange-950/55 ${
                        selectedScope?.type === 'famous'
                          ? 'border-amber-300/80 ring-2 ring-amber-400/35 shadow-[0_18px_48px_rgba(245,158,11,0.22)]'
                          : 'border-white/15 hover:border-amber-400/55'
                      }`}
                    >
                      <div className="relative z-10 space-y-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-2.5">
                          <div className="space-y-1 max-w-md">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xl" aria-hidden="true">🏛️</span>
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-[10px] font-black uppercase tracking-wider text-amber-100">
                                <Landmark size={10} /> Monumentos & Pontos Icônicos • 2D
                              </span>
                              {selectedScope?.type === 'famous' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/45 text-[10px] font-black text-emerald-100">
                                  <Check size={10} /> Selecionado
                                </span>
                              )}
                            </div>
                            <h3 className="text-xl sm:text-2xl font-black text-white play-display tracking-tight">
                              Lugares Famosos
                            </h3>
                            <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
                              Reconheça monumentos e cartões-postais em fotos 2D reais ajustadas à tela (sem cortes), com lupa e controles de zoom.
                            </p>
                          </div>
                          <MedalBadge record={famousRecord} />
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5 min-w-0">
                            <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                              Recorde Máximo
                            </div>
                            <div className="mt-0.5 text-sm sm:text-lg font-black text-emerald-300 tabular-nums leading-tight truncate">
                              {formatPts(famousRecord?.bestScore || 0)}{' '}
                              <span className="hidden sm:inline text-[10px] font-bold text-slate-400">pts</span>
                            </div>
                          </div>
                          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5 min-w-0">
                            <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                              Melhor Precisão
                            </div>
                            <div className="mt-0.5 text-sm sm:text-lg font-black text-amber-200 tabular-nums leading-tight">
                              {famousBestPct}%
                            </div>
                          </div>
                          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5 min-w-0">
                            <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                              Expedições
                            </div>
                            <div className="mt-0.5 text-sm sm:text-lg font-black text-white tabular-nums leading-tight">
                              {famousRecord?.attempts || 0}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <ScoreProgressBar pct={famousBestPct} accentColor="#f59e0b" size="sm" showTicks />
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-slate-300">
                            <span>
                              {famousRecord?.medal === 'platinum' || !famousNextInfo.nextTier
                                ? '💎 Platina Máxima alcançada em Lugares Famosos!'
                                : famousBestPct > 0
                                  ? `Faltam +${famousNextPctGap}% para ${famousNextInfo.emoji} ${famousNextInfo.label} (meta ≥${famousNextInfo.minPct}%)`
                                  : `Alcance ≥${famousNextInfo.minPct}% para ${famousNextInfo.emoji} ${famousNextInfo.label}`}
                            </span>
                            <span className="tabular-nums text-amber-200 shrink-0">{famousBestPct}%</span>
                          </div>
                        </div>
                      </div>
                    </button>

                    <section aria-label="Metas de medalhas em Lugares Famosos" className="rounded-xl bg-slate-950/45 border border-white/[0.06] px-2.5 py-2 space-y-1.5">
                      <ul className="grid grid-cols-4 gap-1.5">
                        {GEO_MEDAL_TIERS.map(m => {
                          const requiredPts = Math.ceil((matchMaxPossible * m.minPct) / 100)
                          const achieved = famousRecord && GEO_MEDAL_ORDER[famousRecord.medal] >= GEO_MEDAL_ORDER[m.id]
                          return (
                            <li key={m.id} className={`relative rounded-lg border px-1.5 py-1.5 text-center overflow-hidden min-w-0 ${achieved ? 'bg-white/[0.045] text-white' : 'bg-slate-950/55 border-white/[0.06] text-slate-300'}`}>
                              <div className="inline-flex items-center justify-center gap-0.5 max-w-full">
                                <span className="text-[11px]" aria-hidden="true">{m.emoji}</span>
                                <span className="text-[10px] font-bold truncate" style={{ color: achieved ? '#ffffff' : `${m.color}cc` }}>{m.label}</span>
                              </div>
                              <div className="text-[10.5px] font-black text-white/95 tabular-nums">≥{m.minPct}%</div>
                              <div className="text-[9px] font-semibold text-slate-400 tabular-nums">{formatPts(requiredPts)} pts</div>
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  </motion.div>
                )}

                {/* TAB: CONTINENTES */}
                {tab === 'continents' && (
                  <motion.div
                    key="tab-continents"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                      <div>
                        <h3 className="text-sm font-black text-white flex items-center gap-1.5">
                          <Compass size={14} className="text-cyan-300" />
                          Explore por Continente
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          Escolha um continente para disputar sua medalha e recorde continental.
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[11px] font-black text-cyan-200 tabular-nums">
                        {conqueredContinentsCount}/{ALL_GEO_CONTINENTS.length} com medalha
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {ALL_GEO_CONTINENTS.map((cont, idx) => {
                        const meta = CONTINENT_META[cont]
                        const stats = continentStats.get(cont) || { countryCount: 0, areaCount: 0 }
                        const key = `continent:${cont}`
                        const rec = normalizedSoloMedals[key]
                        const active =
                          selectedScope?.type === 'continent' && selectedScope.value === cont
                        const hasPts = (rec?.bestScore || 0) > 0

                        return (
                          <motion.button
                            key={cont}
                            type="button"
                            initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: prefersReducedMotion ? 0 : 0.24,
                              delay: prefersReducedMotion ? 0 : Math.min(idx * 0.03, 0.22),
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            onClick={() => {
                              setScopeError(false)
                              setSelectedScope({
                                type: 'continent',
                                value: cont,
                                label: cont,
                              })
                            }}
                            className={`group relative text-left rounded-2xl p-3.5 min-w-0 border overflow-hidden transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                              active
                                ? 'bg-gradient-to-br from-cyan-500/22 via-slate-900/95 to-emerald-950/45 border-cyan-300 ring-2 ring-cyan-400/35 shadow-[0_12px_32px_rgba(6,182,212,0.2)]'
                                : 'bg-slate-900/75 border-white/10 hover:border-white/30 hover:-translate-y-0.5'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 top-0 h-[3px] opacity-85"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -top-8 -right-8 w-24 h-24 rounded-full blur-2xl opacity-20 group-hover:opacity-35 transition-opacity"
                              style={{ backgroundColor: meta.color }}
                            />

                            <div className="relative z-10 flex items-start justify-between gap-2.5">
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className="w-10 h-10 rounded-xl flex items-center justify-center text-2xl border border-white/10 shrink-0"
                                  style={{ backgroundColor: `${meta.color}22` }}
                                  aria-hidden="true"
                                >
                                  {meta.emoji}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-sm font-black text-white leading-snug truncate flex items-center gap-1.5">
                                    <span className="truncate">{cont}</span>
                                    {active && (
                                      <Check size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
                                    )}
                                  </div>
                                  <div className="text-[11px] font-semibold text-slate-400 mt-0.5 tabular-nums">
                                    {stats.countryCount}{' '}
                                    {stats.countryCount === 1 ? 'território' : 'países'} •{' '}
                                    {stats.areaCount} áreas
                                  </div>
                                </div>
                              </div>
                              <MedalBadge record={rec} compact />
                            </div>

                            <div className="relative z-10 space-y-1.5 pt-2 border-t border-white/[0.08]">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
                                  <Trophy
                                    size={10}
                                    className={hasPts ? 'text-amber-300' : 'text-slate-500'}
                                  />
                                  Recorde
                                </span>
                                <span
                                  className={`text-xs font-black tabular-nums ${
                                    hasPts ? 'text-emerald-300' : 'text-slate-500'
                                  }`}
                                >
                                  {formatPts(rec?.bestScore || 0)} pts
                                </span>
                              </div>
                              <ScoreProgressBar pct={rec?.bestPct || 0} accentColor={meta.color} />
                              <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 tabular-nums">
                                <span>{rec?.bestPct || 0}%</span>
                                <span>
                                  {rec?.attempts
                                    ? `${rec.attempts} ${rec.attempts === 1 ? 'partida' : 'partidas'}`
                                    : 'Sem partidas'}
                                </span>
                              </div>
                            </div>
                          </motion.button>
                        )
                      })}
                    </div>
                  </motion.div>
                )}

                {/* TAB: PAÍSES */}
                {tab === 'countries' && (
                  <motion.div
                    key="tab-countries"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-3"
                  >
                    {/* Search + Sort Toolbar */}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={countrySearch}
                          onChange={e => setCountrySearch(e.target.value)}
                          placeholder="Buscar país ou sigla (ex: Brasil, Japão...)"
                          className="w-full rounded-2xl bg-slate-900/90 border border-white/12 focus:border-cyan-400/65 focus:outline-none pl-10 pr-9 py-2.5 min-h-[42px] text-base sm:text-xs font-medium text-white placeholder:text-slate-500 transition"
                        />
                        {countrySearch && (
                          <button
                            type="button"
                            onClick={() => setCountrySearch('')}
                            aria-label="Limpar busca"
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 sm:w-5 sm:h-5 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-3 sm:inline-flex items-center p-1 rounded-2xl bg-slate-900/90 border border-white/12 gap-1 w-full sm:w-auto shrink-0">
                        {(
                          [
                            { id: 'all' as const, label: 'Todos' },
                            { id: 'medaled' as const, label: '🏅 Medal.' },
                            { id: 'highest' as const, label: '🔥 Maior' },
                          ] as const
                        ).map(opt => {
                          const active = countrySort === opt.id
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setCountrySort(opt.id)}
                              className={`px-2 py-1.5 min-h-[34px] sm:min-h-0 rounded-xl text-[11px] font-black whitespace-nowrap transition cursor-pointer ${
                                active
                                  ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/45'
                                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
                              }`}
                            >
                              {opt.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Horizontal Scrollable Continent Filter Chips */}
                    <div
                      className="flex items-center gap-1.5 overflow-x-auto snap-x no-scrollbar pb-0.5"
                      role="group"
                      aria-label="Filtrar países por continente"
                    >
                      <button
                        type="button"
                        onClick={() => setContinentFilter('all')}
                        className={`shrink-0 snap-start px-3 py-1.5 min-h-[32px] rounded-full border text-[11px] font-black transition cursor-pointer ${
                          continentFilter === 'all'
                            ? 'bg-cyan-500/25 border-cyan-400/60 text-white'
                            : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-slate-200 hover:bg-white/[0.08]'
                        }`}
                      >
                        🌐 Todos ({countries.length})
                      </button>
                      {ALL_GEO_CONTINENTS.map(c => {
                        const meta = CONTINENT_META[c]
                        const active = continentFilter === c
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setContinentFilter(c)}
                            className={`shrink-0 snap-start px-3 py-1.5 min-h-[32px] rounded-full border text-[11px] font-black transition cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-cyan-500/25 border-cyan-400/60 text-white'
                                : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-slate-200 hover:bg-white/[0.08]'
                            }`}
                          >
                            <span aria-hidden="true">{meta.emoji}</span> {meta.short}
                          </button>
                        )
                      })}
                    </div>

                    {(countrySearch.trim() || continentFilter !== 'all' || countrySort !== 'all') && (
                      <div className="flex items-center justify-between px-0.5 text-[11px] font-bold text-slate-400 tabular-nums">
                        <span>
                          {filteredCountries.length} de {countries.length}{' '}
                          {countries.length === 1 ? 'país' : 'países'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCountrySearch('')
                            setContinentFilter('all')
                            setCountrySort('all')
                          }}
                          className="text-cyan-300 hover:text-cyan-200 font-black cursor-pointer"
                        >
                          Limpar filtros
                        </button>
                      </div>
                    )}

                    {/* 2-Column Readable Country Grid */}
                    {filteredCountries.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {filteredCountries.map(c => {
                          const key = `country:${c.code}`
                          const rec = normalizedSoloMedals[key]
                          const active =
                            selectedScope?.type === 'country' && selectedScope.countryCode === c.code
                          const hasPts = (rec?.bestScore || 0) > 0
                          const contMeta = CONTINENT_META[c.continent]

                          return (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => {
                                setScopeError(false)
                                setSelectedScope({
                                  type: 'country',
                                  value: c.code,
                                  label: c.name,
                                  countryCode: c.code,
                                })
                              }}
                              className={`group text-left rounded-2xl p-3 min-h-[84px] border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                                active
                                  ? 'bg-gradient-to-br from-cyan-500/22 via-slate-900/95 to-sky-950/60 border-cyan-300 ring-2 ring-cyan-400/35 shadow-[0_10px_28px_rgba(6,182,212,0.2)]'
                                  : 'bg-slate-900/75 border-white/10 hover:border-cyan-400/45 hover:bg-slate-900/95'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                                    {c.flag}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-xs font-black text-white truncate flex items-center gap-1">
                                      <span className="truncate">{c.name}</span>
                                      {active && (
                                        <Check size={11} className="text-cyan-300 shrink-0" aria-hidden="true" />
                                      )}
                                    </div>
                                    <div className="text-[10px] font-semibold text-slate-400 truncate mt-0.5">
                                      {contMeta?.short || c.continent} •{' '}
                                      {useInfinite !== false && infiniteEnabled && c.infiniteCount > 0
                                        ? `${c.curatedCount} famosos · ${c.infiniteCount} zonas 360°`
                                        : `${c.curatedCount} famosos`}
                                    </div>
                                  </div>
                                </div>
                                <MedalBadge record={rec} compact />
                              </div>

                              <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span
                                    className={`inline-flex items-center gap-1 font-black tabular-nums ${
                                      hasPts ? 'text-emerald-300' : 'text-slate-500'
                                    }`}
                                  >
                                    <Trophy
                                      size={11}
                                      className={hasPts ? 'text-amber-300' : 'text-slate-600'}
                                    />
                                    {formatPts(rec?.bestScore || 0)} pts
                                  </span>
                                  <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                                    {rec ? `${rec.bestPct}% • ${rec.attempts}x` : '0%'}
                                  </span>
                                </div>
                                <ScoreProgressBar
                                  pct={rec?.bestPct || 0}
                                  accentColor={contMeta?.color}
                                />
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="rounded-3xl bg-slate-900/50 border border-dashed border-white/15 py-10 px-4 text-center space-y-2.5">
                        <div className="text-3xl" aria-hidden="true">🧭</div>
                        <p className="text-xs font-bold text-slate-300">
                          Nenhum país encontrado com os filtros atuais.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setCountrySearch('')
                            setContinentFilter('all')
                            setCountrySort('all')
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-[11px] font-black text-cyan-100 cursor-pointer transition"
                        >
                          Limpar filtros
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
                </AnimatePresence>
              </motion.section>
            )}

            {/* STEP 2: CONFIGURAÇÃO DA PARTIDA */}
            {step === 2 && (
              <motion.section
                key="wizard-step-2"
                aria-label="Passo 2: Configuração da partida"
                initial={prefersReducedMotion ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -12 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-black text-emerald-200 inline-flex items-center justify-center tabular-nums">
                        2
                      </span>
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-200">
                        Configuração da Partida
                      </h3>
                    </div>
                    <p className="text-[11px] text-slate-400 font-medium pl-7">
                      Escolha visão, rodadas, tempo, poderes e efeitos da partida.
                    </p>
                  </div>
                  <SlidersHorizontal size={15} className="text-cyan-300/80 shrink-0 mt-0.5" aria-hidden="true" />
                </div>

                {/* Modo de Visão */}
                {selectedScope?.type === 'famous' ? (
                  <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3.5 flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-200 shrink-0"
                    >
                      <Maximize2 size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-black text-amber-100">
                        Lugares Famosos · Imagens 2D Ajustadas à Tela com Zoom
                      </div>
                      <p className="text-[11px] text-amber-100/75 leading-snug mt-0.5">
                        A foto inteira aparece sem cortes na tela com controles rápidos de zoom (1×, 2×, 3×, lupa e roda do mouse).
                      </p>
                    </div>
                  </div>
                ) : infiniteEnabled && (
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
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Modo de Visão
                      </div>
                      {useInfinite === null ? (
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full border text-[9.5px] font-black uppercase tracking-wide',
                            visionError
                              ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                              : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                          )}
                        >
                          Obrigatório
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-emerald-500/15 border-emerald-400/35 text-emerald-200 text-[9.5px] font-black uppercase tracking-wide">
                          <Check size={10} strokeWidth={3} aria-hidden="true" />
                          <span>Selecionado</span>
                        </span>
                      )}
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Modo de visão da expedição"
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
                        aria-checked={useInfinite === true}
                        onClick={() => {
                          playSfx.click()
                          setUseInfinite(true)
                          setAllowStreetWalk(true)
                          setVisionError(false)
                        }}
                        className={`relative z-10 px-2.5 py-2.5 min-h-[52px] rounded-lg text-left flex items-center gap-2 transition-colors cursor-pointer ${
                          useInfinite === true ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {useInfinite === true && (
                          <motion.span
                            layoutId="geo-solo-engine-pill"
                            transition={motionSpring}
                            aria-hidden="true"
                            className="absolute inset-0 -z-10 rounded-lg bg-gradient-to-r from-cyan-500/35 to-emerald-500/30 border border-cyan-400/60 shadow-[0_0_20px_rgba(34,211,238,0.2)]"
                          />
                        )}
                        <Orbit
                          size={17}
                          className={useInfinite === true ? 'text-cyan-300 shrink-0' : 'text-slate-500 shrink-0'}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 leading-tight">
                          <span className="block text-[11px] sm:text-xs font-black truncate">
                            Andar 360°
                          </span>
                          <span className="block text-[9.5px] font-bold opacity-75 truncate">
                            Ruas reais 360° · Caminhada livre
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={useInfinite === false}
                        onClick={() => {
                          playSfx.click()
                          setUseInfinite(false)
                          setAllowStreetWalk(false)
                          setVisionError(false)
                        }}
                        className={`relative z-10 px-2.5 py-2.5 min-h-[52px] rounded-lg text-left flex items-center gap-2 transition-colors cursor-pointer ${
                          useInfinite === false ? 'text-amber-50' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {useInfinite === false && (
                          <motion.span
                            layoutId="geo-solo-engine-pill"
                            transition={motionSpring}
                            aria-hidden="true"
                            className="absolute inset-0 -z-10 rounded-lg bg-gradient-to-r from-amber-500/35 to-orange-500/25 border border-amber-400/60 shadow-[0_0_20px_rgba(251,191,36,0.2)]"
                          />
                        )}
                        <Eye
                          size={17}
                          className={useInfinite === false ? 'text-amber-300 shrink-0' : 'text-slate-500 shrink-0'}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 leading-tight">
                          <span className="block text-[11px] sm:text-xs font-black truncate">
                            Sem Mover
                          </span>
                          <span className="block text-[9.5px] font-bold opacity-75 truncate">
                            Imagens 2D reais · Ajustado c/ zoom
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
                )}

                {/* Ritmo da Partida (Rodadas + Tempo) */}
                <div className="rounded-2xl bg-gradient-to-b from-slate-900/80 to-slate-950/85 border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Ritmo da Partida
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-black text-emerald-200 tabular-nums">
                      Máx. {formatPts(matchMaxPossible)} pts
                    </span>
                  </div>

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
                        {[3, 5, 8, 10].map(n => (
                          <option key={n} value={n} data-tag={SOLO_ROUND_PACE_TAGS[n]}>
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
                        <span className="truncate">Tempo por rodada</span>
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
                        {[30, 45, 60, 90, 120].map(s => (
                          <option key={s} value={s} data-tag={SOLO_DURATION_PACE_TAGS[s]}>
                            {formatDurationLabel(s)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Poderes & Efeitos de Partida */}
                {powersAvailable || eventsAvailable ? (
                  <div className="rounded-2xl bg-slate-900/70 border border-white/10 overflow-hidden">
                    <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2 border-b border-white/[0.06]">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Poderes & Efeitos de Partida
                      </span>
                      <span className="text-[10px] font-bold text-slate-500">
                        Opcional · OFF por padrão
                      </span>
                    </div>

                    <div className="divide-y divide-white/[0.08]">
                  {/* ROW 1: Poderes Especiais */}
                  {powersAvailable && (
                  <div>
                    <GeoOptionSwitchRow
                      icon={
                        <Zap
                          size={16}
                          className={
                            powersEnabled && powersAvailable ? 'text-amber-300' : 'text-slate-500'
                          }
                        />
                      }
                      iconContainerClass={
                        powersEnabled && powersAvailable
                          ? 'bg-amber-500/18 border-amber-400/40'
                          : 'bg-slate-950/70 border-white/10'
                      }
                      title="Poderes Especiais"
                      description={
                        !powersAvailable
                          ? 'Desativados pela coordenação escolar'
                          : powersEnabled
                            ? `${activePowersCount} de ${schoolPowerPool.length} poderes liberados`
                            : 'Desativados — desafio puro sem ajudas'
                      }
                      checked={powersEnabled && powersAvailable}
                      disabled={!powersAvailable}
                      onColorClass="bg-amber-400"
                      onChange={handleMasterPowersToggle}
                      trailingAction={
                        powersEnabled && powersAvailable ? (
                          <button
                            type="button"
                            aria-expanded={showPowerPicker}
                            aria-controls={powerPickerId}
                            onClick={() => {
                              playSfx.click()
                              setShowPowerPicker(v => !v)
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[10px] font-black text-slate-200 inline-flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-amber-300"
                          >
                            <span>{showPowerPicker ? 'Ocultar' : 'Personalizar'}</span>
                            <ChevronDown
                              size={12}
                              aria-hidden="true"
                              className={cn(
                                'transition-transform duration-200',
                                showPowerPicker && 'rotate-180'
                              )}
                            />
                          </button>
                        ) : null
                      }
                    />

                    {powersEnabled && powersAvailable && showPowerPicker && (
                      <div
                        id={powerPickerId}
                        className="px-3.5 pb-3.5 pt-2.5 border-t border-white/[0.06] bg-slate-950/50 space-y-2.5"
                      >
                        {/* Category Presets */}
                        <div className="flex flex-wrap gap-1.5">
                          {POWER_PRESETS.map(preset => {
                            const presetIds =
                              preset.id === 'all'
                                ? schoolPowerPool
                                : schoolPowerPool.filter(id => POWER_CATEGORY_MAP[id] === preset.id)
                            if (presetIds.length === 0) return null
                            const isExact =
                              selectedPowers.length === presetIds.length &&
                              presetIds.every(id => selectedPowers.includes(id))
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => handlePowerPreset(preset.id)}
                                className={cn(
                                  'px-2.5 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-colors',
                                  isExact
                                    ? 'bg-amber-500/25 border-amber-400/60 text-amber-100'
                                    : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
                                )}
                              >
                                {preset.id === 'all'
                                  ? `${preset.label} (${presetIds.length})`
                                  : preset.label}
                              </button>
                            )
                          })}
                        </div>

                        {/* Individual Power Grid */}
                        <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto geo-solo-scroll pr-0.5">
                          {schoolPowerPool.map(pid => {
                            const def = GEOGUESS_POWERS[pid]
                            if (!def) return null
                            const active = selectedPowers.includes(pid)
                            return (
                              <button
                                key={pid}
                                type="button"
                                aria-pressed={active}
                                title={`${def.name} (${def.energyCost}⚡): ${def.description}`}
                                onClick={() => handleTogglePower(pid)}
                                className={cn(
                                  'rounded-xl px-2.5 py-2 border text-left flex items-center justify-between gap-1.5 cursor-pointer transition-colors',
                                  active
                                    ? 'bg-amber-500/15 border-amber-400/50 text-white'
                                    : 'bg-slate-900/60 border-white/[0.08] text-slate-400 hover:text-slate-200 hover:border-white/20'
                                )}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm leading-none shrink-0" aria-hidden="true">
                                    {def.emoji}
                                  </span>
                                  <span className="text-[11px] font-bold truncate">
                                    {def.shortName}
                                  </span>
                                </span>
                                <span
                                  className={cn(
                                    'text-[10px] font-black tabular-nums shrink-0',
                                    active ? 'text-amber-300' : 'text-slate-500'
                                  )}
                                >
                                  {def.energyCost}⚡
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  )}

                  {/* ROW 2: Efeitos de Arena (Eventos Especiais) */}
                  {eventsAvailable && (
                  <div>
                    <GeoOptionSwitchRow
                      icon={
                        <Sparkles
                          size={16}
                          className={
                            eventsEnabled && eventsAvailable ? 'text-violet-300' : 'text-slate-500'
                          }
                        />
                      }
                      iconContainerClass={
                        eventsEnabled && eventsAvailable
                          ? 'bg-violet-500/18 border-violet-400/40'
                          : 'bg-slate-950/70 border-white/10'
                      }
                      title="Efeitos de Arena"
                      description={
                        !eventsAvailable
                          ? 'Desativados pela coordenação escolar'
                          : eventsEnabled
                            ? `${activeEventsCount} de ${schoolEventPool.length} eventos dinâmicos ativos`
                            : 'Desativados — rodadas padrão sem eventos'
                      }
                      checked={eventsEnabled && eventsAvailable}
                      disabled={!eventsAvailable}
                      onColorClass="bg-violet-400"
                      onChange={handleMasterEventsToggle}
                      trailingAction={
                        eventsEnabled && eventsAvailable ? (
                          <button
                            type="button"
                            aria-expanded={showEventPicker}
                            aria-controls={eventPickerId}
                            onClick={() => {
                              playSfx.click()
                              setShowEventPicker(v => !v)
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[10px] font-black text-slate-200 inline-flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-violet-300"
                          >
                            <span>{showEventPicker ? 'Ocultar' : 'Personalizar'}</span>
                            <ChevronDown
                              size={12}
                              aria-hidden="true"
                              className={cn(
                                'transition-transform duration-200',
                                showEventPicker && 'rotate-180'
                              )}
                            />
                          </button>
                        ) : null
                      }
                    />

                    {eventsEnabled && eventsAvailable && showEventPicker && (
                      <div
                        id={eventPickerId}
                        className="px-3.5 pb-3.5 pt-2.5 border-t border-white/[0.06] bg-slate-950/50 space-y-2.5"
                      >
                        {/* Event Presets */}
                        <div className="flex flex-wrap gap-1.5">
                          {EVENT_PRESETS.map(preset => {
                            const presetIds =
                              preset.id === 'all'
                                ? schoolEventPool
                                : schoolEventPool.filter(id => {
                                    if (preset.id === 'mapa_visao') {
                                      return GEO_EVENT_MAP_VISION_IDS.includes(id)
                                    }
                                    return !GEO_EVENT_MAP_VISION_IDS.includes(id)
                                  })
                            if (presetIds.length === 0) return null
                            const isExact =
                              selectedEvents.length === presetIds.length &&
                              presetIds.every(id => selectedEvents.includes(id))
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => handleEventPreset(preset.id)}
                                className={cn(
                                  'px-2.5 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-colors',
                                  isExact
                                    ? 'bg-violet-500/25 border-violet-400/60 text-violet-100'
                                    : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
                                )}
                              >
                                {preset.id === 'all'
                                  ? `${preset.label} (${presetIds.length})`
                                  : preset.label}
                              </button>
                            )
                          })}
                        </div>

                        {/* Individual Arena Events Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto geo-solo-scroll pr-0.5">
                          {schoolEventPool.map(evId => {
                            const def = GEOGUESS_EVENTS[evId]
                            if (!def) return null
                            const active = selectedEvents.includes(evId)
                            return (
                              <button
                                key={evId}
                                type="button"
                                aria-pressed={active}
                                title={`${def.name}: ${def.description}`}
                                onClick={() => handleToggleEvent(evId)}
                                className={cn(
                                  'rounded-xl px-2.5 py-2 border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors',
                                  active
                                    ? 'bg-violet-500/15 border-violet-400/50 text-white'
                                    : 'bg-slate-900/60 border-white/[0.08] text-slate-400 hover:text-slate-200 hover:border-white/20'
                                )}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm leading-none shrink-0" aria-hidden="true">
                                    {def.emoji}
                                  </span>
                                  <span className="text-[11px] font-bold truncate">
                                    {def.name}
                                  </span>
                                </span>
                                <span
                                  className={cn(
                                    'text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md border shrink-0',
                                    active
                                      ? 'bg-violet-500/20 border-violet-300/40 text-violet-100'
                                      : 'bg-white/[0.04] border-white/10 text-slate-500'
                                  )}
                                >
                                  {getEventShortTag(evId)}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-900/60 border border-white/10 px-3.5 py-3 flex items-center gap-2.5 text-xs text-slate-300">
                    <Sparkles size={15} className="text-cyan-300 shrink-0" aria-hidden="true" />
                    <span>
                      Os poderes e efeitos de arena estão desativados pela escola — esta partida será no <strong className="text-white">modo puro</strong>!
                    </span>
                  </div>
                )}
              </motion.section>
            )}

            {/* STEP 3: RESUMO TOTAL */}
            {step === 3 && (
              <motion.section
                key="wizard-step-3"
                aria-label="Passo 3: Resumo total da partida"
                initial={prefersReducedMotion ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -12 }}
                transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-cyan-500/20 border border-cyan-400/45 text-[10px] font-black text-cyan-200 inline-flex items-center justify-center tabular-nums">
                      3
                    </span>
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-200">
                      Revisão Final
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-400 font-medium pl-7">
                    Confira destino, configurações e extras antes de iniciar.
                  </p>
                </div>

                {/* Resumo Total da Partida */}
                <section
                  aria-label="Resumo total da partida"
                  className="rounded-2xl bg-gradient-to-br from-cyan-500/[0.10] via-slate-900/90 to-emerald-500/[0.08] border border-cyan-400/30 p-4 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Trophy size={14} className="text-amber-300 shrink-0" aria-hidden="true" />
                      <h4 className="text-xs font-black uppercase tracking-wider text-white truncate">
                        Resumo da Partida
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/35 text-[10px] font-black text-emerald-200 tabular-nums shrink-0">
                      Máx. {formatPts(matchMaxPossible)} pts
                    </span>
                  </div>

                  {/* Destino escolhido */}
                  <div className="rounded-xl bg-slate-950/65 border border-white/[0.09] p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-11 h-11 rounded-xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-2xl shrink-0"
                        aria-hidden="true"
                      >
                        {selectedBadgeIcon}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-black text-white truncate">
                            {selectedScope?.label || ''}
                          </span>
                          <MedalBadge record={selectedRecord} compact />
                        </div>
                        <div className="text-[10.5px] font-semibold text-slate-400 truncate tabular-nums">
                          {selectedSubMeta ? `${selectedSubMeta} · ` : ''}
                          Recorde: {formatPts(selectedRecord?.bestScore || 0)} pts
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStepChange(1)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[10.5px] font-black text-cyan-200 transition cursor-pointer shrink-0"
                    >
                      Alterar
                    </button>
                  </div>

                  {/* Grade 2x2 de configurações */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Configurações escolhidas
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStepChange(2)}
                        className="text-[10.5px] font-black text-cyan-300 hover:text-cyan-200 transition cursor-pointer"
                      >
                        Editar
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-slate-950/60 border border-white/[0.08] px-3 py-2 min-w-0">
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          Visão
                        </div>
                        <div className="text-xs font-black text-white truncate mt-0.5">
                          {selectedScope?.type === 'famous'
                            ? 'Lugares Famosos (2D)'
                            : infiniteEnabled && useInfinite === true
                              ? 'Andar 360°'
                              : 'Sem Mover (2D)'}
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400 truncate">
                          {selectedScope?.type === 'famous'
                            ? 'Ajustado à tela c/ zoom'
                            : infiniteEnabled && useInfinite === true
                              ? 'Ruas reais · Caminhada livre'
                              : 'Ajustado à tela c/ zoom'}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-950/60 border border-white/[0.08] px-3 py-2 min-w-0">
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          Rodadas e Tempo
                        </div>
                        <div className="text-xs font-black text-white tabular-nums mt-0.5 truncate">
                          {roundCount} rodadas
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400 tabular-nums truncate">
                          {formatDurationLabel(roundDurationSec)} por rodada
                        </div>
                      </div>

                      <div className="col-span-2 rounded-xl bg-slate-950/60 border border-white/[0.08] px-3 py-2 min-w-0">
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          Extras
                        </div>
                        <div className="text-[11px] font-black text-white tabular-nums mt-0.5 truncate">
                          ⚡{' '}
                          {powersAvailable
                            ? powersEnabled
                              ? `${activePowersCount} poderes`
                              : 'OFF'
                            : 'OFF'}
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400 tabular-nums truncate">
                          ✨{' '}
                          {eventsAvailable
                            ? eventsEnabled
                              ? `${activeEventsCount} eventos`
                              : 'Arena OFF'
                            : 'Arena OFF'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Faixa discreta de metas em 1 linha */}
                  <div className="space-y-1.5">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 px-0.5 tabular-nums">
                      Metas de medalhas (%) • {roundCount} rod.
                    </div>
                    <ul className="grid grid-cols-4 gap-1.5">
                      {GEO_MEDAL_TIERS.map(m => {
                        const requiredPts = Math.ceil((matchMaxPossible * m.minPct) / 100)
                        const achieved =
                          selectedRecord &&
                          GEO_MEDAL_ORDER[selectedRecord.medal] >= GEO_MEDAL_ORDER[m.id]
                        return (
                          <li
                            key={m.id}
                            title={`${m.label}: ≥${m.minPct}% (${formatPts(requiredPts)} pts)`}
                            className={`relative rounded-lg border px-1.5 py-1.5 sm:px-2 text-center overflow-hidden min-w-0 ${
                              achieved
                                ? 'bg-white/[0.05] text-white'
                                : 'bg-slate-950/55 border-white/[0.06] text-slate-300'
                            }`}
                            style={
                              achieved
                                ? {
                                    borderColor: `${m.color}40`,
                                  }
                                : undefined
                            }
                          >
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px]"
                              style={{
                                backgroundColor: m.color,
                                opacity: achieved ? 0.7 : 0.22,
                              }}
                            />
                            <div className="inline-flex items-center justify-center gap-0.5 max-w-full min-w-0">
                              <span className="text-[11px] leading-none shrink-0" aria-hidden="true">
                                {m.emoji}
                              </span>
                              <span
                                className="text-[10px] font-bold tracking-tight truncate"
                                style={{ color: achieved ? '#ffffff' : `${m.color}cc` }}
                              >
                                {m.label}
                              </span>
                              {achieved && (
                                <Check
                                  size={9}
                                  className="text-emerald-300 shrink-0"
                                  aria-label="Conquistada"
                                />
                              )}
                            </div>
                            <div className="text-[10.5px] sm:text-[11px] font-black text-white/95 tabular-nums leading-tight mt-0.5 truncate">
                              ≥{m.minPct}%
                            </div>
                            <div className="text-[9px] font-semibold text-slate-400 tabular-nums leading-none mt-0.5 truncate">
                              {formatPts(requiredPts)}
                              <span className="ml-0.5 hidden sm:inline">pts</span>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                </section>
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        {/* Pinned Step-Aware Footer */}
        <footer
          className="geo-modal-footer relative z-10 px-4 sm:px-6 pt-3 pb-3.5 sm:py-3.5 border-t border-white/10 bg-[#040914]/98 sm:bg-[#040914]/95 backdrop-blur-md shrink-0"
        >
          {step === 1 && (
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                {selectedScope ? (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/12 text-xs font-black text-white max-w-[160px] sm:max-w-[240px]"
                    title={selectedScope.label}
                  >
                    <span className="text-base leading-none shrink-0" aria-hidden="true">
                      {selectedBadgeIcon}
                    </span>
                    <span className="truncate">{selectedScope.label}</span>
                  </span>
                ) : (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold max-w-[180px] sm:max-w-[240px]',
                      scopeError
                        ? 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                        : 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                    )}
                  >
                    <span className="truncate">Escolha um destino</span>
                  </span>
                )}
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
                aria-disabled={scopeSelectionMissing || undefined}
                onClick={() => handleStepChange(2)}
                className={cn(
                  'min-h-[46px] px-5 sm:px-6 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(34,211,238,0.28)] transition cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2',
                  scopeSelectionMissing && 'opacity-75 hover:opacity-95'
                )}
              >
                <span>Próximo: Configurar</span>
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
                aria-disabled={visionSelectionMissing || undefined}
                onClick={() => handleStepChange(3)}
                className={cn(
                  'flex-1 sm:flex-initial min-h-[46px] px-5 sm:px-6 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(34,211,238,0.28)] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2',
                  visionSelectionMissing && 'opacity-75 hover:opacity-95'
                )}
              >
                <span>Próximo: Resumo</span>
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
                disabled={launching}
                onClick={handleLaunch}
                className="play-power-sheen flex-1 sm:flex-initial min-h-[46px] px-5 sm:px-7 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(34,211,238,0.32)] transition cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
              >
                {launching ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Play size={16} fill="currentColor" aria-hidden="true" />
                )}
                <span>Iniciar Expedição Solo</span>
              </button>
            </div>
          )}
        </footer>
      </div>
    </dialog>
  )
}
