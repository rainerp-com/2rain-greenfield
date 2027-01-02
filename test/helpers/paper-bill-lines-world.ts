/**
 * PICK-2: billing the lines of a record on a real application, twice: as the
 * button does it, and as the blocks say it. One kind of record for every way that
 * its lines can be billed, in a made-up trade, onto two kinds of bill: one whose
 * lines choose their account, and one whose lines cannot do without words. What
 * was taken from stock has a world of its own (`paper-bill-taken-world.ts`).
 */
import assert from 'node:assert/strict';

import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import {
  billLinesOf,
  lineBillingOf,
  type HeldPart,
  type LineBilling,
  type LinesBilled,
  type ReadForBilling,
} from '../../packages/canonical-model/src/paper-bill-lines-behavior.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { copied, state } from './config-flow.js';
import {
  designOf,
  entity,
  field,
  id,
  link,
  relation,
  type,
} from './config-made-up.js';
import { kindOfAccount } from './config-papers.js';
import { booksOf, papersOf } from './config-papers-world.js';
import type { ConfigWorld } from './config-world.js';
import {
  localOf,
  paperPages,
  stated,
  type Plain,
  type Values,
} from './paper-pages-world.js';

// ---------------------------------------------------------------- the design

export type Way = LineBilling['chosen'];
const BILLED = [
  { billed: 'whole', deposit: 'none' },
  { billed: 'shares', deposit: 'none' },
  { billed: 'shares', deposit: 'inStep' },
];
const EARNED = ['ofTheRecord', 'ofTheLine', 'press'];
const ACCOUNT = ['ofTheBill', 'said', 'chosen'];
const WORDS = ['own', 'linked', 'ownElseLinked', 'none'];
/** Each way to bill a line beside each day and, in two rounds, each account; the
 * other answers are spread over them, so that each stands beside several. */
export const WAYS: readonly Way[] = [0, 1].flatMap((round) =>
  BILLED.flatMap((billed, i) =>
    EARNED.map((earned, j) => {
      const n = round * 9 + i * 3 + j;
      const account = ACCOUNT[(i + j * (round + 1) + round) % 3]!;
      return {
        ...{ ...billed, total: 'no', earned, account },
        money: n % 4 === 3 ? 'fixed' : 'own',
        // A line of the second bill cannot do without words.
        words: WORDS[account === 'ofTheBill' ? n % 3 : (n + round) % 4]!,
        copies: n % 2 ? 'some' : 'none',
        stages: Math.floor(n / 2) % 2 ? 'named' : 'allButOff',
        holds: Math.floor(n / 4) % 2 ? 'named' : 'asBilled',
      };
    }),
  ),
);
export const loomOf = (n: number) => `loom_${String(n)}`;
const paperOf = (way: Way) => (way.account === 'ofTheBill' ? 2 : 1);
const billNamed = (paper: number) => `loom_bill_${String(paper)}`;
export const billOf = (n: number) => billNamed(paperOf(WAYS[n - 1]!));
/** Whether what was called off can be taken up again. */
export const comesBack = (n: number) => n % 2 === 0;

const label = (local: string) =>
  local.replaceAll('_', ' ').replace(/^./u, (one) => one.toUpperCase());
const text = (name: string, required = false) => ({
  ...{ label: name, type: 'text', required },
});
const money = (name: string, always: boolean) => ({
  ...{ label: name, type: 'money' },
  currency: always
    ? { kind: 'fixed', code: 'CAD' }
    : { kind: 'stored', fieldLabel: 'Currency' },
});
const decimal = (name: string, scale: number) => ({
  ...{ label: name, type: 'exactDecimal', precision: 20, scale },
});

const loomDesign = (n: number): readonly unknown[] => {
  const loom = loomOf(n);
  const always = WAYS[n - 1]!.money === 'fixed';
  return [
    type(label(loom), [
      { label: 'Currency', type: 'currency' },
      { label: 'Ready on', type: 'date' },
      text('Ticket'),
    ]),
    link(loom, 'Buyer', 'loom_buyer'),
    {
      ...{ kind: 'declareLifecycle', entity: entity(loom), initial: 'Open' },
      states: ['Open', 'Ready', 'Closed', 'Off'].map((one) => ({ label: one })),
      transitions: [
        { from: 'Open', to: 'Ready', label: 'Finish' },
        { from: 'Ready', to: 'Open', label: 'Reopen' },
        { from: 'Ready', to: 'Closed', label: 'Close' },
        { from: 'Ready', to: 'Off', label: 'Call off', cancels: true },
        ...(comesBack(n)
          ? [{ from: 'Off', to: 'Open', label: 'Take up' }]
          : []),
      ],
    },
    {
      ...{ kind: 'addLineTable', entity: entity(loom), label: 'Lines' },
      fields: [
        ...[text('Part'), money('Charge', always), money('Ahead', always)],
        { label: 'Made on', type: 'date' },
        { label: 'Kind', type: 'choice', options: ['Cloth', 'Work'] },
        ...[text('Shade'), decimal('Length', 3)],
      ],
    },
    link(`${loom}_lines`, 'Yarn', 'loom_yarn'),
  ];
};
/** Of the first bill the lines choose their account; of the second one they cannot
 * do without words. */
export const billDesign = (
  paper: 1 | 2,
  buyer = 'loom_buyer',
  bill = billNamed(paper),
): readonly unknown[] => {
  const chooses = paper === 1;
  return openDocument(
    entity(bill),
    label(bill),
    entity(buyer),
    `L${String(paper)}`,
  ).map((one) => {
    const patch = one as Row;
    if (patch.kind === 'addLineTable')
      return {
        ...patch,
        fields: [
          ...(patch.fields as Row[]).map((each) =>
            each.label === 'Item' && !chooses
              ? { ...each, required: true }
              : each,
          ),
          ...[text('About'), text('Remark'), decimal('Much', 3)],
        ],
      };
    return patch.kind === 'declareOpenItemPosting' && chooses
      ? {
          ...patch,
          allowedRoleIds: ['revenue', 'other_income'].map(kindOfAccount),
          lineChoosesAccount: true,
        }
      : patch;
  });
};
const buttonOf = (way: Way, n: number): Row => {
  const loom = loomOf(n);
  const lines = `${loom}_lines`;
  const into = `${billOf(n)}_lines`;
  const at = (...all: string[]) => all.map((one) => state(`${loom}_${one}`));
  return {
    ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
    ...{ label: 'Bill the looms', source: entity(loom) },
    ...(way.stages === 'named' ? { gate: { states: at('ready') } } : {}),
    target: {
      kind: 'bill',
      document: entity(billOf(n)),
      counterparty: relation(`${loom}_buyer`),
      currency:
        way.money === 'fixed'
          ? { code: 'CAD' }
          : { fieldId: field(`${loom}_currency`) },
      lines: {
        kind: 'relation',
        relation: relation(`${lines}_parent`),
        amount: field(`${lines}_charge`),
        ...(way.account === 'said'
          ? { role: { roleId: kindOfAccount('other_income') } }
          : way.account === 'chosen'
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
        ...(way.copies === 'some'
          ? {
              copy: copied(lines, into, [
                ['shade', 'remark'],
                ['length', 'much'],
              ]),
            }
          : {}),
        ...(way.words === 'none'
          ? {}
          : {
              words: {
                into: field(`${into}_item`),
                ...(way.words === 'linked'
                  ? {}
                  : { own: field(`${lines}_part`) }),
                ...(way.words === 'own'
                  ? {}
                  : {
                      link: {
                        relation: relation(`${lines}_yarn`),
                        name: field('loom_yarn_name'),
                        code: field('loom_yarn_code'),
                      },
                    }),
              },
            }),
        ...(way.billed === 'shares'
          ? {
              share: {
                describe: field(`${into}_about`),
                ...(way.deposit === 'inStep'
                  ? { deposit: field(`${lines}_ahead`) }
                  : {}),
              },
            }
          : {}),
      },
      earned:
        way.earned === 'press'
          ? { kind: 'pressDay' }
          : {
              kind: 'field',
              fieldId: field(
                way.earned === 'ofTheLine'
                  ? `${lines}_made_on`
                  : `${loom}_ready_on`,
              ),
            },
      ...(n % 3 === 1 ? { fence: [field(`${loom}_ticket`)] } : {}),
      ...(way.holds === 'named'
        ? {
            holdStates: at(
              ...(way.stages === 'named' ? [] : ['open']),
              ...['ready', 'closed'],
            ),
          }
        : {}),
    },
  };
};
/** Every way, as an owner puts it together in Customize. */
export const loomTypes = (
  ways: readonly number[] = WAYS.map((_way, k) => k + 1),
): readonly unknown[] => [
  { ...type('Loom buyer'), companyOwnership: 'tenantShared' },
  type('Loom yarn', [text('Code')]),
  ...([1, 2] as const).flatMap((paper) => billDesign(paper)),
  ...ways.flatMap(loomDesign),
];
export const billLinesDesign = (
  ways: readonly number[] = WAYS.map((_way, k) => k + 1),
): Row =>
  designOf([...loomTypes(ways), ...ways.map((n) => buttonOf(WAYS[n - 1]!, n))]);
export const buttonFor = (design: unknown, n: number) =>
  (
    (design as Row)
      .documentGenerations as unknown as DocumentGenerationDeclaration[]
  ).find((one) => one.sourceEntityId === entity(loomOf(n)))!;

// ----------------------------------------------------------------- the world

/** One record with its lines. What is undefined stays empty. */
export interface Loom {
  readonly n: number;
  readonly values?: Values;
  readonly lines: readonly Values[];
  readonly nobody?: true;
  readonly company?: string;
  /** A customer that is there already. */
  readonly buyerId?: string;
}
/** What was written down, by its IDs. */
export interface Written {
  readonly n: number;
  readonly company: string;
  readonly recordId: string;
  readonly buyerId: string;
  readonly lineIds: readonly string[];
}
/** Up to which percent, by the place of the line. */
export type Typed = Readonly<Record<number, string>>;
export interface Outcome {
  readonly said: string;
  readonly code: string;
  readonly result: Plain;
  /** Every live line of the record on any bill, with what it is marked with. */
  readonly lines: readonly Plain[];
}
export interface Planned {
  readonly code?: string;
  readonly value?: string;
  readonly plan?: LinesBilled;
}
export const FULL: Values = {
  ...{ currency: 'CAD', ready_on: '2026-03-09', ticket: 'T-1' },
};
export const LINE: Values = {
  ...{ part: 'A beam', charge: '100.01', ahead: '10.05', kind: 'work' },
  ...{ made_on: '2026-03-11', shade: 'Red', length: '2.125', yarn: 'wool' },
};
const ON_THE_LINE = new Set(Object.keys(LINE));

export async function paperBillLinesWorld(at: ConfigWorld, design: Row) {
  const pages = paperPages(at, design);
  const { act, change, create, driver, entriesOf } = pages;
  const { found, listed, marksOf, over, table } = pages;
  const books = booksOf(at);
  const papers = papersOf(at, driver);
  // As it is served: it says too where a new draft gets its name.
  const served = await driver.owner()((view) =>
    Promise.resolve(view.projections.surface.payload),
  );
  const billings = new Map<number, LineBilling>();
  const billingFor = (n: number) => {
    const known =
      billings.get(n) ?? lineBillingOf(design, buttonFor(served, n));
    billings.set(n, known);
    return known;
  };
  const yarns = new Map<string, string>();
  for (const [key, values] of [
    ['wool', { name: 'Wool', code: 'W-1' }],
    ['plain', { name: 'Plain', code: 'Plain' }],
    [
      'long',
      { name: `${'A very long name of a yarn '.repeat(5)}x`, code: 'L-9' },
    ],
  ] as const)
    yarns.set(key, await create('loom_yarn', values));
  const today = async () =>
    (
      await at.pool.query<{ day: string }>(
        'SELECT north_star_internal.inventory_business_period(tenant_id, clock_timestamp())::text AS day FROM platform.active_release_pointers LIMIT 1',
      )
    ).rows[0]!.day;

  // ------------------------------------------------------------- write it down

  const addLine = async (
    { n, company, recordId }: Pick<Written, 'n' | 'company' | 'recordId'>,
    values: Values,
    place: number,
  ) => {
    const lines = `${loomOf(n)}_lines`;
    const { yarn, kind, ...rest } = values;
    return create(
      lines,
      {
        ...{ line_number: String(place), ...rest },
        ...(kind === undefined
          ? {}
          : { kind: id(`option.custom_${lines}_kind_${kind}`) }),
      },
      {
        [relation(`${lines}_parent`)]: recordId,
        ...(yarn === undefined || company !== COMPANY
          ? {}
          : { [relation(`${lines}_yarn`)]: yarns.get(yarn)! }),
      },
      company,
    );
  };
  const write = async (one: Loom): Promise<Written> => {
    const { n, company = COMPANY, lines, values = FULL } = one;
    const loom = loomOf(n);
    const buyerId =
      one.buyerId ??
      (await create('loom_buyer', { name: 'A buyer' }, {}, null));
    const fixed = WAYS[n - 1]!.money === 'fixed';
    const recordId = await create(
      loom,
      {
        name: 'A loom',
        ...Object.fromEntries(
          Object.entries(values).filter(
            ([key]) => !fixed || key !== 'currency',
          ),
        ),
      },
      one.nobody ? {} : { [relation(`${loom}_buyer`)]: buyerId },
      company,
    );
    const lineIds: string[] = [];
    for (const [k, line] of lines.entries()) {
      assert.ok(Object.keys(line).every((key) => ON_THE_LINE.has(key)));
      lineIds.push(await addLine({ n, company, recordId }, line, k + 1));
    }
    const written = { n, company, recordId, buyerId, lineIds };
    // Where stages are named, it is billed once it is ready.
    if (WAYS[n - 1]!.stages === 'named') await move(written, 'finish');
    return written;
  };
  const move = async ({ n, recordId, company }: Written, action: string) => {
    const { said } = await act(
      loomOf(n),
      `action_${action}`,
      recordId,
      {},
      company,
    );
    assert.equal(said, 'succeeded', action);
  };

  // ---------------------------------------------------- read as a person reads

  const heldOf = async ({ n, recordId }: Written): Promise<HeldPart[]> => {
    const local = billOf(n);
    const marks = await marksOf(
      `sources->0->>'entityId' = $1 AND supply_key LIKE '%' || $2 || '%'`,
      entity(`${loomOf(n)}_lines`),
      recordId,
    );
    const all: HeldPart[] = [];
    for (const mark of marks) {
      const [paper] = await found(local, 'record_id = $1', mark.item_id);
      const [line] = await listed(
        `${local}_lines`,
        'record_id = $1',
        mark.line_id,
      );
      const source = mark.sources[0]!;
      all.push({
        ...{ lineId: mark.line_id, paperId: mark.item_id },
        ...{ company: mark.legal_entity_id, recordId: source.recordId },
        ...{ revision: String(source.revision), issued: mark.issued },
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
        ...(mark.share_percent === null ? {} : { share: mark }),
      });
    }
    return all;
  };
  const reading = async (
    written: Written,
    typed?: Typed,
  ): Promise<ReadForBilling> => {
    const { n, recordId } = written;
    const loom = loomOf(n);
    return {
      record: (await found(loom, 'record_id = $1', recordId))[0]!,
      lines: await found(
        `${loom}_lines`,
        `${over(relation(`${loom}_lines_parent`))} = $1 AND archived_at IS NULL`,
        recordId,
      ),
      held: await heldOf(written),
      ...(typed && {
        typed: new Map(
          Object.entries(typed).map(([k, upTo]) => [
            written.lineIds[Number(k)]!,
            upTo,
          ]),
        ),
      }),
      taken: () => Promise.reject(new Error('nothing was taken')),
      linked: async (relationId, one) =>
        (
          await found(
            localOf(
              driver.target(
                (design.relations as Row[]).find(
                  (each) => each.relationId === relationId,
                )!.targetEntity,
              ),
            ),
            'record_id = $1',
            one,
          )
        )[0]!,
      customerName: async (one) =>
        (await found('loom_buyer', 'record_id = $1', one))[0]?.values[
          field('loom_buyer_name')
        ] as string | undefined,
      today,
    };
  };
  const planOf = async (written: Written, typed?: Typed): Promise<Planned> =>
    plannedBy(() =>
      reading(written, typed).then((read) =>
        billLinesOf(billingFor(written.n), read),
      ),
    );

  // ----------------------------------------------------------- what came of it

  /** IDs are new by nature: each record is called by its place. */
  const placed = <T>(written: Written, value: T): T =>
    JSON.parse(
      [
        [written.recordId, 'the record'],
        [written.buyerId, 'the buyer'],
        ...written.lineIds.map((one, k) => [one, `line ${String(k + 1)}`]),
      ].reduce(
        (all, [one, place]) => all.replaceAll(one!, place!),
        JSON.stringify(value),
      ),
    ) as T;
  const linesOf = async (written: Written): Promise<readonly Plain[]> => {
    const local = `${billOf(written.n)}_lines`;
    const { paper } = billingFor(written.n);
    const held = await heldOf(written);
    const marks = new Map(
      (
        await marksOf(
          'line_id = ANY($1)',
          held.map((one) => one.lineId),
        )
      ).map((one) => [one.line_id, one]),
    );
    return rowsOf(
      await found(
        local,
        'record_id = ANY($1) AND archived_at IS NULL',
        held.map((one) => one.lineId),
      ),
      marks,
      paper.parentId,
    );
  };
  const press = async (written: Written, typed?: Typed): Promise<Outcome> => {
    const { n, recordId, company, lineIds } = written;
    const { said, result } = await act(
      loomOf(n),
      `${billOf(n)}_generate`,
      recordId,
      typed
        ? {
            shares: Object.entries(typed).map(([k, upTo]) => ({
              ...{ lineId: lineIds[Number(k)]!, upTo },
            })),
          }
        : {},
      company,
    );
    return {
      ...{ said, code: said.split(':')[0]!, result },
      lines: await linesOf(written),
    };
  };
  /** A bill of these goes out, or comes back. */
  const send = async (
    { n, company }: Pick<Written, 'n' | 'company'>,
    does: 'issue' | 'void',
    paperId: string,
  ) => {
    const local = billOf(n);
    if (does === 'issue') {
      const values = { document_date: await today() };
      const said = await change(local, paperId, values, company);
      // It is no draft any more.
      if (said !== 'succeeded') return said;
    }
    return papers.press(local, does, paperId);
  };
  /** What the page of a bill says, without its stage. */
  const paperOn = async (n: number, recordId: string) => {
    const [one] = await found(billOf(n), 'record_id = $1', recordId);
    return stated(one!.values);
  };
  /** Every row of everything that a press reads or writes, by its table. */
  const standing = () =>
    pages.standingOf([
      ...[1, 2].flatMap((paper) => [
        table(billNamed(paper)),
        table(`${billNamed(paper)}_lines`),
      ]),
      ...WAYS.flatMap((_way, k) => [
        table(loomOf(k + 1)),
        table(`${loomOf(k + 1)}_lines`),
      ]),
      'platform.open_item_supplied_lines',
      'platform.trust_domain_events',
      'platform.trust_business_change_documents',
      'platform.ledger_entries',
      'platform.ledger_lines',
    ]);
  const papersIn = [1, 2].flatMap((paper) => [
    table(billNamed(paper)),
    table(`${billNamed(paper)}_lines`),
  ]);
  return {
    ...{ ...pages, act, addLine, billingFor, books, change, create },
    ...{ entriesOf, linesOf, move, paperOn, papersIn, placed },
    ...{ planOf, press, send, standing, today, write },
  };
}
export type BillLinesWorld = Awaited<ReturnType<typeof paperBillLinesWorld>>;

export const plannedBy = async (
  plan: () => Promise<LinesBilled>,
): Promise<Planned> => {
  try {
    return { plan: await plan() };
  } catch (error) {
    if (!(error instanceof BehaviorRefusal)) throw error;
    return { code: error.code, value: error.value };
  }
};

type Mark = Awaited<ReturnType<ReturnType<typeof paperPages>['marksOf']>>[0];
/** The lines of bills as they are stored, each with its mark, in the words of the
 * plan. */
export const rowsOf = (
  lines: Awaited<ReturnType<ReturnType<typeof paperPages>['found']>>,
  marks: ReadonlyMap<string, Mark>,
  parentId: string,
): readonly Plain[] =>
  lines.map(({ recordId, values, revision }) => {
    const mark = marks.get(recordId)!;
    const { [parentId]: paperId, ...rest } = values;
    const said = (all: Record<string, string | null>) =>
      Object.fromEntries(
        Object.entries(all).filter(([, value]) => value !== null),
      ) as Record<string, string>;
    const share = said({
      shareLineId: mark.share_line_id,
      ...{ shareFrom: mark.share_from, sharePercent: mark.share_percent },
      shareAgreedMinor: mark.share_agreed_minor,
      shareMinor: mark.share_minor,
      shareDepositAgreedMinor: mark.share_deposit_agreed_minor,
      shareDepositMinor: mark.share_deposit_minor,
    });
    const claim = said({
      quantityLineId: mark.quantity_line_id,
      originLineId: mark.origin_line_id,
      ...{ quantity: mark.quantity, amountMinor: mark.amount_minor },
    });
    return {
      ...{ lineId: recordId, lineRevision: revision, paperId },
      recordId: mark.sources[0]!.recordId,
      values: stated(rest),
      mark: {
        supplyKey: mark.supply_key.replace(recordId, '{line}'),
        company: mark.legal_entity_id,
        ...{ customer: mark.counterparty_id, money: mark.currency },
        sources: mark.sources.map((one) => ({
          ...{ entityId: one.entityId, recordId: one.recordId },
          revision: String(one.revision),
        })),
        ...{ earned: mark.earned, once: mark.consume_once },
        ...(mark.hold === null
          ? {}
          : {
              holds: { fieldId: mark.hold.fieldId, states: mark.hold.states },
            }),
        kept: mark.header_fence.map(({ key, value }) => ({
          key,
          ...(value === null || value === undefined ? {} : { value }),
        })),
        digest: mark.declaration_digest,
        ...(Object.keys(share).length ? { share } : {}),
        ...(Object.keys(claim).length ? { claim } : {}),
      },
    };
  });
/** The rows themselves, without the IDs that are new in each press. */
export const bare = (all: readonly Plain[]) =>
  sorted(
    all.map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(
          ([key]) => !['lineId', 'lineRevision', 'paperId'].includes(key),
        ),
      ),
    ),
  );
/** In one order, whatever the order of what each of them says. */
export const sorted = <T>(all: readonly T[]): readonly T[] => {
  const keyOf = (value: unknown): string =>
    Array.isArray(value)
      ? `[${value.map(keyOf).join()}]`
      : value !== null && typeof value === 'object'
        ? `{${Object.entries(value)
            .map(([key, one]) => `${key}:${keyOf(one)}`)
            .sort()
            .join()}}`
        : JSON.stringify(value);
  return [...all].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1));
};
export const amountsOf = (all: readonly Plain[]) =>
  all
    .map(({ values }) =>
      Object.entries(values as Record<string, string>).find(([key]) =>
        key.endsWith('_lines_amount'),
      ),
    )
    .map((one) => Number(one![1]).toFixed(2))
    .sort();

// ------------------------------------------------ the one held against the other

/** What a proof needs of a world: this one, or the one of what was taken. */
export interface Pressed<W, T> {
  readonly planOf: (written: W, typed?: T) => Promise<Planned>;
  readonly press: (written: W, typed?: T) => Promise<Outcome>;
  readonly linesOf: (written: W) => Promise<readonly Plain[]>;
  readonly standing: () => Promise<Readonly<Record<string, string>>>;
  /** The bills and their lines: nothing else may change but their marks. */
  readonly papersIn: readonly string[];
  readonly paperOf: (
    written: W,
    paperId: string,
  ) => Promise<Readonly<Record<string, unknown>>>;
}
/** Plans and presses, and holds what was planned against every row there is. */
export function billProof<W, T>(w: Pressed<W, T>) {
  const met = {
    ...{ pressed: 0, lines: 0, takenOff: 0, stays: 0 },
    ...{ waits: 0, refused: 0, notBilled: 0, named: 0 },
  };
  const both = async (written: W, words = '', typed?: T) => {
    const before = await w.linesOf(written);
    const planned = await w.planOf(written, typed);
    const all = await w.standing();
    const pressed = await w.press(written, typed);
    const now = await w.standing();
    met.pressed++;
    if (!planned.plan) {
      met.refused++;
      assert.equal(pressed.code, planned.code, `${words}: ${pressed.said}`);
      assert.deepEqual(now, all, `${words}: something was written`);
      assert.deepEqual(pressed.lines, before, words);
      return { planned, pressed };
    }
    const { lines, takenOff, stays, waits, paper } = planned.plan;
    assert.equal(
      pressed.said,
      'succeeded',
      `${words} ${JSON.stringify(planned.plan)}`,
    );
    const stand = before.filter(
      ({ lineId }) => !takenOff.includes(String(lineId)),
    );
    assert.deepEqual(
      bare(pressed.lines),
      bare([
        ...lines.map((one) => ({ ...one, values: stated(one.values) })),
        ...stand,
      ]),
      words,
    );
    // What stays or waits is the very line that it was.
    for (const one of stand)
      assert.deepEqual(
        pressed.lines.find(({ lineId }) => lineId === one.lineId),
        one,
        words,
      );
    assert.deepEqual(
      [pressed.result.drafted, pressed.result.withdrawn],
      [lines.length, takenOff.length],
      words,
    );
    if (paper) {
      const made = pressed.lines.filter(
        ({ lineId }) => !before.some((one) => one.lineId === lineId),
      );
      const [paperId] = [...new Set(made.map((one) => String(one.paperId)))];
      assert.ok(made.every((one) => one.paperId === paperId));
      if ('recordId' in paper) assert.equal(paperId, paper.recordId, words);
      else {
        assert.ok(!before.some((one) => one.paperId === paperId), words);
        const on = await w.paperOf(written, paperId!);
        for (const [key, value] of Object.entries(paper.values))
          assert.equal(on[key], value, `${words}: ${key}`);
        met.named += Object.keys(paper.values).length - 2;
      }
    }
    met.lines += lines.length;
    met.takenOff += takenOff.length;
    met.stays += stays.length;
    met.waits += waits.length;
    met.notBilled += planned.plan.notBilled.length;
    const may = /supplied|trust_/u;
    for (const [table, stands] of Object.entries(all))
      if (!may.test(table) && !w.papersIn.includes(table))
        assert.equal(now[table], stands, `${words}: ${table}`);
    return { planned, pressed };
  };
  return { both, met };
}

/** The same for records of this world, and each written down a second time and
 * pressed as today. */
export function linesProof(w: BillLinesWorld) {
  const { both, met } = billProof<Written, Typed>({
    ...w,
    paperOf: ({ n }, paperId) => w.paperOn(n, paperId),
  });
  const twins = async (loom: Loom, words: string, typed?: Typed) => {
    const today = await w.write(loom);
    const pressed = await w.press(today, typed);
    const mine = await w.write(loom);
    const blocks = await both(mine, words, typed);
    assert.equal(blocks.pressed.code, pressed.code, words);
    assert.deepEqual(
      sorted(w.placed(mine, bare(blocks.pressed.lines))),
      sorted(w.placed(today, bare(pressed.lines))),
      words,
    );
    return { ...blocks, mine, today, asToday: pressed };
  };
  return { both, met, twins };
}
