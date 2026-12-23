import {defineConfig} from '@playwright/test';
import isolation from './onlineAlpha3.config';

// Reuse the DNS guard. The player and all responses are served from memory,
// without loading Next's environment files or starting a listening server.
export default defineConfig({
  testDir:'.',testMatch:'onlineAlpha3Player.pw.ts',outputDir:'../test-results/online-alpha3-player',
  use:isolation.use,workers:1
});
