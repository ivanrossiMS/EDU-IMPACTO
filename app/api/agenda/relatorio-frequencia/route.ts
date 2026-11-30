import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { supabaseServer } from '@/lib/supabaseServer'
import { SCHOOL_TIMEZONE } from '@/lib/autorizacoes/saidaSozinhoUtils'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 30

type SysUserRow = {
  id: string
  nome: string
  cargo?: string | null
  perfil?: string | null
  auth_id?: string | null
  status?: string | null
  dados?: any
}

function normalizeName(str?: string | null): string {
  return String(str || '')
    .replace(/\u00a0/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function cleanDisplayName(str?: string | null): string {
  return String(str || '')
    .replace(/\u00a0/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function cleanAuthorId(id?: string | null): string {
  return String(id || '').replace(/^f_?/i, '').trim().toLowerCase()
}

function getSchoolDateParts(rawDateStr: string): { year: number; month: number; day: number; horario: string; iso: string } | null {
  const dateObj = new Date(rawDateStr)
  if (isNaN(dateObj.getTime())) return null

  const partsFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(partsFmt.formatToParts(dateObj).map(p => [p.type, p.value]))
  const year = parseInt(parts.year, 10)
  const month = parseInt(parts.month, 10)
  const day = parseInt(parts.day, 10)
  const hour = parts.hour === '24' ? '00' : parts.hour
  const minute = parts.minute
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null

  return {
    year,
    month,
    day,
    horario: `${hour}:${minute}`,
    iso: dateObj.toISOString(),
  }
}

function isRelatorio(row: any): boolean {
  const id = String(row.id || '')
  const isRelFreq =
    id.startsWith('AD-COM-FREQ-') ||
    row.isRelatorioFrequencia === true ||
    row.isRelatorioFrequencia === 'true' ||
    row.dados?.isRelatorioFrequencia === true ||
    row.dados?.isRelatorioFrequencia === 'true'
  if (isRelFreq) return false

  if (id.startsWith('AD-COM-REL-')) return true
  const dados = row.dados || {}
  const tipo = row.tipo ?? dados.tipo
  if (tipo === 'relatorio') return true
  if (row.tipoRelatorio || dados.tipoRelatorio) return true
  const anexos = Array.isArray(row.anexos) ? row.anexos : (Array.isArray(dados.anexos) ? dados.anexos : [])
  const hasRelAnexo = anexos.some((a: any) => {
    if (typeof a === 'string') {
      return a.startsWith('Relatório:') || a.startsWith('Relatório Personalizado:') || a.endsWith('|report-payload')
    }
    return (
      a?.mimeType === 'report-payload' ||
      (a?.nome && (a.nome.startsWith('Relatório:') || a.nome.startsWith('Relatório Personalizado:')))
    )
  })
  return hasRelAnexo
}

async function fetchAllPages<T = any>(
  buildPageQuery: (from: number, to: number) => any,
  pageSize = 1000
): Promise<{ data: T[]; error: any }> {
  const allRows: T[] = []
  let from = 0
  while (true) {
    const to = from + pageSize - 1
    const { data, error } = await buildPageQuery(from, to)
    if (error) {
      return { data: allRows, error }
    }
    const batch = (data || []) as T[]
    allRows.push(...batch)
    if (batch.length < pageSize) break
    from += pageSize
  }
  return { data: allRows, error: null }
}

function sanitizeAnexosForSummary(anexos: any[]): any[] {
  if (!Array.isArray(anexos)) return []
  return anexos.map(a => {
    if (typeof a === 'string') {
      if (a.includes('|payload:') || a.includes('data:image')) {
        const parts = a.split('|')
        return parts.slice(0, 2).join('|').slice(0, 200)
      }
      return a
    }
    if (a && typeof a === 'object') {
      const { payload, base64, ...rest } = a
      if (typeof rest.url === 'string' && rest.url.startsWith('data:')) {
        rest.url = ''
      }
      return rest
    }
    return a
  })
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const nowParts = getSchoolDateParts(new Date().toISOString())

    const mesParam = searchParams.get('mes') || searchParams.get('month')
    const anoParam = searchParams.get('ano') || searchParams.get('year')
    const autorParam = cleanDisplayName(searchParams.get('autor') || '')
    const autorIdParam = (searchParams.get('autor_id') || '').trim()
    const tipoFiltro = searchParams.get('tipo') || 'todos'
    const anexoFiltro = searchParams.get('anexo') || 'todos'

    const mes = mesParam ? parseInt(mesParam, 10) : (nowParts?.month || (new Date().getMonth() + 1))
    const ano = anoParam ? parseInt(anoParam, 10) : (nowParts?.year || new Date().getFullYear())

    if (isNaN(mes) || mes < 1 || mes > 12 || isNaN(ano) || ano < 2000 || ano > 2100) {
      return NextResponse.json({ error: 'Parâmetros de data inválidos.' }, { status: 400 })
    }

    const daysInMonth = new Date(Date.UTC(ano, mes, 0)).getUTCDate()

    // Margem de segurança de 48h antes e depois para cobrir diferenças entre UTC, America/Campo_Grande (UTC-4) e created_at vs data
    const startRange = new Date(Date.UTC(ano, mes - 1, 1, 0, 0, 0))
    startRange.setUTCDate(startRange.getUTCDate() - 2)
    const endRange = new Date(Date.UTC(ano, mes, 0, 23, 59, 59))
    endRange.setUTCDate(endRange.getUTCDate() + 2)
    const startIso = startRange.toISOString()
    const endIso = endRange.toISOString()

    const supabase = supabaseServer

    // Carregar usuários do sistema + comunicados (sem blobs TOAST de AD-COM-REL-COLAB-%) + momentos em paralelo
    const [sysUsersRes, colabRelRes, otherComsRes, momsRes] = await Promise.all([
      supabase
        .from('system_users')
        .select('id, nome, cargo, perfil, auth_id, status, dados'),
      fetchAllPages((from, to) =>
        supabase
          .from('comunicados')
          .select(
            'id, titulo, texto, autor, data, created_at, destino, ' +
            'dados->>autorId, dados->>autorCargo, dados->>autorFoto, dados->>status, ' +
            'dados->>tipo, dados->>tipoRelatorio, dados->>isRelatorioFrequencia, dados->>dataEnvio, ' +
            'dados->turmas, dados->grupos, dados->stuIds'
          )
          .like('id', 'AD-COM-REL-COLAB-%')
          .or(`and(data.gte.${startIso},data.lte.${endIso}),and(created_at.gte.${startIso},created_at.lte.${endIso})`)
          .range(from, to)
      ),
      fetchAllPages((from, to) =>
        supabase
          .from('comunicados')
          .select(
            'id, titulo, texto, autor, data, created_at, destino, ' +
            'dados->>autorId, dados->>autorCargo, dados->>autorFoto, dados->>status, ' +
            'dados->>tipo, dados->>tipoRelatorio, dados->>isRelatorioFrequencia, dados->>dataEnvio, ' +
            'dados->turmas, dados->grupos, dados->anexos, dados->enquete, dados->autorizacao, dados->cobranca, dados->cobrancas'
          )
          .not('id', 'like', 'AD-COM-REL-STU-%')
          .not('id', 'like', 'AD-COM-REL-COLAB-%')
          .or(`and(data.gte.${startIso},data.lte.${endIso}),and(created_at.gte.${startIso},created_at.lte.${endIso})`)
          .range(from, to)
      ),
      fetchAllPages((from, to) =>
        supabase
          .from('momentos')
          .select('id, created_at, dados')
          .gte('created_at', startIso)
          .lte('created_at', endIso)
          .range(from, to)
      ),
    ])

    if (sysUsersRes.error) {
      console.error('[relatorio-frequencia] Erro ao buscar system_users:', sysUsersRes.error)
    }
    if (colabRelRes.error) {
      console.error('[relatorio-frequencia] Erro ao buscar relatórios COLAB:', colabRelRes.error)
    }
    if (otherComsRes.error) {
      console.error('[relatorio-frequencia] Erro ao buscar comunicados:', otherComsRes.error)
    }
    if (momsRes.error) {
      console.error('[relatorio-frequencia] Erro ao buscar momentos:', momsRes.error)
    }

    const sysUsers = (sysUsersRes.data || []) as SysUserRow[]

    // Mapas canônicos de resolução de autores (id, auth_id, uid_legacy e nome normalizado)
    const idToSysUser = new Map<string, SysUserRow>()
    const normNameToSysUsers = new Map<string, SysUserRow[]>()

    const registerUserById = (rawId: string | null | undefined, user: SysUserRow) => {
      const cleaned = cleanAuthorId(rawId)
      if (!cleaned) return
      const existing = idToSysUser.get(cleaned)
      const isActive = String(user.status || 'ativo').trim().toLowerCase() !== 'inativo'
      if (!existing || isActive) {
        idToSysUser.set(cleaned, user)
      }
    }

    sysUsers.forEach(u => {
      registerUserById(u.id, u)
      registerUserById(u.auth_id, u)
      registerUserById(u.dados?.auth_id, u)
      registerUserById(u.dados?.uid_legacy, u)
      registerUserById(u.dados?.id, u)

      const candidates = [u.nome, u.dados?.nome].filter(Boolean)
      candidates.forEach(n => {
        const key = normalizeName(n)
        if (!key) return
        const list = normNameToSysUsers.get(key) || []
        if (!list.some(x => x.id === u.id)) {
          list.push(u)
          normNameToSysUsers.set(key, list)
        }
      })
    })

    const resolveCanonicalAuthor = (
      rawAutorId: string | null | undefined,
      rawAutorNome: string | null | undefined,
      rawCargo?: string | null,
      rawFoto?: string | null
    ) => {
      const cleanedId = cleanAuthorId(rawAutorId)
      let matchedUser: SysUserRow | null = cleanedId ? (idToSysUser.get(cleanedId) || null) : null

      const cleanedDisplay = cleanDisplayName(rawAutorNome)
      const normRawName = normalizeName(cleanedDisplay)

      if (!matchedUser && normRawName) {
        const byName = normNameToSysUsers.get(normRawName)
        if (byName && byName.length > 0) {
          matchedUser = byName.find(u => String(u.status || 'ativo').trim().toLowerCase() !== 'inativo') || byName[0]
        }
      }

      if (matchedUser) {
        return {
          key: `user:${matchedUser.id}`,
          sysUserId: matchedUser.id,
          authId: matchedUser.auth_id || matchedUser.dados?.auth_id || null,
          nome: cleanDisplayName(matchedUser.nome) || cleanedDisplay || 'Colaborador',
          cargo: cleanDisplayName(matchedUser.cargo || matchedUser.perfil || rawCargo || 'Colaborador'),
          foto: matchedUser.dados?.foto || matchedUser.dados?.avatar || rawFoto || null,
          matchedUser,
        }
      }

      return {
        key: `name:${normRawName || 'colaborador'}`,
        sysUserId: null,
        authId: rawAutorId ? String(rawAutorId) : null,
        nome: cleanedDisplay || 'Colaborador',
        cargo: cleanDisplayName(rawCargo || 'Colaborador'),
        foto: rawFoto || null,
        matchedUser: null,
      }
    }

    // Resolver filtro de autor (suporta autor_id e/ou autor por nome canônico, apelido ou ID legado)
    const hasAuthorFilter = Boolean(autorIdParam || (autorParam && autorParam !== 'todos'))
    const targetSysUserIds = new Set<string>()
    const targetRawIds = new Set<string>()
    const targetNormName = normalizeName(autorParam)

    if (hasAuthorFilter) {
      if (autorIdParam) {
        const cleanedParamId = cleanAuthorId(autorIdParam)
        if (cleanedParamId) targetRawIds.add(cleanedParamId)
        const uById = idToSysUser.get(cleanedParamId)
        if (uById) targetSysUserIds.add(uById.id)
      }
      if (targetNormName && autorParam !== 'todos') {
        const usersByName = normNameToSysUsers.get(targetNormName) || []
        usersByName.forEach(u => targetSysUserIds.add(u.id))
      }
      targetSysUserIds.forEach(uid => {
        const u = sysUsers.find(s => s.id === uid)
        if (!u) return
        ;[u.id, u.auth_id, u.dados?.auth_id, u.dados?.uid_legacy, u.dados?.id].forEach(idVal => {
          const c = cleanAuthorId(idVal)
          if (c) targetRawIds.add(c)
        })
      })
    }

    const matchesAuthorFilter = (
      canonical: ReturnType<typeof resolveCanonicalAuthor>,
      rawAutorId: string | null | undefined,
      rawAutorNome: string | null | undefined
    ): boolean => {
      if (!hasAuthorFilter) return true
      if (canonical.sysUserId && targetSysUserIds.has(canonical.sysUserId)) return true
      const cleanedItemId = cleanAuthorId(rawAutorId)
      if (cleanedItemId && targetRawIds.has(cleanedItemId)) return true
      if (targetSysUserIds.size === 0 && targetNormName) {
        return normalizeName(rawAutorNome).includes(targetNormName)
      }
      if (!canonical.sysUserId && targetNormName) {
        return normalizeName(rawAutorNome) === targetNormName
      }
      return false
    }

    const rawComs = [...colabRelRes.data, ...otherComsRes.data]
    const rawMoms = momsRes.data

    type ItemReport = {
      id: string | number
      tipo: 'comunicado' | 'relatorio' | 'momento'
      titulo: string
      conteudo: string
      autor: string
      autorCargo: string
      autorFoto: string | null
      dataEnvio: string
      horario: string
      dia: number
      turmas: string[]
      grupos: string[]
      anexosCount: number
      midiasCount: number
      raw: any
    }

    const diasMap: Record<number, {
      total: number
      comunicados: number
      relatorios: number
      momentos: number
      itens: ItemReport[]
    }> = {}

    for (let d = 1; d <= daysInMonth; d++) {
      diasMap[d] = {
        total: 0,
        comunicados: 0,
        relatorios: 0,
        momentos: 0,
        itens: []
      }
    }

    const autoresMap: Record<string, {
      id: string | null
      authId: string | null
      nome: string
      cargo: string
      foto: string | null
      total: number
      comunicados: number
      relatorios: number
      momentos: number
      diasComEnvios: number
      dias: Record<number, {
        total: number
        comunicados: number
        relatorios: number
        momentos: number
      }>
    }> = {}

    const ensureAuthorEntry = (canonical: ReturnType<typeof resolveCanonicalAuthor>) => {
      if (!autoresMap[canonical.key]) {
        const authorDias: Record<number, { total: number; comunicados: number; relatorios: number; momentos: number }> = {}
        for (let d = 1; d <= daysInMonth; d++) {
          authorDias[d] = { total: 0, comunicados: 0, relatorios: 0, momentos: 0 }
        }
        autoresMap[canonical.key] = {
          id: canonical.sysUserId,
          authId: canonical.authId,
          nome: canonical.nome,
          cargo: canonical.cargo,
          foto: canonical.foto,
          total: 0,
          comunicados: 0,
          relatorios: 0,
          momentos: 0,
          diasComEnvios: 0,
          dias: authorDias
        }
      }
      return autoresMap[canonical.key]
    }

    // Processar Comunicados e Relatórios (deduplicando por id por segurança)
    const seenComIds = new Set<string>()
    rawComs.forEach(c => {
      const cId = String(c.id || '')
      if (!cId || seenComIds.has(cId)) return
      seenComIds.add(cId)

      // Ignorar rascunhos e agendados não publicados
      const status = String(c.status ?? c.dados?.status ?? 'enviado').trim().toLowerCase()
      if (status === 'rascunho' || status === 'agendado' || status === 'excluido' || status === 'cancelado') return

      const rawDateStr = c.data || c.dataEnvio || c.dados?.dataEnvio || c.created_at
      if (!rawDateStr) return
      const brParts = getSchoolDateParts(rawDateStr)
      if (!brParts || brParts.year !== ano || brParts.month !== mes) return

      const day = brParts.day
      const tipoItem: 'relatorio' | 'comunicado' = isRelatorio(c) ? 'relatorio' : 'comunicado'

      // Filtro de tipo
      if (tipoFiltro !== 'todos' && tipoFiltro !== tipoItem) return

      const isColabRel = cId.startsWith('AD-COM-REL-COLAB-')
      const anexosList = Array.isArray(c.anexos) ? c.anexos : (Array.isArray(c.dados?.anexos) ? c.dados.anexos : [])
      const stuIdsList = Array.isArray(c.stuIds) ? c.stuIds : (Array.isArray(c.dados?.stuIds) ? c.dados.stuIds : [])
      const hasEnquete = Boolean(c.enquete || c.dados?.enquete)
      const hasAutorizacao = Boolean(c.autorizacao || c.dados?.autorizacao)
      const hasCobranca = Boolean(
        c.cobranca ||
        c.dados?.cobranca ||
        (Array.isArray(c.cobrancas) && c.cobrancas.length > 0) ||
        (Array.isArray(c.dados?.cobrancas) && c.dados.cobrancas.length > 0)
      )
      const anexosCount = isColabRel ? (stuIdsList.length > 0 ? stuIdsList.length : 1) : anexosList.length
      const hasAnyAnexo = isColabRel ? true : (anexosList.length > 0 || hasEnquete || hasAutorizacao || hasCobranca)

      // Filtro de anexo
      if (anexoFiltro === 'nenhum' && hasAnyAnexo) return
      if (anexoFiltro === 'qualquer' && !hasAnyAnexo) return
      if (anexoFiltro !== 'todos' && anexoFiltro !== 'nenhum' && anexoFiltro !== 'qualquer') {
        let matchesAnexo = false
        if (isColabRel) {
          matchesAnexo = anexoFiltro === 'relatorio'
        } else {
          if (anexoFiltro === 'enquete' && hasEnquete) matchesAnexo = true
          if (anexoFiltro === 'autorizacao' && hasAutorizacao) matchesAnexo = true
          if (anexoFiltro === 'cobranca' && hasCobranca) matchesAnexo = true
          if (!matchesAnexo) {
            matchesAnexo = anexosList.some((anexo: any) => {
              let name = ''
              let url = ''
              let mime = ''
              if (typeof anexo === 'string') {
                const parts = anexo.split('|')
                name = parts[0] || ''
                url = parts[1] || ''
                mime = parts[2] || ''
              } else if (anexo && typeof anexo === 'object') {
                name = anexo.nome || anexo.name || ''
                url = anexo.url || ''
                mime = anexo.type || anexo.mimeType || ''
              }
              if (anexoFiltro === 'relatorio' && (name.startsWith('Relatório:') || name.startsWith('Relatório Personalizado:') || mime === 'report-payload')) return true
              if (anexoFiltro === 'formulario' && (name.startsWith('Formulário:') || mime === 'formulario')) return true
              if (anexoFiltro === 'enquete' && (name.startsWith('Enquete:') || mime === 'enquete')) return true
              if (anexoFiltro === 'autorizacao' && (name.startsWith('Autorização:') || mime.startsWith('autoriza'))) return true
              if (anexoFiltro === 'cobranca' && (name.startsWith('Cobrança:') || mime === 'cobranca')) return true
              if (anexoFiltro === 'imagem' && (mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(name) || /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(url))) return true
              if (anexoFiltro === 'video' && (mime.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(name) || /\.(mp4|webm|mov)(\?|$)/i.test(url))) return true
              return false
            })
          }
        }
        if (!matchesAnexo) return
      }

      const rawAutorId = c.autorId ?? c.dados?.autorId ?? null
      const rawAutorNome = c.autor || c.dados?.autor || 'Colaborador'
      const rawAutorCargo = c.autorCargo || c.dados?.autorCargo || c.dados?.cargo || c.dados?.perfil || 'Colaborador'
      const rawAutorFoto = c.autorFoto || c.dados?.autorFoto || c.dados?.foto || null

      const canonicalAuthor = resolveCanonicalAuthor(rawAutorId, rawAutorNome, rawAutorCargo, rawAutorFoto)
      if (!matchesAuthorFilter(canonicalAuthor, rawAutorId, rawAutorNome)) return

      const turmas = Array.isArray(c.turmas) ? c.turmas : (Array.isArray(c.dados?.turmas) ? c.dados.turmas : [])
      const grupos = Array.isArray(c.grupos) ? c.grupos : (Array.isArray(c.dados?.grupos) ? c.dados.grupos : [])
      const cleanContent = (c.texto || c.dados?.conteudo || c.dados?.texto || '').replace(/<[^>]*>/g, '').trim()

      const item: ItemReport = {
        id: c.id,
        tipo: tipoItem,
        titulo: c.titulo || c.dados?.titulo || (tipoItem === 'relatorio' ? 'Relatório Pedagógico' : 'Comunicado'),
        conteudo: cleanContent.slice(0, 300),
        autor: canonicalAuthor.nome,
        autorCargo: canonicalAuthor.cargo,
        autorFoto: canonicalAuthor.foto,
        dataEnvio: brParts.iso,
        horario: brParts.horario,
        dia: day,
        turmas,
        grupos,
        anexosCount,
        midiasCount: 0,
        raw: {
          id: c.id,
          titulo: c.titulo || c.dados?.titulo,
          conteudo: (c.texto || c.dados?.conteudo || c.dados?.texto || '').slice(0, 2000),
          autor: canonicalAuthor.nome,
          autorCargo: canonicalAuthor.cargo,
          autorId: rawAutorId,
          autorFoto: canonicalAuthor.foto,
          destino: c.destino,
          status,
          tipo: c.tipo || c.dados?.tipo || 'texto',
          turmas,
          grupos,
          anexos: isColabRel ? [] : sanitizeAnexosForSummary(anexosList),
          dataEnvio: rawDateStr,
          needsFullFetch: true,
        }
      }

      if (diasMap[day]) {
        diasMap[day].itens.push(item)
        diasMap[day].total++
        if (tipoItem === 'relatorio') {
          diasMap[day].relatorios++
        } else {
          diasMap[day].comunicados++
        }
      }

      const a = ensureAuthorEntry(canonicalAuthor)
      a.total++
      if (tipoItem === 'relatorio') {
        a.relatorios++
        if (a.dias[day]) a.dias[day].relatorios++
      } else {
        a.comunicados++
        if (a.dias[day]) a.dias[day].comunicados++
      }
      if (a.dias[day]) a.dias[day].total++
    })

    // Processar Momentos
    if (tipoFiltro === 'todos' || tipoFiltro === 'momento') {
      const seenMomIds = new Set<string>()
      rawMoms.forEach(m => {
        const mId = String(m.id || '')
        if (!mId || seenMomIds.has(mId)) return
        seenMomIds.add(mId)

        const momStatus = String(m.dados?.status ?? 'approved').trim().toLowerCase()
        if (momStatus === 'rejected' || momStatus === 'rascunho' || momStatus === 'excluido' || momStatus === 'cancelado') return

        const rawDateStr = m.dados?.date || m.dados?.data || m.created_at
        if (!rawDateStr) return
        const brParts = getSchoolDateParts(rawDateStr)
        if (!brParts || brParts.year !== ano || brParts.month !== mes) return

        const day = brParts.day
        const mediaList = Array.isArray(m.dados?.media) ? m.dados.media : (Array.isArray(m.dados?.midias) ? m.dados.midias : [])

        // Filtro de anexo para momentos
        if (anexoFiltro === 'nenhum' && mediaList.length > 0) return
        if (anexoFiltro === 'qualquer' && mediaList.length === 0) return
        if (anexoFiltro === 'relatorio' || anexoFiltro === 'formulario' || anexoFiltro === 'enquete' || anexoFiltro === 'autorizacao' || anexoFiltro === 'cobranca') return
        if (anexoFiltro === 'imagem') {
          const hasImg = mediaList.some((med: any) => med?.type === 'image' || (!med?.type && String(med?.url || '').match(/\.(webp|jpg|jpeg|png|gif)(\?|$)/i)))
          if (!hasImg) return
        }
        if (anexoFiltro === 'video') {
          const hasVid = mediaList.some((med: any) => med?.type === 'video' || String(med?.url || '').match(/\.(mp4|webm|mov)(\?|$)/i))
          if (!hasVid) return
        }

        const rawAutorId = m.dados?.authorId || m.dados?.autorId || null
        const rawAutorNome = m.dados?.author || m.dados?.autor || 'Colaborador'
        const rawAutorCargo = m.dados?.authorRole || m.dados?.autorCargo || 'Professor(a)'
        const rawAutorFoto = m.dados?.authorPhoto || m.dados?.autorFoto || null

        const canonicalAuthor = resolveCanonicalAuthor(rawAutorId, rawAutorNome, rawAutorCargo, rawAutorFoto)
        if (!matchesAuthorFilter(canonicalAuthor, rawAutorId, rawAutorNome)) return

        const desc = String(m.dados?.desc || '')
        const item: ItemReport = {
          id: m.id,
          tipo: 'momento',
          titulo: desc ? (desc.length > 50 ? desc.substring(0, 50) + '...' : desc) : 'Momento Publicado',
          conteudo: desc,
          autor: canonicalAuthor.nome,
          autorCargo: canonicalAuthor.cargo,
          autorFoto: canonicalAuthor.foto,
          dataEnvio: brParts.iso,
          horario: brParts.horario,
          dia: day,
          turmas: Array.isArray(m.dados?.targetClasses) ? m.dados.targetClasses : (Array.isArray(m.dados?.turmas) ? m.dados.turmas : []),
          grupos: Array.isArray(m.dados?.targetGrupos) ? m.dados.targetGrupos : (Array.isArray(m.dados?.grupos) ? m.dados.grupos : []),
          anexosCount: 0,
          midiasCount: mediaList.length,
          raw: {
            id: m.id,
            author: canonicalAuthor.nome,
            authorId: rawAutorId,
            desc,
            mediaCount: mediaList.length,
          }
        }

        if (diasMap[day]) {
          diasMap[day].itens.push(item)
          diasMap[day].total++
          diasMap[day].momentos++
        }

        const a = ensureAuthorEntry(canonicalAuthor)
        a.total++
        a.momentos++
        if (a.dias[day]) {
          a.dias[day].momentos++
          a.dias[day].total++
        }
      })
    }

    // Calcular diasComEnvios para cada autor
    Object.values(autoresMap).forEach(a => {
      let activeDays = 0
      Object.values(a.dias).forEach(d => {
        if (d.total > 0) activeDays++
      })
      a.diasComEnvios = activeDays
    })

    // Totais Consolidados
    let totalComunicados = 0
    let totalRelatorios = 0
    let totalMomentos = 0
    let diasComEnvios = 0

    Object.values(diasMap).forEach(d => {
      totalComunicados += d.comunicados
      totalRelatorios += d.relatorios
      totalMomentos += d.momentos
      if (d.total > 0) diasComEnvios++
      d.itens.sort((a, b) => new Date(b.dataEnvio).getTime() - new Date(a.dataEnvio).getTime())
    })

    const totalGeral = totalComunicados + totalRelatorios + totalMomentos
    const autoresArray = Object.values(autoresMap).sort((a, b) => b.total - a.total)

    return NextResponse.json({
      ano,
      mes,
      diasNoMes: daysInMonth,
      startDayOfWeek: new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay(),
      summary: {
        totalGeral,
        totalComunicados,
        totalRelatorios,
        totalMomentos,
        diasComEnvios,
        diasNoMes: daysInMonth,
        mediaPorDiaAtivo: diasComEnvios > 0 ? (totalGeral / diasComEnvios).toFixed(1) : '0'
      },
      dias: diasMap,
      autores: autoresArray
    }, {
      headers: {
        'Cache-Control': 'no-store, max-age=0'
      }
    })
  } catch (error: any) {
    console.error('[relatorio-frequencia] Erro crítico:', error)
    return NextResponse.json({ error: error.message || 'Erro ao gerar relatório de frequência.' }, { status: 500 })
  }
}
