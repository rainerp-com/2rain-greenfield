// Rental+repair setup through the real Customize screen: a "Rental unit"
// record type with a lifecycle, three units, a Board view, an action; then
// list/record/form/board/task at 1440 and 390. Throwaway branch only.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(process.cwd() + '/apps/web/package.json');
const { chromium } = require('@playwright/test');
const [base, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const p = await b.newPage();
p.setDefaultTimeout(600_000);
const log = [];
const VIEW = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } };
async function shot(n, vw = 1440) {
  const h = await p.evaluate(() => document.documentElement.scrollHeight);
  await p.screenshot({ path: `${out}/rent-${n}-${vw}.png`, fullPage: true, clip: { x: 0, y: 0, width: vw, height: Math.min(h, vw === 390 ? 2200 : 1800) } });
  log.push({ n, vw, url: p.url() });
  console.log('shot', n, vw, p.url());
}
async function step(label, fn) {
  try { await fn(); } catch (e) { log.push({ label, error: String(e).slice(0, 400) }); console.log('STEP FAILED', label, String(e).slice(0, 300)); }
}
async function approveAndActivate(tag) {
  await shot(tag + '-drafted');
  await p.getByRole('button', { name: 'Approve' }).first().click();
  await p.waitForLoadState('load');
  await p.getByRole('button', { name: 'Activate now' }).first().click();
  await p.waitForLoadState('load');
  await shot(tag + '-activated');
}
await p.setViewportSize(VIEW[1440]);
let list, record, board;
await step('record type', async () => {
  await p.goto(base + '/?customize');
  const f = p.locator('form[data-customize-form="addRecordType"]');
  await f.locator('input[name="label"]').fill('Rental unit');
  const fields = [['Serial number', 'text'], ['Daily rate', 'number'], ['Next service', 'date'], ['Category', 'choice', 'Lift, Generator, Compressor, Heater']];
  for (const [i, [label, type, opts]] of fields.entries()) {
    const n = i + 2;
    await f.locator(`input[name="field_${n}_label"]`).fill(label);
    await f.locator(`select[name="field_${n}_type"]`).selectOption(type).catch(() => console.log('no type', type));
    if (opts) await f.locator(`input[name="field_${n}_options"]`).fill(opts);
  }
  await f.locator('summary', { hasText: 'States and actions' }).click();
  await f.locator('input[name="initial"]').fill('Available');
  const states = [['Available', 'success'], ['On rent', 'inProgress'], ['In repair', 'attention'], ['Retired', '']];
  for (const [i, [s, r]] of states.entries()) {
    await f.locator(`input[name="state_${i + 1}_label"]`).fill(s);
    if (r) await f.locator(`select[name="state_${i + 1}_role"]`).selectOption(r);
  }
  const tr = [['Rent out', 'Available', 'On rent'], ['Return', 'On rent', 'Available'], ['Send to repair', 'Available', 'In repair'], ['Repaired', 'In repair', 'Available'], ['Retire', 'Available', 'Retired']];
  for (const [i, [a, fr, to]] of tr.entries()) {
    await f.locator(`input[name="transition_${i + 1}_label"]`).fill(a);
    await f.locator(`input[name="transition_${i + 1}_from"]`).fill(fr);
    await f.locator(`input[name="transition_${i + 1}_to"]`).fill(to);
  }
  await f.getByRole('button', { name: 'Draft this record type' }).click();
  await p.waitForLoadState('load');
  await approveAndActivate('customize-type');
  await p.goto(base + '/');
  await p.getByRole('navigation', { name: 'Release navigation' }).getByRole('link', { name: 'Rental unit', exact: true }).click();
  await p.waitForLoadState('load');
  list = p.url();
});
await step('records', async () => {
  for (const [name, serial, rate, cat] of [['Scissor lift SL-19', 'SL19-4471', '185', 'Lift'], ['Generator G-40', 'G40-0093', '240', 'Generator'], ['Heater H-07', 'H07-1180', '60', 'Heater']]) {
    await p.goto(list);
    await p.getByRole('link', { name: 'New', exact: true }).first().click();
    await p.waitForLoadState('load');
    if (name.startsWith('Scissor')) await shot('new-form');
    await p.getByLabel('Name', { exact: true }).fill(name);
    await p.getByLabel('Serial number', { exact: true }).fill(serial);
    await p.getByLabel('Daily rate', { exact: true }).fill(rate).catch(() => {});
    await p.getByLabel('Next service', { exact: true }).fill('2026-12-15').catch(() => {});
    await p.getByRole('combobox', { exact: true, name: 'Category' }).selectOption({ label: cat }).catch(() => {});
    await p.locator('[data-platform-slot="record:commandBar"]').getByRole('button', { name: 'Save' }).click();
    await p.waitForLoadState('load');
    if (name.startsWith('Scissor')) await shot('after-save');
  }
  await p.goto(list);
  await p.getByRole('link', { name: 'Scissor lift SL-19' }).first().click();
  await p.waitForLoadState('load');
  record = p.url();
});
await step('action', async () => {
  await p.goto(record);
  const act = p.getByRole('button', { name: 'Rent out' }).or(p.getByRole('link', { name: 'Rent out' })).first();
  if (!(await act.isVisible())) { await p.getByRole('button', { name: /…|\.\.\.|More/ }).first().click().catch(() => {}); }
  await shot('record-actions-open');
  await act.click();
  await p.waitForLoadState('load');
  await shot('rent-out-task');
  const confirm = p.getByRole('button', { name: /Confirm|Rent out/ }).last();
  await confirm.click();
  await p.waitForLoadState('load');
  await shot('rent-out-done');
});
await step('board', async () => {
  await p.goto(base + '/?customize');
  const av = p.locator('fieldset', { hasText: 'Add view' });
  await av.locator('select').first().selectOption({ label: 'Rental unit' });
  await av.getByRole('button', { name: 'Add Board view' }).click();
  await p.waitForLoadState('load');
  await shot('board-editor');
  await p.getByRole('button', { name: 'Draft Board' }).click();
  await p.waitForLoadState('load');
  await approveAndActivate('customize-board');
  await p.goto(list);
  const tab = p.getByRole('link', { name: /board/i }).first();
  await tab.click();
  await p.waitForLoadState('load');
  board = p.url();
});
for (const vw of [1440, 390]) {
  await p.setViewportSize(VIEW[vw]);
  if (list) await step('list ' + vw, async () => { await p.goto(list); await shot('list', vw); });
  if (record) await step('record ' + vw, async () => { await p.goto(record); await shot('record', vw); });
  if (list) await step('form ' + vw, async () => { await p.goto(list); await p.getByRole('link', { name: 'New', exact: true }).first().click(); await p.waitForLoadState('load'); await shot('form', vw); });
  if (board) await step('board ' + vw, async () => { await p.goto(board); await shot('board', vw); });
  await step('customize ' + vw, async () => { await p.goto(base + '/?customize'); await shot('customize-after', vw); });
}
writeFileSync(`${out}/rent-index.json`, JSON.stringify({ list, record, board, log }, null, 1));
await b.close();
