import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'no.nodia.installasjonsplan',
  appName: 'Installasjonsplan',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'never',
  },
  plugins: {
    SystemBars: {
      style: 'LIGHT',
    },
  },
};

export default config;
