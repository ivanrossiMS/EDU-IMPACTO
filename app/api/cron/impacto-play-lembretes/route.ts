/**
 * app/api/cron/impacto-play-lembretes/route.ts
 *
 * Robô diário de lembretes do Impacto Play (missões prontas para resgate e ofensiva em risco).
 * Executa diariamente às 22:00 UTC (18:00 MS / 19:00 Brasília), respeitando Quiet Hours,
 * configurações administrativas, pausa global e preferências individuais de opt-out.
 */

import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { requireAuth } from '@/lib/server/authGuard'
import { runImpactoPlayDailyReminders } from '@/lib/impacto-play/pushEngine'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function verifyCallerAuth(request: Request): Promise<{ authorized: boolean; reason?: string }> {
  const authHeader = request.headers.get('authorization')
  if (process.env.CRON_SECRET && authHeader === `Bearer ${process.env.CRON_SECRET}`) {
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
        'Coordenação',
      ]
      const perfil = dbUser.perfil || ''
      const cargo = dbUser.cargo || ''
      if (ALLOWED_ROLES.some(r => perfil.includes(r) || cargo.includes(r))) {
        return { authorized: true }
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
  const ignoreQuietHours = url.searchParams.get('ignoreQuietHours') === 'true'

  try {
    const summary = await runImpactoPlayDailyReminders({ dryRun, ignoreQuietHours })
    return NextResponse.json(summary)
  } catch (err: any) {
    console.error('[Cron Impacto Play Lembretes GET Error]:', err)
    return NextResponse.json({ error: err?.message || 'Erro ao executar lembretes.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const auth = await verifyCallerAuth(request)
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json().catch(() => ({}))
  const url = new URL(request.url)
  const dryRun = Boolean(body?.dryRun || url.searchParams.get('dryRun') === 'true' || url.searchParams.get('dry_run') === 'true')
  const ignoreQuietHours = Boolean(body?.ignoreQuietHours || url.searchParams.get('ignoreQuietHours') === 'true')

  try {
    const summary = await runImpactoPlayDailyReminders({ dryRun, ignoreQuietHours })
    return NextResponse.json(summary)
  } catch (err: any) {
    console.error('[Cron Impacto Play Lembretes POST Error]:', err)
    return NextResponse.json({ error: err?.message || 'Erro ao executar lembretes.' }, { status: 500 })
  }
}
