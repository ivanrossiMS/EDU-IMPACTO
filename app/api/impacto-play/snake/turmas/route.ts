import { NextResponse } from 'next/server'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { groupTurmasByAnoLetivo } from '@/lib/impacto-play/turmasGrouping'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const { allTurmas } = await getCachedTurmasAndGrupos()
    const activeOnly = (allTurmas || []).filter(
      (t: any) => String(t?.dados?.status || 'ativa').toLowerCase() !== 'inativa'
    )
    const groups = groupTurmasByAnoLetivo(activeOnly)
    const latestGroup = groups[0] || null
    const flatTurmas = latestGroup ? latestGroup.turmas : groups.flatMap(g => g.turmas)

    return NextResponse.json({
      isStaff: actor.isStaff,
      myTurma: actor.turma || '',
      mySerie: actor.serie || '',
      groups,
      turmas: flatTurmas,
    })
  } catch (err: any) {
    console.error('[impacto-play/snake/turmas GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar turmas.' }, { status: 500 })
  }
}
