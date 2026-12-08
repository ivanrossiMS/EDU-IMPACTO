import { NextResponse } from 'next/server'
import { resolveUserRole, getAuthorizedAlunoIdsForUser } from '@/lib/server/authGuard'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import { isValidStudentPhoto } from '@/lib/utils'
import { getServerPhotoCache, setServerPhotoCache } from '@/lib/server/studentPhotoServerCache'

export const dynamic = 'force-dynamic'

async function getPhotosForIds(ids: string[]) {
  const cleanIds = Array.from(
    new Set(
      ids
        .map(id => String(id || '').trim().replace(/^a_?/, '').replace(/^_*(ALU)?/, ''))
        .filter(id => /^[a-zA-Z0-9_-]{1,64}$/.test(id))
    )
  )

  if (cleanIds.length === 0) {
    return {}
  }

  // Limite razoável para evitar abuso (máximo 100 alunos por requisição)
  const queryIds = cleanIds.slice(0, 100)
  const now = Date.now()
  const result: Record<string, string | null> = {}
  const missingIds: string[] = []

  for (const id of queryIds) {
    const cached = getServerPhotoCache(id)
    if (cached && cached.expires > now) {
      result[id] = cached.photo
      result[`a_${id}`] = cached.photo
      result[`ALU_${id}`] = cached.photo
    } else {
      missingIds.push(id)
    }
  }

  if (missingIds.length === 0) {
    return result
  }

  const { data, error } = await supabase
    .from('alunos')
    .select('id, matricula, foto, foto_url, dados_foto:dados->>foto, dados_avatar:dados->>avatarUrl, dados_foto_url:dados->>fotoUrl')
    .or(`id.in.(${missingIds.join(',')}),matricula.in.(${missingIds.join(',')})`)

  if (error) {
    console.error('[API alunos/fotos] Erro ao buscar fotos dos alunos:', error)
    return result
  }

  const foundSet = new Set<string>()

  for (const s of (data || []) as any[]) {
    const rawFoto = s.foto || s.foto_url || s.dados_foto || s.dados_avatar || s.dados_foto_url || null
    const validFoto = isValidStudentPhoto(rawFoto) ? rawFoto : null
    
    // Indexa pelo ID original e por variantes de formatação
    if (s.id) {
      const sId = String(s.id).trim()
      foundSet.add(sId)
      setServerPhotoCache(sId, validFoto)
      result[sId] = validFoto
      result[`a_${sId}`] = validFoto
      result[`ALU_${sId}`] = validFoto
    }
    if (s.matricula) {
      const sMat = String(s.matricula).trim()
      foundSet.add(sMat)
      setServerPhotoCache(sMat, validFoto)
      result[sMat] = validFoto
    }
  }

  // Cache negative lookups por 2 minutos para evitar consultas repetidas para alunos sem foto
  for (const id of missingIds) {
    if (!foundSet.has(id)) {
      setServerPhotoCache(id, null, 120_000)
      result[id] = null
    }
  }

  return result
}

export async function GET(req: Request) {
  try {
    const { user, isStaff, errorResponse } = await resolveUserRole(req)
    if (errorResponse || !user) return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })

    const url = new URL(req.url)
    const idsParam = url.searchParams.get('ids') || ''
    let ids = idsParam.split(',').map(s => s.trim()).filter(Boolean)

    if (!isStaff) {
      const allowedIds = await getAuthorizedAlunoIdsForUser(user)
      ids = ids.filter(rawId => {
        const clean = rawId.replace(/^a_?/, '').replace(/^_*(ALU)?/, '')
        return allowedIds.has(rawId) || allowedIds.has(clean)
      })
    }

    const photos = await getPhotosForIds(ids)
    return NextResponse.json({ photos })
  } catch (err: any) {
    console.error('[API alunos/fotos] Exception:', err)
    return NextResponse.json({ error: err?.message || 'Erro interno' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const { user, isStaff, errorResponse } = await resolveUserRole(req)
    if (errorResponse || !user) return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })

    const body = await req.json().catch(() => ({}))
    let ids = Array.isArray(body?.ids) ? body.ids.map((s: any) => String(s || '').trim()).filter(Boolean) : []

    if (!isStaff) {
      const allowedIds = await getAuthorizedAlunoIdsForUser(user)
      ids = ids.filter((rawId: string) => {
        const clean = rawId.replace(/^a_?/, '').replace(/^_*(ALU)?/, '')
        return allowedIds.has(rawId) || allowedIds.has(clean)
      })
    }

    const photos = await getPhotosForIds(ids)
    return NextResponse.json({ photos })
  } catch (err: any) {
    console.error('[API alunos/fotos] Exception:', err)
    return NextResponse.json({ error: err?.message || 'Erro interno' }, { status: 500 })
  }
}
