import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.neuaura.app',
  appName: 'NEUAURA',
  webDir: 'dist',
  plugins: {
    // No remote server URL; always bundle local dist/ assets.
  },
};

export default config;
