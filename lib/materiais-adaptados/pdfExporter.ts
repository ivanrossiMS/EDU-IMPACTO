import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas'
import { OrientacaoPagina } from '@/types/materiais-adaptados'

export async function exportPagesToA4Pdf(params: {
  pageElements: HTMLElement[]
  orientacao: OrientacaoPagina
  filename: string
}): Promise<void> {
  const { pageElements, orientacao, filename } = params
  if (!pageElements.length) {
    throw new Error('Nenhuma página renderizada encontrada para exportar.')
  }

  const orientation = orientacao === 'paisagem' ? 'landscape' : 'portrait'
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  const pageWidthMm = orientation === 'landscape' ? 297 : 210
  const pageHeightMm = orientation === 'landscape' ? 210 : 297

  for (let i = 0; i < pageElements.length; i++) {
    const el = pageElements[i]
    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
    })

    const imgData = canvas.toDataURL('image/png', 0.95)
    if (i > 0) pdf.addPage('a4', orientation)
    pdf.addImage(imgData, 'PNG', 0, 0, pageWidthMm, pageHeightMm, undefined, 'FAST')
  }

  const safeName = filename.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 70)
  pdf.save(`${safeName || 'material-adaptado'}.pdf`)
}
