'use client'

import React, { useEffect, useRef } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Eye,
  Gamepad2,
  Gift,
  LayoutDashboard,
  Loader2,
  LogOut,
  Sparkles,
  Swords,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'
import { PlaySidebarHud, type SidebarTelemetryData } from './PlaySidebarHud'
import { ImpactoPlayPushToggle } from '../ImpactoPlayPushToggle'

interface PlayCommandDrawerProps {
  open: boolean
  onClose: () => void
  withAlunoParam: (href: string) => string
  telemetry: SidebarTelemetryData | null
  isStaff: boolean
  isAdmin: boolean
  isFamily: boolean
  isResponsible: boolean
  effectiveResponsibleReadOnly: boolean
  guardianPlayMode: boolean
  guardianAccessEnabled: boolean
  switchingGuardianMode: boolean
  activeStudentFirstName: string
  displayNameFallback: string
  muted: boolean
  onToggleMute: () => void
  onToggleGuardianMode: () => void
  agendaReturnHref: string
  onOpenModules: () => void
  onLogout: () => void
  isLoggingOut: boolean
}

export const PlayCommandDrawer: React.FC<PlayCommandDrawerProps> = ({
  open,
  onClose,
  withAlunoParam,
  telemetry,
  isStaff,
  isAdmin,
  isFamily,
  isResponsible,
  effectiveResponsibleReadOnly,
  guardianPlayMode,
  guardianAccessEnabled,
  switchingGuardianMode,
  activeStudentFirstName,
  displayNameFallback,
  muted,
  onToggleMute,
  onToggleGuardianMode,
  agendaReturnHref,
  onOpenModules,
  onLogout,
  isLoggingOut,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      onClick={e => {
        if (e.target === dialogRef.current) onClose()
      }}
      aria-label="Menu do jogador Impacto Play"
      className="play-command-drawer"
    >
      <div
        className="w-full rounded-t-[2rem] border-t border-x border-white/15 bg-gradient-to-b from-[#101638] via-[#0a0f26] to-[#050816] shadow-[0_-24px_60px_-15px_rgba(0,0,0,0.95)] px-4 pt-3 overflow-y-auto no-scrollbar max-h-[82dvh]"
        style={{
          paddingBottom: 'max(1.25rem, calc(env(safe-area-inset-bottom, 0px) + 1rem))',
        }}
      >
        {/* Drag handle */}
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-white/20" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-500 via-purple-600 to-pink-500 flex items-center justify-center shadow-lg shadow-violet-600/35 shrink-0">
              <Gamepad2 size={20} className="text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-white leading-tight play-display">
                Central Impacto Play
              </div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-violet-300 truncate">
                {guardianPlayMode
                  ? `Co-op • ${activeStudentFirstName}`
                  : effectiveResponsibleReadOnly
                    ? 'Visão Família'
                    : isAdmin
                      ? 'Administração'
                      : isStaff
                        ? 'Arena Docente'
                        : 'Perfil & Controles'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
              className="min-w-[44px] min-h-[44px] rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center gap-1.5 px-3 cursor-pointer active:scale-95 transition-transform"
            >
              {muted ? <VolumeX size={17} className="text-slate-400" /> : <Volume2 size={17} className="text-cyan-300" />}
              <span className="text-[11px] font-extrabold">{muted ? 'Mudo' : 'Som'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playSfx.click()
                onClose()
              }}
              aria-label="Fechar menu"
              className="min-w-[44px] min-h-[44px] rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Full Live HUD */}
        <div className="mb-3.5">
          <PlaySidebarHud
            telemetry={telemetry}
            isStaff={isStaff}
            isAdmin={isAdmin}
            isFamilyReadOnly={effectiveResponsibleReadOnly}
            guardianPlayMode={guardianPlayMode}
            displayNameFallback={displayNameFallback}
            withAlunoParam={withAlunoParam}
            onNavigate={onClose}
          />
        </div>

        {/* Quick Pending Actions Strip on Mobile */}
        {telemetry &&
          ((telemetry.openRoomsCount > 0 && !effectiveResponsibleReadOnly) ||
            (!isStaff && (telemetry.pendingDuelsCount > 0 || telemetry.claimableMissionsCount > 0))) && (
            <div className="mb-3.5 space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">
                Pendências na Arena
              </div>
              <div className="flex flex-wrap gap-2">
                {telemetry.openRoomsCount > 0 && !effectiveResponsibleReadOnly && (
                  <Link
                    href={withAlunoParam('/impacto-play/arena')}
                    onClick={() => {
                      playSfx.click()
                      onClose()
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/45 text-rose-100 text-xs font-black active:scale-95 transition-transform"
                  >
                    <Tv size={14} className="text-rose-300" aria-hidden="true" />
                    <span>{telemetry.openRoomsCount} {telemetry.openRoomsCount === 1 ? 'Sala Ao Vivo' : 'Salas Ao Vivo'}</span>
                  </Link>
                )}
                {telemetry.pendingDuelsCount > 0 && !isStaff && (
                  <Link
                    href={withAlunoParam('/impacto-play/duelos')}
                    onClick={() => {
                      playSfx.click()
                      onClose()
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/45 text-fuchsia-100 text-xs font-black active:scale-95 transition-transform"
                  >
                    <Swords size={14} className="text-fuchsia-300" aria-hidden="true" />
                    <span>{telemetry.pendingDuelsCount} {telemetry.pendingDuelsCount === 1 ? 'Duelo Pendente' : 'Duelos Pendentes'}</span>
                  </Link>
                )}
                {telemetry.claimableMissionsCount > 0 && !isStaff && (
                  <Link
                    href={withAlunoParam('/impacto-play/missoes')}
                    onClick={() => {
                      playSfx.click()
                      onClose()
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-100 text-xs font-black active:scale-95 transition-transform"
                  >
                    <Gift size={14} className="text-emerald-300" aria-hidden="true" />
                    <span>{telemetry.claimableMissionsCount} {telemetry.claimableMissionsCount === 1 ? 'Recompensa Pronta' : 'Recompensas Prontas'}</span>
                  </Link>
                )}
              </div>
            </div>
          )}

        {/* Guardian Co-op Cartridge */}
        {isResponsible && guardianAccessEnabled && (
          <div className="mb-3.5">
            <button
              type="button"
              disabled={switchingGuardianMode}
              onClick={() => {
                onToggleGuardianMode()
                onClose()
              }}
              className={cn(
                'w-full min-h-[48px] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 border transition-all cursor-pointer active:scale-[0.98] disabled:opacity-65',
                guardianPlayMode
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                  : 'play-power-sheen bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 border-white/25 text-white shadow-lg shadow-violet-900/45'
              )}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {switchingGuardianMode ? (
                  <Loader2 size={18} className="animate-spin shrink-0" />
                ) : guardianPlayMode ? (
                  <Eye size={18} className="text-emerald-300 shrink-0" />
                ) : (
                  <Gamepad2 size={18} className="shrink-0" />
                )}
                <span className="text-left min-w-0">
                  <span className="block text-xs font-black leading-tight truncate">
                    {guardianPlayMode ? 'Voltar à Visão Família' : 'Jogar com o aluno'}
                  </span>
                  <span className="block text-[10px] font-semibold opacity-85 truncate">
                    {guardianPlayMode
                      ? `Sair do modo de ${activeStudentFirstName}`
                      : `Ativar visão completa de ${activeStudentFirstName}`}
                  </span>
                </span>
              </span>
              <Sparkles size={15} className={guardianPlayMode ? 'text-emerald-300' : 'text-amber-200'} />
            </button>
          </div>
        )}

        {/* User Push Preference Switch */}
        {!isStaff && (
          <div className="mb-3.5">
            <ImpactoPlayPushToggle variant="play-dark" />
          </div>
        )}

        {/* System Actions Footer */}
        <div className="grid grid-cols-2 gap-2 pt-3 border-t border-white/10">
          {isFamily ? (
            <Link
              href={agendaReturnHref}
              onClick={() => {
                playSfx.click()
                onClose()
              }}
              className="min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-cyan-500/14 hover:bg-cyan-500/20 border border-cyan-400/30 text-cyan-200 text-xs font-black active:scale-[0.98] transition-transform"
            >
              <ArrowLeft size={15} />
              <span>Voltar à Agenda</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                playSfx.click()
                onClose()
                onOpenModules()
              }}
              className="min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-cyan-500/14 hover:bg-cyan-500/20 border border-cyan-400/30 text-cyan-200 text-xs font-black cursor-pointer active:scale-[0.98] transition-transform"
            >
              <LayoutDashboard size={15} />
              <span>Trocar Módulo</span>
            </button>
          )}

          <button
            type="button"
            disabled={isLoggingOut}
            onClick={onLogout}
            className="min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-rose-500/14 hover:bg-rose-500/20 border border-rose-400/30 text-rose-200 text-xs font-black cursor-pointer active:scale-[0.98] transition-transform disabled:opacity-60"
          >
            {isLoggingOut ? <Loader2 size={15} className="animate-spin" /> : <LogOut size={15} />}
            <span>Sair da Conta</span>
          </button>
        </div>
      </div>
    </dialog>
  )
}
