/**
 * TASKS-MAKING: tasks 32 to 35 of the forty: a project billed in part, the
 * frames into stock with their numbers, shipped in two parts, and one of them
 * for ourselves. Each with the text's own amounts, taken back and done again.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { N, entity, field, relation } from './proof-names.js';
import {
  CREDIT,
  FINISH,
  FINISHED,
  INVOICE,
  OTHER,
  PHASE,
  PROJECT,
  SALE,
  UNDONE,
} from './tasks-making-shop.js';
import { FLOOR, costOn, type Things } from './tasks-making-goods.js';
import { dayOf, local, said, type Shop } from './tasks-making-world.js';

const amountsOf = async (s: Shop, type: string, id: string) =>
  (await s.lines(type, id))
    .map(({ values }) =>
      Number(values[field(`${type}_lines_amount`)]).toFixed(2),
    )
    .sort();
const sum = (all: readonly string[]) =>
  all.reduce((one, more) => one + Number(more), 0).toFixed(2);
const balance = async (s: Shop, type: string, id: string) =>
  Number(await s.value(type, id, 'balance')).toFixed(2);

/** 32: 30 % of a project of 5,000.00 in two phases. */
export async function partOfProject(s: Shop) {
  await s.day(20);
  const { nora } = s;
  const elm = await s.party('Elm Yard');
  const project = await nora.create(
    PROJECT,
    { name: 'Canopy', currency: 'CAD' },
    { customer: elm },
  );
  const phases: string[] = [];
  for (const [n, phase, agreed] of [
    ['1', 'Design', '1000'],
    ['2', 'Build', '4000'],
  ] as const)
    phases.push(
      await nora.create(
        PHASE,
        { line_number: n, phase, agreed },
        { parent: project },
      ),
    );
  assert.equal(Number(await s.value(PROJECT, project, 'agreed_price')), 5000);
  const upTo = async (percent: string) =>
    (
      await nora.press(`${PROJECT}_customer_invoices_generate`, {
        ...(await nora.onRecord(PROJECT, project)),
        shares: phases.map((lineId) => ({ lineId, upTo: percent })),
      })
    ).capabilityResult as { documentId: string };
  /** "Billed so far" of each phase, and the project's two totals. */
  const shown = async () => {
    const page = await nora.page(PROJECT, project);
    const total = (label: string) =>
      new RegExp(`${label} ([\\d,.]+) CAD`, 'u')
        .exec(page)?.[1]
        ?.replaceAll(',', '');
    return {
      percents: [...page.matchAll(/Billed so far (\d+) %/gu)].map(
        ([, one]) => one,
      ),
      billed: total('Billed in all'),
      toGo: total('To go'),
    };
  };
  const before = await s.books();
  const once = async () => {
    const { documentId } = await upTo('30');
    await nora.edit(INVOICE, documentId, { document_date: s.date() });
    await nora.post(`${INVOICE}_action_issue`, documentId);
    return documentId;
  };
  const first = await once();
  const billed = await s.books();
  const amounts = await amountsOf(s, INVOICE, first);
  const at30 = await shown();
  // 80 % more than the 30 % that are billed.
  const tooMuch = await said(upTo('110'));
  await nora.voided(INVOICE, first);
  const undone = await s.books();
  const at0 = await shown();
  const again = await once();
  return {
    before,
    billed,
    amounts,
    at30,
    tooMuch,
    undone,
    at0,
    owed: await balance(s, INVOICE, again),
    after: await s.books(),
  };
}

export const NUMBERS = ['F-001', 'F-002', 'F-003', 'F-004', 'F-005'];
/** 33: 75.00 of galvanising, and five frames with their numbers. */
export async function framesIntoStock(s: Shop, of: Things, work: string) {
  await s.day(24);
  await s.works(FLOOR);
  const omar = s.other;
  const zinc = await s.party('Galvaniser');
  const stands = async () => ({
    frames: await s.shelf(of.frame),
    books: await s.books(),
    cost: await costOn(s, work),
  });
  const before = await stands();
  const bill = await omar.create(
    OTHER,
    { name: 'Galvanising', currency: 'CAD', document_date: s.date() },
    { supplier: zinc },
  );
  await omar.create(
    `${OTHER}_lines`,
    { line_number: '1', item: 'Galvanising', amount: '75' },
    { parent: bill, work_order: work },
  );
  await omar.post(`${OTHER}_action_issue`, bill);
  const billed = await stands();
  /** "Finish" and "Put into stock": one frame and one number each time. */
  const finish = async (number: string) => {
    const made = await omar.create(
      FINISHED,
      { name: `Finished ${number}`, finished_at: s.moment() },
      { made_on: work },
    );
    const line = (who: typeof omar) =>
      who.create(
        `${FINISHED}_lines`,
        {
          line_number: '1',
          quantity: '1',
          unit: 'EA',
          lot_or_serial_number: number,
        },
        { parent: made, item: of.frame, stock_location: s.place },
      );
    const own = await said(line(omar));
    if (own !== 'done') await line(s.nora);
    await omar.move(FINISHED, made, 'mark_ready');
    await omar.post(local(FINISH.finish), made);
    return { made, own };
  };
  let one = '';
  const all = async () => {
    const made = [];
    for (const number of NUMBERS) {
      made.push(await finish(number));
      if (made.length === 1) one = await s.shelf(of.frame);
    }
    return made;
  };
  // All five in one press is not taken; the words are the test's.
  const five = await omar.create(
    FINISHED,
    { name: 'All five', finished_at: s.moment() },
    { made_on: work },
  );
  for (const [k, number] of NUMBERS.entries())
    await s.nora.create(
      `${FINISHED}_lines`,
      {
        line_number: String(k + 1),
        quantity: '1',
        unit: 'EA',
        lot_or_serial_number: number,
      },
      { parent: five, item: of.frame, stock_location: s.place },
    );
  await omar.move(FINISHED, five, 'mark_ready');
  const together = await said(omar.post(local(FINISH.finish), five));
  const made5 = await all();
  const finished = await stands();
  for (const { made } of [...made5].reverse()) {
    const [line] = await s.lines(FINISHED, made);
    const undo = await omar.create(
      UNDONE,
      { name: 'Taken out again', taken_out_at: s.moment() },
      { finish: made },
    );
    const typed = (who: typeof omar) =>
      who.create(
        `${UNDONE}_lines`,
        { line_number: '1', quantity: '1', unit: 'EA' },
        { parent: undo, finished_line: line!.recordId },
      );
    if ((await said(typed(omar))) !== 'done') await typed(s.nora);
    await omar.move(UNDONE, undo, 'mark_ready');
    await omar.post(local(FINISH.undoFinish), undo);
  }
  const undone = await stands();
  await all();
  return {
    before,
    billed,
    together,
    own: made5[0]!.own,
    first: one,
    finished,
    undone,
    again: await stands(),
  };
}

const SOLD = deriveLineStockIds(entity(`${SALE}_lines`));
/** 34: three frames on day 25 and one on day 27, billed, and one back. */
export async function shippedInTwo(s: Shop, of: Things, sale: string) {
  await s.day(25);
  await s.works(FLOOR);
  const omar = s.other;
  const [line] = await s.lines(SALE, sale);
  const ship = async (numbers: readonly string[]) => {
    const slip = (
      await omar.press(local(SOLD.takeOperationId), {
        recordId: sale,
        quantities: numbers.map((trackingNumber) => ({
          lineId: line!.recordId,
          quantity: '1',
          trackingNumber,
        })),
      })
    ).readBack!.recordId;
    await omar.post(local(SOLD.issueOperationId), slip);
    return slip;
  };
  const owed = async (who: typeof omar) => {
    const page = await who.page(SALE, sale);
    return page.slice(page.indexOf('Order lines taken and still owed'));
  };
  const stands = async () => ({
    frames: await s.shelf(of.frame),
    books: await s.books(),
    // Line, unit, ordered, taken, put back, still owed.
    owed: /Frame EA \d+ \d+ \d+ (\d+) /u.exec(await owed(s.nora))?.[1],
  });
  const before = await stands();
  await ship(['F-001', 'F-002', 'F-003']);
  const day25 = await stands();
  await s.day(27);
  const last = await ship(['F-004']);
  const { documentId: invoice } = (
    await omar.press(
      `${SALE}_customer_invoices_generate`,
      await omar.onRecord(SALE, sale),
    )
  ).capabilityResult as { documentId: string };
  await omar.edit(INVOICE, invoice, { document_date: s.date() });
  await omar.post(`${INVOICE}_action_issue`, invoice);
  const day27 = await stands();
  const told = await owed(omar);
  const total = sum(await amountsOf(s, INVOICE, invoice));
  const owes = await balance(s, INVOICE, invoice);
  // One comes back, and its 310.00 is credited.
  const slipLines = await s.lines(`${SALE}_lines_stock_slip`, last);
  const back = async (sendAgain: boolean) => {
    const made = await omar.press(local(SOLD.putBackOperationId), {
      recordId: last,
      quantities: slipLines.map(({ recordId }) => ({
        lineId: recordId,
        quantity: '1',
      })),
      sendAgain,
    });
    await omar.post(local(SOLD.returnOperationId), made.readBack!.recordId);
  };
  await back(true);
  const older = new Set((await s.all(CREDIT)).map(({ recordId }) => recordId));
  await omar.press(
    `${SALE}_credit_notes_generate`,
    await omar.onRecord(SALE, sale),
  );
  const credit = (await s.all(CREDIT)).find(
    ({ recordId }) => !older.has(recordId),
  )!.recordId;
  await omar.edit(CREDIT, credit, { document_date: s.date() });
  await omar.post(`${CREDIT}_action_issue`, credit);
  const returned = await stands();
  const credited = sum(await amountsOf(s, CREDIT, credit));
  // Once more: the credit taken back, and the frame shipped again.
  await omar.voided(CREDIT, credit);
  await ship(['F-004']);
  return {
    before,
    day25,
    day27,
    total,
    owes,
    returned,
    credited,
    again: await stands(),
    told,
    owesAgain: await balance(s, INVOICE, invoice),
  };
}

/** 35: how far a frame of our own goes today. */
export async function oneForOurselves(s: Shop, of: Things) {
  await s.day(29);
  const { nora } = s;
  const task = async (step: string, args: Record<string, string | null>) =>
    nora.press(
      `bookkeeping_fixed_asset_${step}`,
      await nora.onRecord('legal_entity', s.company, args),
    );
  const stands = async () => ({
    frames: await s.shelf(of.frame),
    books: await s.books(),
  });
  const nextMonth = (() => {
    const d = new Date(`${dayOf(1)}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    return d.toISOString().slice(0, 10);
  })();
  await task('accounts', {
    accumulatedAccountCode: '1590',
    expenseAccountCode: '6200',
    disposalAccountCode: '6000',
  });
  const register = (entryNumber: string, lineNumber: string) =>
    task('register', {
      description: 'Frame F-005',
      entryNumber,
      lineNumber,
      inService: nextMonth,
      lifeMonths: '24',
      residual: '0',
    });
  const line = async (sql: string, given: unknown[]) =>
    (
      await s.pool.query<{ entry: string; line: string }>(
        `SELECT x.entry_number::text AS entry, l.line_number::text AS line
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id)
           JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          WHERE l.side='D' AND ${sql} ORDER BY x.entry_number DESC LIMIT 1`,
        given,
      )
    ).rows[0]!;
  const before = await stands();
  // The frame as it stands: the entry that brought it into stock.
  const stock = await line(
    "a.account_code='1200' AND x.reason_code='stock.finished'",
    [],
  );
  const direct = await said(register(stock.entry, stock.line));
  // By hand: taken out of stock by an order to ourselves that is never billed
  // (a work order holds its parts, and cannot hold numbered goods), moved to
  // Equipment by a journal, and that journal put in service.
  const own = await nora.create(
    SALE,
    { name: 'For ourselves', currency: 'CAD' },
    { customer: await s.party('Our own shop'), location: s.place },
  );
  const part = await nora.create(
    `${SALE}_lines`,
    {
      line_number: '1',
      description: 'Frame',
      ordered: '1',
      unit_price: '0',
      amount: '0',
    },
    { parent: own, product: of.frame },
  );
  await nora.move(SALE, own, 'open');
  const take = async () => {
    const slip = (
      await nora.press(local(SOLD.takeOperationId), {
        recordId: own,
        quantities: [{ lineId: part, quantity: '1', trackingNumber: 'F-005' }],
      })
    ).readBack!.recordId;
    await nora.post(local(SOLD.issueOperationId), slip);
    return slip;
  };
  const journal = async (debit: string, credit: string) => {
    const draft = randomUUID();
    const f = (name: string) => field(`bookkeeping_draft_${name}`);
    await nora.press('bookkeeping_draft_create', {
      recordId: draft,
      legalEntityId: s.company,
      relations: {},
      values: {
        [f('kind')]: `${N}option.bookkeeping_draft_kind_manual`,
        [f('currency')]: 'CAD',
        [f('date')]: s.date(),
        [f('memo')]: 'Frame F-005 for ourselves',
      },
    });
    for (const [k, [account, side]] of [
      [debit, 'debit'],
      [credit, 'credit'],
    ].entries())
      await nora.press('bookkeeping_draft_line_create', {
        recordId: randomUUID(),
        legalEntityId: s.company,
        relations: { [relation('bookkeeping_draft_line_draft')]: draft },
        values: {
          [f('line_number')]: String(k + 1),
          [f('line_account_code')]: account,
          [f('line_side')]: `${N}option.bookkeeping_draft_line_side_${side!}`,
          [f('line_amount')]: '96.9',
        },
      });
    await nora.press(
      'bookkeeping_draft_ready',
      await nora.onRecord('bookkeeping_draft', draft),
    );
    await nora.post('bookkeeping_draft_post', draft);
  };
  const assets = async () =>
    (
      await s.pool.query<{ asset: string }>(
        `SELECT '#'||n.asset_number||' '||to_char(a.cost/100.0,'FM990.00')||
                CASE WHEN a.withdrawn_at IS NULL THEN '' ELSE ' taken back' END AS asset
           FROM platform.fixed_assets a JOIN platform.fixed_asset_numbers n USING (tenant_id,environment_id,company_id,asset_id) ORDER BY n.asset_number`,
      )
    ).rows.map(({ asset }) => asset);
  /** What a run of a month would post, as its review shows it. */
  const depreciation = async (month: string) => {
    const [row] = await s.scoped<{
      plan: { rows: { assetNumber: number; shown: string | null }[] };
    }>('SELECT north_star_internal.fixed_asset_run_plan($1,$2) AS plan', [
      s.company,
      month.slice(0, 7),
    ]);
    return row!.plan.rows.map(({ shown }) => shown ?? '0.00');
  };
  const once = async () => {
    const slip = await take();
    const taken = await stands();
    await journal('1500', '5000');
    const cost = await line("a.account_code='1500'", []);
    await register(cost.entry, cost.line);
    return {
      slip,
      taken,
      after: await stands(),
      assets: await assets(),
      thisMonth: await depreciation(dayOf(1)),
      nextMonth: await depreciation(nextMonth),
    };
  };
  const first = await once();
  // Undo, before the first depreciation: out of the register, the journal the
  // other way round, and the frame back on the shelf.
  await task('register', {
    description: null,
    entryNumber: null,
    lineNumber: null,
    inService: null,
    lifeMonths: null,
    residual: null,
    withdrawAssetNumber: '1',
  });
  await journal('5000', '1500');
  const [taken] = await s.lines(`${SALE}_lines_stock_slip`, first.slip);
  const back = await nora.press(local(SOLD.putBackOperationId), {
    recordId: first.slip,
    quantities: [{ lineId: taken!.recordId, quantity: '1' }],
    sendAgain: true,
  });
  await nora.post(local(SOLD.returnOperationId), back.readBack!.recordId);
  const undone = await stands();
  return { before, direct, first, undone, again: await once() };
}
