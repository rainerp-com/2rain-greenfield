import assert from 'node:assert/strict';
import type { OwnerClicks } from './owner-clicks.js';

/** OWNER-COUNT-1, COUNT-BOOKS-1: a stock count as an owner clicks it. */
/** The count's own page, opened from the list by its number. */
export async function openCount(o: OwnerClicks, count = 'CNT-000001') {
  await o.sidebar('Stock counts');
  await o.open(count);
}

/**
 * Its lines as shown, by product: expected, counted and difference. A count
 * lists its products in no order a person can predict, so the line number of
 * each is read from the page too (`lineOf`).
 */
export async function countedLines(o: OwnerClicks) {
  return (await countTable(o))
    .map((row) => [row[1]!, ...row.slice(3, 6)])
    .sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
}

async function countTable(o: OwnerClicks) {
  const table = (await o.tables()).find((one) =>
    one.columns.includes('Physical count'),
  );
  assert.ok(table, 'the count shows no lines');
  assert.deepEqual(table.columns, [
    'Line',
    'Product',
    'Lot or serial',
    'Expected',
    'Physical count',
    'Variance',
    'Unit',
  ]);
  return table.rows;
}

/** The number of the line that counts `product`, on the count's page. */
async function lineOf(o: OwnerClicks, product: string) {
  const row = (await countTable(o)).find((cells) => cells[1] === product);
  assert.ok(row, 'the count has no line for ' + product);
  return row[0]!;
}

/** A task of the count page, opened and confirmed; what it then says. */
export async function countTask(o: OwnerClicks, name: string) {
  await o.inDialog(name, 'Confirm ' + name);
  return o.inDialog('Confirm ' + name);
}

/** A task the count refuses: what its dialog says, then back to the count. */
export async function refusedTask(o: OwnerClicks, name: string) {
  const said = await countTask(o, name);
  assert.doesNotMatch(
    said,
    /Retry same request|Earlier steps may have committed|INVENTORY_/u,
    'a refusal with a reason still speaks in codes or offers a retry',
  );
  await o.press('Back to order');
  return said;
}

/** The quantity typed for each product, saved from the count's Edit page. */
export async function enterCounts(
  o: OwnerClicks,
  entries: Readonly<Record<string, string>>,
) {
  const lines: [string, string][] = [];
  for (const [product, quantity] of Object.entries(entries))
    lines.push([await lineOf(o, product), quantity]);
  await o.press('Edit');
  for (const [line, quantity] of lines)
    await o.fill('Line ' + line + ' physical count', quantity);
  await o.press('Save draft');
}

/** Every row of a stock page, without its selection box. */
export async function stockRows(
  o: OwnerClicks,
  name: 'Stock by location' | 'Inventory value',
) {
  await o.sidebar(name);
  const { rows } = await o.table();
  return rows
    .map((row) =>
      name === 'Stock by location' ? row.slice(1, 4) : row.slice(1, 6),
    )
    .sort((a, b) => (a.join() < b.join() ? -1 : 1));
}

/** A blind count of the north depot, started: its lines are listed. */
export async function startBlindCount(o: OwnerClicks) {
  await o.sidebar('Stock counts');
  await o.press('New');
  await o.choose('Location', 'North', 'North depot', 'North depot NORTH');
  await o.fill('Counting mode', 'Blind: hide what is expected until review');
  await o.fill('Narrative', 'Monthly count');
  // Start counting lists what is there; the empty first line is taken off.
  await o.removeOnlyLine();
  await o.press('Save draft');
  assert.match(await countTask(o, 'Start counting'), /Start counting: done/u);
}
