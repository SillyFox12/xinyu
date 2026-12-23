import {defineConfig} from '@playwright/test';

// Local-only isolation check. A missing test credential must never inherit
// production or the legacy self-hosted key. No preview URL is accepted.
const baseURL = 'http://127.0.0.1:3133';
export default defineConfig({
  testDir:'.',testMatch:'onlineAlpha3Secrets.pw.ts',workers:1,timeout:45000,
  outputDir:'../test-results/online-alpha3',
  use:{baseURL,serviceWorkers:'block',channel:process.env.XINYU_BROWSER_CHANNEL || undefined,
    launchOptions:{args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']}},
  webServer:{cwd:'..',command:'node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3133',
    url:baseURL,reuseExistingServer:false,timeout:120000,
    env:{NEXT_TELEMETRY_DISABLED:'1',EDGE_TTS_PYTHON:'xinyu-test-no-speech',
      XINYU_HOSTED_AI:'1',XINYU_HOSTED_PRACTICE:'0',XINYU_ENV:'test',
      XINYU_TEST_KEY:'',XINYU_DEVELOPMENT_KEY:'synthetic-private-development',
      XINYU_PRODUCTION_KEY:'synthetic-private-production',OPENROUTER_API_KEY:'synthetic-private-legacy'}
  }
});
