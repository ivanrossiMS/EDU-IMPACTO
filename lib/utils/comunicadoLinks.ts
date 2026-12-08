import type React from 'react'

const URL_REGEX = /(?:https?:\/\/|www\.)[^\s<>"'`]+/gi
const MARKDOWN_LINK_REGEX = /\[([^\]]+)\]\(([^)\s]+)\)/g
const UNSAFE_SCHEME_REGEX = /^\s*(?:javascript|data|vbscript)\s*:/i

/**
 * Normalizes and validates a link URL for external navigation inside comunicados.
 * Blocks unsafe protocols (`javascript:`, `data:`, `vbscript:`) and ensures bare
 * domains or `www.` URLs receive an `https://` scheme.
 */
export function normalizeComunicadoHref(rawHref: string | null | undefined): string | null {
  if (!rawHref || typeof rawHref !== 'string') return null
  const trimmed = rawHref.trim()
  if (!trimmed) return null

  // Strip ASCII control characters and whitespace when checking for dangerous schemes.
  const compact = trimmed.replace(/[\u0000-\u001f\u007f\s]+/g, '')
  if (UNSAFE_SCHEME_REGEX.test(compact)) return null

  if (/^(?:https?:|mailto:|tel:)/i.test(trimmed)) {
    return trimmed
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) {
    return trimmed
  }
  if (/^www\./i.test(trimmed) || /^[a-z0-9.-]+\.[a-z]{2,}(?:[/:?#].*)?$/i.test(trimmed)) {
    return `https://${trimmed}`
  }
  return null
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Splits trailing sentence punctuation (e.g. `.`, `,`, `)`, `!`, `?`) off a URL match
 * while keeping balanced closing parentheses that are part of the URL itself.
 */
function splitTrailingUrlPunctuation(rawUrl: string): { url: string; trailing: string } {
  let url = rawUrl
  let trailing = ''

  while (url.length > 0) {
    const lastChar = url[url.length - 1]
    if (/[.,;:!?]/.test(lastChar)) {
      trailing = lastChar + trailing
      url = url.slice(0, -1)
      continue
    }
    if (lastChar === ')') {
      const opens = (url.match(/\(/g) || []).length
      const closes = (url.match(/\)/g) || []).length
      if (closes > opens) {
        trailing = lastChar + trailing
        url = url.slice(0, -1)
        continue
      }
    }
    break
  }

  return { url, trailing }
}

function convertPlainTextToHtml(rawText: string): string {
  const tokens: Array<{ label: string; href: string; trailing: string }> = []
  let withPlaceholders = rawText.replace(MARKDOWN_LINK_REGEX, (full, label: string, url: string) => {
    const safeHref = normalizeComunicadoHref(url)
    if (!safeHref) return full
    const token = `__COM_MD_LINK_${tokens.length}__`
    tokens.push({ label, href: safeHref, trailing: '' })
    return token
  })

  withPlaceholders = withPlaceholders.replace(URL_REGEX, (rawMatch) => {
    const { url, trailing } = splitTrailingUrlPunctuation(rawMatch)
    const safeHref = normalizeComunicadoHref(url)
    if (!safeHref) return rawMatch
    const token = `__COM_MD_LINK_${tokens.length}__`
    tokens.push({ label: url, href: safeHref, trailing })
    return token
  })

  let escaped = escapeHtml(withPlaceholders)
  escaped = escaped.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  escaped = escaped.replace(/\*([^*\n]+)\*/g, '<em>$1</em>')

  tokens.forEach((item, index) => {
    const anchorHtml = `<a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label)}</a>${escapeHtml(item.trailing)}`
    escaped = escaped.replace(`__COM_MD_LINK_${index}__`, anchorHtml)
  })

  return escaped.replace(/\r?\n/g, '<br/>')
}

function applyComunicadoAnchorStyles(anchor: HTMLAnchorElement, safeHref: string): void {
  anchor.setAttribute('href', safeHref)
  anchor.setAttribute('target', '_blank')
  anchor.setAttribute('rel', 'noopener noreferrer')
  anchor.style.color = '#2563eb'
  anchor.style.fontWeight = '700'
  anchor.style.textDecoration = 'underline'
  anchor.style.textUnderlineOffset = '2px'
  anchor.style.cursor = 'pointer'

  anchor.querySelectorAll('*').forEach((child) => {
    const el = child as HTMLElement
    if (el.tagName === 'FONT') {
      el.removeAttribute('color')
    }
    if (el.style) {
      el.style.color = 'inherit'
      el.style.fontWeight = 'inherit'
      el.style.textDecoration = 'inherit'
    }
  })
}

function processHtmlInDom(html: string): string {
  const template = document.createElement('template')
  template.innerHTML = html

  // Defense-in-depth: strip executable/embedded elements and inline event handlers.
  template.content.querySelectorAll('script, style, iframe, object, embed').forEach((el) => el.remove())
  template.content.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.toLowerCase().startsWith('on')) {
        el.removeAttribute(attr.name)
      }
    }
  })

  // Auto-linkify bare URLs in text nodes that are not already inside an anchor.
  const textNodes: Text[] = []
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    const textNode = current as Text
    const parentEl = textNode.parentElement
    if (
      parentEl &&
      !parentEl.closest('a, script, style, textarea, code, pre') &&
      textNode.nodeValue &&
      URL_REGEX.test(textNode.nodeValue)
    ) {
      textNodes.push(textNode)
    }
    URL_REGEX.lastIndex = 0
    current = walker.nextNode()
  }

  for (const textNode of textNodes) {
    const text = textNode.nodeValue || ''
    URL_REGEX.lastIndex = 0
    let lastIndex = 0
    let match: RegExpExecArray | null
    const fragment = document.createDocumentFragment()
    let hasMatch = false

    while ((match = URL_REGEX.exec(text)) !== null) {
      const { url, trailing } = splitTrailingUrlPunctuation(match[0])
      const safeHref = normalizeComunicadoHref(url)
      if (!safeHref) continue

      hasMatch = true
      if (match.index > lastIndex) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)))
      }
      const anchor = document.createElement('a')
      anchor.textContent = url
      applyComunicadoAnchorStyles(anchor, safeHref)
      fragment.appendChild(anchor)

      if (trailing) {
        fragment.appendChild(document.createTextNode(trailing))
      }
      lastIndex = match.index + match[0].length
    }

    if (hasMatch) {
      if (lastIndex < text.length) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex)))
      }
      textNode.parentNode?.replaceChild(fragment, textNode)
    }
  }

  // Normalize all existing <a> elements (from WYSIWYG editor or pasted HTML).
  template.content.querySelectorAll('a').forEach((anchor) => {
    const rawHref = anchor.getAttribute('href') || anchor.textContent || ''
    const safeHref = normalizeComunicadoHref(rawHref)
    if (!safeHref) {
      anchor.removeAttribute('href')
      return
    }
    applyComunicadoAnchorStyles(anchor, safeHref)
  })

  return template.innerHTML
}

function processHtmlFallback(html: string): string {
  // Lightweight SSR / Node fallback: normalize existing <a> attributes and linkify plain URLs outside tags.
  const withoutDangerousTags = html.replace(/<\s*(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
  const segments = withoutDangerousTags.split(/(<a\b[^>]*>[\s\S]*?<\/a>|<[^>]+>)/gi)

  return segments
    .map((segment) => {
      if (!segment) return segment
      if (/^<a\b/i.test(segment)) {
        const hrefMatch = segment.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
        const rawHref = hrefMatch ? (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '') : ''
        const safeHref = normalizeComunicadoHref(rawHref)
        if (!safeHref) return segment

        let updatedOpenTag = segment.replace(/^<a\b([^>]*)>/i, (_full, attrs: string) => {
          const cleanedAttrs = attrs
            .replace(/\s+(?:target|rel|href|style)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
            .trim()
          const prefix = cleanedAttrs ? ` ${cleanedAttrs}` : ''
          return `<a${prefix} href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; font-weight: 700; text-decoration: underline; text-underline-offset: 2px; cursor: pointer;">`
        })
        return updatedOpenTag
      }
      if (segment.startsWith('<')) return segment

      return segment.replace(URL_REGEX, (rawMatch) => {
        const { url, trailing } = splitTrailingUrlPunctuation(rawMatch)
        const safeHref = normalizeComunicadoHref(url)
        if (!safeHref) return rawMatch
        return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; font-weight: 700; text-decoration: underline; text-underline-offset: 2px; cursor: pointer;">${url}</a>${trailing}`
      })
    })
    .join('')
}

/**
 * Formats comunicado body content into HTML with safe, auto-linked, blue-bold
 * external links configured to open outside the app.
 */
function sanitizeDangerousHtml(html: string): string {
  return html
    .replace(/<(script|iframe|object|embed|svg|math|base|meta|link|form)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|svg|math|base|meta|link|form)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action|formaction)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1=$2#$2')
}

export function formatComunicadoHtml(rawContent: string | null | undefined): {
  html: string
  hasHtmlTags: boolean
} {
  if (!rawContent || typeof rawContent !== 'string') {
    return { html: '', hasHtmlTags: false }
  }

  const hasHtmlTags = /<[a-z][\s\S]*>/i.test(rawContent)
  const initialHtml = hasHtmlTags ? rawContent : convertPlainTextToHtml(rawContent)

  const processed = typeof document !== 'undefined'
    ? processHtmlInDom(initialHtml)
    : processHtmlFallback(initialHtml)

  const html = sanitizeDangerousHtml(processed)

  return { html, hasHtmlTags }
}

/**
 * Opens an external comunicado URL in a new window outside the app
 * (system browser in Capacitor native iOS/Android, new tab/window on web/PWA).
 */
export function openComunicadoExternalUrl(rawUrl: string): void {
  const safeUrl = normalizeComunicadoHref(rawUrl)
  if (!safeUrl || typeof window === 'undefined') return

  const cap = (window as any).Capacitor
  const isCapacitor = Boolean(cap?.isNativePlatform?.() || cap)

  if (isCapacitor) {
    const opened = window.open(safeUrl, '_system')
    if (!opened) {
      window.open(safeUrl, '_blank', 'noopener,noreferrer')
    }
    return
  }

  const anchor = document.createElement('a')
  anchor.href = safeUrl
  anchor.target = '_blank'
  anchor.rel = 'noopener noreferrer'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
}

/**
 * Delegated click handler for rendered comunicado HTML containers.
 * Ensures links open outside the app on Capacitor native WebViews and stop
 * click propagation on web/PWA while preserving native `<a target="_blank">` behavior.
 */
export function handleComunicadoContentClick(e: React.MouseEvent<HTMLElement>): void {
  const target = e.target as HTMLElement | null
  const anchor = target?.closest('a') as HTMLAnchorElement | null
  if (!anchor) return

  const href = anchor.getAttribute('href')
  const safeHref = normalizeComunicadoHref(href)
  if (!safeHref) {
    e.preventDefault()
    return
  }

  e.stopPropagation()

  if (typeof window !== 'undefined') {
    const cap = (window as any).Capacitor
    const isCapacitor = Boolean(cap?.isNativePlatform?.() || cap)
    if (isCapacitor) {
      e.preventDefault()
      openComunicadoExternalUrl(safeHref)
    }
  }
}
