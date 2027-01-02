import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.impactoedu.agenda',
  appName: 'Impacto Edu',
  webDir: 'out',
  server: {
    url: 'https://impacto-edu.net',
    cleartext: false,
    errorPath: 'offline-retry.html',
  },
  plugins: {
    CapacitorCookies: {
      enabled: true,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK'
    },
    SplashScreen: {
      launchShowDuration: 3000,
      launchAutoHide: true,
      backgroundColor: "#0A0F24",
      showSpinner: true,
      iosSpinnerStyle: "small",
      androidSpinnerStyle: "small",
      spinnerColor: "#60A5FA",
      androidScaleType: "CENTER_CROP",
      splashFullScreen: true,
      splashImmersive: true,
    },
    PrivacyScreen: {
      enable: false,
    }
  }
};

export default config;
