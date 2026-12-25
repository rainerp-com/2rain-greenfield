/**
 * PROOF-2, SCENARIOS-REPAIR.md S7 and S12, over `proof2-repair-own-steps.ts`:
 * a job on a machine of our own, and a job marked free of charge, with the
 * bill buttons really pressed. Every figure is the scenario's own.
 */
import assert from 'node:assert/strict';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { OWN, OWN_LINE } from './proof2-repair-own-steps.js';
import type { Workshop } from './proof2-repair-shop.js';
import { BILL } from './proof-jobs.js';
import { N, entity, relation } from './proof-names.js';

type W = Workshop;
const STOCK = deriveLineStockIds(entity(OWN_LINE));
const SLIP = `${OWN_LINE}_stock_slip`;
const local = (operationId: string) => operationId.split(':operation.')[1]!;
const PARTS = `${OWN}_job_invoice_generate`;
const HOURS = `${OWN}_job_invoice_time_generate`;

/** The works of this company, once its stock accounts name their two moves. */
export async function works(w: W) {
  await w.stockAccounts(local(STOCK.issueOperationId), '5000');
  await w.stockAccounts(local(STOCK.returnOperationId), '5000');
  let rated = false;
  /** A work with so many filters at 18.00 and so long at 64.00 an hour, taken
   * and clocked; twenty filters at 7.50 were bought for it. */
  const made = async (
    name: string,
    needed: string,
    minutes: number,
    values: object,
    customer?: string,
  ) => {
    const filter = await w.item(`Filter ${name}`);
    await w.buy(filter, '20', '7.5');
    const id = await w.create(
      OWN,
      { name, currency: 'CAD', hour_price: '64', ...values },
      { location: w.main, ...(customer && { customer }) },
    );
    await w.create(
      OWN_LINE,
      {
        line_number: '1',
        description: 'Filter',
        needed,
        normal_price: '18',
      },
      { parent: id, product: filter },
    );
    const slip = (await w.press(local(STOCK.takeOperationId), { recordId: id }))
      .readBack!.recordId;
    await w.post(local(STOCK.issueOperationId), slip);
    // Pay rates are kept for each kind of record: one for the works too.
    if (!rated) await w.payRate(id, '30', undefined, OWN);
    rated = true;
    await w.clocked(id, minutes, OWN);
    return { id, filter, slip };
  };
  const cost = async (id: string) => {
    const page = await w.recordPage(OWN, id);
    return {
      parts: /Other cost Cost CAD [\d,.]+ ([\d,.]+)/u.exec(page)?.[1] ?? page,
      labour: /Labour \(not posted\) CAD ([\d,.]+)/u.exec(page)?.[1] ?? page,
    };
  };
  /** Both bill buttons: what each says, and the draft they made. */
  const bill = async (id: string) => {
    const said: string[] = [];
    let draft: string | null = null;
    for (const button of [PARTS, HOURS]) {
      const { answer, words } = await w
        .press(button, await w.onRecord(OWN, id))
        .then(
          (done) => {
            const { documentId, notes } = done.capabilityResult as unknown as {
              documentId: string | null;
              notes?: readonly string[];
            };
            return { answer: documentId, words: (notes ?? []).join(' ') };
          },
          (error: Error) => ({ answer: null, words: error.message }),
        );
      draft = answer ?? draft;
      said.push(words);
    }
    return { said, draft };
  };
  const putBack = async (slip: string, quantity: string) => {
    const [line] = await w.world.list(`${N}query.${SLIP}_lines_list`, {
      parentScope: {
        recordId: slip,
        relationId: relation(`${SLIP}_lines_parent`),
      },
    });
    const back = await w.press(local(STOCK.putBackOperationId), {
      recordId: slip,
      quantities: [{ lineId: line!.recordId, quantity }],
      sendAgain: false,
    });
    await w.post(local(STOCK.returnOperationId), back.readBack!.recordId);
  };
  return { made, cost, bill, putBack };
}
type Works = Awaited<ReturnType<typeof works>>;
const invoices = async (w: W) => (await w.all(BILL)).length;

/** S12 with the mark on the job. */
export async function markedFree(w: W, own: Works) {
  const owed = await w.owed();
  const before = await invoices(w);
  const { id, filter } = await own.made(
    'S12 free',
    '3',
    120,
    { free_of_charge: '1' },
    w.customer,
  );
  const { said, draft } = await own.bill(id);
  assert.equal(draft, null, 'a free job was billed');
  assert.equal(await invoices(w), before);
  assert.equal(await w.owed(), owed);
  assert.equal(await w.shelf(filter), '17 / 127.50');
  assert.deepEqual(await own.cost(id), { parts: '22.50', labour: '60.00' });
  assert.match(
    said.join(' '),
    /Filter on S12 free is 0\.00 and was not billed\. Nothing new to bill .*1 time entry comes to 0\.00 and was not billed\./u,
  );
  // Undo: the mark taken off before anything is billed.
  await w.edit(OWN, id, { free_of_charge: null });
  const after = await own.bill(id);
  assert.ok(after.draft, after.said.join(' | '));
  assert.equal(await w.totalOf(BILL, after.draft), '182.00');
}

/** S7 on a machine of our own: no customer, a cost, and no invoice. */
export async function onOurOwn(w: W, own: Works) {
  const before = await invoices(w);
  const { id, filter, slip } = await own.made('S7 ours', '1', 60, {
    for: `${N}option.${OWN}_for_ourselves`,
  });
  assert.deepEqual(await own.cost(id), { parts: '7.50', labour: '30.00' });
  const { said, draft } = await own.bill(id);
  assert.equal(draft, null, 'a job on our own machine was billed');
  for (const one of said)
    assert.match(one, /has no customer or currency to bill\./u);
  assert.equal(await invoices(w), before);
  // Undo: the filter back on the shelf.
  await own.putBack(slip, '1');
  assert.equal(await w.shelf(filter), '20 / 150.00');
}
