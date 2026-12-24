import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import { linkStaffRecord } from './owner-clicks-repair.js';
import { visitCompany, type VisitCompany } from './owner-clicks-contract.js';
import type { OwnerClicks } from './owner-clicks.js';
import { countHands, type HandCount } from './whole-shops.js';

/** Longer than either shop takes on a slow machine (the shard job's limit). */
export const SHOP_LIMIT = { timeout: 1_700_000 };
type Choice = Parameters<typeof visitCompany>[1];

/**
 * One whole business from a blank company: its designs, then `run`. Prints
 * the clicks, the entries and the seconds of every phase, and of the set-up.
 */
export async function wholeShop(
  t: TestContext,
  choice: Omit<Choice, 'onMark' | 'onPage'>,
  run: (company: VisitCompany) => Promise<void>,
) {
  let hands: ReturnType<typeof countHands> | undefined;
  const phases: (HandCount & { phase: string; seconds: number })[] = [];
  let before: HandCount = { clicks: 0, entries: 0 };
  try {
    await visitCompany(
      t,
      {
        ...choice,
        onPage(page) {
          hands = countHands(page);
        },
        onMark(phase, seconds) {
          const { clicks, entries } = hands!.total;
          phases.push({
            phase,
            clicks: clicks - before.clicks,
            entries: entries - before.entries,
            seconds,
          });
          before = { clicks, entries };
        },
      },
      run,
    );
  } finally {
    hands?.stop();
    for (const { phase, clicks, entries, seconds } of phases)
      t.diagnostic(
        `HANDS ${phase}: ${String(clicks)} clicks, ${String(entries)} entries, ${String(seconds)} s`,
      );
  }
}

/** The owner's own sign-in linked to their contact, so that they can clock. */
export async function linkOwnContact({ f, o, page }: VisitCompany) {
  await o.sidebar('Customers and suppliers');
  await o.open('Pilot owner');
  const contact = o.record();
  await o.taskWindow('Add role', { Role: 'Worker' });
  await page.goto(f.realm.identityOrigin + '/staff');
  const staffId = /Staff ID ([0-9a-f-]{36})/u.exec(
    await page.locator('body').innerText(),
  )?.[1];
  assert.ok(staffId, 'the Staff page does not show the owner’s Staff ID');
  await linkStaffRecord(page, staffId, contact);
  await o.home();
}

/** "Stock by location": on hand of each item at each place, by code. */
export async function stockAt(o: OwnerClicks) {
  await o.sidebar('Stock by location');
  const { columns, rows } = await o.table();
  const [item, place, hand] = ['Item', 'Location', 'On hand'].map((name) => {
    const at = columns.findIndex((column) => column.startsWith(name));
    assert.ok(at >= 0, `${name} is not in ${JSON.stringify(columns)}`);
    return at;
  });
  return Object.fromEntries(
    rows
      .filter((row) => row[hand!] !== '0')
      .map((row) => [`${row[item!]!} at ${row[place!]!}`, row[hand!]!]),
  );
}

/** "Inventory value": each item's quantity and value, as shown. */
export async function valueOf(o: OwnerClicks) {
  await o.sidebar('Inventory value');
  return (await o.table()).rows;
}

/**
 * The company's trial balance page, one signed amount an account (debit
 * less credit). Income and cost are one figure: the page shows the ones of an
 * earlier year as "Prior years’ earnings".
 */
export async function trialByAccount(o: OwnerClicks) {
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  await o.open('Trial balance');
  const [accounts, whole] = await o.tables();
  assert.equal(accounts?.caption, 'Account balances');
  assert.equal(whole?.rows[0]?.at(-1), 'Balanced');
  const cents = new Map<string, number>();
  for (const [, , name = '', kind = '', debit, credit] of accounts.rows) {
    const key =
      ['income', 'expense'].includes(kind) || name.startsWith('Prior years')
        ? 'Income less cost'
        : name;
    cents.set(
      key,
      (cents.get(key) ?? 0) +
        Math.round(Number(debit) * 100) -
        Math.round(Number(credit) * 100),
    );
  }
  return Object.fromEntries(
    [...cents].map(([name, amount]) => [name, (amount / 100).toFixed(2)]),
  );
}
