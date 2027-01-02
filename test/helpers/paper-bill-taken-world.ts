/**
 * PICK-2: billing what the lines of a record took from stock, on a real
 * application: planned by the blocks from what a person reads on the pages, and
 * pressed as the button does it. One kind of record for every way that such a
 * line can be billed, in a made-up trade, with its slips and what came back of
 * them. What is billed without goods has a world of its own
 * (`paper-bill-lines-world.ts`).
 */
import assert from 'node:assert/strict';

import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import {
  billLinesOf,
  lineBillingOf,
  type HeldPart,
  type LineBilling,
  type ReadForBilling,
  type TakenPart,
} from '../../packages/canonical-model/src/paper-bill-lines-behavior.js';
import {
  CustomizationPatchSchema,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import type { Row } from './company-rule-fixture.js';
import { copied, state } from './config-flow.js';
import { goodsBillsDesign } from './config-goods-bills.js';
import {
  designOf,
  entity,
  field,
  id,
  relation,
  type,
} from './config-made-up.js';
import { kindOfAccount } from './config-papers.js';
import { backOf, shop, slipOf, type Desk } from './config-taken-world.js';
import {
  billDesign,
  billProof,
  plannedBy,
  rowsOf,
  type Outcome,
  type Planned,
  type Way,
} from './paper-bill-lines-world.js';
import {
  localOf,
  paperPages,
  stated,
  type Plain,
  type Values,
} from './paper-pages-world.js';

// ---------------------------------------------------------------- the design

/** What a button chooses, and what it need not say: whether its line tells what
 * was taken, and whether a line of the record has a unit of its own. */
export interface TakenWay {
  readonly chosen: Way;
  readonly tells: boolean;
  readonly unit: boolean;
}
const wayOf = (
  total: string,
  money: string,
  account: string,
  copies: string,
  stages: string,
  holds: string,
  tells: boolean,
  unit: boolean,
): TakenWay => ({
  chosen: {
    ...{ billed: 'taken', deposit: 'none', earned: 'taken', words: 'none' },
    ...{ total, money, account, copies, stages, holds },
  },
  ...{ tells, unit },
});
export const TAKEN_WAYS: readonly TakenWay[] = [
  wayOf('told', 'own', 'chosen', 'some', 'allButOff', 'asBilled', true, true),
  wayOf('no', 'fixed', 'said', 'none', 'named', 'named', false, false),
  wayOf('told', 'fixed', 'ofTheBill', 'none', 'named', 'asBilled', true, true),
  wayOf('no', 'own', 'chosen', 'some', 'allButOff', 'named', true, false),
];
export const spoolOf = (n: number) => `spool_${String(n)}`;
const paperOf = (n: number) =>
  TAKEN_WAYS[n - 1]!.chosen.account === 'ofTheBill' ? 2 : 1;
export const spoolBillOf = (n: number) => `spool_bill_${String(paperOf(n))}`;

const label = (local: string) =>
  local.replaceAll('_', ' ').replace(/^./u, (one) => one.toUpperCase());
const money = (name: string, always: boolean) => ({
  ...{ label: name, type: 'money' },
  currency: always
    ? { kind: 'fixed', code: 'CAD' }
    : { kind: 'stored', fieldLabel: 'Currency' },
});
const many = { type: 'exactDecimal', precision: 29, scale: 9 };
const common = (owner: string, name: string, target: string) => ({
  ...{ kind: 'addLink', entity: entity(owner), label: name },
  ...{ target: id(`entity.${target}`), required: true },
});
const text = (name: string) => ({ label: name, type: 'text' });

const spoolDesign = (n: number): readonly unknown[] => {
  const spool = spoolOf(n);
  const { chosen, unit } = TAKEN_WAYS[n - 1]!;
  const always = chosen.money === 'fixed';
  return [
    type(label(spool), [
      { label: 'Currency', type: 'currency' },
      text('Ticket'),
    ]),
    common(spool, 'Shelf', 'location'),
    {
      ...{ kind: 'addLink', entity: entity(spool), label: 'Buyer' },
      target: entity('spool_buyer'),
    },
    {
      ...{ kind: 'addLineTable', entity: entity(spool), label: 'Lines' },
      fields: [
        ...[text('Note'), { label: 'Asked', ...many, required: true }],
        ...[money('Price', always), money('Total', always)],
        { label: 'Kind', type: 'choice', options: ['Cloth', 'Work'] },
        text('Shade'),
        ...(unit ? [text('Unit')] : []),
      ],
    },
    common(`${spool}_lines`, 'Ware', 'item'),
    {
      ...{ kind: 'declareLifecycle', entity: entity(spool), initial: 'Open' },
      states: ['Open', 'Closed', 'Off'].map((one) => ({ label: one })),
      transitions: [
        { from: 'Open', to: 'Closed', label: 'Close' },
        { from: 'Closed', to: 'Open', label: 'Reopen' },
        { from: 'Open', to: 'Off', label: 'Call off', cancels: true },
      ],
    },
    {
      ...{ kind: 'declareLineStock', schemaVersion: 'v6' },
      ...{
        recordType: entity(spool),
        lines: relation(`${spool}_lines_parent`),
      },
      item: relation(`${spool}_lines_ware`),
      quantity: field(`${spool}_lines_asked`),
      ...(unit ? { unit: field(`${spool}_lines_unit`) } : {}),
      location: { on: 'header', link: relation(`${spool}_shelf`) },
      ...{ partReturns: true, costing: 'quantityOnly' },
      take: { when: 'button', inStates: [state(`${spool}_open`)] },
    },
  ];
};
const buttonOf = (n: number): Row => {
  const { chosen, tells } = TAKEN_WAYS[n - 1]!;
  const spool = spoolOf(n);
  const lines = `${spool}_lines`;
  const into = `${spoolBillOf(n)}_lines`;
  const { account } = chosen;
  const at = (...all: string[]) => all.map((one) => state(`${spool}_${one}`));
  return {
    ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
    ...{ label: 'Bill what was taken', source: entity(spool) },
    ...(chosen.stages === 'named' ? { gate: { states: at('open') } } : {}),
    target: {
      ...{ kind: 'bill', document: entity(spoolBillOf(n)) },
      counterparty: relation(`${spool}_buyer`),
      currency:
        chosen.money === 'fixed'
          ? { code: 'CAD' }
          : { fieldId: field(`${spool}_currency`) },
      lines: {
        ...{ kind: 'taken', relation: relation(`${lines}_parent`) },
        price: field(`${lines}_price`),
        ...(chosen.total === 'told' ? { total: field(`${lines}_total`) } : {}),
        ...(tells
          ? {
              describe: field(`${into}_${paperOf(n) === 2 ? 'item' : 'about'}`),
            }
          : {}),
        ...(account === 'said'
          ? { role: { roleId: kindOfAccount('other_income') } }
          : account === 'chosen'
            ? {
                role: {
                  fieldId: field(`${lines}_kind`),
                  map: [
                    { value: 'Cloth', roleId: kindOfAccount('revenue') },
                    { value: 'Work', roleId: kindOfAccount('other_income') },
                  ],
                },
              }
            : {}),
        ...(chosen.copies === 'some'
          ? { copy: copied(lines, into, [['shade', 'remark']]) }
          : {}),
      },
      earned: { kind: 'taken' },
      ...(n % 2 ? { fence: [field(`${spool}_ticket`)] } : {}),
      ...(chosen.holds === 'named' ? { holdStates: at('open', 'closed') } : {}),
    },
  };
};
/** What takes stock is given its IDs before it is saved. */
const saved = (patch: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(patch));
export const billTakenDesign = (): Row => {
  const all = TAKEN_WAYS.map((_way, k) => k + 1);
  return designOf(
    [
      type('Spool buyer'),
      ...([1, 2] as const).flatMap((paper) =>
        billDesign(paper, 'spool_buyer', `spool_bill_${String(paper)}`),
      ),
      ...all.flatMap(spoolDesign),
      ...all.map(buttonOf),
    ].map(saved),
    goodsBillsDesign(),
  );
};

// ----------------------------------------------------------------- the world

export interface Spool {
  readonly n: number;
  readonly recordId: string;
  readonly buyerId: string;
  readonly lineIds: readonly string[];
}
export const SPOOL_LINE: Values = {
  ...{ asked: '4', price: '5', total: '20', kind: 'work', shade: 'Red' },
};

export async function paperBillTakenWorld(desk: Desk) {
  const { driver, papers, world } = desk;
  const { design } = desk;
  const pages = paperPages(world, design);
  const { act, change, create, entriesOf, found, listed, marksOf } = pages;
  const { over, store, table } = pages;
  const { ware, shelf, full } = await shop(desk);
  const served = await driver.owner()((view) =>
    Promise.resolve(view.projections.surface.payload),
  );
  const billings = TAKEN_WAYS.map((_way, k): LineBilling => {
    const button = (
      (served as Row)
        .documentGenerations as unknown as DocumentGenerationDeclaration[]
    ).find((one) => one.sourceEntityId === entity(spoolOf(k + 1)))!;
    return lineBillingOf(design, button);
  });
  const billingFor = (n: number) => billings[n - 1]!;
  const dayOf = async (moment: string) =>
    (
      await world.pool.query<{ day: string }>(
        'SELECT north_star_internal.inventory_business_period(tenant_id, $1::timestamptz)::text AS day FROM platform.active_release_pointers LIMIT 1',
        [moment],
      )
    ).rows[0]!.day;
  const today = () => dayOf('now');

  // ------------------------------------------------------------- write it down

  const addLine = async (
    n: number,
    recordId: string,
    { kind, ware: of, unit, ...rest }: Values,
    place: number,
  ) => {
    const lines = `${spoolOf(n)}_lines`;
    return create(
      lines,
      {
        ...{ line_number: String(place), ...rest },
        ...(kind === undefined
          ? {}
          : { kind: id(`option.custom_${lines}_kind_${kind}`) }),
        ...(TAKEN_WAYS[n - 1]!.unit ? { unit } : {}),
      },
      {
        [relation(`${lines}_parent`)]: recordId,
        [relation(`${lines}_ware`)]: of!,
      },
    );
  };
  const write = async (
    n: number,
    lines: readonly Values[],
    values: Values = { currency: 'CAD', ticket: 'T-1' },
    nobody = false,
  ): Promise<Spool> => {
    const spool = spoolOf(n);
    const buyerId = await create('spool_buyer', { name: 'A buyer' });
    const fixed = TAKEN_WAYS[n - 1]!.chosen.money === 'fixed';
    const { currency, ...others } = values;
    const recordId = await create(
      spool,
      { name: 'A spool', ...others, ...(fixed ? {} : { currency }) },
      {
        [relation(`${spool}_shelf`)]: shelf,
        ...(nobody ? {} : { [relation(`${spool}_buyer`)]: buyerId }),
      },
    );
    const lineIds: string[] = [];
    for (const [k, line] of lines.entries())
      lineIds.push(await addLine(n, recordId, line, k + 1));
    return { n, recordId, buyerId, lineIds };
  };
  /** A slip for these numbers of each line, or for all that is left; gone. */
  const take = async (
    { n, recordId, lineIds }: Spool,
    quantities?: readonly (string | undefined)[],
  ) => {
    const slip = await desk.take(
      'taken',
      spoolOf(n),
      recordId,
      null,
      quantities?.flatMap((quantity, k) =>
        quantity === undefined ? [] : [{ lineId: lineIds[k]!, quantity }],
      ),
    );
    await desk.issue('taken', spoolOf(n), slip, null);
    return slip;
  };
  /** So many of each line of a slip come home, in the order of its lines. */
  const home = async (
    { n }: Spool,
    slip: string,
    quantities?: readonly (string | undefined)[],
  ) => {
    const type = spoolOf(n);
    const on = `${slipOf(type)}_lines`;
    const order = (
      await found(on, `${over(relation(`${on}_parent`))} = $1`, slip)
    ).sort(
      (a, b) =>
        Number(a.values[field(`${on}_line_number`)]) -
        Number(b.values[field(`${on}_line_number`)]),
    );
    const one = await desk.back('back', type, slip, null, {
      sendAgain: false,
      ...(quantities && {
        quantities: quantities.flatMap((quantity, k) =>
          quantity === undefined
            ? []
            : [{ lineId: order[k]!.recordId, quantity }],
        ),
      }),
    });
    await desk.put('back', type, one, null);
  };
  const move = async ({ n, recordId }: Spool, action: string) => {
    const { said } = await act(spoolOf(n), `action_${action}`, recordId);
    assert.equal(said, 'succeeded', action);
  };

  // ---------------------------------------------------- read as a person reads

  const digits = (text: unknown) => {
    const [front, back = ''] = String(text).split('.');
    return BigInt(front! + back.padEnd(9, '0'));
  };
  const less = (one: bigint) => {
    const all = String(one).padStart(10, '0');
    const back = all.slice(-9).replace(/0+$/u, '');
    return `${all.slice(0, -9)}${back && `.${back}`}`;
  };
  /** What its slips say that went out, less what its returns say came home. */
  const takenOf = async ({ n, recordId }: Spool): Promise<TakenPart[]> => {
    const type = spoolOf(n);
    const [slip, back] = [slipOf(type), backOf(type)];
    const [on, home_] = [`${slip}_lines`, `${back}_lines`];
    const all: { at: string; place: number; part: TakenPart }[] = [];
    for (const one of await found(
      slip,
      `${over(relation(`${slip}_${type}`))} = $1`,
      recordId,
    )) {
      if (!Object.values(one.values).includes(state(`${slip}_taken`))) continue;
      const at = one.values[field(`${slip}_taken_at`)] as string;
      for (const line of await found(
        on,
        `${over(relation(`${on}_parent`))} = $1`,
        one.recordId,
      )) {
        let out = digits(line.values[field(`${on}_quantity`)]);
        for (const came of await found(
          home_,
          `${over(relation(`${home_}_slip_line`))} = $1 AND archived_at IS NULL`,
          line.recordId,
        )) {
          const [of] = await found(
            back,
            'record_id = $1',
            came.values[relation(`${home_}_parent`)],
          );
          if (Object.values(of!.values).includes(state(`${back}_returned`)))
            out -= digits(came.values[field(`${home_}_quantity`)]);
        }
        all.push({
          at: `${at} ${one.recordId}`,
          place: Number(line.values[field(`${on}_line_number`)]),
          part: {
            ...{ entityId: entity(on), recordId: line.recordId },
            revision: line.revision,
            lineId: String(line.values[relation(`${on}_${type}_line`)]),
            slip: String(one.values[field(`${slip}_name`)]),
            unit: String(line.values[field(`${on}_unit`)]),
            ware: String(line.values[relation(`${on}_item`)]),
            out: less(out),
            day: await dayOf(at),
          },
        });
      }
    }
    return all
      .sort((a, b) =>
        a.at === b.at ? a.place - b.place : a.at < b.at ? -1 : 1,
      )
      .map(({ part }) => part);
  };
  const marksFor = (written: Spool) =>
    marksOf(
      `sources->0->>'entityId' = $1 AND supply_key LIKE '%' || $2 || '%'`,
      entity(`${spoolOf(written.n)}_lines`),
      written.recordId,
    );
  const heldOf = async (written: Spool): Promise<HeldPart[]> => {
    const local = spoolBillOf(written.n);
    const all: HeldPart[] = [];
    for (const mark of await marksFor(written)) {
      const [paper] = await found(local, 'record_id = $1', mark.item_id);
      const [line] = await listed(
        `${local}_lines`,
        'record_id = $1',
        mark.line_id,
      );
      const [source, slip] = mark.sources;
      all.push({
        ...{ lineId: mark.line_id, paperId: mark.item_id },
        ...{ company: mark.legal_entity_id, recordId: source!.recordId },
        ...{ revision: String(source!.revision), issued: mark.issued },
        digest: mark.declaration_digest,
        onDraft:
          !paper!.archived &&
          Object.values(paper!.values).includes(state(`${local}_draft`)),
        there: !line!.archived,
        asWritten: line!.revision === mark.line_revision,
        customer: String(paper!.values[relation(`${local}_customer`)]),
        money: String(paper!.values[field(`${local}_currency`)]),
        kept: mark.header_fence.map(({ key, value }) => ({
          key: String(key),
          ...(typeof value === 'string' ? { value } : {}),
        })),
        taken: {
          recordId: slip!.recordId,
          revision: String(slip!.revision),
          quantity: mark.quantity!,
        },
      });
    }
    return all;
  };
  const reading = async (written: Spool): Promise<ReadForBilling> => {
    const { n, recordId } = written;
    const spool = spoolOf(n);
    const lines = `${spool}_lines`;
    const all = await found(
      lines,
      `${over(relation(`${lines}_parent`))} = $1 AND archived_at IS NULL`,
      recordId,
    );
    return {
      record: (await found(spool, 'record_id = $1', recordId))[0]!,
      lines: all,
      held: await heldOf(written),
      taken: () => takenOf(written),
      stock: {
        ware: relation(`${lines}_ware`),
        quantity: field(`${lines}_asked`),
        ...(TAKEN_WAYS[n - 1]!.unit ? { unit: field(`${lines}_unit`) } : {}),
        isStocked: async (lineId) => {
          const of = all.find((one) => one.recordId === lineId)!;
          const { values } = await world.world.read(
            'item',
            String(of.values[relation(`${lines}_ware`)]),
          );
          return (
            values[id('field.item_inventory_policy')] ===
            id('option.item_inventory_policy_stocked')
          );
        },
      },
      linked: () => Promise.reject(new Error('it has no words of a link')),
      customerName: () => Promise.reject(new Error('it names no draft')),
      today,
    };
  };
  const planOf = async (written: Spool): Promise<Planned> =>
    plannedBy(() =>
      reading(written).then((read) => billLinesOf(billingFor(written.n), read)),
    );

  // ----------------------------------------------------------- what came of it

  const linesOf = async (written: Spool): Promise<readonly Plain[]> => {
    const marks = new Map(
      (await marksFor(written)).map((one) => [one.line_id, one]),
    );
    return rowsOf(
      await found(
        `${spoolBillOf(written.n)}_lines`,
        'record_id = ANY($1) AND archived_at IS NULL',
        [...marks.keys()],
      ),
      marks,
      billingFor(written.n).paper.parentId,
    );
  };
  const press = async (written: Spool): Promise<Outcome> => {
    const { n, recordId } = written;
    const { said, result } = await act(
      spoolOf(n),
      `${spoolBillOf(n)}_generate`,
      recordId,
    );
    return {
      ...{ said, code: said.split(':')[0]!, result },
      lines: await linesOf(written),
    };
  };
  /** A bill of these goes out, or comes back. */
  const send = async (n: number, does: 'issue' | 'void', paperId: string) => {
    const local = spoolBillOf(n);
    if (does === 'issue') {
      const said = await change(local, paperId, {
        document_date: await today(),
      });
      if (said !== 'succeeded') return said;
    }
    return papers.press(local, does, paperId);
  };
  const papersIn = [1, 2].flatMap((paper) => [
    table(`spool_bill_${String(paper)}`),
    table(`spool_bill_${String(paper)}_lines`),
  ]);
  /** Every row of everything that a press reads or writes, by its table. */
  const standing = () =>
    pages.standingOf([
      ...papersIn,
      ...TAKEN_WAYS.flatMap((_way, k) => {
        const type = spoolOf(k + 1);
        return [type, slipOf(type), backOf(type)].flatMap((one) => [
          table(one),
          table(`${one}_lines`),
        ]);
      }),
      'platform.open_item_supplied_lines',
      'platform.trust_domain_events',
      'platform.trust_business_change_documents',
      'platform.ledger_entries',
      'platform.ledger_lines',
    ]);
  const proof = billProof<Spool, never>({
    ...{ planOf, press, linesOf, standing, papersIn },
    paperOf: async ({ n }, paperId) =>
      stated(
        (await found(spoolBillOf(n), 'record_id = $1', paperId))[0]!.values,
      ),
  });
  return {
    ...{ ...proof, addLine, billingFor, change, entriesOf, full, home },
    ...{ linesOf, localOf, move, send, store, take, takenOf, ware, write },
  };
}
