/**
 * SCAN-1: a code as a scanner types it. The keys go to the browser in one burst,
 * none waiting for the one before: `keyboard.type` waits for each, and on a slow
 * machine more than 50 ms pass between two, which the page takes for a person.
 */
import type { CDPSession, Page } from '@playwright/test';

const sessions = new WeakMap<Page, Promise<CDPSession>>();
const ENDS = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
} as const;

export async function scannerTypes(
  page: Page,
  code: string,
  /** What it is set to send after the code. */
  ...ends: readonly (keyof typeof ENDS)[]
): Promise<void> {
  const open = sessions.get(page) ?? page.context().newCDPSession(page);
  sessions.set(page, open);
  const browser = await open;
  await page.bringToFront();
  // Each key carries its own time, 6 ms after the one before.
  let at = Date.now() / 1000;
  await Promise.all(
    [
      ...[...code].map((key) => ({ key, text: key })),
      ...(ends.length ? ends : (['Enter'] as const)).map((end) => ENDS[end]),
    ].flatMap((key) => {
      at += 0.006;
      return [
        browser.send('Input.dispatchKeyEvent', {
          type: 'keyDown',
          timestamp: at,
          ...key,
        }),
        browser.send('Input.dispatchKeyEvent', {
          type: 'keyUp',
          timestamp: at + 0.002,
          key: key.key,
        }),
      ];
    }),
  );
}
