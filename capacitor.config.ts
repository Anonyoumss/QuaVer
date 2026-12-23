import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.anonyoumss.quaver',
  appName: 'QuaVer',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
