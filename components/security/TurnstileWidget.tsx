'use client'

import { useEffect, useRef, useState, useCallback } from 'react'

export const TURNSTILE_SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim()

export function isTurnstileClientEnabled(): boolean {
  return Boolean(TURNSTILE_SITE_KEY)
}

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      theme?: 'light' | 'dark' | 'auto'
      appearance?: 'always' | 'execute' | 'interaction-only'
      size?: 'normal' | 'compact' | 'flexible'
      language?: string
      action?: string
      callback?: (token: string) => void
      'expired-callback'?: () => void
      'error-callback'?: (errorCode?: string | number) => void
      'timeout-callback'?: () => void
    }
  ) => string
  reset: (widgetId?: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
    __EDU_TURNSTILE_PROMISE__?: Promise<TurnstileApi>
  }
}

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Turnstile só pode ser carregado no navegador.'))
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile)
  }
  if (window.__EDU_TURNSTILE_PROMISE__) {
    return window.__EDU_TURNSTILE_PROMISE__
  }

  window.__EDU_TURNSTILE_PROMISE__ = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]`)

    const waitForGlobal = () => {
      let attempts = 0
      const check = () => {
        if (window.turnstile) {
          resolve(window.turnstile)
          return
        }
        attempts += 1
        if (attempts > 100) {
          window.__EDU_TURNSTILE_PROMISE__ = undefined
          reject(new Error('Tempo limite ao carregar Cloudflare Turnstile.'))
          return
        }
        window.setTimeout(check, 50)
      }
      check()
    }

    if (existing) {
      waitForGlobal()
      return
    }

    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = waitForGlobal
    script.onerror = () => {
      script.remove()
      window.__EDU_TURNSTILE_PROMISE__ = undefined
      reject(new Error('Falha ao carregar script do Cloudflare Turnstile.'))
    }
    document.head.appendChild(script)
  })

  return window.__EDU_TURNSTILE_PROMISE__
}

export interface TurnstileWidgetProps {
  onToken: (token: string | null) => void
  resetKey?: number
  theme?: 'light' | 'dark' | 'auto'
  appearance?: 'always' | 'execute' | 'interaction-only'
  size?: 'normal' | 'compact' | 'flexible'
  action?: string
  className?: string
}

export function TurnstileWidget({
  onToken,
  resetKey = 0,
  theme = 'auto',
  appearance = 'always',
  size = 'flexible',
  action,
  className,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const widgetIdRef = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)
  const prevResetKeyRef = useRef(resetKey)
  const [hasError, setHasError] = useState(false)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [isCompactLayout, setIsCompactLayout] = useState(size === 'compact')

  useEffect(() => {
    onTokenRef.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return
    let cancelled = false
    setHasError(false)
    setErrorCode(null)

    loadTurnstileScript()
      .then((api) => {
        if (cancelled || !containerRef.current) return
        if (widgetIdRef.current) {
          try {
            api.remove(widgetIdRef.current)
          } catch {}
          widgetIdRef.current = null
        }

        const containerWidth = containerRef.current.getBoundingClientRect().width
        const effectiveSize: 'normal' | 'compact' | 'flexible' =
          size === 'flexible' && containerWidth > 0 && containerWidth < 290
            ? 'compact'
            : size
        setIsCompactLayout(effectiveSize === 'compact')

        const id = api.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme,
          appearance,
          size: effectiveSize,
          language: 'pt-BR',
          ...(action ? { action } : {}),
          callback: (token: string) => {
            if (!cancelled) {
              setHasError(false)
              setErrorCode(null)
              onTokenRef.current(token)
            }
          },
          'expired-callback': () => {
            if (!cancelled) {
              onTokenRef.current(null)
            }
          },
          'timeout-callback': () => {
            if (!cancelled) {
              onTokenRef.current(null)
            }
          },
          'error-callback': (code?: string | number) => {
            console.warn('[Turnstile] error-callback:', code)
            if (!cancelled) {
              setErrorCode(code != null ? String(code) : null)
              setHasError(true)
              onTokenRef.current(null)
            }
          },
        })
        widgetIdRef.current = id
      })
      .catch(() => {
        if (!cancelled) {
          setHasError(true)
          onTokenRef.current(null)
        }
      })

    return () => {
      cancelled = true
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch {}
        widgetIdRef.current = null
      }
    }
  }, [theme, appearance, size, action, retryCount])

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return
    if (prevResetKeyRef.current === resetKey) return
    prevResetKeyRef.current = resetKey
    onTokenRef.current(null)
    setHasError(false)
    setErrorCode(null)
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current)
      } catch {
        setRetryCount((c) => c + 1)
      }
    } else {
      setRetryCount((c) => c + 1)
    }
  }, [resetKey])

  const handleRetry = useCallback(() => {
    onTokenRef.current(null)
    setHasError(false)
    setErrorCode(null)
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current)
        return
      } catch {}
    }
    setRetryCount((c) => c + 1)
  }, [])

  if (!TURNSTILE_SITE_KEY) {
    return null
  }

  const isDark = theme === 'dark'

  return (
    <div className={className} style={{ width: '100%' }}>
      <div
        ref={containerRef}
        className={isCompactLayout ? 'edu-turnstile-mount edu-turnstile-mount--compact' : 'edu-turnstile-mount'}
        style={{ width: '100%', display: isCompactLayout ? 'flex' : 'block', justifyContent: isCompactLayout ? 'center' : undefined, minHeight: appearance === 'always' ? (isCompactLayout ? 140 : 65) : 0 }}
      />
      {hasError && (
        <div
          role="alert"
          style={{
            marginTop: 6,
            padding: '8px 12px',
            borderRadius: 10,
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            background: isDark ? 'rgba(239,68,68,0.12)' : 'rgba(239,68,68,0.08)',
            border: isDark ? '1px solid rgba(239,68,68,0.3)' : '1px solid rgba(239,68,68,0.2)',
            color: isDark ? '#fca5a5' : '#b91c1c',
          }}
        >
          <span>
            {errorCode === '110200'
              ? 'Domínio não autorizado no Cloudflare Turnstile (erro 110200). Libere este host (ex: localhost) no painel do Cloudflare.'
              : errorCode
                ? `Falha na verificação de segurança (código ${errorCode}).`
                : 'Falha na verificação de segurança.'}
          </span>
          <button
            type="button"
            onClick={handleRetry}
            style={{
              background: 'none',
              border: 'none',
              color: isDark ? '#93c5fd' : '#2563eb',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              textDecoration: 'underline',
              padding: 0,
              whiteSpace: 'nowrap',
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}
    </div>
  )
}
