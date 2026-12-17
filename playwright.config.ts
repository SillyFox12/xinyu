import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch:'*.spec.ts',
  use:{baseURL:'http://127.0.0.1:3127'},
  webServer:{env:{OPENROUTER_API_KEY:'intercepted-in-test'},command:'npm run dev -- -H 127.0.0.1 -p 3127', url:'http://127.0.0.1:3127', timeout:120000}
});

