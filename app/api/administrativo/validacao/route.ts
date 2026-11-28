import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { extractClientIp } from '@/lib/contracts/cryptoSignature'
import {
  loadAllValidationData,
  matchItemSearchQuery,
  smartVerifyInput,
} from '@/lib/server/adminValidationEngine'
import {
  generateReceiptValidationHash,
  maskReceiptDocument,
  normalizePaymentDateIso,
} from '@/lib/server/reciboValidation'

export const dynamic = 'force-dynamic'

async function registerAuditQuery(params: {
  codigo: string
  verdict: string
  mensagem: string
  userId?: string | null
  userName?: string | null
  ip: string
}) {
  try {
    const supabase = getAdminClient()
    await supabase.from('logs_auditoria').insert({
      tabela_nome: 'validacao_administrativa',
      registro_id: params.codigo.slice(0, 120),
      acao: 'VALIDAR_DOCUMENTO',
      dados_novos: {
        codigo: params.codigo,
        verdict: params.verdict,
        mensagem: params.mensagem,
        usuario: params.userName || 'Equipe',
        ip: params.ip,
      },
      usuario_id: params.userId || null,
      data_hora: new Date().toISOString(),
    })
  } catch {
    // Registro de log é não-bloqueante
  }
}

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(req.url)
    const mode = searchParams.get('mode') || 'overview'

    if (mode === 'verify') {
      const q = (searchParams.get('q') || '').trim()
      if (!q) {
        return NextResponse.json(
          { error: 'Informe um código, hash SHA-256, URL de QR Code, token ou linha digitável.' },
          { status: 400 }
        )
      }

      const result = await smartVerifyInput(q)
      const ip = extractClientIp(req.headers)
      const userName = user?.user_metadata?.nome || user?.email || 'Equipe'

      const topVerdict =
        result.boletoAnalysis
          ? result.boletoAnalysis.valido
            ? 'autentico'
            : 'inconsistente'
          : result.matches[0]?.verdict || 'nao_encontrado'

      await registerAuditQuery({
        codigo: result.queryNormalized || q,
        verdict: topVerdict,
        mensagem:
          result.matches.length > 0
            ? `${result.matches.length} registro(s) localizado(s) (${result.detectedKind})`
            : result.boletoAnalysis
            ? `Boleto analisado (${result.boletoAnalysis.bancoNome})`
            : 'Nenhum registro localizado',
        userId: user?.id,
        userName,
        ip,
      })

      return NextResponse.json(result)
    }

    // Modo 'overview' ou 'list'
    const modulo = searchParams.get('modulo') || 'todos'
    const statusFilter = searchParams.get('status') || 'todos'
    const search = (searchParams.get('search') || '').trim().toLowerCase()
    const dateFrom = searchParams.get('date_from') || ''
    const dateTo = searchParams.get('date_to') || ''
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(100, Math.max(5, parseInt(searchParams.get('limit') || '25', 10) || 25))

    const { items, stats, recentLogs } = await loadAllValidationData()

    let filtered = items
    if (modulo && modulo !== 'todos') {
      filtered = filtered.filter((i) => i.modulo === modulo)
    }
    if (statusFilter && statusFilter !== 'todos') {
      if (statusFilter === 'alertas') {
        filtered = filtered.filter((i) =>
          ['cancelado', 'estornado', 'substituido', 'inconsistente', 'adulterado'].includes(i.verdict)
        )
      } else {
        filtered = filtered.filter((i) => i.verdict === statusFilter)
      }
    }
    if (dateFrom) {
      filtered = filtered.filter((i) => i.dataEmissao && i.dataEmissao.slice(0, 10) >= dateFrom)
    }
    if (dateTo) {
      filtered = filtered.filter((i) => i.dataEmissao && i.dataEmissao.slice(0, 10) <= dateTo)
    }
    if (search) {
      filtered = filtered.filter((i) => matchItemSearchQuery(i, search))
    }

    const total = filtered.length
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const safePage = Math.min(page, totalPages)
    const offset = (safePage - 1) * limit
    const paginated = filtered.slice(offset, offset + limit)

    return NextResponse.json({
      items: paginated,
      total,
      page: safePage,
      limit,
      totalPages,
      stats,
      recentLogs,
    })
  } catch (err: any) {
    console.error('[GET /api/administrativo/validacao]', err)
    return NextResponse.json({ error: err.message || 'Erro interno na central de validação' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  try {
    const body = await req.json()
    const action = String(body?.action || '').trim()
    const ip = extractClientIp(req.headers)
    const userName = user?.user_metadata?.nome || user?.email || 'Equipe'

    if (action === 'verify_file_hash') {
      const hash = String(body?.hash || '').trim().toUpperCase()
      const fileName = String(body?.fileName || 'arquivo')
      if (!hash || hash.length < 16) {
        return NextResponse.json({ error: 'Hash SHA-256 inválido.' }, { status: 400 })
      }

      const { items } = await loadAllValidationData()
      const matches = items.filter((item) => {
        if (item.hashPrincipal && item.hashPrincipal.toUpperCase() === hash) return true
        return item.hashesExtras.some((h) => h.value.toUpperCase() === hash)
      })

      await registerAuditQuery({
        codigo: hash.slice(0, 32),
        verdict: matches.length > 0 ? 'autentico' : 'nao_encontrado',
        mensagem:
          matches.length > 0
            ? `Arquivo "${fileName}" validado por SHA-256 (${matches.length} correspondência(s))`
            : `Arquivo "${fileName}" não encontrado na custódia SHA-256`,
        userId: user?.id,
        userName,
        ip,
      })

      return NextResponse.json({
        hashChecked: hash,
        fileName,
        matches,
        autentico: matches.length > 0,
      })
    }

    if (action === 'audit_batch') {
      const { items, stats } = await loadAllValidationData()
      const inconsistentes = items.filter((i) =>
        ['inconsistente', 'adulterado'].includes(i.verdict)
      )
      const canceladosEstornados = items.filter((i) =>
        ['cancelado', 'estornado', 'substituido'].includes(i.verdict)
      )

      await registerAuditQuery({
        codigo: 'AUDITORIA-LOTE',
        verdict: inconsistentes.length === 0 ? 'autentico' : 'inconsistente',
        mensagem: `Varredura completa em ${items.length} registros: ${inconsistentes.length} inconsistência(s), ${canceladosEstornados.length} cancelado(s)/estornado(s).`,
        userId: user?.id,
        userName,
        ip,
      })

      return NextResponse.json({
        checkedAt: new Date().toISOString(),
        stats,
        inconsistentes,
        canceladosEstornadosCount: canceladosEstornados.length,
      })
    }

    if (action === 'backfill_recibos') {
      const supabase = getAdminClient()
      const baseUrl =
        process.env.NEXT_PUBLIC_APP_URL ||
        req.headers.get('origin') ||
        'https://www.impacto-edu.net'

      const [{ data: existentes, error: existErr }, { data: titulos, error: titulosErr }] =
        await Promise.all([
          supabase.from('financial_receipts').select('baixa_id'),
          supabase
            .from('titulos')
            .select('id, aluno, aluno_id, responsavel, descricao, valor, pagamento, metodo, parcela, turma, evento_descricao, dados')
            .or('status.eq.pago,status.eq.Pago,status.eq.PAGO,status.eq.liquidado')
            .order('pagamento', { ascending: true }),
        ])

      if (existErr) {
        return NextResponse.json({ error: existErr.message }, { status: 500 })
      }
      if (titulosErr) {
        return NextResponse.json({ error: titulosErr.message }, { status: 500 })
      }

      const existentesSet = new Set((existentes || []).map((r: any) => String(r.baixa_id || '')))
      const candidatos = (titulos || []).filter((t: any) => !existentesSet.has(String(t.id)))

      if (candidatos.length === 0) {
        return NextResponse.json({
          ok: true,
          created: 0,
          skipped: existentesSet.size,
          message: 'Todos os títulos pagos já possuem recibo oficial emitido.',
        })
      }

      const { count: countAtual } = await supabase
        .from('financial_receipts')
        .select('id', { count: 'exact', head: true })

      let seqOffset = countAtual || 0
      const year = new Date().getFullYear()
      let created = 0
      let errors = 0

      for (const titulo of candidatos as any[]) {
        try {
          seqOffset++
          const receiptNumber = `REC-${year}-${String(seqOffset).padStart(5, '0')}`
          const token = randomUUID()
          const paymentDate = normalizePaymentDateIso(titulo.pagamento) || new Date().toISOString().slice(0, 10)
          const paidAmount = Number(titulo.valor) || 0
          const publicUrl = `${baseUrl.replace(/\/$/, '')}/recibo/validar/${token}`

          const { data: inserted, error: insertErr } = await supabase
            .from('financial_receipts')
            .insert({
              receipt_number: receiptNumber,
              receipt_version: 1,
              receipt_status: 'valido',
              validation_token: token,
              validation_hash: 'pending',
              public_validation_url: publicUrl,
              baixa_id: String(titulo.id),
              event_id: titulo.dados?.eventoId || '',
              aluno_id: titulo.aluno_id || titulo.dados?.alunoId || '',
              unidade_id: '',
              caixa_id: titulo.dados?.caixaId || '',
              payment_date: paymentDate,
              original_amount: paidAmount,
              discount_amount: 0,
              interest_amount: 0,
              penalty_amount: 0,
              paid_amount: paidAmount,
              payment_method: titulo.metodo || '',
              payer_name: titulo.responsavel || '',
              payer_document: maskReceiptDocument(titulo.dados?.cpfResponsavel || ''),
              aluno_nome: titulo.aluno || '',
              aluno_turma: titulo.turma || titulo.parcela || '',
              responsavel_nome: titulo.responsavel || '',
              unidade_nome: titulo.dados?.unidadeEmpresa || '',
              event_description: titulo.evento_descricao || titulo.descricao || '',
              notes: 'Gerado via backfill administrativo da Central de Validação',
              is_active: true,
              created_by: userName,
            })
            .select('id')
            .single()

          if (insertErr || !inserted) {
            errors++
            seqOffset--
            continue
          }

          const hash = generateReceiptValidationHash({
            id: inserted.id,
            validation_token: token,
            baixa_id: String(titulo.id),
            paid_amount: paidAmount,
            payment_date: paymentDate,
          })

          await supabase
            .from('financial_receipts')
            .update({ validation_hash: hash })
            .eq('id', inserted.id)

          created++
        } catch {
          errors++
        }
      }

      await registerAuditQuery({
        codigo: 'BACKFILL-RECIBOS',
        verdict: errors === 0 ? 'autentico' : 'inconsistente',
        mensagem: `Backfill de recibos concluído: ${created} criado(s), ${errors} erro(s).`,
        userId: user?.id,
        userName,
        ip,
      })

      return NextResponse.json({
        ok: true,
        created,
        errors,
        skipped: existentesSet.size,
        message: `${created} recibo(s) oficial(is) gerado(s) com token e hash SHA-256.`,
      })
    }

    return NextResponse.json({ error: 'Ação não reconhecida.' }, { status: 400 })
  } catch (err: any) {
    console.error('[POST /api/administrativo/validacao]', err)
    return NextResponse.json({ error: err.message || 'Erro interno' }, { status: 500 })
  }
}
