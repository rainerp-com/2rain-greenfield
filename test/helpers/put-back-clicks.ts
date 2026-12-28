/**
 * RETURN-PART-2: one company on the shipped starter (purchase orders, goods
 * receipts, sales orders with their invoice), whose sales orders let part of a
 * slip come back, installed as the deployment's own application; and the clicks
 * its signed-in owner makes. Every press is made in a real browser and found by
 * the words a person reads (`owner-clicks.ts`). What the database holds is only
 * read. JOIN: `three-in-one.ts` (THREE-IN-ONE-1) has the same small steps; one
 * of the two sets goes when both are on one branch.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { TestContext } from 'node:test';

import {
  applyCustomizationPatches,
  builderStarter,
  createChainApplier,
  createdRecordTypes,
  draftLinkedDocument,
  draftReceiptPayable,
  draftRecordAdditions,
  draftSettlement,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  starterChoices,
  starterNames,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { installableRelease } from './combined-business.js';
import { assertDebts, DebtLedger } from './from-blank-debts.js';
import { phaseClock } from './from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  companyTask,
  companyToday,
  STARTER_CHART,
  stockAccounting,
} from './owner-clicks-journey.js';
import { ownList } from './owner-clicks-starter.js';
import { lineCalled, ownerClicks, type OwnerClicks } from './owner-clicks.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from './staff-browser-fixture.js';
import { launchStaffBrowser, ownerPageFor } from './staff-browser-sign-in.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const ORDER = `${NS}:entity.custom_sales_orders`;

export const CREDIT_NOTES = 'Customer credits';
/** The starter, step by step, then "Part of a slip can come back"; with
 * `credit`, a credit note by invoice line and its filled-in draft too. */
function application(credit: boolean) {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const applier = createChainApplier();
  const live = new Map<string, readonly string[]>();
  const patches: CustomizationPatch[] = [];
  let authored = base;
  const add = (name: string, change: unknown) => {
    const parsed = parseCustomizationPatch(change);
    assert.ok(parsed.status === 'parsed', name + JSON.stringify(parsed));
    const attempt = (patch: CustomizationPatch) => {
      const result = applyCustomizationPatches(
        base,
        [...patches, patch],
        undefined,
        true,
        undefined,
        applier,
      );
      assert.ok(
        result.status === 'applied',
        name + JSON.stringify(result).slice(0, 600),
      );
      return result.authored as Row;
    };
    const recorded = preparePatchForRecording(parsed.patch);
    const members =
      recorded.kind === 'changeSet' ? recorded.patches : [recorded];
    // As Save does: a posting is pinned to the application it was reviewed on.
    const patch = members.some((m) => m.kind === 'declareOpenItemPosting')
      ? pinCompiledPostings(
          recorded,
          normalizeApplicationPackage(
            structuredClone(attempt(recorded)) as never,
          ) as never,
        )
      : recorded;
    assert.ok(patch, name + ': posting not pinned');
    authored = attempt(patch);
    patches.push(patch);
  };
  for (const step of builderStarter(DISTRIBUTION_STARTER).steps) {
    const choice = starterChoices(NS, step, starterNames(step), live);
    assert.ok(choice, step.id);
    const { document, charge, receipt } = choice;
    const change = receipt
      ? draftSettlement(authored, choice.label, receipt)
      : charge
        ? draftReceiptPayable(authored, choice.label, {
            ...charge,
            prefix: charge.prefix!,
            product: charge.product!,
          })
        : draftLinkedDocument(
            authored,
            `${NS}:entity.location`,
            choice.label,
            choice.fieldType,
            document!,
          );
    live.set(
      step.id,
      createdRecordTypes(NS, change).map((one) => one.entityId),
    );
    add(step.name, change);
  }
  add(
    'Part of a slip can come back',
    draftRecordAdditions(authored, ORDER, { partReturns: true }),
  );
  if (credit) {
    add(
      CREDIT_NOTES,
      draftSettlement(authored, CREDIT_NOTES, {
        target: `${NS}:entity.custom_customer_invoices`,
        applicationLabel: 'Credit used',
        prefix: 'CN',
        creditRole: CREDIT_INVOICE_LINES,
      }),
    );
    add(
      'A credit for what came back',
      draftRecordAdditions(authored, ORDER, { returnCredit: true }),
    );
  }
  authored.package = base.package;
  return { authored, compiled: installableRelease(patches) };
}

export interface PutBackShop {
  readonly f: BrowserStaffFixture;
  readonly o: OwnerClicks;
  readonly mark: (phase: string) => void;
}

/** The company, its owner signed in, no record in it yet. */
export async function withPutBackShop(
  t: TestContext,
  run: (shop: PutBackShop) => Promise<void>,
  options: { readonly credit?: true } = {},
) {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let recording = false;
  let owner: OwnerClicks | undefined;
  const initial = application(options.credit === true);
  clock.mark('configuration compiled');
  try {
    await withStaffBrowser(
      async (f) => {
        clock.mark('installed');
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = ownerClicks(page, f.realm.erpOrigin, f.realm.identityOrigin);
        owner = o;
        recording = true;
        await o.watch();
        await run({ f, o, mark: (phase) => clock.mark(phase) });
        o.assertClean('during the daily work');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        initial,
        onErpRequest: ({ method, path }) => {
          if (recording) requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast steps:\n' +
        (owner?.trace().slice(-14).join('\n') ?? 'none');
    throw error;
  }
  t.diagnostic('phases: ' + JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
}

/** The warehouse, the books and the stock accounts of the three actions. */
export async function setUpCompany(o: OwnerClicks) {
  await clickFirstLocation(o);
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
  await companyTask(o, 'Set books start', start, start);
  await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
  for (const [values, chosen] of [
    stockAccounting('Receive stock (Goods receipts)'),
    stockAccounting('Take from stock (Sales orders order lines slip)', '5000'),
    stockAccounting(
      'Put back in stock (Sales orders order lines return)',
      '5000',
    ),
  ])
    await companyTask(o, 'Set up stock accounting', values, chosen);
}

/** A place of the company's own whose stock is not offered. */
export async function newHeldBackPlace(o: OwnerClicks, name: string) {
  await o.sidebar('Locations');
  await o.press('New');
  const code = name.toUpperCase().replaceAll(' ', '-');
  await o.fill('Code', code);
  await o.fill('Name', name);
  await o.fill('Type', 'Warehouse');
  await o.press('Save');
  await o.sidebar('Locations');
  await o.open(code);
  await o.taskWindow('Change status', {
    'Inventory status': 'Damaged',
    Reason: 'Goods that came back in bad condition',
  });
}

export async function newItem(o: OwnerClicks, sku: string, name: string) {
  await o.sidebar('Items');
  await o.press('New');
  await o.fill('SKU', sku);
  await o.fill('Name', name);
  await o.fill('Base unit', 'EA');
  await o.fill('Inventory policy', 'Stocked');
  await o.press('Save');
  assert.equal(await o.heading(), 'Edit ' + name);
}

export async function newParty(o: OwnerClicks, number: string, name: string) {
  await o.sidebar('Customers and suppliers');
  await o.press('New');
  await o.fill('Number', number);
  await o.fill('Name', name);
  await o.press('Save');
  assert.equal(await o.heading(), 'Edit ' + name);
}

/** One move of the record on screen, reviewed and confirmed. */
export async function move(o: OwnerClicks, label: string) {
  await o.press(label);
  await o.press('Confirm ' + label);
  assert.match(await o.text(), new RegExp(label + ' complete\\.', 'u'));
}

/** A task on the record's page: filled, reviewed, confirmed; what it said. */
export async function task(
  o: OwnerClicks,
  label: string,
  fields: Readonly<Record<string, string>> = {},
) {
  await o.press(label);
  for (const [name, value] of Object.entries(fields)) await o.fill(name, value);
  await o.press('Review ' + label);
  const reviewed = await o.text();
  await o.press('Confirm ' + label);
  assert.match(await o.text(), new RegExp(label + ': done', 'u'));
  await o.press('Back to order');
  return reviewed;
}

/** Bought and received at cost: a purchase order, then its goods receipt. */
export async function buy(
  o: OwnerClicks,
  lot: { name: string; item: string; quantity: string; cost: string },
) {
  const line = 'Goods of ' + lot.name;
  const search = lot.item.split(' ')[0]!;
  await ownList(o, 'Purchase orders');
  await o.press('New');
  await o.fill('Name', lot.name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Supplier', 'Supplier', 'Supplier A');
  await o.fill('Line 1 description', line);
  await o.fill('Line 1 ordered', lot.quantity);
  await o.fill('Line 1 unit', 'EA');
  await o.fill('Line 1 unit price', lot.cost);
  await o.fill(
    'Line 1 amount',
    (Number(lot.quantity) * Number(lot.cost)).toFixed(2),
  );
  await o.choose('Line 1 product', search, lot.item);
  await o.press('Save draft');
  await move(o, 'Open');
  await ownList(o, 'Goods receipts');
  await o.press('New');
  await o.fill('Name', 'Delivery of ' + lot.name);
  await o.fill('Currency', 'CAD');
  await o.fill(
    'Received at',
    new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) + 'T12:00',
  );
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Purchase order', 'Lot', lot.name);
  await o.fill('Line 1 description', line);
  await o.fill('Line 1 received', lot.quantity);
  await o.fill('Line 1 unit cost', lot.cost);
  await o.fill('Line 1 unit', 'EA');
  await o.choose('Line 1 product', search, lot.item);
  await o.choose('Line 1 stock location', 'North', 'North depot');
  await o.choose('Line 1 origin', 'Goods', lineCalled(1, lot.item, line));
  await o.press('Save draft');
  await move(o, 'Mark ready');
  await move(o, 'Receive stock');
}

/** An open sales order of one line for Customer A; its address. */
export async function sell(
  o: OwnerClicks,
  sale: { name: string; item: string; quantity: string; price: string },
) {
  await ownList(o, 'Sales orders');
  await o.press('New');
  await o.fill('Name', sale.name);
  await o.fill('Currency', 'CAD');
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Customer', 'Customer', 'Customer A');
  await o.fill('Line 1 description', 'Goods of ' + sale.name);
  await o.fill('Line 1 ordered', sale.quantity);
  await o.fill('Line 1 unit price', sale.price);
  await o.fill(
    'Line 1 amount',
    String(Number(sale.quantity) * Number(sale.price)),
  );
  await o.choose('Line 1 product', sale.item.split(' ')[0]!, sale.item);
  await o.press('Save draft');
  const address = o.address();
  await move(o, 'Open');
  return address;
}

/** What is still owed leaves on one slip; its address and its review. */
export async function ship(o: OwnerClicks, sale: string, name: string) {
  await o.visit(sale);
  await task(o, 'Take order lines from stock');
  await o.openRow(name + '/', 'Ready');
  const slip = o.address();
  await o.press('Take from stock');
  const { rows } = await o.preview();
  await o.press('Confirm Take from stock');
  assert.match(await o.text(), /Take from stock complete\./u);
  return { slip, rows };
}

/** Part of a slip comes back: asked, reviewed and confirmed. */
export async function putBack(
  o: OwnerClicks,
  slip: string,
  fields: Readonly<Record<string, string>>,
) {
  await o.visit(slip);
  const asked = await task(o, 'Put back', fields);
  await o.openRow(' return ', 'Ready');
  await o.press('Put back in stock');
  const said = await o.text();
  const { rows } = await o.preview();
  await o.press('Confirm Put back in stock');
  assert.match(await o.text(), /Put back in stock complete\./u);
  return { asked, said, rows };
}

/** The customer's draft invoice, dated and issued. */
export async function issueDraftInvoice(o: OwnerClicks) {
  await ownList(o, 'Customer invoices');
  await o.openRow('Customer A', 'Draft');
  await o.press('Edit');
  await o.fill('Document date', companyToday());
  await o.press('Save draft');
  await move(o, 'Issue');
}

/** An item's row on "Stock by item" and "Inventory value", by column words. */
export async function stockOf(o: OwnerClicks, item: string) {
  const row = async (name: string) => {
    await o.sidebar(name);
    const table = await o.table();
    const cells = table.rows.find((one) => one.includes(item));
    assert.ok(cells, name + ' does not show ' + item);
    return Object.fromEntries(
      table.columns.map((column, i) => [column, cells[i] ?? '']),
    );
  };
  const stock = await row('Stock by item');
  const value = await row('Inventory value');
  return {
    onHand: stock['On hand'],
    owed: stock.Committed,
    available: stock.Available,
    value: value['Known value'],
  };
}

/** The company's trial balance page: account, name, debit and credit. */
export async function trialBalance(o: OwnerClicks) {
  await o.sidebar('Companies');
  await o.open('DEFAULT');
  await o.open('Trial balance');
  const [accounts, whole] = await o.tables();
  assert.equal(accounts?.caption, 'Account balances');
  assert.equal(whole?.rows[0]?.at(-1), 'Balanced');
  return accounts.rows.map(([, code, name, , debit, credit]) => [
    code,
    name,
    debit,
    credit,
  ]);
}
