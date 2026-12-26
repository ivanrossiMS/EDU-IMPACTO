import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  decodeDataImageUri,
  fetchNormalizedQuestionFromSource,
} from '@/lib/impacto-play/questionMediaServer'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const source = searchParams.get('source') || ''
    const docId = searchParams.get('docId') || ''
    const extId = searchParams.get('extId') || ''
    const kind = searchParams.get('kind') || 'q'
    const idx = Number(searchParams.get('idx') || 0)

    if (!source || !docId || !extId || !Number.isInteger(idx) || idx < 0) {
      return NextResponse.json({ error: 'Parâmetros de imagem inválidos.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const norm = await fetchNormalizedQuestionFromSource(sb, { source, docId, extId })
    if (!norm) {
      return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
    }

    const rawUrl = kind === 'opt' ? norm.options[idx]?.imageUrl || '' : norm.questionImages[idx] || ''
    if (!rawUrl) {
      return NextResponse.json({ error: 'Imagem não encontrada.' }, { status: 404 })
    }

    if (rawUrl.startsWith('data:image/')) {
      const decoded = decodeDataImageUri(rawUrl)
      if (!decoded) {
        return NextResponse.json({ error: 'Imagem inválida.' }, { status: 400 })
      }
      return new NextResponse(new Uint8Array(decoded.buffer), {
        status: 200,
        headers: {
          'Content-Type': decoded.mimeType,
          'Cache-Control': 'private, max-age=3600',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }

    if (/^https?:\/\//i.test(rawUrl)) {
      return NextResponse.redirect(rawUrl)
    }

    return NextResponse.json({ error: 'Formato de imagem não suportado.' }, { status: 400 })
  } catch (err: any) {
    console.error('[impacto-play/questions/simulado-image GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar imagem.' }, { status: 500 })
  }
}
