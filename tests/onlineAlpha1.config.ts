import {defineConfig} from '@playwright/test';

// Keep the regular Playwright server (mocked connected play) independent.
// This suite needs a fresh server with no provider credentials. For a hosted
// run set XINYU_PREVIEW_URL to the isolated preview's HTTPS origin.
const preview = process.env.XINYU_PREVIEW_URL;
const baseURL = preview || 'http://127.0.0.1:3131';
if (preview && (new URL(preview).protocol !== 'https:' ||
    new URL(preview).origin !== preview.replace(/\/$/,''))) {
  throw Error('XINYU_PREVIEW_URL must be an HTTPS origin without a path or credentials.');
}

export default defineConfig({
  testDir: '.',
  testMatch: ['onlineAlpha1.pw.ts','audioRegression.spec.ts',...(preview ? [] : ['release.spec.ts'])],
  metadata: {hostedPractice:true},
  outputDir: '../test-results/online-alpha1',
  workers: 1,
  timeout: 45000,
  use: {
    baseURL, serviceWorkers:'block', actionTimeout: 6000,
    launchOptions: preview ? {} : {
      args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']
    },
    channel: process.env.XINYU_BROWSER_CHANNEL || undefined,
  },
  webServer: preview ? undefined : {
    cwd: '..',
    command: 'node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3131',
    url: baseURL, timeout: 120000, reuseExistingServer: false,
    env: {
      XINYU_HOSTED_PRACTICE: '1', OPENROUTER_API_KEY: '', OPENROUTER_MODEL: '',
      EDGE_TTS_PYTHON: 'xinyu-test-no-speech', NEXT_TELEMETRY_DISABLED: '1'
    }
  }
});
