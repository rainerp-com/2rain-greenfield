// files-mode evidence accepts node:test entry points under test/. Run the same
// bill Task journey as the operations browser tier, with its pinned Chromium.
import { execFileSync } from 'node:child_process';
import test from 'node:test';

test('Bill Task browser journey', () => {
  const run = (...args: string[]) =>
    execFileSync('corepack', ['pnpm', 'exec', 'playwright', ...args], {
      stdio: 'inherit',
    });
  run('install', '--with-deps', 'chromium');
  run(
    'test',
    '--config',
    'apps/web/playwright.operations.config.ts',
    'payables.spec.ts',
  );
});
