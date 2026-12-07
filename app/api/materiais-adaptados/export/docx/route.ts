import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { buildEditableDocxBuffer } from '@/lib/materiais-adaptados/docxExporter'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !dbUser) return errorResponse!

  try {
    const body = await request.json()
    const {
      materialId,
      titulo,
      subtitulo,
      disciplina,
      serie,
      turma,
      alunoNome,
      conteudo,
      configVisual,
      gabarito,
      versaoDestino = 'aluno',
    } = body

    if (!conteudo || !configVisual) {
      return NextResponse.json({ error: 'Conteúdo e configuração visual são obrigatórios.' }, { status: 400 })
    }

    const buffer = buildEditableDocxBuffer({
      titulo: titulo || 'Material Adaptado',
      subtitulo,
      disciplina: disciplina || '',
      serie: serie || '',
      turma,
      alunoNome: versaoDestino === 'aluno' ? alunoNome : null,
      conteudo,
      configVisual,
      gabarito: versaoDestino === 'professor' ? gabarito : null,
      versaoDestino,
    })

    if (materialId) {
      const supabaseAdmin = getAdminClient()
      await supabaseAdmin.from('materiais_adaptados_exports').insert({
        id_material: materialId,
        formato: 'docx',
        versao_destino: versaoDestino,
        storage_path: `local-download/${materialId}-${versaoDestino}.docx`,
        tamanho_bytes: buffer.byteLength,
        gerado_por: dbUser.id,
      })
    }

    const safeFileName = String(titulo || 'material-adaptado')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 60)

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${safeFileName}-${versaoDestino}.docx"`,
        'Content-Length': String(buffer.byteLength),
      },
    })
  } catch (err: any) {
    console.error('[API materiais-adaptados/export/docx]', err)
    return NextResponse.json({ error: err.message || 'Erro ao gerar DOCX' }, { status: 500 })
  }
}
