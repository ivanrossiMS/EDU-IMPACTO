import type { Metadata } from 'next'
import './globals.css'
import { AppProvider } from '@/lib/context'
import { ReactQueryProvider } from '@/components/ReactQueryProvider'
import { GlobalAccessGuard } from '@/components/layout/GlobalAccessGuard'
import { Suspense } from 'react'

export const metadata: Metadata = {
  metadataBase: new URL('https://impacto-edu.net'),
  title: 'IMPACTO EDU — Sistema de Gestão Escolar',
  description: 'Plataforma enterprise de gestão escolar completa — acadêmico, financeiro, RH, CRM, comunicação, BI e IA.',
  manifest: '/manifest.webmanifest',
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0A0F24',
  interactiveWidget: 'resizes-content'
}

import { GlobalNavigationLoader } from '@/components/layout/GlobalNavigationLoader'
import { GlobalLogoutOverlay } from '@/components/layout/GlobalLogoutOverlay'
import { GlobalModuleTransitionOverlay } from '@/components/layout/GlobalModuleTransitionOverlay'
import { KeyboardProvider } from '@/components/providers/KeyboardProvider'
import { CapacitorResumeGuard } from '@/components/providers/CapacitorResumeGuard'
import { GlobalNotificationProvider } from '@/components/providers/GlobalNotificationProvider'
import { GlobalButtonEffects } from '@/components/providers/GlobalButtonEffects'
import { GlobalCrashShield } from '@/components/providers/GlobalCrashShield'
import { OneSignalWebScript } from '@/components/providers/OneSignalWebScript'
import { Toaster } from 'sonner'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="light" suppressHydrationWarning data-scroll-behavior="smooth" style={{ backgroundColor: '#0A0F24' }}>
      <head>
        {/* Preconnect para carregamento das fontes e conexões Supabase */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://tiles.openfreemap.org" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://tile.openstreetmap.org" />
        <link rel="dns-prefetch" href="https://server.arcgisonline.com" />
        {process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" />
        )}
        {/* Carregamento não-bloqueante para evitar tela branca em conexões lentas ou offline */}
        <link
          href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Inter:ital,opsz,wght@0,14..32,300;0,14..32,400;0,14..32,500;0,14..32,600;0,14..32,700;0,14..32,800;0,14..32,900;1,14..32,400&family=Outfit:wght@400;500;600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body style={{ minHeight: '100dvh', margin: 0, backgroundColor: '#0A0F24' }}>
        {/* Escudo global contra ChunkLoadError e unhandled rejections */}
        <GlobalCrashShield />
        <GlobalButtonEffects />
        <CapacitorResumeGuard />
        <ReactQueryProvider>
          <AppProvider>
            <GlobalLogoutOverlay />
            <Suspense fallback={null}>
              <GlobalModuleTransitionOverlay />
            </Suspense>
            <Suspense fallback={null}>
              <GlobalNavigationLoader />
            </Suspense>
            <GlobalNotificationProvider />
            <KeyboardProvider>
              <GlobalAccessGuard>
                {children}
              </GlobalAccessGuard>
            </KeyboardProvider>
          </AppProvider>
        </ReactQueryProvider>
        {/* OneSignal Web SDK isolado exclusivamente para Web desktop */}
        <OneSignalWebScript />
        <Toaster position="top-right" richColors theme="dark" closeButton />
        <div id="global-overlay-root"></div>
      </body>
    </html>
  )
}
