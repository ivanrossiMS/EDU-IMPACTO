import type { NextConfig } from 'next'; 

const securityHeaders = [
  // Allow framing for same-origin and Capacitor Native WebViews
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  // Prevent MIME-type sniffing
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Force HTTPS for 1 year (production only)
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  // Disable browser DNS prefetch
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  // Referrer policy
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Permissions policy — allow camera on same-origin for guided biometric photo capture
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), interest-cohort=()' },
  // Content-Security-Policy — allow Capacitor native schemes and inline scripts
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self' capacitor: http://localhost:* https://localhost:*",
      "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' 'unsafe-inline' capacitor: http://localhost:* https://localhost:* https://cdn.onesignal.com https://api.onesignal.com https://onesignal.com https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://onesignal.com https://cdn.onesignal.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https: capacitor:",
      "media-src 'self' blob: https://*.supabase.co https://*.supabase.in capacitor:",
      "connect-src 'self' capacitor: http://localhost:* https://localhost:* https://*.supabase.co https://*.supabase.in wss://*.supabase.co https://viacep.com.br https://*.onesignal.com https://script.google.com https://*.googleusercontent.com https://www.googleapis.com https://*.google.com https://tiles.openfreemap.org https://*.openfreemap.org https://server.arcgisonline.com https://*.basemaps.cartocdn.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://upload.wikimedia.org https://thumb.wikimedia.org https://commons.wikimedia.org https://challenges.cloudflare.com",
      "worker-src 'self' blob: capacitor: https://cdn.onesignal.com https://onesignal.com",
      "frame-src 'self' data: blob: capacitor: https://onesignal.com https://*.supabase.co https://*.supabase.in https://challenges.cloudflare.com",
      "frame-ancestors 'self' capacitor: http://localhost:* https://localhost:*",
    ].join('; '),
  },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ['pdfjs-dist', 'pdf2json', 'sharp'],
  // ── Performance ─────────────────────────────────────────────────
  experimental: {
    // Otimiza imports para melhor tree-shaking e bundle menor
    optimizePackageImports: [
      'lucide-react',
      '@supabase/supabase-js',
      'framer-motion',
      'recharts',
      'date-fns',
      'three',
      // PERFORMANCE: Adicional — evita importar o pacote inteiro nos bundles
      '@radix-ui/react-accordion',
      '@radix-ui/react-avatar',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-select',
      '@radix-ui/react-tabs',
      '@tanstack/react-query',
      '@tanstack/react-table',
    ],
    // PERFORMANCE: staleTimes — controla por quanto tempo (ms) o Next.js
    // considera os dados de rota "frescos" no cliente antes de re-fetch.
    // Reduz re-fetches desnecessários ao navegar entre páginas.
    staleTimes: {
      dynamic: 30,   // rotas dinâmicas: 30s antes de re-fetch (era 0s)
      static: 300,   // rotas estáticas: 5min (padrão do Next.js)
    },
    serverActions: {
      bodySizeLimit: '100mb',
    },
    proxyClientMaxBodySize: '100mb',
    // Executa compilação Webpack em worker dedicado (desativado por padrão quando há custom webpack())
    // e ativa otimizações de memória para evitar Abort trap: 6 (OOM exit code 134) em CI
    webpackBuildWorker: true,
    webpackMemoryOptimizations: true,
  },
  productionBrowserSourceMaps: false,

  // ── Images ──────────────────────────────────────────────────────
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: '*.supabase.in' },
      { protocol: 'https', hostname: 'picsum.photos' },
      { protocol: 'https', hostname: '*.picsum.photos' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: '*.unsplash.com' },
      { protocol: 'https', hostname: '*.googleusercontent.com' },
      { protocol: 'https', hostname: 'upload.wikimedia.org' },
      { protocol: 'https', hostname: 'thumb.wikimedia.org' },
      { protocol: 'https', hostname: 'commons.wikimedia.org' },
    ],
    // Enable modern image formats
    formats: ['image/avif', 'image/webp'],
  },

  // ── Compiler ────────────────────────────────────────────────────
  compiler: {
    // Remove console logs in production
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false,
  },

  // ── Security Headers ────────────────────────────────────────────
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },

  // ── Redirects legados (GeoGuess -> Impacto - Geo) ────────────────
  async redirects() {
    return [
      { source: '/impacto-play/geoguess', destination: '/impacto-play/geo', permanent: false },
      { source: '/impacto-play/geoguess/:path*', destination: '/impacto-play/geo/:path*', permanent: false },
    ];
  },

  // ── Rewrites para Catracas iDFace (Modo iDCloud Personalizado) ───
  async rewrites() {
    return [
      { source: '/push.fcgi', destination: '/api/portaria/webhook' },
      { source: '/idcloud.fcgi', destination: '/api/portaria/webhook' },
      { source: '/push', destination: '/api/portaria/webhook' },
      { source: '/idcloud', destination: '/api/portaria/webhook' },
      { source: '/get_actions.fcgi', destination: '/api/portaria/webhook' },
      { source: '/set_result.fcgi', destination: '/api/portaria/webhook' },
    ];
  },

  // ── Webpack Custom Aliases ─────────────────────────────────────
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      'pdfjs-dist$': 'pdfjs-dist/build/pdf.min.mjs',
    };
    return config;
  },
};

export default nextConfig;
