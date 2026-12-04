import { createAdminClient } from '@/lib/server/supabaseServerFactory'
import { invalidateAlunosCache } from '@/lib/server/turmasGruposCache'
import { clearPerfilAcessoCache } from '@/lib/server/perfilAcessoCache'
import { invalidateServerPhotoCache } from '@/lib/server/studentPhotoServerCache'
import {
  buildFotoBiometriaAnalisandoStatus,
  buildFotoBiometriaRejectionStatus,
  isBiometricPhotoRejectionError,
  resolveFotoBiometriaStatus,
  type FotoBiometriaStatus,
  type PortariaSyncPhotoRow,
} from '@/lib/portariaFotoStatus'
import { isValidStudentPhoto } from '@/lib/utils'

export function invalidateStudentAllPhotoCaches(
  studentId?: string | number | null,
  matricula?: string | number | null
) {
  invalidateAlunosCache()
  const idStr = studentId ? String(studentId).trim() : ''
  const matStr = matricula ? String(matricula).trim() : ''
  if (idStr) {
    clearPerfilAcessoCache(idStr)
    invalidateServerPhotoCache(idStr)
  }
  if (matStr && matStr !== idStr) {
    clearPerfilAcessoCache(matStr)
    invalidateServerPhotoCache(matStr)
  }
}

export async function resolveInitialStatusForReplacedPhoto(
  student: any,
  nowIso: string
): Promise<FotoBiometriaStatus | null> {
  if (!student || typeof student !== 'object') return null
  const dados = student.dados && typeof student.dados === 'object' ? student.dados : {}
  const prevBio = student.fotoBiometriaStatus !== undefined ? student.fotoBiometriaStatus : dados.fotoBiometriaStatus

  let wasRejectedOrAnalyzing = Boolean(
    prevBio &&
      typeof prevBio === 'object' &&
      (prevBio.recusada === true ||
        prevBio.analisando === true ||
        prevBio.estado === 'recusada' ||
        prevBio.estado === 'analisando')
  )

  try {
    const supabase = createAdminClient()

    if (!wasRejectedOrAnalyzing && prevBio === undefined && student.id) {
      const { data: syncRows } = await supabase
        .from('portaria_sync')
        .select('foto_enviada, erro_detalhe, updated_at, ultima_sync')
        .eq('aluno_id', String(student.id))
      const fallbackStatus = resolveFotoBiometriaStatus(student, syncRows || [])
      if (fallbackStatus?.recusada || fallbackStatus?.analisando) {
        wasRejectedOrAnalyzing = true
      }
    }

    if (!wasRejectedOrAnalyzing) return null

    // Só coloca em "analisando" se existir ao menos 1 catraca configurada e ativa
    const { data: activeDevs } = await supabase
      .from('portaria_dispositivos')
      .select('id, ativo')
      .limit(20)
    const hasActiveDevice = (activeDevs || []).some((d: any) => d && d.ativo !== false)
    if (!hasActiveDevice) return null

    return buildFotoBiometriaAnalisandoStatus(nowIso)
  } catch {
    return wasRejectedOrAnalyzing ? buildFotoBiometriaAnalisandoStatus(nowIso) : null
  }
}

export async function applyPortariaPhotoOutcomeToStudent(params: {
  alunoId: string | number
  fotoEnviada?: boolean | null
  erroDetalhe?: string | null
  dispositivoId?: string | number | null
  dispositivoNome?: string | null
  dispositivoIp?: string | null
  atualizadoEm?: string | null
}): Promise<FotoBiometriaStatus | null> {
  const { alunoId, fotoEnviada, erroDetalhe } = params
  const cleanId = String(alunoId || '').trim()
  if (!cleanId) return null

  const isRejection =
    fotoEnviada === false && isBiometricPhotoRejectionError(erroDetalhe)
  const isSuccess =
    fotoEnviada === true && !isBiometricPhotoRejectionError(erroDetalhe)

  if (!isRejection && !isSuccess) {
    return null
  }

  try {
    const supabase = createAdminClient()
    let { data: student } = await supabase
      .from('alunos')
      .select('id, matricula, dados')
      .eq('id', cleanId)
      .maybeSingle()

    if (!student) {
      const { data: byMat } = await supabase
        .from('alunos')
        .select('id, matricula, dados')
        .eq('matricula', cleanId)
        .limit(1)
        .maybeSingle()
      student = byMat
    }

    if (!student) return null

    const currentDados =
      student.dados && typeof student.dados === 'object' ? { ...student.dados } : {}

    if (isSuccess) {
      if (currentDados.fotoBiometriaStatus != null) {
        const nextDados = {
          ...currentDados,
          fotoBiometriaStatus: null,
        }
        await supabase
          .from('alunos')
          .update({
            dados: nextDados,
            updated_at: new Date().toISOString(),
          })
          .eq('id', student.id)
        invalidateStudentAllPhotoCaches(student.id, student.matricula)
      }
      return null
    }

    // Recusa biométrica da foto pela catraca
    let resolvedDeviceName = params.dispositivoNome || null
    let resolvedDeviceIp = params.dispositivoIp || null
    if ((!resolvedDeviceName || !resolvedDeviceIp) && params.dispositivoId) {
      const { data: dev } = await supabase
        .from('portaria_dispositivos')
        .select('nome, ip')
        .eq('id', String(params.dispositivoId))
        .maybeSingle()
      if (dev) {
        resolvedDeviceName = resolvedDeviceName || dev.nome || null
        resolvedDeviceIp = resolvedDeviceIp || dev.ip || null
      }
    }

    const rejectionStatus = buildFotoBiometriaRejectionStatus({
      erroDetalhe: String(erroDetalhe || ''),
      dispositivoNome: resolvedDeviceName,
      dispositivoIp: resolvedDeviceIp,
      atualizadoEm: params.atualizadoEm || new Date().toISOString(),
    })

    const nextDados = {
      ...currentDados,
      fotoBiometriaStatus: rejectionStatus,
    }

    await supabase
      .from('alunos')
      .update({
        dados: nextDados,
        updated_at: new Date().toISOString(),
      })
      .eq('id', student.id)

    invalidateStudentAllPhotoCaches(student.id, student.matricula)
    return rejectionStatus
  } catch (err) {
    console.warn('[portariaFotoStatusSync] Erro ao atualizar status biométrico do aluno:', err)
    return null
  }
}

export async function attachResolvedBiometriaStatus(students: any[]): Promise<void> {
  if (!Array.isArray(students) || students.length === 0) return

  const validStudents = students.filter((s) => s && typeof s === 'object' && s.id)
  if (validStudents.length === 0) return

  const needsFallbackIds: string[] = []
  for (const s of validStudents) {
    const dados = s.dados && typeof s.dados === 'object' ? s.dados : {}
    const directStatus = resolveFotoBiometriaStatus(s)
    if (directStatus) {
      s.fotoBiometriaStatus = directStatus
      if (s.dados && typeof s.dados === 'object') {
        s.dados.fotoBiometriaStatus = directStatus
      }
      continue
    }

    const fotoCandidate = s.foto || dados.foto || s.foto_url || dados.foto_url || null
    const explicitNullAfterUpload =
      dados.fotoBiometriaStatus === null || s.fotoBiometriaStatus === null
    if (isValidStudentPhoto(fotoCandidate) && !explicitNullAfterUpload) {
      needsFallbackIds.push(String(s.id))
    } else {
      s.fotoBiometriaStatus = null
    }
  }

  if (needsFallbackIds.length === 0) return

  try {
    const supabase = createAdminClient()
    const uniqueIds = Array.from(new Set(needsFallbackIds))
    const { data: syncRows } = await supabase
      .from('portaria_sync')
      .select('aluno_id, dispositivo_id, foto_enviada, erro_detalhe, updated_at, ultima_sync')
      .in('aluno_id', uniqueIds)

    if (!syncRows || syncRows.length === 0) {
      for (const s of validStudents) {
        if (s.fotoBiometriaStatus === undefined) s.fotoBiometriaStatus = null
      }
      return
    }

    const deviceIds = Array.from(
      new Set(
        syncRows
          .map((r: any) => (r?.dispositivo_id ? String(r.dispositivo_id) : ''))
          .filter(Boolean)
      )
    )
    const devMap = new Map<string, { nome?: string | null; ip?: string | null }>()
    if (deviceIds.length > 0) {
      const { data: devs } = await supabase
        .from('portaria_dispositivos')
        .select('id, nome, ip')
        .in('id', deviceIds)
      for (const d of devs || []) {
        devMap.set(String(d.id), { nome: d.nome || null, ip: d.ip || null })
      }
    }

    const rowsByStudent = new Map<string, PortariaSyncPhotoRow[]>()
    for (const r of syncRows) {
      const aid = String(r.aluno_id || '')
      if (!aid) continue
      const dev = r.dispositivo_id ? devMap.get(String(r.dispositivo_id)) : undefined
      const list = rowsByStudent.get(aid) || []
      list.push({
        foto_enviada: r.foto_enviada,
        erro_detalhe: r.erro_detalhe,
        updated_at: r.updated_at,
        ultima_sync: r.ultima_sync,
        dispositivo_nome: dev?.nome || null,
        dispositivo_ip: dev?.ip || null,
      })
      rowsByStudent.set(aid, list)
    }

    for (const s of validStudents) {
      if (s.fotoBiometriaStatus !== undefined) continue
      const rows = rowsByStudent.get(String(s.id))
      const resolved = resolveFotoBiometriaStatus(s, rows)
      s.fotoBiometriaStatus = resolved
      if (s.dados && typeof s.dados === 'object' && resolved) {
        s.dados.fotoBiometriaStatus = resolved
      }
    }
  } catch (err) {
    console.warn('[portariaFotoStatusSync] Erro ao consultar fallback de portaria_sync:', err)
  }
}
