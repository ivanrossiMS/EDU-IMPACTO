import { NextResponse } from 'next/server'
import { resolveUserRole, resolveFamilyScope, clearAuthGuardCache } from '@/lib/server/authGuard'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import { invalidateAlunosCache, getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { clearPerfilAcessoCache } from '@/lib/server/perfilAcessoCache'
import { syncAlunoAuthOnEmailChange } from '@/lib/server/supabaseAdminSingleton'
import {
  extractStudentEmail,
  findEmailConflict,
  isValidRealEmail,
  normalizeEmail,
} from '@/lib/server/emailUniqueness'
import { checkResponsavelRelationship } from '@/lib/server/notificationHelper'
import { isValidStudentPhoto } from '@/lib/utils'
import { attachResolvedBiometriaStatus } from '@/lib/server/portariaFotoStatusSync'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { user, isStaff, errorResponse } = await resolveUserRole(request)
  if (errorResponse) return errorResponse

  try {
    const { id } = await context.params
    const safeId = String(id || '').replace(/"/g, '').trim()

    // The ID could be the aluno's UUID, matricula, or dados.codigo
    // Try to find the student by any of these identifiers
    const { data: byId } = await supabase
      .from('alunos')
      .select('*')
      .or(`id.eq."${safeId}",matricula.eq."${safeId}"`)
      .limit(1)
      .maybeSingle()

    const student = byId || null

    if (!student) {
      return NextResponse.json({ error: 'Aluno não encontrado' }, { status: 404 })
    }

    if (!isStaff && user) {
      const checkId = user.app_metadata?.responsavel_id || user.app_metadata?.aluno_id || user.id
      const isRelated = await checkResponsavelRelationship(String(checkId), String(student.id), user.email)
      if (!isRelated) {
        return NextResponse.json({ error: 'Acesso negado aos dados deste aluno.' }, { status: 403 })
      }
    }

    // Build all possible refs for this student to match aluno_responsavel
    const studentRefs = [
      student.id,
      student.matricula,
      student.dados?.codigo,
      student.matricula ? String(student.matricula) : null,
      student.dados?.codigo ? String(student.dados?.codigo) : null,
    ].filter(Boolean).map(r => String(r).trim())

    // Fetch the links for this student
    const { data: links } = await supabase
      .from('aluno_responsavel')
      .select('*')
      .in('aluno_id', studentRefs)

    let responsaveis: any[] = []

    if (links && links.length > 0) {
      const respIds = links.map((l: any) => l.responsavel_id).filter(Boolean)
      if (respIds.length > 0) {
        const { data: respData } = await supabase
          .from('responsaveis')
          .select('*')
          .in('id', respIds)

        responsaveis = (respData || [])
      }
    }

    const linkedResponsaveis = (links || []).filter((l: any) => studentRefs.includes(String(l.aluno_id).trim()))
      .map((l: any) => {
        const resp = responsaveis.find((r: any) => String(r.id).trim() === String(l.responsavel_id).trim()) || {}
        const d = resp.dados || {}
        const isPed = l.resp_pedagogico === true || l.tipo === 'pedagogico' || resp.isPedagogico === true
        const isFin = l.resp_financeiro === true || l.tipo === 'financeiro' || resp.isFinanceiro === true
        const isOut = l.resp_outro === true || l.tipo === 'outro' || l.tipo === 'outros' || resp.isOutro === true
        const parentesco = l.parentesco || resp.parentesco || (isPed ? 'Resp. Pedagógico' : (isFin ? 'Resp. Financeiro' : (isOut ? 'Outros' : 'Responsável')))

        return {
          ...resp,
          cpf: d.cpf || resp.cpf || '',
          rg: d.rg || resp.rg || '',
          rgOrgaoEmissor: d.rgOrgaoEmissor || d.orgEmissor || '',
          sexo: d.sexo || resp.sexo || '',
          estadoCivil: d.estadoCivil || resp.estado_civil || '',
          profissao: d.profissao || resp.profissao || '',
          nacionalidade: d.nacionalidade || 'Brasileira',
          naturalidade: d.naturalidade || '',
          naturalidadeUf: d.naturalidadeUf || '',
          cep: d.cep || '',
          endereco: d.endereco || d.logradouro || '',
          numero: d.numero || '',
          complemento: d.complemento || '',
          bairro: d.bairro || '',
          cidade: d.cidade || '',
          uf: d.uf || d.ufEnd || '',
          comercialEmpresa: d.comercialEmpresa || '',
          comercialTelefone: d.comercialTelefone || '',
          comercialCep: d.comercialCep || '',
          comercialEndereco: d.comercialEndereco || '',
          comercialNumero: d.comercialNumero || '',
          comercialComplemento: d.comercialComplemento || '',
          comercialBairro: d.comercialBairro || '',
          comercialCidade: d.comercialCidade || '',
          comercialUf: d.comercialUf || '',
          parentesco,
          isFinanceiro: isFin,
          respFinanceiro: isFin,
          isPedagogico: isPed,
          respPedagogico: isPed,
          isOutro: isOut,
          respOutro: isOut,
          dataNasc: resp.data_nasc || d.dataNasc || d.data_nasc || '',
          diasAcesso: resp.dias_acesso || d.diasAcesso || d.dias_acesso || ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
          proibido: resp.proibido === true,
        }
      }).filter((r: any) => r.id || r.nome)

    const fallbackResponsaveis = student.dados?.responsaveis || []

    const rawResponsaveis = linkedResponsaveis.length > 0 ? linkedResponsaveis : fallbackResponsaveis
    let finalResponsaveis: any[] = []
    rawResponsaveis.forEach((r: any) => {
      const rId = String(r.id || r.codigo || '').trim()
      const rName = String(r.nome || '').trim().toLowerCase().replace(/\s+/g, ' ')
      const existing = finalResponsaveis.find((u: any) => {
        const uId = String(u.id || u.codigo || '').trim()
        const uName = String(u.nome || '').trim().toLowerCase().replace(/\s+/g, ' ')
        if (uId && rId && uId === rId && (!uName || !rName || uName === rName)) return true
        if (uName && rName && uName === rName) return true
        return false
      })
      if (existing) {
        if (!existing.id && r.id) existing.id = r.id
        if (r.isFinanceiro) { existing.isFinanceiro = true; existing.respFinanceiro = true }
        if (r.isPedagogico) { existing.isPedagogico = true; existing.respPedagogico = true }
        if (r.isOutro) { existing.isOutro = true; existing.respOutro = true }
        if (r.email && !existing.email) existing.email = r.email
        if (r.telefone && !existing.telefone) existing.telefone = r.telefone
        if (
          (!existing.parentesco || !['pai', 'mae', 'Pai', 'Mãe'].includes(existing.parentesco)) &&
          r.parentesco &&
          ['pai', 'mae', 'Pai', 'Mãe'].includes(r.parentesco)
        ) {
          existing.parentesco = r.parentesco
        }
      } else {
        finalResponsaveis.push({ ...r })
      }
    })
    if (finalResponsaveis.length === 0) {
      const candidateText = (student.responsavel || student.responsavel_financeiro || student.responsavel_pedagogico || '').trim()
      if (candidateText && candidateText.toLowerCase() !== 'none' && candidateText.toLowerCase() !== 'nenhum') {
        const { data: matchedResp } = await supabase
          .from('responsaveis')
          .select('*')
          .ilike('nome', candidateText)
          .maybeSingle()

        if (matchedResp) {
          const d = matchedResp.dados || {}
          finalResponsaveis = [{
            ...matchedResp,
            cpf: d.cpf || matchedResp.cpf || '',
            rg: d.rg || matchedResp.rg || '',
            parentesco: 'mae',
            isFinanceiro: true,
            isPedagogico: true,
            isOutro: false
          }]
        } else {
          finalResponsaveis = [{
            id: '',
            nome: candidateText,
            parentesco: 'mae',
            isFinanceiro: true,
            isPedagogico: true,
            isOutro: false
          }]
        }
      }
    }

    let turmaInfo: any = null
    if (student.turma) {
      const { allTurmas } = await getCachedTurmasAndGrupos()
      turmaInfo = (allTurmas || []).find(
        (t: any) =>
          String(t.id) === String(student.turma) ||
          String(t.codigo) === String(student.turma) ||
          String(t.nome) === String(student.turma)
      )
      if (!turmaInfo) {
        const { data: t } = await supabase.from('turmas').select('*').or(`id.eq.${student.turma},codigo.eq.${student.turma},nome.eq.${student.turma}`).limit(1).maybeSingle()
        turmaInfo = t
      }
    }

    const d = student.dados || {}
    const parseBool = (val: any): boolean | undefined => {
      if (typeof val === 'boolean') return val
      if (typeof val === 'number') return val === 1
      if (typeof val === 'string') {
        const s = val.trim().toLowerCase()
        if (['true', 'sim', 's', '1', 'autorizado'].includes(s)) return true
        if (['false', 'nao', 'não', 'n', '0', 'nao autorizado', 'não autorizado'].includes(s)) return false
      }
      return undefined
    }
    const resolvedAutorizadoSairSozinho = (() => {
      for (const c of [student.autorizadoSairSozinho, d.autorizadoSairSozinho, student.sairSozinho, d.sairSozinho, student.saude?.autorizaSaida, d.saude?.autorizaSaida]) {
        const p = parseBool(c)
        if (p !== undefined) return p
      }
      return false
    })()
    const resolvedSaude = (student.saude || d.saude)
      ? { ...(d.saude || {}), ...(student.saude || {}), autorizaSaida: resolvedAutorizadoSairSozinho }
      : { autorizaSaida: resolvedAutorizadoSairSozinho }

    const rawFotoCandidates = [
      student.foto,
      (student as any).foto_url,
      d.foto,
      d.foto_url,
      d.fotoUrl,
      d.avatarUrl,
    ]
    const resolvedFoto = rawFotoCandidates.find((c) => isValidStudentPhoto(c)) || null

    const formattedStudent: any = {
      ...student,
      ...d,
      foto: resolvedFoto,
      autorizadoSairSozinho: resolvedAutorizadoSairSozinho,
      saude: resolvedSaude,
      dados: {
        ...d,
        foto: resolvedFoto,
        autorizadoSairSozinho: resolvedAutorizadoSairSozinho,
        saude: resolvedSaude,
      },
      responsaveis: finalResponsaveis,
      turma_nome: turmaInfo?.nome || student.turma || '',
      turma_segmento: turmaInfo?.dados?.segmento || turmaInfo?.segmento || student.segmento || student.dados?.segmento || '',
      turma_anoLetivo: turmaInfo?.ano !== undefined ? String(turmaInfo.ano) : (student.anoLetivo || student.ano_letivo || student.dados?.anoLetivo || '')
    }

    await attachResolvedBiometriaStatus([formattedStudent])

    return NextResponse.json(
      { data: formattedStudent },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { user, isStaff, errorResponse } = await resolveUserRole(request)
  if (errorResponse || !user) return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })

  try {
    const { id } = await context.params
    const safeId = String(id || '').replace(/"/g, '').trim()

    const { data: student } = await supabase
      .from('alunos')
      .select('id, nome, email, matricula, dados')
      .or(`id.eq."${safeId}",matricula.eq."${safeId}"`)
      .limit(1)
      .maybeSingle()

    if (!student) {
      return NextResponse.json({ error: 'Aluno não encontrado' }, { status: 404 })
    }

    if (!isStaff) {
      const familyScope = await resolveFamilyScope(user)
      const studentIdStr = String(student.id).trim()
      const matriculaStr = student.matricula ? String(student.matricula).trim() : ''
      const checkId = user.app_metadata?.responsavel_id || user.app_metadata?.aluno_id || user.id
      const isRelated =
        familyScope.alunoIds.has(studentIdStr) ||
        (matriculaStr !== '' && familyScope.alunoIds.has(matriculaStr)) ||
        (await checkResponsavelRelationship(String(checkId), studentIdStr, user.email))

      if (!isRelated) {
        return NextResponse.json({ error: 'Acesso negado para atualizar os dados deste aluno.' }, { status: 403 })
      }
    }

    const body = await request.json()
    const { email, telefone } = body

    const updates: any = {}
    const nextDados: Record<string, any> =
      student.dados && typeof student.dados === 'object' && !Array.isArray(student.dados)
        ? { ...student.dados }
        : {}
    let touchedDados = false

    const currentEmail = extractStudentEmail(student)
    let emailChanged = false
    let cleanEmail = currentEmail

    if (email !== undefined) {
      cleanEmail = normalizeEmail(email)
      if (cleanEmail && !isValidRealEmail(cleanEmail)) {
        return NextResponse.json({ error: 'Informe um e-mail válido.' }, { status: 400 })
      }
      if (cleanEmail && cleanEmail !== currentEmail) {
        const conflict = await findEmailConflict(cleanEmail, {
          alunoId: String(student.id),
          authUserId: student.dados?.auth_id ? String(student.dados.auth_id) : null,
        })
        if (conflict.conflict) {
          return NextResponse.json({ error: conflict.message }, { status: 400 })
        }
      }
      emailChanged = cleanEmail !== currentEmail
      updates.email = cleanEmail
      nextDados.email = cleanEmail
      if ('emailAluno' in nextDados) nextDados.emailAluno = cleanEmail
      if ('email_aluno' in nextDados) nextDados.email_aluno = cleanEmail
      touchedDados = true
    }

    if (telefone !== undefined) {
      const cleanTel = String(telefone || '').trim().slice(0, 40)
      updates.telefone = cleanTel
      nextDados.telefone = cleanTel
      nextDados.celular = cleanTel
      touchedDados = true
    }

    if (touchedDados) {
      updates.dados = nextDados
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'Nenhum dado para atualizar' }, { status: 400 })
    }

    const { data, error } = await supabase
      .from('alunos')
      .update(updates)
      .eq('id', student.id)
      .select()
      .single()

    if (error) throw error

    invalidateAlunosCache()
    clearPerfilAcessoCache(String(student.id))
    if (student.matricula) {
      clearPerfilAcessoCache(String(student.matricula))
    }

    if (emailChanged) {
      await syncAlunoAuthOnEmailChange({
        alunoId: String(student.id),
        matricula: String(student.matricula || student.dados?.codigo || student.id),
        oldEmail: currentEmail || null,
        newEmail: cleanEmail || null,
        nome: student.nome || null,
        existingAuthId: student.dados?.auth_id ? String(student.dados.auth_id) : null,
      })
      clearAuthGuardCache()
    }

    return NextResponse.json({ data })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
