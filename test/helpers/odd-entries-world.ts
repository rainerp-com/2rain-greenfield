/**
 * EXPLAIN-1: types a test makes up, without any money: casks filled by growers,
 * by litres, and a type on which "it is right" is written down. No code names
 * one of them. Beside them the books of the small company of BOOKS-ASK-1.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  ODD,
  ODD_SOURCE,
} from '../../packages/canonical-model/src/odd-source.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { applied } from './books-ask-design.js';
import type { Opened } from './books-proof-world.js';
import { engineGateway } from './engine-press.js';
import type { Json } from './monthly-books-designs.js';
import type { MarksWorld } from './result-marks-world.js';
import { readyList, readSourceView } from './source-lists.js';

const NS = 'northstar.app';
export const GROWER = `${NS}:entity.custom_grower`;
export const CASK = `${NS}:entity.custom_cask`;
export const CASKS = `${NS}:source.records_of_custom_cask_list`;
export const CHECKED = `${NS}:entity.custom_checked_entry`;
export const cask = (local: string) => `${NS}:field.custom_cask_${local}`;
export const checked = (local: string) =>
  `${NS}:field.custom_checked_entry_${local}`;
export const CASK_GROWER = `${NS}:relation.custom_cask_grower`;
/** What the cask's grower is called, as a column of the list of casks. */
export const GROWER_NAME = `${NS}:linked.relation.custom_cask_grower.to.field.custom_grower_name`;

/** What the company adds before any rule: its types, and a cask's grower. */
export const CASK_TYPES = [
  {
    kind: 'addRecordType',
    label: 'Grower',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Cask',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Cellar', type: 'choice', options: ['Upper', 'Lower'] },
      { label: 'Filled on', type: 'date' },
      { label: 'Sealed on', type: 'date' },
      { label: 'Litres', type: 'quantity', scale: 2, unit: 'l' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Checked entry',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Mark', type: 'text', required: true, unique: 'company' },
      { label: 'Reason', type: 'text' },
    ],
  },
] as const;
export const GROWER_LINK = {
  kind: 'addLink',
  label: 'Grower',
  entity: CASK,
  target: GROWER,
} as const;
export const withCasks = (authored: Json): Json =>
  applied(applied(authored, CASK_TYPES), [GROWER_LINK]);

export const RIGHT = { right: checked('mark'), why: checked('reason') };
const over = (label: string, more: object) => ({
  kind: 'declareOddRule',
  source: CASKS,
  label,
  day: cask('filled_on'),
  figure: cask('litres'),
  ...RIGHT,
  ...more,
});
export const CASK_RULES = {
  twice: over('Filled twice', {
    how: 'twice',
    by: [GROWER_NAME, cask('cellar')],
    days: '1',
  }),
  together: over('A new cellar', {
    how: 'together',
    first: GROWER_NAME,
    second: cask('cellar'),
    least: '3',
  }),
  side: over('Less than nothing', { how: 'side', must: 'above' }),
  round: over('Round casks', { how: 'round', round: ['100 from 500'] }),
  month: over('Sealed in another month', {
    how: 'month',
    other: cask('sealed_on'),
  }),
};
export const oddList = readyList(ODD_SOURCE);
const short = (columnId: string) =>
  Object.entries(ODD).find(([, id]) => id === columnId)?.[0] ?? columnId;
export type OddRow = Readonly<
  Partial<Record<keyof typeof ODD, string | null>>
> & {
  readonly rowId: string;
};

export function oddReaders(app: Opened['runtime']) {
  const as = <T>(
    actor: string,
    work: (view: RequestRuntimeView) => Promise<T>,
  ) =>
    app.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) => work(view as unknown as RequestRuntimeView),
    );
  const surfaceOf = (view: RequestRuntimeView) => {
    const { surfaces } = view.projections.surface.payload as unknown as {
      surfaces: readonly {
        surfaceId: string;
        label?: string;
        title?: string;
        popupActions?: readonly {
          revision: { actionId: string; target: { action?: string } };
        }[];
      }[];
    };
    return surfaces.find((one) =>
      [one.label, one.title].includes('Odd entries'),
    );
  };
  /** A view of the list, as its page reads it; null: the person has no list. */
  const list = (
    company: string,
    view = 'Worth a look',
    actor = 'manager',
  ): Promise<{
    rows: OddRow[];
    partly: boolean;
    unread: readonly string[];
    counts: readonly number[];
  }> =>
    as(actor, async (runtime) => {
      const surface = surfaceOf(runtime);
      assert.ok(surface, 'no list “Odd entries”');
      const read = await readSourceView(
        app.queryGateway,
        runtime,
        surface.surfaceId,
        view,
        company,
      );
      return {
        rows: read.rows.map(
          ({ rowId, values, text }) =>
            ({
              rowId,
              ...Object.fromEntries(
                Object.entries(values).map(([id, value]) => [
                  short(id),
                  text[id] ?? (value as string | null),
                ]),
              ),
            }) as OddRow,
        ),
        partly: read.partly,
        unread: read.unread,
        counts: read.counts,
      };
    });
  /** The button beside a row. */
  const right = async (company: string, rowId: string, actor = 'manager') => {
    const buttons = engineGateway(app);
    const press = await as(actor, (view) => {
      const surface = surfaceOf(view);
      const found = surface?.popupActions?.find(
        ({ revision }) => revision.target.action === 'sayRight',
      );
      assert.ok(surface && found, 'the button is not on the list');
      return Promise.resolve({
        surfaceId: surface.surfaceId,
        actionId: found.revision.actionId,
        company,
        recordId: null,
        rowId,
      });
    });
    return {
      read: (values: Readonly<Record<string, string>> = {}) =>
        as(actor, (view) => buttons.read(view, press, values)),
      yes: (
        seen: { readonly digest: string; readonly proof: string | null },
        values: Readonly<Record<string, string>> = {},
      ) =>
        as(actor, (view) =>
          buttons.agree(view, press, values, seen, randomUUID()),
        ),
    };
  };
  return { as, list, right };
}

const local = (id: string) => id.split(/:(?:entity|field)\./u)[1]!;
/** One record of a type of the company, made as its form makes it. */
export async function made(
  w: Pick<MarksWorld, 'world'>,
  company: string,
  entityId: string,
  values: Readonly<Record<string, string | null>>,
  relations: Readonly<Record<string, string>> = {},
): Promise<string> {
  const recordId = randomUUID();
  const done = await w.world.invoke(`${local(entityId)}_create`, {
    recordId,
    legalEntityId: company,
    values: Object.fromEntries(
      Object.entries(values).flatMap(([id, value]) =>
        value === null ? [] : [[id, value]],
      ),
    ),
    relations,
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  return recordId;
}
