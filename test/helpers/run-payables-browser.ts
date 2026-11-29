// files-mode evidence accepts node:test entry points under test/. Run the bill
// Task with the same selected-spec runner and Chromium as quick CI.
import { execFileSync } from 'node:child_process';
import test from 'node:test';

test('Bill Task browser journey', () => {
  const options = {
    stdio: 'inherit' as const,
    env: {
      ...process.env,
      CI_FILES: JSON.stringify(['apps/web/test/browser/payables.spec.ts']),
    },
  };
  execFileSync(
    'corepack',
    ['pnpm', 'exec', 'playwright', 'install', '--with-deps', 'chromium'],
    options,
  );
  execFileSync(
    'corepack',
    [
      'pnpm',
      'exec',
      'bash',
      'scripts/run-suite.sh',
      'quick-browser',
      '--normalize-playwright',
      '--',
      'playwright',
      'test',
      '--config',
      'apps/web/playwright.quick.config.ts',
    ],
    options,
  );
});
