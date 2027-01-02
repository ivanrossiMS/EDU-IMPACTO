'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Bell,
  Bot,
  Check,
  ChevronDown,
  Clock,
  Flame,
  Gamepad2,
  Globe,
  Loader2,
  Lock,
  Search,
  Shield,
  Sparkles,
  Swords,
  Tv,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import {
  PlaySegmentedControl,
  PlaySelect,
  type PlaySegmentedOption,
  type PlaySelectOption,
} from '@/components/impacto-play/PlayFormControls'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  ALL_SNAKE_POWER_IDS,
  DEFAULT_SNAKE_BOT_DIFFICULTY,
  SNAKE_BOT_DIFFICULTIES,
  SNAKE_MODES,
  SNAKE_POWERS,
  SNAKE_TEAM_COLORS,
  SNAKE_TEAM_META,
  type SnakeBotDifficulty,
  type SnakeGameMode,
  type SnakePowerId,
  type SnakeRoomConfig,
  type SnakeTeamColor,
} from '@/lib/impacto-play/snake/types'
import {
  getSnakePowerDynamicDescription,
  type SnakePowerEffectsConfig,
} from '@/lib/impacto-play/snake/snakeArenaConfig'
import { cn } from '@/lib/utils'

export interface SnakeCreateRoomPayload {
  mode: SnakeGameMode
  title: string
  turmaNome?: string
  allowedTurmas?: string[]
  invitedPlayerId?: string | null
  invitedPlayerName?: string | null
  isPrivate: boolean
  allowBots: boolean
  maxPlayers: number
  durationSeconds: number
  botDifficulty: SnakeBotDifficulty
  allowedPowers: SnakePowerId[]
  roomConfig: SnakeRoomConfig
  spectatorHost?: boolean
}

interface SearchStudentOption {
  id: string
  nome: string
  turma: string
  serie: string
  sameTurma?: boolean
  level?: number
  tierEmoji?: string
  avatarUrl?: string | null
  backgroundUrl?: string | null
  borderUrl?: string | null
}

interface TurmaOption {
  id: string
  nome: string
  serie: string
  turno: string
  anoLetivo: string
}

interface SnakeCreateRoomDialogProps {
  open: boolean
  creating: boolean
  isStaff?: boolean
  defaultTurma?: string
  defaultBotsEnabled?: boolean
  defaultBotDifficulty?: SnakeBotDifficulty
  defaultBotCount?: number
  defaultDurationSec?: number
  defaultStartingMass?: 160 | 320 | 550
  defaultMinesEnabled?: boolean
  powersAllowed?: boolean
  allowedModes?: SnakeGameMode[]
  allowedPowerIds?: SnakePowerId[]
  powerEffects?: Partial<SnakePowerEffectsConfig> | null
  powerDurationMs?: number
  onClose: () => void
  onSubmit: (payload: SnakeCreateRoomPayload) => Promise<void> | void
}

const MODE_SELECT_OPTIONS: PlaySelectOption<SnakeGameMode>[] = SNAKE_MODES.map(m => ({
  value: m.id,
  label: m.name,
  emoji: m.emoji,
  color: m.accentColor,
  badge: m.shortTag,
}))

const DURATION_OPTIONS: PlaySelectOption<string>[] = [
  { value: '120', label: '2 min', badge: 'Rápida' },
  { value: '150', label: '2 min 30s', badge: 'Sprint' },
  { value: '180', label: '3 min' },
  { value: '210', label: '3 min 30s' },
  { value: '240', label: '4 min', badge: 'Padrão' },
  { value: '300', label: '5 min' },
  { value: '420', label: '7 min', badge: 'Longa' },
]

const PLAYER_COUNT_VALUES = [2, 6, 12, 18, 20, 24, 30, 40] as const

const DUEL_BOT_OPTIONS: PlaySelectOption<string>[] = [
  { value: '0', label: 'Sem bots', description: 'Apenas jogadores reais' },
  { value: '1', label: '1 rival IA', badge: 'Auto', description: 'Entra se a sala ficar vazia' },
]

const MULTI_BOT_OPTIONS: PlaySelectOption<string>[] = [
  { value: '0', label: 'Sem bots', description: 'Apenas jogadores reais' },
  { value: '4', label: '4 bots' },
  { value: '8', label: '8 bots', badge: 'Equilibrado' },
  { value: '10', label: '10 bots', badge: 'Padrão' },
  { value: '14', label: '14 bots', badge: 'Intenso' },
]

const BOT_DIFFICULTY_OPTIONS: PlaySegmentedOption<SnakeBotDifficulty>[] = [
  { value: 'easy', label: 'Fácil', dotColor: '#34d399' },
  { value: 'medium', label: 'Médio', dotColor: '#fbbf24' },
  { value: 'hard', label: 'Difícil', dotColor: '#fb7185' },
]

const ATTACK_POWERS: SnakePowerId[] = [
  'freeze',
  'hurricane',
  'split',
  'dominance',
  'phoenix',
  'shield',
  'lightning_dash',
  'bomb_trail',
  'vampire_bite',
  'black_hole',
  'prism_wall',
]
const MOBILITY_POWERS: SnakePowerId[] = [
  'turbo',
  'magnet',
  'ghost',
  'teleport',
  'second_chance',
  'shield',
  'chrono_field',
  'midas_touch',
  'stealth_cloak',
]

function formatDurationShort(sec: number): string {
  const mins = Math.floor(sec / 60)
  const rem = sec % 60
  return rem === 0 ? `${mins} min` : `${mins}m${String(rem).padStart(2, '0')}s`
}

interface SnakeOptionSwitchRowProps {
  icon: React.ReactNode
  title: string
  description: string
  checked: boolean
  disabled?: boolean
  onColorClass?: string
  trailingAction?: React.ReactNode
  onChange: (checked: boolean) => void
}

function SnakeOptionSwitchRow({
  icon,
  title,
  description,
  checked,
  disabled = false,
  onColorClass = 'bg-emerald-400',
  trailingAction,
  onChange,
}: SnakeOptionSwitchRowProps) {
  const switchId = useId()
  const titleId = useId()
  const descId = useId()

  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <label
        htmlFor={switchId}
        className={cn(
          'flex items-center gap-3 min-w-0 flex-1 select-none',
          disabled ? 'cursor-default' : 'cursor-pointer'
        )}
      >
        <span className="shrink-0" aria-hidden="true">
          {icon}
        </span>
        <span className="min-w-0">
          <span id={titleId} className="block text-xs sm:text-[13px] font-bold text-white leading-tight">
            {title}
          </span>
          <span id={descId} className="block text-[11px] text-slate-400 leading-snug truncate mt-0.5">
            {description}
          </span>
        </span>
      </label>

      <div className="flex items-center gap-2.5 shrink-0">
        {trailingAction}

        <label
          htmlFor={switchId}
          className={cn(
            'relative inline-flex items-center shrink-0 select-none',
            disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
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
              'relative w-[60px] h-7 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-300 peer-focus-visible:outline-offset-2',
              checked ? onColorClass : 'bg-slate-800 border border-white/20'
            )}
          >
            <span
              className={cn(
                'absolute top-1/2 -translate-y-1/2 text-[10px] font-black tracking-wide leading-none transition-opacity',
                checked ? 'left-2.5 text-slate-950 opacity-100' : 'right-2 text-slate-200 opacity-100'
              )}
            >
              {checked ? 'ON' : 'OFF'}
            </span>
            <span
              className={cn(
                'absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none',
                checked ? 'translate-x-8' : 'translate-x-0'
              )}
            />
          </span>
        </label>
      </div>
    </div>
  )
}

export const SnakeCreateRoomDialog: React.FC<SnakeCreateRoomDialogProps> = ({
  open,
  creating,
  isStaff = false,
  defaultTurma = '',
  defaultBotsEnabled = true,
  defaultBotDifficulty = DEFAULT_SNAKE_BOT_DIFFICULTY,
  defaultBotCount = 10,
  defaultDurationSec = 240,
  defaultStartingMass = 160,
  defaultMinesEnabled = true,
  powersAllowed = true,
  allowedModes,
  allowedPowerIds,
  powerEffects = null,
  powerDurationMs,
  onClose,
  onSubmit,
}) => {
  const { withPlayContext } = usePlayContextParams()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const pointerDownOutside = useRef(false)
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null)
  const [openSelectKey, setOpenSelectKey] = useState<string | null>(null)
  const studentSearchRef = useRef<HTMLInputElement | null>(null)

  const titleId = useId()
  const modeSelectId = useId()
  const modeLabelId = useId()
  const roomNameId = useId()
  const turmaInputId = useId()
  const studentSearchId = useId()
  const durationSelectId = useId()
  const durationLabelId = useId()
  const playersSelectId = useId()
  const playersLabelId = useId()
  const botsSelectId = useId()
  const botsLabelId = useId()
  const powerPickerId = useId()

  const availableModes = useMemo(
    () =>
      !isStaff && Array.isArray(allowedModes) && allowedModes.length > 0
        ? SNAKE_MODES.filter(m => allowedModes.includes(m.id))
        : SNAKE_MODES,
    [isStaff, allowedModes]
  )
  const modeSelectOptions = useMemo<PlaySelectOption<SnakeGameMode>[]>(
    () =>
      availableModes.map(m => ({
        value: m.id,
        label: m.name,
        emoji: m.emoji,
        color: m.accentColor,
        badge: m.shortTag,
      })),
    [availableModes]
  )
  const availablePowerIds = useMemo<SnakePowerId[]>(
    () =>
      !isStaff && Array.isArray(allowedPowerIds)
        ? allowedPowerIds
        : [...ALL_SNAKE_POWER_IDS],
    [isStaff, allowedPowerIds]
  )
  const effectivePowersAllowed = isStaff || (powersAllowed && availablePowerIds.length > 0)

  const defaultMode = availableModes[0] || SNAKE_MODES[0]
  const [mode, setMode] = useState<SnakeGameMode>(defaultMode.id)
  const [title, setTitle] = useState('')
  const [turmaNome, setTurmaNome] = useState(defaultTurma)
  const [selectedTurmas, setSelectedTurmas] = useState<string[]>(defaultTurma ? [defaultTurma] : [])
  const [turmasCatalog, setTurmasCatalog] = useState<TurmaOption[]>([])
  const [loadingTurmas, setLoadingTurmas] = useState(false)
  const [resolvedStudentTurma, setResolvedStudentTurma] = useState(defaultTurma)

  // Duelo 1v1 Student Search
  const [studentQuery, setStudentQuery] = useState('')
  const [studentOptions, setStudentOptions] = useState<SearchStudentOption[]>([])
  const [turmaClassmates, setTurmaClassmates] = useState<SearchStudentOption[]>([])
  const [searchingStudents, setSearchingStudents] = useState(false)
  const [selectedOpponent, setSelectedOpponent] = useState<SearchStudentOption | null>(null)
  const [duelOpponentError, setDuelOpponentError] = useState<string | null>(null)

  // Equipes active colors
  const [activeTeams, setActiveTeams] = useState<SnakeTeamColor[]>([...SNAKE_TEAM_COLORS])

  const [isPrivate, setIsPrivate] = useState(false)
  const [durationSeconds, setDurationSeconds] = useState<number>(defaultDurationSec || defaultMode.defaultDurationSec)
  const [maxPlayers, setMaxPlayers] = useState<number>(defaultMode.maxPlayers)
  const [botCount, setBotCount] = useState<number>(defaultBotsEnabled ? defaultBotCount : 0)
  const [botDifficulty, setBotDifficulty] = useState<SnakeBotDifficulty>(defaultBotDifficulty)
  const [bonusDensity, setBonusDensity] = useState<'normal' | 'frenzy'>('normal')
  const [minesEnabled, setMinesEnabled] = useState<boolean>(defaultMinesEnabled)
  const [powersEnabled, setPowersEnabled] = useState<boolean>(effectivePowersAllowed)
  const [allowedPowers, setAllowedPowers] = useState<SnakePowerId[]>(
    effectivePowersAllowed ? availablePowerIds : []
  )
  const [showPowerPicker, setShowPowerPicker] = useState(false)
  const [spectatorHost, setSpectatorHost] = useState(false)

  useEffect(() => {
    if (!open) return
    setSpectatorHost(false)
    const initialMode = availableModes[0] || SNAKE_MODES[0]
    setMode(initialMode.id)
    setTitle('')
    setTurmaNome(defaultTurma)
    setResolvedStudentTurma(defaultTurma)
    setSelectedTurmas(defaultTurma ? [defaultTurma] : [])
    setStudentQuery('')
    setStudentOptions([])
    setSelectedOpponent(null)
    setDuelOpponentError(null)
    setActiveTeams([...SNAKE_TEAM_COLORS])
    setIsPrivate(false)
    setDurationSeconds(
      initialMode.id === 'sobrevivencia' ? 0 : defaultDurationSec || initialMode.defaultDurationSec || 240
    )
    setMaxPlayers(initialMode.maxPlayers)
    setBotCount(defaultBotsEnabled ? defaultBotCount : 0)
    setBotDifficulty(defaultBotDifficulty || DEFAULT_SNAKE_BOT_DIFFICULTY)
    setBonusDensity(initialMode.id === 'chuva_bonus' ? 'frenzy' : 'normal')
    setMinesEnabled(defaultMinesEnabled)
    setPowersEnabled(effectivePowersAllowed)
    setAllowedPowers(effectivePowersAllowed ? availablePowerIds : [])
    setShowPowerPicker(false)
    setOpenSelectKey(null)
  }, [
    open,
    defaultTurma,
    defaultBotsEnabled,
    defaultBotDifficulty,
    defaultBotCount,
    defaultDurationSec,
    defaultMinesEnabled,
    effectivePowersAllowed,
    isStaff,
    availableModes,
    availablePowerIds,
  ])

  // Load school turmas once and reuse across dialog openings
  useEffect(() => {
    if (!open || turmasCatalog.length > 0) return
    let cancelled = false
    setLoadingTurmas(true)
    apiFetch(withPlayContext('/api/impacto-play/snake/turmas'), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (cancelled || !json) return
        if (Array.isArray(json.turmas)) setTurmasCatalog(json.turmas)
        if (json.myTurma) {
          setResolvedStudentTurma(json.myTurma)
          if (!isStaff) setTurmaNome(json.myTurma)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingTurmas(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, turmasCatalog.length, isStaff, withPlayContext])

  // Load classmates & debounced search when mode is duelo_1v1
  useEffect(() => {
    if (!open || mode !== 'duelo_1v1') return
    let cancelled = false
    const clean = studentQuery.trim()
    const timer = window.setTimeout(() => {
      setSearchingStudents(true)
      const qs = clean.length >= 2 ? `?search=${encodeURIComponent(clean)}` : ''
      apiFetch(withPlayContext(`/api/impacto-play/snake/students${qs}`), { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (cancelled || !json) return
          if (clean.length < 2) {
            const list = Array.isArray(json.turmaClassmates) ? json.turmaClassmates : []
            setTurmaClassmates(list)
            setStudentOptions(list)
          } else {
            setStudentOptions(Array.isArray(json.students) ? json.students : [])
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setSearchingStudents(false)
        })
    }, clean.length >= 2 ? 220 : 0)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, mode, studentQuery, withPlayContext])

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (open) {
      if (!dlg.open) {
        try {
          dlg.showModal()
        } catch {}
      }
    } else if (dlg.open) {
      setOpenSelectKey(null)
      dlg.close()
    }
  }, [open])

  const selectedModeMeta = useMemo(
    () => SNAKE_MODES.find(m => m.id === mode) || SNAKE_MODES[0],
    [mode]
  )

  const playerOptions = useMemo<PlaySelectOption<string>[]>(
    () =>
      PLAYER_COUNT_VALUES.map(n => ({
        value: String(n),
        label: `${n} jogadores`,
        badge: mode === 'duelo_1v1' && n === 2 ? '1×1' : undefined,
      })),
    [mode]
  )

  const isSurvivalMode = mode === 'sobrevivencia'
  const botOptions = mode === 'duelo_1v1' ? DUEL_BOT_OPTIONS : MULTI_BOT_OPTIONS
  const effectiveMaxPlayers = mode === 'duelo_1v1' ? 2 : maxPlayers
  const effectiveBotCount = mode === 'duelo_1v1' ? (botCount > 0 ? 1 : 0) : botCount
  const allowBots = effectiveBotCount > 0
  const isFrenzyLocked = mode === 'chuva_bonus'
  const isFrenzyActive = isFrenzyLocked || bonusDensity === 'frenzy'
  const showTurmaSection = mode === 'batalha_turmas' || (isStaff && mode !== 'duelo_1v1')
  const lockedStudentTurma = resolvedStudentTurma || defaultTurma || turmaNome

  const handleSelectMode = (nextMode: SnakeGameMode) => {
    const meta = SNAKE_MODES.find(m => m.id === nextMode) || SNAKE_MODES[0]
    setMode(nextMode)
    setDurationSeconds(nextMode === 'sobrevivencia' ? 0 : meta.defaultDurationSec || defaultDurationSec || 240)
    setMaxPlayers(meta.maxPlayers)
    setBonusDensity(nextMode === 'chuva_bonus' ? 'frenzy' : 'normal')
    setDuelOpponentError(null)
    if (nextMode === 'batalha_turmas' && !isStaff) {
      setTurmaNome(lockedStudentTurma)
    }
    if (nextMode === 'duelo_1v1') {
      setIsPrivate(true)
      setBotCount(0)
    } else {
      setBotCount(prev => {
        if (prev === 0) return defaultBotsEnabled ? 10 : 0
        if (prev === 1) return 10
        return prev
      })
    }
  }

  const handleDropdownOpenChange = (key: string) => (isOpen: boolean) => {
    setOpenSelectKey(prev => (isOpen ? key : prev === key ? null : prev))
  }

  const togglePower = (pid: SnakePowerId) => {
    playSfx.click()
    setAllowedPowers(prev => {
      if (prev.includes(pid)) {
        return prev.length > 1 ? prev.filter(x => x !== pid) : prev
      }
      return [...prev, pid]
    })
  }

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dlg = dialogRef.current
    if (!dlg) return false
    const r = dlg.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    pointerDownOutside.current = isOutside(e)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (pointerDownOutside.current && isOutside(e) && !creating && openSelectKey === null) {
      dialogRef.current?.close()
    }
    pointerDownOutside.current = false
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (creating) return

    if (mode === 'duelo_1v1' && !isStaff && !selectedOpponent) {
      setDuelOpponentError('Busque e selecione o aluno que você deseja desafiar no Duelo 1×1.')
      studentSearchRef.current?.focus()
      return
    }

    const effectiveTurmas =
      mode === 'batalha_turmas'
        ? isStaff
          ? selectedTurmas
          : lockedStudentTurma
            ? [lockedStudentTurma]
            : []
        : undefined

    const effectiveTurmaLabel =
      mode === 'batalha_turmas'
        ? (effectiveTurmas || []).join(', ')
        : turmaNome.trim()

    await onSubmit({
      mode,
      title: title.trim(),
      turmaNome: effectiveTurmaLabel,
      allowedTurmas: effectiveTurmas,
      invitedPlayerId: mode === 'duelo_1v1' ? selectedOpponent?.id || null : null,
      invitedPlayerName: mode === 'duelo_1v1' ? selectedOpponent?.nome || null : null,
      isPrivate: mode === 'duelo_1v1' && selectedOpponent ? true : isPrivate,
      allowBots,
      maxPlayers: effectiveMaxPlayers,
      durationSeconds,
      botDifficulty,
      allowedPowers: powersEnabled ? allowedPowers : [],
      spectatorHost: isStaff ? spectatorHost : false,
      roomConfig: {
        startingMass: defaultStartingMass,
        botCount: effectiveBotCount,
        botDifficulty,
        bonusDensity: isFrenzyActive ? 'frenzy' : 'normal',
        powersEnabled,
        minesEnabled,
        allowedPowers: powersEnabled ? allowedPowers : [],
        ...(effectiveTurmas && effectiveTurmas.length > 0 ? { allowedTurmas: effectiveTurmas } : {}),
        ...(mode === 'duelo_1v1' && selectedOpponent
          ? { invitedPlayerId: selectedOpponent.id, invitedPlayerName: selectedOpponent.nome }
          : {}),
        ...(mode === 'equipes' ? { activeTeams } : {}),
      },
    })
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={e => {
        if (creating || openSelectKey !== null) {
          e.preventDefault()
        }
      }}
      onClose={() => {
        setOpenSelectKey(null)
        if (open) onClose()
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: creating || openSelectKey !== null ? 'none' : 'any' } as any)}
      className="play-dialog play-dialog-lg w-full"
    >
      <div className="play-card rounded-3xl w-full max-h-[90dvh] flex flex-col overflow-hidden border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.85)]">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-slate-950/50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shrink-0">
              {isStaff && spectatorHost ? <Tv size={18} aria-hidden="true" /> : <Gamepad2 size={18} aria-hidden="true" />}
            </div>
            <h1 id={titleId} className="text-base sm:text-lg font-black text-white play-display truncate">
              {isStaff && spectatorHost ? 'Abrir Sala na Lousa' : 'Criar Sala Personalizada'}
            </h1>
          </div>

          <button
            type="button"
            disabled={creating}
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar criação de sala"
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form + Pinned Footer */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto no-scrollbar px-5 sm:px-6 py-4 sm:py-5 space-y-4">
            {/* Collaborator Participation Mode */}
            {isStaff && (
              <div className="rounded-2xl bg-amber-500/8 border border-amber-400/25 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                    <Sparkles size={13} className="text-amber-300" aria-hidden="true" />
                    <span>Participação do Colaborador</span>
                  </span>
                  <span className="text-[10px] font-bold text-amber-200/80">
                    Sem XP • Fora do Ranking
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={!spectatorHost}
                    onClick={() => {
                      playSfx.click()
                      setSpectatorHost(false)
                    }}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-left text-xs font-bold flex items-center gap-2 cursor-pointer transition',
                      !spectatorHost
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-white'
                        : 'bg-slate-950/60 border-white/10 text-slate-300 hover:text-white'
                    )}
                  >
                    <Gamepad2 size={15} className={!spectatorHost ? 'text-emerald-300 shrink-0' : 'text-slate-400 shrink-0'} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block leading-tight">Jogar na sala</span>
                      <span className="block text-[10px] font-medium text-slate-300/90">Ganha moedas, sem XP</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={spectatorHost}
                    onClick={() => {
                      playSfx.click()
                      setSpectatorHost(true)
                    }}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-left text-xs font-bold flex items-center gap-2 cursor-pointer transition',
                      spectatorHost
                        ? 'bg-cyan-500/20 border-cyan-400/60 text-white'
                        : 'bg-slate-950/60 border-white/10 text-slate-300 hover:text-white'
                    )}
                  >
                    <Tv size={15} className={spectatorHost ? 'text-cyan-300 shrink-0' : 'text-slate-400 shrink-0'} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block leading-tight">Apenas Lousa</span>
                      <span className="block text-[10px] font-medium text-slate-300/90">Modo espectador / telão</span>
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* 1. Modo da Partida + Explicação logo abaixo */}
            <div className="space-y-2">
              <div className="space-y-1.5">
                <label
                  htmlFor={modeSelectId}
                  id={modeLabelId}
                  className="text-xs font-bold text-slate-300 block"
                >
                  Modo da partida
                </label>
                <PlaySelect
                  id={modeSelectId}
                  ariaLabelledBy={modeLabelId}
                  autoFocus
                  value={mode}
                  onValueChange={handleSelectMode}
                  options={modeSelectOptions}
                  portalContainer={portalContainer}
                  onOpenChange={handleDropdownOpenChange('mode')}
                />
              </div>

              <div
                aria-live="polite"
                className="rounded-xl px-3.5 py-2.5 bg-slate-900/65 border border-white/10"
                style={{ borderLeftWidth: '3px', borderLeftColor: selectedModeMeta.accentColor }}
              >
                <p className="text-xs text-slate-200 leading-relaxed">{selectedModeMeta.description}</p>
                <p className="text-[11px] font-semibold text-cyan-300/95 mt-1">
                  {selectedModeMeta.rulesSummary}
                </p>
              </div>
            </div>

            {/* 2. Nome da Sala (+ Configurações Específicas do Modo) */}
            <div className="space-y-3">
              <div className="space-y-1.5 min-w-0">
                <label htmlFor={roomNameId} className="text-xs font-bold text-slate-300 block">
                  Nome da sala <span className="text-slate-400 font-normal">(opcional)</span>
                </label>
                <input
                  id={roomNameId}
                  type="text"
                  maxLength={60}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder={
                    mode === 'duelo_1v1' && selectedOpponent
                      ? `Duelo 1×1 vs ${selectedOpponent.nome.split(' ')[0]}`
                      : `Ex: ${selectedModeMeta.name} ${lockedStudentTurma || 'da Turma'}`
                  }
                  className="w-full h-[42px] rounded-xl bg-slate-900/90 border border-white/15 px-3 text-sm font-medium text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2"
                />
              </div>

              {/* BATALHA DE TURMAS: Aluno bloqueado na própria turma / Staff seleciona turmas */}
              {showTurmaSection && (
                <div className="rounded-2xl bg-violet-500/8 border border-violet-400/25 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor={turmaInputId} className="text-xs font-black text-violet-200 flex items-center gap-1.5">
                      <span>🏫</span>
                      <span>{isStaff ? 'Selecionar Turmas Participantes' : 'Sua Turma na Batalha'}</span>
                    </label>
                    {!isStaff && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 border border-violet-400/40 px-2 py-0.5 text-[10px] font-black text-violet-200">
                        <Lock size={10} aria-hidden="true" /> Fixo
                      </span>
                    )}
                  </div>

                  {!isStaff ? (
                    <div className="space-y-1.5">
                      <input
                        id={turmaInputId}
                        type="text"
                        readOnly
                        disabled
                        value={lockedStudentTurma || 'Turma do aluno'}
                        className="w-full h-[40px] rounded-xl bg-slate-950/75 border border-violet-400/35 px-3 text-sm font-bold text-white opacity-90 cursor-not-allowed"
                      />
                      <p className="text-[11px] text-slate-300 leading-snug">
                        Sua turma vem selecionada automaticamente sem possibilidade de edição. Somente colegas da sua turma verão e poderão entrar nesta sala.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {loadingTurmas ? (
                        <div className="flex items-center gap-2 text-xs text-slate-300 py-2">
                          <Loader2 size={14} className="animate-spin text-violet-300" />
                          <span>Carregando turmas do colégio...</span>
                        </div>
                      ) : turmasCatalog.length > 0 ? (
                        <>
                          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                            {turmasCatalog.map(t => {
                              const active = selectedTurmas.includes(t.nome)
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    playSfx.click()
                                    setSelectedTurmas(prev =>
                                      prev.includes(t.nome)
                                        ? prev.filter(x => x !== t.nome)
                                        : [...prev, t.nome]
                                    )
                                  }}
                                  className={cn(
                                    'px-2.5 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition',
                                    active
                                      ? 'bg-violet-500/25 border-violet-400/60 text-white'
                                      : 'bg-slate-950/65 border-white/12 text-slate-300 hover:text-white'
                                  )}
                                >
                                  {active && <Check size={12} className="text-violet-300" />}
                                  <span>{t.nome}</span>
                                </button>
                              )
                            })}
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {selectedTurmas.length === 0
                              ? 'Nenhuma selecionada = aberta para todas as turmas.'
                              : `Apenas alunos de ${selectedTurmas.join(', ')} verão e poderão entrar.`}
                          </p>
                        </>
                      ) : (
                        <input
                          id={turmaInputId}
                          type="text"
                          maxLength={40}
                          value={turmaNome}
                          onChange={e => {
                            setTurmaNome(e.target.value)
                            setSelectedTurmas(e.target.value.trim() ? [e.target.value.trim()] : [])
                          }}
                          placeholder="Ex: 8º Ano A"
                          className="w-full h-[40px] rounded-xl bg-slate-900/90 border border-white/15 px-3 text-sm font-medium text-white placeholder:text-slate-500"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* DUELO 1v1: Busca e seleção exclusiva do adversário + Notificação */}
              {mode === 'duelo_1v1' && (
                <div className="rounded-2xl bg-rose-500/8 border border-rose-400/30 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor={studentSearchId} className="text-xs font-black text-rose-200 flex items-center gap-1.5">
                      <Swords size={14} className="text-rose-300" aria-hidden="true" />
                      <span>Desafiar Aluno (1×1)</span>
                    </label>
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-400/35 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                      <Bell size={10} aria-hidden="true" /> Sala exclusiva + Notificação
                    </span>
                  </div>

                  {selectedOpponent ? (
                    <div className="rounded-xl bg-slate-950/80 border border-emerald-400/45 p-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarComposer
                          avatarUrl={selectedOpponent.avatarUrl || '/play/avatars/default-impacto.png'}
                          backgroundUrl={selectedOpponent.backgroundUrl}
                          borderUrl={selectedOpponent.borderUrl}
                          size="sm"
                          className="w-9 h-9 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">{selectedOpponent.nome}</div>
                          <div className="text-[11px] text-emerald-300 font-semibold truncate">
                            {selectedOpponent.turma} • Nv.{selectedOpponent.level || 1}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playSfx.click()
                          setSelectedOpponent(null)
                          setDuelOpponentError(null)
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] font-bold text-slate-200 cursor-pointer shrink-0"
                      >
                        Trocar
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          ref={studentSearchRef}
                          id={studentSearchId}
                          type="text"
                          value={studentQuery}
                          onChange={e => {
                            setStudentQuery(e.target.value)
                            if (duelOpponentError) setDuelOpponentError(null)
                          }}
                          placeholder="Buscar aluno pelo nome ou sobrenome..."
                          className={cn(
                            'w-full h-[40px] rounded-xl bg-slate-950/85 border pl-9 pr-9 text-sm text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-rose-400',
                            duelOpponentError ? 'border-rose-400' : 'border-white/15'
                          )}
                        />
                        {searchingStudents && (
                          <Loader2
                            size={14}
                            className="animate-spin text-rose-300 absolute right-3 top-1/2 -translate-y-1/2"
                          />
                        )}
                      </div>

                      <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                        {studentOptions.length === 0 ? (
                          <p className="text-[11px] text-slate-400 py-2 text-center">
                            {searchingStudents
                              ? 'Buscando alunos...'
                              : studentQuery.trim().length >= 2
                                ? 'Nenhum aluno encontrado com esse nome.'
                                : turmaClassmates.length === 0
                                  ? 'Digite o nome do aluno (mín. 2 letras) para buscar.'
                                  : 'Selecione um colega abaixo ou busque pelo nome.'}
                          </p>
                        ) : (
                          studentOptions.map(stu => (
                            <button
                              key={stu.id}
                              type="button"
                              onClick={() => {
                                playSfx.click()
                                setSelectedOpponent(stu)
                                setDuelOpponentError(null)
                              }}
                              className="w-full rounded-xl bg-slate-950/75 hover:bg-rose-500/15 border border-white/10 hover:border-rose-400/45 px-2.5 py-2 flex items-center justify-between gap-2.5 text-left cursor-pointer transition"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <AvatarComposer
                                  avatarUrl={stu.avatarUrl || '/play/avatars/default-impacto.png'}
                                  backgroundUrl={stu.backgroundUrl}
                                  borderUrl={stu.borderUrl}
                                  size="sm"
                                  className="w-8 h-8 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white truncate">{stu.nome}</div>
                                  <div className="text-[10px] text-slate-400 truncate">
                                    {stu.turma} • Nv.{stu.level || 1}
                                  </div>
                                </div>
                              </div>
                              <span className="rounded-lg bg-rose-500/20 border border-rose-400/40 px-2 py-1 text-[10px] font-black text-rose-200 shrink-0">
                                Desafiar
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </>
                  )}

                  {duelOpponentError && (
                    <p className="text-[11px] font-bold text-rose-300">{duelOpponentError}</p>
                  )}
                </div>
              )}

              {/* EQUIPES: Preview do Lobby de Times (4 Cores) */}
              {mode === 'equipes' && (
                <div className="rounded-2xl bg-blue-500/8 border border-blue-400/25 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-blue-200 flex items-center gap-1.5">
                      <Users size={14} className="text-blue-300" aria-hidden="true" />
                      <span>Cores dos Times no Lobby</span>
                    </span>
                    <span className="text-[10px] font-bold text-cyan-200">
                      Abre painel de lobby ao criar
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SNAKE_TEAM_COLORS.map(c => {
                      const meta = SNAKE_TEAM_META[c]
                      const active = activeTeams.includes(c)
                      return (
                        <button
                          key={c}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            playSfx.click()
                            setActiveTeams(prev => {
                              if (prev.includes(c)) {
                                return prev.length > 2 ? prev.filter(x => x !== c) : prev
                              }
                              return [...prev, c]
                            })
                          }}
                          className={cn(
                            'px-2.5 py-1.5 rounded-xl text-xs font-black border inline-flex items-center gap-1.5 cursor-pointer transition',
                            active
                              ? meta.badgeBg
                              : 'bg-slate-950/60 border-white/10 text-slate-500'
                          )}
                        >
                          <span>{meta.emoji}</span>
                          <span>{meta.name.replace('Time ', '')}</span>
                        </button>
                      )
                    })}
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    Ao criar a sala, o Painel de Lobby abrirá para você e os jogadores escolherem e ajustarem quem joga com qual cor antes de iniciar.
                  </p>
                </div>
              )}
            </div>

            {/* 3. Duração, Limite de Jogadores e Bots em Listas */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 min-w-0">
                <label
                  htmlFor={durationSelectId}
                  id={durationLabelId}
                  className="text-xs font-bold text-slate-300 block"
                >
                  Duração
                </label>
                {isSurvivalMode ? (
                  <div
                    id={durationSelectId}
                    aria-labelledby={durationLabelId}
                    className="h-10 px-3 rounded-xl bg-amber-500/12 border border-amber-400/35 text-xs font-black text-amber-200 flex items-center gap-2 truncate"
                  >
                    <Clock size={14} className="text-amber-300 shrink-0" aria-hidden="true" />
                    <span className="truncate">Sem limite de tempo</span>
                  </div>
                ) : (
                  <PlaySelect
                    id={durationSelectId}
                    ariaLabelledBy={durationLabelId}
                    size="sm"
                    icon={<Clock size={14} className="text-cyan-300" />}
                    value={String(durationSeconds)}
                    onValueChange={val => {
                      const next = Number(val)
                      if (val !== '' && Number.isFinite(next)) setDurationSeconds(next)
                    }}
                    options={DURATION_OPTIONS}
                    portalContainer={portalContainer}
                    onOpenChange={handleDropdownOpenChange('duration')}
                  />
                )}
              </div>

              <div className="space-y-1.5 min-w-0">
                <label
                  htmlFor={playersSelectId}
                  id={playersLabelId}
                  className="text-xs font-bold text-slate-300 block"
                >
                  Limite de jogadores
                </label>
                <PlaySelect
                  id={playersSelectId}
                  ariaLabelledBy={playersLabelId}
                  size="sm"
                  icon={<Users size={14} className="text-violet-300" />}
                  value={String(effectiveMaxPlayers)}
                  disabled={mode === 'duelo_1v1'}
                  onValueChange={val => {
                    const next = Number(val)
                    if (val !== '' && Number.isFinite(next)) setMaxPlayers(next)
                  }}
                  options={playerOptions}
                  portalContainer={portalContainer}
                  onOpenChange={handleDropdownOpenChange('players')}
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <label
                  htmlFor={botsSelectId}
                  id={botsLabelId}
                  className="text-xs font-bold text-slate-300 block"
                >
                  Bots na arena
                </label>
                <PlaySelect
                  key={mode === 'duelo_1v1' ? 'bots-duel' : 'bots-multi'}
                  id={botsSelectId}
                  ariaLabelledBy={botsLabelId}
                  size="sm"
                  icon={<Bot size={14} className="text-emerald-300" />}
                  value={String(effectiveBotCount)}
                  onValueChange={val => {
                    const next = Number(val)
                    if (val !== '' && Number.isFinite(next)) setBotCount(next)
                  }}
                  options={botOptions}
                  portalContainer={portalContainer}
                  onOpenChange={handleDropdownOpenChange('bots')}
                />
              </div>
            </div>

            {allowBots && (
              <div className="rounded-2xl bg-slate-900/55 border border-white/12 p-3.5 space-y-2">
                <PlaySegmentedControl
                  label="Dificuldade dos bots"
                  size="sm"
                  value={botDifficulty}
                  onChange={setBotDifficulty}
                  options={BOT_DIFFICULTY_OPTIONS}
                />
                <p className="text-[11px] text-slate-300 leading-snug">
                  {SNAKE_BOT_DIFFICULTIES[botDifficulty].description}
                </p>
              </div>
            )}

            {/* 4. Opções da Sala e Arena (On/Off uniformes) */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-300 block">Opções da sala e arena</span>
              <div className="rounded-2xl bg-slate-900/55 border border-white/12 divide-y divide-white/8 overflow-hidden">
                <SnakeOptionSwitchRow
                  icon={
                    mode === 'duelo_1v1' && selectedOpponent ? (
                      <Lock size={15} className="text-rose-300" />
                    ) : mode === 'batalha_turmas' ? (
                      <Lock size={15} className="text-violet-300" />
                    ) : isPrivate ? (
                      <Lock size={15} className="text-amber-300" />
                    ) : (
                      <Globe size={15} className="text-emerald-300" />
                    )
                  }
                  title="Visível no lobby"
                  description={
                    mode === 'duelo_1v1' && selectedOpponent
                      ? `Exclusiva — aparece somente para você e ${selectedOpponent.nome.split(' ')[0]}`
                      : mode === 'batalha_turmas'
                        ? 'Restrita às turmas participantes selecionadas'
                        : isPrivate
                          ? 'Privada — entra apenas pelo código PIN'
                          : 'Aberta — aparece no lobby para todos jogarem'
                  }
                  checked={mode === 'duelo_1v1' && selectedOpponent ? false : !isPrivate}
                  disabled={mode === 'duelo_1v1' && Boolean(selectedOpponent)}
                  onColorClass="bg-emerald-400"
                  onChange={checked => setIsPrivate(!checked)}
                />

                <SnakeOptionSwitchRow
                  icon={<Flame size={15} className={isFrenzyActive ? 'text-fuchsia-300' : 'text-slate-400'} />}
                  title="Chuva extra de bônus (2×)"
                  description={
                    isFrenzyLocked
                      ? 'Sempre ativa neste modo (3× gemas e cometas)'
                      : isFrenzyActive
                        ? 'Ativada — dobro de gemas e crescimento acelerado'
                        : 'Normal — quantidade equilibrada na arena'
                  }
                  checked={isFrenzyActive}
                  disabled={isFrenzyLocked}
                  onColorClass="bg-fuchsia-400"
                  onChange={checked => setBonusDensity(checked ? 'frenzy' : 'normal')}
                />

                <SnakeOptionSwitchRow
                  icon={<Shield size={15} className={minesEnabled ? 'text-cyan-300' : 'text-slate-400'} />}
                  title="Minas elétricas"
                  description={
                    minesEnabled
                      ? 'Ativas — obstáculos na arena (bônus se quebrar c/ Escudo)'
                      : 'Desativadas — arena limpa, sem minas'
                  }
                  checked={minesEnabled}
                  onColorClass="bg-cyan-400"
                  onChange={setMinesEnabled}
                />

                {effectivePowersAllowed && (
                  <div>
                    <SnakeOptionSwitchRow
                      icon={<Zap size={15} className={powersEnabled ? 'text-amber-300' : 'text-slate-400'} />}
                      title="Poderes especiais"
                      description={
                        powersEnabled
                          ? `${allowedPowers.length} de ${availablePowerIds.length} poderes ativos na arena`
                          : 'Desativados — partida clássica sem poderes'
                      }
                      checked={powersEnabled}
                      onColorClass="bg-amber-400"
                      onChange={checked => {
                        setPowersEnabled(checked)
                        if (!checked) setShowPowerPicker(false)
                      }}
                      trailingAction={
                        powersEnabled ? (
                          <button
                            type="button"
                            aria-expanded={showPowerPicker}
                            aria-controls={powerPickerId}
                            onClick={() => {
                              playSfx.click()
                              setShowPowerPicker(prev => !prev)
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/12 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400"
                          >
                            <span>{showPowerPicker ? 'Ocultar' : 'Personalizar'}</span>
                            <ChevronDown
                              size={12}
                              className={cn('transition-transform', showPowerPicker && 'rotate-180')}
                              aria-hidden="true"
                            />
                          </button>
                        ) : null
                      }
                    />

                    {powersEnabled && showPowerPicker && (
                      <div id={powerPickerId} className="px-4 pb-3.5 pt-2.5 border-t border-white/8 bg-slate-950/45 space-y-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              playSfx.click()
                              setAllowedPowers([...availablePowerIds])
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-bold text-slate-200 cursor-pointer transition-colors"
                          >
                            Todos ({availablePowerIds.length})
                          </button>
                          {ATTACK_POWERS.some(p => availablePowerIds.includes(p)) && (
                            <button
                              type="button"
                              onClick={() => {
                                playSfx.click()
                                const next = ATTACK_POWERS.filter(p => availablePowerIds.includes(p))
                                if (next.length > 0) setAllowedPowers(next)
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-bold text-rose-200 cursor-pointer transition-colors"
                            >
                              Combate
                            </button>
                          )}
                          {MOBILITY_POWERS.some(p => availablePowerIds.includes(p)) && (
                            <button
                              type="button"
                              onClick={() => {
                                playSfx.click()
                                const next = MOBILITY_POWERS.filter(p => availablePowerIds.includes(p))
                                if (next.length > 0) setAllowedPowers(next)
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-bold text-cyan-200 cursor-pointer transition-colors"
                            >
                              Mobilidade
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {availablePowerIds.map(pid => {
                            const p = SNAKE_POWERS[pid]
                            const active = allowedPowers.includes(pid)
                            return (
                              <button
                                key={pid}
                                type="button"
                                aria-pressed={active}
                                title={getSnakePowerDynamicDescription(pid, powerEffects, powerDurationMs)}
                                onClick={() => togglePower(pid)}
                                className={cn(
                                  'rounded-xl px-2.5 py-2 border text-left flex items-center gap-2 cursor-pointer transition-colors',
                                  active
                                    ? 'bg-cyan-500/18 border-cyan-400/50 text-white'
                                    : 'bg-slate-950/60 border-white/10 text-slate-400 hover:text-slate-200'
                                )}
                              >
                                <span className="text-sm shrink-0" aria-hidden="true">{p.icon}</span>
                                <span className="text-[11px] font-bold truncate">{p.shortName}</span>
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
          </div>

          {/* Pinned Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-white/10 bg-slate-950/75 shrink-0 flex items-center justify-between gap-3">
            <span className="hidden sm:block text-[11px] text-slate-400 font-medium tabular-nums truncate">
              {selectedModeMeta.emoji} {isSurvivalMode ? 'Sem tempo limite' : formatDurationShort(durationSeconds)} · {effectiveMaxPlayers} vagas ·{' '}
              {allowBots
                ? `${effectiveBotCount} ${effectiveBotCount === 1 ? 'bot' : 'bots'} (${SNAKE_BOT_DIFFICULTIES[botDifficulty].label})`
                : 'Sem bots'}{' '}
              · {isPrivate ? 'Só PIN' : 'Pública'}
            </span>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              <button
                type="button"
                disabled={creating}
                onClick={() => dialogRef.current?.close()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/12 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-50 transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 sm:flex-none sm:min-w-[180px] min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 via-cyan-500 to-indigo-600 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer disabled:opacity-60 transition-all focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
              >
                {creating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    <span>Criando...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={15} aria-hidden="true" />
                    <span>{isStaff && spectatorHost ? 'Abrir Sala na Lousa' : 'Criar Sala & Jogar'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
      <div ref={setPortalContainer} />
    </dialog>
  )
}
