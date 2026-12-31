/**
 * OUTSIDE-1, looking further: a shop with a made-up record type, "Zibbets",
 * that has a field of every kind a view can be ordered by, choices to narrow it
 * and texts to search, and with values that do not go out. Test words only.
 */
import type pg from 'pg';

import type { SiteAsked } from '../../apps/api/src/site-pages.js';
import { dateTimeComponentId } from '../../packages/canonical-model/src/date-time-field.js';
import type { Json } from './outside-door-world.js';
import { jobStage, viewIdOf } from './outside-fixture.js';
import {
  CHANGES_OF_LINES,
  JOB_NAME,
  keptIn,
  linesWorld,
  makeLineTables,
  OF_JOB,
} from './outside-lines-world.js';
import {
  JOB,
  makeRecordTables,
  NAME,
  shopWith,
  SIZE,
} from './outside-visitor-world.js';
import { entity, field } from './role-reads-fixture.js';

export const ZIBBET = 'custom_zibbets';
const of = (local: string) => field(`${ZIBBET}_${local}`);
export const Z = {
  name: of('name'),
  note: of('note'),
  count: of('count'),
  weight: of('weight'),
  rent: of('rent'),
  deposit: of('deposit'),
  currency: of('currency'),
  since: of('since'),
  length: of('length'),
  size: of('size'),
  ready: of('ready'),
  shown: of('on_show'),
  secret: of('secret'),
  due: of('due_back'),
} as const;
/** The part of a date with a time that holds the hour of its place. */
export const HOUR = dateTimeComponentId(Z.due, 'civil');
export const sizeOf = (local: string) =>
  `northstar.app:option.${ZIBBET}_size_${local}`;
export const ALL_ZIBBETS = 'Zibbets';
export const PAGE_TITLE = 'All zibbets';
/** Jobs with parts of the machine they name before and between their own. */
export const MIXED = 'Work by turns';
export const ESTIMATE = field(`${JOB}_estimate`);
export const MIXED_LABELS = [
  'Machine · Name',
  'Name',
  'Machine · Size',
  'Estimate',
] as const;
export const mixed = (now: Json, more: Json = {}): Json => ({
  kind: 'declareOutsideView',
  entity: entity(JOB),
  audience: 'everyone',
  title: MIXED,
  stages: [jobStage(now, 'Done')],
  fields: [`${OF_JOB}>${NAME}`, JOB_NAME, `${OF_JOB}>${SIZE}`, ESTIMATE],
  ...more,
});
/** What a view of them can be ordered by, with the kind the reader names. */
export const ORDERED = [
  'name',
  'note',
  'count',
  'weight',
  'rent',
  'deposit',
  'since',
  'length',
  'due',
] as const;
const FIELDS = [...ORDERED, 'size', 'ready'].map(
  (one) => Z[one as keyof typeof Z],
);
/** The view of them; `more`: how people look further. */
export const zibbets = (more: Json = {}): Json => ({
  kind: 'declareOutsideView',
  entity: entity(ZIBBET),
  audience: 'everyone',
  title: ALL_ZIBBETS,
  onlyWhen: Z.shown,
  fields: FIELDS,
  ...more,
});
export const LOOKING = {
  orderBy: Z.name,
  narrowBy: [Z.size, Z.ready],
  search: 'yes',
};
export const CHANGES_OF_MORE: Parameters<typeof shopWith> = [
  ...CHANGES_OF_LINES,
  {
    kind: 'addRecordType',
    label: 'Zibbets',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Note', type: 'text' },
      { label: 'Secret', type: 'text' },
      { label: 'Count', type: 'number' },
      { label: 'Weight', type: 'decimal', scale: 2 },
      {
        label: 'Rent',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
      { label: 'Currency', type: 'currency', required: true },
      {
        label: 'Deposit',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
      { label: 'Since', type: 'date' },
      { label: 'Size', type: 'choice', options: ['Small', 'Large', 'Huge'] },
      { label: 'Ready', type: 'yesNo' },
      { label: 'On show', type: 'yesNo' },
    ],
  },
  {
    kind: 'addField',
    entity: entity(ZIBBET),
    field: { label: 'Length', type: 'quantity', unit: 'm', scale: 1 },
  },
  {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity(ZIBBET) },
    fieldId: Z.due,
    label: 'Due back',
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
  },
  zibbets(LOOKING),
  (now: Json) => mixed(now),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: MIXED,
    parts: [`table ${viewIdOf(now, MIXED)}`],
  }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: PAGE_TITLE,
    parts: [
      `cards ${viewIdOf(now, ALL_ZIBBETS)}`,
      `cards ${viewIdOf(now, 'What we rent')}`,
      `table ${viewIdOf(now, ALL_ZIBBETS)}`,
    ],
  }),
];
export const moreShop = shopWith(...CHANGES_OF_MORE);
export const ZIBBETS = viewIdOf(moreShop.design, ALL_ZIBBETS);
export const MIXED_VIEW = viewIdOf(moreShop.design, MIXED);
export const zibbetTable = keptIn(moreShop).table(ZIBBET);
export const zibbetColumn = (id: string) => keptIn(moreShop).column(ZIBBET, id);
export const makeMoreTables = async (admin: pg.Pool | pg.PoolClient) => {
  await makeLineTables(admin, moreShop);
  await makeRecordTables(admin, [zibbetTable]);
};
/** The design with one view changed, that of the zibbets. */
export const withView = (
  change: (view: Json) => Json,
  view = ZIBBETS,
): Json => {
  const design = structuredClone(moreShop.design);
  design.outsideViews = (design.outsideViews as Json[]).map((one) =>
    one.viewId === view ? change(one) : one,
  );
  return design;
};

export interface MoreSeen {
  readonly records: readonly {
    readonly id: string;
    readonly fields: readonly {
      readonly label: string;
      readonly value?: unknown;
      readonly unit?: string;
      readonly local?: string;
    }[];
  }[];
  readonly more: boolean;
  readonly changed?: true;
}
export async function moreWorld(admin: pg.Pool, connection: pg.PoolConfig) {
  const w = await linesWorld(admin, connection, moreShop);
  const page = async (
    door: string,
    asked: SiteAsked['asked'] | null = null,
    after: string | null = null,
    view = ZIBBETS,
  ) =>
    (
      await w.visitor.query<{ answer: MoreSeen | null }>(
        'SELECT platform.outside_records($1,$2,$3,$4) AS answer',
        [door, view, after, asked],
      )
    ).rows[0]!.answer;
  return {
    ...w,
    zibbetTable: zibbetTable.physicalTableName,
    page,
    zibbet: (values: Json = {}, company = w.west) =>
      w.add(
        ZIBBET,
        { [Z.name]: 'Zib', [Z.shown]: true, [Z.currency]: 'CAD', ...values },
        { company },
      ),
    /** The names of what is shown, in its order. */
    named: async (
      door: string,
      asked: SiteAsked['asked'] | null = null,
      after: string | null = null,
    ) =>
      (await page(door, asked, after))?.records.map(
        ({ fields }) => fields.find(({ label }) => label === 'Name')?.value,
      ) ?? null,
    /** Every page, one after the other. */
    walked: async (door: string, asked: SiteAsked['asked'] | null = null) => {
      const all: MoreSeen['records'][number][] = [];
      for (let after: string | null = null; ;) {
        const seen: MoreSeen | null = await page(door, asked, after);
        all.push(...(seen?.records ?? []));
        if (!seen?.more) return all;
        after = seen.records.at(-1)!.id;
      }
    },
  };
}
export type MoreWorld = Awaited<ReturnType<typeof moreWorld>>;
