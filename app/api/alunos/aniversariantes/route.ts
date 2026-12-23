import { NextResponse } from 'next/server'
import { createProtectedClient } from '@/lib/server/supabaseAuthFactory'
import { resolveUserRole, getAuthorizedAlunoIdsForUser } from '@/lib/server/authGuard'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { resolveAlunoUltimaTurmaContext } from '@/lib/studentTurmaUtils'

export const dynamic = 'force-dynamic'

const anivCache = new Map<string, { data: any, expires: number }>()
const anivInflight = new Map<string, Promise<any>>()

export async function GET(req: Request) {
  const { user, isStaff, errorResponse } = await resolveUserRole(req)
  if (errorResponse || !user) return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })

  try {
    const { searchParams } = new URL(req.url)
    const mesQuery = searchParams.get('mes')
    
    // Obtém o mês atual ou o mês solicitado (01 a 12)
    const currentMonth = mesQuery 
      ? String(mesQuery).padStart(2, '0') 
      : String(new Date().getMonth() + 1).padStart(2, '0')
      
    const currentDay = String(new Date().getDate()).padStart(2, '0')
    const todayStr = `-${String(new Date().getMonth() + 1).padStart(2, '0')}-${currentDay}`
    const monthStr = `-${currentMonth}-`
    const cacheKey = `${currentMonth}_${todayStr}`

    const nowMs = Date.now()
    const cached = anivCache.get(cacheKey)
    if (cached && cached.expires > nowMs) {
      return NextResponse.json(cached.data)
    }

    let promise = anivInflight.get(cacheKey)
    if (!promise) {
      promise = (async () => {
        const supabase = await createProtectedClient()

        // Buscamos os campos necessários dos alunos e as turmas em paralelo (reutilizando cache de turmas)
        const [{ data, error }, { allTurmas: turmasData, allGrupos: gruposData }] = await Promise.all([
          supabase
            .from('alunos')
            .select('id, nome, status, data_nascimento, turma, serie, turno, foto_url, foto, dados')
            .ilike('data_nascimento', `%${monthStr}%`)
            .or('status.neq.inativo,status.is.null'),
          getCachedTurmasAndGrupos()
        ])

        if (error) {
          throw new Error(error.message)
        }

    // Mapeamento de id, código e nome para o Nome Oficial da Turma
    const turmasMap = new Map<string, string>()
    ;(turmasData || []).forEach((t: any) => {
      if (t.nome) {
        const nomeTrimmed = String(t.nome).trim()
        if (t.id != null) {
          turmasMap.set(String(t.id).trim(), nomeTrimmed)
          turmasMap.set(String(t.id).trim().toLowerCase(), nomeTrimmed)
        }
        if (t.codigo) {
          turmasMap.set(String(t.codigo).trim(), nomeTrimmed)
          turmasMap.set(String(t.codigo).trim().toLowerCase(), nomeTrimmed)
        }
        turmasMap.set(nomeTrimmed, nomeTrimmed)
        turmasMap.set(nomeTrimmed.toLowerCase(), nomeTrimmed)
      }
    })

    const resolveTurmaNome = (aluno: any): string => {
      const ctx = resolveAlunoUltimaTurmaContext(aluno, turmasData || [], gruposData || [])
      if (ctx.primaryTurmaName) return ctx.primaryTurmaName
      if (ctx.displayNames.length > 0) return ctx.displayNames[0]

      let dadosObj = aluno.dados
      if (typeof dadosObj === 'string') {
        try {
          dadosObj = JSON.parse(dadosObj)
        } catch {
          dadosObj = {}
        }
      }
      dadosObj = dadosObj || {}

      const refs = [
        aluno.turma,
        dadosObj.turma,
        dadosObj.turmaId,
        dadosObj.dadosMatricula?.turmaId,
        dadosObj.dadosMatricula?.turma
      ].filter(Boolean).map(r => String(r).trim())

      for (const ref of refs) {
        if (turmasMap.has(ref)) return turmasMap.get(ref)!
        if (turmasMap.has(ref.toLowerCase())) return turmasMap.get(ref.toLowerCase())!
      }

      // Checa se há nome explícito nos dados ou dadosMatricula
      if (dadosObj.turmaNome && typeof dadosObj.turmaNome === 'string') {
        const tNome = dadosObj.turmaNome.trim()
        if (!/^\d+$/.test(tNome) && !/^[0-9a-fA-F-]{10,}$/.test(tNome)) {
          return tNome
        }
      }
      if (dadosObj.dadosMatricula?.turmaNome && typeof dadosObj.dadosMatricula.turmaNome === 'string') {
        const tNome = dadosObj.dadosMatricula.turmaNome.trim()
        if (!/^\d+$/.test(tNome) && !/^[0-9a-fA-F-]{10,}$/.test(tNome)) {
          return tNome
        }
      }
      if (Array.isArray(dadosObj.historicoTurmas) && dadosObj.historicoTurmas.length > 0) {
        const lastHist = dadosObj.historicoTurmas[dadosObj.historicoTurmas.length - 1]
        if (lastHist?.turmaNome && typeof lastHist.turmaNome === 'string') {
          const tNome = lastHist.turmaNome.trim()
          if (!/^\d+$/.test(tNome) && !/^[0-9a-fA-F-]{10,}$/.test(tNome)) {
            return tNome
          }
        }
        if (lastHist?.turmaId != null) {
          const histRef = String(lastHist.turmaId).trim()
          if (turmasMap.has(histRef)) return turmasMap.get(histRef)!
          if (turmasMap.has(histRef.toLowerCase())) return turmasMap.get(histRef.toLowerCase())!
        }
      }

      // Se aluno.turma já for o nome da turma (não é ID numérico nem UUID)
      if (aluno.turma) {
        const str = String(aluno.turma).trim()
        const isNumeric = /^\d+$/.test(str)
        const isUuid = /^[0-9a-fA-F-]{10,}$/.test(str)
        if (!isNumeric && !isUuid) {
          return str
        }
      }

      return ''
    }

        const formatData = (aluno: any) => {
          const dataNasc = aluno.data_nascimento || ''
          const ctx = resolveAlunoUltimaTurmaContext(aluno, turmasData || [], gruposData || [])
          const turmaNome = resolveTurmaNome(aluno)
          return {
            id: aluno.id,
            nome: aluno.nome,
            dataNascimento: dataNasc,
            turma: ctx.primaryTurmaId || aluno.turma,
            turmaNome: turmaNome,
            turmasIds: ctx.turmaIds,
            anoLetivo: ctx.anoLetivo,
            foto: aluno.foto_url || aluno.foto,
            hoje: dataNasc.includes(todayStr)
          }
        }

        const activeData = (data || []).filter((a: any) => {
          const st = String(a?.status || a?.dados?.status || '').toLowerCase().trim()
          return !['inativo', 'inativa', 'evadido', 'evadida', 'transferido', 'transferida', 'cancelado', 'cancelada'].includes(st)
        })

        const formatados = activeData.map(formatData).sort((a, b) => {
          // Ordenar por dia
          const diaA = a.dataNascimento.split('-')[2] || '00'
          const diaB = b.dataNascimento.split('-')[2] || '00'
          return parseInt(diaA) - parseInt(diaB)
        })

        const payload = {
          data: formatados,
          meta: { total: formatados.length }
        }
        anivCache.set(cacheKey, { data: payload, expires: Date.now() + 120_000 })
        return payload
      })().finally(() => {
        anivInflight.delete(cacheKey)
      })
      anivInflight.set(cacheKey, promise)
    }

    const payload = await promise
    if (!isStaff) {
      const allowedIds = await getAuthorizedAlunoIdsForUser(user)
      const filtered = (payload.data || []).filter((a: any) => allowedIds.has(String(a.id)))
      return NextResponse.json({ data: filtered, meta: { total: filtered.length } })
    }
    return NextResponse.json(payload)
  } catch (err: any) {
    console.error('[API alunos/aniversariantes] Error:', err)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
