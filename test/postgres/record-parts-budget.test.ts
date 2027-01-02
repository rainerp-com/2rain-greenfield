// postgres-suite: postgres-700 (estimate 120 s)
/**
 * RECORD-PARTS-1: a page with everything the system knows placed on it by its
 * company makes no more work in the database than the page did before anybody
 * arranged it. What only the page itself offers (its own facts, its lines) is
 * read already and costs nothing; rows of another type are one list more, in
 * the page's own snapshot. Nothing of the design is walked for a part. A list
 * the platform keeps of everything (what the assistant did, on whatever types
 * there are) reads by itself: a few questions for each such list, however many
 * types the company has.
 */
// First: the designs below read the application as soon as they are loaded.
import '../helpers/use-books-design.js';

import assert from 'node:assert/strict';
import test from 'node:test';

import { PART_STATE_WORDS } from '../../packages/canonical-model/src/record-parts.js';
import { AI_TRAIL_PROVIDER } from '../../packages/canonical-model/src/ai-trail-source.js';
import { STOCK_USED_SOURCE } from '../../packages/canonical-model/src/stock-source-ids.js';
import {
  customizationTargets,
  layoutCommand,
  type LayoutTarget,
} from '../../packages/customization/src/index.js';
import { parseServerTiming } from '../../packages/postgres-provider/src/request-work-meter.js';
import {
  changed,
  JOB,
  ns,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const PAGE = `${ns}surface.${JOB}_detail`;

test(
  'a page with every part placed causes no more database work than before',
  { timeout: 600_000 },
  async () => {
    const design = changed(withOrderingFor(), {
      kind: 'declareChangeHistory',
      entity: `${ns}entity.${JOB}`,
      show: true,
    });
    await withEphemeralPostgres(
      'record-parts-budget',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          design,
          undefined,
          'record-parts-budget',
          connection,
          pool,
        );
        try {
          const hose = await w.item('HOSE');
          const job = await w.job('Job 21', [[hose, '5']]);
          await w.order('Order 77', [
            { item: hose, quantity: '4', for: job.lines[0]! },
          ]);
          const target = `${w.origin}/?${new URLSearchParams({
            surface: PAGE,
            record: job.recordId,
            [`${ns}parameter.${JOB}_get_legal_entity_scope`]: w.scope[2]!,
          }).toString()}`;
          /** The third load, warm. */
          const loaded = async () => {
            let response: Response | undefined;
            let html = '';
            for (let load = 0; load < 3; load += 1) {
              response = await fetch(target, {
                headers: { cookie: 'northstar-demo-actor=manager' },
              });
              html = await response.text();
              assert.equal(response.status, 200);
            }
            const counts = parseServerTiming(
              response!.headers.get('server-timing'),
            );
            assert.ok(counts);
            return { html, counts };
          };
          const sourcesOn = (html: string) =>
            [...html.matchAll(/data-known="([^"]+)"/gu)].map(([, id]) => id!);

          const before = await loaded();
          assert.ok(sourcesOn(before.html).length >= 2);

          const pageOf = (authored: typeof design) =>
            customizationTargets(authored as never).layouts!.find(
              ({ body }) => body.surfaceId === PAGE && body.mode === 'detail',
            )! as LayoutTarget;
          const page = pageOf(design);
          const placed = (sources: LayoutTarget['known']) =>
            sources!.sources.map(({ sourceId, columns, form, formOnly }) => ({
              source: sourceId,
              // What is no table, as the talk with the AI (PAGES-1), in its own form.
              show: formOnly === true ? form! : ('table' as const),
              columns: columns
                .slice(0, 16)
                .map(({ columnId }) => ({ columnId })),
            }));
          const engines = {
            ...page.known!,
            sources: page.known!.sources.filter(
              ({ sourceId }) => !sourceId.startsWith('page:linked/'),
            ),
          };
          assert.ok(engines.sources.length >= 5, 'too few to be a proof');
          // What the assistant did and read: a part for every type there is. And
          // the goods used on a record, which a company places itself: a list too.
          const keptOfAll = ({ sourceId }: { readonly sourceId: string }) =>
            sourceId.startsWith(`${AI_TRAIL_PROVIDER}:`) ||
            sourceId === STOCK_USED_SOURCE;
          const lists = engines.sources.filter(keptOfAll);
          assert.ok(lists.length > 0 && lists.length < engines.sources.length);
          const noMoreThan = (
            after: Awaited<ReturnType<typeof loaded>>,
            more: Partial<Record<keyof typeof after.counts, number>> = {},
          ) => {
            for (const count of [
              'transactions',
              'statements',
              'authorization',
              'repeats',
            ] as const)
              assert.ok(
                after.counts[count] <=
                  before.counts[count] + (more[count] ?? 0),
                `${count}: ${String(after.counts[count])} with every part placed, ${String(before.counts[count])} before`,
              );
          };

          // One part holds at most 24 things: what there is stands in two.
          const known = placed({
            ...engines,
            sources: engines.sources.filter((one) => !keptOfAll(one)),
          });
          const add = (of: typeof design, label: string, from: number) =>
            layoutCommand(pageOf(of), {
              action: 'addPart',
              part: { label, entries: known.slice(from, from + 24) },
            });
          assert.ok(known.length <= 48);
          const first = add(design, 'Everything', 0);
          await w.publish(first);
          const one = changed(design, first);
          const second = add(one, 'Everything else', 24);
          await w.publish(second);
          const both = changed(one, second);
          const after = await loaded();
          assert.match(after.html, /<h2>Everything<\/h2>/u);
          assert.ok(
            sourcesOn(after.html).includes('page:facts') &&
              sourcesOn(after.html).some((id) => id.startsWith('page:lines/')),
          );
          noMoreThan(after);

          await w.publish(
            layoutCommand(pageOf(both), {
              action: 'addPart',
              part: {
                label: 'Kept of everything',
                entries: placed({ ...engines, sources: lists }),
              },
            }),
          );
          const withLists = await loaded();
          // Nothing was done here yet, so the part has nothing to say and is not
          // drawn. That it was read is seen by the work; one that was refused or
          // not read would say so, and prove nothing.
          assert.ok(withLists.counts.transactions > after.counts.transactions);
          for (const state of Object.values(PART_STATE_WORDS)) {
            const said = (html: string) => html.split(state).length - 1;
            assert.equal(said(withLists.html), said(after.html), state);
          }
          noMoreThan(withLists, {
            transactions: 6 * lists.length,
            statements: 50 * lists.length,
            authorization: 6 * lists.length,
            repeats: 10 * lists.length,
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
