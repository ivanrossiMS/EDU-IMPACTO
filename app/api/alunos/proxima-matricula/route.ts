import { NextResponse } from 'next/server'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import { requireStaff } from '@/lib/server/authGuard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { user, errorResponse } = await requireStaff(request)
    if (errorResponse) return errorResponse

    // Busca paginada leve para determinar o próximo código/matrícula sequencial sem teto de 1.000 linhas do PostgREST
    const PAGE_SIZE = 1000
    let from = 0
    let maxId = 0

    while (true) {
      const { data, error } = await supabase
        .from('alunos')
        .select('id, matricula')
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1)

      if (error) {
        console.error('[API alunos/proxima-matricula] Error:', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      const batch = data || []
      for (const a of batch) {
        const candidates = [
          String(a.matricula || '').trim(),
          String(a.id || '').trim()
        ]
        for (const raw of candidates) {
          if (/^\d{1,7}$/.test(raw)) {
            const num = parseInt(raw, 10)
            if (num > maxId && num < 1000000) {
              maxId = num
            }
          }
        }
      }

      if (batch.length < PAGE_SIZE) break
      from += PAGE_SIZE
    }

    const proximaMatricula = maxId > 0 ? String(maxId + 1) : '1001'

    return NextResponse.json({
      success: true,
      maxId,
      proximaMatricula,
      codigo: proximaMatricula
    })
  } catch (e: any) {
    console.error('[API alunos/proxima-matricula] Unhandled error:', e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
