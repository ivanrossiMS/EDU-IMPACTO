import { NextResponse, after } from 'next/server'
import { requireStaff, resolveUserRole, resolveFamilyScope } from '@/lib/server/authGuard'
import { createProtectedClient } from '@/lib/server/supabaseAuthFactory'
import { supabaseServer } from '@/lib/supabaseServer'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getLoggedUserAccessStartDate } from '@/lib/server/visibility'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { getResponsavelIdsForTargets, getStudentTargetsForComunicados, checkResponsavelRelationship } from '@/lib/server/notificationHelper'
import { deleteStorageFilesByUrls } from '@/lib/upload/storageServer'
import { getAlunoTodasTurmasEGruposComHistorico, getAlunoVinculosComPeriodo, canStudentViewMomento, isAlunoCursandoTurma, resolveTurmaForGrupo } from '@/lib/studentTurmaUtils'
import { formatFriendlyStudentName } from '@/lib/studentNameHelper'
import { getCachedTurmasAndGrupos, getCachedEquipes } from '@/lib/server/turmasGruposCache'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 60

export async function GET(request: Request) {
  const { user, dbUser, isStaff, perfil: effectivePerfil, cargo: effectiveCargo, errorResponse } = await resolveUserRole(request)
  if (errorResponse || !user) return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })

  try {
    const supabase = supabaseServer; // Bypass RLS as we manually enforce strict filtering in this route
    const { searchParams } = new URL(request.url)
    const limitParam = searchParams.get('limit')
    const offsetParam = searchParams.get('offset')
    const limit = limitParam ? parseInt(limitParam, 10) : 30
    const offset = offsetParam ? parseInt(offsetParam, 10) : 0
    const alunoId = searchParams.get('aluno_id')
    const idParam = searchParams.get('id')
    const colaboradorId = searchParams.get('colaborador_id') || searchParams.get('espelhar_colaborador')
    const scopeParam = searchParams.get('scope') || searchParams.get('admin')

    const perfisMasterAdmin = ['administrador master', 'administrador', 'admin', 'diretor geral', 'diretora geral', 'master'];
    const isAdmin = isStaff && perfisMasterAdmin.some(p => p === (effectivePerfil || '').toLowerCase() || p === (effectiveCargo || '').toLowerCase());

    const familyScope = await resolveFamilyScope(user);
    const hasDualRole = isStaff && (familyScope.alunoIds.size > 0 || familyScope.responsavelIds.size > 0 || Boolean(dbUser?.dados?.responsavel_id));

    const isFamilyOrStudentProfile = (
      !isStaff ||
      (Boolean(alunoId) && hasDualRole)
    );

    // BLINDAGEM IDOR: Se for perfil de família ou aluno, validar obrigatoriamente a relação (com cache em resolveFamilyScope)
    if (isFamilyOrStudentProfile) {
      if (!alunoId) {
        return NextResponse.json({ error: 'Acesso negado: ID do aluno não informado.' }, { status: 403 });
      }

      const cleanAlunoId = String(alunoId).replace(/^(a_|_ALU)/, '').trim();
      let isAuthorized = familyScope.alunoIds.has(cleanAlunoId) || familyScope.alunoIds.has(String(alunoId).trim());

      if (!isAuthorized) {
        const candidateRespIds = new Set<string>();
        if (user.app_metadata?.responsavel_id) candidateRespIds.add(String(user.app_metadata.responsavel_id));
        if (user.app_metadata?.aluno_id) candidateRespIds.add(String(user.app_metadata.aluno_id));
        if (user.id) candidateRespIds.add(String(user.id));
        if (dbUser?.id) candidateRespIds.add(String(dbUser.id));
        if (dbUser?.dados?.responsavel_id) candidateRespIds.add(String(dbUser.dados.responsavel_id));
        if (dbUser?.dados?.aluno_id) candidateRespIds.add(String(dbUser.dados.aluno_id));
        for (const rId of familyScope.responsavelIds) candidateRespIds.add(String(rId));

        for (const checkId of candidateRespIds) {
          const hasRel = await checkResponsavelRelationship(checkId, alunoId, user.email);
          if (hasRel) {
            isAuthorized = true;
            break;
          }
        }
      }

      if (!isAuthorized) {
        return NextResponse.json({ error: 'Acesso negado: Você não tem permissão para visualizar dados deste aluno.' }, { status: 403 });
      }
    }

    let accessStartDate = await getLoggedUserAccessStartDate(false, user);

    // Filtragem segura no Backend
    const studentTurmaNames = new Set<string>();
    const studentTurmaIds = new Set<string>();
    const studentGroupNames = new Set<string>();
    const studentGroupIds = new Set<string>();
    let scopedAlunoData: any = null;
    let scopedAllTurmas: any[] = [];
    let alunoOrFilter: string | null = null;
    let staffOrFilter: string | null = null;
    let staffFilterContext: {
      isMasterAdmin: boolean;
      candidateUserIds: Set<string>;
      matchedGroupNames: Set<string>;
      matchedGroupIds: Set<string>;
      matchedSyncTurmaIds: Set<string>;
    } | null = null;

    if (alunoId) {
      let resolvedTargets: string[] = [];
      const [alunoRes, { allTurmas, allGrupos }] = await Promise.all([
        supabase.from('alunos').select('id, turma, created_at, dados').eq('id', alunoId).maybeSingle(),
        getCachedTurmasAndGrupos()
      ]);

      const alunoData = alunoRes.data;
      scopedAlunoData = alunoData;
      scopedAllTurmas = allTurmas;

      if (alunoData) {
        resolvedTargets = getAlunoTodasTurmasEGruposComHistorico(alunoData, allTurmas, allGrupos);

        // Mapear todas as turmas (cursando e históricas) com seus períodos de vigência
        const vinculos = getAlunoVinculosComPeriodo(alunoData, undefined, allTurmas);
        vinculos.forEach(v => {
          if (v.turmaNome) studentTurmaNames.add(String(v.turmaNome).trim());
          if (v.turmaId) studentTurmaIds.add(String(v.turmaId).trim());
        });

        // Mapear turmas cursando do aluno
        allTurmas.forEach((t: any) => {
          if (isAlunoCursandoTurma(alunoData, t, t.ano, allTurmas)) {
            if (t.nome) studentTurmaNames.add(String(t.nome).trim());
            if (t.id != null) studentTurmaIds.add(String(t.id).trim());
            if (t.codigo) studentTurmaIds.add(String(t.codigo).trim());
          }
        });
        if (alunoData.turma) {
          studentTurmaIds.add(String(alunoData.turma).trim());
          const matchTurma = allTurmas.find((t: any) => String(t.id) === String(alunoData.turma) || String(t.codigo) === String(alunoData.turma) || t.nome === alunoData.turma);
          if (matchTurma?.nome) studentTurmaNames.add(String(matchTurma.nome).trim());
        }
        const alunoTurmaNome = (alunoData as any).turma_nome || alunoData.dados?.turma_nome;
        if (alunoTurmaNome) {
          studentTurmaNames.add(String(alunoTurmaNome).trim());
        }

        // Mapear grupos do aluno (incluindo grupos de turmas ativas e turmas históricas, sem colisão de nomes entre anos)
        const cleanId = String(alunoId).replace(/^(a_|_ALU)/, '');
        allGrupos.forEach((g: any) => {
          let aIds = g.dados?.alunosIds || g.alunosIds || [];
          if (typeof aIds === 'string') {
            try { aIds = JSON.parse(aIds); } catch { aIds = []; }
          }
          const isMember = (Array.isArray(aIds) ? aIds : []).some(
            (id: any) => String(id).replace(/^(a_|_ALU)/, '') === cleanId
          );
          const gSyncRaw = String(g.dados?.syncId || g.syncId || '').trim();
          const gSyncId = gSyncRaw.replace(/^sync-/, '');
          const isSyncedGroup = Boolean(gSyncRaw || String(g.id || '').startsWith('sync-'));
          const gNome = g.dados?.nome || g.nome;
          const gAno = String(g.dados?.ano ?? g.ano ?? '').trim();
          const gTurmaRef = resolveTurmaForGrupo(g, allTurmas);
          const isCursando = gTurmaRef ? isAlunoCursandoTurma(alunoData, gTurmaRef, g.dados?.ano || g.ano || gTurmaRef.ano, allTurmas) : false;
          const isHistoricalGroup = vinculos.some(v => {
            if (isSyncedGroup || gTurmaRef) {
              return (
                (gSyncRaw && (gSyncRaw === `sync-${v.turmaId}` || g.id === `sync-${v.turmaId}` || gSyncId === String(v.turmaId))) ||
                (gTurmaRef && String(gTurmaRef.id) === String(v.turmaId))
              );
            }
            const sameYear = !gAno || !v.anoLetivo || gAno === String(v.anoLetivo).trim();
            return sameYear && Boolean(v.turmaNome && v.turmaNome === gNome);
          });

          if (isMember || isCursando || isHistoricalGroup) {
            if (gNome) studentGroupNames.add(String(gNome).trim());
            if (g.id != null) {
              const rawGId = String(g.id).trim();
              studentGroupIds.add(rawGId);
              studentGroupIds.add(rawGId.replace(/^(?:t_|g_|sync-)+/i, '').trim());
            }
            if (gSyncId) studentGroupIds.add(gSyncId);
          }
        });
      }

      const cleanAlunoId = String(alunoId).replace(/^(a_|_ALU)/, '');
      const conditions: string[] = [];

      // Momentos públicos para toda a escola
      conditions.push(`dados->targetClasses.cs.["Todos"]`);
      conditions.push(`dados->targetClasses.cs.["todos"]`);
      conditions.push(`dados->targetClasses.cs.["TODOS"]`);
      conditions.push(`dados->targetClasses.cs.["Toda a escola"]`);
      conditions.push(`dados->targetClasses.cs.["Toda a Escola"]`);
      conditions.push(`dados->targetClasses.cs.["toda a escola"]`);
      conditions.push(`dados->targetClasses.cs.["Todas"]`);
      conditions.push(`dados->targetClasses.cs.["todas"]`);
      conditions.push(`dados->targetClasses.cs.["Institucional"]`);
      conditions.push(`dados->>destino.eq.todos`);

      // Se tiver aluno especifico
      conditions.push(`dados->alunosIds.cs.["${cleanAlunoId}"]`);
      conditions.push(`dados->alunosIds.cs.["a_${cleanAlunoId}"]`);
      conditions.push(`dados->alunosIds.cs.["_ALU${cleanAlunoId}"]`);
      conditions.push(`dados->targetStudents.cs.["${cleanAlunoId}"]`);

      // Incluir todas as turmas e grupos ativos do aluno no filtro (tanto por nome quanto por ID)
      resolvedTargets.forEach(target => {
        if (!target) return;
        const tStr = String(target).trim();
        conditions.push(`dados->targetClasses.cs.["${tStr}"]`);
        conditions.push(`dados->targetClassesIds.cs.["${tStr}"]`);
        if (/^\d+$/.test(tStr)) {
          conditions.push(`dados->targetClassesIds.cs.["t_${tStr}"]`);
          conditions.push(`dados->targetClassesIds.cs.["g_${tStr}"]`);
        }
      });

      studentGroupNames.forEach(gName => {
        conditions.push(`dados->grupos.cs.["${gName}"]`);
        conditions.push(`dados->targetGrupos.cs.["${gName}"]`);
      });

      alunoOrFilter = conditions.join(',');
    } else if ((scopeParam === 'admin' || scopeParam === 'true') && isAdmin) {
      // Escopo Administrativo Geral (/agenda-digital/admin/momentos):
      // Administradores Master / Direção visualizam todos os momentos da instituição para gestão/auditoria.
    } else if (colaboradorId || !isFamilyOrStudentProfile) {
      // Feed do Colaborador (inclui Administrador Master acessando a agenda de colaborador):
      // O Administrador Master não recebe tudo no feed; apenas o que foi MARCADO diretamente
      // (colaboradoresIds, funcionariosIds), o que ele próprio criou (authorId), seus grupos/turmas, ou momentos globais.
      const candidateUserIds = new Set<string>();
      let userEmail = '';
      let userNome = '';

      if (colaboradorId) {
        candidateUserIds.add(String(colaboradorId));
        const { data: colabUsers } = await supabase
          .from('system_users')
          .select('id, email, nome, auth_id, dados')
          .or(`id.eq."${colaboradorId}",auth_id.eq."${colaboradorId}"`)
          .limit(5);

        if (colabUsers && colabUsers.length > 0) {
          colabUsers.forEach((cu: any) => {
            if (cu.id) candidateUserIds.add(String(cu.id));
            if (cu.auth_id) candidateUserIds.add(String(cu.auth_id));
            if (cu.email) userEmail = String(cu.email).trim().toLowerCase();
            if (cu.nome) userNome = String(cu.nome).trim().toLowerCase();
            if (cu.dados?.auth_id) candidateUserIds.add(String(cu.dados.auth_id));
            if (cu.dados?.uid_legacy) candidateUserIds.add(String(cu.dados.uid_legacy));
          });
        }
      } else {
        candidateUserIds.add(String(user.id));
        if (user.user_metadata?.uid_legacy) candidateUserIds.add(String(user.user_metadata.uid_legacy));
        if (user.user_metadata?.id) candidateUserIds.add(String(user.user_metadata.id));
        if (user.user_metadata?.colaborador_id) candidateUserIds.add(String(user.user_metadata.colaborador_id));
        if (user.user_metadata?.system_user_id) candidateUserIds.add(String(user.user_metadata.system_user_id));

        userEmail = (user.email || user.user_metadata?.email || '').trim().toLowerCase();
        userNome = (user.user_metadata?.nome || '').trim().toLowerCase();

        let sysUserQuery = supabase.from('system_users').select('id, email, nome, dados');
        if (userEmail) {
          sysUserQuery = sysUserQuery.or(`id.eq."${user.id}",email.ilike."${userEmail}"`);
        } else {
          sysUserQuery = sysUserQuery.eq('id', user.id);
        }
        const { data: sysUsers } = await sysUserQuery.limit(5);
        if (sysUsers && sysUsers.length > 0) {
          sysUsers.forEach((su: any) => {
            if (su.id) candidateUserIds.add(String(su.id));
            if (su.dados?.auth_id) candidateUserIds.add(String(su.dados.auth_id));
          });
        }
      }

      const conditions: string[] = [];
      // Momentos globais da escola e equipe escolar
      conditions.push(`dados->targetClasses.cs.["Toda a escola"]`);
      conditions.push(`dados->targetClasses.cs.["Toda a Escola"]`);
      conditions.push(`dados->targetClasses.cs.["Todos"]`);
      conditions.push(`dados->targetClasses.cs.["Todas"]`);
      conditions.push(`dados->targetClasses.cs.["Equipe Escolar"]`);
      conditions.push(`dados->targetClasses.cs.["Equipe"]`);
      conditions.push(`dados->targetClasses.cs.["Institucional"]`);

      candidateUserIds.forEach(cId => {
        const clean = cId.replace(/^f_?/, '');
        conditions.push(`dados->funcionariosIds.cs.["${cId}"]`);
        conditions.push(`dados->funcionariosIds.cs.["${clean}"]`);
        conditions.push(`dados->funcionariosIds.cs.["f_${clean}"]`);
        conditions.push(`dados->colaboradoresIds.cs.["${cId}"]`);
        conditions.push(`dados->colaboradoresIds.cs.["${clean}"]`);
        conditions.push(`dados->colaboradoresIds.cs.["f_${clean}"]`);
        conditions.push(`dados->>authorId.eq.${cId}`);
        conditions.push(`dados->>authorId.eq.${clean}`);
      });

      // Buscar grupos da agenda e equipes via cache em memória (TTL 60s + dedup in-flight)
      const [{ allTurmas: myTurmas, allGrupos: allGroups }, allEquipes] = await Promise.all([
        getCachedTurmasAndGrupos(),
        getCachedEquipes()
      ]);
      const matchedGroupNames = new Set<string>();
      const matchedNonSyncGroupNames = new Set<string>();
      const matchedGroupIds = new Set<string>();
      const matchedSyncTurmaIds = new Set<string>();

      allGroups.forEach((g: any) => {
        const gDados = g.dados || {};
        let colabs = gDados.colaboradoresIds || g.colaboradoresIds || [];
        if (typeof colabs === 'string') {
          try { colabs = JSON.parse(colabs); } catch { colabs = []; }
        }
        if (!Array.isArray(colabs)) colabs = [];

        const isMember = colabs.some((cid: any) => {
          const cleanC = String(typeof cid === 'object' ? (cid.id || cid.usuarioId || '') : cid).replace(/^f_?/, '').trim().toLowerCase();
          const cNome = typeof cid === 'object' ? String(cid.nome || '').trim().toLowerCase() : '';
          return Array.from(candidateUserIds).some(uid => {
            const cleanUid = uid.replace(/^f_?/, '').trim().toLowerCase();
            return cleanC === cleanUid || (userEmail && cleanC === userEmail);
          }) || (userNome && cNome && cNome === userNome);
        });

        if (isMember) {
          const gNome = gDados.nome || g.nome;
          const syncId = String(gDados.syncId || g.syncId || g.id || '');
          const isSyncedGroup = syncId.startsWith('sync-');
          if (isSyncedGroup) {
            matchedSyncTurmaIds.add(syncId.replace('sync-', ''));
          } else if (gNome) {
            matchedNonSyncGroupNames.add(gNome);
          }
          if (gNome && !isSyncedGroup) matchedGroupNames.add(gNome);
          matchedGroupIds.add(String(g.id));
        }
      });

      allEquipes.forEach((e: any) => {
        const eDados = e.dados || {};
        let membros = eDados.membrosIds || eDados.colaboradoresIds || e.membrosIds || e.colaboradoresIds || [];
        if (typeof membros === 'string') {
          try { membros = JSON.parse(membros); } catch { membros = []; }
        }
        if (!Array.isArray(membros)) membros = [];

        const isMember = membros.some((cid: any) => {
          const cleanC = String(typeof cid === 'object' ? (cid.id || cid.usuarioId || '') : cid).replace(/^f_?/, '').trim().toLowerCase();
          const cNome = typeof cid === 'object' ? String(cid.nome || '').trim().toLowerCase() : '';
          return Array.from(candidateUserIds).some(uid => {
            const cleanUid = uid.replace(/^f_?/, '').trim().toLowerCase();
            return cleanC === cleanUid || (userEmail && cleanC === userEmail);
          }) || (userNome && cNome && cNome === userNome);
        });

        if (isMember) {
          const eNome = eDados.nome || e.nome;
          if (eNome) matchedGroupNames.add(eNome);
          matchedGroupIds.add(String(e.id));
        }
      });

      matchedGroupNames.forEach(nome => {
        conditions.push(`dados->targetClasses.cs.["${nome}"]`);
        conditions.push(`dados->grupos.cs.["${nome}"]`);
        conditions.push(`dados->targetGrupos.cs.["${nome}"]`);
      });

      matchedGroupIds.forEach(id => {
        const cleanId = id.replace(/^[tg]_?/, '');
        conditions.push(`dados->targetClassesIds.cs.["${id}"]`);
        conditions.push(`dados->targetClassesIds.cs.["${cleanId}"]`);
        conditions.push(`dados->targetClassesIds.cs.["g_${cleanId}"]`);
        conditions.push(`dados->gruposIds.cs.["${id}"]`);
        conditions.push(`dados->gruposIds.cs.["${cleanId}"]`);
      });

      if (matchedSyncTurmaIds.size > 0 || matchedNonSyncGroupNames.size > 0) {
        if (myTurmas) {
          myTurmas.forEach(t => {
            const tId = String(t.id);
            const tNomeLower = String(t.nome).trim().toLowerCase();
            if (matchedSyncTurmaIds.has(tId) || Array.from(matchedNonSyncGroupNames).some(n => n.trim().toLowerCase() === tNomeLower)) {
              conditions.push(`dados->targetClasses.cs.["${t.nome}"]`);
              conditions.push(`dados->targetClassesIds.cs.["${t.id}"]`);
              conditions.push(`dados->targetClassesIds.cs.["t_${t.id}"]`);
            }
          });
        }
      }

      staffOrFilter = conditions.join(',');
      staffFilterContext = {
        isMasterAdmin: isAdmin && !colaboradorId,
        candidateUserIds,
        matchedGroupNames: matchedNonSyncGroupNames,
        matchedGroupIds,
        matchedSyncTurmaIds,
      };
    }

    const buildBaseQuery = () => {
      let q = supabase.from('momentos').select('*');
      if (alunoOrFilter) q = q.or(alunoOrFilter);
      else if (staffOrFilter) q = q.or(staffOrFilter);
      if (!alunoId && accessStartDate) {
        const adjustedStartDate = new Date(accessStartDate.getTime() - 60000); // 1 min buffer para clock skew
        q = q.gte('created_at', adjustedStartDate.toISOString());
      }
      if (idParam) {
        q = q.eq('id', idParam);
      }
      return q;
    };

    // Filtragem defensiva e rigorosa no backend (com busca em lotes para manter paginação exata)
    let safeData: any[] = [];
    if (alunoId && !idParam) {
      const cleanAlunoId = String(alunoId).replace(/^(a_|_ALU)/, '');
      const batchSize = Math.min(Math.max(limit * 3, 60), 150);
      const needed = offset + limit;
      let rawOffset = 0;
      const maxBatches = 5;

      for (let batchIdx = 0; batchIdx < maxBatches; batchIdx++) {
        const { data: batchData, error } = await buildBaseQuery()
          .order('created_at', { ascending: false })
          .range(rawOffset, rawOffset + batchSize - 1);
        if (error) throw new Error(error.message);

        const rows = batchData || [];
        for (const row of rows) {
          if (
            canStudentViewMomento(
              row,
              cleanAlunoId,
              studentTurmaNames,
              studentTurmaIds,
              studentGroupNames,
              studentGroupIds,
              scopedAlunoData,
              scopedAllTurmas
            )
          ) {
            safeData.push(row);
          }
        }
        if (safeData.length >= needed || rows.length < batchSize) {
          break;
        }
        rawOffset += batchSize;
      }
      safeData = safeData.slice(offset, offset + limit);
    } else {
      const { data, error } = await buildBaseQuery()
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);
      if (error) throw new Error(error.message);

      safeData = data || [];
      if (alunoId) {
        const cleanAlunoId = String(alunoId).replace(/^(a_|_ALU)/, '');
        safeData = safeData.filter(row =>
          canStudentViewMomento(
            row,
            cleanAlunoId,
            studentTurmaNames,
            studentTurmaIds,
            studentGroupNames,
            studentGroupIds,
            scopedAlunoData,
            scopedAllTurmas
          )
        );
      } else if (staffFilterContext && !staffFilterContext.isMasterAdmin) {
        const ctx = staffFilterContext;
        const cleanTok = (x: any) => String(x ?? '').replace(/^(?:t_|g_|sync-)+/i, '').trim().toLowerCase();
        const candidateLower = new Set(Array.from(ctx.candidateUserIds).map(x => String(x).replace(/^f_?/, '').trim().toLowerCase()));
        const syncTurmaIdsLower = new Set(Array.from(ctx.matchedSyncTurmaIds).map(cleanTok));
        const groupIdsLower = new Set(Array.from(ctx.matchedGroupIds).map(cleanTok));
        const groupNamesLower = new Set(Array.from(ctx.matchedGroupNames).map(x => String(x).trim().toLowerCase()));

        safeData = safeData.filter(row => {
          const d = row.dados || row;
          const tClasses = [...(d.targetClasses || []), ...(d.turmas || [])].map((x: any) => String(x).trim().toLowerCase());
          if (
            tClasses.some(tc => ['todos', 'toda a escola', 'todas', 'todas as turmas', 'equipe escolar', 'equipe', 'institucional'].includes(tc)) ||
            d.destino === 'todos'
          ) {
            return true;
          }
          const authorId = String(d.authorId || '').replace(/^f_?/, '').trim().toLowerCase();
          if (authorId && candidateLower.has(authorId)) return true;

          const funcs = [...(d.funcionariosIds || []), ...(d.colaboradoresIds || [])].map((x: any) => String(x).replace(/^f_?/, '').trim().toLowerCase());
          if (funcs.some(fid => candidateLower.has(fid))) return true;

          const tIds = [...(d.targetClassesIds || []), ...(d.turmasIds || []), ...(d.gruposIds || [])].map(cleanTok).filter(Boolean);
          if (tIds.length > 0) {
            return tIds.some(id => syncTurmaIdsLower.has(id) || groupIdsLower.has(id));
          }

          const gNames = [...(d.grupos || []), ...(d.targetGrupos || [])].map((x: any) => String(x).trim().toLowerCase());
          return [...tClasses, ...gNames].some(n => groupNamesLower.has(n));
        });
      }
    }

    const itemIds = safeData.map((d: any) => String(d.id));
    let allReads: any[] = [];
  
    if (itemIds.length > 0) {
       const readsRes = await supabase.from('agenda_notification_reads').select('content_id, usuario_id, read_at, aluno_id').in('content_id', itemIds);
       allReads = readsRes.data || [];
    }

    const result = safeData.map(row => {
      const merged = { ...row, ...(row.dados || {}) }
      
      merged.leituras = merged.leituras && typeof merged.leituras === 'object' && !Array.isArray(merged.leituras) ? merged.leituras : {}
      const itemReads = allReads.filter(r => r.content_id === String(row.id));
      itemReads.forEach(r => {
         const cleanUsuarioId = r.usuario_id ? r.usuario_id.split('#')[0] : r.usuario_id;
         const key = r.aluno_id ? `${cleanUsuarioId}_${r.aluno_id}` : cleanUsuarioId;
         merged.leituras[key] = r.read_at;
      });

      if (merged.midias && Array.isArray(merged.midias)) {
        merged.midias = merged.midias.map((m: any) => {
          if (m.url && m.url.startsWith('data:image/') && m.url.length > 500) {
             m.url = m.thumbnail_url || null; // fallback para thumb se base64 for pesado
          }
          if (m.thumbnail_url && m.thumbnail_url.startsWith('data:image/') && m.thumbnail_url.length > 500) {
             m.thumbnail_url = null;
          }
          return m;
        });
      }
      return merged;
    })
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 })
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {

    const body = await request.json()
    const supabase = await createProtectedClient()

    if (Array.isArray(body)) {
      if (body.length === 0) {
         return NextResponse.json({ ok: true, count: 0 })
      }
      
      const rows = body.map(buildRowAuth)
      console.log(`[API Momentos] Upserting ${rows.length} items...`)
      
      // Obter IDs existentes para não mandar push repetido
      const incomingIds = rows.map((r: any) => r.id)
      const { data: existingRecords } = await supabase
        .from('momentos')
        .select('id')
        .in('id', incomingIds)
        
      const existingIds = new Set((existingRecords || []).map(r => r.id))
      const newRows = rows.filter((r: any) => !existingIds.has(r.id))

      const { error } = await supabase.from('momentos').upsert(rows)
      if (error) {
        console.error('[API Momentos] Upsert Error:', error)
        throw new Error(error.message)
      }

      // Disparar Push APENAS para novos em lotes controlados de 20
      after(async () => {
        const pushTasks: Array<() => Promise<any>> = [];
        for (const row of newRows) {
          const targetParams = normalizeMomentoParams(row.dados);
          const { students, directColaboradores } = await getStudentTargetsForComunicados(targetParams);
          
          if (students.length <= 5) {
            for (const student of students) {
              if (student.responsaveis_ids.length > 0) {
                pushTasks.push(() =>
                  sendAgendaPushNotification({
                    type: 'momentos',
                    itemId: String(row.id),
                    title: '📸 Novo Momento Publicado!',
                    message: `Um novo conteúdo para ${student.aluno_nome} foi compartilhado. Confira!`,
                    targetUserIds: student.responsaveis_ids,
                    targetUrl: `/agenda-digital/${student.aluno_id}/momentos?id=${row.id}`,
                    senderUserId: user.id,
                    metadata: {
                      aluno_id: student.aluno_id,
                      perfil_destino: 'familia',
                      item_id: String(row.id),
                      rota: 'momentos',
                      targetUrl: `/agenda-digital/${student.aluno_id}/momentos?id=${row.id}`,
                      author: row.dados?.author || row.dados?.autor || user.user_metadata?.nome,
                      author_id: row.dados?.authorId || user.id,
                      author_cargo: user.user_metadata?.cargo || 'Professor(a)',
                      author_foto: user.user_metadata?.foto || null,
                    }
                  }).catch(err => console.error('Momento Push Error:', err))
                )
              }
            }
          } else {
            // Momentos para a turma (> 5 alunos): personalizar com o nome de cada aluno
            for (const student of students) {
              if (student.responsaveis_ids && student.responsaveis_ids.length > 0) {
                const nomeAluno = formatFriendlyStudentName(student.aluno_nome)
                pushTasks.push(() =>
                  sendAgendaPushNotification({
                    type: 'momentos',
                    itemId: String(row.id),
                    title: '📸 Novo Momento Publicado!',
                    message: `Novas fotos e atividades da turma de ${nomeAluno} foram compartilhadas. Confira!`,
                    targetUserIds: student.responsaveis_ids,
                    targetUrl: `/agenda-digital/${student.aluno_id}/momentos?id=${row.id}`,
                    senderUserId: user.id,
                    metadata: {
                      aluno_id: student.aluno_id,
                      perfil_destino: 'familia',
                      item_id: String(row.id),
                      rota: 'momentos',
                      targetUrl: `/agenda-digital/${student.aluno_id}/momentos?id=${row.id}`,
                      author: row.dados?.author || row.dados?.autor || user.user_metadata?.nome,
                      author_id: row.dados?.authorId || user.id,
                      author_cargo: user.user_metadata?.cargo || 'Professor(a)',
                      author_foto: user.user_metadata?.foto || null,
                    }
                  }).catch(err => console.error('Momento Push Error Turma Batch:', err))
                );
              }
            }
          }

          if (directColaboradores && directColaboradores.length > 0) {
            const autorMomento = (row.dados?.author || row.dados?.autor || user.user_metadata?.nome || user.user_metadata?.name || '').trim()
            const msgMomento = autorMomento
              ? `${autorMomento} compartilhou um novo conteúdo. Confira!`
              : `Um novo conteúdo foi compartilhado. Confira!`

            pushTasks.push(() =>
              sendAgendaPushNotification({
                type: 'momentos',
                itemId: String(row.id),
                title: '📸 Novo Momento Publicado!',
                message: msgMomento,
                targetUserIds: directColaboradores,
                targetUrl: `/agenda-digital/colaborador/momentos?id=${row.id}`,
                senderUserId: user.id,
                metadata: {
                  perfil_destino: 'colaborador',
                  item_id: String(row.id),
                  rota: 'momentos',
                  targetUrl: `/agenda-digital/colaborador/momentos?id=${row.id}`,
                  author: autorMomento,
                  author_id: row.dados?.authorId || user.id,
                  author_cargo: user.user_metadata?.cargo || 'Professor(a)',
                  author_foto: user.user_metadata?.foto || null,
                }
              }).catch(err => console.error('Momento Push Error Colab:', err))
            )
          }
        }
        const BATCH_SIZE = 35;
        for (let i = 0; i < pushTasks.length; i += BATCH_SIZE) {
          await Promise.allSettled(pushTasks.slice(i, i + BATCH_SIZE).map(fn => fn()));
        }
      });

      return NextResponse.json({ ok: true, count: rows.length })
    }

    const row = buildRowAuth(body)
    
    // Verificar se já existe antes do single upsert
    const { data: existingSingle } = await supabase.from('momentos').select('id').eq('id', row.id).maybeSingle()
    const isNew = !existingSingle

    const { data, error } = await supabase.from('momentos').upsert(row).select().single()
    if (error) {
       console.error('[API Momentos] Single Upsert Error:', error)
       throw new Error(error.message)
    }

    if (isNew) {
      after(async () => {
        const targetParams = normalizeMomentoParams(data.dados);
        const { students, directColaboradores } = await getStudentTargetsForComunicados(targetParams);
        const pushTasks: Array<() => Promise<any>> = [];
        
        if (students.length <= 5) {
          for (const student of students) {
            if (student.responsaveis_ids.length > 0) {
              pushTasks.push(() =>
                sendAgendaPushNotification({
                  type: 'momentos',
                  itemId: String(data.id),
                  title: '📸 Novo Momento Publicado!',
                  message: `Um novo conteúdo para ${student.aluno_nome} foi compartilhado. Confira!`,
                  targetUserIds: student.responsaveis_ids,
                  targetUrl: `/agenda-digital/${student.aluno_id}/momentos?id=${data.id}`,
                  senderUserId: user.id,
                  metadata: {
                    aluno_id: student.aluno_id,
                    perfil_destino: 'familia',
                    item_id: String(data.id),
                    rota: 'momentos',
                    targetUrl: `/agenda-digital/${student.aluno_id}/momentos?id=${data.id}`,
                    author: data.dados?.author || data.dados?.autor || user.user_metadata?.nome,
                    author_id: data.dados?.authorId || user.id,
                    author_cargo: user.user_metadata?.cargo || 'Professor(a)',
                    author_foto: user.user_metadata?.foto || null,
                  }
                }).catch(err => console.error('Momento Push Error:', err))
              )
            }
          }
        } else {
          // Momentos para a turma (> 5 alunos): personalizar com o nome de cada aluno
          for (const student of students) {
            if (student.responsaveis_ids && student.responsaveis_ids.length > 0) {
              const nomeAluno = formatFriendlyStudentName(student.aluno_nome)
              pushTasks.push(() =>
                sendAgendaPushNotification({
                  type: 'momentos',
                  itemId: String(data.id),
                  title: '📸 Novo Momento Publicado!',
                  message: `Novas fotos e atividades da turma de ${nomeAluno} foram compartilhadas. Confira!`,
                  targetUserIds: student.responsaveis_ids,
                  targetUrl: `/agenda-digital/${student.aluno_id}/momentos?id=${data.id}`,
                  senderUserId: user.id,
                  metadata: {
                    aluno_id: student.aluno_id,
                    perfil_destino: 'familia',
                    item_id: String(data.id),
                    rota: 'momentos',
                    targetUrl: `/agenda-digital/${student.aluno_id}/momentos?id=${data.id}`,
                    author: data.dados?.author || data.dados?.autor || user.user_metadata?.nome,
                    author_id: data.dados?.authorId || user.id,
                    author_cargo: user.user_metadata?.cargo || 'Professor(a)',
                    author_foto: user.user_metadata?.foto || null,
                  }
                }).catch(err => console.error('Momento Push Error Turma:', err))
              );
            }
          }
        }

        if (directColaboradores && directColaboradores.length > 0) {
          const autorMomento = (data.dados?.author || data.dados?.autor || user.user_metadata?.nome || user.user_metadata?.name || '').trim()
          const msgMomento = autorMomento
            ? `${autorMomento} compartilhou um novo conteúdo. Confira!`
            : `Um novo conteúdo foi compartilhado. Confira!`

          pushTasks.push(() =>
            sendAgendaPushNotification({
              type: 'momentos',
              itemId: String(data.id),
              title: '📸 Novo Momento Publicado!',
              message: msgMomento,
              targetUserIds: directColaboradores,
              targetUrl: `/agenda-digital/colaborador/momentos?id=${data.id}`,
              senderUserId: user.id,
              metadata: {
                perfil_destino: 'colaborador',
                item_id: String(data.id),
                rota: 'momentos',
                targetUrl: `/agenda-digital/colaborador/momentos?id=${data.id}`,
                author: autorMomento,
                author_id: data.dados?.authorId || user.id,
                author_cargo: user.user_metadata?.cargo || 'Professor(a)',
                author_foto: user.user_metadata?.foto || null,
              }
            }).catch(err => console.error('Momento Push Error Colab:', err))
          )
        }
        const BATCH_SIZE = 35;
        for (let i = 0; i < pushTasks.length; i += BATCH_SIZE) {
          await Promise.allSettled(pushTasks.slice(i, i + BATCH_SIZE).map(fn => fn()));
        }
      });
    }

    return NextResponse.json({ ...data, ...(data.dados || {}) }, { status: 201 })
  } catch (err: any) {
    console.error('[API Momentos] General Error:', err.message)
    return NextResponse.json({ error: err.message }, { status: 400 })
  }
}

function buildRowAuth(body: any) {
  const { id, dados: innerDados, ...rest } = body
  const combined = {
    ...rest,
    ...(innerDados && typeof innerDados === 'object' ? innerDados : {}),
  }
  return {
    id: id || crypto.randomUUID(),
    dados: combined,
  }
}

function normalizeMomentoParams(rawDados: any) {
  const inner = rawDados?.dados || {}
  const targetClasses = rawDados?.targetClasses || rawDados?.turmas || inner?.targetClasses || inner?.turmas || []
  const targetClassesIds = rawDados?.targetClassesIds || rawDados?.turmasIds || inner?.targetClassesIds || inner?.turmasIds || []
  const grupos = rawDados?.grupos || inner?.grupos || rawDados?.targetGrupos || inner?.targetGrupos || []
  const gruposIds = rawDados?.gruposIds || inner?.gruposIds || []
  const funcionariosIds = rawDados?.funcionariosIds || rawDados?.colaboradoresIds || inner?.funcionariosIds || inner?.colaboradoresIds || []
  const alunosIds = rawDados?.alunosIds || rawDados?.targetStudents || inner?.alunosIds || inner?.targetStudents || []
  const isTodos = Array.isArray(targetClasses) && targetClasses.some((t: any) => {
    if (typeof t !== 'string') return false
    const tl = t.toLowerCase().trim()
    return ['todos', 'toda a escola', 'todas', 'todas as turmas'].includes(tl)
  })

  return {
    turmas: targetClasses,
    targetClasses,
    turmasIds: targetClassesIds,
    targetClassesIds,
    grupos,
    gruposIds,
    alunosIds,
    funcionariosIds,
    colaboradoresIds: funcionariosIds,
    destino: isTodos ? 'todos' : (rawDados?.destino || inner?.destino || 'selecionados')
  }
}

export async function DELETE(request: Request) {
  const { user, dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const idsParam = searchParams.get('ids')

    let initialIds: string[] = []
    if (idsParam) {
      initialIds = idsParam.split(',').map(s => s.trim()).filter(Boolean)
    } else if (id) {
      initialIds = [id.trim()]
    }

    if (initialIds.length === 0) {
      return NextResponse.json({ error: 'ID não informado' }, { status: 400 })
    }

    const adminClient = getAdminClient()

    const { data: momentosList, error: fetchErr } = await adminClient
      .from('momentos')
      .select('id, dados')
      .in('id', initialIds)

    if (fetchErr) {
      console.error('Erro ao buscar momentos para exclusão:', fetchErr)
    }

    // Verificar se o colaborador é o autor do(s) momento(s) ou possui cargo de gestão (Admin/Coordenador/Diretor)
    const managementRoles = [
      'administrador',
      'administrador master',
      'admin',
      'master',
      'gestor',
      'diretor',
      'diretora',
      'diretor geral',
      'diretora geral',
      'direção',
      'direcao',
      'coordenador',
      'coordenadora',
      'coordenação',
      'coordenacao',
      'coordenador(a) pedagógico(a)',
    ]
    const lowerPerfil = String(perfil || dbUser?.perfil || user.user_metadata?.perfil || '').toLowerCase().trim()
    const lowerCargo = String(cargo || dbUser?.cargo || user.user_metadata?.cargo || '').toLowerCase().trim()
    const isManager =
      managementRoles.some(r => lowerPerfil.includes(r) || lowerCargo.includes(r))

    if (!isManager && momentosList && momentosList.length > 0) {
      const myCandidateIds = new Set<string>(
        [
          String(user.id),
          dbUser?.id ? String(dbUser.id) : null,
          dbUser?.auth_id ? String(dbUser.auth_id) : null,
          user.user_metadata?.colaborador_id ? String(user.user_metadata.colaborador_id) : null,
          user.user_metadata?.system_user_id ? String(user.user_metadata.system_user_id) : null,
          dbUser?.dados?.colaborador_id ? String(dbUser.dados.colaborador_id) : null,
        ].filter(Boolean) as string[]
      )
      const myNames = new Set<string>(
        [dbUser?.nome, user.user_metadata?.nome]
          .filter(Boolean)
          .map((n: any) => String(n).trim().toLowerCase())
      )

      const isAuthorOfAll = momentosList.every((mom: any) => {
        const momAuthorId = mom.dados?.authorId || mom.dados?.criadoPorId
        const momAuthorName = mom.dados?.author || mom.dados?.autor
        if (momAuthorId && myCandidateIds.has(String(momAuthorId))) return true
        if (!momAuthorId && momAuthorName && myNames.has(String(momAuthorName).trim().toLowerCase())) return true
        return false
      })

      if (!isAuthorOfAll) {
        return NextResponse.json(
          { error: 'Acesso negado: apenas o autor da publicação ou a coordenação/direção podem excluir este Momento.' },
          { status: 403 }
        )
      }
    }

    const urlsToDelete: string[] = []
    if (momentosList && momentosList.length > 0) {
      for (const mom of momentosList) {
        const midias = mom.dados?.midia || mom.dados?.midias
        if (Array.isArray(midias)) {
          for (const media of midias) {
            if (media.url) urlsToDelete.push(media.url)
            if (media.thumbnail_url) urlsToDelete.push(media.thumbnail_url)
          }
        }
      }
    }

    // Cascata: excluir leituras associadas a estes momentos
    try {
      await adminClient
        .from('agenda_notification_reads')
        .delete()
        .in('content_id', initialIds);
    } catch (err: any) {
      console.error('Erro ao deletar leituras dos momentos:', err);
    }

    // Excluir os momentos usando adminClient (bypass RLS)
    const { error: deleteError, count } = await adminClient
      .from('momentos')
      .delete({ count: 'exact' })
      .in('id', initialIds)

    if (deleteError) {
      console.error('Erro ao excluir momentos do banco:', deleteError)
      throw new Error(deleteError.message)
    }

    if (urlsToDelete.length > 0) {
      deleteStorageFilesByUrls(urlsToDelete).catch(err => console.error('Erro ao deletar arquivos de mídia do storage:', err))
    }

    return NextResponse.json({ ok: true, deletedCount: count ?? initialIds.length }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 })
  }
}
