import { CategoriaFigura } from '@/types/materiais-adaptados'

export interface SvgGenerationOptions {
  categoria: CategoriaFigura
  parametros?: Record<string, any>
  pretoEBranco?: boolean
  altoContraste?: boolean
  largura?: number
  altura?: number
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function getPalette(opts: SvgGenerationOptions) {
  if (opts.pretoEBranco) {
    return {
      primary: '#1e293b',
      secondary: '#475569',
      accent: '#64748b',
      fillLight: '#f1f5f9',
      fillSoft: '#e2e8f0',
      stroke: '#0f172a',
      bg: '#ffffff',
    }
  }
  if (opts.altoContraste) {
    return {
      primary: '#000000',
      secondary: '#003399',
      accent: '#b91c1c',
      fillLight: '#fef08a',
      fillSoft: '#ffffff',
      stroke: '#000000',
      bg: '#ffffff',
    }
  }
  return {
    primary: '#2563eb',
    secondary: '#10b981',
    accent: '#ef4444',
    fillLight: '#dbeafe',
    fillSoft: '#fef3c7',
    stroke: '#1e293b',
    bg: '#ffffff',
  }
}

function drawApple(x: number, y: number, scale: number, bw: boolean): string {
  const red = bw ? '#475569' : '#ef4444'
  const darkRed = bw ? '#1e293b' : '#b91c1c'
  const leaf = bw ? '#64748b' : '#22c55e'
  const stem = bw ? '#0f172a' : '#78350f'
  return `<g transform="translate(${x},${y}) scale(${scale})">
    <path d="M18 10 C12 8, 6 14, 7 24 C8 33, 14 38, 19 36 C21 35, 22 35, 24 36 C29 38, 35 33, 36 24 C37 14, 31 8, 25 10 C23 11, 20 11, 18 10 Z" fill="${red}" stroke="${darkRed}" stroke-width="1.5"/>
    <path d="M21 11 Q21 4 24 2" stroke="${stem}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    <path d="M22 7 Q30 2 31 8 Q26 11 22 7 Z" fill="${leaf}" stroke="${darkRed}" stroke-width="0.8"/>
    <ellipse cx="14" cy="17" rx="2.5" ry="4.5" fill="rgba(255,255,255,0.35)" transform="rotate(-18 14 17)"/>
  </g>`
}

function drawStarItem(x: number, y: number, scale: number, fill: string, stroke: string): string {
  return `<g transform="translate(${x},${y}) scale(${scale})">
    <polygon points="20,2 25,14 38,14 27,22 31,35 20,27 9,35 13,22 2,14 15,14" fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/>
  </g>`
}

function renderQuantidadesOuFrutas(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const grupos = Math.min(Math.max(Number(p.grupos || 3), 1), 6)
  const porGrupo = Math.min(Math.max(Number(p.itensPorGrupo || p.quantidade || 4), 1), 10)
  const item = String(p.item || (opts.categoria === 'frutas' ? 'maca' : 'estrela')).toLowerCase()
  const pal = getPalette(opts)

  const colsInGroup = porGrupo <= 2 ? porGrupo : porGrupo <= 4 ? 2 : porGrupo <= 6 ? 3 : 4
  const rowsInGroup = Math.ceil(porGrupo / colsInGroup)
  const groupW = Math.max(92, colsInGroup * 36 + 24)
  const groupH = Math.max(76, rowsInGroup * 36 + 24)
  const gap = 16
  const totalW = grupos * groupW + (grupos - 1) * gap + 24
  const totalH = groupH + 24

  let content = ''
  for (let g = 0; g < grupos; g++) {
    const gx = 12 + g * (groupW + gap)
    const gy = 12
    content += `<rect x="${gx}" y="${gy}" width="${groupW}" height="${groupH}" rx="10" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="6 4"/>`
    for (let i = 0; i < porGrupo; i++) {
      const col = i % colsInGroup
      const row = Math.floor(i / colsInGroup)
      const ix = gx + 12 + col * 34
      const iy = gy + 10 + row * 34
      if (item.includes('maç') || item.includes('maca') || item.includes('frut')) {
        content += drawApple(ix, iy, 0.78, !!opts.pretoEBranco)
      } else if (item.includes('circ') || item.includes('bola')) {
        content += `<circle cx="${ix + 16}" cy="${iy + 16}" r="12" fill="${pal.primary}" stroke="${pal.stroke}" stroke-width="1.5"/>`
      } else {
        content += drawStarItem(ix, iy, 0.78, opts.pretoEBranco ? '#94a3b8' : '#f59e0b', pal.stroke)
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img" aria-label="Representação visual de ${grupos} grupos com ${porGrupo} elementos cada">${content}</svg>`
}

function renderFormasGeometricas(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const formas: string[] = Array.isArray(p.formas)
    ? p.formas
    : p.forma
      ? [String(p.forma)]
      : ['circulo', 'quadrado', 'triangulo', 'retangulo']
  const pal = getPalette(opts)
  const colors = opts.pretoEBranco
    ? ['#cbd5e1', '#94a3b8', '#e2e8f0', '#64748b']
    : ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6']

  const cellW = 100
  const w = Math.max(140, formas.length * cellW + 20)
  const h = 115

  const items = formas.slice(0, 6).map((raw, idx) => {
    const f = raw.toLowerCase()
    const cx = 60 + idx * cellW
    const cy = 50
    const fill = colors[idx % colors.length]
    let shape = ''
    let label = raw
    if (f.includes('circ')) {
      shape = `<circle cx="${cx}" cy="${cy}" r="30" fill="${fill}" fill-opacity="0.85" stroke="${pal.stroke}" stroke-width="2.2"/>`
      label = 'Círculo'
    } else if (f.includes('quad')) {
      shape = `<rect x="${cx - 28}" y="${cy - 28}" width="56" height="56" fill="${fill}" fill-opacity="0.85" stroke="${pal.stroke}" stroke-width="2.2"/>`
      label = 'Quadrado'
    } else if (f.includes('tri')) {
      shape = `<polygon points="${cx},${cy - 30} ${cx + 32},${cy + 26} ${cx - 32},${cy + 26}" fill="${fill}" fill-opacity="0.85" stroke="${pal.stroke}" stroke-width="2.2"/>`
      label = 'Triângulo'
    } else if (f.includes('ret')) {
      shape = `<rect x="${cx - 38}" y="${cy - 22}" width="76" height="44" fill="${fill}" fill-opacity="0.85" stroke="${pal.stroke}" stroke-width="2.2"/>`
      label = 'Retângulo'
    } else if (f.includes('hex')) {
      shape = `<polygon points="${cx - 16},${cy - 28} ${cx + 16},${cy - 28} ${cx + 32},${cy} ${cx + 16},${cy + 28} ${cx - 16},${cy + 28} ${cx - 32},${cy}" fill="${fill}" fill-opacity="0.85" stroke="${pal.stroke}" stroke-width="2.2"/>`
      label = 'Hexágono'
    } else {
      shape = `<polygon points="${cx},${cy - 30} ${cx + 28},${cy - 6} ${cx + 18},${cy + 28} ${cx - 18},${cy + 28} ${cx - 28},${cy - 6}" fill="${fill}" fill-opacity="0.85" stroke="${pal.stroke}" stroke-width="2.2"/>`
      label = 'Pentágono'
    }
    const showLabels = p.mostrarNomes !== false
    return `${shape}${showLabels ? `<text x="${cx}" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="600" fill="${pal.stroke}">${escapeXml(label)}</text>` : ''}`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Formas geométricas">${items.join('')}</svg>`
}

function renderFracoes(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const num = Math.max(0, Number(p.numerador ?? 1))
  const den = Math.max(1, Math.min(12, Number(p.denominador ?? 4)))
  const pal = getPalette(opts)
  const w = 220
  const h = 150
  const cx = 80
  const cy = 75
  const r = 56

  let slices = ''
  if (den === 1) {
    slices = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${num >= 1 ? pal.primary : '#ffffff'}" stroke="${pal.stroke}" stroke-width="2"/>`
  } else {
    for (let i = 0; i < den; i++) {
      const a1 = (i * 2 * Math.PI) / den - Math.PI / 2
      const a2 = ((i + 1) * 2 * Math.PI) / den - Math.PI / 2
      const x1 = cx + r * Math.cos(a1)
      const y1 = cy + r * Math.sin(a1)
      const x2 = cx + r * Math.cos(a2)
      const y2 = cy + r * Math.sin(a2)
      const largeArc = 2 * Math.PI / den > Math.PI ? 1 : 0
      const filled = i < num
      slices += `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${filled ? pal.primary : '#f8fafc'}" fill-opacity="${filled ? '0.82' : '1'}" stroke="${pal.stroke}" stroke-width="2"/>`
    }
  }

  const label = p.ocultarTexto
    ? ''
    : `<text x="172" y="66" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="${pal.stroke}">${num}</text>
       <line x1="154" y1="74" x2="190" y2="74" stroke="${pal.stroke}" stroke-width="2.5"/>
       <text x="172" y="98" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="${pal.stroke}">${den}</text>`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Fração ${num} sobre ${den}">${slices}${label}</svg>`
}

function renderRetaNumerica(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const inicio = Number(p.inicio ?? 0)
  const fim = Number(p.fim ?? 10)
  const passo = Math.max(1, Number(p.passo ?? 1))
  const destaque = p.destaque !== undefined ? Number(p.destaque) : null
  const pal = getPalette(opts)

  const ticks: number[] = []
  for (let v = inicio; v <= fim; v += passo) {
    ticks.push(v)
    if (ticks.length > 20) break
  }

  const w = Math.max(360, ticks.length * 42 + 40)
  const h = 80
  const y = 40
  const x0 = 26
  const x1 = w - 26
  const span = x1 - x0

  let svg = `<line x1="${x0 - 10}" y1="${y}" x2="${x1 + 10}" y2="${y}" stroke="${pal.stroke}" stroke-width="2.4"/>
    <polygon points="${x1 + 16},${y} ${x1 + 6},${y - 5} ${x1 + 6},${y + 5}" fill="${pal.stroke}"/>`

  ticks.forEach((val, idx) => {
    const x = ticks.length === 1 ? (x0 + x1) / 2 : x0 + (idx / (ticks.length - 1)) * span
    const isHi = destaque === val
    svg += `<line x1="${x}" y1="${y - 8}" x2="${x}" y2="${y + 8}" stroke="${isHi ? pal.accent : pal.stroke}" stroke-width="${isHi ? 3 : 2}"/>`
    if (isHi) {
      svg += `<circle cx="${x}" cy="${y}" r="6" fill="${pal.accent}"/>`
    }
    svg += `<text x="${x}" y="${y + 26}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="${isHi ? '700' : '600'}" fill="${isHi ? pal.accent : pal.stroke}">${val}</text>`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Reta numérica de ${inicio} até ${fim}">${svg}</svg>`
}

function renderRelogio(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const hora = Number(p.hora ?? 3) % 12
  const minuto = Number(p.minuto ?? 0) % 60
  const pal = getPalette(opts)
  const size = 160
  const c = 80
  const r = 68

  let marks = ''
  for (let i = 1; i <= 12; i++) {
    const ang = (i * 30 - 90) * (Math.PI / 180)
    const tx = c + (r - 14) * Math.cos(ang)
    const ty = c + (r - 14) * Math.sin(ang) + 5
    marks += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="${pal.stroke}">${i}</text>`
  }

  const minAng = (minuto * 6 - 90) * (Math.PI / 180)
  const hrAng = ((hora + minuto / 60) * 30 - 90) * (Math.PI / 180)
  const mx = c + (r - 20) * Math.cos(minAng)
  const my = c + (r - 20) * Math.sin(minAng)
  const hx = c + (r - 34) * Math.cos(hrAng)
  const hy = c + (r - 34) * Math.sin(hrAng)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Relógio marcando ${hora} horas e ${minuto} minutos">
    <circle cx="${c}" cy="${c}" r="${r}" fill="#ffffff" stroke="${pal.stroke}" stroke-width="3"/>
    ${marks}
    <line x1="${c}" y1="${c}" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}" stroke="${pal.stroke}" stroke-width="4.5" stroke-linecap="round"/>
    <line x1="${c}" y1="${c}" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}" stroke="${pal.primary}" stroke-width="3" stroke-linecap="round"/>
    <circle cx="${c}" cy="${c}" r="4.5" fill="${pal.accent}"/>
  </svg>`
}

function renderMaterialDourado(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const centenas = Math.min(3, Math.max(0, Number(p.centenas ?? 1)))
  const dezenas = Math.min(9, Math.max(0, Number(p.dezenas ?? 2)))
  const unidades = Math.min(9, Math.max(0, Number(p.unidades ?? 4)))
  const pal = getPalette(opts)
  const fill = opts.pretoEBranco ? '#e2e8f0' : '#fde047'
  const stroke = pal.stroke

  let svg = ''
  let xCursor = 12
  for (let c = 0; c < centenas; c++) {
    svg += `<rect x="${xCursor}" y="12" width="80" height="80" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`
    for (let g = 1; g < 10; g++) {
      svg += `<line x1="${xCursor + g * 8}" y1="12" x2="${xCursor + g * 8}" y2="92" stroke="${stroke}" stroke-width="0.6"/>`
      svg += `<line x1="${xCursor}" y1="${12 + g * 8}" x2="${xCursor + 80}" y2="${12 + g * 8}" stroke="${stroke}" stroke-width="0.6"/>`
    }
    xCursor += 92
  }

  for (let d = 0; d < dezenas; d++) {
    svg += `<rect x="${xCursor}" y="12" width="12" height="80" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`
    for (let g = 1; g < 10; g++) {
      svg += `<line x1="${xCursor}" y1="${12 + g * 8}" x2="${xCursor + 12}" y2="${12 + g * 8}" stroke="${stroke}" stroke-width="0.6"/>`
    }
    xCursor += 18
  }

  if (dezenas > 0) xCursor += 8
  for (let u = 0; u < unidades; u++) {
    const col = u % 3
    const row = Math.floor(u / 3)
    const ux = xCursor + col * 16
    const uy = 16 + row * 16
    svg += `<rect x="${ux}" y="${uy}" width="12" height="12" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`
  }
  const w = Math.max(180, xCursor + (unidades > 0 ? 58 : 12))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 104" width="${w}" height="104" role="img" aria-label="Material dourado: ${centenas} centenas, ${dezenas} dezenas e ${unidades} unidades">${svg}</svg>`
}

function renderPontilhado(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const texto = String(p.texto || 'A B C').slice(0, 14)
  const pal = getPalette(opts)
  const w = Math.max(260, texto.length * 44 + 40)
  const h = 110

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Atividade pontilhada para cobrir: ${escapeXml(texto)}">
    <line x1="16" y1="22" x2="${w - 16}" y2="22" stroke="#cbd5e1" stroke-width="1"/>
    <line x1="16" y1="54" x2="${w - 16}" y2="54" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 4"/>
    <line x1="16" y1="86" x2="${w - 16}" y2="86" stroke="#cbd5e1" stroke-width="1"/>
    <text x="24" y="78" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="700" letter-spacing="10" fill="none" stroke="${pal.stroke}" stroke-width="2" stroke-dasharray="4 4">${escapeXml(texto)}</text>
  </svg>`
}

function renderLabirinto(opts: SvgGenerationOptions): string {
  const pal = getPalette(opts)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 180" width="260" height="180" role="img" aria-label="Labirinto pedagógico de coordenação motora">
    <rect x="20" y="20" width="220" height="140" fill="#ffffff" stroke="${pal.stroke}" stroke-width="3"/>
    <line x1="20" y1="20" x2="20" y2="55" stroke="#ffffff" stroke-width="4"/>
    <line x1="240" y1="125" x2="240" y2="160" stroke="#ffffff" stroke-width="4"/>
    <path d="M 65 20 L 65 110 M 110 55 L 110 160 M 155 20 L 155 110 M 200 55 L 200 130 M 20 85 L 90 85 M 130 55 L 220 55 M 85 125 L 180 125" stroke="${pal.stroke}" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="10" cy="38" r="7" fill="${pal.secondary}"/>
    <polygon points="248,136 254,148 242,148" fill="${pal.accent}"/>
  </svg>`
}

function renderSequenciaVisual(opts: SvgGenerationOptions): string {
  const pal = getPalette(opts)
  const w = 360
  const h = 80
  const seq = [
    `<circle cx="35" cy="40" r="18" fill="${pal.primary}" stroke="${pal.stroke}" stroke-width="2"/>`,
    `<rect x="82" y="22" width="36" height="36" fill="${pal.secondary}" stroke="${pal.stroke}" stroke-width="2"/>`,
    `<circle cx="165" cy="40" r="18" fill="${pal.primary}" stroke="${pal.stroke}" stroke-width="2"/>`,
    `<rect x="212" y="22" width="36" height="36" fill="${pal.secondary}" stroke="${pal.stroke}" stroke-width="2"/>`,
    `<rect x="280" y="18" width="44" height="44" rx="8" fill="#f8fafc" stroke="${pal.stroke}" stroke-width="2" stroke-dasharray="5 4"/>
     <text x="302" y="48" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="${pal.stroke}">?</text>`,
  ]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Sequência visual lógica para completar">${seq.join('')}</svg>`
}

function renderGrafico(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const dados: Array<{ label: string; valor: number }> = Array.isArray(p.dados)
    ? p.dados
    : [
        { label: 'A', valor: 4 },
        { label: 'B', valor: 7 },
        { label: 'C', valor: 5 },
        { label: 'D', valor: 9 },
      ]
  const pal = getPalette(opts)
  const maxV = Math.max(1, ...dados.map(d => Number(d.valor) || 0))
  const w = Math.max(260, dados.length * 60 + 50)
  const h = 160
  const baseY = 130

  let bars = `<line x1="36" y1="16" x2="36" y2="${baseY}" stroke="${pal.stroke}" stroke-width="2"/>
              <line x1="36" y1="${baseY}" x2="${w - 16}" y2="${baseY}" stroke="${pal.stroke}" stroke-width="2"/>`

  dados.forEach((d, idx) => {
    const bh = Math.round(((Number(d.valor) || 0) / maxV) * 96)
    const bx = 54 + idx * 58
    const by = baseY - bh
    bars += `<rect x="${bx}" y="${by}" width="34" height="${bh}" rx="3" fill="${pal.primary}" fill-opacity="0.85" stroke="${pal.stroke}" stroke-width="1.5"/>
             <text x="${bx + 17}" y="${by - 5}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="${pal.stroke}">${d.valor}</text>
             <text x="${bx + 17}" y="${baseY + 16}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="${pal.stroke}">${escapeXml(String(d.label).slice(0, 8))}</text>`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Gráfico de barras pedagógico">${bars}</svg>`
}

function renderTabuada(opts: SvgGenerationOptions): string {
  const p = opts.parametros || {}
  const numero = Math.max(1, Math.min(12, Number(p.numero ?? 3)))
  const pal = getPalette(opts)
  const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  const w = 220
  const h = 230
  let items = `<rect x="4" y="4" width="212" height="222" rx="10" fill="#f8fafc" stroke="${pal.primary}" stroke-width="2"/>
    <text x="110" y="26" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="${pal.primary}">Tabuada do ${numero}</text>`
  rows.forEach((r, i) => {
    items += `<text x="34" y="${48 + i * 18}" font-family="Arial, sans-serif" font-size="13" font-weight="600" fill="${pal.stroke}">${numero} × ${r} = ${numero * r}</text>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Tabuada do ${numero}">${items}</svg>`
}

function renderGenericConceptCard(opts: SvgGenerationOptions): string {
  const pal = getPalette(opts)
  const label = String(opts.parametros?.titulo || opts.categoria.replace(/_/g, ' ')).slice(0, 36)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 120" width="280" height="120" role="img" aria-label="${escapeXml(label)}">
    <rect x="6" y="6" width="268" height="108" rx="12" fill="${pal.fillLight}" stroke="${pal.primary}" stroke-width="2"/>
    <circle cx="52" cy="60" r="24" fill="${pal.primary}" fill-opacity="0.2" stroke="${pal.primary}" stroke-width="2"/>
    <path d="M 42 60 L 50 68 L 64 52" fill="none" stroke="${pal.primary}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="92" y="55" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="${pal.stroke}">${escapeXml(label)}</text>
    <text x="92" y="76" font-family="Arial, sans-serif" font-size="11" fill="${pal.secondary}">Apoio visual pedagógico</text>
  </svg>`
}

export function generatePedagogicalSvg(opts: SvgGenerationOptions): string {
  switch (opts.categoria) {
    case 'frutas':
    case 'quantidades':
      return renderQuantidadesOuFrutas(opts)
    case 'formas_geometricas':
      return renderFormasGeometricas(opts)
    case 'fracoes':
      return renderFracoes(opts)
    case 'reta_numerica':
      return renderRetaNumerica(opts)
    case 'relogio':
      return renderRelogio(opts)
    case 'material_dourado':
      return renderMaterialDourado(opts)
    case 'pontilhado':
      return renderPontilhado(opts)
    case 'labirinto':
      return renderLabirinto(opts)
    case 'sequencia_visual':
      return renderSequenciaVisual(opts)
    case 'grafico':
      return renderGrafico(opts)
    case 'tabuada':
      return renderTabuada(opts)
    default:
      return renderGenericConceptCard(opts)
  }
}

export function svgToDataUrl(svg: string): string {
  const base64 =
    typeof Buffer !== 'undefined'
      ? Buffer.from(svg, 'utf-8').toString('base64')
      : btoa(unescape(encodeURIComponent(svg)))
  return `data:image/svg+xml;base64,${base64}`
}
