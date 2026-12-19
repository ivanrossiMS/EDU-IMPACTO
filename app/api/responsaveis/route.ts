import { NextResponse } from 'next/server'
import { supabaseServer as supabase } from '@/lib/supabaseServer'
import { getAdminClient, syncResponsavelAuthOnEmailChange, getAllAuthUsersCached } from '@/lib/server/supabaseAdminSingleton'
import { extractResponsavelEmail, findEmailConflict, normalizeEmail } from '@/lib/server/emailUniqueness'
import {
  requireStaff,
  resolveUserRole,
  getAuthorizedResponsavelIdsForUser,
  clearAuthGuardCache,
} from '@/lib/server/authGuard'
import {
  getInactiveOnlyResponsavelIds,
  isStudentInactiveStatus,
  isResponsavelAccessBlocked,
} from '@/lib/server/studentStatusHelper'

export const dynamic = 'force-dynamic'

// ─── GET: Listar responsáveis com alunos vinculados ──────────────────────────
export async function GET(request: Request) {
  const { user, isStaff, errorResponse } = await resolveUserRole(request)
  if (errorResponse || !user) return errorResponse!

  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const alunoIdOf = searchParams.get('aluno_id_of')
    const cpfParam = searchParams.get('cpf')
    const qParam = searchParams.get('q')
    const search = searchParams.get('search') || qParam || ''
    const rfid = searchParams.get('rfid') || ''
    const dataInicioParam = (searchParams.get('data_inicio') || '').trim()
    const dataFimParam = (searchParams.get('data_fim') || '').trim()
    const dataCampoParam = (searchParams.get('data_campo') || 'cadastro').trim().toLowerCase()
    const orderParam = (searchParams.get('order') || 'nome').trim().toLowerCase()
    const skipAuthLookup = searchParams.get('skip_auth_lookup') === 'true'

    const allowedRespIds = !isStaff ? await getAuthorizedResponsavelIdsForUser(user) : null

    // ── Otimização 1: Sub-consulta direta de vínculos de um responsável (?aluno_id_of=...) ──
    if (alunoIdOf) {
      if (!isStaff && (!allowedRespIds || !allowedRespIds.has(String(alunoIdOf).trim()))) {
        return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 })
      }
      const { data: links, error: linkErr } = await supabase
        .from('aluno_responsavel')
        .select('*')
        .eq('responsavel_id', alunoIdOf)

      if (linkErr) return NextResponse.json({ error: linkErr.message }, { status: 400 })
      if (!links || links.length === 0) return NextResponse.json({ data: [] })

      const alunoIds = Array.from(new Set(links.map(l => String(l.aluno_id).trim()).filter(Boolean)))
      let students: any[] = []
      if (alunoIds.length > 0) {
        const formatRef = (r: string) => /[ ,()\/]/.test(r) ? `"${r.replace(/"/g, '\\"')}"` : r
        const formattedAll = alunoIds.map(formatRef).join(',')
        const { data: stList } = await supabase
          .from('alunos')
          .select('id, nome, matricula, turma, status, foto, foto_url')
          .or(`id.in.(${formattedAll}),matricula.in.(${formattedAll})`)
        students = stList || []
      }

      const formattedLinks = links.map(l => {
        const alu = students.find(s => String(s.id).trim() === String(l.aluno_id).trim() || String(s.matricula).trim() === String(l.aluno_id).trim())
        return {
          ...l,
          aluno: alu ? { nome: alu.nome, turma: alu.turma, matricula: alu.matricula, status: alu.status } : null
        }
      })

      return NextResponse.json({ data: formattedLinks })
    }

    // ── Otimização 2: Busca pontual por ID (?id=...) sem varredura de tabela ──
    if (id) {
      if (!isStaff && (!allowedRespIds || !allowedRespIds.has(String(id).trim()))) {
        return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 })
      }
      const { data: singleResp, error: singleErr } = await supabase
        .from('responsaveis')
        .select('*')
        .eq('id', id)
        .maybeSingle()

      if (singleErr) return NextResponse.json({ error: singleErr.message }, { status: 400 })
      if (!singleResp) return NextResponse.json({ error: 'Responsável não encontrado' }, { status: 404 })

      const { data: links } = await supabase
        .from('aluno_responsavel')
        .select('*')
        .eq('responsavel_id', id)

      let students: any[] = []
      if (links && links.length > 0) {
        const studentIds = Array.from(new Set(links.map(l => String(l.aluno_id).trim()).filter(Boolean)))
        if (studentIds.length > 0) {
          const formatRef = (r: string) => /[ ,()\/]/.test(r) ? `"${r.replace(/"/g, '\\"')}"` : r
          const formattedAll = studentIds.map(formatRef).join(',')
          const { data: stList } = await supabase
            .from('alunos')
            .select('id, nome, matricula, status, foto, foto_url, turma, dados')
            .or(`id.in.(${formattedAll}),matricula.in.(${formattedAll})`)
          students = stList || []
        }
      }

      const d = singleResp.dados || {}
      const endObj = {
        cep: d.cep || singleResp.cep || '',
        logradouro: d.endereco || d.logradouro || singleResp.endereco || '',
        numero: d.numero || singleResp.numero || '',
        complemento: d.complemento || singleResp.complemento || '',
        bairro: d.bairro || singleResp.bairro || '',
        cidade: d.cidade || singleResp.cidade || '',
        estado: d.uf || d.ufEnd || singleResp.uf || ''
      }

      const formattedSingle = {
        ...singleResp,
        dataNasc: singleResp.data_nasc || d.dataNasc || d.data_nasc || '',
        data_nasc: singleResp.data_nasc || d.dataNasc || d.data_nasc || '',
        diasAcesso: singleResp.dias_acesso || d.diasAcesso || d.dias_acesso || ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
        cpf: d.cpf || singleResp.cpf || '',
        rg: d.rg || singleResp.rg || '',
        rgOrgaoEmissor: d.rgOrgaoEmissor || d.orgEmissor || '',
        org_emissor: d.rgOrgaoEmissor || d.orgEmissor || singleResp.org_emissor || '',
        sexo: d.sexo || singleResp.sexo || '',
        estadoCivil: d.estadoCivil || singleResp.estado_civil || '',
        estado_civil: d.estadoCivil || singleResp.estado_civil || '',
        profissao: d.profissao || singleResp.profissao || '',
        nacionalidade: d.nacionalidade || 'Brasileira',
        naturalidade: d.naturalidade || '',
        naturalidadeUf: d.naturalidadeUf || '',
        uf: d.uf || d.ufEnd || singleResp.uf || '',
        cep: d.cep || singleResp.cep || '',
        endereco: endObj,
        logradouro: endObj.logradouro,
        numero: endObj.numero,
        complemento: endObj.complemento,
        bairro: endObj.bairro,
        cidade: endObj.cidade,
        estado: endObj.estado,
        comercialEmpresa: d.comercialEmpresa || '',
        comercialTelefone: d.comercialTelefone || '',
        comercialCep: d.comercialCep || '',
        comercialEndereco: d.comercialEndereco || '',
        comercialNumero: d.comercialNumero || '',
        comercialComplemento: d.comercialComplemento || '',
        comercialBairro: d.comercialBairro || '',
        comercialCidade: d.comercialCidade || '',
        comercialUf: d.comercialUf || '',
        alunosVinculados: (links || []).map((l: any) => {
          const targetRef = String(l.aluno_id).trim().toLowerCase()
          const targetUnpadded = targetRef.replace(/^0+/, '')
          const aluno = students.find((s: any) => {
            const sId = String(s.id || '').trim().toLowerCase()
            const sMat = String(s.matricula || '').trim().toLowerCase()
            return sId === targetRef || (targetUnpadded && sId.replace(/^0+/, '') === targetUnpadded) ||
                   sMat === targetRef || (targetUnpadded && sMat.replace(/^0+/, '') === targetUnpadded)
          }) || {}
          return {
            ...aluno,
            id: aluno.id || l.aluno_id,
            nome: aluno.nome || `Aluno (${l.aluno_id})`,
            status: aluno.status || aluno.dados?.status || 'ativo',
            foto: aluno.foto || aluno.foto_url || aluno.dados?.foto || null,
            parentesco: l.parentesco,
            isFinanceiro: l.resp_financeiro === true,
            isPedagogico: l.resp_pedagogico === true,
            isOutro: l.resp_outro === true
          }
        })
      }

      return NextResponse.json({
        ...formattedSingle,
        data: [formattedSingle],
        total: 1,
        page: 1,
        limit: 1
      })
    }

    const pageParam = searchParams.get('page')
    const limitParam = searchParams.get('limit')
    const statusParam = (searchParams.get('status') || 'ativo').trim().toLowerCase()
    const isExplicitAll = searchParams.get('all') === 'true'
    const all = isExplicitAll || (!pageParam && !limitParam && !cpfParam && !rfid)

    const page = parseInt(pageParam || '1')
    const limit = parseInt(limitParam || (isExplicitAll ? '1000' : (rfid ? '5' : '10')))
    
    const from = (page - 1) * limit
    const to = from + limit - 1

    const { inactiveRespIds } = await getInactiveOnlyResponsavelIds(supabase)

    let query = supabase
      .from('responsaveis')
      .select('*', { count: 'exact' })

    if (!isStaff) {
      if (!allowedRespIds || allowedRespIds.size === 0) {
        return NextResponse.json({ data: [], total: 0, page, limit })
      }
      query = query.in('id', Array.from(allowedRespIds))
    }

    // Filtrar responsáveis cujos alunos vinculados estão todos inativos (exceto em busca exata por CPF/RFID para reaproveitamento cadastral)
    if (!cpfParam && !rfid) {
      if (statusParam === 'inativo') {
        const inactiveIdList = Array.from(inactiveRespIds)
        if (inactiveIdList.length > 0) {
          query = query.or(`id.in.(${inactiveIdList.join(',')}),dados->>acesso_inativo.eq.true,dados->>auth_status.eq.INATIVO`)
        } else {
          query = query.or('dados->>acesso_inativo.eq.true,dados->>auth_status.eq.INATIVO')
        }
      } else if (statusParam !== 'todos_com_inativos') {
        // Padrão ('ativo' ou 'todos'): oculta responsáveis que possuem apenas alunos inativos
        if (inactiveRespIds.size > 0) {
          query = query.not('id', 'in', `(${Array.from(inactiveRespIds).join(',')})`)
        }
      }
    }

    if (cpfParam) {
      const cleanDigits = cpfParam.replace(/\D/g, '')
      if (cleanDigits) {
        query = query.or(`dados->>cpf.eq.${cleanDigits},dados->>cpf.ilike.%${cleanDigits}%`)
      }
    }

    if (search) {
      const searchClean = search.trim().replace(/[,()"'\\]/g, ' ').replace(/\s+/g, ' ').trim()
      const cleanDigits = search.replace(/\D/g, '')
      if (searchClean) {
        if (cleanDigits.length >= 3) {
          query = query.or(`nome.ilike.%${searchClean}%,email.ilike.%${searchClean}%,telefone.ilike.%${searchClean}%,rfid.ilike.%${searchClean}%,dados->>cpf.ilike.%${cleanDigits}%`)
        } else {
          query = query.or(`nome.ilike.%${searchClean}%,email.ilike.%${searchClean}%,telefone.ilike.%${searchClean}%,rfid.ilike.%${searchClean}%`)
        }
      }
    }

    if (rfid) {
      const cleanRfid = rfid.trim().replace(/[^a-zA-Z0-9_-]/g, '')
      if (cleanRfid) {
        const strippedRfid = cleanRfid.replace(/^0+/, '') || cleanRfid
        const paddedRfid = strippedRfid.padStart(10, '0')
        query = query.or(`rfid.eq."${cleanRfid}",rfid.eq."${strippedRfid}",rfid.eq."${paddedRfid}"`)
      }
    }

    // Filtro por intervalo de datas (cadastro do responsável ou último vínculo de aluno)
    const parseDateBound = (raw: string, isEnd: boolean): string | null => {
      if (!raw) return null
      if (raw.includes('T')) {
        const parsed = new Date(raw)
        return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        const suffix = isEnd ? 'T23:59:59.999Z' : 'T00:00:00.000Z'
        const parsed = new Date(`${raw}${suffix}`)
        return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
      }
      const parsed = new Date(raw)
      return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
    }

    const startBound = parseDateBound(dataInicioParam, false)
    const endBound = parseDateBound(dataFimParam, true)

    if ((startBound || endBound) && !cpfParam && !rfid) {
      if (dataCampoParam === 'vinculo') {
        let vinculoQuery = supabase
          .from('aluno_responsavel')
          .select('responsavel_id')
          .limit(10000)
        if (startBound) vinculoQuery = vinculoQuery.gte('created_at', startBound)
        if (endBound) vinculoQuery = vinculoQuery.lte('created_at', endBound)
        const { data: vinculoRows, error: vinculoErr } = await vinculoQuery
        if (vinculoErr) return NextResponse.json({ error: vinculoErr.message }, { status: 400 })
        const matchedRespIds = Array.from(
          new Set((vinculoRows || []).map((v: any) => String(v.responsavel_id || '').trim()).filter(Boolean))
        )
        if (matchedRespIds.length === 0) {
          return NextResponse.json({ data: [], total: 0, page, limit })
        }
        query = query.in('id', matchedRespIds)
      } else {
        if (startBound) query = query.gte('created_at', startBound)
        if (endBound) query = query.lte('created_at', endBound)
      }
    }

    const applyOrdering = (q: any) => {
      if (orderParam === 'recentes') {
        return q.order('created_at', { ascending: false, nullsFirst: false }).order('nome', { ascending: true })
      }
      if (orderParam === 'antigos') {
        return q.order('created_at', { ascending: true, nullsFirst: false }).order('nome', { ascending: true })
      }
      return q.order('nome', { ascending: true })
    }

    let queryExec = applyOrdering(query)
    let responsaveisData: any[] = []
    let respError: any = null
    let count: number | null = null

    if (!all) {
      const { data, error, count: c } = await queryExec.range(from, to)
      responsaveisData = data || []
      respError = error
      count = c
    } else {
      let hasMore = true
      let offset = 0
      const limitVal = 1000
      while (hasMore) {
        const { data: chunk, error } = await applyOrdering(query)
          .range(offset, offset + limitVal - 1)
        
        if (error) {
          respError = error
          break
        }
        
        if (chunk && chunk.length > 0) {
          responsaveisData.push(...chunk)
          offset += limitVal
          if (chunk.length < limitVal) {
            hasMore = false
          }
        } else {
          hasMore = false
        }
      }
      count = responsaveisData.length
    }

    if (respError) return NextResponse.json({ error: respError.message }, { status: 400 })
    
    if (!responsaveisData || responsaveisData.length === 0) {
      return NextResponse.json({ data: [], total: 0, page, limit })
    }

    // Buscar vínculos em lotes para estes responsáveis
    const respIds = Array.from(new Set(responsaveisData.map((r: any) => String(r.id).trim()).filter(Boolean)))
    const links: any[] = []
    const chunkSize = 150

    if (respIds.length > 0) {
      for (let i = 0; i < respIds.length; i += chunkSize) {
        const chunk = respIds.slice(i, i + chunkSize)
        const { data: chunkLinks, error: linksError } = await supabase
          .from('aluno_responsavel')
          .select('*')
          .in('responsavel_id', chunk)
          .limit(10000)
            
        if (linksError) {
          console.error(`[${new Date().toISOString()}] Error Responsáveis GET (Links Chunk ${i}): ${linksError.message}\n`)
        } else if (chunkLinks) {
          links.push(...chunkLinks)
        }
      }
    }

    // Busca os dados dos alunos manualmente em lotes
    const studentIds = Array.from(new Set(links.map((l: any) => String(l.aluno_id).trim()).filter(Boolean)))
    let students: any[] = []
    
    if (studentIds.length > 0) {
      for (let i = 0; i < studentIds.length; i += chunkSize) {
        const chunk = studentIds.slice(i, i + chunkSize)
        const cleanChunk = chunk.map(c => String(c).trim()).filter(Boolean)
        if (cleanChunk.length > 0) {
          const formatRef = (r: string) => /[ ,()\/]/.test(r) ? `"${r.replace(/"/g, '\\"')}"` : r
          const formattedAll = cleanChunk.map(formatRef).join(',')

          const { data: chunkStudents, error: studentError } = await supabase
            .from('alunos')
            .select('id, nome, matricula, status, foto, foto_url, turma, dados')
            .or(`id.in.(${formattedAll}),matricula.in.(${formattedAll})`)
            .limit(10000)
            
          if (studentError) {
            console.error(`[${new Date().toISOString()}] Error Responsáveis GET (Alunos Chunk ${i}): ${studentError.message}\n`)
          } else if (chunkStudents) {
            students.push(...chunkStudents)
          }
        }
      }
    }

    // Buscar usuários do Supabase Auth (em cache) para preencher ultimoAcesso real mesmo quando inativo
    const allAuthUsers = skipAuthLookup
      ? []
      : await getAllAuthUsersCached().catch(() => [] as any[])
    const authByEmail = new Map<string, any>()
    const authById = new Map<string, any>()
    for (const au of allAuthUsers) {
      if (au?.id) authById.set(String(au.id), au)
      if (au?.email) authByEmail.set(String(au.email).trim().toLowerCase(), au)
    }

    // Formatar dados
    const formattedData = responsaveisData.map((resp: any) => {
      const d = resp.dados || {}
      const respIdStr = String(resp.id).trim()
      const respEmailClean = String(resp.email || d.email || '').trim().toLowerCase()
      const respAuthId = resp.auth_id || d.auth_id || d.user_id
      const matchedAuthUser =
        (respAuthId ? authById.get(String(respAuthId)) : undefined) ||
        (respEmailClean ? authByEmail.get(respEmailClean) : undefined)
      const ultimoAcesso = matchedAuthUser?.last_sign_in_at
        ? new Date(matchedAuthUser.last_sign_in_at).toLocaleDateString('pt-BR')
        : 'Nunca acessou'

      const respLinks = links.filter((l: any) => String(l.responsavel_id).trim() === respIdStr)
      const ultimoVinculoEm = respLinks.reduce<string | null>((latest, l: any) => {
        if (!l?.created_at) return latest
        if (!latest) return l.created_at
        return new Date(l.created_at).getTime() > new Date(latest).getTime() ? l.created_at : latest
      }, null)

      const allLinkedStudents = respLinks
        .map((l: any) => {
          const targetRef = String(l.aluno_id).trim().toLowerCase()
          const targetUnpadded = targetRef.replace(/^0+/, '')
          const aluno = students.find((s: any) => {
            const sId = String(s.id || '').trim().toLowerCase()
            const sMat = String(s.matricula || '').trim().toLowerCase()
            const sCod = String(s.codigo || '').trim().toLowerCase()
            const sDCod = String(s.dados?.codigo || '').trim().toLowerCase()
            const sDCodAlu = String(s.dados?.codigoAluno || '').trim().toLowerCase()
            const sDId = String(s.dados?.id || '').trim().toLowerCase()
            return (
              sId === targetRef || (targetUnpadded && sId.replace(/^0+/, '') === targetUnpadded) ||
              sMat === targetRef || (targetUnpadded && sMat.replace(/^0+/, '') === targetUnpadded) ||
              sCod === targetRef || (targetUnpadded && sCod.replace(/^0+/, '') === targetUnpadded) ||
              sDCod === targetRef || (targetUnpadded && sDCod.replace(/^0+/, '') === targetUnpadded) ||
              sDCodAlu === targetRef || (targetUnpadded && sDCodAlu.replace(/^0+/, '') === targetUnpadded) ||
              sDId === targetRef || (targetUnpadded && sDId.replace(/^0+/, '') === targetUnpadded)
            )
          }) || {}
          const studentInactive = isStudentInactiveStatus(aluno)
          return {
            ...aluno,
            id: aluno.id || l.aluno_id,
            nome: aluno.nome || `Aluno (${l.aluno_id})`,
            status: studentInactive ? 'inativo' : (aluno.status || aluno.dados?.status || 'ativo'),
            inativo: studentInactive,
            foto: aluno.foto || aluno.foto_url || aluno.dados?.foto || null,
            parentesco: l.parentesco,
            isFinanceiro: l.resp_financeiro === true,
            isPedagogico: l.resp_pedagogico === true,
            isOutro: l.resp_outro === true
          }
        })
        .filter((a: any) => a.id || a.nome) || []

      const activeLinkedStudents = allLinkedStudents.filter((a: any) => !a.inativo)
      const isRespInactive =
        inactiveRespIds.has(respIdStr) ||
        isResponsavelAccessBlocked(resp) ||
        (allLinkedStudents.length > 0 && activeLinkedStudents.length === 0)

      // No filtro padrão de ativos, exibe apenas os filhos ativos em alunosVinculados para não exibir vínculos inativos como ativos
      const displayStudents =
        statusParam === 'inativo' || statusParam === 'todos_com_inativos'
          ? allLinkedStudents
          : activeLinkedStudents.length > 0
            ? activeLinkedStudents
            : allLinkedStudents

      return {
        ...resp,
        created_at: resp.created_at || null,
        updated_at: resp.updated_at || null,
        ultimoVinculoEm,
        status: isRespInactive ? 'inativo' : 'ativo',
        acessoInativo: isRespInactive,
        ultimoAcesso,
        alunosAtivosCount: activeLinkedStudents.length,
        alunosInativosCount: allLinkedStudents.length - activeLinkedStudents.length,
        dataNasc: resp.data_nasc || d.dataNasc || d.data_nasc || '',
        diasAcesso: resp.dias_acesso || d.diasAcesso || d.dias_acesso || ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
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
        alunosVinculados: displayStudents,
        todosAlunosVinculados: allLinkedStudents,
      }
    })

    return NextResponse.json({
      data: formattedData,
      total: count || 0,
      page,
      limit
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

// ─── Helper: Preparar dados do responsável para salvar em colunas válidas e dados JSONB ─
function prepareResponsavelData(item: any, existingDados: any = {}) {
  const dados = { ...(existingDados || {}), ...(item.dados || {}) }

  if (item.cpf !== undefined) dados.cpf = String(item.cpf).replace(/\D/g, '')
  if (item.rg !== undefined) dados.rg = String(item.rg).trim()
  if (item.rgOrgaoEmissor !== undefined || item.orgEmissor !== undefined) {
    dados.rgOrgaoEmissor = item.rgOrgaoEmissor || item.orgEmissor || ''
    dados.orgEmissor = dados.rgOrgaoEmissor
  }
  if (item.sexo !== undefined) dados.sexo = item.sexo
  if (item.estadoCivil !== undefined || item.estado_civil !== undefined) {
    dados.estadoCivil = item.estadoCivil || item.estado_civil
  }
  if (item.nacionalidade !== undefined) dados.nacionalidade = item.nacionalidade || 'Brasileira'
  if (item.naturalidade !== undefined) dados.naturalidade = item.naturalidade
  if (item.naturalidadeUf !== undefined) dados.naturalidadeUf = item.naturalidadeUf
  if (item.profissao !== undefined) dados.profissao = item.profissao

  // Endereço Residencial
  if (item.cep !== undefined) dados.cep = item.cep
  if (item.endereco !== undefined || item.logradouro !== undefined) {
    dados.endereco = item.endereco || item.logradouro
    dados.logradouro = dados.endereco
  }
  if (item.numero !== undefined) dados.numero = item.numero
  if (item.complemento !== undefined) dados.complemento = item.complemento
  if (item.bairro !== undefined) dados.bairro = item.bairro
  if (item.cidade !== undefined) dados.cidade = item.cidade
  if (item.uf !== undefined || item.ufEnd !== undefined) {
    dados.uf = item.uf || item.ufEnd
    dados.ufEnd = dados.uf
  }

  // Endereço Comercial
  if (item.comercialEmpresa !== undefined) dados.comercialEmpresa = item.comercialEmpresa
  if (item.comercialTelefone !== undefined) dados.comercialTelefone = item.comercialTelefone
  if (item.comercialCep !== undefined) dados.comercialCep = item.comercialCep
  if (item.comercialEndereco !== undefined) dados.comercialEndereco = item.comercialEndereco
  if (item.comercialNumero !== undefined) dados.comercialNumero = item.comercialNumero
  if (item.comercialComplemento !== undefined) dados.comercialComplemento = item.comercialComplemento
  if (item.comercialBairro !== undefined) dados.comercialBairro = item.comercialBairro
  if (item.comercialCidade !== undefined) dados.comercialCidade = item.comercialCidade
  if (item.comercialUf !== undefined) dados.comercialUf = item.comercialUf

  // Construir dataToSave APENAS com colunas válidas da tabela responsaveis
  const dataToSave: Record<string, any> = { dados }

  if (item.id && String(item.id).trim() !== '' && !String(item.id).startsWith('TEMP-')) {
    dataToSave.id = String(item.id).trim()
  }
  if (item.nome !== undefined) dataToSave.nome = item.nome
  if (item.email !== undefined) dataToSave.email = item.email ? String(item.email).trim().toLowerCase() : null
  if (item.telefone !== undefined) dataToSave.telefone = item.telefone
  if (item.celular !== undefined) dataToSave.celular = item.celular
  if (item.rfid !== undefined) dataToSave.rfid = item.rfid
  if (item.codigo !== undefined) dataToSave.codigo = item.codigo
  if (item.proibido !== undefined) dataToSave.proibido = item.proibido === true
  
  const dataNasc = item.dataNasc || item.data_nasc
  if (dataNasc !== undefined) dataToSave.data_nasc = dataNasc || null
  
  const diasAcesso = item.diasAcesso || item.dias_acesso
  if (diasAcesso !== undefined) dataToSave.dias_acesso = diasAcesso
  
  const estadoCivil = item.estadoCivil || item.estado_civil
  if (estadoCivil !== undefined) dataToSave.estado_civil = estadoCivil
  
  if (item.profissao !== undefined) dataToSave.profissao = item.profissao

  return dataToSave
}

// ─── POST: Criar ou atualizar responsável ─────────────────────────────────────
export async function POST(request: Request) {
  const { user, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()

    if (Array.isArray(body)) {
      return NextResponse.json({ error: 'Este endpoint aceita apenas um objeto, não um array.' }, { status: 400 })
    }

    const item = body
    const dataToSave = prepareResponsavelData(item)
    
    const { data: queryData, error } = await supabase
      .from('responsaveis')
      .insert(dataToSave)
      .select()
    
    if (error) throw new Error(error.message)
    
    const data = queryData && queryData.length > 0 ? queryData[0] : null
    if (!data) throw new Error('Nenhum dado retornado após salvar')
    
    // Salvar vínculos se existirem
    let links: any[] = []
    const alunosVinculados = item.alunos_vinculados || item.alunosVinculados
    if (alunosVinculados && Array.isArray(alunosVinculados)) {
      links = alunosVinculados.map((v: any) => ({
        aluno_id: String(v.aluno_id || v.id).trim(),
        responsavel_id: String(data.id).trim(),
        parentesco: v.parentesco || item.parentesco || 'mae',
        resp_pedagogico: v.resp_pedagogico ?? item.isPedagogico ?? true,
        resp_financeiro: v.resp_financeiro ?? item.isFinanceiro ?? true,
        resp_outro: v.resp_outro ?? item.isOutro ?? false
      }))
      
      if (links.length > 0) {
        const { error: linkError } = await supabase.from('aluno_responsavel').insert(links)
        if (linkError) throw new Error(linkError.message)
      }
    }

    return NextResponse.json({ ...data, insertedLinks: links }, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

// ─── PUT: Atualizar responsável ──────────────────────────────────────────────
export async function PUT(request: Request) {
  const { user, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id') || body.id

    if (!id) return NextResponse.json({ error: 'ID é obrigatório para atualização' }, { status: 400 })

    const alunos_vinculados = body.alunos_vinculados || body.alunosVinculados

    const { data: existingResp } = await supabase
      .from('responsaveis')
      .select('id, nome, email, auth_id, dados')
      .eq('id', id)
      .maybeSingle()

    const dataToSave = prepareResponsavelData(body, existingResp?.dados)
    delete dataToSave.id // id é usado na cláusula .eq('id', id)

    const oldEmail = extractResponsavelEmail(existingResp)
    const nextEmail = normalizeEmail(dataToSave.email ?? dataToSave.dados?.email ?? oldEmail)
    if (nextEmail && nextEmail !== oldEmail) {
      const conflict = await findEmailConflict(nextEmail, {
        responsavelId: String(id),
        authUserId: existingResp?.auth_id || existingResp?.dados?.auth_id || null,
      })
      if (conflict.conflict) {
        return NextResponse.json({ error: conflict.message }, { status: 400 })
      }
    }
    
    const { data: queryData, error } = await supabase
      .from('responsaveis')
      .update(dataToSave)
      .eq('id', id)
      .select()
    
    if (error) throw new Error(error.message)
    
    const data = queryData && queryData.length > 0 ? queryData[0] : null
    if (!data) throw new Error('Responsável não encontrado ou não atualizado')

    await syncResponsavelAuthOnEmailChange({
      responsavelId: String(data.id),
      oldEmail: existingResp?.email || null,
      newEmail: data.email || null,
      nome: data.nome || existingResp?.nome || null,
      existingAuthId: existingResp?.auth_id || existingResp?.dados?.auth_id || data.auth_id || null,
    })
    clearAuthGuardCache()
    
    // Atualizar vínculos
    let links: any[] = []
    if (alunos_vinculados && Array.isArray(alunos_vinculados)) {
      // Remove vínculos antigos primeiro
      await supabase.from('aluno_responsavel').delete().eq('responsavel_id', data.id)
      
      links = alunos_vinculados.map((v: any) => ({
        aluno_id: String(v.aluno_id || v.id).trim(),
        responsavel_id: String(data.id).trim(),
        parentesco: v.parentesco || 'mae',
        resp_pedagogico: v.resp_pedagogico ?? true,
        resp_financeiro: v.resp_financeiro ?? true,
        resp_outro: v.resp_outro ?? false
      }))
      
      if (links.length > 0) {
        const { error: linkError } = await supabase.from('aluno_responsavel').insert(links)
        if (linkError) throw new Error(linkError.message)
      }

      // Se o responsável editado tiver email, verifica se restou algum vínculo pedagógico ou financeiro
      if (data.email) {
        const hasActiveLink = links.some((l: any) => l.resp_financeiro === true || l.resp_pedagogico === true)
        
        if (!hasActiveLink) {
          await syncResponsavelAuthOnEmailChange({
            responsavelId: String(data.id),
            oldEmail: data.email,
            newEmail: null,
            existingAuthId: data.auth_id || data.dados?.auth_id || existingResp?.auth_id || null,
          })
          clearAuthGuardCache()
        }
      }
    }

    return NextResponse.json({ ...data, insertedLinks: links })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

// ─── PATCH: Atualização rápida de contato/telefone (sem reprocessar Auth) ────
export async function PATCH(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()
    const id = String(body?.id || '').trim()
    if (!id) {
      return NextResponse.json({ error: 'ID do responsável é obrigatório.' }, { status: 400 })
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('responsaveis')
      .select('id, telefone, celular, dados')
      .eq('id', id)
      .maybeSingle()

    if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 400 })
    if (!existing) return NextResponse.json({ error: 'Responsável não encontrado.' }, { status: 404 })

    const updatePayload: Record<string, any> = {}
    const nextDados = { ...(existing.dados || {}) }

    if (body.telefone !== undefined) {
      const tel = String(body.telefone ?? '').trim()
      updatePayload.telefone = tel
      nextDados.telefone = tel
    }
    if (body.celular !== undefined) {
      const cel = String(body.celular ?? '').trim()
      updatePayload.celular = cel
      nextDados.celular = cel
    }
    updatePayload.dados = nextDados

    const { data: updated, error: updateErr } = await supabase
      .from('responsaveis')
      .update(updatePayload)
      .eq('id', id)
      .select('id, telefone, celular, updated_at')
      .single()

    if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 400 })
    return NextResponse.json({ ok: true, data: updated })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Erro ao atualizar telefone.' }, { status: 400 })
  }
}

// ─── DELETE: Remover responsável ──────────────────────────────────────────────
export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    
    if (!id) return NextResponse.json({ error: 'ID obrigatório' }, { status: 400 })

    // Busca o email do responsável antes de deletar
    const { data: resp } = await supabase.from('responsaveis').select('email, auth_id, dados').eq('id', id).maybeSingle()
    const email = resp?.email

    // Remove vínculos primeiro
    await supabase.from('aluno_responsavel').delete().eq('responsavel_id', id)
    
    // Remove o responsável
    const { error } = await supabase.from('responsaveis').delete().eq('id', id)

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    // Localiza e remove sua credencial no Supabase Auth (apenas se não for colaborador ativo ou outro cadastro)
    await syncResponsavelAuthOnEmailChange({
      responsavelId: String(id),
      oldEmail: email || null,
      newEmail: null,
      existingAuthId: resp?.auth_id || resp?.dados?.auth_id || null,
    })
    clearAuthGuardCache()

    return NextResponse.json({ ok: true })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
