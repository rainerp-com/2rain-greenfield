/**
 * LINES-AT-ONCE-1: a kite festival, which no line of the program names. Its
 * kites and its stalls are two kinds of lines; the price of a kite starts from
 * its maker's own, its amount is worked out, and the festival adds them up.
 * Everything in it was made as Customize makes it. Invented names only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import type { RecordWithLinesRequest } from '../../packages/runtime/src/record-with-lines.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { authoredWith, baseAuthored, NS } from './change-history-fixture.js';
import { withHistoryWorld, type Actor } from './change-history-world.js';
import { rentalApplication } from './line-totals-fixture.js';

export const FESTIVAL = `${NS}:entity.custom_kite_festival`;
/** The first kind of lines is always called so; the second by its label. */
export const KITES = `${FESTIVAL}_lines`;
export const STALLS = `${FESTIVAL}_stalls`;
export const MAKER = `${NS}:entity.custom_kite_maker`;
export const of = (entity: string, kind: 'field' | 'relation', name: string) =>
  `${entity.replace(':entity.', `:${kind}.`)}_${name}`;
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});

export const festivalTypes = (): Record<string, unknown>[] => [
  type('Kite maker', [
    { label: 'Name', type: 'text', required: true },
    { label: 'Code', type: 'text', unique: 'company' },
    { label: 'Usual price', ...cad },
    { label: 'Most pieces', type: 'decimal', scale: 2 },
  ]),
  type('Kite festival', [
    { label: 'Name', type: 'text', required: true },
    { label: 'Held on', type: 'date' },
  ]),
  {
    kind: 'addLineTable',
    entity: FESTIVAL,
    label: 'Kites',
    fields: [
      { label: 'Description', type: 'text' },
      { label: 'Pieces', type: 'decimal', scale: 2, required: true },
      { label: 'Price', ...cad },
      { label: 'Amount', ...cad },
      { label: 'Bags', type: 'number' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: FESTIVAL,
    label: 'Stalls',
    fields: [
      { label: 'Description', type: 'text', required: true },
      { label: 'Metres', type: 'decimal', scale: 1 },
    ],
  },
  {
    kind: 'addLink',
    entity: KITES,
    label: 'Maker',
    target: MAKER,
    required: false,
  },
  {
    kind: 'declareStartingValue',
    entity: KITES,
    fieldId: of(KITES, 'field', 'price'),
    from: `${of(KITES, 'relation', 'maker')} ${of(MAKER, 'field', 'usual_price')}`,
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: KITES,
    value: {
      kind: 'derived',
      fieldId: of(KITES, 'field', 'amount'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: of(KITES, 'field', 'pieces') },
        right: { kind: 'field', fieldId: of(KITES, 'field', 'price') },
      },
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: FESTIVAL,
    value: {
      kind: 'total',
      label: 'Total',
      relationId: of(KITES, 'relation', 'parent'),
      operator: 'sum',
      aggregandFieldId: of(KITES, 'field', 'amount'),
    },
  },
];

const v = 'v6';
/** The company's own rule: no kite line has more pieces than its maker makes. */
export const mostPieces = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: 'northstar.app:rule.custom_kite_most_pieces',
    targetId: KITES,
    boundOperationIds: ['create', 'update'].map(
      (does) => `${KITES.replace(':entity.', ':operation.')}_${does}`,
    ),
    trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
    absence: { schemaVersion: v, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'The maker does not make so many.',
    fieldAnchors: [of(KITES, 'field', 'pieces')],
    predicate: {
      schemaVersion: v,
      kind: 'comparison',
      operator: 'lessThanOrEqual',
      left: {
        schemaVersion: v,
        kind: 'field',
        fieldId: of(KITES, 'field', 'pieces'),
        select: 'value',
      },
      right: {
        schemaVersion: v,
        kind: 'path',
        relationIds: [of(KITES, 'relation', 'maker')],
        fieldId: of(MAKER, 'field', 'most_pieces'),
      },
    },
  },
};
/** The company's own program: ten pieces to a bag. */
export const bagsProgram = () => ({
  kind: 'saveLogicBlock',
  block: {
    logicBlockId: 'kite-bags',
    label: 'Bags of kites',
    description: 'How many bags the pieces of a line need.',
    inputs: [{ key: 'pieces', label: 'Pieces', type: 'integer' }],
    outputs: [{ key: 'bags', label: 'Bags', type: 'integer' }],
    body: 'return { bags: Math.ceil(input.pieces / 1000) };',
    examples: [
      {
        label: 'A few',
        input: { pieces: 100 },
        output: { bags: 1 },
      },
    ],
    uses: [
      {
        entityId: KITES,
        inputs: [
          {
            port: 'pieces',
            fieldId: of(KITES, 'field', 'pieces'),
            decimals: 2,
          },
        ],
        sets: [
          { port: 'bags', fieldId: of(KITES, 'field', 'bags'), when: 'always' },
        ],
        guards: [],
      },
    ],
  },
});

export const KEEPER = `${NS}:entity.custom_kite_keeper`;
/** The host of a festival has a usual keeper, and so has a maker of kites: the
 * festival, each kite and each stall start with it. And a time on the clock of the place. */
export const keepers = (): Record<string, unknown>[] => {
  const link = (
    entity: string,
    target: string,
    label: string,
    required = false,
  ) => ({
    kind: 'addLink',
    entity,
    target,
    label,
    required,
  });
  const starts = (entity: string, from: string) => ({
    kind: 'declareStartingValue',
    entity,
    fieldId: of(entity, 'relation', 'keeper'),
    from: `${of(entity, 'relation', from)} ${of(MAKER, 'relation', 'usual_keeper')}`,
  });
  return [
    type('Kite keeper', [{ label: 'Name', type: 'text', required: true }]),
    link(MAKER, KEEPER, 'Usual keeper'),
    link(FESTIVAL, MAKER, 'Host'),
    link(FESTIVAL, KEEPER, 'Keeper'),
    link(KITES, KEEPER, 'Keeper'),
    starts(FESTIVAL, 'host'),
    starts(KITES, 'maker'),
    // A stall cannot stand without one.
    link(STALLS, MAKER, 'Host'),
    link(STALLS, KEEPER, 'Keeper', true),
    starts(STALLS, 'host'),
    {
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: { kind: 'tenantRecordType', recordTypeId: FESTIVAL },
      fieldId: of(FESTIVAL, 'field', 'opens'),
      label: 'Opens',
      required: false,
      zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    },
  ];
};

export function festivalRelease(more: Record<string, unknown>[] = []) {
  const authored = authoredWith([...festivalTypes(), ...more]);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

type World = Parameters<Parameters<typeof withHistoryWorld>[0]>[0];
export type FestivalWorld = World & ReturnType<typeof festivalOf>;
export const withFestival = (
  run: (w: FestivalWorld) => Promise<void>,
  release = festivalRelease(),
  formFill?: Parameters<typeof withHistoryWorld>[2],
) =>
  withHistoryWorld((w) => run({ ...w, ...festivalOf(w) }), release, formFill);

/** Twenty kites and ten stalls: 1.00 of the first, 2.00 of the second, … */
export const kites = (count = 20) =>
  Array.from({ length: count }, (_, i) => ({
    values: {
      [of(KITES, 'field', 'description')]: `Kite ${String(i + 1)}`,
      [of(KITES, 'field', 'pieces')]: String(i + 1),
      [of(KITES, 'field', 'price')]: '10.00',
    },
    links: {} as Record<string, string>,
  }));
export const stalls = (count = 10) =>
  Array.from({ length: count }, (_, i) => ({
    values: {
      [of(STALLS, 'field', 'description')]: `Stall ${String(i + 1)}`,
      [of(STALLS, 'field', 'metres')]: '2.5',
    },
  }));

export function festivalOf(w: {
  readonly f: Pick<World['f'], 'app' | 'scope' | 'pool' | 'invoke'>;
}) {
  const { runtime } = w.f.app;
  const as = <T>(
    actor: Actor,
    read: Parameters<typeof runtime.entry.run<T>>[1],
  ) =>
    runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      read,
    );
  const ask = (
    more: Partial<RecordWithLinesRequest> = {},
  ): RecordWithLinesRequest => ({
    entityId: FESTIVAL,
    company: w.f.scope,
    key: randomUUID(),
    channel: 'UI',
    values: { [of(FESTIVAL, 'field', 'name')]: 'Harbour kites' },
    lines: [
      { entityId: KITES, rows: kites() },
      { entityId: STALLS, rows: stalls() },
    ],
    ...more,
  });
  const look = (request: RecordWithLinesRequest, actor: Actor = 'manager') =>
    as(actor, (view) => runtime.recordWithLines.look(view, request));
  const make = (
    request: RecordWithLinesRequest,
    seen: string,
    actor: Actor = 'manager',
  ) => as(actor, (view) => runtime.recordWithLines.make(view, request, seen));
  /** How many rows of each type stand in the database, whoever asks. */
  const count = async (entityId: string) =>
    Number(
      (
        await w.f.pool.query(
          `SELECT count(*) AS n FROM platform.trust_business_change_documents
            WHERE record_type = $1 AND revision = 1 AND invocation_outcome = 'SUCCEEDED'`,
          [entityId],
        )
      ).rows[0].n,
    );
  const all = async () => [
    await count(FESTIVAL),
    await count(KITES),
    await count(STALLS),
  ];
  /** Since the first question: the release's own proof left rows of history. */
  let first: number[] | undefined;
  const counts = async () => {
    const now = await all();
    first ??= now;
    return now.map((n, i) => n - first![i]!);
  };
  /** What the table of a type holds that is not archived. */
  const live = async (entityId: string) => {
    const { tenantId, environmentId } = w.f.app.runtime.identity;
    const { rows } = await w.f.pool.query<Record<string, unknown>>(
      `SELECT * FROM north_star_module.${physicalNameFor('table', entityId)}
        WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
      [tenantId, environmentId],
    );
    return rows;
  };
  /** A second server on the same database, with a queue of its own. */
  const secondHost = async (release: unknown = festivalRelease()) => {
    const { user, host, port, database } = w.f.pool.options;
    const other = await openComposedApplicationRuntime({
      compiledApplication: release,
      databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
      tenantSlug: 'order-entry',
    });
    const as = <T>(read: Parameters<typeof other.entry.run<T>>[1]) =>
      other.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        read,
      );
    return {
      look: (request: RecordWithLinesRequest) =>
        as((view) => other.recordWithLines.look(view, request)),
      make: (request: RecordWithLinesRequest, seen: string) =>
        as((view) => other.recordWithLines.make(view, request, seen)),
      close: () => other.close(),
    };
  };
  const secondCompany = async () => {
    const recordId = randomUUID();
    const made = await w.f.invoke('legal_entity_create', {
      recordId,
      relations: {},
      values: {
        [`${NS}:field.legal_entity_name`]: 'Second company',
        [`${NS}:field.legal_entity_code`]: 'SECOND',
        [`${NS}:field.legal_entity_is_default`]: false,
        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      },
    });
    assert.equal(made.outcome, 'succeeded');
    return recordId;
  };
  return { as, ask, look, make, counts, live, secondCompany, secondHost };
}
