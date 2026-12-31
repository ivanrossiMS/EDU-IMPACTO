'use client'

import React, { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Compass,
  Lightbulb,
  MapPin,
  Phone,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  X,
  XCircle,
} from 'lucide-react'
import {
  BRAZIL_DDD_GROUPS,
  COMPASS_SIMULATOR_MODES,
  DETECTIVE_MINI_QUIZ,
  GEO_TIPS,
  GEO_TIP_CATEGORIES,
  GEO_TIP_LEVEL_META,
  MAGIC_SCRIPTS_RADAR,
  SIXTY_SECOND_STEPS,
  type BrazilDddGroup,
  type GeoTipCategoryId,
  type GeoTipItem,
  type GeoTipLevel,
  type GeoTipVisualKind,
} from '@/lib/impacto-play/geoguess/tipsGuideData'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface GeoTipsGuideProps {
  onStartPractice?: () => void
}

function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

/** Mini visual diagrams styled with pure CSS/SVG for instant GeoGuessr pattern recognition */
const TipMiniVisual: React.FC<{ kind: GeoTipVisualKind }> = ({ kind }) => {
  switch (kind) {
    case 'license_plates':
      return (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1" aria-label="Exemplos visuais de placas de carro">
          <div className="rounded-lg bg-white text-slate-950 flex items-center overflow-hidden border border-slate-300 h-8 shadow-sm">
            <span className="bg-blue-700 text-white text-[8px] font-black h-full px-1.5 flex items-center">D</span>
            <span className="flex-1 text-center font-mono text-[10px] font-black tracking-wider">AB 123</span>
          </div>
          <div className="rounded-lg bg-white text-slate-950 flex items-center overflow-hidden border border-slate-300 h-8 shadow-sm">
            <span className="bg-blue-700 text-white text-[8px] font-black h-full px-1 flex items-center">I</span>
            <span className="flex-1 text-center font-mono text-[10px] font-black tracking-wider">IT·99</span>
            <span className="bg-blue-700 text-white text-[7px] font-black h-full px-1 flex items-center" />
          </div>
          <div className="rounded-lg bg-white text-slate-950 flex flex-col overflow-hidden border border-slate-300 h-8 shadow-sm">
            <span className="bg-blue-700 text-white text-[6px] font-black leading-none py-0.5 text-center tracking-widest">BRASIL</span>
            <span className="flex-1 flex items-center justify-center font-mono text-[9px] font-black tracking-wider">BRA2E19</span>
          </div>
          <div className="rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center border border-amber-500/80 h-8 shadow-sm">
            <span className="font-mono text-[10px] font-black tracking-wider">COL · NL</span>
          </div>
          <div className="rounded-lg bg-slate-950 text-white flex items-center justify-center border border-slate-500 h-8 shadow-sm">
            <span className="font-mono text-[10px] font-black tracking-wider">B 1234 ID</span>
          </div>
          <div className="rounded-lg overflow-hidden border border-slate-300 h-8 grid grid-cols-2 shadow-sm">
            <span className="bg-white text-slate-950 flex items-center justify-center font-mono text-[9px] font-black">UK F</span>
            <span className="bg-amber-400 text-slate-950 flex items-center justify-center font-mono text-[9px] font-black">UK T</span>
          </div>
        </div>
      )

    case 'road_lines':
      return (
        <div className="grid grid-cols-3 gap-2 pt-1" aria-label="Comparação visual de faixas no asfalto">
          <div className="rounded-xl bg-slate-800 border border-white/10 p-2 flex flex-col items-center gap-1.5">
            <div className="w-full h-11 rounded-md bg-slate-700 relative overflow-hidden flex items-center justify-between px-1.5">
              <span className="w-0.5 h-full bg-white/90" />
              <span className="flex gap-0.5 h-full">
                <span className="w-0.5 h-full bg-amber-400" />
                <span className="w-0.5 h-full bg-amber-400" />
              </span>
              <span className="w-0.5 h-full bg-white/90" />
            </div>
            <span className="text-[9px] font-black text-amber-200 text-center leading-tight">Américas / NO / JP</span>
          </div>
          <div className="rounded-xl bg-slate-800 border border-white/10 p-2 flex flex-col items-center gap-1.5">
            <div className="w-full h-11 rounded-md bg-slate-700 relative overflow-hidden flex items-center justify-between px-1.5">
              <span className="w-0.5 h-full bg-white/90" />
              <span className="w-0.5 h-full border-l-2 border-dashed border-white/90" />
              <span className="w-0.5 h-full bg-white/90" />
            </div>
            <span className="text-[9px] font-black text-slate-200 text-center leading-tight">Europa / AU / NZ</span>
          </div>
          <div className="rounded-xl bg-slate-800 border border-white/10 p-2 flex flex-col items-center gap-1.5">
            <div className="w-full h-11 rounded-md bg-slate-700 relative overflow-hidden flex items-center justify-between px-1.5">
              <span className="w-0.5 h-full bg-amber-400" />
              <span className="w-0.5 h-full border-l-2 border-dashed border-white/90" />
              <span className="w-0.5 h-full bg-amber-400" />
            </div>
            <span className="text-[9px] font-black text-emerald-200 text-center leading-tight">ZA / IE / IL</span>
          </div>
        </div>
      )

    case 'warning_signs':
      return (
        <div className="grid grid-cols-3 gap-2 pt-1" aria-label="Formatos de placas de advertência">
          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex flex-col items-center gap-2">
            <div className="w-8 h-8 rotate-45 rounded-[3px] bg-amber-400 border-2 border-slate-950 shadow-sm flex items-center justify-center">
              <span className="-rotate-45 text-[10px] font-black text-slate-950">!</span>
            </div>
            <span className="text-[9px] font-black text-amber-200 text-center leading-tight">Américas / AU / JP</span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex flex-col items-center gap-2">
            <svg viewBox="0 0 40 36" className="w-9 h-8" aria-hidden="true">
              <polygon points="20,2 38,34 2,34" fill="#ffffff" stroke="#ef4444" strokeWidth="4" strokeLinejoin="round" />
              <text x="20" y="29" textAnchor="middle" fontSize="16" fontWeight="900" fill="#0f172a">!</text>
            </svg>
            <span className="text-[9px] font-black text-rose-200 text-center leading-tight">Europa / UK</span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex flex-col items-center gap-2">
            <svg viewBox="0 0 40 36" className="w-9 h-8" aria-hidden="true">
              <polygon points="20,2 38,34 2,34" fill="#facc15" stroke="#ef4444" strokeWidth="4" strokeLinejoin="round" />
              <text x="20" y="29" textAnchor="middle" fontSize="16" fontWeight="900" fill="#0f172a">!</text>
            </svg>
            <span className="text-[9px] font-black text-yellow-200 text-center leading-tight">SE / FI / IS / PL</span>
          </div>
        </div>
      )

    case 'driving_side':
      return (
        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="rounded-xl bg-rose-500/12 border border-rose-400/30 p-2.5 flex items-center justify-between gap-2">
            <span className="text-lg" aria-hidden="true">⬅️</span>
            <div className="text-right">
              <div className="text-[10px] font-black text-rose-200">Mão Esquerda</div>
              <div className="text-[9px] text-slate-300">UK · AU · NZ · JP · ZA · ID</div>
            </div>
          </div>
          <div className="rounded-xl bg-cyan-500/12 border border-cyan-400/30 p-2.5 flex items-center justify-between gap-2">
            <div className="text-left">
              <div className="text-[10px] font-black text-cyan-200">Mão Direita</div>
              <div className="text-[9px] text-slate-300">BR · EUA · EU · CA · RU</div>
            </div>
            <span className="text-lg" aria-hidden="true">➡️</span>
          </div>
        </div>
      )

    case 'soil_palette':
      return (
        <div className="grid grid-cols-3 gap-2 pt-1">
          {[
            { bg: 'bg-[#b44b28]', label: 'Brasil', sub: 'Latossolo + poste' },
            { bg: 'bg-[#9b3d22]', label: 'Outback AU', sub: 'Seco + mão esq.' },
            { bg: 'bg-[#c27d38]', label: 'África/Ásia', sub: 'Verde alto' },
          ].map(item => (
            <div key={item.label} className="rounded-xl bg-slate-900/70 border border-white/10 overflow-hidden">
              <div className={`h-5 w-full ${item.bg}`} />
              <div className="p-1.5 text-center">
                <div className="text-[9px] font-black text-white">{item.label}</div>
                <div className="text-[8px] text-slate-400">{item.sub}</div>
              </div>
            </div>
          ))}
        </div>
      )

    case 'bollards':
      return (
        <div className="grid grid-cols-4 gap-2 pt-1" aria-label="Exemplos de balizadores de estrada">
          <div className="rounded-xl bg-slate-900/80 border border-white/10 py-2 px-1 flex flex-col items-center gap-1.5">
            <div className="w-3 h-10 rounded-t-sm bg-white border border-slate-500 relative overflow-hidden">
              <span className="absolute inset-x-0 top-2 h-2 bg-slate-900 -skew-y-12" />
              <span className="absolute left-0.5 top-2.5 w-2 h-1.5 bg-red-500" />
            </div>
            <span className="text-[9px] font-black text-slate-200">DE / AT</span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/10 py-2 px-1 flex flex-col items-center gap-1.5">
            <div className="w-3.5 h-10 rounded-t-full bg-white border border-slate-500 relative overflow-hidden">
              <span className="absolute inset-x-0 top-2.5 h-2.5 bg-red-500" />
            </div>
            <span className="text-[9px] font-black text-slate-200">FR</span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/10 py-2 px-1 flex flex-col items-center gap-1.5">
            <div className="w-2.5 h-10 rounded-t-sm bg-yellow-400 border border-yellow-600 relative overflow-hidden">
              <span className="absolute inset-x-0 top-2 h-1.5 bg-white" />
            </div>
            <span className="text-[9px] font-black text-yellow-200">Islândia</span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/10 py-2 px-1 flex flex-col items-center gap-1.5">
            <div className="w-3 h-10 rounded-t-sm bg-white border border-slate-500 relative overflow-hidden">
              <span className="absolute inset-x-0 top-1.5 h-1.5 bg-red-500" />
            </div>
            <span className="text-[9px] font-black text-emerald-200">AU / NZ</span>
          </div>
        </div>
      )

    case 'utility_poles':
      return (
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2 flex flex-col items-center gap-1.5">
            <div className="w-3.5 h-11 bg-slate-400 rounded-sm flex flex-col justify-evenly items-center py-0.5">
              <span className="w-1.5 h-1.5 bg-slate-950 rounded-[1px]" />
              <span className="w-1.5 h-1.5 bg-slate-950 rounded-[1px]" />
              <span className="w-1.5 h-1.5 bg-slate-950 rounded-[1px]" />
            </div>
            <span className="text-[9px] font-black text-slate-200 text-center">BR / RO / FR</span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2 flex flex-col items-center gap-1.5">
            <div className="w-3.5 h-11 bg-slate-400 rounded-sm relative overflow-hidden">
              <span className="absolute inset-x-0 bottom-0 h-6 bg-[repeating-linear-gradient(135deg,#facc15_0_4px,#0f172a_4px_8px)]" />
            </div>
            <span className="text-[9px] font-black text-amber-200 text-center">JP / TW</span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2 flex flex-col items-center gap-1.5">
            <div className="flex gap-1 h-11 items-end">
              <span className="w-1.5 h-11 bg-slate-500 rounded-xs" />
              <span className="w-1.5 h-11 bg-slate-500 rounded-xs" />
            </div>
            <span className="text-[9px] font-black text-violet-200 text-center">Stobie (AU)</span>
          </div>
        </div>
      )

    case 'script_grid':
      return (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {[
            { g: 'Д Ж Я', c: 'Rússia' },
            { g: 'І Ї Є', c: 'Ucrânia' },
            { g: '한글', c: 'Coreia' },
            { g: 'あ/漢', c: 'Japão' },
            { g: 'Ω Σ', c: 'Grécia' },
            { g: 'ไทย', c: 'Tailândia' },
          ].map(item => (
            <span
              key={item.c}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900/90 border border-cyan-400/25 text-[10px]"
            >
              <strong className="text-cyan-200 font-black">{item.g}</strong>
              <span className="text-slate-400">{item.c}</span>
            </span>
          ))}
        </div>
      )

    case 'arch_palette':
      return (
        <div className="grid grid-cols-3 gap-2 pt-1">
          {[
            { color: 'bg-[#8f3d2f]', label: 'Falu Red', sub: 'SE / NO' },
            { color: 'bg-[#9a4b37]', label: 'Tijolo Verm.', sub: 'UK / NL / IE' },
            { color: 'bg-[#38bdf8]', label: 'Caixa Azul', sub: 'BR / LatAm' },
          ].map(a => (
            <div key={a.label} className="rounded-xl bg-slate-900/75 border border-white/10 p-2 flex items-center gap-2">
              <span className={`w-4 h-7 rounded-sm shrink-0 ${a.color}`} />
              <div className="min-w-0">
                <div className="text-[9px] font-black text-white truncate">{a.label}</div>
                <div className="text-[8px] text-slate-400">{a.sub}</div>
              </div>
            </div>
          ))}
        </div>
      )

    case 'br_highways':
      return (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {[
            { code: 'BR-0xx', desc: 'Radiais (Brasília)' },
            { code: 'BR-1xx', desc: 'Norte ↔ Sul' },
            { code: 'BR-2xx', desc: 'Leste ↔ Oeste' },
          ].map(b => (
            <span
              key={b.code}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white text-slate-950 border-2 border-slate-900 text-[9px] font-black shadow-sm"
            >
              <span>{b.code}</span>
              <span className="text-emerald-700 font-bold">{b.desc}</span>
            </span>
          ))}
        </div>
      )

    case 'sun_compass':
      return (
        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="rounded-xl bg-sky-500/12 border border-sky-400/35 p-2 text-center">
            <div className="text-[10px] font-black text-sky-200">☀️ Sol ao Sul (S)</div>
            <div className="text-[9px] text-slate-300 mt-0.5">Hemisfério Norte</div>
          </div>
          <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/35 p-2 text-center">
            <div className="text-[10px] font-black text-emerald-200">☀️ Sol ao Norte (N)</div>
            <div className="text-[9px] text-slate-300 mt-0.5">Hemisfério Sul</div>
          </div>
        </div>
      )

    default:
      return null
  }
}

export const GeoTipsGuide: React.FC<GeoTipsGuideProps> = ({ onStartPractice }) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | GeoTipCategoryId>('all')
  const [selectedLevel, setSelectedLevel] = useState<'all' | GeoTipLevel>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [compassModeId, setCompassModeId] = useState<'sul' | 'norte' | 'pino'>('sul')
  const [activeScriptId, setActiveScriptId] = useState<string>(MAGIC_SCRIPTS_RADAR[0].id)
  const [activeDddRegion, setActiveDddRegion] = useState<'all' | BrazilDddGroup['id']>('all')
  const [dddSearch, setDddSearch] = useState('')
  const [checkedSteps, setCheckedSteps] = useState<number[]>([])

  // Mini detective quiz state
  const [quizIndex, setQuizIndex] = useState(0)
  const [selectedOption, setSelectedOption] = useState<number | null>(null)
  const [quizScore, setQuizScore] = useState(0)
  const [quizFinished, setQuizFinished] = useState(false)

  const quizSectionRef = useRef<HTMLElement | null>(null)

  const activeCompassMode = useMemo(
    () => COMPASS_SIMULATOR_MODES.find(m => m.id === compassModeId) ?? COMPASS_SIMULATOR_MODES[0],
    [compassModeId]
  )

  const activeScript = useMemo(
    () => MAGIC_SCRIPTS_RADAR.find(s => s.id === activeScriptId) ?? MAGIC_SCRIPTS_RADAR[0],
    [activeScriptId]
  )

  const normalizedQuery = useMemo(() => normalizeSearch(searchQuery), [searchQuery])

  const filteredTips = useMemo(() => {
    return GEO_TIPS.filter(tip => {
      if (selectedCategory !== 'all' && tip.categoryId !== selectedCategory) return false
      if (selectedLevel !== 'all' && tip.level !== selectedLevel) return false
      if (!normalizedQuery) return true
      const haystack = normalizeSearch(
        [
          tip.title,
          tip.summary,
          tip.signalBadge,
          ...tip.howToSpot,
          ...tip.examples.map(e => `${e.label} ${e.region} ${e.note || ''}`),
          tip.watchOut || '',
          ...tip.keywords,
        ].join(' ')
      )
      return haystack.includes(normalizedQuery)
    })
  }, [selectedCategory, selectedLevel, normalizedQuery])

  const groupedByCategory = useMemo(() => {
    return GEO_TIP_CATEGORIES.map(cat => ({
      category: cat,
      tips: filteredTips.filter(t => t.categoryId === cat.id),
    })).filter(group => {
      if (group.tips.length > 0) return true
      // Keep Brazil/Method visible when explicitly selected even if level filter hides cards
      if (selectedCategory === group.category.id && (group.category.id === 'brasil' || group.category.id === 'metodo')) {
        return true
      }
      return false
    })
  }, [filteredTips, selectedCategory])

  const filteredDddGroups = useMemo(() => {
    const q = normalizeSearch(dddSearch)
    return BRAZIL_DDD_GROUPS.filter(g => activeDddRegion === 'all' || g.id === activeDddRegion)
      .map(g => ({
        ...g,
        states: g.states.filter(st => {
          if (!q) return true
          return (
            normalizeSearch(st.name).includes(q) ||
            normalizeSearch(st.uf).includes(q) ||
            normalizeSearch(st.highlight || '').includes(q) ||
            st.ddds.some(d => d.includes(q))
          )
        }),
      }))
      .filter(g => g.states.length > 0)
  }, [activeDddRegion, dddSearch])

  const currentQuizQuestion = DETECTIVE_MINI_QUIZ[quizIndex]

  const toggleStepCheck = (step: number) => {
    playSfx.click()
    setCheckedSteps(prev => (prev.includes(step) ? prev.filter(s => s !== step) : [...prev, step]))
  }

  const handleAnswerQuiz = (idx: number) => {
    if (selectedOption !== null) return
    setSelectedOption(idx)
    if (idx === currentQuizQuestion.correctIndex) {
      playSfx.correct()
      setQuizScore(prev => prev + 1)
    } else {
      playSfx.wrong()
    }
  }

  const handleNextQuiz = () => {
    playSfx.click()
    if (quizIndex + 1 >= DETECTIVE_MINI_QUIZ.length) {
      setQuizFinished(true)
    } else {
      setQuizIndex(prev => prev + 1)
      setSelectedOption(null)
    }
  }

  const handleRestartQuiz = () => {
    playSfx.click()
    setQuizIndex(0)
    setSelectedOption(null)
    setQuizScore(0)
    setQuizFinished(false)
  }

  const resetAllFilters = () => {
    playSfx.click()
    setSelectedCategory('all')
    setSelectedLevel('all')
    setSearchQuery('')
  }

  const scrollToQuiz = () => {
    playSfx.click()
    quizSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const renderTipCard = (tip: GeoTipItem, categoryAccentBorder: string, glowRgba: string) => {
    const levelMeta = GEO_TIP_LEVEL_META[tip.level]
    return (
      <article
        key={tip.id}
        className={`geo-tip-card geo-card-lift relative overflow-hidden rounded-3xl p-4 sm:p-5 border bg-gradient-to-br from-slate-900/92 via-slate-950/94 to-slate-950/98 flex flex-col gap-3.5 ${categoryAccentBorder}`}
        style={{ boxShadow: `0 14px 34px -22px ${glowRgba}` }}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              aria-hidden="true"
              className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/15 flex items-center justify-center text-2xl shrink-0 shadow-inner"
            >
              {tip.emoji}
            </div>
            <div className="min-w-0 space-y-1">
              <h4 className="text-sm sm:text-[15px] font-black text-white leading-snug">
                {tip.title}
              </h4>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${levelMeta.badgeClass}`}>
                  {levelMeta.label}
                </span>
                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/12 text-slate-200">
                  {tip.signalBadge}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Summary */}
        <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
          {tip.summary}
        </p>

        {/* Optional visual diagram */}
        {tip.visualKind && <TipMiniVisual kind={tip.visualKind} />}

        {/* Quick bullet spots */}
        <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
          {tip.howToSpot.map((point, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-1.5 w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
              <span>{point}</span>
            </li>
          ))}
        </ul>

        {/* Expandable Examples & Watch-out (native details/summary, NO heading inside summary) */}
        <details className="geo-tip-details mt-auto rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
          <summary className="px-3.5 py-2.5 flex items-center gap-2 text-[11px] font-black text-cyan-200 hover:text-white hover:bg-white/[0.04] transition select-none focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-[-2px]">
            <ChevronDown size={14} aria-hidden="true" className="geo-tip-chevron shrink-0 text-cyan-300" />
            <span>Ver exemplos práticos ({tip.examples.length}){tip.watchOut ? ' & pegadinha' : ''}</span>
          </summary>

          <div className="px-3.5 pb-3.5 pt-2 space-y-2.5 border-t border-white/8">
            <div className="space-y-1.5">
              {tip.examples.map((ex, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-slate-950/75 border border-white/8 px-3 py-2 space-y-0.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-2">
                    <div className="text-[11px] font-black text-white">{ex.label}</div>
                    <div className="text-[10px] font-bold text-cyan-300 sm:text-right">{ex.region}</div>
                  </div>
                  {ex.note && (
                    <div className="text-[10px] text-slate-400 leading-snug">
                      {ex.note}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {tip.watchOut && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-2.5 flex items-start gap-2 text-[11px] text-amber-100 leading-relaxed">
                <AlertTriangle size={14} aria-hidden="true" className="shrink-0 mt-0.5 text-amber-300" />
                <span>
                  <strong className="text-amber-200">Cuidado:</strong> {tip.watchOut}
                </span>
              </div>
            )}
          </div>
        </details>
      </article>
    )
  }

  return (
    <div className="space-y-7">
      {/* 1. HERO: Academia do Detetive Geográfico */}
      <section className="relative overflow-hidden rounded-[2rem] border border-cyan-400/30 bg-gradient-to-br from-slate-900/95 via-slate-950 to-indigo-950/65 p-5 sm:p-7 shadow-2xl">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 -left-16 w-72 h-72 rounded-full bg-cyan-500/18 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-0 w-72 h-72 rounded-full bg-violet-500/18 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-32 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-[11px] font-black uppercase tracking-wider">
              <Lightbulb size={12} aria-hidden="true" /> Academia do Detetive Geográfico
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white play-display tracking-tight">
              Aprenda a <span className="play-text-gradient">Identificar Qualquer Lugar</span> do Mundo
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Guia prático inspirado no estilo GeoGuessr: domine o <strong className="text-amber-200">sol e a bússola</strong>,
              <strong className="text-cyan-200"> idiomas e alfabetos</strong>,
              <strong className="text-rose-200"> placas e faixas</strong>,
              <strong className="text-emerald-200"> vegetação, climas</strong> e os segredos do <strong className="text-lime-200">Brasil (DDDs e BR-)</strong>.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {onStartPractice && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    onStartPractice()
                  }}
                  className="play-power-sheen min-h-[42px] px-4 py-2 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-slate-950 text-xs font-black inline-flex items-center gap-2 shadow-[0_8px_22px_-8px_rgba(34,211,238,0.5)] transition cursor-pointer"
                >
                  <Play size={14} fill="currentColor" aria-hidden="true" />
                  Treinar Agora
                </button>
              )}
              <button
                type="button"
                onClick={scrollToQuiz}
                className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white text-xs font-black inline-flex items-center gap-2 transition cursor-pointer"
              >
                <Sparkles size={14} className="text-amber-300" aria-hidden="true" />
                Quiz Relâmpago ({DETECTIVE_MINI_QUIZ.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5 shrink-0">
            <div className="rounded-2xl bg-slate-950/80 border border-cyan-400/35 px-4 py-3 text-center">
              <div className="text-xl font-black text-cyan-300 tabular-nums">{GEO_TIP_CATEGORIES.length}</div>
              <div className="text-[10px] font-bold text-slate-400">Pilares Visuais</div>
            </div>
            <div className="rounded-2xl bg-slate-950/80 border border-emerald-400/35 px-4 py-3 text-center">
              <div className="text-xl font-black text-emerald-300 tabular-nums">{GEO_TIPS.length}</div>
              <div className="text-[10px] font-bold text-slate-400">Dicas Práticas</div>
            </div>
            <div className="rounded-2xl bg-slate-950/80 border border-lime-400/35 px-4 py-3 text-center">
              <div className="text-xl font-black text-lime-300 tabular-nums">11–99</div>
              <div className="text-[10px] font-bold text-slate-400">DDDs do Brasil</div>
            </div>
            <div className="rounded-2xl bg-slate-950/80 border border-violet-400/35 px-4 py-3 text-center">
              <div className="text-xl font-black text-violet-300 tabular-nums">{MAGIC_SCRIPTS_RADAR.length}</div>
              <div className="text-[10px] font-bold text-slate-400">Letras Mágicas</div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. LABORATÓRIO INTERATIVO DE PISTAS (Bússola + Radar de Letras) */}
      <section aria-label="Laboratório interativo de bússola e alfabetos" className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Simulador Interativo de Bússola & Sol */}
        <div className="play-card rounded-3xl p-5 border border-amber-400/30 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-white play-display flex items-center gap-2">
                <Compass size={17} className="text-amber-300" aria-hidden="true" />
                Simulador de Bússola &amp; Sol
              </h3>
              <p className="text-[11px] text-slate-400">
                Toque onde o sol está aparecendo no céu para descobrir seu hemisfério
              </p>
            </div>
            <div role="group" aria-label="Posição do sol" className="flex items-center gap-1 p-1 rounded-2xl bg-slate-950/85 border border-white/10">
              {COMPASS_SIMULATOR_MODES.map(mode => {
                const active = mode.id === compassModeId
                return (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      playSfx.click()
                      setCompassModeId(mode.id)
                    }}
                    className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-black transition cursor-pointer ${
                      active
                        ? 'bg-amber-400/25 border border-amber-300/60 text-amber-100'
                        : 'border border-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode.shortLabel}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5">
            {/* SVG Compass Dial */}
            <div className="relative w-36 h-36 shrink-0 flex items-center justify-center rounded-full bg-slate-950/90 border border-white/12 shadow-inner">
              <svg viewBox="0 0 120 120" className="w-32 h-32" role="img" aria-label={`Bússola mostrando ${activeCompassMode.sunLabel}`}>
                <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="2" strokeDasharray="4 4" />
                <circle cx="60" cy="60" r="42" fill="none" stroke={activeCompassMode.ringColor} strokeWidth="2" opacity="0.55" />
                <text x="60" y="15" textAnchor="middle" fontSize="11" fontWeight="900" fill="#f87171">N</text>
                <text x="60" y="113" textAnchor="middle" fontSize="11" fontWeight="900" fill="#94a3b8">S</text>
                <text x="10" y="64" textAnchor="middle" fontSize="10" fontWeight="800" fill="#94a3b8">O</text>
                <text x="110" y="64" textAnchor="middle" fontSize="10" fontWeight="800" fill="#94a3b8">L</text>

                {/* Shadow arrow */}
                {activeCompassMode.id !== 'pino' && (
                  <line
                    x1="60"
                    y1="60"
                    x2="60"
                    y2={activeCompassMode.id === 'sul' ? '28' : '92'}
                    stroke="#64748b"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                )}

                {/* Center pin */}
                <circle cx="60" cy="60" r="5" fill="#e2e8f0" />

                {/* Sun marker */}
                <g
                  transform={
                    activeCompassMode.id === 'sul'
                      ? 'translate(60, 92)'
                      : activeCompassMode.id === 'norte'
                        ? 'translate(60, 28)'
                        : 'translate(60, 60)'
                  }
                >
                  <circle r="11" fill={activeCompassMode.ringColor} opacity="0.28" />
                  <circle r="6.5" fill="#fde047" stroke="#f59e0b" strokeWidth="1.5" />
                </g>
              </svg>
            </div>

            <div className="flex-1 space-y-2 text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/12 text-[10px] font-black text-slate-200">
                <Sun size={12} className="text-amber-300" aria-hidden="true" />
                {activeCompassMode.sunLabel}
              </div>
              <div className={`text-lg font-black play-display ${activeCompassMode.accentClass}`}>
                {activeCompassMode.hemisphere}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {activeCompassMode.explanation}
              </p>
              <div className="text-[10px] font-bold text-slate-400">
                {activeCompassMode.shadowLabel}
              </div>
              <div className="flex flex-wrap justify-center sm:justify-start gap-1.5 pt-1">
                {activeCompassMode.countries.map(c => (
                  <span key={c} className="px-2 py-0.5 rounded-lg bg-slate-950/80 border border-white/10 text-[10px] font-bold text-slate-200">
                    {c}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Radar Interativo de Letras & Alfabetos */}
        <div className="play-card rounded-3xl p-5 border border-cyan-400/30 space-y-4 flex flex-col justify-between">
          <div className="space-y-1">
            <h3 className="text-base font-black text-white play-display flex items-center gap-2">
              <Sparkles size={17} className="text-cyan-300" aria-hidden="true" />
              Radar de Letras &amp; Alfabetos Mágicos
            </h3>
            <p className="text-[11px] text-slate-400">
              Viu uma letra diferente em uma placa? Clique nela para revelar o país na hora
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Selecionar letra ou alfabeto">
            {MAGIC_SCRIPTS_RADAR.map(item => {
              const active = item.id === activeScript.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    playSfx.click()
                    setActiveScriptId(item.id)
                  }}
                  className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-black transition cursor-pointer ${
                    active
                      ? 'bg-cyan-500/22 border-cyan-300/70 text-white shadow-[0_0_16px_-6px_rgba(34,211,238,0.65)]'
                      : 'bg-slate-950/75 border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {item.glyphs}
                </button>
              )
            })}
          </div>

          <div
            className="rounded-2xl bg-slate-950/85 border p-4 space-y-2"
            style={{ borderColor: `${activeScript.accent}55` }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  {activeScript.name}
                </div>
                <div className="text-base font-black text-white flex items-center gap-2">
                  <span style={{ color: activeScript.accent }}>{activeScript.glyphs}</span>
                  <span aria-hidden="true" className="text-slate-600">→</span>
                  <span>{activeScript.region}</span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-white/[0.06] border border-white/10 font-mono text-[11px] font-bold text-slate-200">
                {activeScript.sampleWord}
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{activeScript.tip}</p>
          </div>
        </div>
      </section>

      {/* 3. BARRA DE BUSCA & FILTROS */}
      <section
        aria-label="Buscar e filtrar dicas de identificação"
        className="play-card rounded-3xl p-4 border border-white/12 space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Search Wrapper */}
          <div className="flex-1 flex items-center gap-2.5 min-h-[44px] px-3.5 rounded-2xl bg-slate-950/90 border border-white/15 focus-within:border-cyan-400/70 focus-within:ring-2 focus-within:ring-cyan-400/20 transition">
            <Search size={16} aria-hidden="true" className="text-cyan-300 shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Buscar dica (ex: placa preta, bétula, Noruega, DDD 41, mão esquerda...)"
              aria-label="Buscar dicas geográficas"
              className="play-input-bare w-full text-xs sm:text-sm font-medium focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Difficulty Filter */}
          <div
            role="group"
            aria-label="Filtrar por nível de dificuldade"
            className="flex items-center p-1 rounded-2xl bg-slate-950/85 border border-white/10 gap-1 overflow-x-auto no-scrollbar shrink-0"
          >
            {(['all', 'essencial', 'intermediario', 'pro'] as const).map(lvl => {
              const active = selectedLevel === lvl
              return (
                <button
                  key={lvl}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    playSfx.click()
                    setSelectedLevel(lvl)
                  }}
                  className={`shrink-0 whitespace-nowrap min-h-[34px] px-3 py-1 rounded-xl border text-[11px] font-black transition cursor-pointer ${
                    active
                      ? lvl === 'all'
                        ? 'bg-white/15 border-white/30 text-white'
                        : GEO_TIP_LEVEL_META[lvl].badgeClass
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  {lvl === 'all' ? 'Todos' : GEO_TIP_LEVEL_META[lvl].label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Filtrar por categoria de pista"
            className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar play-scroll-fade pb-0.5"
          >
            <button
              type="button"
              aria-pressed={selectedCategory === 'all'}
              onClick={() => {
                playSfx.click()
                setSelectedCategory('all')
              }}
              className={`shrink-0 whitespace-nowrap min-h-[36px] px-3 py-1.5 rounded-xl border text-[11px] font-black transition cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-cyan-500/25 border-cyan-400/65 text-white'
                  : 'bg-slate-950/60 border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              Todas ({GEO_TIPS.length})
            </button>
            {GEO_TIP_CATEGORIES.map(cat => {
              const active = selectedCategory === cat.id
              const count = GEO_TIPS.filter(t => t.categoryId === cat.id).length
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    playSfx.click()
                    setSelectedCategory(cat.id)
                  }}
                  className={`shrink-0 whitespace-nowrap min-h-[36px] px-3 py-1.5 rounded-xl border text-[11px] font-black inline-flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? cat.pillActive
                      : 'bg-slate-950/60 border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.07]'
                  }`}
                >
                  <span aria-hidden="true">{cat.emoji}</span>
                  <span>{cat.shortTitle}</span>
                  <span className="text-[10px] opacity-70 tabular-nums">{count}</span>
                </button>
              )
            })}
          </div>
          <div className="hidden sm:block shrink-0 text-[11px] font-bold text-slate-400 tabular-nums pl-2">
            {filteredTips.length} {filteredTips.length === 1 ? 'dica' : 'dicas'}
          </div>
        </div>
      </section>

      {/* 4. SEÇÕES ORGANIZADAS DE DICAS */}
      {groupedByCategory.length === 0 ? (
        <div className="play-card rounded-3xl p-8 text-center space-y-3 border border-white/12">
          <div className="text-3xl" aria-hidden="true">🔍</div>
          <h3 className="text-base font-black text-white">Nenhuma dica encontrada para esse filtro</h3>
          <p className="text-xs text-slate-400">
            Tente buscar outro termo (como &quot;bússola&quot;, &quot;placa&quot;, &quot;clima&quot;, &quot;cacto&quot; ou &quot;DDD&quot;) ou limpe os filtros.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="min-h-[40px] px-4 py-2 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 text-xs font-black cursor-pointer transition"
          >
            Mostrar todas as dicas
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByCategory.map(({ category, tips }) => (
            <section key={category.id} aria-labelledby={`tip-cat-${category.id}`} className="space-y-4">
              {/* Category Header */}
              <div className={`rounded-3xl p-4 sm:p-5 border bg-gradient-to-r ${category.accentBg} ${category.accentBorder} flex flex-col sm:flex-row sm:items-center justify-between gap-2`}>
                <div className="flex items-start sm:items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="w-11 h-11 rounded-2xl bg-slate-950/70 border border-white/15 flex items-center justify-center text-2xl shrink-0"
                  >
                    {category.emoji}
                  </span>
                  <div>
                    <h3 id={`tip-cat-${category.id}`} className="text-lg sm:text-xl font-black text-white play-display">
                      {category.title}
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5">{category.summary}</p>
                  </div>
                </div>
                <span className={`shrink-0 self-start sm:self-center text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-slate-950/75 border ${category.accentBorder} ${category.accentText}`}>
                  {tips.length} {tips.length === 1 ? 'guia' : 'guias'}
                </span>
              </div>

              {/* Cards Bento Grid */}
              {tips.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                  {tips.map(tip => renderTipCard(tip, category.accentBorder, category.glowRgba))}
                </div>
              )}

              {/* Embedded Interactive Brazil DDD Panel */}
              {category.id === 'brasil' && !normalizedQuery && (
                <div className="play-card rounded-3xl p-5 border border-lime-400/35 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-base font-black text-white play-display flex items-center gap-2">
                        <Phone size={16} className="text-lime-300" aria-hidden="true" />
                        Mapa Rápido de DDDs do Brasil
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Filtre por região ou digite um número (ex: 48, 85, 31) para achar o estado na hora
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2 min-h-[38px] px-3 rounded-xl bg-slate-950/90 border border-white/15 focus-within:border-lime-400/60">
                        <Search size={13} className="text-lime-300 shrink-0" aria-hidden="true" />
                        <input
                          type="text"
                          value={dddSearch}
                          onChange={e => setDddSearch(e.target.value)}
                          placeholder="DDD ou estado..."
                          aria-label="Filtrar DDDs do Brasil"
                          className="play-input-bare w-32 sm:w-40 text-xs focus:outline-none"
                        />
                        {dddSearch && (
                          <button
                            type="button"
                            onClick={() => setDddSearch('')}
                            aria-label="Limpar busca de DDD"
                            className="text-slate-400 hover:text-white cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div role="group" aria-label="Filtrar DDDs por região" className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-pressed={activeDddRegion === 'all'}
                      onClick={() => {
                        playSfx.click()
                        setActiveDddRegion('all')
                      }}
                      className={`min-h-[32px] px-3 py-1 rounded-xl border text-[11px] font-black transition cursor-pointer ${
                        activeDddRegion === 'all'
                          ? 'bg-lime-500/22 border-lime-400/60 text-lime-100'
                          : 'bg-slate-950/70 border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      Todas as Regiões
                    </button>
                    {BRAZIL_DDD_GROUPS.map(g => (
                      <button
                        key={g.id}
                        type="button"
                        aria-pressed={activeDddRegion === g.id}
                        onClick={() => {
                          playSfx.click()
                          setActiveDddRegion(g.id)
                        }}
                        className={`min-h-[32px] px-3 py-1 rounded-xl border text-[11px] font-black transition cursor-pointer ${
                          activeDddRegion === g.id
                            ? g.accentClass
                            : 'bg-slate-950/70 border-white/10 text-slate-300 hover:text-white'
                        }`}
                      >
                        {g.emoji} {g.region}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredDddGroups.map(group => (
                      <div key={group.id} className="rounded-2xl bg-slate-950/75 border border-white/10 p-3.5 space-y-2.5">
                        <div className="text-xs font-black text-white flex items-center gap-1.5">
                          <span aria-hidden="true">{group.emoji}</span> {group.region}
                        </div>
                        <div className="space-y-2">
                          {group.states.map(st => (
                            <div key={st.uf} className="flex items-start justify-between gap-2 text-[11px] border-t border-white/6 pt-2 first:border-0 first:pt-0">
                              <div className="min-w-0">
                                <span className="font-black text-white">{st.uf}</span>
                                <span className="text-slate-400 ml-1.5">{st.name}</span>
                                {st.highlight && (
                                  <div className="text-[10px] text-lime-300/85 font-semibold">{st.highlight}</div>
                                )}
                              </div>
                              <div className="flex flex-wrap justify-end gap-1 shrink-0 max-w-[55%]">
                                {st.ddds.map(ddd => (
                                  <span
                                    key={ddd}
                                    className="px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/12 font-mono text-[10px] font-black text-cyan-200 tabular-nums"
                                  >
                                    {ddd}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Embedded Interactive 60-Second Timeline */}
              {category.id === 'metodo' && !normalizedQuery && (
                <div className="play-card rounded-3xl p-5 border border-fuchsia-400/35 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-white play-display">
                        Checklist Interativo: Seus Primeiros 60 Segundos
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Marque cada etapa conforme você pratica na sua rotina mental de exploração
                      </p>
                    </div>
                    <span className="text-[11px] font-black text-fuchsia-200 px-3 py-1 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/35 tabular-nums">
                      {checkedSteps.length}/{SIXTY_SECOND_STEPS.length} revisadas
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {SIXTY_SECOND_STEPS.map(s => {
                      const done = checkedSteps.includes(s.step)
                      return (
                        <button
                          key={s.step}
                          type="button"
                          aria-pressed={done}
                          onClick={() => toggleStepCheck(s.step)}
                          className={`text-left rounded-2xl p-3.5 border transition cursor-pointer flex flex-col gap-2 ${
                            done
                              ? 'bg-emerald-500/14 border-emerald-400/55'
                              : `bg-slate-950/75 ${s.accentBorder} hover:bg-white/[0.05]`
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/[0.06] ${done ? 'text-emerald-200' : s.accentText}`}>
                              {s.timeWindow}
                            </span>
                            {done ? (
                              <CheckCircle2 size={15} className="text-emerald-300 shrink-0" aria-hidden="true" />
                            ) : (
                              <span aria-hidden="true" className="text-base">{s.emoji}</span>
                            )}
                          </div>
                          <div className="text-xs font-black text-white leading-snug">
                            {s.step}. {s.title}
                          </div>
                          <p className="text-[10px] text-slate-300 leading-relaxed">{s.focus}</p>
                          <ul className="space-y-1 text-[10px] text-slate-400 mt-auto pt-1 border-t border-white/8">
                            {s.checks.map((c, idx) => (
                              <li key={idx}>• {c}</li>
                            ))}
                          </ul>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* 5. MINI-DESAFIO: QUIZ RELÂMPAGO DO DETETIVE */}
      <section
        ref={quizSectionRef}
        aria-labelledby="geo-detective-quiz-heading"
        className="relative overflow-hidden rounded-[2rem] border border-violet-400/40 bg-gradient-to-br from-violet-950/55 via-slate-950/95 to-cyan-950/45 p-5 sm:p-7 space-y-5 shadow-2xl"
      >
        <div aria-hidden="true" className="pointer-events-none absolute -top-20 right-10 w-64 h-64 rounded-full bg-violet-500/18 blur-3xl" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/40 text-violet-200 text-[10px] font-black uppercase tracking-wider">
              <MapPin size={11} aria-hidden="true" /> Teste seu Olho de Detetive
            </div>
            <h3 id="geo-detective-quiz-heading" className="text-xl sm:text-2xl font-black text-white play-display mt-1">
              Quiz Relâmpago de Pistas
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-2xl bg-slate-950/85 border border-white/12 text-xs font-black text-cyan-200 tabular-nums">
              Pontos: {quizScore}/{DETECTIVE_MINI_QUIZ.length}
            </span>
            <button
              type="button"
              onClick={handleRestartQuiz}
              className="min-h-[36px] px-3 py-1.5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 text-xs font-black text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={13} aria-hidden="true" /> Reiniciar
            </button>
          </div>
        </div>

        {quizFinished ? (
          <div className="relative z-10 rounded-3xl bg-slate-950/80 border border-emerald-400/35 p-6 text-center space-y-4">
            <div className="text-4xl" aria-hidden="true">
              {quizScore >= 7 ? '🏆' : quizScore >= 5 ? '🧭' : '🗺️'}
            </div>
            <div className="space-y-1">
              <h4 className="text-xl font-black text-white play-display">
                Você acertou {quizScore} de {DETECTIVE_MINI_QUIZ.length} pistas!
              </h4>
              <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto">
                {quizScore >= 7
                  ? 'Nível Detetive Lendário! Você já lê o sol, placas, alfabetos e DDDs como um profissional.'
                  : quizScore >= 5
                    ? 'Excelente olhar geográfico! Revise os detalhes de placas e postes para cravar 5K.'
                    : 'Ótimo começo! Releia o Laboratório de Pistas acima e tente novamente para subir sua precisão.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleRestartQuiz}
                className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw size={14} aria-hidden="true" /> Jogar Novamente
              </button>
              {onStartPractice && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    onStartPractice()
                  }}
                  className="play-power-sheen min-h-[42px] px-5 py-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 text-xs font-black inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play size={14} fill="currentColor" aria-hidden="true" /> Testar em Partida Real
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="relative z-10 rounded-3xl bg-slate-950/80 border border-white/12 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black text-violet-300 uppercase tracking-wider">
                Pista {quizIndex + 1} de {DETECTIVE_MINI_QUIZ.length} — {currentQuizQuestion.clueTitle}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {currentQuizQuestion.clueBadges.map(badge => (
                  <span
                    key={badge}
                    className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-black text-cyan-200"
                  >
                    {badge}
                  </span>
                ))}
              </div>
            </div>

            <p className="text-sm sm:text-base font-bold text-white leading-relaxed">
              {currentQuizQuestion.clueScenario}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {currentQuizQuestion.options.map((opt, idx) => {
                const answered = selectedOption !== null
                const isSelected = selectedOption === idx
                const isCorrect = idx === currentQuizQuestion.correctIndex

                let stateClass = 'bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-white'
                if (answered) {
                  if (isCorrect) {
                    stateClass = 'bg-emerald-500/22 border-emerald-400/70 text-emerald-100'
                  } else if (isSelected) {
                    stateClass = 'bg-rose-500/22 border-rose-400/70 text-rose-100'
                  } else {
                    stateClass = 'bg-white/[0.03] border-white/8 text-slate-500'
                  }
                }

                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={answered}
                    onClick={() => handleAnswerQuiz(idx)}
                    className={`min-h-[48px] px-4 py-3 rounded-2xl border text-left text-xs sm:text-sm font-black flex items-center justify-between gap-2 transition ${stateClass} ${
                      answered ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <span>{opt}</span>
                    {answered && isCorrect && <CheckCircle2 size={17} className="text-emerald-300 shrink-0" aria-hidden="true" />}
                    {answered && isSelected && !isCorrect && <XCircle size={17} className="text-rose-300 shrink-0" aria-hidden="true" />}
                  </button>
                )
              })}
            </div>

            {selectedOption !== null && (
              <div
                role="status"
                aria-live="polite"
                className={`rounded-2xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  selectedOption === currentQuizQuestion.correctIndex
                    ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-100'
                    : 'bg-amber-500/12 border-amber-400/40 text-amber-100'
                }`}
              >
                <p className="text-xs leading-relaxed">
                  <strong>
                    {selectedOption === currentQuizQuestion.correctIndex ? 'Na mosca! ' : 'Quase lá! '}
                  </strong>
                  {currentQuizQuestion.explanation}
                </p>
                <button
                  type="button"
                  onClick={handleNextQuiz}
                  className="shrink-0 min-h-[40px] px-4 py-2 rounded-xl bg-white text-slate-950 text-xs font-black inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition cursor-pointer"
                >
                  {quizIndex + 1 >= DETECTIVE_MINI_QUIZ.length ? 'Ver Resultado' : 'Próxima Pista'}
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
