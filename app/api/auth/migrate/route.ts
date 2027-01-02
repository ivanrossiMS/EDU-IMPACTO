import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function POST() {
  return NextResponse.json(
    { error: 'Endpoint de migração legado desativado por segurança.' },
    { status: 410 }
  )
}
