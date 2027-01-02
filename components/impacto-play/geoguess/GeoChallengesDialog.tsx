'use client'

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronDown,
  Compass,
  Dices,
  Eye,
  Loader2,
  Lock,
  Orbit,
  Play,
  RotateCcw,
  Search,
  Trophy,
  X,
} from 'lucide-react'
import {
  GEO_MEDAL_TIERS,
  getMedalMeta,
  getNextMedalInfo,
  reconcileSoloMedals,
  type GeoSoloMedalRecord,
} from '@/lib/impacto-play/geoguess/scopes'
import {
  ALL_GEOGUESS_EVENT_IDS,
  ALL_GEOGUESS_POWER_IDS,
  GEOGUESS_EVENTS,
  GEOGUESS_MODES,
  type GeoChallengeCategory,
  type GeoEventId,
  type GeoModeDefinition,
  type GeoModeId,
  type GeoPowerId,
} from '@/lib/impacto-play/geoguess/types'
import {
  normalizeGeoEventEffects,
  type GeoEventEffectsConfig,
} from '@/lib/impacto-play/geoguess/geoEffectsConfig'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface GeoChallengesDialogProps {
  open: boolean
  initialChallengeId?: GeoModeId | null
  allowedModes: GeoModeId[]
  isStaff?: boolean
  soloMedals?: Record<string, GeoSoloMedalRecord>
  dailyCompletedToday?: boolean
  dailyDateKey?: string
  infiniteEnabled?: boolean
  defaultUseInfinite?: boolean
  schoolPowersEnabled?: boolean
  schoolEventsEnabled?: boolean
  availablePowers?: GeoPowerId[]
  availableEvents?: GeoEventId[]
  eventEffects?: GeoEventEffectsConfig
  launching?: boolean
  onClose: () => void
  onStart: (payload: {
    mode: GeoModeId
    roundCount: number
    roundDurationSec: number
    useInfiniteEngine: boolean
    allowStreetWalk?: boolean
    powersEnabled: boolean
    eventsEnabled: boolean
    allowedPowers: GeoPowerId[]
    allowedEvents: GeoEventId[]
  }) => void
}

type CategoryTab = 'all' | GeoChallengeCategory
type QuickFilter = 'all' | 'medaled' | 'unmedaled'

const CATEGORY_TABS: Array<{ id: CategoryTab; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'natureza', label: 'Natureza' },
  { id: 'arquitetura', label: 'Arquitetura' },
  { id: 'esportes', label: 'Esportes' },
  { id: 'cultura_lazer', label: 'Cultura & Lazer' },
]

const CATEGORY_LABEL_MAP: Record<GeoChallengeCategory, string> = {
  natureza: 'Natureza & Paisagens',
  arquitetura: 'Arquitetura & Patrimônio',
  esportes: 'Esportes & Arenas',
  cultura_lazer: 'Cultura & Lazer',
}

const ROUND_OPTIONS = [3, 5, 6, 8, 10] as const
const DURATION_OPTIONS = [30, 45, 50, 55, 60, 90] as const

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

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function formatPts(value: number): string {
  return Math.max(0, Math.round(Number(value || 0))).toLocaleString('pt-BR')
}

function formatDateBr(dateKey?: string): string {
  if (!dateKey) return 'Hoje'
  const m = String(dateKey).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return dateKey
  return `${m[3]}/${m[2]}`
}

function nearestDurationOption(sec: number): number {
  let best: number = DURATION_OPTIONS[0]
  let minDiff = Math.abs(sec - best)
  for (const opt of DURATION_OPTIONS) {
    const diff = Math.abs(sec - opt)
    if (diff < minDiff) {
      minDiff = diff
      best = opt
    }
  }
  return best
}

interface CompactSwitchRowProps {
  title: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

const CompactSwitchRow: React.FC<CompactSwitchRowProps> = ({
  title,
  description,
  checked,
  disabled = false,
  onChange,
}) => {
  const switchId = useId()
  const titleId = useId()
  const descId = useId()

  return (
    <div className="flex items-center justify-between gap-2 md:gap-3 px-2.5 py-1.5 md:px-3.5 md:py-2 rounded-lg bg-white/[0.03] border border-white/[0.07] md:rounded-none md:bg-transparent md:border-0">
      <div
        onClick={() => {
          if (disabled) return
          playSfx.click()
          onChange(!checked)
        }}
        className={cn(
          'min-w-0 flex-1 select-none',
          disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
        )}
      >
        <span id={titleId} className="block text-[11px] md:text-xs font-medium text-slate-100 leading-tight truncate">
          {title}
        </span>
        <span id={descId} className="hidden md:block text-[11px] text-slate-400 leading-snug mt-0.5 truncate">
          {description}
        </span>
      </div>

      <label
        htmlFor={switchId}
        className={cn(
          'relative inline-flex items-center shrink-0 select-none',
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
            'relative w-10 h-[22px] rounded-full transition-colors ring-1 ring-inset peer-focus-visible:outline-2 peer-focus-visible:outline-amber-400 peer-focus-visible:outline-offset-2',
            checked ? 'bg-amber-400 ring-amber-300/60' : 'bg-white/[0.12] ring-white/[0.10]'
          )}
        >
          <span
            className={cn(
              'absolute top-[3px] w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200',
              checked ? 'translate-x-[21px]' : 'translate-x-[3px]'
            )}
          />
        </span>
      </label>
    </div>
  )
}

export const GeoChallengesDialog: React.FC<GeoChallengesDialogProps> = ({
  open,
  initialChallengeId = null,
  allowedModes,
  isStaff = false,
  soloMedals = {},
  dailyCompletedToday = false,
  dailyDateKey,
  infiniteEnabled = true,
  defaultUseInfinite = true,
  schoolPowersEnabled = true,
  schoolEventsEnabled = true,
  availablePowers,
  availableEvents,
  eventEffects,
  launching = false,
  onClose,
  onStart,
}) => {
  const dlgRef = useRef<HTMLDialogElement | null>(null)
  const visionCardRef = useRef<HTMLDivElement | null>(null)
  const visionFirstBtnRef = useRef<HTMLButtonElement | null>(null)
  const visionErrorId = useId()
  const prefersReducedMotion = Boolean(useReducedMotion())

  const thematicChallenges = useMemo(
    () => GEOGUESS_MODES.filter(m => m.group === 'tematico'),
    []
  )
  const dailyMode = useMemo(
    () => GEOGUESS_MODES.find(m => m.id === 'desafio_diario') || null,
    []
  )
  const dailyEnabled = Boolean(dailyMode) && (isStaff || allowedModes.includes('desafio_diario'))

  const allowedSet = useMemo(() => new Set(allowedModes), [allowedModes])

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

  const [category, setCategory] = useState<CategoryTab>('all')
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<GeoModeId>(() => {
    if (initialChallengeId && thematicChallenges.some(c => c.id === initialChallengeId)) {
      return initialChallengeId
    }
    return thematicChallenges[0]?.id || 'praias_paradisiacas'
  })
  const [roundCount, setRoundCount] = useState<number>(5)
  const [roundDurationSec, setRoundDurationSec] = useState<number>(55)
  const [useInfinite, setUseInfinite] = useState<boolean | null>(null)
  const [allowStreetWalk, setAllowStreetWalk] = useState<boolean>(false)
  const [visionError, setVisionError] = useState<boolean>(false)
  const lightningDurationSec = normalizeGeoEventEffects(eventEffects).lightningDurationSec
  const [powersEnabled, setPowersEnabled] = useState<boolean>(
    () => schoolPowersEnabled && schoolPowerPool.length > 0
  )
  const [eventsEnabled, setEventsEnabled] = useState<boolean>(
    () => schoolEventsEnabled && schoolEventPool.length > 0
  )
  const [diceSpinKey, setDiceSpinKey] = useState(0)

  const selectedMode: GeoModeDefinition = useMemo(() => {
    return (
      thematicChallenges.find(c => c.id === selectedId) ||
      thematicChallenges[0] ||
      GEOGUESS_MODES[0]
    )
  }, [thematicChallenges, selectedId])

  const isSelectedEnabled = isStaff || allowedSet.has(selectedMode.id)

  const applyModeDefaults = useCallback((mode: GeoModeDefinition) => {
    setRoundCount(mode.defaultRounds || 5)
    if (mode.forcedEventId === 'destino_relampago') {
      setRoundDurationSec(lightningDurationSec)
    } else {
      setRoundDurationSec(nearestDurationOption(mode.defaultDurationSec || 55))
    }
  }, [lightningDurationSec])

  // Reset view & preselect requested challenge when opening
  useEffect(() => {
    if (!open) return
    setSearch('')
    setQuickFilter('all')
    setCategory('all')
    setUseInfinite(null)
    setAllowStreetWalk(false)
    setVisionError(false)
    setPowersEnabled(schoolPowersEnabled && schoolPowerPool.length > 0)
    setEventsEnabled(schoolEventsEnabled && schoolEventPool.length > 0)
    const target =
      (initialChallengeId && thematicChallenges.find(c => c.id === initialChallengeId)) ||
      thematicChallenges[0]
    if (target) {
      setSelectedId(target.id)
      applyModeDefaults(target)
    }
  }, [open, initialChallengeId, thematicChallenges, applyModeDefaults, schoolPowersEnabled, schoolPowerPool.length, schoolEventsEnabled, schoolEventPool.length])

  useEffect(() => {
    if (!schoolPowersEnabled || schoolPowerPool.length === 0) {
      setPowersEnabled(false)
    }
  }, [schoolPowersEnabled, schoolPowerPool.length])

  useEffect(() => {
    if (!schoolEventsEnabled || schoolEventPool.length === 0) {
      setEventsEnabled(false)
    }
  }, [schoolEventsEnabled, schoolEventPool.length])

  // Native top-layer showModal / animated close fallback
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

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryTab, number> = {
      all: thematicChallenges.length,
      natureza: 0,
      arquitetura: 0,
      esportes: 0,
      cultura_lazer: 0,
    }
    for (const c of thematicChallenges) {
      if (c.challengeCategory) counts[c.challengeCategory] += 1
    }
    return counts
  }, [thematicChallenges])

  const normalizedSoloMedals = useMemo(
    () => reconcileSoloMedals(soloMedals),
    [soloMedals]
  )

  const challengeMedalCounts = useMemo(() => {
    const counts = { platinum: 0, gold: 0, silver: 0, bronze: 0, total: 0 }
    for (const c of thematicChallenges) {
      const rec = normalizedSoloMedals[`challenge:${c.id}`]
      if (!rec || rec.medal === 'none') continue
      counts[rec.medal] += 1
      counts.total += 1
    }
    return counts
  }, [thematicChallenges, normalizedSoloMedals])

  const medalBreakdownTooltip = `Platina: ${challengeMedalCounts.platinum} · Ouro: ${challengeMedalCounts.gold} · Prata: ${challengeMedalCounts.silver} · Bronze: ${challengeMedalCounts.bronze}`

  const filteredChallenges = useMemo(() => {
    const q = normalizeText(search)
    return thematicChallenges.filter(c => {
      if (category !== 'all' && c.challengeCategory !== category) return false
      if (quickFilter === 'medaled') {
        const rec = normalizedSoloMedals[`challenge:${c.id}`]
        if (!rec || rec.medal === 'none') return false
      }
      if (quickFilter === 'unmedaled') {
        const rec = normalizedSoloMedals[`challenge:${c.id}`]
        if (rec && rec.medal !== 'none') return false
      }
      if (!q) return true
      const hay = normalizeText(
        `${c.name} ${c.shortName} ${c.badge} ${c.description} ${c.mechanicsHighlight || ''} ${(c.searchKeywords || []).join(' ')}`
      )
      return hay.includes(q)
    })
  }, [thematicChallenges, category, quickFilter, search, normalizedSoloMedals])

  const selectedRecord = normalizedSoloMedals[`challenge:${selectedMode.id}`]
  const selectedMedalMeta = selectedRecord ? getMedalMeta(selectedRecord.medal) : null
  const selectedNextMedal = getNextMedalInfo(selectedRecord?.bestPct || 0)
  const selectedCatLabel = CATEGORY_LABEL_MAP[selectedMode.challengeCategory || 'natureza']
  const forcedEventDef = selectedMode.forcedEventId
    ? GEOGUESS_EVENTS[selectedMode.forcedEventId]
    : null
  const isLightningMode = selectedMode.forcedEventId === 'destino_relampago'
  const effectiveDuration = isLightningMode ? lightningDurationSec : roundDurationSec
  const requiresVisionSelection = !selectedMode.useCuratedOnly && infiniteEnabled
  const visionSelectionMissing = requiresVisionSelection && useInfinite === null
  const effectiveInfinite =
    !selectedMode.useCuratedOnly && infiniteEnabled && useInfinite === true

  useEffect(() => {
    if (!requiresVisionSelection) setVisionError(false)
  }, [requiresVisionSelection])
  const powersAvailable = schoolPowersEnabled && schoolPowerPool.length > 0
  const eventsAvailable = schoolEventsEnabled && schoolEventPool.length > 0
  const effectivePowersOn = powersEnabled && powersAvailable
  const effectiveEventsOn =
    !selectedMode.forcedEventId && eventsEnabled && eventsAvailable
  const matchMaxPossible = roundCount * 5000

  const handleSelectChallenge = (mode: GeoModeDefinition) => {
    playSfx.click()
    setSelectedId(mode.id)
    setUseInfinite(null)
    setAllowStreetWalk(false)
    setVisionError(false)
    applyModeDefaults(mode)
  }

  const handleRandomChallenge = () => {
    const enabledPool = thematicChallenges.filter(c => isStaff || allowedSet.has(c.id))
    const pool = enabledPool.length > 0 ? enabledPool : thematicChallenges
    const candidates = pool.filter(c => c.id !== selectedMode.id)
    const pickFrom = candidates.length > 0 ? candidates : pool
    const picked = pickFrom[Math.floor(Math.random() * pickFrom.length)]
    if (!picked) return
    playSfx.click()
    setDiceSpinKey(k => k + 1)
    setSelectedId(picked.id)
    setUseInfinite(null)
    setAllowStreetWalk(false)
    setVisionError(false)
    applyModeDefaults(picked)
  }

  const handleLaunch = (targetMode: GeoModeDefinition = selectedMode, isDailyDirect = false) => {
    if (!isDailyDirect && !targetMode.useCuratedOnly && infiniteEnabled && useInfinite === null) {
      playSfx.click()
      setVisionError(true)
      window.requestAnimationFrame(() => {
        visionCardRef.current?.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'center',
        })
        visionFirstBtnRef.current?.focus({ preventScroll: true })
      })
      return
    }
    const dlg = dlgRef.current
    if (dlg?.open) {
      dlg.removeAttribute('data-closing')
      dlg.close()
    }
    if (isDailyDirect) {
      onStart({
        mode: targetMode.id,
        roundCount: targetMode.defaultRounds || 5,
        roundDurationSec: targetMode.defaultDurationSec || 60,
        useInfiniteEngine: false,
        powersEnabled: false,
        eventsEnabled: false,
        allowedPowers: [],
        allowedEvents: [],
      })
      return
    }
    onStart({
      mode: targetMode.id,
      roundCount,
      roundDurationSec:
        targetMode.forcedEventId === 'destino_relampago' ? lightningDurationSec : roundDurationSec,
      useInfiniteEngine: !targetMode.useCuratedOnly && infiniteEnabled && useInfinite === true,
      allowStreetWalk: !targetMode.useCuratedOnly && infiniteEnabled && useInfinite === true,
      powersEnabled: effectivePowersOn,
      eventsEnabled: effectiveEventsOn,
      allowedPowers: effectivePowersOn ? schoolPowerPool : [],
      allowedEvents: effectiveEventsOn ? schoolEventPool : [],
    })
  }

  const clearFilters = () => {
    playSfx.click()
    setCategory('all')
    setQuickFilter('all')
    setSearch('')
  }

  const showDailySpotlight =
    Boolean(dailyMode) && category === 'all' && quickFilter === 'all' && !search.trim()

  const dailyRecord = normalizedSoloMedals['challenge:desafio_diario']

  return (
    <dialog
      ref={dlgRef}
      aria-labelledby="geo-challenges-title"
      {...({ closedby: 'any' } as any)}
      onClose={() => {
        if (open) onClose()
      }}
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      className="geo-challenges-dialog"
    >
      <div className="relative flex flex-col h-[100dvh] sm:h-[min(88dvh,720px)] rounded-none sm:rounded-2xl bg-[#0b1120] border-0 sm:border border-white/[0.10] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden">
        {/* Header */}
        <header
          className="geo-modal-header px-4 sm:px-5 pt-3 pb-3 sm:py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <h2
              id="geo-challenges-title"
              className="text-base sm:text-lg font-bold tracking-tight text-white truncate"
            >
              Desafios
            </h2>
            <span
              title={medalBreakdownTooltip}
              aria-label={`${challengeMedalCounts.total} de ${thematicChallenges.length} medalhas conquistadas. ${medalBreakdownTooltip}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] font-medium text-slate-300 tabular-nums shrink-0"
            >
              <Trophy size={12} className="text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                {challengeMedalCounts.total}/{thematicChallenges.length} medalhas
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-8 sm:h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 focus-visible:outline-offset-2"
          >
            <X size={16} />
          </button>
        </header>

        {/* Main Split-Pane Body */}
        <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[minmax(0,1fr)_340px] lg:grid-cols-[minmax(0,1fr)_360px] overflow-hidden">
          {/* LEFT PANE: Catalog */}
          <section
            aria-label="Catálogo de desafios"
            className="flex-1 min-h-0 flex flex-col overflow-hidden min-w-0"
          >
            <div className="px-4 sm:px-5 pt-3.5 pb-3 space-y-2.5 shrink-0">
              {/* Category Tabs */}
              <div
                role="tablist"
                aria-label="Categorias de desafios"
                className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.07] overflow-x-auto no-scrollbar"
              >
                {CATEGORY_TABS.map(tab => {
                  const active = category === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        playSfx.click()
                        setCategory(tab.id)
                      }}
                      className={cn(
                        'flex-1 shrink-0 min-w-fit h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400 focus-visible:outline-offset-1',
                        active
                          ? 'bg-white/[0.10] text-white'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                      )}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          'text-[11px] tabular-nums',
                          active ? 'text-slate-300' : 'text-slate-500'
                        )}
                      >
                        {categoryCounts[tab.id]}
                      </span>
                    </button>
                  )
                })}
              </div>

              {/* Search + Filter Select */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Buscar desafio..."
                    aria-label="Buscar desafio"
                    className="w-full h-9 pl-9 pr-8 rounded-xl bg-white/[0.04] border border-white/[0.10] focus:border-amber-400/60 focus:outline-none text-xs font-medium text-white placeholder:text-slate-500 transition"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Limpar busca"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <div className="relative shrink-0">
                  <select
                    value={quickFilter}
                    onChange={e => {
                      playSfx.click()
                      setQuickFilter(e.target.value as QuickFilter)
                    }}
                    aria-label="Filtrar desafios"
                    className="appearance-none h-9 pl-3 pr-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.10] focus:border-amber-400/60 focus:outline-none text-xs font-medium text-slate-200 cursor-pointer transition"
                  >
                    <option value="all" className="bg-[#0f172a] text-slate-100">
                      Todos
                    </option>
                    <option value="unmedaled" className="bg-[#0f172a] text-slate-100">
                      Sem medalha
                    </option>
                    <option value="medaled" className="bg-[#0f172a] text-slate-100">
                      Com medalha
                    </option>
                  </select>
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                </div>
              </div>
            </div>

            {/* Scrollable Catalog */}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pb-4 space-y-2.5 geo-challenges-scroll">
              {/* Compact Daily Challenge Strip */}
              {showDailySpotlight && dailyMode && (
                <div className="rounded-xl px-3.5 py-2.5 bg-amber-500/[0.07] border border-amber-400/25 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CalendarDays
                      size={18}
                      aria-hidden="true"
                      className="text-amber-400 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-white">Desafio Diário</span>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {formatDateBr(dailyDateKey)}
                        </span>
                        {dailyCompletedToday && (
                          <span className="text-[10px] font-semibold text-emerald-400">
                            Concluído
                          </span>
                        )}
                        {dailyRecord && dailyRecord.medal !== 'none' && (
                          <span className="text-[11px] font-medium text-slate-300 tabular-nums">
                            {getMedalMeta(dailyRecord.medal)?.emoji} {dailyRecord.bestPct}%
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        5 destinos inéditos iguais para toda a escola hoje
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!dailyEnabled || launching}
                    onClick={() => handleLaunch(dailyMode, true)}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-200 text-xs font-semibold transition cursor-pointer disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400 focus-visible:outline-offset-2"
                  >
                    {dailyEnabled ? (dailyCompletedToday ? 'Rejogar' : 'Jogar') : 'Pausado'}
                  </button>
                </div>
              )}

              {/* Challenge Cards Grid */}
              {filteredChallenges.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/[0.12] bg-white/[0.02] p-8 text-center space-y-2.5">
                  <Compass size={26} className="mx-auto text-slate-500" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-200">
                    Nenhum desafio encontrado
                  </p>
                  <p className="text-xs text-slate-400">
                    Tente buscar por outro termo ou limpar os filtros ativos.
                  </p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-medium text-white cursor-pointer transition"
                  >
                    <RotateCcw size={12} /> Limpar filtros
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredChallenges.map(m => {
                    const active = selectedMode.id === m.id
                    const enabled = isStaff || allowedSet.has(m.id)
                    const rec = normalizedSoloMedals[`challenge:${m.id}`]
                    const medalMeta = rec ? getMedalMeta(rec.medal) : null
                    const bestPct = rec?.bestPct || 0

                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectChallenge(m)}
                        className={cn(
                          'relative overflow-hidden text-left rounded-xl p-3 border flex flex-col justify-between gap-2 transition-colors cursor-pointer min-w-0 focus-visible:outline-2 focus-visible:outline-amber-400 focus-visible:outline-offset-2',
                          active
                            ? 'bg-amber-500/[0.09] border-amber-400/70 shadow-[0_0_0_1px_rgba(251,191,36,0.25)]'
                            : enabled
                              ? 'bg-white/[0.025] hover:bg-white/[0.055] border-white/[0.07] hover:border-white/[0.16]'
                              : 'bg-white/[0.015] border-white/[0.06] opacity-50'
                        )}
                      >
                        {/* Top row */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-8 h-8 rounded-lg bg-white/[0.05] text-base flex items-center justify-center shrink-0"
                            >
                              {m.emoji}
                            </span>
                            <h3 className="text-[13px] font-semibold text-white leading-tight truncate">
                              {m.name}
                            </h3>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {!enabled ? (
                              <span className="text-[10px] font-medium text-rose-300/90">
                                Pausado
                              </span>
                            ) : medalMeta ? (
                              <span className="text-[11px] font-semibold text-slate-200 tabular-nums">
                                <span aria-hidden="true">{medalMeta.emoji}</span> {bestPct}%
                              </span>
                            ) : m.isNew ? (
                              <span className="text-[10px] font-semibold text-amber-300">
                                Novo
                              </span>
                            ) : null}
                            {active && (
                              <Check
                                size={14}
                                strokeWidth={2.5}
                                aria-hidden="true"
                                className="text-amber-400 shrink-0"
                              />
                            )}
                          </div>
                        </div>

                        {/* Middle row */}
                        <p className="text-[11.5px] text-slate-400 leading-relaxed line-clamp-2">
                          {m.description}
                        </p>

                        {/* Bottom row */}
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                          <span>
                            {m.defaultRounds}r · {m.defaultDurationSec}s
                          </span>
                        </div>

                        {/* Progress line (only when played) */}
                        {bestPct > 0 && (
                          <div
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.06]"
                          >
                            <div
                              className="h-full bg-amber-400 transition-[width] duration-300"
                              style={{ width: `${Math.max(0, Math.min(100, bestPct))}%` }}
                            />
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </section>

          {/* RIGHT PANE: Summary & Settings */}
          <aside
            aria-label="Detalhes e configuração do desafio selecionado"
            className="shrink-0 md:h-full md:min-h-0 flex flex-col bg-[#0e1526] md:bg-white/[0.015] border-t md:border-t-0 md:border-l border-white/[0.08]"
          >
            <div className="px-4 sm:px-5 py-3 md:py-3.5 space-y-3 md:flex-1 md:overflow-y-auto">
              {/* Selected Challenge Summary (desktop/tablet) */}
              <div className="hidden md:block space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <div
                    aria-hidden="true"
                    className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.09] flex items-center justify-center text-xl shrink-0"
                  >
                    {selectedMode.emoji}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="text-sm font-bold text-white leading-snug truncate">
                      {selectedMode.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-400">
                      <span>{selectedCatLabel}</span>
                      {selectedMode.useCuratedOnly && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span>Acervo curado</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                  {selectedMode.mechanicsHighlight || selectedMode.description}
                </p>

                {forcedEventDef && (
                  <div className="rounded-lg bg-white/[0.04] border border-white/[0.08] px-2.5 py-1.5 text-[11px] text-slate-300 flex items-start gap-2 leading-snug">
                    <span aria-hidden="true" className="text-sm leading-none shrink-0 mt-0.5">
                      {forcedEventDef.emoji}
                    </span>
                    <span className="line-clamp-2">
                      <strong className="text-slate-100 font-semibold">
                        Regra fixa — {forcedEventDef.name}:
                      </strong>{' '}
                      {forcedEventDef.description}
                    </span>
                  </div>
                )}

                {/* Compact Medal Progress */}
                <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
                      <Trophy size={12} className="text-amber-400 shrink-0" aria-hidden="true" />
                      {selectedMedalMeta ? (
                        <span className="tabular-nums">
                          {selectedMedalMeta.emoji} {selectedMedalMeta.label} · {selectedRecord?.bestPct || 0}%
                        </span>
                      ) : (
                        <span className="text-slate-400">Sem medalha</span>
                      )}
                    </span>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {selectedNextMedal.nextTier
                        ? `Meta: ${selectedNextMedal.emoji} ${selectedNextMedal.minPct}%`
                        : '💎 Completa'}
                    </span>
                  </div>

                  <div className="relative w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-[width] duration-300"
                      style={{
                        width: `${Math.max(0, Math.min(100, selectedRecord?.bestPct || 0))}%`,
                      }}
                    />
                    {GEO_MEDAL_TIERS.map(tier => (
                      <span
                        key={tier.id}
                        aria-hidden="true"
                        title={`${tier.label} (≥ ${tier.minPct}%)`}
                        className="absolute top-0 bottom-0 w-px bg-white/30 pointer-events-none"
                        style={{ left: `${tier.minPct}%` }}
                      />
                    ))}
                  </div>

                  {selectedRecord && (
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      Recorde:{' '}
                      <strong className="text-slate-200 font-semibold">
                        {formatPts(selectedRecord.bestScore)} pts
                      </strong>{' '}
                      · {selectedRecord.attempts}{' '}
                      {selectedRecord.attempts === 1 ? 'tentativa' : 'tentativas'}
                    </p>
                  )}
                </div>
              </div>

              {/* Compact Fixed Rule Note (mobile only) */}
              {forcedEventDef && (
                <div className="md:hidden rounded-lg bg-white/[0.04] border border-white/[0.08] px-2.5 py-1.5 text-[11px] text-slate-300 flex items-center gap-1.5 truncate">
                  <span aria-hidden="true" className="text-xs leading-none shrink-0">
                    {forcedEventDef.emoji}
                  </span>
                  <span className="truncate">
                    <strong className="text-slate-100 font-semibold">Regra fixa:</strong>{' '}
                    {forcedEventDef.name}
                  </span>
                </div>
              )}

              {/* Match Settings */}
              <div className="space-y-2.5 md:pt-2.5 md:border-t md:border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Configuração
                  </span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    Máx. {formatPts(matchMaxPossible)} pts
                  </span>
                </div>

                {/* Rounds */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">Rodadas</span>
                    <span className="text-slate-400 tabular-nums">{roundCount}</span>
                  </div>
                  <div
                    role="group"
                    aria-label="Quantidade de rodadas"
                    className="grid grid-cols-5 gap-1 p-0.5 rounded-xl bg-white/[0.03] border border-white/[0.07]"
                  >
                    {ROUND_OPTIONS.map(r => {
                      const active = roundCount === r
                      return (
                        <button
                          key={r}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            playSfx.click()
                            setRoundCount(r)
                          }}
                          className={cn(
                            'h-7 md:h-8 rounded-lg border text-xs font-semibold tabular-nums transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 focus-visible:outline-offset-1',
                            active
                              ? 'bg-amber-400/20 text-amber-200 border-amber-400/40'
                              : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                          )}
                        >
                          {r}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Duration */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">Tempo por rodada</span>
                    <span className="text-slate-400 tabular-nums">{effectiveDuration}s</span>
                  </div>
                  {isLightningMode ? (
                    <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-1.5 text-[11px] font-medium text-amber-200 flex items-center gap-2">
                      <Lock size={12} className="shrink-0 text-amber-400" aria-hidden="true" />
                      <span>{lightningDurationSec}s fixo · Regra do Desafio Relâmpago</span>
                    </div>
                  ) : (
                    <div
                      role="group"
                      aria-label="Tempo por rodada"
                      className="grid grid-cols-5 gap-1 p-0.5 rounded-xl bg-white/[0.03] border border-white/[0.07]"
                    >
                      {DURATION_OPTIONS.map(sec => {
                        const active = roundDurationSec === sec
                        return (
                          <button
                            key={sec}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              playSfx.click()
                              setRoundDurationSec(sec)
                            }}
                            className={cn(
                              'h-7 md:h-8 rounded-lg border text-xs font-semibold tabular-nums transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 focus-visible:outline-offset-1',
                              active
                                ? 'bg-amber-400/20 text-amber-200 border-amber-400/40'
                                : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                            )}
                          >
                            {sec}s
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Modo de Visão */}
                {!selectedMode.useCuratedOnly && (
                  infiniteEnabled ? (
                    <div
                      ref={visionCardRef}
                      className={cn(
                        'rounded-xl border p-2.5 space-y-2 transition-colors',
                        visionError
                          ? 'bg-rose-950/20 border-rose-400/70 ring-2 ring-rose-400/25'
                          : 'bg-white/[0.025] border-white/[0.07]'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Modo de Visão
                        </span>
                        {useInfinite === null ? (
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full border text-[9.5px] font-bold uppercase tracking-wide shrink-0',
                              visionError
                                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                                : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                            )}
                          >
                            Obrigatório
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-emerald-500/15 border-emerald-400/35 text-emerald-200 text-[9.5px] font-bold uppercase tracking-wide shrink-0">
                            <Check size={10} strokeWidth={3} aria-hidden="true" />
                            <span>Selecionado</span>
                          </span>
                        )}
                      </div>

                      <div
                        role="radiogroup"
                        aria-label="Modo de visão do desafio"
                        aria-required="true"
                        aria-invalid={visionError ? 'true' : 'false'}
                        aria-describedby={visionError ? visionErrorId : undefined}
                        className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-950/70 border border-white/[0.08]"
                      >
                        <button
                          ref={visionFirstBtnRef}
                          type="button"
                          role="radio"
                          title="Andar 360°"
                          aria-checked={useInfinite === true}
                          onClick={() => {
                            playSfx.click()
                            setUseInfinite(true)
                            setAllowStreetWalk(true)
                            setVisionError(false)
                          }}
                          className={cn(
                            'px-2 py-2 rounded-md border text-left flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300',
                            useInfinite === true
                              ? 'bg-cyan-500/20 border-cyan-400/60 text-white'
                              : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                          )}
                        >
                          <Orbit
                            size={15}
                            className={useInfinite === true ? 'text-cyan-300 shrink-0' : 'text-slate-500 shrink-0'}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 leading-tight">
                            <span className="block text-[11px] font-bold truncate">Andar 360°</span>
                            <span className="block text-[9.5px] opacity-75 truncate">Ruas reais 360°</span>
                          </span>
                        </button>

                        <button
                          type="button"
                          role="radio"
                          title="Sem Mover"
                          aria-checked={useInfinite === false}
                          onClick={() => {
                            playSfx.click()
                            setUseInfinite(false)
                            setAllowStreetWalk(false)
                            setVisionError(false)
                          }}
                          className={cn(
                            'px-2 py-2 rounded-md border text-left flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300',
                            useInfinite === false
                              ? 'bg-amber-500/20 border-amber-400/60 text-amber-50'
                              : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                          )}
                        >
                          <Eye
                            size={15}
                            className={useInfinite === false ? 'text-amber-300 shrink-0' : 'text-slate-500 shrink-0'}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 leading-tight">
                            <span className="block text-[11px] font-bold truncate">Sem Mover</span>
                            <span className="block text-[9.5px] opacity-75 truncate">Imagens 2D c/ zoom</span>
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
                    <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] px-3 py-2 text-[11px] text-slate-300 flex items-center gap-2 leading-snug">
                      <Eye size={14} className="text-amber-300 shrink-0" aria-hidden="true" />
                      <span>
                        Modo de Visão: <strong className="text-white">Sem Mover (2D)</strong> — 360° desativado pela coordenação escolar.
                      </span>
                    </div>
                  )
                )}

                {/* Toggles */}
                <div className="grid grid-cols-2 gap-1.5 md:block md:space-y-0 md:rounded-xl md:bg-white/[0.025] md:border md:border-white/[0.07] md:divide-y md:divide-white/[0.06] overflow-hidden">

                  {powersAvailable && (
                  <CompactSwitchRow
                    title="Poderes Especiais"
                    description="Dicas e ajudas opcionais durante a partida"
                    checked={effectivePowersOn}
                    onChange={setPowersEnabled}
                  />
                  )}

                  {!forcedEventDef && eventsAvailable && (
                    <CompactSwitchRow
                      title="Eventos de Arena"
                      description="Bônus e modificadores surpresa opcionais"
                      checked={effectiveEventsOn}
                      onChange={setEventsEnabled}
                    />
                  )}
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* Footer */}
        <footer
          className="geo-modal-footer px-4 sm:px-5 pt-3 pb-3 sm:py-3 border-t border-white/[0.08] bg-[#090e1a] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0"
        >
          <div className="flex items-center gap-1.5 text-xs text-slate-400 min-w-0 truncate tabular-nums">
            <span aria-hidden="true" className="text-sm shrink-0">
              {selectedMode.emoji}
            </span>
            <span className="font-medium text-slate-100 truncate">{selectedMode.name}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="shrink-0">{roundCount}r</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="shrink-0">{effectiveDuration}s</span>
            <span className="hidden md:inline text-slate-600" aria-hidden="true">·</span>
            <span className="hidden md:inline shrink-0">
              {effectivePowersOn ? 'Poderes' : 'Modo Puro'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={launching}
              onClick={handleRandomChallenge}
              className="h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-slate-200 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-amber-400 focus-visible:outline-offset-2"
            >
              <motion.span
                key={diceSpinKey}
                initial={prefersReducedMotion ? false : { rotate: 0 }}
                animate={prefersReducedMotion ? undefined : { rotate: 360 }}
                transition={{ duration: 0.4 }}
                className="inline-flex"
              >
                <Dices size={14} aria-hidden="true" />
              </motion.span>
              <span>Aleatório</span>
            </button>

            <button
              type="button"
              disabled={!isSelectedEnabled || launching}
              aria-disabled={visionSelectionMissing || undefined}
              onClick={() => handleLaunch(selectedMode, false)}
              className={cn(
                'flex-1 sm:flex-initial h-9 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-amber-300 focus-visible:outline-offset-2',
                visionSelectionMissing && 'opacity-75 hover:opacity-95'
              )}
            >
              {launching ? (
                <Loader2 size={15} className="animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Play size={14} fill="currentColor" className="shrink-0" aria-hidden="true" />
              )}
              <span>{isSelectedEnabled ? 'Iniciar Desafio' : 'Desafio Pausado'}</span>
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
