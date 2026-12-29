/**
 * TASKS-REPAIR: the ten repair tasks of the forty, one after the other in one
 * company, by the operations its pages press and by the person the task names.
 * Each is done, undone and done once more, with the amounts of the text.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { myTime } from './my-time.js';
import { openStockDifferences } from './count-books-world.js';
import { N, entity, field } from './proof-world.js';
import {
  ARRIVAL,
  BACK,
  BILL,
  CASE,
  CREDIT,
  ESTIMATE,
  JOB,
  MACHINE,
  ORDER,
  PAYMENT,
  RATE,
  READING,
  SENT,
  SERVICE,
  SUPPLIER_BILL,
  SUPPLIER_PAYMENT,
} from './tasks-repair-steps.js';
import {
  DAY_OF_STOCK,
  dayOf,
  refusal,
  type Shop,
} from './tasks-repair-world.js';

const PART = `${JOB}_lines`;
const STOCK = deriveLineStockIds(entity(PART));
const local = (operationId: string) => operationId.split(':operation.')[1]!;
const SLIP = `${PART}_stock_slip`;
const TAKEN = `${JOB}_job_invoice_generate`;
const TIME = `${JOB}_job_invoice_time_generate`;
const BANK = '1010';
const DENIED = /^SEMANTIC_(?:OPERATION|QUERY)_POLICY_DENIED /u;
const cad = { currency: 'CAD' };
const same = (from: Record<string, string>, to: Record<string, string>) =>
  assert.deepEqual(from, to, 'the books are not as before');

/** Tasks 1 to 3 the short way, and the few names the tasks speak of. */
export async function arranged(s: Shop) {
  const { books } = s;
  await s.on(1, '08:00');
  const main = await books.create('location', {
    code: 'MAIN',
    name: 'Main store',
    type: `${N}option.warehouse`,
  });
  const pump = await books.create('item', {
    sku: 'P-1',
    name: 'Fuel pump',
    base_unit: 'EA',
  });
  const account = async (code: string) => {
    const { rows } = await s.pool.query<{ id: string; name: string }>(
      'SELECT account_id::text AS id, label AS name FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
      [COMPANY, code],
    );
    return JSON.stringify({
      accountId: rows[0]!.id,
      code,
      name: rows[0]!.name,
    });
  };
  for (const [operation, cost] of [
    [`${ARRIVAL}_action_receive_stock`],
    [`${SENT}_action_move_goods`],
    [local(STOCK.issueOperationId), '5000'],
    [local(STOCK.returnOperationId), '5000'],
  ] as const)
    await books.invoke(
      'bookkeeping_stock_setup',
      await s.company({
        operationId: `${N}operation.${operation}`,
        inventoryAccount: await account('1200'),
        clearingAccount: await account('2400'),
        ...(cost && { costOfSalesAccount: await account(cost) }),
        permanent: 'yes',
      }),
    );
  const casey = await s.party('Casey Lund');
  const ruben = await s.party('Ruben Oak');
  const supplier = await s.party('Supplier A');
  const hers = await s.worker(s.ilse.principal, 'Ilse Crane');
  await books.create(
    RATE,
    { name: 'Ilse', rate_per_hour: '95' },
    { person: hers },
  );
  const generator = await books.create(
    MACHINE,
    {
      name: 'Generator',
      last_service: dayOf(-60),
      hours_at_last_service: '1000',
    },
    { customer: casey },
  );
  return { main, pump, casey, ruben, supplier, hers, generator };
}
export type Names = Awaited<ReturnType<typeof arranged>>;
/** What one task leaves for the next. */
export interface Kept {
  j1: string;
  bill: string;
}

/** 7. */
export async function setUpJobs(s: Shop, n: Names) {
  const { ilse, nora, books } = s;
  await s.on(1, '09:00');
  const before = await s.ledger();
  assert.deepEqual(before, {}, 'an entry before the first task');
  assert.match(await s.w.page(JOB, await job(s, n, 'Trial')), /Jobs/u);
  const one = await job(s, n, 'Trial again');
  assert.equal(await ilse.state(JOB, one), 'draft');
  await ilse.move(JOB, one, 'open');
  assert.equal(await nora.state(JOB, one), 'open');
  await books.move(JOB, one, 'close');
  assert.equal(await nora.state(JOB, one), 'closed');
  // Undo: a change that was saved and not approved changes nothing.
  const draft = await s.w.service.draft(
    {
      kind: 'addField',
      entity: entity(JOB),
      field: { label: 'Not wanted', type: 'text' },
    } as never,
    'visualBuilder',
  );
  assert.equal(draft.status, 'drafted');
  assert.doesNotMatch(await s.w.page(JOB, one), /Not wanted/u);
  assert.deepEqual(await s.ledger(), {});
}
const job = (s: Shop, n: Names, name: string, customer = n.casey) =>
  s.ilse.create(
    JOB,
    { name, ...cad, story: 'does not start' },
    {
      customer,
      location: n.main,
      ...(customer === n.casey && { unit: n.generator }),
    },
  );

const PHOTOS = documentFieldMembers(entity(JOB), 'Photos', {
  maxCount: 4,
  accepted: 'images',
}) as unknown as readonly { fieldId: string; categoryId?: string }[];
/** One pixel. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
/** 15. */
export async function takeIn(s: Shop, n: Names) {
  const { ilse, priya } = s;
  await s.on(6, '09:00');
  const before = await s.ledger();
  const documents = s.files.documents!;
  const at = (recordId: string) => ({
    surfaceId: `${N}surface.${JOB}_detail`,
    recordId,
    companyId: COMPANY,
  });
  const photo = (recordId: string, name: string) => {
    const limit = documentDeadline();
    return ilse.run((view) =>
      documents.upload(
        view,
        at(recordId),
        {
          retryKey: randomUUID(),
          fieldId: PHOTOS[0]!.fieldId,
          categoryId: PHOTOS[1]!.categoryId!,
          fileName: name,
          contentType: 'image/png',
        },
        () => Promise.resolve(PIXEL),
        limit.signal,
        limit,
      ),
    );
  };
  const taken = async (name: string) => {
    const id = await job(s, n, name);
    await ilse.move(JOB, id, 'open');
    await photo(id, 'front.png');
    await photo(id, 'plate.png');
    // The next person sees the story and both photos.
    assert.equal(await priya.state(JOB, id), 'open');
    assert.equal(await priya.value(JOB, id, 'story'), 'does not start');
    const seen = await priya.run((view) => documents.list(view, at(id)));
    assert.deepEqual(seen.map(({ fileName }) => fileName).sort(), [
      'front.png',
      'plate.png',
    ]);
    return id;
  };
  const first = await taken('J-0');
  await ilse.move(JOB, first, 'cancel');
  assert.equal(await ilse.state(JOB, first), 'cancelled');
  const j1 = await taken('J-1');
  same(await s.ledger(), before);
  return j1;
}
/** 15, its undo: a photo is taken off by who added it, with a reason; one is
 * left and the history says it; put back, there are two (FILE-OFF-1). */
export async function photoTakenOff(s: Shop, j1: string) {
  const { ilse, priya } = s;
  await openStockDifferences(s.pool as never, true, 'takeOffFiles');
  const documents = s.files.documents!;
  const at = {
    surfaceId: `${N}surface.${JOB}_detail`,
    recordId: j1,
    companyId: COMPANY,
  };
  const names = async (who: typeof ilse) =>
    (await who.run((view) => documents.list(view, at)))
      .map(({ fileName }) => fileName)
      .sort();
  const plate = (await ilse.run((view) => documents.list(view, at))).find(
    ({ fileName }) => fileName === 'plate.png',
  )!;
  const turn = (off: boolean, seen: number) =>
    ilse.run((view) =>
      documents.turnFile!(view, at, {
        linkId: plate.linkId,
        off,
        reason: off ? 'wrong machine' : '',
        seen,
      }),
    );
  await turn(true, 0);
  assert.deepEqual(await names(priya), ['front.png']);
  const told = await ilse.run((view) => documents.fileChanges!(view, at));
  assert.deepEqual(
    told!.files.map(({ fileName, off, turns }) => [
      fileName,
      off,
      turns.at(-1)!.reason,
    ]),
    [['plate.png', true, 'wrong machine']],
  );
  await turn(false, 1);
  assert.deepEqual(await names(priya), ['front.png', 'plate.png']);
}

/** 17. */
export async function pumpsForAJob(
  s: Shop,
  n: Names,
  j1: string,
  /** The hour of the first arrival; stock is written down in its order. */
  hour = 10,
) {
  const { priya } = s;
  const at = (later: number) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${dayOf(8)}T${String(hour + later)}:00:00.000`,
  });
  await s.on(8);
  const part = await priya.create(
    PART,
    {
      line_number: '1',
      description: 'Fuel pump',
      needed: '2',
      price: '88',
      charge: '176',
    },
    { parent: j1, product: n.pump },
  );
  const bought = async (later: number) => {
    const order = await priya.create(
      ORDER,
      { name: 'Pumps for J-1', ...cad },
      { supplier: n.supplier, location: n.main },
    );
    const line = await priya.create(
      `${ORDER}_lines`,
      {
        line_number: '1',
        description: 'Fuel pump',
        ordered: '2',
        unit: 'EA',
        unit_price: '52',
        amount: '104',
      },
      { parent: order, product: n.pump, for_jobs: part },
    );
    await priya.move(ORDER, order, 'open');
    const arrival = await priya.create(
      ARRIVAL,
      {
        name: 'Pumps',
        ...cad,
        received_at: at(later),
      },
      { purchase_order: order, location: n.main },
    );
    // The office writes what arrived: the tick “Items” of its role lets the
    // rule on the line read the unit of the pump (ROLE-LINE-1).
    const came = await priya.create(
      `${ARRIVAL}_lines`,
      {
        line_number: '1',
        description: 'Fuel pump',
        received: '2',
        unit: 'EA',
        unit_cost: '52',
      },
      {
        parent: arrival,
        product: n.pump,
        origin: line,
        stock_location: n.main,
      },
    );
    await priya.move(ARRIVAL, arrival, 'mark_ready');
    await priya.post(`${ARRIVAL}_action_receive_stock`, arrival);
    assert.equal(await s.shelf(n.pump), '2 / 104.00');
    // The order names the job.
    assert.match(await s.w.page(ORDER, order), /J-1/u);
    const bill = await priya.create(
      SUPPLIER_BILL,
      { name: 'Pumps', ...cad, document_date: dayOf(8) },
      { supplier: n.supplier },
    );
    await priya.create(
      `${SUPPLIER_BILL}_lines`,
      {
        line_number: '1',
        billed: '2',
        unit: 'EA',
        price: '52',
        amount: '104',
      },
      { parent: bill, request: line, delivery: came, product: n.pump },
    );
    await priya.post(`${SUPPLIER_BILL}_action_issue`, bill);
    const paid = await priya.create(
      SUPPLIER_PAYMENT,
      {
        name: 'Pumps paid',
        ...cad,
        amount: '104',
        document_date: dayOf(8),
      },
      { supplier: n.supplier },
    );
    await priya.post(`${SUPPLIER_PAYMENT}_action_issue`, paid);
    const used = await priya.use(
      'custom_supplier_payment_uses',
      SUPPLIER_PAYMENT,
      paid,
      bill,
      '104',
    );
    return { order, arrival, came, line, bill, paid, used };
  };
  const paidFor = { [BANK]: '-104.00', 1200: '104.00' };
  const before = await s.ledger();
  let one!: Awaited<ReturnType<typeof bought>>;
  assert.deepEqual(
    await s.booked(async () => (one = await bought(0))),
    paidFor,
  );
  // Undo: payment, bill, and the goods of the arrival go back.
  await priya.release(
    'custom_supplier_payment_uses',
    SUPPLIER_PAYMENT,
    one.paid,
    one.used,
  );
  await priya.voided(SUPPLIER_PAYMENT, one.paid);
  await priya.voided(SUPPLIER_BILL, one.bill);
  const sent = await priya.create(
    SENT,
    {
      name: 'Pumps back',
      sent_back_at: at(1),
    },
    { arrival: one.arrival },
  );
  await priya.create(
    `${SENT}_lines`,
    { line_number: '1', description: 'Fuel pump', quantity: '2', unit: 'EA' },
    { parent: sent, arrival_line: one.came, order_line: one.line },
  );
  await priya.move(SENT, sent, 'mark_ready');
  await priya.post(`${SENT}_action_move_goods`, sent);
  assert.equal(await s.shelf(n.pump), '0 / 0.00');
  same(await s.ledger(), before);
  // The order still counts for the job until it is closed.
  await priya.move(ORDER, one.order, 'close');
  assert.deepEqual(await s.booked(() => bought(2)), paidFor);
  assert.equal(await s.shelf(n.pump), '2 / 104.00');
}

interface Entry {
  readonly entryId: string;
  readonly revision: number;
}
const entries = async (s: Shop, id: string) =>
  (
    await s.pool.query<{
      id: string;
      revision: number;
      hours: string;
      state: string;
    }>(
      `SELECT entry_id::text AS id, revision::int AS revision, state,
              (extract(epoch FROM ended_at-started_at)/3600)::numeric(8,2)::text AS hours
         FROM platform.time_entry_heads WHERE record_id=$1 ORDER BY started_at`,
      [id],
    )
  ).rows.filter(({ state }) => state === 'closed');
/** 19. */
export async function clockTheWork(s: Shop, j1: string) {
  const { ilse, priya } = s;
  const before = await s.ledger();
  const clocked = async (from: string, to: string) => {
    await s.on(9, from);
    const { entryId, revision } = (
      await ilse.invoke(`${JOB}_clock_in`, { recordId: j1 })
    ).capabilityResult as Entry;
    await s.on(9, to);
    await ilse.invoke(`${JOB}_clock_out`, {
      recordId: j1,
      arguments: {
        entryId,
        entryRevision: revision,
        note: 'Pump and filter checked',
      },
    });
    const [one, ...more] = await entries(s, j1);
    assert.equal(more.length, 0);
    assert.equal(one!.hours, '3.00');
    // In her own list, and on the job, with her name and her note.
    const mine = await ilse.run((view) =>
      myTime(s.w.app.runtime, view, { days: false }),
    );
    assert.match(JSON.stringify(mine.rows[0]), /Pump and filter checked/u);
    const page = await s.w.page(JOB, j1);
    assert.match(page, /Ilse Crane/u);
    assert.match(page, /Pump and filter checked/u);
    return one!;
  };
  const one = await clocked('09:00', '12:00');
  // Undo, since time can be corrected: the entry is taken off, with a reason.
  await priya.invoke(`${JOB}_correct_time`, {
    recordId: j1,
    arguments: {
      act: 'remove',
      entryId: one.id,
      entryRevision: one.revision,
      reason: 'On the wrong job',
    },
  });
  assert.deepEqual(await entries(s, j1), []);
  await clocked('13:00', '16:00');
  same(await s.ledger(), before);
}

/** What the job page says the parts cost. */
const partsCost = async (s: Shop, id: string) =>
  /Currency Revenue Parts .*?CAD [\d,.]+ ([\d,.]+)/u.exec(
    await s.w.page(JOB, id),
  )?.[1] ?? '0.00';
/** 20. */
export async function takeParts(s: Shop, n: Names, j1: string) {
  const { ilse } = s;
  await s.on(10);
  const before = await s.ledger();
  const take = async () => {
    const slip = (
      await ilse.invoke(local(STOCK.takeOperationId), { recordId: j1 })
    ).readBack!.recordId;
    await ilse.post(local(STOCK.issueOperationId), slip);
    return slip;
  };
  const putBack = async (slip: string, quantity: string, again: boolean) => {
    const [line] = await ilse.list(`${SLIP}_lines`, slip);
    const back = await ilse.invoke(local(STOCK.putBackOperationId), {
      recordId: slip,
      quantities: [{ lineId: line!.recordId, quantity }],
      sendAgain: again,
    });
    await ilse.post(local(STOCK.returnOperationId), back.readBack!.recordId);
  };
  const round = async (again: boolean) => {
    const slip = await take();
    assert.equal(await s.shelf(n.pump), '0 / 0.00');
    assert.equal(await partsCost(s, j1), '104.00');
    await putBack(slip, '1', again);
    assert.equal(await s.shelf(n.pump), '1 / 52.00');
    assert.equal(await partsCost(s, j1), '52.00');
    const now = await s.ledger();
    assert.deepEqual([now['1200'], now['5000']], ['52.00', '52.00']);
    return slip;
  };
  const slip = await round(true);
  // Undo: the other one too.
  await putBack(slip, '1', true);
  assert.equal(await s.shelf(n.pump), '2 / 104.00');
  assert.equal(await partsCost(s, j1), '0.00');
  same(await s.ledger(), before);
  await round(false);
}

/** 21. */
export async function largeEstimate(s: Shop, n: Names) {
  const { nora, priya, w } = s;
  await s.on(10, '13:00');
  const before = await s.ledger();
  const approvals = w.app.runtime.recordApprovals;
  const operation = `${ESTIMATE}_action_approve`;
  const estimate = async (name: string, amount: string) => {
    const id = await priya.create(ESTIMATE, { name }, { customer: n.casey });
    await priya.create(
      `${ESTIMATE}_lines`,
      { line_number: '1', work: 'Repair', amount },
      { parent: id },
    );
    return id;
  };
  const amend = async (id: string, amount: string) => {
    const [line] = await priya.list(`${ESTIMATE}_lines`, id);
    await priya.edit(`${ESTIMATE}_lines`, line!.recordId, { amount });
  };
  const press = (id: string) => refusal(priya.move(ESTIMATE, id, 'approve'));
  const ask = async (id: string) => {
    const input = await priya.onRecord(ESTIMATE, id);
    return priya.run((view) =>
      approvals.submit(
        view,
        `${N}operation.${operation}`,
        input as never,
        COMPANY,
      ),
    );
  };
  /** Whether this person is offered the yes for this estimate. */
  const offered = async (who: typeof nora, id: string) =>
    (await who.run((view) => approvals.worklist(view))).filter(
      (one) => one.recordId === id && one.viewerMayDecide,
    );
  const yes = async (id: string) => {
    await ask(id);
    assert.equal((await offered(priya, id)).length, 0, 'Priya is offered it');
    const [one] = await offered(nora, id);
    assert.ok(one, 'Nora is not offered it');
    await nora.run((view) =>
      approvals.decide(view, one.approvalId, 'APPROVED', 'Checked'),
    );
  };
  const NEEDED = /^MODULE_MOVE_APPROVAL_REQUIRED /u;
  const small = await estimate('Small', '980');
  assert.equal(await press(small), 'done');
  assert.equal(await priya.state(ESTIMATE, small), 'approved');
  const large = await estimate('Large', '1450');
  assert.match(await press(large), NEEDED);
  await yes(large);
  assert.equal(await press(large), 'done');
  assert.equal(await priya.state(ESTIMATE, large), 'approved');
  // The limit itself needs her; a cent below does not.
  assert.match(await press(await estimate('Limit', '1000')), NEEDED);
  assert.equal(await press(await estimate('Below', '999.99')), 'done');
  // An approved estimate keeps its amount; taken back, 1,020.00 asks Nora.
  assert.match(
    await refusal(amend(small, '1020')),
    /^MODULE_OPERATION_PRECONDITION_REFUSED /u,
  );
  await priya.move(ESTIMATE, small, 'take_back');
  assert.equal(await priya.state(ESTIMATE, small), 'draft');
  await amend(small, '1020');
  assert.match(await press(small), NEEDED);
  // A yes to 1,020.00 is none to 1,120.00.
  await yes(small);
  await amend(small, '1120');
  assert.match(await press(small), NEEDED);
  // Undo, and once more.
  await priya.move(ESTIMATE, large, 'take_back');
  assert.equal(await priya.state(ESTIMATE, large), 'draft');
  assert.match(await press(large), NEEDED, 'the old yes still counts');
  await yes(large);
  assert.equal(await press(large), 'done');
  same(await s.ledger(), before);
}

const lineAmounts = async (s: Shop, type: string, id: string) =>
  (await s.priya.list(`${type}_lines`, id))
    .map(({ values }) =>
      Number(values[field(`${type}_lines_amount`)]).toFixed(2),
    )
    .sort();
const drafted = async (s: Shop, operation: string, id: string) =>
  (await s.priya.invoke(operation, await s.priya.onRecord(JOB, id)))
    .capabilityResult as {
    readonly documentId: string | null;
    readonly drafted?: readonly string[];
  };
const issue = async (s: Shop, type: string, id: string, day: number) => {
  await s.priya.edit(type, id, { document_date: dayOf(day) });
  await s.priya.post(`${type}_action_issue`, id);
};
/** 24. */
export async function billTheRepair(s: Shop, n: Names, j1: string) {
  const { ilse, priya } = s;
  await s.on(12);
  const before = await s.ledger();
  const done = async () => {
    const { documentId } = await drafted(s, TAKEN, j1);
    const time = await drafted(s, TIME, j1);
    assert.ok(documentId);
    assert.equal(time.documentId, documentId, 'two invoices');
    assert.deepEqual(await lineAmounts(s, BILL, documentId), [
      '285.00',
      '88.00',
    ]);
    assert.deepEqual(await s.booked(() => issue(s, BILL, documentId, 12)), {
      1100: '373.00',
      4000: '-373.00',
    });
    const paid = await priya.create(
      PAYMENT,
      { name: 'Paid', ...cad, amount: '373', document_date: dayOf(12) },
      { customer: n.casey },
    );
    await priya.post(`${PAYMENT}_action_issue`, paid);
    const used = await priya.use(
      'custom_job_payment_uses',
      PAYMENT,
      paid,
      documentId,
      '373',
    );
    return { bill: documentId, paid, used };
  };
  let one!: Awaited<ReturnType<typeof done>>;
  const paid = await s.booked(async () => (one = await done()));
  // Casey owes 0.00: nothing is left on 1100.
  assert.deepEqual(paid, { 1050: '373.00', 4000: '-373.00' });
  assert.equal(await partsCost(s, j1), '52.00');
  assert.match(await refusal(ilse.read(BILL, one.bill)), DENIED);
  assert.match(await refusal(ilse.list(BILL)), DENIED);
  // Undo: the payment and the invoice void; the job can be billed again.
  await priya.release('custom_job_payment_uses', PAYMENT, one.paid, one.used);
  await priya.voided(PAYMENT, one.paid);
  await priya.voided(BILL, one.bill);
  same(await s.ledger(), before);
  assert.deepEqual(await s.booked(async () => (one = await done())), paid);
  return one.bill;
}

/** 26. */
export async function forgottenHour(s: Shop, n: Names) {
  const { ilse, priya } = s;
  await s.on(15);
  const j2 = await job(s, n, 'J-2', n.ruben);
  await ilse.move(JOB, j2, 'open');
  const add = {
    recordId: j2,
    arguments: {
      act: 'add',
      workerRecordId: n.hers,
      startedAt: `${dayOf(14)}T13:00`,
      endedAt: `${dayOf(14)}T15:00`,
      reason: 'Forgot to clock in',
    },
  };
  // The right to correct time is one for everybody's: the office has it.
  assert.match(await refusal(ilse.invoke(`${JOB}_correct_time`, add)), DENIED);
  await priya.invoke(`${JOB}_correct_time`, add);
  const lasts = async (to: string, reason: string) => {
    const [entry] = await entries(s, j2);
    await priya.invoke(`${JOB}_correct_time`, {
      recordId: j2,
      arguments: {
        act: 'correct',
        entryId: entry!.id,
        entryRevision: entry!.revision,
        startedAt: `${dayOf(14)}T13:00`,
        endedAt: `${dayOf(14)}T${to}`,
        reason,
      },
    });
  };
  const hours = async () => (await entries(s, j2)).map((one) => one.hours);
  assert.deepEqual(await hours(), ['2.00']);
  const page = await s.w.page(JOB, j2);
  assert.match(page, /Forgot to clock in/u);
  assert.match(page, /Priya Holt/u);
  const { documentId } = await drafted(s, TIME, j2);
  assert.deepEqual(await lineAmounts(s, BILL, documentId!), ['190.00']);
  // A second press adds nothing.
  await refusal(drafted(s, TIME, j2));
  assert.deepEqual(await lineAmounts(s, BILL, documentId!), ['190.00']);
  // Undo before issue.
  await lasts('14:30', 'Left earlier');
  assert.deepEqual(await hours(), ['1.50']);
  await drafted(s, TIME, j2);
  assert.deepEqual(await lineAmounts(s, BILL, documentId!), ['142.50']);
  await lasts('15:00', 'Two hours after all');
  await drafted(s, TIME, j2);
  assert.deepEqual(await s.booked(() => issue(s, BILL, documentId!, 15)), {
    1100: '190.00',
    4000: '-190.00',
  });
  const owed = await s.ledger();
  assert.match(await refusal(drafted(s, TIME, j2)), /No new time to bill/u);
  // After issue only by a credit, and that is taken back too.
  await lasts('14:30', 'Left earlier');
  assert.match(
    await refusal(drafted(s, TIME, j2)),
    /2 h was billed, it is now 1 h 30 min\..* CAD 47\.50 was billed too much/u,
  );
  const { drafted: credits } = await drafted(
    s,
    `${JOB}_time_back_generate`,
    j2,
  );
  assert.equal(credits!.length, 1);
  assert.deepEqual(await s.booked(() => issue(s, CREDIT, credits![0]!, 15)), {
    1100: '-47.50',
    4000: '47.50',
  });
  await priya.voided(CREDIT, credits![0]!);
  await lasts('15:00', 'Two hours after all');
  assert.match(await refusal(drafted(s, TIME, j2)), /No new time to bill/u);
  same(await s.ledger(), owed);
}

interface DueRow {
  readonly status: string;
  readonly record: { readonly id: string };
  readonly use: {
    readonly left: string | null;
    readonly dueAt: string | null;
    readonly reading: string | null;
  } | null;
}
/** 27. */
export async function serviceDue(s: Shop, n: Names) {
  const { ilse, w } = s;
  await s.on(16);
  const before = await s.ledger();
  const due = async () => {
    const answer = (await ilse.run((view) =>
      w.app.runtime.dueAgain.read(view, { company: COMPANY }),
    )) as unknown as { readonly rows: readonly DueRow[] };
    const row = answer.rows.find(({ record }) => record.id === n.generator)!;
    return [row.status, row.use?.reading, row.use?.dueAt, row.use?.left];
  };
  const reading = await ilse.create(
    READING,
    { name: 'Meter', read_on: dayOf(DAY_OF_STOCK), hours: '1262' },
    { machine: n.generator },
  );
  const over = ['overdue', '1262', '1250', '-12'];
  assert.deepEqual(await due(), over);
  // Undo: it was 1,226.
  await ilse.edit(READING, reading, { hours: '1226' });
  assert.deepEqual(await due(), ['later', '1226', '1250', '24']);
  await ilse.edit(READING, reading, { hours: '1262' });
  assert.deepEqual(await due(), over);
  const service = await ilse.create(
    SERVICE,
    { name: 'Service', done_on: dayOf(DAY_OF_STOCK), hours: '1262' },
    { machine: n.generator },
  );
  await ilse.move(SERVICE, service, 'finish');
  assert.deepEqual(await due(), ['later', '1262', '1512', '250']);
  same(await s.ledger(), before);
}

/** 29. */
export async function complaint(s: Shop, n: Names, kept: Kept) {
  const { nora, priya } = s;
  await s.on(18);
  const before = await s.ledger();
  const story = 'J-1 took too long';
  const c1 = await priya.create(
    CASE,
    { name: 'C-1', story },
    { customer: n.casey, job: kept.j1 },
  );
  assert.equal(await priya.state(CASE, c1), 'open');
  const labour = (await priya.list(`${BILL}_lines`, kept.bill)).find(
    ({ values }) => Number(values[field(`${BILL}_lines_amount`)]) === 285,
  )!;
  const done = async () => {
    const credit = await priya.create(
      CREDIT,
      { name: 'Took too long', ...cad },
      { customer: n.casey, invoice: kept.bill },
    );
    await priya.create(
      `${CREDIT}_lines`,
      { line_number: '1', amount: '45' },
      { parent: credit, invoice_line: labour.recordId },
    );
    await issue(s, CREDIT, credit, 18);
    const refund = await priya.create(
      BACK,
      { name: 'Paid back', ...cad, amount: '45', document_date: dayOf(18) },
      { customer: n.casey },
    );
    const applicationId = randomUUID();
    await priya.post(`${BACK}_action_issue`, refund, {
      applicationId,
      source: credit,
    });
    await priya.move(CASE, c1, 'close');
    assert.equal(await nora.state(CASE, c1), 'closed');
    return { credit, refund, applicationId };
  };
  const change = { [BANK]: '-45.00', 4000: '45.00' };
  let one!: Awaited<ReturnType<typeof done>>;
  assert.deepEqual(await s.booked(async () => (one = await done())), change);
  assert.equal(await revenue(s, kept.j1), '328.00');
  // Undo: the refund, then the credit; the case is opened again.
  await priya.release(
    'custom_credit_refund_uses',
    CREDIT,
    one.credit,
    one.applicationId,
  );
  await priya.voided(BACK, one.refund);
  await priya.voided(CREDIT, one.credit);
  same(await s.ledger(), before);
  assert.equal(await revenue(s, kept.j1), '373.00');
  await priya.move(CASE, c1, 'open_again');
  assert.equal(await priya.state(CASE, c1), 'open');
  assert.deepEqual(await s.booked(done), change);
}
/** What the page of a job says was billed, less what was credited. */
const revenue = async (s: Shop, id: string) =>
  /Billed Posted cost All cost Margin CAD ([\d,.]+)/u.exec(
    await s.w.page(JOB, id),
  )?.[1] ?? '0.00';

/** What all ten left: Ruben owes 190.00, and one pump lies on the shelf. */
export async function atTheEnd(s: Shop, n: Names) {
  assert.deepEqual(await s.ledger(), {
    1010: '-149.00',
    1050: '373.00',
    1100: '190.00',
    1200: '52.00',
    4000: '-518.00',
    5000: '52.00',
  });
  assert.equal(await s.shelf(n.pump), '1 / 52.00');
}
