import { checkIsAdmin, checkIsStaffManagement, checkIsCollaboratorOrTeacher } from '@/lib/chatPermissions'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'

export interface GroupMembershipStatus {
  isMember: boolean
  hasLeft: boolean
  leftAt: string | null
}

/**
 * Sincroniza e resolve o status de participação de grupos para usuários colaboradores.
 * Se o colaborador NÃO estiver mais na turma (removido de colaboradoresIds em agenda_grupos),
 * detecta automaticamente e atualiza left_at na tabela chat_participants, garantindo que:
 * - A conversa anterior continue visível para ele até o momento em que ele saiu.
 * - Mensagens enviadas após a saída NUNCA apareçam para ele.
 * - A contagem de não lidos para essa conversa seja zerada e não incremente mais.
 */
export async function syncAndResolveGroupMemberships(
  supabase: any,
  userIds: string[],
  cargo?: string | null,
  perfil?: string | null
): Promise<{
  isEquipeEscolar: boolean
  activeGroupIds: Set<string>
  activeTurmaIds: Set<string>
  groupStatusByConvId: Map<string, GroupMembershipStatus>
}> {
  const isColab = checkIsCollaboratorOrTeacher(cargo, perfil)
  const isEquipeEscolar = checkIsAdmin(perfil, cargo) || checkIsStaffManagement(cargo, perfil)
  const activeGroupIds = new Set<string>()
  const activeTurmaIds = new Set<string>()
  const groupStatusByConvId = new Map<string, GroupMembershipStatus>()

  // Responsáveis, familiares e alunos NUNCA saem de turmas através do controle de colaboradores
  if (userIds.length === 0 || !isColab) {
    return { isEquipeEscolar, activeGroupIds, activeTurmaIds, groupStatusByConvId }
  }

  // 1. Carregar todos os grupos via cache compartilhado (evita scan em cada polling de 60s)
  let allGrupos: any[] = []
  try {
    const cached = await getCachedTurmasAndGrupos()
    allGrupos = cached.allGrupos || []
  } catch {
    const { data } = await supabase.from('agenda_grupos').select('id, dados')
    allGrupos = data || []
  }

  if (allGrupos.length > 0) {
    allGrupos.forEach((g: any) => {
      const cIds = Array.isArray(g.dados?.colaboradoresIds) ? g.dados.colaboradoresIds.map(String) : []
      if (userIds.some(uid => cIds.includes(String(uid)))) {
        if (g.id) activeGroupIds.add(String(g.id))
        const tId = g.dados?.syncId || g.dados?.turma_id
        if (tId) activeTurmaIds.add(String(tId))
      }
    })
  }

  // Se for equipe escolar/gestão geral, eles têm acesso global a todas as turmas (não saem de turmas)
  if (isEquipeEscolar) {
    return { isEquipeEscolar, activeGroupIds, activeTurmaIds, groupStatusByConvId }
  }

  // 2. Buscar participações do usuário em conversas de grupo
  const { data: myGroupParts } = await supabase
    .from('chat_participants')
    .select('id, conversation_id, user_id, user_perfil, left_at, unread_count, last_read_at, chat_conversations!inner(id, type, grupo_id, turma_id)')
    .in('user_id', userIds)
    .eq('chat_conversations.type', 'group')

  if (!myGroupParts || myGroupParts.length === 0) {
    return { isEquipeEscolar, activeGroupIds, activeTurmaIds, groupStatusByConvId }
  }

  const restoreIds: string[] = []
  const zeroUnreadIds: string[] = []
  const needLastMsgParts: any[] = []

  for (const part of myGroupParts) {
    const conv = part.chat_conversations
    if (!conv) continue

    const partPerfil = (part.user_perfil || '').toLowerCase().trim()
    const isFamilyPart = ['família', 'familia', 'responsável', 'responsavel', 'aluno'].some(k => partPerfil.includes(k))
    if (isFamilyPart) {
      if (part.left_at) restoreIds.push(part.id)
      continue
    }

    const isMemberNow =
      (conv.grupo_id && activeGroupIds.has(String(conv.grupo_id))) ||
      (conv.turma_id && (activeTurmaIds.has(String(conv.turma_id)) || activeGroupIds.has(String(conv.turma_id))))

    if (isMemberNow) {
      if (part.left_at) restoreIds.push(part.id)
      groupStatusByConvId.set(conv.id, {
        isMember: true,
        hasLeft: false,
        leftAt: null
      })
    } else if (part.left_at) {
      if (part.unread_count > 0) {
        zeroUnreadIds.push(part.id)
        part.unread_count = 0
      }
      groupStatusByConvId.set(conv.id, {
        isMember: false,
        hasLeft: true,
        leftAt: part.left_at
      })
    } else {
      needLastMsgParts.push(part)
    }
  }

  const batchWrites: Promise<any>[] = []
  if (restoreIds.length > 0) {
    batchWrites.push(supabase.from('chat_participants').update({ left_at: null }).in('id', restoreIds))
  }
  if (zeroUnreadIds.length > 0) {
    batchWrites.push(supabase.from('chat_participants').update({ unread_count: 0 }).in('id', zeroUnreadIds))
  }

  if (needLastMsgParts.length > 0) {
    await Promise.all(
      needLastMsgParts.map(async (part) => {
        const conv = part.chat_conversations
        const { data: lastMyMsg } = await supabase
          .from('chat_messages')
          .select('created_at')
          .eq('conversation_id', conv.id)
          .in('sender_id', userIds)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        let effectiveLeftAt: string
        if (lastMyMsg?.created_at) {
          const d = new Date(lastMyMsg.created_at)
          d.setSeconds(d.getSeconds() + 1)
          effectiveLeftAt = d.toISOString()
        } else if (part.last_read_at) {
          effectiveLeftAt = part.last_read_at
        } else {
          effectiveLeftAt = new Date().toISOString()
        }

        batchWrites.push(
          supabase
            .from('chat_participants')
            .update({ left_at: effectiveLeftAt, unread_count: 0 })
            .eq('id', part.id)
        )
        part.left_at = effectiveLeftAt
        part.unread_count = 0

        groupStatusByConvId.set(conv.id, {
          isMember: false,
          hasLeft: true,
          leftAt: effectiveLeftAt
        })
      })
    )
  }

  if (batchWrites.length > 0) {
    await Promise.all(batchWrites)
  }

  return { isEquipeEscolar, activeGroupIds, activeTurmaIds, groupStatusByConvId }
}

export async function syncTurmaParticipants(
  supabase: any,
  convId: string,
  grupoId?: string | null,
  turmaId?: string | null
) {
  try {
    let grp: any = null
    if (grupoId) {
      const { data } = await supabase.from('agenda_grupos').select('id, dados').eq('id', grupoId).maybeSingle()
      grp = data
    } else if (turmaId) {
      const cleanTId = String(turmaId).replace(/^sync-/, '')
      const { data } = await supabase
        .from('agenda_grupos')
        .select('id, dados')
        .or(`dados->>syncId.eq."${turmaId}",dados->>turma_id.eq."${turmaId}",dados->>syncId.eq."${cleanTId}",dados->>turma_id.eq."${cleanTId}"`)
        .maybeSingle()
      grp = data
    }

    if (!grp) return

    const colabIds: string[] = Array.isArray(grp.dados?.colaboradoresIds) ? grp.dados.colaboradoresIds.map(String) : []
    const alunoIds: string[] = Array.isArray(grp.dados?.alunosIds) ? grp.dados.alunosIds.map(String) : []

    const participantsToUpsert: any[] = []

    // 1. Colaboradores da turma -> role: 'admin' (podem enviar mensagens)
    colabIds.forEach(cId => {
      participantsToUpsert.push({
        conversation_id: convId,
        user_id: cId,
        user_name: 'Educador(a)',
        user_perfil: 'Colaborador',
        user_role: 'admin'
      })
    })

    // 2. Alunos da turma -> role: 'observer' (leitura permitida pela constraint do banco)
    alunoIds.forEach(aId => {
      participantsToUpsert.push({
        conversation_id: convId,
        user_id: aId,
        user_name: 'Aluno',
        user_perfil: 'Aluno',
        user_role: 'observer'
      })
    })

    // 3. Responsáveis dos alunos -> role: 'observer'
    if (alunoIds.length > 0) {
      // Filtrar apenas identificadores válidos para evitar erro 22P02 caso aluno_id na tabela seja UUID
      const validAlunoUuids = alunoIds.filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id).trim()))
      const searchAlunoIds = validAlunoUuids.length > 0 ? validAlunoUuids : alunoIds

      const { data: links } = await supabase
        .from('aluno_responsavel')
        .select('responsavel_id')
        .in('aluno_id', searchAlunoIds)

      if (links) {
        const uniqueRespIds = Array.from(new Set(links.map((l: any) => String(l.responsavel_id))))
        uniqueRespIds.forEach(rId => {
          participantsToUpsert.push({
            conversation_id: convId,
            user_id: rId,
            user_name: 'Família',
            user_perfil: 'Responsável',
            user_role: 'observer'
          })
        })
      }
    }

    if (participantsToUpsert.length > 0) {
      await supabase
        .from('chat_participants')
        .upsert(participantsToUpsert, { onConflict: 'conversation_id,user_id', ignoreDuplicates: true })
    }
  } catch (err) {
    console.warn('Erro ao sincronizar participantes da turma:', err)
  }
}
