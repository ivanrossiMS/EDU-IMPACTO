import path from 'path'
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

export async function GET(req: NextRequest) {
  const { errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  const rawName = req.nextUrl.searchParams.get('name') || ''
  const baseName = path.basename(rawName).trim()
  if (
    !baseName ||
    baseName.includes('..') ||
    baseName.includes('/') ||
    baseName.includes('\\') ||
    baseName === 'margins_config.json' ||
    baseName === '.emptyFolderPlaceholder'
  ) {
    return NextResponse.json({ error: 'Arquivo inválido' }, { status: 400 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  try {
    const { data, error } = await supabase.storage
      .from('documentos')
      .download(`timbrados/${baseName}`)

    if (error || !data) {
      return NextResponse.json({ error: error?.message || 'Timbrado não encontrado' }, { status: 404 })
    }

    const ext = path.extname(baseName).toLowerCase()
    const contentType = data.type || MIME_BY_EXT[ext] || 'application/octet-stream'
    const arrayBuffer = await data.arrayBuffer()

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=3600',
      },
    })
  } catch (error: any) {
    console.error('[API Documentos Midia GET]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { errorResponse } = await requireStaff(req)
  if (errorResponse) return errorResponse

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  try {
    const formData = await req.formData()
    const action = formData.get('action')

    if (action === 'list') {
      const { data, error } = await supabase.storage.from('documentos').list('timbrados')
      if (error) throw error
      
      const list = []
      let margins: Record<string, { top: number, bottom: number, left: number, right: number }> = {}

      for (const file of data || []) {
        if (file.name === 'margins_config.json') {
          try {
            const { data: fileBlob } = await supabase.storage.from('documentos').download('timbrados/margins_config.json')
            if (fileBlob) {
              const text = await fileBlob.text()
              margins = JSON.parse(text)
            }
          } catch (e) {
            console.error('Erro ao ler margins_config.json:', e)
          }
        } else if (file.name !== '.emptyFolderPlaceholder') {
          const { data: pubUrl } = supabase.storage.from('documentos').getPublicUrl(`timbrados/${file.name}`)
          list.push({ name: file.name, url: pubUrl.publicUrl })
        }
      }
      return NextResponse.json({ success: true, list, margins })
    }

    if (action === 'save_margins') {
      const marginsJson = formData.get('margins') as string
      if (!marginsJson) throw new Error('Margens não fornecidas')
      
      const buffer = Buffer.from(marginsJson, 'utf-8')
      const { error } = await supabase.storage.from('documentos').upload('timbrados/margins_config.json', buffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      })
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    if (action === 'delete') {
      const rawFileName = String(formData.get('fileName') || '')
      const safeFileName = path.basename(rawFileName).replace(/[^a-zA-Z0-9._-]/g, '_')
      if (!safeFileName) throw new Error('Nome de arquivo inválido')
      const { error } = await supabase.storage.from('documentos').remove([`timbrados/${safeFileName}`])
      if (error) throw error
      return NextResponse.json({ success: true })
    }
    
    if (action === 'upload') {
      const file = formData.get('file') as File
      if (!file) throw new Error('Nenhum arquivo enviado')
      
      const safeBaseName = path.basename(file.name).replace(/[^a-zA-Z0-9.-]/g, '_')
      const fileName = `${Date.now()}_${safeBaseName}`
      
      const buffer = Buffer.from(await file.arrayBuffer())
      const { error } = await supabase.storage.from('documentos').upload(`timbrados/${fileName}`, buffer, {
        contentType: file.type,
        cacheControl: '3600',
        upsert: false
      })
      if (error) throw error
      
      return NextResponse.json({ success: true, fileName })
    }

    if (action === 'upload_temp_pdf') {
      const file = formData.get('file') as File
      if (!file) throw new Error('Nenhum PDF enviado')
      if (file.size > 15 * 1024 * 1024) {
        return NextResponse.json({ error: 'Arquivo excede o limite de 15 MB' }, { status: 400 })
      }

      const rawBase = path.basename(file.name || 'documento.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')
      const safeBaseName = rawBase.toLowerCase().endsWith('.pdf') ? rawBase : `${rawBase}.pdf`
      const objectPath = `temp_pdfs/${Date.now()}_${safeBaseName}`

      const buffer = Buffer.from(await file.arrayBuffer())
      const { error: uploadError } = await supabase.storage.from('documentos').upload(objectPath, buffer, {
        contentType: 'application/pdf',
        cacheControl: '300',
        upsert: false,
      })
      if (uploadError) throw uploadError

      const { data: signedData, error: signedError } = await supabase.storage
        .from('documentos')
        .createSignedUrl(objectPath, 300, { download: safeBaseName })

      if (signedError || !signedData?.signedUrl) {
        throw signedError || new Error('Falha ao gerar link temporário do PDF')
      }

      return NextResponse.json({ success: true, url: signedData.signedUrl, fileName: safeBaseName })
    }

    return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
  } catch (error: any) {
    console.error('[API Documentos Midia]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
