'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  RefreshCw,
  Scale,
  X,
} from 'lucide-react'

export interface FormulaMediaAnualModalProps {
  open: boolean
  onClose: () => void
  mode?: 'anual' | 'bimestral'
  allowSwitch?: boolean
}

export function FormulaMediaAnualButton({
  onClick,
  title = 'Ver como é calculada a média',
  variant = 'pill',
  label = 'Fórmula',
  height = 44,
}: {
  onClick: () => void
  title?: string
  variant?: 'pill' | 'toolbar'
  label?: string
  height?: number
}) {
  const isToolbar = variant === 'toolbar'
  return (
    <button
      type="button"
      onClick={onClick}
      className="no-print-formula-btn"
      style={
        isToolbar
          ? {
              height,
              padding: '0 18px',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: 12,
              color: '#1d4ed8',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              whiteSpace: 'nowrap',
              transition: 'all 0.2s ease',
            }
          : {
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 13px',
              borderRadius: 999,
              border: '1px solid #bfdbfe',
              background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
              color: '#1d4ed8',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(37, 99, 235, 0.1)',
              whiteSpace: 'nowrap',
              transition: 'transform 0.15s ease, box-shadow 0.15s ease',
            }
      }
      title={title}
    >
      <Calculator size={isToolbar ? 17 : 13.5} strokeWidth={2.4} />
      <span>{label}</span>
    </button>
  )
}

const REGRAS_ARREDONDAMENTO = [
  {
    romano: 'I',
    badgeBg: '#fee2e2',
    badgeColor: '#b91c1c',
    descricao: 'Os decimais 1 e 2 arredondar para o número inteiro imediatamente inferior;',
    exemplo: '6,10 ou 6,20 → 6,00',
  },
  {
    romano: 'II',
    badgeBg: '#fef3c7',
    badgeColor: '#b45309',
    descricao: 'Os decimais 3, 4, 5, 6 e 7 substituir pelo decimal 5;',
    exemplo: '6,30 ou 6,70 → 6,50',
  },
  {
    romano: 'III',
    badgeBg: '#d1fae5',
    badgeColor: '#047857',
    descricao: 'Os decimais 8 e 9 arredondar para o número inteiro imediatamente superior.',
    exemplo: '6,80 ou 6,90 → 7,00',
  },
]

function RegraArredondamentoSection({ stepNum }: { stepNum?: string }) {
  return (
    <section
      style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: 16,
        padding: '14px 15px',
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {stepNum ? (
          <StepBadge num={stepNum} bg="#fef3c7" color="#b45309" />
        ) : (
          <span
            style={{
              width: 24,
              height: 24,
              borderRadius: 8,
              background: '#fef3c7',
              color: '#b45309',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Scale size={14} />
          </span>
        )}
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0f172a' }}>
          Regra de Arredondamento
        </h2>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        {REGRAS_ARREDONDAMENTO.map((regra) => (
          <div
            key={regra.romano}
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 11,
              padding: '9px 11px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '6px 10px',
              fontSize: 12,
              color: '#334155',
              lineHeight: 1.4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 260px', minWidth: 0 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: 26,
                  height: 22,
                  padding: '0 6px',
                  borderRadius: 7,
                  background: regra.badgeBg,
                  color: regra.badgeColor,
                  fontSize: 11,
                  fontWeight: 900,
                  flexShrink: 0,
                }}
              >
                {regra.romano}
              </span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>{regra.descricao}</span>
            </div>
            <code
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: regra.badgeColor,
                background: regra.badgeBg,
                padding: '3px 8px',
                borderRadius: 999,
                whiteSpace: 'nowrap',
              }}
            >
              Ex.: {regra.exemplo}
            </code>
          </div>
        ))}
      </div>
    </section>
  )
}

function FormulaPill({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: 6,
        padding: '10px 14px',
        borderRadius: 12,
        background: '#ffffff',
        border: '1px solid #cbd5e1',
        fontFamily: 'Outfit, ui-sans-serif, system-ui, sans-serif',
        fontSize: 13.5,
        fontWeight: 800,
        color: '#0f172a',
        boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
      }}
    >
      {children}
    </div>
  )
}

function StepBadge({ num, bg, color }: { num: string; bg: string; color: string }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 24,
        height: 24,
        borderRadius: 8,
        background: bg,
        color,
        fontSize: 12,
        fontWeight: 900,
        flexShrink: 0,
      }}
    >
      {num}
    </span>
  )
}

export function FormulaMediaAnualModal({
  open,
  onClose,
  mode = 'anual',
  allowSwitch = false,
}: FormulaMediaAnualModalProps) {
  const [activeMode, setActiveMode] = useState<'anual' | 'bimestral'>(mode)
  useEffect(() => {
    if (open) {
      setActiveMode(mode)
    }
  }, [open, mode])

  const currentMode = allowSwitch ? activeMode : mode
  const isBimestral = currentMode === 'bimestral'
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open) {
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      onClose()
    }

    dialog.addEventListener('close', handleClose)

    // Fallback de light-dismiss para navegadores sem suporte a closedby="any" (ex.: Safari)
    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype
    let pressedOutside = false

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close()
      }
      pressedOutside = false
    }

    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', onPointerDown)
      dialog.addEventListener('pointerup', onPointerUp)
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', onPointerDown)
        dialog.removeEventListener('pointerup', onPointerUp)
      }
    }
  }, [onClose])

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        {...({ closedby: 'any' } as any)}
        className="formula-anual-dialog"
      >
        <div className="formula-anual-shell">
          {/* Cabeçalho */}
          <div className="formula-anual-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: 'rgba(255, 255, 255, 0.16)',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Calculator size={19} color="#ffffff" />
              </div>
              <div style={{ minWidth: 0 }}>
                <h1
                  id={titleId}
                  style={{
                    margin: 0,
                    fontSize: 17,
                    fontWeight: 900,
                    fontFamily: 'Outfit, sans-serif',
                    color: '#ffffff',
                    lineHeight: 1.2,
                  }}
                >
                  {isBimestral ? 'Fórmula da Média Bimestral' : 'Fórmula da Média Anual'}
                </h1>
                <p
                  style={{
                    margin: '2px 0 0 0',
                    fontSize: 12,
                    color: 'rgba(255, 255, 255, 0.86)',
                    fontWeight: 500,
                  }}
                >
                  {isBimestral
                    ? 'Entenda passo a passo como a média de cada bimestre é calculada.'
                    : 'Entenda passo a passo como as notas são compostas.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Fechar explicação da fórmula"
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                background: 'rgba(255, 255, 255, 0.12)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={17} />
            </button>
          </div>

          {/* Seletor de Fórmula (quando exibido nas páginas gerais) */}
          {allowSwitch && (
            <div
              role="tablist"
              aria-label="Selecionar fórmula de cálculo"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 6,
                padding: '10px 16px',
                background: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
                flexShrink: 0,
              }}
            >
              {(
                [
                  { id: 'bimestral', label: 'Média Bimestral' },
                  { id: 'anual', label: 'Média Anual' },
                ] as const
              ).map((tab) => {
                const selected = currentMode === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveMode(tab.id)}
                    style={{
                      height: 36,
                      borderRadius: 10,
                      border: selected ? '1px solid #bfdbfe' : '1px solid transparent',
                      background: selected ? '#ffffff' : 'transparent',
                      color: selected ? '#1d4ed8' : '#64748b',
                      fontSize: 13,
                      fontWeight: selected ? 800 : 600,
                      cursor: 'pointer',
                      boxShadow: selected ? '0 2px 6px rgba(37, 99, 235, 0.1)' : 'none',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          )}

          {/* Conteúdo rolável */}
          <div className="formula-anual-body">
            {isBimestral ? (
              <>
                {/* Bimestral Passo 1: Média Base */}
                <section
                  style={{
                    background: 'linear-gradient(135deg, #f8faff 0%, #eff6ff 100%)',
                    border: '1px solid #bfdbfe',
                    borderRadius: 16,
                    padding: '14px 15px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <StepBadge num="1" bg="#dbeafe" color="#1d4ed8" />
                    <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#1e3a8a' }}>
                      Cálculo da Média do Bimestre
                    </h2>
                  </div>

                  <FormulaPill>
                    <span>(Av. Mensal + Av. Bimestral + Simulado) ÷ 3</span>
                    <ArrowRight size={15} color="#2563eb" />
                    <span style={{ color: '#2563eb' }}>Média</span>
                  </FormulaPill>

                  <p style={{ margin: 0, fontSize: 12, color: '#334155', lineHeight: 1.45 }}>
                    Somam-se as 3 avaliações do bimestre (<strong>Av. Mensal</strong>,{' '}
                    <strong>Av. Bimestral</strong> e <strong>Simulado</strong>) e divide-se o resultado por{' '}
                    <strong>3</strong>, aplicando a regra de arredondamento abaixo.
                  </p>
                </section>

                {/* Bimestral Passo 2: Ponto Bônus */}
                <section
                  style={{
                    background: 'linear-gradient(135deg, #ecfdf5 0%, #f0fdfa 100%)',
                    border: '1px solid #99f6e4',
                    borderRadius: 16,
                    padding: '14px 15px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <StepBadge num="2" bg="#ccfbf1" color="#0f766e" />
                    <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#115e59' }}>
                      Ponto Bônus (quando houver)
                    </h2>
                  </div>

                  <FormulaPill>
                    <span>Média</span>
                    <span>+</span>
                    <span style={{ color: '#0f766e' }}>Ponto Bônus</span>
                    <ArrowRight size={15} color="#0d9488" />
                    <span style={{ color: '#0f766e' }}>Média com Bônus</span>
                  </FormulaPill>

                  <p style={{ margin: 0, fontSize: 12, color: '#334155', lineHeight: 1.45 }}>
                    Se a disciplina tiver <strong>Ponto Bônus</strong> lançado, ele é{' '}
                    <strong>somado diretamente à média</strong> obtida no Passo 1 (limitado à nota máxima
                    10,0).
                  </p>

                  <div
                    style={{
                      fontSize: 11.5,
                      color: '#475569',
                      background: 'rgba(255,255,255,0.8)',
                      borderRadius: 9,
                      padding: '8px 10px',
                      border: '1px dashed #99f6e4',
                      lineHeight: 1.45,
                    }}
                  >
                    <strong>Exemplo:</strong> Av. Mensal = 7,00, Av. Bimestral = 7,00 e Simulado = 5,00 →{' '}
                    <code>(7,00 + 7,00 + 5,00) ÷ 3 = 6,33 → 6,50</code>. Com Bônus de <code>+1,50</code>:{' '}
                    <strong>6,50 + 1,50 = 8,00</strong>.
                  </div>
                </section>

                {/* Bimestral Passo 3: Recuperação */}
                <section
                  style={{
                    background: 'linear-gradient(135deg, #fffbeb 0%, #fefce8 100%)',
                    border: '1px solid #fde68a',
                    borderRadius: 16,
                    padding: '14px 15px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <StepBadge num="3" bg="#fef3c7" color="#b45309" />
                    <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#78350f' }}>
                      Recuperação Bimestral (quando houver)
                    </h2>
                  </div>

                  <div className="formula-rules-grid">
                    <div
                      style={{
                        background: '#ffffff',
                        border: '1px solid #a7f3d0',
                        borderRadius: 11,
                        padding: '9px 11px',
                        fontSize: 12,
                        color: '#065f46',
                        lineHeight: 1.4,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, marginBottom: 3 }}>
                        <RefreshCw size={13.5} color="#059669" style={{ flexShrink: 0 }} />
                        <span>Recuperação maior que a Média</span>
                      </div>
                      Se a nota da <strong>Recuperação</strong> for maior que a{' '}
                      <strong>Média (já somada ao Ponto Bônus)</strong>, ela{' '}
                      <strong>substitui a média anterior</strong>.
                    </div>

                    <div
                      style={{
                        background: '#ffffff',
                        border: '1px solid #fde68a',
                        borderRadius: 11,
                        padding: '9px 11px',
                        fontSize: 12,
                        color: '#92400e',
                        lineHeight: 1.4,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, marginBottom: 3 }}>
                        <CheckCircle2 size={14} color="#d97706" style={{ flexShrink: 0 }} />
                        <span>Recuperação menor ou igual à Média</span>
                      </div>
                      Se a <strong>Recuperação</strong> for menor que a média (já com bônus),{' '}
                      <strong>mantém a média anterior</strong>.
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: 11.5,
                      color: '#475569',
                      background: 'rgba(255,255,255,0.8)',
                      borderRadius: 9,
                      padding: '8px 10px',
                      border: '1px dashed #fcd34d',
                      lineHeight: 1.45,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <div>
                      <strong>Quando substitui:</strong> Média (com bônus) = 6,00 e Recuperação = 7,00
                      (7,00 &gt; 6,00) → <strong>Média passa a ser 7,00</strong>.
                    </div>
                    <div>
                      <strong>Quando mantém:</strong> Média (com bônus) = 7,50 e Recuperação = 6,00
                      (6,00 &lt; 7,50) → <strong>mantém 7,50</strong>.
                    </div>
                  </div>
                </section>

                {/* Bimestral Passo 4: Arredondamento */}
                <RegraArredondamentoSection stepNum="4" />
              </>
            ) : (
              <>
                {/* Passo 1: 1º Semestre */}
            <section
              style={{
                background: 'linear-gradient(135deg, #f8faff 0%, #eff6ff 100%)',
                border: '1px solid #bfdbfe',
                borderRadius: 16,
                padding: '14px 15px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StepBadge num="1" bg="#dbeafe" color="#1d4ed8" />
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#1e3a8a' }}>
                  1º Semestre (MS1, RS1 e MSF1)
                </h2>
              </div>

              <FormulaPill>
                <span style={{ color: '#2563eb' }}>MS1</span>
                <span>=</span>
                <span>(1º Bim + 2º Bim) ÷ 2</span>
              </FormulaPill>

              <div className="formula-rules-grid">
                <div
                  style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    borderRadius: 11,
                    padding: '9px 11px',
                    fontSize: 12,
                    color: '#065f46',
                    lineHeight: 1.4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, marginBottom: 3 }}>
                    <CheckCircle2 size={14} color="#059669" style={{ flexShrink: 0 }} />
                    <span>MS1 maior ou igual a 7,0</span>
                  </div>
                  Mantém a própria média sem alterações: <strong>MSF1 = MS1</strong>.
                </div>

                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: 11,
                    padding: '9px 11px',
                    fontSize: 12,
                    color: '#92400e',
                    lineHeight: 1.4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, marginBottom: 3 }}>
                    <RefreshCw size={13.5} color="#d97706" style={{ flexShrink: 0 }} />
                    <span>MS1 menor que 7,0 (com RS1)</span>
                  </div>
                  Calcula-se <code>(MS1 + RS1) ÷ 2 = MSF1</code>. Se o resultado for <strong>maior que MS1</strong>,
                  ele substitui a média. Se for <strong>menor</strong>, mantém a <strong>MS1</strong>.
                </div>
              </div>

              <div
                style={{
                  fontSize: 11.5,
                  color: '#475569',
                  background: 'rgba(255,255,255,0.75)',
                  borderRadius: 9,
                  padding: '8px 10px',
                  border: '1px dashed #cbd5e1',
                  lineHeight: 1.45,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <div>
                  <strong>Quando melhora:</strong> MS1 = 5,00 e RS1 = 8,00 → <code>(5,00 + 8,00) ÷ 2 = 6,50</code>.
                  Como 6,50 &gt; 5,00, substitui: <strong>MSF1 = 6,50</strong>.
                </div>
                <div>
                  <strong>Quando não melhora:</strong> MS1 = 6,00 e RS1 = 3,00 → <code>(6,00 + 3,00) ÷ 2 = 4,50</code>.
                  Como 4,50 &lt; 6,00, <strong>mantém MS1 = 6,00</strong>.
                </div>
              </div>
            </section>

            {/* Passo 2: 2º Semestre */}
            <section
              style={{
                background: 'linear-gradient(135deg, #f5f3ff 0%, #eef2ff 100%)',
                border: '1px solid #c7d2fe',
                borderRadius: 16,
                padding: '14px 15px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StepBadge num="2" bg="#e0e7ff" color="#4338ca" />
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#312e81' }}>
                  2º Semestre (MS2, RF2 / RS2 e MSF2)
                </h2>
              </div>

              <FormulaPill>
                <span style={{ color: '#4f46e5' }}>MS2</span>
                <span>=</span>
                <span>(3º Bim + 4º Bim) ÷ 2</span>
              </FormulaPill>

              <div className="formula-rules-grid">
                <div
                  style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    borderRadius: 11,
                    padding: '9px 11px',
                    fontSize: 12,
                    color: '#065f46',
                    lineHeight: 1.4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, marginBottom: 3 }}>
                    <CheckCircle2 size={14} color="#059669" style={{ flexShrink: 0 }} />
                    <span>MS2 maior ou igual a 7,0</span>
                  </div>
                  Mantém a própria média sem alterações: <strong>MSF2 = MS2</strong>.
                </div>

                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: 11,
                    padding: '9px 11px',
                    fontSize: 12,
                    color: '#92400e',
                    lineHeight: 1.4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, marginBottom: 3 }}>
                    <RefreshCw size={13.5} color="#d97706" style={{ flexShrink: 0 }} />
                    <span>MS2 menor que 7,0 (com RF2/RS2)</span>
                  </div>
                  Calcula-se <code>(MS2 + RF2) ÷ 2 = MSF2</code>. Se o resultado for <strong>maior que MS2</strong>,
                  ele substitui a média. Se for <strong>menor</strong>, mantém a <strong>MS2</strong>.
                </div>
              </div>

              <div
                style={{
                  fontSize: 11.5,
                  color: '#475569',
                  background: 'rgba(255,255,255,0.75)',
                  borderRadius: 9,
                  padding: '8px 10px',
                  border: '1px dashed #cbd5e1',
                  lineHeight: 1.45,
                }}
              >
                <strong>Exemplo:</strong> 3º Bim = 6,50 e 4º Bim = 6,00 → MS2 = 6,00 (após arredondamento).
                Com RF2 = 7,00: <code>(6,00 + 7,00) ÷ 2 = 6,50</code>. Como 6,50 &gt; 6,00, substitui:{' '}
                <strong>MSF2 = 6,50</strong>.
              </div>
            </section>

            {/* Passo 3: Média Anual / Média Final */}
            <section
              style={{
                background: 'linear-gradient(135deg, #ecfdf5 0%, #f0fdfa 100%)',
                border: '1px solid #99f6e4',
                borderRadius: 16,
                padding: '14px 15px',
                display: 'flex',
                flexDirection: 'column',
                gap: 9,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StepBadge num="3" bg="#ccfbf1" color="#0f766e" />
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#115e59' }}>
                  Média Anual (sem Exame Final)
                </h2>
              </div>

              <FormulaPill>
                <span>(MSF1 + MSF2) ÷ 2</span>
                <ArrowRight size={15} color="#0d9488" />
                <span style={{ color: '#0f766e' }}>Média Anual</span>
              </FormulaPill>

              <p style={{ margin: 0, fontSize: 12, color: '#334155', lineHeight: 1.45 }}>
                Soma-se a média final do 1º Semestre (<strong>MSF1</strong>) com a média final do 2º
                Semestre (<strong>MSF2</strong>) e divide-se por <strong>2</strong>. Nota igual ou
                superior a <strong>7,0</strong> indica aprovação direta na disciplina, mantendo esse
                valor como Média Final.
              </p>
            </section>

            {/* Passo 4: Média Final com Exame */}
            <section
              style={{
                background: 'linear-gradient(135deg, #fffbeb 0%, #fff7ed 100%)',
                border: '1px solid #fde68a',
                borderRadius: 16,
                padding: '14px 15px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <StepBadge num="4" bg="#fef3c7" color="#b45309" />
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#92400e' }}>
                  Média Final com Exame Final
                </h2>
              </div>

              <FormulaPill>
                <span>((Média Anual × 2) + Exame) ÷ 3</span>
                <ArrowRight size={15} color="#d97706" />
                <span style={{ color: '#b45309' }}>Média Final ≥ 5,0</span>
              </FormulaPill>

              <div className="formula-rules-grid">
                <div
                  style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    borderRadius: 11,
                    padding: '9px 11px',
                    fontSize: 12,
                    color: '#065f46',
                    lineHeight: 1.4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, marginBottom: 3 }}>
                    <CheckCircle2 size={14} color="#059669" style={{ flexShrink: 0 }} />
                    <span>Critério de Aprovação</span>
                  </div>
                  Quando houver <strong>Exame Final</strong> realizado, a Média Final resultante de{' '}
                  <code>(Média Anual × 2 + Exame) ÷ 3</code> deve ser <strong>maior ou igual a 5,0</strong> para aprovação.
                </div>

                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #fde68a',
                    borderRadius: 11,
                    padding: '9px 11px',
                    fontSize: 12,
                    color: '#92400e',
                    lineHeight: 1.4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, marginBottom: 3 }}>
                    <Scale size={14} color="#d97706" style={{ flexShrink: 0 }} />
                    <span>Pesos do Cálculo</span>
                  </div>
                  A <strong>Média Anual</strong> (<code>(MSF1 + MSF2) ÷ 2</code>) possui <strong>peso 2</strong> e a nota do{' '}
                  <strong>Exame Final</strong> possui <strong>peso 1</strong>.
                </div>
              </div>

              <div
                style={{
                  fontSize: 11.5,
                  color: '#475569',
                  background: 'rgba(255,255,255,0.8)',
                  borderRadius: 9,
                  padding: '8px 10px',
                  border: '1px dashed #fcd34d',
                  lineHeight: 1.45,
                }}
              >
                <strong>Exemplo:</strong> Média Anual = 4,50 e Exame = 6,00 →{' '}
                <code>((4,50 × 2) + 6,00) ÷ 3 = 5,00</code>. Como <strong>5,00 ≥ 5,0</strong>, aluno{' '}
                <strong>aprovado</strong> na disciplina.
              </div>
            </section>

            {/* Passo 4: Arredondamentos */}
            <RegraArredondamentoSection />

            {/* Legendas */}
            <section
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 16,
                padding: '14px 15px',
                display: 'flex',
                flexDirection: 'column',
                gap: 9,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 8,
                    background: '#eff6ff',
                    color: '#2563eb',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <BookOpen size={14} />
                </span>
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0f172a' }}>
                  Legendas das Siglas
                </h2>
              </div>

              <div className="formula-rules-grid">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#334155' }}>
                  <div><strong style={{ color: '#1d4ed8' }}>MS1</strong> — Média Semestral 1</div>
                  <div><strong style={{ color: '#d97706' }}>RS1</strong> — Recuperação Semestral 1</div>
                  <div><strong style={{ color: '#0f766e' }}>MSF1</strong> — Média Semestral Final 1</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#334155' }}>
                  <div><strong style={{ color: '#4338ca' }}>MS2</strong> — Média Semestral 2</div>
                  <div><strong style={{ color: '#d97706' }}>RF2</strong> <span style={{ color: '#64748b' }}>(ou RS2)</span> — Recuperação Semestral 2</div>
                  <div><strong style={{ color: '#0f766e' }}>MSF2</strong> — Média Semestral Final 2</div>
                </div>
              </div>
            </section>
              </>
            )}
          </div>

          {/* Rodapé */}
          <div className="formula-anual-footer">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              style={{
                width: '100%',
                height: 42,
                borderRadius: 12,
                border: 'none',
                background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)',
                color: '#ffffff',
                fontSize: 13.5,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)',
              }}
            >
              Entendi
            </button>
          </div>
        </div>
      </dialog>

      <style
        dangerouslySetInnerHTML={{
          __html: `
            .formula-anual-dialog {
              border: none;
              padding: 0;
              margin: auto;
              width: min(640px, calc(100vw - 24px));
              max-height: min(88dvh, 820px);
              border-radius: 22px;
              background: #ffffff;
              box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.35);
              overflow: hidden;
            }

            .formula-anual-dialog[open] {
              display: flex;
              flex-direction: column;
            }

            .formula-anual-dialog:modal {
              overscroll-behavior: contain;
            }

            .formula-anual-dialog::backdrop {
              background: rgba(15, 23, 42, 0.62);
              backdrop-filter: blur(4px);
              overflow: hidden;
              overscroll-behavior: contain;
            }

            .formula-anual-shell {
              display: flex;
              flex-direction: column;
              max-height: min(88dvh, 820px);
              min-height: 0;
            }

            .formula-anual-header {
              background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%);
              padding: 16px 18px;
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 12px;
              flex-shrink: 0;
            }

            .formula-anual-body {
              padding: 16px;
              overflow-y: auto;
              display: flex;
              flex-direction: column;
              gap: 12px;
              flex: 1;
              min-height: 0;
            }

            .formula-anual-footer {
              padding: 12px 16px;
              border-top: 1px solid #f1f5f9;
              background: #ffffff;
              flex-shrink: 0;
            }

            .formula-rules-grid {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 8px;
            }

            @media (max-width: 560px) {
              .formula-rules-grid {
                grid-template-columns: minmax(0, 1fr);
              }
            }

            @media print {
              .no-print-formula-btn {
                display: none !important;
              }
            }
          `,
        }}
      />
    </>
  )
}
