import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'no.nodia.installasjonsplan',
  appName: 'Nodia Installasjonsplan',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
