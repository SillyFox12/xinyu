import {defineConfig} from '@playwright/test';
import practice from './onlineAlpha1.config';

// Reuse exactly the same keyless Practice server and optional HTTPS preview.
export default defineConfig({
  ...practice,
  testMatch:['onlineAlpha2.pw.ts'],
  outputDir:'../test-results/online-alpha2'
});
