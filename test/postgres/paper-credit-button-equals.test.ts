// postgres-suite: postgres-924 (estimate 330 s)
/**
 * PICK-2: the button that drafts the credit for what came back, as choices, held
 * against it as it is; and what is free to be billed again when that bill is
 * void. On PostgreSQL, through the gateway that a person presses at.
 * 1. Of each record, before every press, the blocks say the drafts from what
 *    stands on its pages: the same drafts are made, line by line, or both refuse
 *    it by the same code and the same sentence, and nothing is written.
 * 2. Whole and in parts, of a bill that is paid in part, pressed twice, beside
 *    credits that were changed by hand, and of a record with two bills.
 * 3. Records from a fixed seed, until all of each bill is credited.
 */
import assert from 'node:assert/strict';

import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import {
  creditButtonTermsOf,
  draftCredit,
  type DraftedCredit,
  type ReadForCredit,
} from '../../packages/canonical-model/src/paper-undo-behavior.js';
import {
  applicationDocument,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  designOf,
  entity,
  field,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import {
  at,
  backOf,
  shop,
  slipOf,
  type Desk,
} from '../helpers/config-taken-world.js';
import { dealsDesign } from '../helpers/config-taken.js';
import {
  codeOf,
  paperUndoWorld,
  unchanged,
} from '../helpers/paper-undo-world.js';
import type { Run } from '../helpers/config-world.js';

const [DEALS, BILLS, CREDITS, MONEY] = [
  ...['wick_deals', 'deal_bills', 'deal_credits', 'deal_money'],
] as [string, string, string, string];
const BUTTON = operation(`${DEALS}_${CREDITS}_generate`);
/** With money that can be used on such a bill. */
const design = () =>
  designOf(
    [
      ...openDocument(
        ...([entity(MONEY), 'Deal money', entity('wick_buyer'), 'DM'] as const),
        ...(['credit', 'receivable'] as const),
      ),
      ...applicationDocument(
        ...([entity(`${BILLS}_paid`), 'Deal bills paid'] as const),
        ...([entity(MONEY), entity(BILLS), 'Payment', 'Bill'] as const),
      ),
    ],
    dealsDesign(),
  );
/** What the engine says of each thing that is not there. */
const WORDS: Readonly<Record<string, readonly string[]>> = {
  back: ['No confirmed return'],
  may: ['right to read the invoice'],
  billed: ['nothing was billed', 'still a draft'],
  room: ['open draft credit'],
  left: ['nothing left to credit'],
  calendar: [''],
};
type Lines = readonly (readonly [asked: string, amount: string])[];

const work = async (desk: Desk) => {
  const { driver, make, papers, world } = desk;
  const made = desk.design;
  const w = await paperUndoWorld(world, made);
  const terms = creditButtonTermsOf(made, BUTTON);
  assert.equal(terms.gap, null);
  const { query, table, over } = w;
  const column = (name: string) => physicalNameFor('column', field(name));
  const link = (name: string) => over(relation(name));
  const SLIP = slipOf(DEALS);
  const BACK = backOf(DEALS);
  const state = (type: string) =>
    physicalNameFor(
      'column',
      `northstar.app:derived_state_field.machine.custom_${type}`,
    );
  const today = (await w.booksRead(COMPANY)).today!;
  const pressed = { went: 0, refused: 0, drafts: 0, lines: 0 };
  const met = new Map<string, number>();

  /** What stands on the pages of a record, its slips, its bills and credits. */
  const read = async (
    deal: string,
    mayRead: boolean,
  ): Promise<ReadForCredit> => {
    const { values } = await world.world.read(`custom_${DEALS}`, deal);
    const moved = await query<Record<'line' | 'taken' | 'back', string>>(
      `SELECT d.record_id::text AS line, sum(l.${column(`${SLIP}_lines_quantity`)})::text AS taken, coalesce(sum(b.back), 0)::text AS back
         FROM ${table(`${SLIP}_lines`)} l JOIN ${table(SLIP)} s ON s.record_id = l.${link(`${SLIP}_lines_parent`)}
         JOIN ${table(`${DEALS}_lines`)} d ON d.record_id = l.${link(`${SLIP}_lines_wick_deals_line`)}
         LEFT JOIN LATERAL (SELECT sum(x.${column(`${BACK}_lines_quantity`)}) AS back FROM ${table(`${BACK}_lines`)} x
           JOIN ${table(BACK)} r ON r.record_id = x.${link(`${BACK}_lines_parent`)}
          WHERE x.${link(`${BACK}_lines_slip_line`)} = l.record_id AND r.${state(BACK)} LIKE '%returned' AND x.archived_at IS NULL) b ON true
        WHERE s.${link(`${SLIP}_wick_deals`)} = $1 AND s.${state(SLIP)} LIKE '%taken'
        GROUP BY d.record_id, d.${column(`${DEALS}_lines_line_number`)} ORDER BY d.${column(`${DEALS}_lines_line_number`)}`,
      deal,
    );
    const back = [];
    for (const { line, taken, back: returned } of moved) {
      if (Number(returned) <= 0) continue;
      back.push({
        ...{ line, returned },
        out: w.minus(taken, returned),
        parts: await query<ReadForCredit['back'][number]['parts'][number]>(
          `SELECT i.${physicalNameFor('column', 'northstar.app:field.item_name')} AS ware, i.${physicalNameFor('column', 'northstar.app:field.item_base_unit')} AS unit, x.${column(`${BACK}_lines_quantity`)}::text AS quantity
             FROM ${table(`${BACK}_lines`)} x JOIN ${table(BACK)} r ON r.record_id = x.${link(`${BACK}_lines_parent`)}
             JOIN ${table(`${SLIP}_lines`)} l ON l.record_id = x.${link(`${BACK}_lines_slip_line`)}
             JOIN north_star_module.${physicalNameFor('table', 'northstar.app:entity.item')} i ON i.record_id = l.${link(`${SLIP}_lines_item`)}
            WHERE l.${link(`${SLIP}_lines_wick_deals_line`)} = $1 AND r.${state(BACK)} LIKE '%returned'
            ORDER BY r.${column(`${BACK}_returned_at`)}, r.record_id`,
          line,
        ),
      });
    }
    const ids = await query<{ id: string }>(
      `SELECT DISTINCT b.${link(`${BILLS}_lines_parent`)}::text AS id FROM platform.open_item_supplied_lines s
         JOIN ${table(`${BILLS}_lines`)} b ON b.record_id = s.line_id, jsonb_array_elements(s.sources) x
         JOIN ${table(`${DEALS}_lines`)} d ON d.record_id::text = x->>'recordId'
        WHERE d.${link(`${DEALS}_lines_parent`)} = $1 AND s.released_at IS NULL`,
      deal,
    );
    const bills = [];
    for (const { id } of ids) {
      const { record, stage } = await w.header(BILLS, id, COMPANY);
      const credits = [];
      for (const { id: one } of await query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(CREDITS)} WHERE ${link(`${CREDITS}_invoice`)} = $1 AND archived_at IS NULL`,
        id,
      )) {
        const is = (await w.header(CREDITS, one, COMPANY)).stage;
        if (is === terms.credit.stages.void) continue;
        credits.push({
          draft: is === terms.credit.stages.draft,
          lines: (
            await query<
              Record<'line' | 'amount', string> & { q: string | null }
            >(
              `SELECT ${link(`${CREDITS}_lines_invoice_line`)}::text AS line, ${column(`${CREDITS}_lines_amount`)}::text AS amount, ${column(`${CREDITS}_lines_quantity`)}::text AS q
                 FROM ${table(`${CREDITS}_lines`)} WHERE ${link(`${CREDITS}_lines_parent`)} = $1 AND archived_at IS NULL`,
              one,
            )
          ).map(({ q, ...one_ }) => ({
            ...one_,
            ...(q === null ? {} : { quantity: q }),
          })),
        });
      }
      bills.push({
        ...{ paper: record, stage, credits, used: [] },
        lines: await query<{
          id: string;
          of: string;
          quantity: string | null;
          amount: string;
        }>(
          `SELECT b.record_id::text AS id, d.record_id::text AS of, CASE WHEN x->>'revision' = d.revision::text THEN d.${column(`${DEALS}_lines_asked`)}::text ELSE NULL END AS quantity, b.${column(`${BILLS}_lines_amount`)}::text AS amount
             FROM ${table(`${BILLS}_lines`)} b JOIN platform.open_item_supplied_lines s ON s.line_id = b.record_id AND s.released_at IS NULL, jsonb_array_elements(s.sources) x
             JOIN ${table(`${DEALS}_lines`)} d ON d.record_id::text = x->>'recordId'
            WHERE b.${link(`${BILLS}_lines_parent`)} = $1 AND b.archived_at IS NULL`,
          id,
        ),
      });
    }
    return {
      ...{ name: String(values[field(`${DEALS}_name`)]), back, bills, mayRead },
      today: (await w.booksRead(COMPANY)).today,
    };
  };
  /** The drafts as they stand, by the boxes that the button fills in. */
  const drafted = async (id: string): Promise<DraftedCredit> => {
    const { record } = await w.header(CREDITS, id, COMPANY);
    const { boxes, takesBack, lines } = terms.credit;
    const all = [
      ...[terms.boxes.name, boxes.currency, boxes.party],
      ...[takesBack!.paper, boxes.day!],
    ];
    const some = [
      lines!.amount,
      terms.boxes.quantity,
      terms.boxes.words!,
      terms.boxes.number,
    ];
    const rows = await query<Record<string, string>>(
      `SELECT ${some.map((one, n) => `${physicalNameFor('column', one)}::text AS c${String(n)}`).join(', ')}, ${over(takesBack!.line)}::text AS l
         FROM ${table(`${CREDITS}_lines`)} WHERE ${link(`${CREDITS}_lines_parent`)} = $1 ORDER BY ${physicalNameFor('column', terms.boxes.number)}`,
      id,
    );
    const bare = (one: string) =>
      one.includes('.') ? one.replace(/\.?0+$/u, '') : one;
    return {
      values: Object.fromEntries(all.map((one) => [one, record.values[one]])),
      lines: rows.map((row) => ({
        ...Object.fromEntries(
          some.map((one, n) => [
            one,
            n < 2 ? bare(row[`c${String(n)}`]!) : row[`c${String(n)}`]!,
          ]),
        ),
        [takesBack!.line]: row.l,
      })),
    };
  };
  const same = (all: readonly DraftedCredit[]) =>
    [...all].sort((a, b) =>
      String(a.values[terms.credit.takesBack!.paper]) <
      String(b.values[terms.credit.takesBack!.paper])
        ? -1
        : 1,
    );
  /** Planned by the blocks, and pressed; the drafts it made. */
  const button = async (
    deal: string,
    /** What is not there; null: all is; undefined: whatever the blocks say. */
    want: string | null | undefined,
    who: Run = driver.owner(),
    mayRead = true,
    mustSay?: string,
  ): Promise<readonly string[]> => {
    let plan: readonly DraftedCredit[] = [];
    let no: BehaviorRefusal | undefined;
    try {
      plan = await draftCredit(terms, await read(deal, mayRead));
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      no = error;
    }
    if (want !== undefined) assert.equal(no?.value ?? null, want, no?.message);
    const before = await papers.all(CREDITS);
    const counts = await w.everything();
    const { revision } = await world.world.read(`custom_${DEALS}`, deal);
    const said = await driver.invoke(
      who,
      BUTTON,
      { recordId: deal, expectedRevision: revision },
      false,
    );
    const ids = (await papers.all(CREDITS)).filter(
      (id) => !before.includes(id),
    );
    assert.equal(codeOf(said), no?.code ?? null, said);
    if (mustSay) assert.ok(said.includes(mustSay), said);
    if (no) {
      assert.ok(
        WORDS[no.value]!.some((one) => said.includes(one)),
        `${no.value}: ${said}`,
      );
      unchanged(counts, await w.everything(), said);
      met.set(no.value, (met.get(no.value) ?? 0) + 1);
      pressed.refused++;
    } else {
      const stands = [];
      for (const id of ids) stands.push(await drafted(id));
      assert.deepEqual(same(stands), same(plan));
      pressed.went++;
      pressed.drafts += ids.length;
      pressed.lines += stands.reduce((sum, one) => sum + one.lines.length, 0);
    }
    return ids;
  };

  // ------------------------------------------------------- what people do
  // What the button drafts hangs on no books, so none have begun.
  const { full, shelf } = await shop(desk);
  const some = await full('P1', 14);
  const went = async (...given: Parameters<typeof make>) => {
    const { recordId, said } = await make(...given);
    assert.equal(said, 'succeeded', `${given[0]} ${JSON.stringify(given[1])}`);
    return recordId;
  };
  const buyer = await went('wick_buyer', { name: 'Wicks & Co' }, {});
  const act = async (...given: Parameters<typeof papers.act>) =>
    assert.equal(await papers.act(...given), 'succeeded', given.join(' '));
  const lineOf = (deal: string, n: number, asked: string, amount: string) =>
    went(
      `${DEALS}_lines`,
      { line_number: String(n), note: 'Wicks', asked, amount },
      { parent: deal, ware: some },
    );
  /** A record whose goods are all out. */
  const out = async (lines: Lines, name = 'A deal') => {
    const deal = await went(
      DEALS,
      { name, currency: 'CAD' },
      { shelf, customer: buyer },
    );
    const ids: string[] = [];
    for (const [n, [asked, amount]] of lines.entries())
      ids.push(await lineOf(deal, n + 1, asked, amount));
    await act(DEALS, 'action_open', deal);
    const slip = await desk.take('all there', DEALS, deal, null);
    await desk.issue('all there', DEALS, slip, null);
    return { deal, slip, ids };
  };
  /** So many of each line come home; `again`: they are to be sent out anew. */
  const home = async (
    slip: string,
    quantities: readonly (string | undefined)[],
    again = false,
  ) => {
    const lines = await papers.linesOf(SLIP, slip);
    const order = await query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table(`${SLIP}_lines`)} WHERE record_id::text = ANY ($1) ORDER BY ${column(`${SLIP}_lines_line_number`)}`,
      lines,
    );
    const one = await desk.back('some', DEALS, slip, null, {
      sendAgain: again,
      quantities: quantities.flatMap((quantity, n) =>
        quantity === undefined ? [] : [{ lineId: order[n]!.id, quantity }],
      ),
    });
    await desk.put('some', DEALS, one, null);
  };
  /** The button that bills it, and that bill issued. */
  const billed = async (deal: string, issue = true) => {
    const before = await papers.all(BILLS);
    const { revision } = await world.world.read(`custom_${DEALS}`, deal);
    assert.equal(
      await driver.invoke(
        driver.owner(),
        operation(`${DEALS}_${BILLS}_generate`),
        { recordId: deal, expectedRevision: revision },
        false,
      ),
      'succeeded',
    );
    const bill = (await papers.all(BILLS)).find((id) => !before.includes(id))!;
    await act(BILLS, 'update', bill, { document_date: today });
    if (issue) await act(BILLS, 'action_issue', bill);
    return bill;
  };
  const issue = (credit: string) => act(CREDITS, 'action_issue', credit);
  const change = async (
    credit: string,
    n: number,
    values: Record<string, string | null>,
  ) => {
    const lines = await query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table(`${CREDITS}_lines`)} WHERE ${link(`${CREDITS}_lines_parent`)} = $1 ORDER BY ${column(`${CREDITS}_lines_line_number`)}`,
      credit,
    );
    await act(`${CREDITS}_lines`, 'update', lines[n]!.id, values);
  };

  // ------------------------------------------------- one after another
  const long = `A deal with a name that goes on for more than sixty letters, so it is cut`;
  const first = await out(
    [
      ['4', '20'],
      ['3', '10'],
    ],
    long,
  );
  await button(first.deal, 'back');
  await home(first.slip, ['2', '1']);
  await button(first.deal, 'billed');
  const bill = await billed(first.deal, false);
  await button(first.deal, 'billed');
  await act(BILLS, 'action_issue', bill);
  await button(first.deal, 'may', desk.who('Billless clerk'), false);
  // Paid in part: a credit takes back what was billed, whatever was paid.
  const paid = await went(
    MONEY,
    { name: 'Money', currency: 'CAD', amount: '25', document_date: today },
    { customer: buyer },
  );
  await act(MONEY, 'action_issue', paid);
  await w.use([MONEY, paid], [BILLS, bill], '25');
  const [one] = await button(first.deal, null, desk.who('Handless clerk'));
  // Twice: a draft is open, and then all that came back is on a credit.
  await button(first.deal, 'room');
  await issue(one!);
  await button(first.deal, 'left');
  // A void of it gives it back; the next one is changed by hand.
  const voided = await w.pressVoid(CREDITS, one!, { reason: 'Not so' });
  assert.equal(voided.code, null, voided.said);
  const [two] = await button(first.deal, null);
  await change(two!, 0, { amount: '12.5' });
  await issue(two!);
  await home(first.slip, ['1', '2']);
  const [three] = await button(first.deal, null);
  await change(three!, 0, { quantity: null, amount: '1.25' });
  await issue(three!);
  await button(first.deal, null).then(([id]) => issue(id!));
  await home(first.slip, ['1']);
  await button(first.deal, null).then(([id]) => issue(id!));
  await button(first.deal, 'left');

  // What is sent out again stays on its bill; what comes back whole does not.
  const second = await out([['2', '9.99']]);
  await billed(second.deal);
  await home(second.slip, ['2'], true);
  const again = await desk.take('again', DEALS, second.deal, null);
  await desk.issue('again', DEALS, again, null);
  await button(second.deal, 'left');
  await home(again, ['1']);
  await button(second.deal, null);

  // A line whose original billed quantity is no longer known: no guessed
  // amount. The installed design freezes open lines; a test-only fixture
  // alteration represents an owner design which permits changing them.
  const unknown = await out([['4', '100']]);
  await billed(unknown.deal);
  await home(unknown.slip, ['1']);
  const changedAfterBilling = async (line: string) =>
    query(
      `UPDATE ${table(`${DEALS}_lines`)} SET ${column(`${DEALS}_lines_asked`)} = 9, revision = revision + 1 WHERE record_id = $1`,
      line,
    );
  await changedAfterBilling(unknown.ids[0]!);
  assert.equal(
    (await read(unknown.deal, true)).bills[0]!.lines[0]!.quantity,
    null,
  );
  await button(
    unknown.deal,
    'left',
    driver.owner(),
    true,
    'how many were billed is not known',
  );

  const mixed = await out([
    ['4', '100'],
    ['2', '10'],
  ]);
  await billed(mixed.deal);
  await home(mixed.slip, ['1', '1']);
  await changedAfterBilling(mixed.ids[0]!);
  const readMixed = (await read(mixed.deal, true)).bills[0]!.lines;
  assert.equal(
    readMixed.find((line) => line.of === mixed.ids[0])!.quantity,
    null,
  );
  const sound = readMixed.find((line) => line.of === mixed.ids[1])!;
  assert.notEqual(sound.quantity, null);
  assert.equal(Number(sound.quantity), 2);
  const [its] = await button(mixed.deal, null);
  const credit = await drafted(its!);
  assert.deepEqual(
    credit.lines.map((row) => row[terms.credit.takesBack!.line]),
    [sound.id],
  );

  // ------------------------------------------------------ made void, and again
  for (const says of ['bill', 'notBilled'] as const) {
    const third = await out([
      ['1', '5'],
      ['2', '0.01'],
    ]);
    const its = await billed(third.deal);
    const given = { reason: 'Typed twice', again: says };
    const plan = await w.planVoid(BILLS, its, given);
    const done = await w.pressVoid(BILLS, its, given);
    assert.equal(done.code, null, done.said);
    assert.deepEqual(plan.stands, done.stands);
    assert.deepEqual(
      [...plan.free!.work].sort(),
      says === 'bill' ? [...(await w.workOf(its))].sort() : [],
    );
    assert.equal(plan.free!.work.length, says === 'bill' ? 2 : 0);
    await home(third.slip, ['1']);
    await button(third.deal, 'billed');
    if (says === 'bill') {
      await billed(third.deal);
      await button(third.deal, null);
    }
  }

  // ------------------------------------------------------ from a fixed seed
  const before = { ...pressed };
  let seed = 61_803;
  const dice = <T>(all: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return all[Math.floor((seed / 2 ** 32) * all.length)]!;
  };
  for (let n = 0; n < 9; n++) {
    const lines = Array.from(
      { length: dice([1, 2, 3]) },
      () =>
        [
          dice(['1', '2', '3', '0.3', '1.5']),
          dice(['0.01', '0.05', '10', '7.77', '100.01', '0']),
        ] as const,
    );
    const { deal, slip } = await out(lines);
    await billed(deal);
    const left = lines.map(([asked]) => Math.round(Number(asked) * 10));
    while (left.some((one) => one > 0)) {
      const some_ = left.map((one) => dice([0, 1, 5, 10, one]));
      const quantities = some_.map((tenths, k) => {
        const back = Math.min(tenths, left[k]!);
        left[k]! -= back;
        return back ? String(back / 10) : undefined;
      });
      if (!quantities.some(Boolean)) continue;
      await home(slip, quantities);
      const [id] = await button(deal, undefined);
      if (!id) continue;
      if (dice([0, 0, 1]))
        await change(id, 0, { amount: dice(['0.01', '0.02']) });
      if (dice([0, 1])) await button(deal, undefined);
      await issue(id);
    }
  }
  assert.ok(pressed.went - before.went >= 12, JSON.stringify(pressed));
  await desk.books.noCalendar();
  await button(second.deal, 'calendar');
  desk.told(`${JSON.stringify(pressed)}, refused ${JSON.stringify([...met])}`);
};

at('A credit for what came back is the one that the blocks said', work, design);
