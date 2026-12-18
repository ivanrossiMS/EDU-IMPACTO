'use client'

import React from 'react'
import {
  type AlunoAtaRow,
  type AtaAssinatura,
  type AtaCabecalhoConfig,
  type AtaDisciplinaItem,
  type AtaRodapeConfig,
  interpolateAtaText,
  formatDataPorExtensoPTBR,
  formatDataSimplesPTBR,
} from '@/lib/ataResultadosEngine'

export interface AtaDocumentoPreviewProps {
  cabecalho: AtaCabecalhoConfig
  rodape: AtaRodapeConfig
  assinaturas: AtaAssinatura[]
  disciplinas: AtaDisciplinaItem[]
  rows: AlunoAtaRow[]
  ano: number | string
  serie: string
  segmento: string
  turno: string
  turmaNome: string
  dataAberturaIso?: string
  dataEncerramentoIso?: string
  orientacao?: 'portrait' | 'landscape'
  fonteTabelaPx?: number
  simboloVazio?: string
}

interface TableLayoutMetrics {
  numColPct: number
  nomeColPct: number
  discColPct: number
  resColPct: number
  bodyFontPx: number
  gradeFontPx: number
  headerFontPx: number
  resultFontPx: number
  cellPadV: number
  cellPadH: number
  headerHeightPx: number
}

function computeTableMetrics(
  numDiscs: number,
  orientacao: 'portrait' | 'landscape',
  userFontePx: number,
  maxDiscNameLen: number
): TableLayoutMetrics {
  const n = Math.max(1, numDiscs)
  const isLandscape = orientacao === 'landscape'

  let numColPct = isLandscape ? 2.4 : 3.2
  let resColPct = isLandscape ? 7.2 : 9.2
  let nomeColPct = isLandscape ? 19 : 23

  if (!isLandscape) {
    if (n >= 22) {
      numColPct = 2.6
      nomeColPct = 17.5
      resColPct = 8.4
    } else if (n >= 16) {
      numColPct = 2.8
      nomeColPct = 19.5
      resColPct = 8.7
    } else if (n >= 12) {
      numColPct = 3.0
      nomeColPct = 21.5
      resColPct = 9.0
    }
  } else {
    if (n >= 24) {
      numColPct = 2.1
      nomeColPct = 16.5
      resColPct = 6.8
    } else if (n >= 18) {
      numColPct = 2.2
      nomeColPct = 17.5
      resColPct = 7.0
    }
  }

  const remainingPct = Math.max(30, 100 - numColPct - nomeColPct - resColPct)
  const discColPct = remainingPct / n

  // Largura útil estimada em px (A4 portrait ~730px, landscape ~1060px com margens 8mm)
  const usableWidthPx = isLandscape ? 1060 : 730
  const approxDiscWidthPx = (discColPct / 100) * usableWidthPx

  let autoBody = userFontePx
  let autoGrade = userFontePx
  let autoHeader = Math.max(7, userFontePx - 1)
  let autoResult = Math.max(7.5, userFontePx - 0.5)
  let cellPadV = 2.5
  let cellPadH = 2.5

  if (approxDiscWidthPx < 20) {
    autoBody = Math.min(userFontePx, 7.6)
    autoGrade = Math.min(userFontePx, 6.6)
    autoHeader = 6.2
    autoResult = 6.9
    cellPadV = 1.6
    cellPadH = 0.8
  } else if (approxDiscWidthPx < 24) {
    autoBody = Math.min(userFontePx, 8.2)
    autoGrade = Math.min(userFontePx, 7.4)
    autoHeader = 6.8
    autoResult = 7.4
    cellPadV = 1.8
    cellPadH = 1
  } else if (approxDiscWidthPx < 31) {
    autoBody = Math.min(userFontePx, 9.0)
    autoGrade = Math.min(userFontePx, 8.2)
    autoHeader = 7.4
    autoResult = 8.0
    cellPadV = 2.0
    cellPadH = 1.2
  } else if (approxDiscWidthPx < 38) {
    autoBody = Math.min(userFontePx, 9.8)
    autoGrade = Math.min(userFontePx, 9.2)
    autoHeader = 8.0
    autoResult = 8.8
  }

  const headerHeightPx = Math.max(
    115,
    Math.min(165, maxDiscNameLen * (autoHeader * 0.56) + 18)
  )

  return {
    numColPct,
    nomeColPct,
    discColPct,
    resColPct,
    bodyFontPx: autoBody,
    gradeFontPx: autoGrade,
    headerFontPx: autoHeader,
    resultFontPx: autoResult,
    cellPadV,
    cellPadH,
    headerHeightPx,
  }
}

export const AtaDocumentoPreview = React.forwardRef<HTMLDivElement, AtaDocumentoPreviewProps>(
  function AtaDocumentoPreview(
    {
      cabecalho,
      rodape,
      assinaturas,
      disciplinas,
      rows,
      ano,
      serie,
      segmento,
      turno,
      turmaNome,
      dataAberturaIso,
      dataEncerramentoIso,
      orientacao = 'portrait',
      fonteTabelaPx = 10.5,
      simboloVazio = '—',
    },
    ref
  ) {
    const disciplinasNaoRepr = disciplinas
      .filter((d) => d.naoReprobatoria)
      .map((d) => d.nome)

    const ctx = {
      ano,
      serie,
      segmento,
      turno,
      turma: turmaNome,
      dataExtenso: formatDataPorExtensoPTBR(dataAberturaIso),
      dataHoje: formatDataSimplesPTBR(dataEncerramentoIso),
      assinaturas,
      disciplinasNaoReprobatorias: disciplinasNaoRepr,
    }

    const subtitulo = interpolateAtaText(cabecalho.subtituloTemplate, ctx)
    const textoAbertura = interpolateAtaText(cabecalho.textoAberturaTemplate, ctx)
    const notaTabela = interpolateAtaText(rodape.notaTabela, ctx)
    const notaPP = interpolateAtaText(rodape.notaPP || '', ctx)
    const notaProgressao = interpolateAtaText(rodape.notaProgressao || '', ctx)
    const textoEncerramento = interpolateAtaText(rodape.textoEncerramento, ctx)
    const localData = interpolateAtaText(rodape.localData, ctx)

    const pageWidthMm = orientacao === 'landscape' ? '297mm' : '210mm'
    const pageMinHeightMm = orientacao === 'landscape' ? '210mm' : '297mm'

    const maxDiscNameLen = Math.max(...disciplinas.map((d) => d.nome.length), 14)
    const metrics = computeTableMetrics(
      disciplinas.length,
      orientacao,
      fonteTabelaPx,
      maxDiscNameLen
    )

    return (
      <div
        ref={ref}
        className="ata-print-sheet"
        style={{
          width: '100%',
          maxWidth: pageWidthMm,
          minHeight: pageMinHeightMm,
          margin: '0 auto',
          background: '#ffffff',
          color: '#111827',
          padding: '9mm 10mm',
          boxSizing: 'border-box',
          fontFamily: 'Arial, Helvetica, sans-serif',
          boxShadow: '0 10px 35px -8px rgba(15, 23, 42, 0.16), 0 0 0 1px #e2e8f0',
          borderRadius: 4,
          overflow: 'hidden',
          ['--ata-pad-v' as any]: `${metrics.cellPadV}px`,
          ['--ata-pad-h' as any]: `${metrics.cellPadH}px`,
          ['--ata-body-font' as any]: `${metrics.bodyFontPx}px`,
          ['--ata-grade-font' as any]: `${metrics.gradeFontPx}px`,
          ['--ata-res-font' as any]: `${metrics.resultFontPx}px`,
          ['--ata-hdr-font' as any]: `${metrics.headerFontPx}px`,
        }}
      >
        <style>{`
          .ata-print-sheet .ata-table {
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
            table-layout: fixed !important;
            border-collapse: collapse !important;
          }
          .ata-print-sheet .ata-table th,
          .ata-print-sheet .ata-table td {
            min-width: 0 !important;
            box-sizing: border-box !important;
            border: 1px solid #000000 !important;
          }
          .ata-print-sheet .ata-table thead th {
            padding: 4px 1px !important;
            font-size: var(--ata-hdr-font) !important;
            white-space: normal !important;
            background: #ffffff !important;
            color: #000000 !important;
          }
          .ata-print-sheet .ata-table thead th.ata-col-nome-hdr {
            padding: 4px 6px !important;
            font-size: calc(var(--ata-body-font) + 1px) !important;
          }
          .ata-print-sheet .ata-table tbody td {
            padding: var(--ata-pad-v) var(--ata-pad-h) !important;
            color: #000000 !important;
          }
          .ata-print-sheet .ata-table tbody td.ata-col-num,
          .ata-print-sheet .ata-table tbody td.ata-col-grade {
            font-size: var(--ata-grade-font) !important;
            white-space: nowrap !important;
          }
          .ata-print-sheet .ata-table tbody td.ata-col-nome {
            padding: var(--ata-pad-v) 4px !important;
            font-size: var(--ata-body-font) !important;
            white-space: normal !important;
            word-break: break-word !important;
            line-height: 1.15 !important;
          }
          .ata-print-sheet .ata-table tbody td.ata-col-res {
            padding: var(--ata-pad-v) 2px !important;
            font-size: var(--ata-res-font) !important;
            white-space: normal !important;
            overflow-wrap: anywhere !important;
            line-height: 1.1 !important;
          }
          @media print {
            @page {
              size: A4 ${orientacao};
              margin: 7mm 8mm;
            }
            body {
              background: #ffffff !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .ata-print-sheet {
              box-shadow: none !important;
              border: none !important;
              width: 100% !important;
              max-width: 100% !important;
              min-height: auto !important;
              margin: 0 !important;
              padding: 0 !important;
              overflow: visible !important;
            }
            .ata-print-sheet .ata-table thead {
              display: table-header-group;
            }
            .ata-print-sheet .ata-table tr {
              break-inside: avoid;
              page-break-inside: avoid;
            }
            .ata-print-sheet .ata-footer-block {
              break-inside: avoid;
              page-break-inside: avoid;
            }
          }
        `}</style>

        {/* ── Cabeçalho Oficial ── */}
        <div
          className="ata-doc-header"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 14,
            marginBottom: 10,
          }}
        >
          {cabecalho.logoDataUrl && (
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>
              <img
                src={cabecalho.logoDataUrl}
                alt="Logo da Escola"
                style={{
                  height: cabecalho.logoHeightPx || 72,
                  width: 'auto',
                  maxWidth: 140,
                  objectFit: 'contain',
                }}
              />
            </div>
          )}

          <div style={{ flex: 1, fontSize: 10.5, lineHeight: 1.35, color: '#111827' }}>
            <div style={{ fontWeight: 700, fontSize: 12, textTransform: 'uppercase', marginBottom: 2 }}>
              {cabecalho.nomeEscola}
            </div>
            {(cabecalho.linhasAtos || [])
              .filter((l) => l && l.trim() !== '')
              .map((linha, idx) => (
                <div key={idx} style={{ fontSize: 10 }}>
                  {linha}
                </div>
              ))}
            {cabecalho.endereco && (
              <div style={{ fontSize: 10, marginTop: 1 }}>{cabecalho.endereco}</div>
            )}
          </div>
        </div>

        {/* ── Título e Subtítulo ── */}
        <div style={{ textAlign: 'center', marginBottom: 8 }}>
          <h2
            style={{
              margin: 0,
              fontSize: 13.5,
              fontWeight: 700,
              color: '#000000',
            }}
          >
            {cabecalho.titulo}
          </h2>
          {subtitulo && (
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#000000',
                marginTop: 2,
              }}
            >
              {subtitulo}
            </div>
          )}
        </div>

        {/* ── Texto de Abertura ── */}
        {textoAbertura && (
          <p
            style={{
              margin: '0 0 8px 0',
              fontSize: 10,
              lineHeight: 1.36,
              textAlign: 'justify',
              textIndent: '22px',
              color: '#111827',
            }}
          >
            {textoAbertura}
          </p>
        )}

        {/* ── Tabela Principal da Ata ── */}
        <table className="ata-table">
          <colgroup>
            <col style={{ width: `${metrics.numColPct}%` }} />
            <col style={{ width: `${metrics.nomeColPct}%` }} />
            {disciplinas.map((disc) => (
              <col key={disc.id} style={{ width: `${metrics.discColPct}%` }} />
            ))}
            <col style={{ width: `${metrics.resColPct}%` }} />
          </colgroup>

          <thead>
            <tr>
              <th
                style={{
                  height: metrics.headerHeightPx,
                  verticalAlign: 'middle',
                  textAlign: 'center',
                  fontWeight: 700,
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    writingMode: 'vertical-rl',
                    transform: 'rotate(180deg)',
                    whiteSpace: 'nowrap',
                    lineHeight: 1.05,
                  }}
                >
                  Nº Chamada
                </div>
              </th>

              <th
                className="ata-col-nome-hdr"
                style={{
                  verticalAlign: 'middle',
                  textAlign: 'center',
                  fontWeight: 700,
                }}
              >
                Nomes
              </th>

              {disciplinas.map((disc) => (
                <th
                  key={disc.id}
                  style={{
                    height: metrics.headerHeightPx,
                    verticalAlign: 'bottom',
                    textAlign: 'center',
                    fontWeight: 400,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-block',
                      writingMode: 'vertical-rl',
                      transform: 'rotate(180deg)',
                      whiteSpace: 'normal',
                      wordBreak: 'break-word',
                      maxHeight: metrics.headerHeightPx - 8,
                      lineHeight: 1.06,
                      textAlign: 'left',
                    }}
                    title={disc.nome}
                  >
                    {disc.nome}
                  </div>
                </th>
              ))}

              <th
                style={{
                  height: metrics.headerHeightPx,
                  verticalAlign: 'middle',
                  textAlign: 'center',
                  fontWeight: 400,
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    writingMode: 'vertical-rl',
                    transform: 'rotate(180deg)',
                    whiteSpace: 'nowrap',
                    lineHeight: 1.05,
                  }}
                >
                  Resultado Final
                </div>
              </th>
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={disciplinas.length + 3}
                  style={{
                    padding: '18px 10px',
                    textAlign: 'center',
                    color: '#64748b',
                    fontSize: 11,
                  }}
                >
                  Nenhum aluno encontrado nesta turma.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const bg = idx % 2 === 1 ? '#f3f4f6' : '#ffffff'
                return (
                  <tr key={row.alunoId} style={{ background: bg }}>
                    <td
                      className="ata-col-num"
                      style={{
                        textAlign: 'center',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {row.numeroChamada}
                    </td>

                    <td className="ata-col-nome" style={{ textAlign: 'left' }}>
                      {row.nome}
                    </td>

                    {disciplinas.map((disc) => {
                      const cell = row.notasPorDisciplina[disc.id]
                      const displayVal = cell ? cell.valorDisplay : simboloVazio
                      return (
                        <td
                          key={disc.id}
                          className="ata-col-grade"
                          style={{
                            textAlign: 'center',
                            fontVariantNumeric: 'tabular-nums',
                            overflow: 'hidden',
                          }}
                        >
                          {displayVal}
                        </td>
                      )
                    })}

                    <td className="ata-col-res" style={{ textAlign: 'center' }}>
                      {row.resultadoFinal === 'Sem Resultado' ? simboloVazio : row.resultadoFinal}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>

        {/* ── Bloco Inferior (Observação, Encerramento, Data e Assinaturas) ── */}
        <div className="ata-footer-block" style={{ marginTop: 8 }}>
          {rodape.mostrarNotaTabela && notaTabela && (
            <p
              style={{
                margin: '0 0 8px 0',
                fontSize: 9.5,
                lineHeight: 1.35,
                textIndent: '22px',
                color: '#111827',
              }}
            >
              {notaTabela}
            </p>
          )}

          {rodape.mostrarNotaPP && notaPP && (
            <p
              style={{
                margin: '0 0 8px 0',
                fontSize: 9.5,
                lineHeight: 1.35,
                textIndent: '22px',
                color: '#111827',
              }}
            >
              {notaPP}
            </p>
          )}

          {rodape.mostrarNotaProgressao && notaProgressao && (
            <p
              style={{
                margin: '0 0 8px 0',
                fontSize: 9.5,
                lineHeight: 1.35,
                textIndent: '22px',
                color: '#111827',
              }}
            >
              {notaProgressao}
            </p>
          )}

          {textoEncerramento && (
            <p
              style={{
                margin: '0 0 8px 0',
                fontSize: 10,
                lineHeight: 1.4,
                textIndent: '22px',
                textAlign: 'justify',
                color: '#111827',
              }}
            >
              {textoEncerramento}
            </p>
          )}

          {localData && (
            <div
              style={{
                textAlign: 'center',
                fontSize: 10.5,
                marginTop: 8,
                marginBottom: 22,
                color: '#111827',
              }}
            >
              {localData}
            </div>
          )}

          {assinaturas && assinaturas.length > 0 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${Math.min(assinaturas.length, 3)}, minmax(0, 1fr))`,
                gap: 28,
                marginTop: 16,
                alignItems: 'end',
              }}
            >
              {assinaturas.map((sig) => (
                <div key={sig.id} style={{ textAlign: 'center', fontSize: 10 }}>
                  {sig.imagemDataUrl ? (
                    <div style={{ height: 42, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', marginBottom: -4 }}>
                      <img
                        src={sig.imagemDataUrl}
                        alt={`Assinatura ${sig.nome}`}
                        style={{ maxHeight: 40, maxWidth: '85%', objectFit: 'contain' }}
                      />
                    </div>
                  ) : (
                    <div style={{ height: 32 }} />
                  )}
                  <div
                    style={{
                      borderTop: '1px solid #000000',
                      paddingTop: 4,
                      margin: '0 10px',
                      fontWeight: 500,
                      color: '#000000',
                    }}
                  >
                    {sig.nome}
                  </div>
                  {sig.cargo && <div style={{ color: '#111827' }}>{sig.cargo}</div>}
                  {sig.portaria && <div style={{ color: '#111827' }}>{sig.portaria}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }
)
