import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { runAtendimentoFollowupsAndReminders } from '@/lib/server/atendimento-ia/followupEngine'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function verifyCaller(request: Request): Promise<boolean> {
  const authHeader = request.headers.get('authorization')
  if (process.env.CRON_SECRET && authHeader === `Bearer ${process.env.CRON_SECRET}`) {
    return true
  }

  const host = request.headers.get('host') || ''
  if (process.env.NODE_ENV === 'development' && (host.includes('localhost') || host.includes('127.0.0.1'))) {
    return true
  }

  const { user, errorResponse } = await requireAuth(request)
  if (!errorResponse && user) {
    const supabase = getAdminClient()
    const { data: dbUser } = await supabase
      .from('system_users')
      .select('perfil, cargo, status')
      .or(`id.eq.${user.id},auth_id.eq.${user.id}`)
      .limit(1)
      .maybeSingle()

    if (dbUser && String(dbUser.status || 'ativo').toLowerCase() !== 'inativo') {
      const role = `${dbUser.perfil || ''} ${dbUser.cargo || ''}`.toLowerCase()
      if (['diretor', 'admin', 'master', 'coorden', 'secretar'].some((k) => role.includes(k))) {
        return true
      }
    }
  }
  return false
}

export async function GET(request: Request) {
  if (!(await verifyCaller(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const url = new URL(request.url)
  const dryRun = url.searchParams.get('dryRun') === 'true'
  const summary = await runAtendimentoFollowupsAndReminders({ dryRun })
  return NextResponse.json(summary)
}

export async function POST(request: Request) {
  if (!(await verifyCaller(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json().catch(() => ({}))
  const summary = await runAtendimentoFollowupsAndReminders({ dryRun: Boolean(body?.dryRun) })
  return NextResponse.json(summary)
}
