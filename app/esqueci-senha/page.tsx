'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Mail, ArrowLeft, Send, CheckCircle2, AlertCircle, Shield, Lock, HelpCircle, BookOpen } from 'lucide-react';
import { BackgroundEffects } from '@/components/ui/LoginBackground';
import { getWhatsAppShareUrl } from '@/lib/whatsapp';
import { isNonDeliverableTestEmail } from '@/lib/utils/emailValidation';
import { TurnstileWidget, isTurnstileClientEnabled } from '@/components/security/TurnstileWidget';

export default function EsqueciSenha() {
  const [email, setEmail] = useState('');
  const [mensagem, setMensagem] = useState<{
    tipo: 'sucesso' | 'erro' | 'primeiro_acesso'
    texto: string
    usuario?: { nome?: string; email?: string; cargo?: string }
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const router = useRouter();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const emailParam = params.get('email');
      if (emailParam) {
        setEmail(decodeURIComponent(emailParam).trim());
      }
    }
  }, []);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMensagem(null);

    const emailLimpo = (email || '').trim().toLowerCase();
    if (isNonDeliverableTestEmail(emailLimpo)) {
      setMensagem({
        tipo: 'erro',
        texto: 'O domínio deste e-mail é reservado para testes/exemplos (RFC 2606) e não recebe mensagens. Por favor, informe um endereço de e-mail válido.',
      });
      setLoading(false);
      return;
    }

    if (isTurnstileClientEnabled() && !captchaToken) {
      setMensagem({
        tipo: 'erro',
        texto: 'Aguarde ou conclua a verificação de segurança (CAPTCHA) antes de continuar.',
      });
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/auth/recover-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailLimpo,
          origin: window.location.origin,
          captchaToken: captchaToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data.error) {
        if (data.needsFirstAccess) {
          setMensagem({
            tipo: 'primeiro_acesso',
            texto:
              data.error ||
              'Você ainda não realizou o seu Primeiro Acesso. Para criar sua senha pela primeira vez, acesse a opção "Primeiro Acesso" na tela de login.',
            usuario: data.user,
          });
        } else {
          setMensagem({
            tipo: 'erro',
            texto: data.error || 'Não foi possível enviar o link de recuperação. Tente novamente.',
          });
        }
      } else {
        setMensagem({
          tipo: 'sucesso',
          texto: 'Link seguro de recuperação enviado para o seu e-mail! Pode demorar alguns minutos para chegar.',
        });
      }
    } catch (err: any) {
      setMensagem({
        tipo: 'erro',
        texto: err?.message || 'Erro de conexão ao enviar instruções. Tente novamente.',
      });
    }
    
    setCaptchaToken(null);
    setCaptchaResetKey((k) => k + 1);
    setLoading(false);
  };

  return (
    <div 
      style={{ 
        minHeight: '100vh', 
        width: '100vw', 
        display: 'flex', 
        flexDirection: 'column', 
        alignItems: 'center', 
        justifyContent: 'center', 
        position: 'relative', 
        overflow: 'hidden',
        backgroundColor: '#0A0F24', 
        fontFamily: 'var(--font-inter), -apple-system, sans-serif' 
      }}
    >
      <BackgroundEffects />

      <div style={{ position: 'relative', zIndex: 10, width: '100%', maxWidth: '500px', padding: '0 20px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        
        {/* Logo Section */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px', marginBottom: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width:36, height:36, borderRadius:12, background:'linear-gradient(135deg, #3b82f6, #8b5cf6)', display:'flex', alignItems:'center', justifyContent:'center', boxShadow:'0 8px 24px rgba(59,130,246,0.4)', overflow: 'hidden' }}>
              <img src="/logo-impacto.png" alt="Logo Impacto" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <span style={{ fontSize: '28px', fontWeight: 900, letterSpacing: '1px', color: '#ffffff', fontFamily: 'var(--font-outfit), sans-serif', margin: 0, lineHeight: 1 }}>
              IMPACTO <span style={{ color: '#3b82f6' }}>EDU</span>
            </span>
          </div>
          <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 500, letterSpacing: '2px', textTransform: 'uppercase', marginTop: '4px' }}>
            Sistema de Ensino
          </span>
        </div>

        {/* Main Card */}
        <div 
          className="auth-card"
          style={{ 
            width: '100%', 
            borderRadius: '24px', 
            padding: '40px 32px', 
            position: 'relative', 
            overflow: 'hidden', 
            display: 'flex', 
            flexDirection: 'column',
            backgroundColor: 'rgba(15, 23, 42, 0.8)', 
            border: '1px solid rgba(255, 255, 255, 0.08)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
          }}
        >
          {/* Glowing Top Line */}
          <div style={{ position: 'absolute', top: 0, left: '20%', width: '60%', height: '2px', background: 'linear-gradient(90deg, transparent, rgba(59,130,246,0.9), transparent)', boxShadow: '0 0 20px rgba(59,130,246,0.9)' }} />

          {/* Shield Icon */}
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '24px', marginTop: '8px' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '64px', height: '64px' }}>
              <Shield style={{ position: 'absolute', width: '100%', height: '100%', color: 'rgba(59, 130, 246, 0.25)' }} strokeWidth={1} />
              <Lock style={{ width: '24px', height: '24px', color: '#ffffff', zIndex: 10 }} strokeWidth={2} />
              <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', filter: 'blur(16px)', backgroundColor: 'rgba(59, 130, 246, 0.25)' }} />
            </div>
          </div>

          {/* Titles */}
          <h2 style={{ fontSize: '26px', fontWeight: 800, color: '#ffffff', textAlign: 'center', marginBottom: '12px', fontFamily: 'var(--font-outfit), sans-serif', margin: '0 0 12px 0' }}>
            Recuperar Senha
          </h2>
          <p style={{ color: '#94a3b8', fontSize: '14px', textAlign: 'center', marginBottom: '32px', lineHeight: 1.6, margin: '0 0 32px 0' }}>
            Não se preocupe! Informe seu e-mail e enviaremos as instruções
            para você voltar a acessar sua conta.
          </p>

          {mensagem && mensagem.tipo === 'primeiro_acesso' ? (
            <div
              style={{
                marginBottom: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                borderRadius: '16px',
                padding: '18px',
                fontSize: '14px',
                backgroundColor: 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                color: '#fbbf24',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <AlertCircle size={22} style={{ flexShrink: 0, marginTop: '2px', color: '#fbbf24' }} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <strong style={{ fontSize: '15px', color: '#fde68a', lineHeight: 1.3 }}>
                    Primeiro Acesso ainda não realizado
                  </strong>
                  <span style={{ fontSize: '13px', color: 'rgba(255, 255, 255, 0.85)', lineHeight: 1.55 }}>
                    {mensagem.usuario?.nome
                      ? `${mensagem.usuario.nome} (${mensagem.usuario.cargo || 'Usuário'}): identificamos`
                      : 'Identificamos'}{' '}
                    que você ainda não concluiu o seu primeiro cadastro de senha no sistema. Por segurança, a redefinição de senha só é liberada após o Primeiro Acesso.
                  </span>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.6)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  color: '#cbd5e1',
                  fontSize: '12.5px',
                  lineHeight: 1.6,
                }}
              >
                <div style={{ fontWeight: 700, color: '#93c5fd', marginBottom: '4px', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Instruções para criar sua senha:
                </div>
                <ol style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li>Clique no botão <strong>&quot;Realizar Primeiro Acesso&quot;</strong> abaixo (ou na tela de login).</li>
                  <li>Informe seu e-mail cadastrado para receber o código de ativação de 6 dígitos.</li>
                  <li>Digite o código recebido no seu e-mail e cadastre sua senha de acesso.</li>
                </ol>
              </div>

              <button
                type="button"
                onClick={() => {
                  const targetEmail = (email || mensagem.usuario?.email || '').trim().toLowerCase();
                  router.push(
                    targetEmail
                      ? `/login?step=first_access_verify&email=${encodeURIComponent(targetEmail)}`
                      : '/login?step=first_access_verify'
                  );
                }}
                style={{
                  width: '100%',
                  borderRadius: '12px',
                  padding: '13px 16px',
                  fontWeight: 700,
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  color: '#ffffff',
                  border: '1px solid rgba(139, 92, 246, 0.4)',
                  cursor: 'pointer',
                  background: 'linear-gradient(135deg, #3b82f6 0%, #6366f1 50%, #8b5cf6 100%)',
                  boxShadow: '0 6px 18px rgba(99, 102, 241, 0.35)',
                  transition: 'all 0.2s',
                }}
              >
                <span>🔑</span>
                <span>Realizar Primeiro Acesso</span>
              </button>
            </div>
          ) : mensagem ? (
            <div 
              style={{ 
                marginBottom: '24px', 
                display: 'flex', 
                alignItems: 'flex-start', 
                gap: '12px', 
                borderRadius: '12px', 
                padding: '16px', 
                fontSize: '14px', 
                fontWeight: 500,
                backgroundColor: mensagem.tipo === 'erro' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                border: `1px solid ${mensagem.tipo === 'erro' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)'}`,
                color: mensagem.tipo === 'erro' ? '#f87171' : '#34d399'
              }}
            >
              {mensagem.tipo === 'erro' ? <AlertCircle size={20} style={{ flexShrink: 0, marginTop: '2px' }} /> : <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: '2px' }} />}
              <span style={{ lineHeight: 1.5 }}>{mensagem.texto}</span>
            </div>
          ) : null}

          <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%', margin: 0 }}>
            {/* Email Input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
              <label style={{ fontSize: '12px', fontWeight: 800, color: '#3b82f6', letterSpacing: '1px', textTransform: 'uppercase', marginLeft: '4px' }}>
                E-MAIL CADASTRADO
              </label>
              <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
                <div style={{ position: 'absolute', left: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                  <Mail size={20} color="#94a3b8" />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (mensagem) setMensagem(null);
                  }}
                  required
                  className="login-input"
                  style={{ 
                    width: '100%', 
                    borderRadius: '16px', 
                    padding: '16px 16px 16px 48px', 
                    fontSize: '15px', 
                    color: '#ffffff', 
                    outline: 'none', 
                    backgroundColor: 'rgba(30, 41, 59, 0.9)', 
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    transition: 'all 0.2s',
                    boxSizing: 'border-box',
                    colorScheme: 'dark'
                  }}
                  placeholder="exemplo@escola.com.br"
                />
              </div>
            </div>

            <TurnstileWidget
              theme="dark"
              action="recover_password"
              resetKey={captchaResetKey}
              onToken={setCaptchaToken}
            />

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              style={{ 
                width: '100%', 
                borderRadius: '16px', 
                padding: '18px', 
                fontWeight: 600, 
                fontSize: '15px', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                gap: '12px', 
                color: '#ffffff', 
                border: 'none', 
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.7 : 1,
                background: 'linear-gradient(90deg, #2563eb, #4f46e5)',
                boxShadow: '0 8px 20px rgba(59,130,246,0.3)',
                fontFamily: 'var(--font-inter), sans-serif',
                transition: 'all 0.2s'
              }}
            >
              {loading ? (
                <div style={{ width: '20px', height: '20px', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#ffffff', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
              ) : (
                <Send size={18} />
              )}
              <span>{loading ? 'Enviando...' : 'Enviar instruções'}</span>
            </button>
          </form>

          {/* Divider */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', margin: '28px 0', width: '100%' }}>
            <div style={{ flex: 1, height: '1px', backgroundColor: 'rgba(255,255,255,0.08)' }} />
            <span style={{ fontSize: '12px', fontWeight: 600, letterSpacing: '2px', textTransform: 'uppercase', color: '#64748b' }}>
              OU
            </span>
            <div style={{ flex: 1, height: '1px', backgroundColor: 'rgba(255,255,255,0.08)' }} />
          </div>

          {/* Back to Login Link */}
          <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
            <button
              type="button"
              onClick={() => router.push('/login')}
              style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px', 
                fontSize: '14px', 
                fontWeight: 600, 
                backgroundColor: 'transparent', 
                border: 'none', 
                cursor: 'pointer',
                color: '#3b82f6',
                padding: '8px'
              }}
            >
              <ArrowLeft size={16} />
              Voltar para o login
            </button>
          </div>
        </div>

        {/* Support Box */}
        <div 
          style={{ 
            marginTop: '24px', 
            width: '100%', 
            borderRadius: '20px', 
            padding: '20px', 
            display: 'flex', 
            flexDirection: 'column',
            gap: '16px',
            backgroundColor: 'rgba(15, 23, 42, 0.6)', 
            border: '1px solid rgba(255, 255, 255, 0.05)',
            boxSizing: 'border-box'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0, backgroundColor: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
              <HelpCircle size={24} color="#3b82f6" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#ffffff' }}>
                Precisa de ajuda?
              </span>
              <span style={{ fontSize: '12px', lineHeight: 1.5, color: '#94a3b8' }}>
                Entre em contato com nossa equipe através do WhatsApp.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.open(getWhatsAppShareUrl('556730286316', 'Olá, preciso de ajuda para recuperar minha senha no IMPACTO-EDU'), '_blank')}
            style={{
              width: '100%',
              padding: '14px',
              borderRadius: '12px',
              backgroundColor: '#25D366',
              color: '#ffffff',
              border: 'none',
              fontWeight: 700,
              fontSize: '14px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(37,211,102,0.15)',
              transition: 'all 0.2s',
              fontFamily: 'var(--font-inter), -apple-system, sans-serif'
            }}
            onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 6px 16px rgba(37,211,102,0.25)' }}
            onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(37,211,102,0.15)' }}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.347-.272.297-1.04 1.016-1.04 2.479 0 1.463 1.065 2.876 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
            </svg>
            Solicitar nova senha
          </button>
        </div>
      </div>
      
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}} />
    </div>
  );
}
