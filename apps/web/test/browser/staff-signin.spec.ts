import { expect, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

test('a Chromium passkey enrolls a staff member, signs in to the installed ERP, and retires the session everywhere', async () => {
  test.setTimeout(360000);
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--import', 'tsx', 'test/helpers/staff-browser-journey.ts'],
    { timeout: 330000 },
  );
  for (const method of ['GET', 'POST']) {
    const prefix = 'Staff preview ' + method + ' ';
    const readings = stdout
      .split('\n')
      .filter((line) => line.startsWith(prefix));
    expect(readings).toHaveLength(1);
    const { transactions, statements } = JSON.parse(
      readings[0]!.slice(prefix.length),
    ) as { transactions: number; statements: number };
    expect(transactions).toBeGreaterThan(0);
    expect(statements).toBeGreaterThan(0);
    process.stdout.write(
      prefix + transactions + ' transactions, ' + statements + ' statements.\n',
    );
  }
});
