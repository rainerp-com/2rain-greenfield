/**
 * SCAN-1: keys as a handheld scanner sends them. The page tells a scanner from a
 * hand by the time each key carries, so every key here carries its own: a few
 * milliseconds after the one before it, however long the machine of the test
 * takes to hand them over. `page.keyboard.type` stamps a key when it is sent,
 * and on a busy machine that is the time of a hand.
 */
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

import type { CDPSession, Page } from '@playwright/test';

/** Milliseconds from one key to the next. */
const STEP = 6;
const ENDS = { Enter: ['\r', 13], Tab: ['', 9] } as const;
export type ScanEnd = keyof typeof ENDS;
const wires = new WeakMap<Page, Promise<CDPSession>>();

/** One code and the keys it ends with, to whatever has the focus. */
export async function scanKeys(
  page: Page,
  code: string,
  ...ends: readonly ScanEnd[]
): Promise<void> {
  let wire = wires.get(page);
  if (!wire) wires.set(page, (wire = page.context().newCDPSession(page)));
  const session = await wire;
  const keys = [
    ...[...code].map((sign) => ({
      key: sign,
      text: sign,
      // Only of letters, digits and the space: of other signs the number of the
      // sign is the number of another key (a full stop would be Delete).
      number: /[a-z0-9 ]/iu.test(sign) ? sign.toUpperCase().charCodeAt(0) : 0,
    })),
    ...(ends.length ? ends : (['Enter'] as const)).map((key) => ({
      key,
      text: ENDS[key][0],
      number: ENDS[key][1],
    })),
  ];
  const from = Date.now();
  // Sent together and in this order; the answers may come after a page left.
  await Promise.all(
    keys.flatMap(({ key, text, number }, at) => {
      const common = {
        key,
        code: key === ' ' ? 'Space' : key.length > 1 ? key : '',
        windowsVirtualKeyCode: number,
      };
      const time = (from + at * STEP) / 1000;
      return [
        session.send('Input.dispatchKeyEvent', {
          type: text ? 'keyDown' : 'rawKeyDown',
          ...common,
          ...(text && { text }),
          timestamp: time,
        }),
        session.send('Input.dispatchKeyEvent', {
          type: 'keyUp',
          ...common,
          timestamp: time + STEP / 2000,
        }),
      ];
    }),
  );
  // The scanner is done when its last key is: no later key has an earlier time.
  await delay(Math.max(0, from + keys.length * STEP - Date.now()));
}

/** Holds back every answer whose address has this in it. `asked` waits for the
 * page to ask, not longer than a person would, and says what never came. */
export async function holdAnswers(page: Page, part: string) {
  let release = () => {};
  let seen = () => {};
  const free = new Promise<void>((resolve) => (release = resolve));
  const came = new Promise<true>((resolve) => (seen = () => resolve(true)));
  const which = (url: URL) => url.search.includes(part);
  await page.route(which, async (route) => {
    seen();
    await free;
    await route.continue().catch(() => undefined);
  });
  return {
    async asked() {
      const stop = new AbortController();
      const late = delay(30_000, false as const, { signal: stop.signal });
      late.catch(() => undefined);
      const did = await Promise.race([came, late]);
      stop.abort();
      if (did) return;
      const said = await page.locator('[data-scan-said]').allInnerTexts();
      assert.fail(
        `the page ${page.url()} never asked for “${part}” after the scan; it says: ${said.join(' / ') || 'nothing'}`,
      );
    },
    release: () => release(),
    end: () => page.unroute(which),
  };
}
