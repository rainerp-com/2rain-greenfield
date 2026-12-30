/**
 * BOOKS-PROOF-1: the lists of what the assistant did and read, placed as the
 * owner places them in Customize, and read as their pages read them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  TRAIL,
  TRAIL_ACTS_SOURCE,
  TRAIL_READS_SOURCE,
} from '../../packages/canonical-model/src/ai-trail-source.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { applied, incomeReport, withKettles } from './books-ask-design.js';
import { engineGateway } from './engine-press.js';
import type { person } from './books-ask-world.js';
import { type Bag } from './books-ask-world.js';
import type { Json } from './monthly-books-designs.js';
import type { MarksWorld } from './result-marks-world.js';
import { readyList, readSourceView } from './source-lists.js';

export const DID = 'What the assistant did';
export const READ = 'What the assistant read';
const local = (columnId: string) => columnId.split(':column.')[1]!;
/** One row of either list, by the short names of its columns. */
export type Told = Readonly<Record<string, string | null>>;

export async function placed(w: MarksWorld, tenantSlug: string) {
  const { service, close } = await openCustomizeService({
    databaseUrl: w.databaseUrl,
    tenantSlug,
    compiledApplication: w.compiled as never,
  });
  const live = async (patch: unknown) => {
    const drafted = await service.draft(patch as never, 'visualBuilder');
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    await service.approve(drafted.patchId);
    const done = await service.activate(drafted.patchId);
    assert.equal(done.status, 'activated', JSON.stringify(done));
  };
  return { live, close, rollback: () => service.rollback() };
}
export const TRAIL_LISTS = {
  acts: (authored: Json) => readyList(TRAIL_ACTS_SOURCE)(authored),
  reads: (authored: Json) => readyList(TRAIL_READS_SOURCE)(authored),
};

/** The same, there from the start. */
export const withTrail = (authored: Json): Json => {
  const own = withKettles(authored);
  return [incomeReport, TRAIL_LISTS.acts, TRAIL_LISTS.reads].reduce(
    (design, patch) => applied(design, [patch(design)]),
    own,
  );
};

/** The whole application over the same company, its pages with it. */
export const opened = (w: MarksWorld, tenantSlug: string) =>
  startComposedApplication({
    databaseUrl: w.databaseUrl,
    port: 0,
    tenantSlug,
    compiledApplication: w.compiled as never,
  });
export type Opened = Awaited<ReturnType<typeof opened>>;

export function trailReaders(app: Opened['runtime']) {
  const as = <T>(
    actor: string,
    work: (view: RequestRuntimeView) => Promise<T>,
  ) =>
    app.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) => work(view as unknown as RequestRuntimeView),
    );
  const list = async (
    label: string,
    company: string,
    actor = 'manager',
  ): Promise<readonly (Told & { readonly rowId: string })[]> =>
    as(actor, async (view) => {
      const { surfaces } = view.projections.surface.payload as unknown as {
        surfaces: readonly {
          surfaceId: string;
          label?: string;
          title?: string;
        }[];
      };
      const surface = surfaces.find((one) =>
        [one.label, one.title].includes(label),
      );
      assert.ok(surface, `no list “${label}”`);
      const { rows } = await readSourceView(
        app.queryGateway,
        view,
        surface.surfaceId,
        label === DID ? 'All of it' : 'Then and now',
        company,
      );
      return rows.map(({ rowId, values, text }) => ({
        rowId,
        ...Object.fromEntries(
          Object.entries(values).map(([id, value]) => [
            local(id),
            text[id] ?? (value as string | null),
          ]),
        ),
      }));
    });
  /** The part of one record's page. */
  const ofRecord = (
    sourceId: string,
    company: string,
    entityId: string,
    recordId: string,
    actor = 'manager',
  ) =>
    as(actor, async (view) => {
      const found = await app.rowsOfRecord(view, {
        sourceId,
        company,
        entityId,
        recordId,
        most: 50,
      });
      return (
        found &&
        found.rows.map(
          ({ rowId, values }) =>
            ({
              rowId,
              ...Object.fromEntries(
                Object.entries(values).map(([id, value]) => [local(id), value]),
              ),
            }) as Told & { readonly rowId: string },
        )
      );
    });
  /** The button of a row, as it stands on the list of acts. */
  const back = async (company: string, rowId: string, actor = 'manager') => {
    const buttons = engineGateway(app);
    const press = await as(actor, (view) => {
      const { surfaces } = view.projections.surface.payload as unknown as {
        surfaces: readonly {
          surfaceId: string;
          popupActions?: readonly {
            revision: { actionId: string; target: { action?: string } };
          }[];
        }[];
      };
      const [found] = surfaces.flatMap(({ surfaceId, popupActions = [] }) =>
        popupActions.flatMap(({ revision: { actionId, target } }) =>
          target.action === 'takeActBack' ? [{ surfaceId, actionId }] : [],
        ),
      );
      assert.ok(found, 'the button is not on the list');
      return Promise.resolve({
        ...found,
        company,
        recordId: null,
        rowId,
      });
    });
    const key = randomUUID();
    return {
      read: (values: Readonly<Record<string, string>> | null = {}) =>
        as(actor, (view) => buttons.read(view, press, values)),
      yes: (
        seen: { readonly digest: string; readonly proof: string | null },
        values: Readonly<Record<string, string>> = {},
      ) => as(actor, (view) => buttons.agree(view, press, values, seen, key)),
    };
  };
  return { as, list, ofRecord, back };
}

/** What the assistant does when a person said yes to what it showed. */
export async function does(
  session: ReturnType<typeof person>['session'],
  intents: readonly Bag[],
): Promise<Bag> {
  const { content } = await session.call('erp_plan', { intents } as never);
  const { planId } = content as { planId?: string };
  assert.ok(planId, JSON.stringify(content));
  const done = await session.call('erp_execute', {
    planId,
    executionIdempotencyKey: randomUUID(),
  });
  return done.content as Bag;
}
export { incomeReport, TRAIL, withKettles };
