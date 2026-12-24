import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { searchParams } = new URL(request.url)
  const rawPath = String(searchParams.get('path') || '').trim()

  // Validação estrita contra path traversal e acesso fora da pasta de IRPF
  if (
    !rawPath ||
    !rawPath.startsWith('atendimento-ia/irpf/') ||
    rawPath.includes('..') ||
    !/^[a-zA-Z0-9/_.-]+\.pdf$/i.test(rawPath)
  ) {
    return NextResponse.json({ error: 'Caminho de declaração inválido.' }, { status: 400 })
  }

  const supabase = getAdminClient()
  const { data, error } = await supabase.storage.from('simulados-arquivos').download(rawPath)
  if (error || !data) {
    return NextResponse.json({ error: 'Arquivo PDF da declaração não encontrado.' }, { status: 404 })
  }

  const arrayBuffer = await data.arrayBuffer()
  const filename = rawPath.split('/').pop() || 'Declaracao_IRPF.pdf'

  return new NextResponse(arrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'private, max-age=300',
    },
  })
}
