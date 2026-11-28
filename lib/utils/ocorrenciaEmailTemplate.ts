/**
 * lib/utils/ocorrenciaEmailTemplate.ts
 *
 * Template HTML moderno e responsivo para avisar responsáveis (sem aparelho push ativo)
 * sobre ocorrências escolares aguardando ciência na Agenda Digital.
 * Isomorfo: pode ser utilizado no servidor SMTP (emailService.ts) e em pré-visualizações no painel.
 */

import { DEFAULT_APP_STORE_URL, DEFAULT_GOOGLE_PLAY_URL } from './firstAccessEmailTemplate'

export interface AvisoOcorrenciaEmailParams {
  nomeDestinatario: string
  alunoNome: string
  turmaNome?: string
  pendingCount: number
  latestData?: string
  ocorrenciaUrl: string
  customMessage?: string
  googlePlayUrl?: string
  appStoreUrl?: string
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function extrairPrimeiroNome(nomeCompleto: string): string {
  const limpo = String(nomeCompleto || '').trim()
  if (!limpo) return 'Família'
  const partes = limpo.split(/\s+/)
  const primeiro = partes[0]
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase()
}

function formatDateBR(dateStr?: string): string {
  if (!dateStr) return ''
  const trimmed = String(dateStr).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-')
    return `${d}/${m}/${y}`
  }
  return trimmed
}

export function gerarTextoPlanoAvisoOcorrenciaEmail(params: AvisoOcorrenciaEmailParams): string {
  const nome = params.nomeDestinatario || 'Responsável'
  const aluno = params.alunoNome || 'o(a) estudante'
  const turma = params.turmaNome ? ` (${params.turmaNome})` : ''
  const count = Math.max(1, Number(params.pendingCount || 1))
  const dataBr = formatDateBR(params.latestData)
  const googlePlayUrl = (params.googlePlayUrl || DEFAULT_GOOGLE_PLAY_URL).trim()
  const appStoreUrl = (params.appStoreUrl || DEFAULT_APP_STORE_URL).trim()

  const resumo =
    count > 1
      ? `Informamos que existem ${count} registros de ocorrências escolares referentes a ${aluno}${turma} aguardando sua leitura e confirmação de ciência na Agenda Digital.`
      : `Informamos que há um registro de ocorrência escolar referente a ${aluno}${turma} aguardando sua leitura e confirmação de ciência na Agenda Digital.`

  return [
    `COLÉGIO IMPACTO • AVISO PEDAGÓGICO (AGENDA DIGITAL)`,
    ``,
    `Olá, ${nome}!`,
    ``,
    resumo,
    dataBr ? `Data do registro mais recente: ${dataBr}` : '',
    params.customMessage ? `\nMensagem da coordenação: ${params.customMessage}` : '',
    ``,
    `Por motivos de segurança e privacidade (LGPD), o relato pedagógico completo fica disponível exclusivamente após o acesso autenticado na Agenda Digital.`,
    ``,
    `ACESSE DIRETAMENTE PARA CONFERIR E CONFIRMAR CIÊNCIA:`,
    params.ocorrenciaUrl,
    ``,
    `DICA: Identificamos que seu celular ainda não possui notificações Push ativas no aplicativo Impacto EDU.`,
    `Baixe ou atualize o aplicativo para receber os próximos avisos em tempo real:`,
    `• iPhone / iPad (App Store): ${appStoreUrl}`,
    `• Android (Google Play): ${googlePlayUrl}`,
    ``,
    `Colégio Impacto Centro de Ensino • Campo Grande - MS`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function gerarHtmlAvisoOcorrenciaEmail(params: AvisoOcorrenciaEmailParams): string {
  const nomeCompleto = escapeHtml(params.nomeDestinatario || 'Responsável')
  const primeiroNome = escapeHtml(extrairPrimeiroNome(params.nomeDestinatario || 'Responsável'))
  const alunoNome = escapeHtml(params.alunoNome || 'Estudante')
  const turmaNome = params.turmaNome ? escapeHtml(params.turmaNome) : ''
  const count = Math.max(1, Number(params.pendingCount || 1))
  const dataBr = escapeHtml(formatDateBR(params.latestData))
  const ocorrenciaUrl = escapeHtml(params.ocorrenciaUrl)
  const googlePlayUrl = escapeHtml((params.googlePlayUrl || DEFAULT_GOOGLE_PLAY_URL).trim())
  const appStoreUrl = escapeHtml((params.appStoreUrl || DEFAULT_APP_STORE_URL).trim())
  const customMessage = params.customMessage ? escapeHtml(params.customMessage.trim()) : ''

  const tituloHero =
    count > 1
      ? `${count} Ocorrências Aguardando Ciência`
      : 'Ocorrência Escolar Aguardando Ciência'

  const preheader =
    count > 1
      ? `Há ${count} registros de ocorrências de ${params.alunoNome || 'seu filho(a)'} aguardando sua ciência na Agenda Digital.`
      : `Há um registro de ocorrência de ${params.alunoNome || 'seu filho(a)'} aguardando sua ciência na Agenda Digital.`

  const textoIntro =
    count > 1
      ? `Informamos que existem <strong style="color: #0f172a;">${count} registros de ocorrências escolares</strong> vinculados ao(à) estudante <strong style="color: #0f172a;">${alunoNome}</strong> aguardando sua leitura e confirmação de ciência na Agenda Digital.`
      : `Informamos que há <strong style="color: #0f172a;">1 registro de ocorrência escolar</strong> vinculado ao(à) estudante <strong style="color: #0f172a;">${alunoNome}</strong> aguardando sua leitura e confirmação de ciência na Agenda Digital.`

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(tituloHero)} - Colégio Impacto</title>
  <!--[if mso]>
  <style type="text/css">
    body, table, td, h1, h2, h3, p, div, span, a { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif !important; }
  </style>
  <![endif]-->
</head>
<body style="margin: 0; padding: 0; background-color: #eef2f6; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
  <!-- Preheader oculto -->
  <div style="display: none; max-height: 0px; overflow: hidden; opacity: 0; font-size: 1px; line-height: 1px; color: #eef2f6;">
    ${escapeHtml(preheader)}
  </div>

  <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color: #eef2f6; width: 100%; margin: 0; padding: 24px 0;">
    <tr>
      <td align="center" style="padding: 0 12px;">
        <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="max-width: 600px; width: 100%; background-color: #ffffff; border-radius: 20px; border: 1px solid #dbe3ef; border-collapse: separate; overflow: hidden; box-shadow: 0 16px 40px rgba(15, 23, 42, 0.08);">
          
          <!-- BARRA DE TOPO -->
          <tr>
            <td bgcolor="#f59e0b" style="height: 5px; background: linear-gradient(90deg, #f59e0b 0%, #d97706 45%, #2563eb 100%); font-size: 1px; line-height: 1px;">&nbsp;</td>
          </tr>

          <!-- HERO HEADER MODERNO -->
          <tr>
            <td align="center" bgcolor="#081636" style="background-color: #081636; background-image: linear-gradient(145deg, #07122b 0%, #0f2557 55%, #1e3a8a 100%); padding: 34px 26px 30px 26px; text-align: center;">
              
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin: 0 auto 16px auto;">
                <tr>
                  <td align="center" bgcolor="#78350f" style="background-color: rgba(245, 158, 11, 0.22); border: 1px solid rgba(252, 211, 77, 0.42); border-radius: 999px; padding: 6px 15px;">
                    <span style="font-size: 11px; font-weight: 800; color: #fde68a !important; letter-spacing: 0.9px; text-transform: uppercase;">
                      ⚠️ Aviso Pedagógico • Agenda Digital
                    </span>
                  </td>
                </tr>
              </table>

              <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin: 0 auto 14px auto;">
                <tr>
                  <td align="center" bgcolor="#ffffff" style="background-color: #ffffff; width: 62px; height: 62px; border-radius: 50%; padding: 6px; text-align: center; vertical-align: middle; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);">
                    <img src="https://impacto-edu.net/logo-impacto-clean.png" alt="Colégio Impacto" width="50" height="50" style="display: block; margin: 0 auto; width: 50px; height: 50px; border: 0; outline: none; text-decoration: none;" />
                  </td>
                </tr>
              </table>

              <h1 style="margin: 0 0 8px 0; padding: 0; font-size: 24px; font-weight: 900; color: #ffffff !important; letter-spacing: -0.3px; line-height: 1.24;">
                ${escapeHtml(tituloHero)}
              </h1>

              <p style="margin: 0 auto; max-width: 460px; padding: 0; font-size: 13.5px; font-weight: 500; color: #bfdbfe !important; line-height: 1.5;">
                Comunicação oficial do acompanhamento disciplinar e pedagógico • Acesso seguro após autenticação
              </p>
            </td>
          </tr>

          <!-- CORPO PRINCIPAL -->
          <tr>
            <td style="padding: 30px 26px 24px 26px; text-align: left; font-size: 14px; line-height: 1.65; color: #334155;">
              
              <div style="font-size: 18px; font-weight: 800; color: #0f172a; margin-bottom: 10px;">
                Olá, ${nomeCompleto}!
              </div>

              <p style="margin: 0 0 18px 0; font-size: 14.5px; color: #475569; line-height: 1.65;">
                ${textoIntro}
              </p>

              <!-- CARD DO ALUNO E PENDÊNCIAS -->
              <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin: 0 0 20px 0; background-color: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #f59e0b; border-radius: 14px; overflow: hidden;">
                <tr>
                  <td style="padding: 16px 18px;">
                    <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #b45309; margin-bottom: 10px;">
                      📋 Resumo do Registro Pendente
                    </div>
                    <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding: 3px 0; font-size: 13.5px; color: #78350f;">
                          <strong>Estudante:</strong> <span style="color: #0f172a; font-weight: 700;">${alunoNome}</span>
                        </td>
                      </tr>
                      ${
                        turmaNome
                          ? `<tr>
                        <td style="padding: 3px 0; font-size: 13px; color: #78350f;">
                          <strong>Turma:</strong> <span style="color: #334155; font-weight: 600;">${turmaNome}</span>
                        </td>
                      </tr>`
                          : ''
                      }
                      <tr>
                        <td style="padding: 4px 0 0 0; font-size: 13px; color: #78350f;">
                          <strong>Status:</strong>{' '}
                          <span style="display: inline-block; padding: 2px 10px; background-color: #fef3c7; border: 1px solid #fcd34d; color: #92400e; border-radius: 999px; font-size: 11.5px; font-weight: 800;">
                            ⏳ ${count} ${count === 1 ? 'registro aguardando ciência' : 'registros aguardando ciência'}
                          </span>
                        </td>
                      </tr>
                      ${
                        dataBr
                          ? `<tr>
                        <td style="padding: 5px 0 0 0; font-size: 12.5px; color: #92400e;">
                          <strong>Data mais recente:</strong> ${dataBr}
                        </td>
                      </tr>`
                          : ''
                      }
                    </table>
                  </td>
                </tr>
              </table>

              ${
                customMessage
                  ? `
              <!-- RECADO ADICIONAL -->
              <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin: 0 0 20px 0; background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px;">
                <tr>
                  <td style="padding: 14px 16px;">
                    <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #1d4ed8; margin-bottom: 4px;">
                      💬 Mensagem da Equipe Pedagógica
                    </div>
                    <div style="font-size: 13.5px; color: #1e293b; font-weight: 600; line-height: 1.5;">
                      &ldquo;${customMessage}&rdquo;
                    </div>
                  </td>
                </tr>
              </table>`
                  : ''
              }

              <!-- CTA PRINCIPAL -->
              <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin: 0 0 22px 0; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 16px;">
                <tr>
                  <td align="center" style="padding: 22px 18px; text-align: center;">
                    <div style="font-size: 13px; color: #475569; margin-bottom: 14px; line-height: 1.55;">
                      Por privacidade (LGPD), o conteúdo completo da ocorrência é exibido somente após o seu acesso autenticado. Toque abaixo para visualizar e confirmar ciência:
                    </div>
                    <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin: 0 auto;">
                      <tr>
                        <td align="center" bgcolor="#2563eb" style="background-color: #2563eb; border-radius: 12px; box-shadow: 0 8px 20px rgba(37, 99, 235, 0.28);">
                          <a href="${ocorrenciaUrl}" target="_blank" style="display: inline-block; background-color: #2563eb; background-image: linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%); color: #ffffff !important; text-decoration: none; padding: 14px 26px; border-radius: 12px; font-weight: 800; font-size: 14.5px; letter-spacing: 0.2px;">
                            Acessar Ocorrência e Confirmar Ciência →
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- BLOCO INFORMATIVO: POR QUE RECEBEU POR E-MAIL + ATIVAR PUSH NO APP -->
              <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color: #0f172a; background-image: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); border-radius: 16px; overflow: hidden;">
                <tr>
                  <td style="padding: 22px 20px; text-align: center;">
                    <div style="font-size: 10.5px; font-weight: 800; color: #38bdf8 !important; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 6px;">
                      📲 RECEBA AVISOS INSTANTÂNEOS NO CELULAR
                    </div>
                    <div style="font-size: 15.5px; font-weight: 800; color: #ffffff !important; margin-bottom: 8px;">
                      Seu celular ainda não está com alertas Push ativos
                    </div>
                    <div style="font-size: 12.5px; color: #cbd5e1 !important; margin-bottom: 16px; line-height: 1.55;">
                      Enviamos este aviso por e-mail porque não detectamos um aparelho inscrito para notificações na sua conta, ${primeiroNome}. Instale ou abra o app <strong style="color: #ffffff !important;">Impacto EDU</strong> e permita as notificações para receber alertas imediatos:
                    </div>
                    <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin: 0 auto;">
                      <tr>
                        <td align="center" style="padding: 4px;">
                          <a href="${appStoreUrl}" target="_blank" style="display: inline-block; background-color: #ffffff; color: #0f172a !important; text-decoration: none; padding: 9px 16px; border-radius: 10px; font-weight: 800; font-size: 12px;">
                            &#63743; App Store (iOS)
                          </a>
                        </td>
                        <td align="center" style="padding: 4px;">
                          <a href="${googlePlayUrl}" target="_blank" style="display: inline-block; background-color: #10b981; color: #ffffff !important; text-decoration: none; padding: 9px 16px; border-radius: 10px; font-weight: 800; font-size: 12px;">
                            &#9654; Google Play (Android)
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- RODAPÉ -->
          <tr>
            <td align="center" bgcolor="#f8fafc" style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px 22px; text-align: center; font-size: 11px; color: #94a3b8; line-height: 1.6;">
              <strong style="color: #475569;">COLÉGIO IMPACTO CENTRO DE ENSINO LTDA</strong> • Campo Grande - MS<br />
              Plataforma Oficial <a href="https://impacto-edu.net" target="_blank" style="color: #2563eb; text-decoration: none; font-weight: 600;">impacto-edu.net</a>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}
