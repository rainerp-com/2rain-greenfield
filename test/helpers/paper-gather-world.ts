/**
 * PICK-2: gathering onto a draft bill on a real application, twice: as the button
 * does it, and as the blocks say it. One kind of record for every way that its
 * lines can be counted and priced, in a made-up trade, on three kinds of bill.
 * Both begin from records of their own that say the same, each of a customer of
 * their own, so their rows can be held side by side. What is read for the blocks
 * goes through the pages of a person, never the engine's reading.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import {
  gatheringOf,
  gatherOnto,
  PAPER_GATHER,
  type FoundRecord,
  type Gathered,
  type GatheredKind,
  type Held,
  type ReadForGathering,
} from '../../packages/canonical-model/src/paper-gather-behavior.js';
import * as customization from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { copied, moment, state } from './config-flow.js';
import {
  designOf,
  entity,
  field,
  id,
  link,
  operation,
  relation,
  stages,
  type,
} from './config-made-up.js';
import { kindOfAccount } from './config-papers.js';
import { booksOf, papersOf } from './config-papers-world.js';
import { ConfigDriver, type ConfigWorld } from './config-world.js';

// ---------------------------------------------------------------- the design

export type Way = GatheredKind['chosen'];
/** What a way is counted and priced by: each of these together is pressed. The
 * others are spread over them, so that each answer stands beside several. */
const COUNTED_AND_PRICED = ['counted', 'priced', 'rates', 'bandBy'];
const PAPERS = 3;
const WORDS = ['own', 'linked', 'ownElseLinked', 'none'] as const;
export const WAYS: readonly Way[] = PAPER_GATHER.choices
  .filter(({ id: asked }) => COUNTED_AND_PRICED.includes(asked))
  .reduce<Record<string, string>[]>(
    (all, { id: asked, answers }) =>
      all.flatMap((one) => answers.map((a) => ({ ...one, [asked]: a.id }))),
    [{}],
  )
  .filter(
    (way) =>
      !(PAPER_GATHER.impossible ?? []).some(({ when }) =>
        Object.entries(when).every(([asked, some]) =>
          some.includes(way[asked]!),
        ),
      ),
  )
  .map((way, n) => ({
    ...way,
    money: n % 4 === 3 ? 'fixed' : 'own',
    account: paperOf(n + 1) === 2 ? 'ofTheBill' : 'said',
    // A line of the second bill cannot do without words.
    words: WORDS[paperOf(n + 1) === 2 ? Math.floor(n / 3) % 3 : n % 4]!,
    copies: n % 2 ? 'some' : 'none',
  }));
function paperOf(n: number) {
  return ((n - 1) % PAPERS) + 1;
}
export const kiteOf = (n: number) => `kite_${String(n)}`;
/** What a record of a source is called, by its place there. */
export const kiteName = (k: number) => `Kite ${String(k + 1).padStart(3, '0')}`;
export const billOf = (n: number) => `kite_bill_${String(paperOf(n))}`;
const label = (local: string) =>
  local.replaceAll('_', ' ').replace(/^./u, (one) => one.toUpperCase());

const decimal = (name: string, scale: number) => ({
  ...{ label: name, type: 'exactDecimal', precision: 20, scale },
});
const text = (name: string, required = false) => ({
  ...{ label: name, type: 'text', required },
});
const worked = (
  local: string,
  name: string,
  formula: string,
  all: string[],
) => {
  const fields = all.map((one) => ({
    label: one,
    fieldId: field(`${local}_${one.toLowerCase()}`),
  }));
  const parsed = customization.parseFormula(formula, fields);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return {
    ...{ kind: 'addDerivedValue', schemaVersion: 'v6', entity: entity(local) },
    value: {
      ...{ kind: 'derived', fieldId: field(`${local}_${name}`) },
      expression: (parsed as { term: unknown }).term,
    },
  };
};

const own = (local: string) => ({ kind: 'field', fieldId: field(local) });
const number = (value: string) => ({ kind: 'decimalLiteral', value });
const does = (operator: string, left: unknown, right: unknown, more = {}) => ({
  ...{ kind: 'arithmetic', operator, left, right, ...more },
});
/** What a formula of each of these says, and what it looks up. */
const formulaOf = (kite: string, { counted, rates, bandBy }: Way): Row => {
  const row = {
    table: entity('kite_levy'),
    value: field('kite_levy_factor'),
    match: [
      { table: field('kite_levy_grade'), record: field(`${kite}_grade`) },
    ],
  };
  const band = {
    table: entity('kite_fee'),
    value: field('kite_fee_per'),
    from: field('kite_fee_begins'),
    ...(bandBy === 'another' ? { on: field(`${kite}_heft`) } : {}),
    match: [{ table: field('kite_fee_zone'), record: field(`${kite}_zone`) }],
  };
  assert.ok(counted);
  switch (rates) {
    case 'row':
      return {
        expression: does(
          'multiply',
          own('kite_levy_factor'),
          own(`${kite}_price`),
        ),
        lookups: [row],
      };
    case 'band':
      return { expression: own('kite_fee_per'), lookups: [band] };
    case 'both':
      return {
        expression: {
          kind: 'greatest',
          left: {
            ...{ kind: 'round', scale: 3, rounding: 'halfAwayFromZero' },
            operand: does(
              'multiply',
              own('kite_fee_per'),
              own('kite_levy_factor'),
            ),
          },
          right: number('0.005'),
        },
        lookups: [row, band],
      };
    default:
      // In parts, less what its flier gets off: it never comes out even.
      return {
        expression: does(
          'multiply',
          does('divide', own(`${kite}_price`), own(`${kite}_parts`), {
            ...{ scale: 16, rounding: 'halfAwayFromZero' },
          }),
          does(
            'subtract',
            number('1'),
            does(
              'multiply',
              {
                kind: 'path',
                relationIds: [relation(`${kite}_flier`)],
                fieldId: field('kite_flier_off'),
              },
              number('0.01'),
            ),
          ),
        ),
      };
  }
};

const kiteDesign = (way: Way, n: number): readonly unknown[] => {
  const kite = kiteOf(n);
  return [
    type(label(kite), [
      { label: 'Currency', type: 'currency' },
      { label: 'Flown on', type: 'date' },
      text('Note'),
      text('Zone'),
      { label: 'Grade', type: 'number' },
      ...[decimal('Count', 4), decimal('Long', 2), decimal('Wide', 2)],
      ...[decimal('Price', 4), decimal('Parts', 2), decimal('Heft', 2)],
    ]),
    link(kite, 'Flier', 'kite_flier'),
    link(kite, 'Tariff', 'kite_tariff'),
    stages(
      kite,
      ['Open', 'Flown', 'Land'],
      ['Flown', 'Seen', 'Look'],
      ['Flown', 'Open', 'Reopen'],
    ),
    ...(way.counted === 'hours'
      ? [moment(kite, 'Begun at'), moment(kite, 'Ended at')]
      : []),
    ...(way.counted === 'workedOut'
      ? [worked(kite, 'count', '[Long] * [Wide]', ['Long', 'Wide', 'Count'])]
      : []),
  ];
};
const sourceOf = (way: Way, n: number): Row => {
  const kite = kiteOf(n);
  const lines = `${billOf(n)}_lines`;
  const named = {
    relation: relation(`${kite}_tariff`),
    name: field('kite_tariff_name'),
    code: field('kite_tariff_code'),
  };
  return {
    entity: entity(kite),
    counterparty: relation(`${kite}_flier`),
    currency:
      way.money === 'fixed'
        ? { code: 'CAD' }
        : { fieldId: field(`${kite}_currency`) },
    states: [state(`${kite}_flown`), state(`${kite}_seen`)],
    earned: field(`${kite}_flown_on`),
    quantity:
      way.counted === 'hours'
        ? { start: field(`${kite}_begun_at`), end: field(`${kite}_ended_at`) }
        : { fieldId: field(`${kite}_count`) },
    price:
      way.priced === 'own'
        ? { fieldId: field(`${kite}_price`) }
        : way.priced === 'linked'
          ? {
              via: relation(`${kite}_tariff`),
              fieldId: field('kite_tariff_price'),
            }
          : formulaOf(kite, way),
    ...(way.account === 'said'
      ? { roleId: kindOfAccount(n % 2 ? 'other_income' : 'revenue') }
      : {}),
    ...(way.words === 'none'
      ? {}
      : {
          words: {
            into: field(`${lines}_item`),
            ...(way.words === 'linked' ? {} : { own: field(`${kite}_note`) }),
            ...(way.words === 'own' ? {} : { link: named }),
          },
        }),
    ...(way.copies === 'some'
      ? {
          copy: copied(kite, lines, [
            ['zone', 'remark'],
            ['heft', 'much'],
          ]),
        }
      : {}),
  };
};
const billDesign = (paper: number): readonly unknown[] => {
  const bill = billOf(paper);
  const chooses = paper !== 2;
  return [
    ...openDocument(
      entity(bill),
      label(bill),
      entity('kite_flier'),
      `K${String(paper)}`,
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
            text('Remark'),
            decimal('Much', 2),
          ],
        };
      return patch.kind === 'declareOpenItemPosting' && chooses
        ? {
            ...patch,
            allowedRoleIds: ['revenue', 'other_income'].map(kindOfAccount),
            lineChoosesAccount: true,
          }
        : patch;
    }),
    ...['From', 'Until'].map((name) => ({
      ...{ kind: 'addField', entity: entity(bill) },
      field: { label: name, type: 'date' },
    })),
  ];
};
/** Every way, on its bill, as an owner puts it together in Customize. */
const gatherTypes = (papers: readonly number[]): readonly unknown[] => [
  {
    ...type('Kite flier', [decimal('Off', 2)]),
    companyOwnership: 'tenantShared',
  },
  type('Kite tariff', [text('Code'), decimal('Price', 4)]),
  type('Kite fee', [
    ...[text('Zone'), decimal('Begins', 2), decimal('Per', 4)],
  ]),
  type('Kite levy', [{ label: 'Grade', type: 'number' }, decimal('Factor', 4)]),
  ...papers.flatMap(billDesign),
  ...WAYS.flatMap((way, n) =>
    papers.includes(paperOf(n + 1)) ? kiteDesign(way, n + 1) : [],
  ),
];
const gatherButtons = (papers: readonly number[]): readonly unknown[] =>
  papers.map((paper) => ({
    ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
    ...{ label: 'Gather kites', source: entity(billOf(paper)) },
    target: {
      kind: 'collect',
      period: {
        from: field(`${billOf(paper)}_from`),
        to: field(`${billOf(paper)}_until`),
      },
      sources: WAYS.flatMap((way, n) =>
        paperOf(n + 1) === paper ? [sourceOf(way, n + 1)] : [],
      ),
    },
  }));
/** All of it. No button takes the moment that an owner adds (the canonical model
 * refuses it, “a capability gap”), only one without a clock, as the slips of the
 * program have: so these are made one of those, which no change of an owner does. */
export const gatherDesign = (papers: readonly number[] = [1, 2, 3]): Row => {
  const design = structuredClone(designOf(gatherTypes(papers)));
  delete design.dateTimeFields;
  return designOf(gatherButtons(papers), design);
};

// ----------------------------------------------------------------- the world

type Values = Readonly<Record<string, string | undefined>>;
/** One record of a source. The tariff is one of those there are; what is undefined
 * stays empty. */
export interface Kite {
  readonly n: number;
  readonly values: Values;
  /** Whose it is; the customer of the bill where nothing is said. */
  readonly of?: 'another' | 'nobody';
  readonly company?: string;
  readonly stage?: 'open' | 'seen';
  readonly archived?: boolean;
}
export interface Source {
  /** Any way that is on the bill that is meant. */
  readonly n: number;
  readonly company?: string;
  readonly bill?: Values;
  /** A customer that is there already, of both companies. */
  readonly flierId?: string;
  /** What the customer gets off. */
  readonly off?: string;
  readonly kites: readonly Kite[];
}
/** What was written down, by its IDs. */
export interface Written {
  readonly n: number;
  readonly company: string;
  readonly paperId: string;
  readonly flierId: string;
  readonly otherId: string;
  readonly kiteIds: readonly string[];
}
type Plain = Readonly<Record<string, unknown>>;
export interface Outcome {
  readonly said: string;
  readonly code: string;
  /** The notes of a press that went through. */
  readonly notes: string;
  readonly counts: readonly [drafted: number, withdrawn: number];
  /** The live lines of the bill, each with what its record is marked with. */
  readonly lines: readonly Plain[];
}
export interface Planned {
  readonly code?: string;
  readonly value?: string;
  readonly plan?: Gathered;
}

export const DAYS: Values = { from: '2026-03-01', until: '2026-03-31' };
export const FULL: Values = {
  ...{ currency: 'CAD', flown_on: '2026-03-09', note: 'A note', zone: 'A' },
  ...{ grade: '1', count: '2.5', long: '2.5', wide: '1.5', price: '3.3335' },
  ...{ parts: '3', heft: '12.5', tariff: 'dear' },
  ended_at: '2026-03-09T17:20:00.000Z',
  ...{ begun_at: '2026-03-09T15:00:00.000Z' },
};
const isMoment = (key: string) => key.endsWith('_at');

export async function paperGatherWorld(at: ConfigWorld, design: Row) {
  const driver = new ConfigDriver(at, design, { can: [] } as never, true);
  const owner = driver.owner();
  const books = booksOf(at);
  const papers = papersOf(at, driver);
  const table = (local: string) =>
    `north_star_module.${physicalNameFor('table', entity(local))}`;
  const over = (relationId: string) =>
    physicalNameFor('column', `${relationId}/target-record-id`);
  const localOf = (entityId: string) => entityId.split('custom_')[1]!;
  const gatherings = [1, 2, 3].map((paper) => {
    const button = (
      design.documentGenerations as unknown as DocumentGenerationDeclaration[]
    ).find((one) => one.sourceEntityId === entity(billOf(paper)))!;
    return { button, gathering: gatheringOf(design, button) };
  });
  const gatheringFor = (n: number) => gatherings[paperOf(n) - 1]!;
  const kindFor = (n: number) =>
    gatheringFor(n).gathering.kinds.find(
      ({ source }) => source.entityId === entity(kiteOf(n)),
    )!;

  /** One press, as a person of this company does it. */
  const invoke = async (
    operationId: string,
    input: Record<string, ImmutableJsonValue>,
    company: string = COMPANY,
  ): Promise<{ said: string; result: Plain }> => {
    const { operationGateway, operationMediation } = at.runtime;
    return owner(async (view) => {
      const asks = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((one) => one.operationId === operationId)?.confirmation;
      const { outcome, capabilityResult } = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          ...{ operationId, input, idempotencyKey: randomUUID() },
          confirmationGrant:
            asks === 'humanRequired'
              ? operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                )
              : null,
        },
        operationMediation.issueInvocation(view, 'UI', company),
      );
      return {
        said: String(outcome),
        result: (capabilityResult ?? {}) as Plain,
      };
    }).catch((error: unknown) => ({
      said: `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
      result: {},
    }));
  };
  const valuesOf = (local: string, values: Values) =>
    Object.fromEntries(
      Object.entries(values).flatMap(([key, value]) =>
        value === undefined || key === 'tariff'
          ? []
          : [[field(`${local}_${key}`), value] as const],
      ),
    );
  const create = async (
    local: string,
    values: Values,
    relations: Record<string, string> = {},
    company: string | null = COMPANY,
  ) => {
    const recordId = randomUUID();
    const { said } = await invoke(
      operation(`${local}_create`),
      {
        ...{ recordId, relations },
        ...(company === null ? {} : { legalEntityId: company }),
        values: valuesOf(local, values),
      },
      company ?? COMPANY,
    );
    assert.equal(said, 'succeeded', `${local} ${JSON.stringify(values)}`);
    return recordId;
  };
  const revisionOf = async (local: string, recordId: string) =>
    Number(
      (
        await at.pool.query<{ r: string }>(
          `SELECT revision::text AS r FROM ${table(local)} WHERE record_id = $1`,
          [recordId],
        )
      ).rows[0]!.r,
    );
  /** An act on a record as it stands now. */
  const act = async (
    local: string,
    does: string,
    recordId: string,
    more: Record<string, ImmutableJsonValue> = {},
    company: string = COMPANY,
  ) =>
    invoke(
      operation(`${local}_${does}`),
      {
        ...{ recordId, expectedRevision: await revisionOf(local, recordId) },
        ...more,
      },
      company,
    );
  const change = async (local: string, recordId: string, values: Values) => {
    const { said } = await act(local, 'update', recordId, {
      patch: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          field(`${local}_${key}`),
          value ?? null,
        ]),
      ),
    });
    return said;
  };

  // -------------------------------------------------- what prices stand there

  const tariffs = new Map<string, string>();
  for (const [name, values] of [
    ['dear', { name: 'Dear', code: 'D-1', price: '7.1249' }],
    ['plain', { name: 'Plain', code: 'Plain', price: '0.005' }],
    ['unsaid', { name: 'Unsaid' }],
  ] as const)
    tariffs.set(name, await create('kite_tariff', values));
  /** Tables of this company; what the other one says is never read. */
  const tablesOf = async (company: string, times = '') => {
    for (const [zone, begins, per] of [
      ['A', '0', '1.25'],
      ['A', '2.5', '1.1'],
      ['A', '10', '0.3333'],
      ['B', '1', '2.005'],
      ['twice', '0', '1'],
      ['twice', '0', '2'],
      ['unsaid', '0', undefined],
      ['begun', '0', '1'],
      ['begun', undefined, '3'],
    ] as const)
      await create(
        'kite_fee',
        { name: 'A fee', zone, begins, per: per && `${times}${per}` },
        {},
        company,
      );
    for (const [grade, factor] of [
      ['1', '1.5'],
      ['2', '0.3333'],
      ['3', '1'],
      ['3', '2'],
      ['4', undefined],
    ] as const)
      await create(
        'kite_levy',
        { name: 'A levy', grade, factor: factor && `${times}${factor}` },
        {},
        company,
      );
    // One that was put away, and would fit better than those that are there.
    const gone = await create(
      'kite_fee',
      { name: 'A fee', zone: 'A', begins: '2.51', per: '77' },
      {},
      company,
    );
    const { said } = await act('kite_fee', 'archive', gone, {}, company);
    assert.equal(said, 'succeeded');
  };
  await tablesOf(COMPANY);

  // ------------------------------------------------------------- write it down

  const write = async (source: Source): Promise<Written> => {
    const { n, company = COMPANY, off = '10' } = source;
    const flier = (name: string) =>
      create('kite_flier', { name, off }, {}, null);
    const flierId = source.flierId ?? (await flier('A flier'));
    const otherId = await flier('Other');
    const one = async (kite: Kite, k: number) => {
      const local = kiteOf(kite.n);
      const of = kite.company ?? company;
      const { counted, money } = WAYS[kite.n - 1]!;
      assert.equal(billOf(kite.n), billOf(n));
      const recordId = await create(
        local,
        {
          name: kiteName(k),
          ...Object.fromEntries(
            Object.entries(kite.values).filter(
              ([key]) =>
                (counted === 'hours' || !isMoment(key)) &&
                (counted === 'typed' || key !== 'count') &&
                (money === 'own' || key !== 'currency'),
            ),
          ),
        },
        {
          ...(kite.of === 'nobody'
            ? {}
            : {
                [relation(`${local}_flier`)]:
                  kite.of === 'another' ? otherId : flierId,
              }),
          ...(kite.values.tariff === undefined || of !== COMPANY
            ? {}
            : {
                [relation(`${local}_tariff`)]: tariffs.get(kite.values.tariff)!,
              }),
        },
        of,
      );
      for (const step of kite.stage === 'open'
        ? []
        : ['land', ...(kite.stage === 'seen' ? ['look'] : [])])
        assert.equal(
          (await act(local, `action_${step}`, recordId, {}, of)).said,
          'succeeded',
        );
      if (kite.archived)
        assert.equal(
          (await act(local, 'archive', recordId, {}, of)).said,
          'succeeded',
        );
      return recordId;
    };
    const kiteIds: string[] = [];
    for (let k = 0; k < source.kites.length; k += 4)
      kiteIds.push(
        ...(await Promise.all(
          source.kites.slice(k, k + 4).map((kite, at) => one(kite, k + at)),
        )),
      );
    const paperId = await bill({ n, company, flierId }, source.bill);
    return { n, company, paperId, flierId, otherId, kiteIds };
  };
  /** One more bill of a customer. */
  const bill = (
    { n, company, flierId }: Pick<Written, 'n' | 'company' | 'flierId'>,
    values: Values = DAYS,
  ) =>
    create(
      billOf(n),
      {
        ...{ name: 'A bill', currency: 'CAD', document_date: '2026-04-30' },
        ...values,
      },
      { [relation(`${billOf(n)}_customer`)]: flierId },
      company,
    );

  // ---------------------------------------------------- read as a person reads

  const linksOf = (entityId: string) =>
    (design.relations as Row[])
      .filter((one) => driver.target(one.sourceEntity) === entityId)
      .map((one) => String(one.relationId));
  /** A page that did not change says the same. */
  const pages = new Map<string, Promise<FoundRecord>>();
  interface Listed {
    readonly id: string;
    readonly company: string | null;
    readonly revision: string;
    readonly archived: boolean;
    readonly led: readonly (string | null)[];
  }
  const page = (local: string, one: Listed): Promise<FoundRecord> => {
    const key = `${local} ${one.id} ${one.revision}`;
    const known =
      pages.get(key) ??
      (async () => ({
        recordId: one.id,
        ...(one.company === null ? {} : { company: one.company }),
        ...{ revision: one.revision, archived: one.archived },
        values: {
          // What was put away is on no page any more.
          ...(one.archived
            ? {}
            : (
                await worldOver(
                  at.runtime,
                  ...(['', '', undefined] as const),
                  one.company ?? COMPANY,
                ).read(`custom_${local}`, one.id)
              ).values),
          ...Object.fromEntries(
            linksOf(entity(local)).map((link, k) => [link, one.led[k]]),
          ),
        },
      }))();
    pages.set(key, known);
    return known;
  };
  const shared = new Set(
    (design.entities as Row[])
      .filter((one) => one.companyOwnership !== 'entityOwned')
      .map((one) => String(one.entityId)),
  );
  const listed = async (local: string, where = 'true', ...values: unknown[]) =>
    (
      await at.pool.query<Listed>(
        `SELECT record_id::text AS id, revision::text, archived_at IS NOT NULL AS archived,
                ${shared.has(entity(local)) ? 'NULL::text' : 'legal_entity_id::text'} AS company,
                ARRAY[${
                  linksOf(entity(local))
                    .map((one) => `${over(one)}::text`)
                    .join(',') || 'NULL'
                }]::text[] AS led
           FROM ${table(local)} WHERE ${where} ORDER BY record_id`,
        values,
      )
    ).rows;
  const found = async (local: string, where?: string, ...values: unknown[]) => {
    const all: FoundRecord[] = [];
    for (const one of await listed(local, where, ...values))
      all.push(await page(local, one));
    return all;
  };
  const marksOf = async (where: string, ...values: unknown[]) =>
    (
      await at.pool.query<{
        line_id: string;
        item_id: string;
        legal_entity_id: string;
        line_revision: string;
        counterparty_id: string;
        currency: string;
        supply_key: string;
        sources: readonly {
          entityId: string;
          recordId: string;
          revision: number;
        }[];
        earned: string;
        consume_once: boolean;
        header_fence: readonly Plain[];
        hold: Plain;
        declaration_digest: string;
        issued: boolean;
      }>(
        `SELECT line_id::text, item_id::text, legal_entity_id::text, line_revision::text,
                counterparty_id::text, currency, supply_key, sources, earned_through::text AS earned,
                consume_once, header_fence, hold, declaration_digest, issued_at IS NOT NULL AS issued
           FROM platform.open_item_supplied_lines WHERE released_at IS NULL AND ${where}`,
        values,
      )
    ).rows;
  /** Which lines hold a record of this type, with their bill, whichever it is. */
  const heldOf = async (entityId: string): Promise<readonly Held[]> => {
    const marks = await marksOf(`sources->0->>'entityId' = $1`, entityId);
    const all: Held[] = [];
    for (const mark of marks) {
      const local = billOf(Number(localOf(entityId).split('_')[1]));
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
          Object.values(paper!.values).includes(
            id(`state.custom_${local}_draft`),
          ),
        there: !line!.archived,
        asWritten: line!.revision === mark.line_revision,
      });
    }
    return all;
  };
  const reading = async (written: Written): Promise<ReadForGathering> => ({
    paper: (
      await found(billOf(written.n), 'record_id = $1', written.paperId)
    )[0]!,
    recordsOf: (entityId) => found(localOf(entityId)),
    heldOf,
    linked: async (relationId, recordId) =>
      (
        await found(
          localOf(
            driver.target(
              (design.relations as Row[]).find(
                (one) => one.relationId === relationId,
              )!.targetEntity,
            ),
          ),
          'record_id = $1',
          recordId,
        )
      )[0]!,
  });
  const planOf = async (written: Written): Promise<Planned> => {
    try {
      return {
        plan: await gatherOnto(
          gatheringFor(written.n).gathering,
          await reading(written),
        ),
      };
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      return { code: error.code, value: error.value };
    }
  };

  // ----------------------------------------------------------- what came of it

  /** IDs are new by nature: each record is called by its place. */
  const placed = <T>(written: Written, value: T): T =>
    JSON.parse(
      [
        [written.paperId, 'the bill'],
        [written.flierId, 'the flier'],
        [written.otherId, 'the other one'],
        ...written.kiteIds.map((one, k) => [one, `kite ${String(k + 1)}`]),
      ].reduce(
        (all, [one, place]) => all.replaceAll(one!, place!),
        JSON.stringify(value),
      ),
    ) as T;
  const byRecord = (all: readonly Plain[]) =>
    [...all].sort((a, b) => (String(a.recordId) < String(b.recordId) ? -1 : 1));
  const linesOf = async (written: Written): Promise<readonly Plain[]> => {
    const local = `${billOf(written.n)}_lines`;
    const { line } = gatheringFor(written.n).gathering;
    const rows = await found(
      local,
      `${over(line.parentId)} = $1 AND archived_at IS NULL`,
      written.paperId,
    );
    const marks = new Map(
      (await marksOf('item_id = $1', written.paperId)).map((one) => [
        one.line_id,
        one,
      ]),
    );
    return byRecord(
      rows.map(({ recordId, values, revision }) => {
        const mark = marks.get(recordId);
        return {
          lineId: recordId,
          lineRevision: revision,
          values: stated(values),
          ...(mark && {
            entityId: mark.sources[0]!.entityId,
            recordId: mark.sources[0]!.recordId,
            mark: {
              ...{ supplyKey: mark.supply_key, company: mark.legal_entity_id },
              ...{ customer: mark.counterparty_id, money: mark.currency },
              revision: String(mark.sources[0]!.revision),
              ...{ earned: mark.earned, once: mark.consume_once },
              holds: {
                fieldId: mark.hold.fieldId,
                states: mark.hold.states,
              },
              kept: mark.header_fence.map(({ key, value }) => ({ key, value })),
              digest: mark.declaration_digest,
            },
          }),
        };
      }),
    );
  };
  const press = async (written: Written): Promise<Outcome> => {
    const { said, result } = await act(
      billOf(written.n),
      'collect_generate',
      written.paperId,
      {},
      written.company,
    );
    return {
      ...{ said, code: said.split(':')[0]! },
      notes: JSON.stringify(result),
      counts: [Number(result.drafted ?? 0), Number(result.withdrawn ?? 0)],
      lines: await linesOf(written),
    };
  };
  /** The lines that a plan says will stand on the bill, those that stay too. */
  const willStand = (
    { lines, stays }: Gathered,
    before: readonly Plain[],
  ): readonly Plain[] =>
    byRecord([
      ...lines.map((one) => ({ ...one, values: stated(one.values) })),
      ...before.filter(({ lineId }) => stays.includes(String(lineId))),
    ]);
  /** Every row of everything that a press reads or writes, by its table. */
  const standing = async (): Promise<Readonly<Record<string, string>>> => {
    const all = [
      ...[1, 2, 3].flatMap((n) => [
        table(billOf(n)),
        table(`${billOf(n)}_lines`),
      ]),
      ...WAYS.map((_way, n) => table(kiteOf(n + 1))),
      'platform.open_item_supplied_lines',
      'platform.trust_domain_events',
      'platform.trust_business_change_documents',
      'platform.ledger_entries',
      'platform.ledger_lines',
    ];
    const { rows } = await at.pool.query<{ name: string; stands: string }>(
      all
        .map(
          (name) =>
            `SELECT '${name}' AS name, count(*) || ' ' || coalesce(sum(hashtextextended(to_jsonb(r)::text, 0)), 0) AS stands FROM ${name} r`,
        )
        .join(' UNION ALL '),
    );
    return Object.fromEntries(rows.map(({ name, stands }) => [name, stands]));
  };
  const entriesOf = async (paperId: string) =>
    (
      await at.pool.query<{
        entry: string;
        kind: string;
        side: string;
        role: string;
        amount: string;
      }>(
        `SELECT x.entry_id::text AS entry, x.entry_kind AS kind, l.side, l.role_id AS role, l.amount::text
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
          WHERE x.record_id = $1 ORDER BY x.entry_number, l.side DESC, l.role_id, l.amount`,
        [paperId],
      )
    ).rows;
  /** One more company of the same owner, with prices of its own. */
  const another = async () => {
    const recordId = randomUUID();
    const { said } = await invoke(id('operation.legal_entity_create'), {
      ...{ recordId, relations: {} },
      values: {
        [id('field.legal_entity_name')]: 'The other company',
        [id('field.legal_entity_code')]: 'OTHER',
        [id('field.legal_entity_is_default')]: false,
        [id('field.legal_entity_status')]: id(
          'option.legal_entity_status_active',
        ),
      },
    });
    assert.equal(said, 'succeeded');
    await tablesOf(recordId, '9');
    return recordId;
  };
  const archive = async (local: string, recordId: string) =>
    (await act(local, 'archive', recordId)).said;
  /** A draft is put away: its lines first, as a person has to, or all at once,
   * as a program does that puts away what it made. */
  const putAway = async (written: Written, byHand: boolean) => {
    const local = billOf(written.n);
    if (byHand) {
      for (const { lineId } of await linesOf(written))
        assert.equal(
          await archive(`${local}_lines`, String(lineId)),
          'succeeded',
        );
      assert.equal(await archive(local, written.paperId), 'succeeded');
      return;
    }
    assert.match(
      await archive(local, written.paperId),
      /^MODULE_ARCHIVE_RESTRICTED/u,
    );
    const { rowCount } = await at.pool.query(
      `UPDATE ${table(local)} SET archived_at = clock_timestamp(), revision = revision + 1 WHERE record_id = $1`,
      [written.paperId],
    );
    assert.equal(rowCount, 1);
  };
  return {
    ...{ act, another, archive, bill, books, change, create, entriesOf },
    ...{ found, gatheringFor, kindFor, linesOf, papers, placed, planOf },
    ...{ linesTable: (n: number) => table(`${billOf(n)}_lines`) },
    ...{ press, putAway, standing, willStand, write },
  };
}

const isNature = (key: string) =>
  key.endsWith('_line_number') || key.includes(':derived_state_field.');
/** What is filled in, in one order, numbers without the zeros at their end. */
const stated = (values: Plain): Plain =>
  Object.fromEntries(
    Object.entries(values)
      .filter(
        ([key, value]) =>
          !isNature(key) &&
          value !== null &&
          value !== undefined &&
          value !== '',
      )
      .map(
        ([key, value]) =>
          [
            key,
            typeof value === 'string' && /^-?\d+\.\d+$/u.test(value)
              ? value.replace(/\.?0+$/u, '')
              : value,
          ] as const,
      )
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );

// ------------------------------------------------ the one held against the other

export type GatherWorld = Awaited<ReturnType<typeof paperGatherWorld>>;
type Lines = Awaited<ReturnType<GatherWorld['linesOf']>>;
/** The rows themselves, without the IDs that are new in each press. */
export const bare = (all: Lines) =>
  all.map((row) => {
    assert.ok(row.lineId && row.lineRevision);
    return unnamed(row);
  });
const unnamed = (row: Lines[number]) =>
  Object.fromEntries(
    Object.entries(row).filter(
      ([key]) => key !== 'lineId' && key !== 'lineRevision',
    ),
  );
export const amountsOf = (all: Lines) =>
  all
    .map(({ values }) =>
      Object.entries(values as Record<string, string>).find(([key]) =>
        key.endsWith('_lines_amount'),
      ),
    )
    .map((one) => Number(one![1]).toFixed(2))
    .sort();

export const sorted = (all: readonly unknown[]) =>
  [...all].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
const isLines = (w: GatherWorld, table: string) =>
  [1, 2, 3].some((n) => w.linesTable(n) === table);

/** Plans and presses, and holds what was planned against every row there is. */
export function gatherProof(w: GatherWorld) {
  const met = { pressed: 0, lines: 0, takenOff: 0, refused: 0 };
  /** Planned, pressed, and the one held against the other. */
  const both = async (written: Written, words = '') => {
    const before = await w.linesOf(written);
    const planned = await w.planOf(written);
    const all = await w.standing();
    const pressed = await w.press(written);
    const now = await w.standing();
    met.pressed++;
    if (!planned.plan) {
      met.refused++;
      assert.equal(pressed.code, planned.code, `${words} ${pressed.said}`);
      assert.deepEqual(now, all, `${words}: something was written`);
      assert.deepEqual(pressed.lines, before, words);
      return { planned, pressed };
    }
    const { lines, takenOff, leftOut } = planned.plan;
    assert.equal(pressed.said, 'succeeded', words);
    assert.deepEqual(
      bare(pressed.lines),
      w.willStand(planned.plan, before).map(unnamed),
      words,
    );
    assert.deepEqual(pressed.counts, [lines.length, takenOff.length], words);
    met.lines += lines.length;
    met.takenOff += takenOff.length;
    // Nothing else is touched: no record, no bill, no entry in the books.
    const may = /_lines|supplied|trust_/u;
    for (const [table, stands] of Object.entries(all))
      if (!may.test(table) && !isLines(w, table))
        assert.equal(now[table], stands, `${words}: ${table}`);
    // What is told of the records that stay off it, and of no others.
    for (const { recordId, why } of leftOut) {
      const k = written.kiteIds.indexOf(recordId);
      if (k < 0) continue;
      const told = ['noDay', 'noMoney', 'noCustomer', 'comesToNothing'];
      assert.equal(
        pressed.notes.includes(kiteName(k)),
        [...told, 'onAnotherDraft'].includes(why),
        `${words}: ${kiteName(k)} ${why}: ${pressed.notes}`,
      );
    }
    return { planned, pressed };
  };
  /** The same source twice: pressed as today, and planned and pressed. */
  const twins = async (source: Source, words: string) => {
    const today = await w.write(source);
    const pressed = await w.press(today);
    const mine = await w.write(source);
    const blocks = await both(mine, words);
    assert.equal(blocks.pressed.code, pressed.code, words);
    assert.deepEqual(
      sorted(w.placed(mine, bare(blocks.pressed.lines))),
      sorted(w.placed(today, bare(pressed.lines))),
      words,
    );
    return { ...blocks, today, mine, asToday: pressed };
  };
  const whyOf = (
    { planned }: Awaited<ReturnType<typeof both>>,
    written: Written,
  ) =>
    Object.fromEntries(
      written.kiteIds.map((one, k) => [
        k + 1,
        planned.plan?.leftOut.find(({ recordId }) => recordId === one)?.why ??
          'billed here',
      ]),
    );

  return { both, met, twins, whyOf };
}
