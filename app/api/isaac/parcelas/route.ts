/**
 * app/api/isaac/parcelas/route.ts
 *
 * Busca as parcelas/faturas de um responsável e/ou aluno no Isaac Escola.
 *
 * Arquitetura de Desempenho Extremo:
 * - Utiliza a camada de cache escolar em memória (lib/isaacCache.ts) com Singleflight e SWR.
 * - Resolução bidirecional: busca por alunoId (Agenda Digital) e/ou responsavelId (admin/login).
 * - Identifica automaticamente todos os responsáveis vinculados ao aluno em aluno_responsavel
 *   (garantindo que se a mãe contratou no Isaac, o pai logado também veja as parcelas do filho).
 * - Latência com cache: < 5ms (redução de 35s para instantâneo).
 */

import { NextResponse } from 'next/server'
import { requireAuth, fetchAuthoritativeSystemUser } from '@/lib/server/authGuard'
import { createProtectedClient } from '@/lib/server/supabaseAuthFactory'
import { checkResponsavelRelationship } from '@/lib/server/notificationHelper'
import {
  formatIsaacAmount,
  getEffectiveAmount,
  getEffectiveDueDate,
  getTodayDateStrBrasilia,
  isInstallmentOverdue,
  type IsaacInstallment,
} from '@/lib/isaac'
import { getFilteredInstallments } from '@/lib/isaacCache'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth(request)
  if (errorResponse) return errorResponse

  const supabase = await createProtectedClient()
  const { searchParams } = new URL(request.url)

  const responsavelIdParam = searchParams.get('responsavelId')
  const alunoIdParam = searchParams.get('alunoId')
  const ano = searchParams.get('ano') || new Date().getFullYear().toString()
  const forceRefresh = searchParams.get('refresh') === 'true' || searchParams.get('force') === 'true'

  const guardianIds = new Set<string>()
  const studentIds = new Set<string>()
  const guardianTaxIds = new Set<string>()

  try {
    // ── 0. Blindagem de Segurança (IDOR / Controle de Acesso) ─────────────────
    const ADMIN_FIN_ROLES = [
      'Master',
      'Direção',
      'Diretor Geral',
      'Administrador',
      'Administrador Master',
      'Admin',
      'Financeiro',
      'Secretaria',
    ]

    let isAuthorizedStaff = false
    if (user?.id || user?.email) {
      const dbUser = await fetchAuthoritativeSystemUser(user)
      if (
        dbUser &&
        String(dbUser.status || 'ativo').toLowerCase() !== 'inativo' &&
        (ADMIN_FIN_ROLES.includes(dbUser.perfil) || ADMIN_FIN_ROLES.includes(dbUser.cargo))
      ) {
        isAuthorizedStaff = true
      }
    }

    // Pré-carrega dados de aluno e vínculos de uma única vez em paralelo quando alunoIdParam é fornecido
    let preloadedAluno: any = null
    let preloadedLinks: any[] | null = null

    if (alunoIdParam) {
      const cleanAlunoId = String(alunoIdParam).trim()
      const checkId = user?.user_metadata?.responsavel_id || user?.user_metadata?.aluno_id || user?.id
      const [isAuthorized, alunoRes, linksRes] = await Promise.all([
        !isAuthorizedStaff ? checkResponsavelRelationship(checkId, cleanAlunoId, user?.email) : Promise.resolve(true),
        supabase
          .from('alunos')
          .select('id, matricula, responsavel_financeiro, responsavel')
          .eq('id', cleanAlunoId)
          .maybeSingle(),
        supabase
          .from('aluno_responsavel')
          .select('responsavel_id, resp_financeiro')
          .eq('aluno_id', cleanAlunoId),
      ])

      if (!isAuthorizedStaff && !isAuthorized) {
        return NextResponse.json(
          { error: 'Acesso negado: Você não possui autorização para visualizar os dados financeiros deste aluno.' },
          { status: 403 }
        )
      }

      preloadedAluno = alunoRes.data
      preloadedLinks = linksRes.data || []
    }

    if (!isAuthorizedStaff) {
      if (alunoIdParam) {
        // Blindagem de Segurança Financeira: Usuário deve ter resp_financeiro ativo ou ser titular
        let hasFinancialPermission = false
        const checkId = user?.user_metadata?.responsavel_id || user?.user_metadata?.aluno_id || user?.id
        const userEmail = user?.email?.toLowerCase().trim()
        let respIdToMatch = checkId

        if (!respIdToMatch && userEmail) {
          const { data: r } = await supabase.from('responsaveis').select('id').ilike('email', userEmail).maybeSingle()
          if (r?.id) respIdToMatch = r.id
        }

        if (respIdToMatch && preloadedLinks) {
          const matchedLink = preloadedLinks.find((l: any) => String(l.responsavel_id) === String(respIdToMatch))
          if (matchedLink?.resp_financeiro === true) {
            hasFinancialPermission = true
          }
        }

        if (!hasFinancialPermission && preloadedAluno) {
          const titular = (preloadedAluno.responsavel_financeiro || preloadedAluno.responsavel || '').toLowerCase().trim()
          const myName = (user?.user_metadata?.nome || user?.user_metadata?.name || '').toLowerCase().trim()
          if (titular && myName && titular === myName) {
            hasFinancialPermission = true
          }
        }

        if (!hasFinancialPermission) {
          return NextResponse.json(
            { error: 'Acesso restrito: Você não possui autorização financeira para este aluno. Solicite ao responsável financeiro titular para liberar o acesso no perfil.' },
            { status: 403 }
          )
        }
      }

      if (responsavelIdParam) {
        const ownMetaRespId = user?.user_metadata?.responsavel_id
        let isOwnResp = ownMetaRespId && String(ownMetaRespId).trim() === String(responsavelIdParam).trim()

        if (!isOwnResp && user?.email) {
          const { data: ownResp } = await supabase
            .from('responsaveis')
            .select('id')
            .eq('email', user.email)
            .maybeSingle()

          if (ownResp?.id && String(ownResp.id).trim() === String(responsavelIdParam).trim()) {
            isOwnResp = true
          }
        }

        if (!isOwnResp) {
          return NextResponse.json(
            { error: 'Acesso negado: Você não possui autorização para visualizar cobranças deste responsável.' },
            { status: 403 }
          )
        }
      }
    }
    // ── 1. Resolução por Aluno (reutilizando dados pré-carregados em paralelo) ──
    if (alunoIdParam) {
      const cleanAlunoId = String(alunoIdParam).trim()
      studentIds.add(cleanAlunoId)

      if (preloadedAluno?.matricula) {
        studentIds.add(String(preloadedAluno.matricula).trim())
      }

      if (preloadedLinks && preloadedLinks.length > 0) {
        for (const link of preloadedLinks) {
          if (link.responsavel_id) {
            guardianIds.add(String(link.responsavel_id).trim())
          }
        }
      }
    }

    // ── 2. Resolução do Responsável Logado ou Parametrizado ──────────────────
    let loggedRespId = responsavelIdParam

    if (!loggedRespId) {
      const metaRespId = user?.user_metadata?.responsavel_id
      if (metaRespId) {
        loggedRespId = String(metaRespId)
      }
    }

    if (!loggedRespId && !alunoIdParam) {
      if (user?.email) {
        const { data: resp } = await supabase
          .from('responsaveis')
          .select('id, dados')
          .eq('email', user.email)
          .maybeSingle()

        if (resp?.id) {
          loggedRespId = String(resp.id)
          const rCpf = resp.dados?.cpf || (resp as any).cpf
          if (rCpf) guardianTaxIds.add(String(rCpf))
        }
      }
    }

    if (loggedRespId) {
      guardianIds.add(String(loggedRespId).trim())

      // Se nenhum aluno específico foi solicitado, descobre todos os alunos do responsável
      if (!alunoIdParam) {
        const { data: links } = await supabase
          .from('aluno_responsavel')
          .select('aluno_id')
          .eq('responsavel_id', loggedRespId)

        if (links && links.length > 0) {
          const studentRefs = links.map((l) => String(l.aluno_id).trim()).filter(Boolean)
          for (const sId of studentRefs) studentIds.add(sId)

          // Inclui também outros responsáveis (cônjuges/pais) desses alunos
          const { data: coLinks } = await supabase
            .from('aluno_responsavel')
            .select('responsavel_id')
            .in('aluno_id', studentRefs)

          if (coLinks) {
            for (const cl of coLinks) {
              if (cl.responsavel_id) guardianIds.add(String(cl.responsavel_id).trim())
            }
          }
        }
      }
    }

    // ── 3. Enriquecer com CPFs dos responsáveis (tax_id no Isaac) ────────────
    if (guardianIds.size > 0) {
      const { data: respRecords } = await supabase
        .from('responsaveis')
        .select('id, dados')
        .in('id', Array.from(guardianIds))

      if (respRecords) {
        for (const r of respRecords) {
          const cpf = (r as any).cpf || r.dados?.cpf
          if (cpf) guardianTaxIds.add(cpf)
        }
      }
    }

    if (guardianIds.size === 0 && studentIds.size === 0) {
      return NextResponse.json(
        { error: 'Nenhum responsável ou aluno associado para consulta financeira.', notFound: true },
        { status: 404 }
      )
    }

    // ── 4. Consulta Ultrarrápida na Camada de Cache ───────────────────────────
    const { items: rawItems, fromCache, cacheAgeMs, totalInYear } = await getFilteredInstallments({
      ano,
      guardianIds: Array.from(guardianIds),
      studentIds: Array.from(studentIds),
      guardianTaxIds: Array.from(guardianTaxIds),
      forceRefresh,
    })

    // Se alunoIdParam foi especificado, restringe com precisão para o aluno desejado
    let allItems = rawItems
    if (alunoIdParam) {
      allItems = rawItems.filter((item) => {
        const itemStudentExtId = String(item.student?.external_id || '').trim()
        if (itemStudentExtId) {
          return studentIds.has(itemStudentExtId)
        }
        return guardianIds.has(String(item.guardian?.external_id || '').trim())
      })
    }

    // ── 5. Ordenação por status e vencimento ──────────────────────────────────
    const todayStr = getTodayDateStrBrasilia()
    const statusOrder: Record<string, number> = {
      OVERDUE: 0,
      OPEN: 1,
      PAID: 2,
      AGGLUTINATED: 3,
      RENEGOTIATED: 4,
      CANCELED: 5,
    }

    allItems.sort((a, b) => {
      const isAOverdue = isInstallmentOverdue(a, todayStr)
      const isBOverdue = isInstallmentOverdue(b, todayStr)
      const aKey = isAOverdue ? 'OVERDUE' : a.status
      const bKey = isBOverdue ? 'OVERDUE' : b.status
      const orderDiff = (statusOrder[aKey] ?? 9) - (statusOrder[bKey] ?? 9)
      if (orderDiff !== 0) return orderDiff
      return getEffectiveDueDate(a).localeCompare(getEffectiveDueDate(b))
    })

    // ── 6. Resumo financeiro ──────────────────────────────────────────────────
    const emAberto = allItems.filter((i) => i.status === 'OPEN' || i.status === 'OVERDUE')
    const vencidas = allItems.filter((i) => isInstallmentOverdue(i, todayStr))
    const pagas = allItems.filter((i) => i.status === 'PAID')

    const totalEmAberto = emAberto.reduce((s, i) => s + getEffectiveAmount(i), 0)
    const totalVencido = vencidas.reduce((s, i) => s + getEffectiveAmount(i), 0)
    const totalPago = pagas.reduce((s, i) => s + (i.paid_value || 0), 0)

    const proximoVencimento = allItems
      .filter((i) => i.status === 'OPEN' && getEffectiveDueDate(i) >= todayStr)
      .sort((a, b) => getEffectiveDueDate(a).localeCompare(getEffectiveDueDate(b)))[0]

    const summary = {
      totalEmAberto,
      totalEmAbertoFormatado: formatIsaacAmount(totalEmAberto),
      totalVencido,
      totalVencidoFormatado: formatIsaacAmount(totalVencido),
      totalPago,
      totalPagoFormatado: formatIsaacAmount(totalPago),
      quantidadeEmAberto: emAberto.length,
      quantidadeVencidas: vencidas.length,
      quantidadePagas: pagas.length,
      proximoVencimento: proximoVencimento
        ? {
            valor: formatIsaacAmount(getEffectiveAmount(proximoVencimento)),
            data: getEffectiveDueDate(proximoVencimento),
            descricao: proximoVencimento.description,
          }
        : null,
      isAdimplente: vencidas.length === 0,
    }

    // ── 7. DTO de resposta para o frontend ────────────────────────────────────
    const parcelas = allItems.map((item) => {
      const effectiveDueDate = getEffectiveDueDate(item)
      const isItemOverdue = isInstallmentOverdue(item, todayStr)
      const isDueToday = item.status === 'OPEN' && effectiveDueDate === todayStr
      return {
        id: item.id,
        descricao: item.description,
        tipo: item.type,
        status: isItemOverdue ? 'OVERDUE' : item.status,
        vencimento: effectiveDueDate,
        vencimentoOriginal: item.due_date || null,
        isDueToday,
        dataPagamento: item.paid_date || item.active_receivables?.[0]?.paid_date || null,
        competencia: item.competence_date,
        anoReferencia: item.reference_year,
        valorBase: item.base_amount,
        valorEfetivo: getEffectiveAmount(item),
        valorPago: item.paid_value,
        valorFormatado: formatIsaacAmount(getEffectiveAmount(item)),
        valorPagoFormatado: formatIsaacAmount(item.paid_value || 0),
        valorBaseFormatado: formatIsaacAmount(item.base_amount),
        descontos: item.discounts?.map((d) => ({
          valor: formatIsaacAmount(d.amount),
          descricao: d.description,
        })) || [],
        aluno: item.student?.name || '',
        alunoId: item.student?.external_id || '',
        responsavel: item.guardian?.name || '',
        multa: item.late_payment_fee_paid,
        juros: item.late_payment_interest_paid,
        multaFormatado: formatIsaacAmount(item.late_payment_fee_paid || 0),
        jurosFormatado: formatIsaacAmount(item.late_payment_interest_paid || 0),
        receivables: item.active_receivables,
        contractId: item.contract_id,
      }
    })

    const financialLinkGuardianId = preloadedLinks?.find((l: any) => l.resp_financeiro === true)?.responsavel_id

    return NextResponse.json({
      parcelas,
      summary,
      guardianId:
        loggedRespId ||
        (financialLinkGuardianId ? String(financialLinkGuardianId).trim() : null) ||
        Array.from(guardianIds)[0] ||
        null,
      alunoId: alunoIdParam || null,
      ano,
      meta: {
        fromCache,
        cacheAgeSeconds: Math.round(cacheAgeMs / 1000),
        totalInYear,
      },
    })
  } catch (err: any) {
    console.error('[isaac/parcelas] Erro:', err.message)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
