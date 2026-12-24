'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Bot,
  MessageSquare,
  Target,
  CalendarCheck2,
  Database,
  Send,
  Sparkles,
  LineChart,
  Settings,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { toast } from 'sonner'

const NAV_TABS = [
  { href: '/atendimento-ia', label: 'Conversas', icon: MessageSquare, exact: true },
  { href: '/atendimento-ia/crm', label: 'CRM Matrículas', icon: Target },
  { href: '/atendimento-ia/visitas', label: 'Visitas', icon: CalendarCheck2 },
  { href: '/atendimento-ia/conhecimento', label: 'Base & Mídia', icon: Database },
  { href: '/atendimento-ia/campanhas', label: 'Campanhas', icon: Send },
  { href: '/atendimento-ia/simulador', label: 'Simulador IA', icon: Sparkles },
  { href: '/atendimento-ia/analytics', label: 'Dashboard & Custos', icon: LineChart },
  { href: '/atendimento-ia/configuracoes', label: 'Configurações', icon: Settings },
]

interface AtendimentoShellProps {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  migrationRequired?: boolean
  onRetrySchema?: () => void
  children: React.ReactNode
}

export function AtendimentoShell({
  title,
  subtitle,
  actions,
  migrationRequired,
  onRetrySchema,
  children,
}: AtendimentoShellProps) {
  const pathname = usePathname()
  const [copyingSql, setCopyingSql] = useState(false)
  const [copiedSql, setCopiedSql] = useState(false)

  const handleCopyMigrationSql = async () => {
    setCopyingSql(true)
    try {
      const res = await apiFetch('/api/atendimento-ia/diagnostico?includeSql=true')
      const data = await res.json()
      if (data?.migrationSql) {
        await navigator.clipboard.writeText(data.migrationSql)
        setCopiedSql(true)
        toast.success('SQL da migração copiado! Cole no SQL Editor do Supabase e execute.')
        setTimeout(() => setCopiedSql(false), 3000)
      } else {
        toast.error('Não foi possível obter o arquivo SQL.')
      }
    } catch {
      toast.error('Erro ao copiar SQL da migração.')
    } finally {
      setCopyingSql(false)
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        minHeight: 'calc(100dvh - 110px)',
        minWidth: 0,
        width: '100%',
        maxWidth: '100%',
      }}
    >
      {/* Cabeçalho do Módulo + Subnavegação */}
      <header
        style={{
          background: 'hsl(var(--bg-surface))',
          border: '1px solid hsl(var(--border-subtle))',
          borderRadius: 18,
          padding: '16px 20px 12px',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 13,
                background: 'linear-gradient(135deg, #2563eb 0%, #8b5cf6 55%, #ec4899 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 8px 20px rgba(99, 102, 241, 0.28)',
                flexShrink: 0,
              }}
            >
              <Bot size={22} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h1
                  style={{
                    margin: 0,
                    fontSize: 'clamp(1.1rem, 1rem + 0.6vw, 1.45rem)',
                    fontWeight: 800,
                    color: 'hsl(var(--text-primary))',
                    letterSpacing: '-0.02em',
                  }}
                >
                  {title}
                </h1>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'rgba(139, 92, 246, 0.14)',
                    color: '#a78bfa',
                    border: '1px solid rgba(139, 92, 246, 0.3)',
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                  }}
                >
                  Atendimento IA · WhatsApp
                </span>
              </div>
              {subtitle && (
                <p
                  style={{
                    margin: '2px 0 0',
                    fontSize: 13,
                    color: 'hsl(var(--text-secondary))',
                  }}
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {actions && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {actions}
            </div>
          )}
        </div>

        {/* Navegação responsiva sem overflow horizontal da página */}
        <nav
          aria-label="Navegação do Atendimento IA"
          className="aia-shell-nav"
        >
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon
            const active = tab.exact
              ? pathname === tab.href
              : pathname === tab.href || pathname?.startsWith(tab.href + '/')
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={`aia-shell-tab ${active ? 'is-active' : ''}`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </Link>
            )
          })}
        </nav>
      </header>

      <style jsx global>{`
        .aia-shell-nav {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
          border-top: 1px solid hsl(var(--border-subtle));
          padding-top: 10px;
          min-width: 0;
        }
        .aia-shell-tab {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 7px 13px;
          border-radius: 11px;
          font-size: 12.5px;
          font-weight: 600;
          text-decoration: none;
          white-space: nowrap;
          min-height: 36px;
          transition: all 0.16s ease;
          color: hsl(var(--text-secondary));
          background: hsl(var(--bg-elevated));
          border: 1px solid hsl(var(--border-subtle));
        }
        .aia-shell-tab:hover {
          color: hsl(var(--text-primary));
          border-color: hsl(var(--border-default));
        }
        .aia-shell-tab.is-active {
          font-weight: 700;
          color: #fff;
          background: linear-gradient(135deg, #2563eb 0%, #7c3aed 100%);
          border-color: rgba(99, 102, 241, 0.55);
          box-shadow: 0 4px 14px rgba(59, 130, 246, 0.25);
        }
      `}</style>

      {/* Banner de Migração SQL caso as tabelas ainda não tenham sido criadas no Supabase remoto */}
      {migrationRequired && (
        <div
          role="alert"
          style={{
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            borderRadius: 16,
            padding: '16px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, maxWidth: 780 }}>
            <AlertTriangle size={20} color="#f59e0b" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 14, color: 'hsl(var(--text-primary))' }}>
                Estrutura de Banco de Dados pendente de aplicação no Supabase
              </div>
              <div style={{ fontSize: 12.5, color: 'hsl(var(--text-secondary))', marginTop: 2, lineHeight: 1.5 }}>
                O arquivo de migração <code>supabase/migrations/20261223000000_create_atendimento_ia_module.sql</code> já está pronto no projeto. Copie o SQL abaixo, cole no <strong>SQL Editor</strong> do seu Supabase e clique em <strong>Run</strong> para ativar todas as tabelas e o Realtime.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleCopyMigrationSql}
              disabled={copyingSql}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '9px 14px',
                borderRadius: 10,
                background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                color: '#fff',
                border: 'none',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              {copiedSql ? <Check size={14} /> : <Copy size={14} />}
              {copiedSql ? 'SQL Copiado!' : 'Copiar SQL da Migração'}
            </button>
            {onRetrySchema && (
              <button
                type="button"
                onClick={onRetrySchema}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '9px 14px',
                  borderRadius: 10,
                  background: 'hsl(var(--bg-surface))',
                  color: 'hsl(var(--text-primary))',
                  border: '1px solid hsl(var(--border-default))',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={14} />
                Verificar Novamente
              </button>
            )}
          </div>
        </div>
      )}

      {/* Conteúdo Principal */}
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, width: '100%' }}>{children}</div>
    </div>
  )
}
