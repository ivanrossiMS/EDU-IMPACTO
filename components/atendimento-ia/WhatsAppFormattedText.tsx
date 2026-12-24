'use client'

import React from 'react'

function normalizeLegacyTextForRender(raw: string): string {
  return String(raw || '')
    .replace(/^#{1,6}\s+(.+)$/gm, '*$1*')
    .replace(/\*\*([^\n*]+?)\*\*/g, '\u0001$1\u0002')
    .replace(/\*\(([^\n]+?)\)\*/g, '($1)')
    .replace(/[\u0001\u0002]/g, '*')
    .replace(/\*{2,}/g, '*')
}

function splitTrailingUrlPunctuation(rawUrl: string): { url: string; trailing: string } {
  let url = rawUrl
  let trailing = ''
  while (url.length > 0 && /[.,!?;:'")\]>*_~]$/.test(url)) {
    const ch = url[url.length - 1]
    if (ch === ')') {
      const opens = url.match(/\(/g)?.length || 0
      const closes = url.match(/\)/g)?.length || 0
      if (opens >= closes) break
    }
    trailing = ch + trailing
    url = url.slice(0, -1)
  }
  return { url, trailing }
}

function renderInlineFormatted(text: string): React.ReactNode[] {
  const tokenRegex = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|https?:\/\/[^\s<>]+)/g
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let keyIdx = 0

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith('http://') || token.startsWith('https://')) {
      const { url, trailing } = splitTrailingUrlPunctuation(token)
      if (url) {
        parts.push(
          <a
            key={`lnk_${keyIdx++}`}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            style={{ textDecoration: 'underline', color: 'inherit', fontWeight: 600 }}
          >
            {url}
          </a>
        )
      }
      if (trailing) parts.push(trailing)
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      const inner = token.slice(1, -1).replace(/\*/g, '')
      parts.push(
        <strong key={`b_${keyIdx++}`} style={{ fontWeight: 700 }}>
          {inner}
        </strong>
      )
    } else if (token.startsWith('_') && token.endsWith('_') && token.length > 2) {
      parts.push(
        <em key={`i_${keyIdx++}`} style={{ fontStyle: 'italic' }}>
          {token.slice(1, -1)}
        </em>
      )
    } else if (token.startsWith('~') && token.endsWith('~') && token.length > 2) {
      parts.push(
        <del key={`s_${keyIdx++}`} style={{ opacity: 0.8 }}>
          {token.slice(1, -1)}
        </del>
      )
    } else {
      parts.push(token)
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }
  return parts
}

export function WhatsAppFormattedText({ text }: { text: string }) {
  const clean = normalizeLegacyTextForRender(text)
  const lines = clean.split('\n')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, wordBreak: 'break-word' }}>
      {lines.map((line, i) => {
        const trimmed = line.trim()
        if (!trimmed) {
          return <div key={i} style={{ height: 5 }} />
        }
        const bulletMatch = trimmed.match(/^(?:•|-|\*)\s+(.+)$/)
        if (bulletMatch) {
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 7, paddingLeft: 2 }}>
              <span style={{ opacity: 0.75, lineHeight: 1.45 }}>•</span>
              <span style={{ flex: 1, lineHeight: 1.48 }}>{renderInlineFormatted(bulletMatch[1])}</span>
            </div>
          )
        }
        return (
          <div key={i} style={{ lineHeight: 1.5 }}>
            {renderInlineFormatted(line)}
          </div>
        )
      })}
    </div>
  )
}
