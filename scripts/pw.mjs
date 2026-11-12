// Loads Playwright from the project (npm i -D playwright) or from a global install.
import { createRequire } from 'node:module';
let pw;
try {
  pw = await import('playwright');
} catch {
  pw = createRequire(import.meta.url)('playwright');
}
export const { chromium } = pw;
