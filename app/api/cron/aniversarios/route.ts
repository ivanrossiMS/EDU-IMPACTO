import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { requireAuth } from '@/lib/server/authGuard'
import { getCampoGrandeDateStr } from '@/lib/server/calendarReminders'
import { runBirthdayAnnouncementsForDate } from '@/lib/server/aniversarioHelper'
import { timingSafeTokenEqual } from '@/lib/server/postgrestSanitize'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function verifyCallerAuth(request: Request): Promise<{ authorized: boolean; reason?: string; userId?: string }> {
  const authHeader = request.headers.get('authorization') || ''
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
  if (process.env.CRON_SECRET && timingSafeTokenEqual(bearer, process.env.CRON_SECRET)) {
    return { authorized: true }
  }

  const host = request.headers.get('host') || ''
  if (process.env.NODE_ENV === 'development' && (host.includes('localhost') || host.includes('127.0.0.1'))) {
    return { authorized: true }
  }

  const { user, errorResponse } = await requireAuth(request)
  if (!errorResponse && user) {
    const supabase = getAdminClient()
    const conds: string[] = []
    if (user.id) conds.push(`id.eq.${user.id}`, `auth_id.eq.${user.id}`)
    if (user.email) conds.push(`email.ilike.${user.email.trim()}`)
    const { data: dbUser } = await supabase
      .from('system_users')
      .select('perfil, cargo, status')
      .or(conds.join(','))
      .limit(1)
      .maybeSingle()

    if (dbUser && String(dbUser.status || 'ativo').toLowerCase() !== 'inativo') {
      const ALLOWED_ROLES = [
        'Master',
        'Direção',
        'Diretor Geral',
        'Administrador',
        'Administrador Master',
        'Admin',
        'Secretaria',
        'Coordenação',
      ]
      const perfil = dbUser.perfil || ''
      const cargo = dbUser.cargo || ''

      if (ALLOWED_ROLES.some(r => perfil.includes(r) || cargo.includes(r))) {
        return { authorized: true, userId: user.id }
      }
    }
  }

  return { authorized: false, reason: 'Unauthorized: Requer token de cron ou perfil administrativo.' }
}

export async function GET(request: Request) {
  const auth = await verifyCallerAuth(request)
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 })
  }

  const url = new URL(request.url)
  const dryRun = url.searchParams.get('dryRun') === 'true' || url.searchParams.get('dry_run') === 'true'
  const customDate = url.searchParams.get('date') || url.searchParams.get('data')
  const targetDate = customDate || getCampoGrandeDateStr()

  try {
    const summary = await runBirthdayAnnouncementsForDate({
      targetDate,
      dryRun,
      source: 'cron_aniversarios',
      senderUserId: auth.userId,
    })
    return NextResponse.json(summary)
  } catch (err: any) {
    console.error('[Cron Aniversários GET Error]:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao processar cron de aniversários.' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const auth = await verifyCallerAuth(request)
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 })
  }

  let body: any = {}
  try {
    body = await request.json().catch(() => ({}))
  } catch {}

  const url = new URL(request.url)
  const dryRun = Boolean(
    body?.dryRun || url.searchParams.get('dryRun') === 'true' || url.searchParams.get('dry_run') === 'true'
  )
  const targetDate =
    body?.targetDate ||
    body?.date ||
    body?.data ||
    url.searchParams.get('date') ||
    url.searchParams.get('data') ||
    getCampoGrandeDateStr()

  try {
    const summary = await runBirthdayAnnouncementsForDate({
      targetDate,
      dryRun,
      source: 'cron_aniversarios_post',
      senderUserId: auth.userId,
    })
    return NextResponse.json(summary)
  } catch (err: any) {
    console.error('[Cron Aniversários POST Error]:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao processar cron de aniversários.' },
      { status: 500 }
    )
  }
}
