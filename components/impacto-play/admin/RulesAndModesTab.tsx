'use client'

import React from 'react'
import { Bell, Clock, Eye, Lock, Minus, Moon, Plus, RotateCcw, ShieldCheck, Sliders, Sparkles, Swords, Timer, Trophy, Tv, Users, Zap } from 'lucide-react'
import { ALL_PLAY_POWER_IDS } from '@/lib/impacto-play/powerConfig'
import { PLAY_POWERS, type PlayPowerType } from '@/lib/impacto-play/types'
import {
  DEFAULT_POWER_ANIMATION_MS,
  MAX_POWER_ANIMATION_MS,
  MIN_POWER_ANIMATION_MS,
  type ImpactoPlayConfig,
} from '@/lib/impacto-play/playConfig'
import { cn } from '@/lib/utils'

interface RulesAndModesTabProps {
  config: ImpactoPlayConfig
  onChange: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
}

export const RulesAndModesTab: React.FC<RulesAndModesTabProps> = ({ config, onChange }) => {
  const { rules, push } = config

  const updateRule = <K extends keyof ImpactoPlayConfig['rules']>(
    key: K,
    value: ImpactoPlayConfig['rules'][K]
  ) => {
    onChange(prev => ({ ...prev, rules: { ...prev.rules, [key]: value } }))
  }

  const updatePush = <K extends keyof ImpactoPlayConfig['push']>(
    key: K,
    value: ImpactoPlayConfig['push'][K]
  ) => {
    onChange(prev => ({ ...prev, push: { ...prev.push, [key]: value } }))
  }

  const togglePower = (pid: PlayPowerType) => {
    const exists = rules.allowedPowers.includes(pid)
    const next = exists ? rules.allowedPowers.filter(p => p !== pid) : [...rules.allowedPowers, pid]
    updateRule('allowedPowers', next)
  }

  const modeToggles: Array<{
    key: keyof Pick<
      ImpactoPlayConfig['rules'],
      | 'soloEnabled'
      | 'duelsEnabled'
      | 'liveRoomsStudentCreateEnabled'
      | 'liveRoomsJoinEnabled'
      | 'avatarShopEnabled'
      | 'rankingEnabled'
      | 'showCoinsInRanking'
      | 'guardianAccessEnabled'
      | 'restrictDuelsToSameGrade'
    >
    title: string
    desc: string
    icon: React.ReactNode
  }> = [
    {
      key: 'soloEnabled',
      title: 'Treino Solo Adaptativo',
      desc: 'Permite aos alunos praticar sozinhos contra o cronômetro.',
      icon: <Zap size={16} className="text-cyan-300" />,
    },
    {
      key: 'duelsEnabled',
      title: 'Duelos 1v1 por Turno',
      desc: 'Permite que alunos desafiem colegas em batalhas assíncronas.',
      icon: <Swords size={16} className="text-rose-300" />,
    },
    {
      key: 'liveRoomsStudentCreateEnabled',
      title: 'Alunos Criarem Salas Ao Vivo',
      desc: 'Se desativado, alunos só entram em salas abertas pelo professor (via PIN).',
      icon: <Sparkles size={16} className="text-violet-300" />,
    },
    {
      key: 'liveRoomsJoinEnabled',
      title: 'Entrada em Salas Ao Vivo',
      desc: 'Libera entrada por PIN ou lobby em salas ao vivo abertas.',
      icon: <Users size={16} className="text-indigo-300" />,
    },
    {
      key: 'avatarShopEnabled',
      title: 'Compras na Loja de Capivaras',
      desc: 'Permite gastar moedas em novos avatares, fundos, bordas e stickers.',
      icon: <ShieldCheck size={16} className="text-pink-300" />,
    },
    {
      key: 'rankingEnabled',
      title: 'Ranking Escolar para Alunos',
      desc: 'Exibe o ranking geral e batalha de turmas para estudantes e famílias.',
      icon: <Trophy size={16} className="text-amber-300" />,
    },
    {
      key: 'showCoinsInRanking',
      title: 'Exibir Moedas nos Dados do Ranking',
      desc: 'Desative se preferir manter o saldo de moedas privado de cada estudante.',
      icon: <Eye size={16} className="text-emerald-300" />,
    },
    {
      key: 'guardianAccessEnabled',
      title: 'Acompanhamento dos Responsáveis',
      desc: 'Permite aos pais visualizar a evolução dos filhos no Impacto Play.',
      icon: <Users size={16} className="text-cyan-200" />,
    },
    {
      key: 'restrictDuelsToSameGrade',
      title: 'Restringir Duelos 1v1 à Mesma Série',
      desc: 'Quando ativo, alunos só podem desafiar colegas da mesma série ou turma.',
      icon: <Lock size={16} className="text-orange-300" />,
    },
  ]

  return (
    <div className="space-y-6">
      {/* Feature Access Toggles */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
            <Sliders size={18} className="text-violet-300" />
            Modos, Visibilidade &amp; Regras de Acesso
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Controle em tempo real quais funcionalidades ficam liberadas para estudantes e famílias. Professores e administradores mantêm acesso docente completo.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          {modeToggles.map(item => {
            const checked = Boolean(rules[item.key])
            return (
              <label
                key={item.key}
                className={cn(
                  'rounded-2xl p-3 sm:p-4 border flex items-start justify-between gap-3 cursor-pointer transition-colors',
                  checked
                    ? 'play-subcard border-emerald-400/35'
                    : 'bg-slate-950/60 border-white/10 opacity-85'
                )}
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-black text-white flex items-center gap-1.5">
                    {item.icon}
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={e => updateRule(item.key, e.target.checked)}
                  className="w-4 h-4 mt-0.5 shrink-0 accent-emerald-400 cursor-pointer"
                />
              </label>
            )
          })}
        </div>
      </section>

      {/* Powers Governance */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Zap size={18} className="text-amber-300" />
              Governança Global de Poderes (Alunos)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Defina se estudantes podem usar poderes especiais e quais poderes ficam disponíveis para eles nas partidas.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
            <input
              type="checkbox"
              checked={rules.allowStudentPowers}
              onChange={e => updateRule('allowStudentPowers', e.target.checked)}
              className="w-4 h-4 accent-amber-400 cursor-pointer"
            />
            <span className="text-xs font-black text-white">Liberar Poderes para Alunos</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => updateRule('allowedPowers', [...ALL_PLAY_POWER_IDS])}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Selecionar Todos ({ALL_PLAY_POWER_IDS.length})
          </button>
          <button
            type="button"
            onClick={() => updateRule('allowedPowers', ['shield', 'dica', 'freeze', 'eliminate'])}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Apenas Pedagógicos / Defesa
          </button>
          <button
            type="button"
            onClick={() => updateRule('allowedPowers', [])}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/15 text-xs font-bold text-slate-300 cursor-pointer"
          >
            Desmarcar Todos
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
          {ALL_PLAY_POWER_IDS.map(pid => {
            const p = PLAY_POWERS[pid]
            const selected = rules.allowedPowers.includes(pid)
            return (
              <button
                key={pid}
                type="button"
                disabled={!rules.allowStudentPowers}
                onClick={() => togglePower(pid)}
                className={cn(
                  'rounded-2xl p-2.5 sm:p-3 border text-left transition-all cursor-pointer disabled:opacity-45',
                  selected && rules.allowStudentPowers
                    ? 'bg-violet-500/20 border-violet-400/55 text-white'
                    : 'bg-slate-950/60 border-white/10 text-slate-400'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white">
                    {p.emoji} {p.label}
                  </span>
                  <span className="text-[10px] font-black text-amber-300">{p.cost}⚡</span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">{p.shortDesc}</p>
              </button>
            )
          })}
        </div>

        {/* Power Animation Duration */}
        {(() => {
          const rawMs = Number(rules.powerAnimationDurationMs ?? DEFAULT_POWER_ANIMATION_MS)
          const animMs = Math.min(
            MAX_POWER_ANIMATION_MS,
            Math.max(MIN_POWER_ANIMATION_MS, Number.isFinite(rawMs) ? Math.round(rawMs) : DEFAULT_POWER_ANIMATION_MS)
          )
          const animSeconds = animMs / 1000
          const formattedSeconds = `${animSeconds.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}s`
          const progressPct =
            ((animMs - MIN_POWER_ANIMATION_MS) / Math.max(1, MAX_POWER_ANIMATION_MS - MIN_POWER_ANIMATION_MS)) * 100
          const setAnimMs = (nextMs: number) => {
            if (!Number.isFinite(nextMs)) return
            updateRule(
              'powerAnimationDurationMs',
              Math.min(MAX_POWER_ANIMATION_MS, Math.max(MIN_POWER_ANIMATION_MS, Math.round(nextMs)))
            )
          }
          const presetsMs = [1500, 2000, 2500, 3000, 4000, 5000, 6000]

          return (
            <div className="play-subcard rounded-2xl p-4 sm:p-5 border border-white/12 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <label htmlFor="play-power-anim-slider" className="text-sm font-black text-white flex items-center gap-1.5">
                    <Timer size={15} className="text-cyan-300 shrink-0" />
                    <span>Duração da Animação dos Poderes</span>
                  </label>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    Define por quanto tempo o card cinemático e os efeitos visuais ficam na tela ao ativar um poder (Treino Solo, Duelos 1v1 e Salas Ao Vivo).
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/45 text-[11px] font-black text-cyan-200 tabular-nums">
                    {formattedSeconds} ({animMs} ms)
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <input
                    id="play-power-anim-slider"
                    type="range"
                    min={MIN_POWER_ANIMATION_MS}
                    max={MAX_POWER_ANIMATION_MS}
                    step={250}
                    value={animMs}
                    aria-valuetext={formattedSeconds}
                    onChange={e => setAnimMs(Number(e.target.value))}
                    className="play-range-slider"
                    style={
                      {
                        '--slider-fill-color': '#22d3ee',
                        '--slider-progress': `${progressPct}%`,
                      } as React.CSSProperties
                    }
                  />
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 -mt-1 tabular-nums">
                    <span>1s (Rápido)</span>
                    <span>3s (Padrão)</span>
                    <span>6s (Longo)</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAnimMs(animMs - 500)}
                    disabled={animMs <= MIN_POWER_ANIMATION_MS}
                    aria-label="Diminuir 0,5s na duração da animação dos poderes"
                    className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
                    title="-0,5s"
                  >
                    <Minus size={14} />
                  </button>

                  <div className="relative">
                    <label htmlFor="play-power-anim-seconds" className="sr-only">
                      Duração da animação dos poderes em segundos
                    </label>
                    <input
                      id="play-power-anim-seconds"
                      type="number"
                      min={MIN_POWER_ANIMATION_MS / 1000}
                      max={MAX_POWER_ANIMATION_MS / 1000}
                      step={0.25}
                      value={Number(animSeconds.toFixed(2))}
                      onChange={e => {
                        const secs = Number(e.target.value)
                        if (Number.isFinite(secs)) setAnimMs(secs * 1000)
                      }}
                      className="w-20 h-9 rounded-xl bg-slate-950/90 border border-white/15 px-2 pr-6 text-center text-xs font-black text-white tabular-nums"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-slate-400 pointer-events-none">
                      s
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAnimMs(animMs + 500)}
                    disabled={animMs >= MAX_POWER_ANIMATION_MS}
                    aria-label="Aumentar 0,5s na duração da animação dos poderes"
                    className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
                    title="+0,5s"
                  >
                    <Plus size={14} />
                  </button>

                  {animMs !== DEFAULT_POWER_ANIMATION_MS && (
                    <button
                      type="button"
                      onClick={() => setAnimMs(DEFAULT_POWER_ANIMATION_MS)}
                      aria-label="Restaurar duração padrão de 3 segundos"
                      title="Restaurar 3s (padrão)"
                      className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {presetsMs.map(preset => {
                  const active = animMs === preset
                  const label =
                    preset === DEFAULT_POWER_ANIMATION_MS
                      ? '3s Padrão'
                      : `${(preset / 1000).toFixed(1).replace('.0', '').replace('.', ',')}s`
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAnimMs(preset)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-black border transition-colors cursor-pointer tabular-nums',
                        active
                          ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                          : 'bg-slate-900/75 hover:bg-slate-800 border-white/10 text-slate-300'
                      )}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })()}
      </section>

      {/* Default Match Parameters */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-black text-white play-display">Padrões Iniciais das Partidas</h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Valores pré-selecionados quando o aluno inicia Treino Solo ou cria uma Sala Ao Vivo.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="play-subcard rounded-2xl p-4 space-y-2">
            <label htmlFor="play-default-qcount" className="text-xs font-black text-white block">
              Quantidade Padrão de Questões
            </label>
            <select
              id="play-default-qcount"
              value={rules.defaultQuestionCount}
              onChange={e => updateRule('defaultQuestionCount', Number(e.target.value) as 5 | 8 | 10)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold"
            >
              <option value={5}>5 questões (Rápida)</option>
              <option value={8}>8 questões (Equilibrada)</option>
              <option value={10}>10 questões (Completa)</option>
            </select>
          </div>

          <div className="play-subcard rounded-2xl p-4 space-y-2">
            <label htmlFor="play-default-time" className="text-xs font-black text-white block">
              Tempo Padrão por Questão
            </label>
            <select
              id="play-default-time"
              value={rules.defaultTimePerQuestion}
              onChange={e => updateRule('defaultTimePerQuestion', Number(e.target.value) as 15 | 20 | 30 | 45 | 60)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold"
            >
              <option value={15}>15 segundos (Turbo)</option>
              <option value={20}>20 segundos (Ágil)</option>
              <option value={30}>30 segundos (Padrão)</option>
              <option value={45}>45 segundos (Reflexivo)</option>
              <option value={60}>60 segundos (Avançado)</option>
            </select>
          </div>
        </div>
      </section>

      {/* OneSignal Push Notifications Governance */}
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Bell size={18} className="text-cyan-300" />
              Notificações Push (OneSignal)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Controle os alertas push do Impacto Play. Alertas de <strong className="text-cyan-200">Arena da Turma</strong> são enviados apenas para contas de alunos e nunca para responsáveis.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
            <input
              type="checkbox"
              checked={push.enabled}
              onChange={e => updatePush('enabled', e.target.checked)}
              className="w-4 h-4 accent-cyan-400 cursor-pointer"
            />
            <span className="text-xs font-black text-white">Ativar Push do Impacto Play</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          {(
            [
              {
                key: 'classroomRoomsEnabled',
                title: 'Arena da Turma (Somente Alunos)',
                desc: 'Notifica alunos da turma quando o professor abre uma Arena Kahoot. Responsáveis nunca recebem.',
                icon: <Tv size={16} className="text-rose-300" />,
              },
              {
                key: 'pvpRoomJoinEnabled',
                title: 'Adversário na Sala 1v1 / 2v2',
                desc: 'Avisa apenas o criador da sala quando um colega entra para jogar.',
                icon: <Users size={16} className="text-violet-300" />,
              },
              {
                key: 'duelsEnabled',
                title: 'Duelos 1v1 (Convite, Turno e Placar)',
                desc: 'Avisa novos desafios, quando for a vez de jogar e o resultado final.',
                icon: <Swords size={16} className="text-fuchsia-300" />,
              },
              {
                key: 'missionsAndStreakEnabled',
                title: 'Lembrete de Missões & Ofensiva',
                desc: 'Envia 1 lembrete diário (fora do horário silencioso) se houver recompensas prontas ou streak em risco.',
                icon: <Sparkles size={16} className="text-emerald-300" />,
              },
              {
                key: 'eventsAndBonusesEnabled',
                title: 'Eventos Boost & Bônus em Lote',
                desc: 'Comunica quando a escola ativa Evento XP/Moedas ou premia uma turma.',
                icon: <Zap size={16} className="text-amber-300" />,
              },
              {
                key: 'includeGuardians',
                title: 'Enviar Duelos/Missões aos Responsáveis',
                desc: 'Quando ativo, pais também acompanham duelos, missões e bônus (Arena da Turma permanece exclusiva dos alunos).',
                icon: <ShieldCheck size={16} className="text-cyan-300" />,
              },
            ] as const
          ).map(item => {
            const checked = Boolean(push[item.key])
            return (
              <label
                key={item.key}
                className={cn(
                  'rounded-2xl p-3 sm:p-4 border flex items-start justify-between gap-3 cursor-pointer transition-colors',
                  !push.enabled && 'opacity-50 pointer-events-none',
                  checked
                    ? 'play-subcard border-cyan-400/35'
                    : 'bg-slate-950/60 border-white/10 opacity-85'
                )}
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-black text-white flex items-center gap-1.5">
                    {item.icon}
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  disabled={!push.enabled}
                  checked={checked}
                  onChange={e => updatePush(item.key, e.target.checked)}
                  className="w-4 h-4 mt-0.5 shrink-0 accent-cyan-400 cursor-pointer"
                />
              </label>
            )
          })}
        </div>

        {/* Quiet Hours */}
        <div className="play-subcard rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-white/12">
          <label className="inline-flex items-start sm:items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              disabled={!push.enabled}
              checked={push.quietHoursEnabled}
              onChange={e => updatePush('quietHoursEnabled', e.target.checked)}
              className="w-4 h-4 mt-0.5 sm:mt-0 accent-violet-400 cursor-pointer"
            />
            <div>
              <div className="text-xs font-black text-white flex items-center gap-1.5">
                <Moon size={14} className="text-violet-300" />
                <span>Horário Silencioso para Lembretes Diários</span>
              </div>
              <p className="text-[11px] text-slate-300">
                Evita lembretes automáticos de missões e ofensiva durante a noite/madrugada (fuso da escola).
              </p>
            </div>
          </label>

          <div className="flex items-center gap-2 text-xs font-bold text-slate-200 shrink-0">
            <Clock size={14} className="text-cyan-300" />
            <input
              type="time"
              aria-label="Início do horário silencioso"
              disabled={!push.enabled || !push.quietHoursEnabled}
              value={push.quietHoursStart}
              onChange={e => updatePush('quietHoursStart', e.target.value)}
              className="rounded-xl px-2.5 py-1.5 text-xs font-bold"
            />
            <span className="text-slate-400">até</span>
            <input
              type="time"
              aria-label="Fim do horário silencioso"
              disabled={!push.enabled || !push.quietHoursEnabled}
              value={push.quietHoursEnd}
              onChange={e => updatePush('quietHoursEnd', e.target.value)}
              className="rounded-xl px-2.5 py-1.5 text-xs font-bold"
            />
          </div>
        </div>
      </section>
    </div>
  )
}
