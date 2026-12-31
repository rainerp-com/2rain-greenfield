// postgres-suite: postgres-685 (estimate 120 s)
/**
 * RECORD-PARTS-1: a page with everything the system knows placed on it by its
 * company makes no more work in the database than the page did before anybody
 * arranged it. What only the page itself offers (its own facts, its lines) is
 * read already and costs nothing; rows of another type are one list more, in
 * the page's own snapshot. Nothing of the design is walked for a part.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AI_TRAIL_PROVIDER } from '../../packages/canonical-model/src/ai-trail-source.js';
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

          const pageOf = (authored: unknown) =>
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
          // The two lists of what the assistant did and read ask the right to each
          // record type by itself, in a transaction each: they have a budget of
          // their own below (BATCH-298, an open finding), and nothing else has.
          const entries = placed(engines);
          const ofTrail = entries.filter(({ source }) =>
            source.startsWith(`${AI_TRAIL_PROVIDER}:`),
          );
          assert.equal(ofTrail.length, 2);
          const first = layoutCommand(page, {
            action: 'addPart',
            part: {
              label: 'Everything',
              entries: entries.filter((one) => !ofTrail.includes(one)),
            },
          });
          await w.publish(first);
          const after = await loaded();
          assert.match(after.html, /<h2>Everything<\/h2>/u);
          assert.ok(
            sourcesOn(after.html).includes('page:facts') &&
              sourcesOn(after.html).some((id) => id.startsWith('page:lines/')),
          );
          for (const count of [
            'transactions',
            'statements',
            'authorization',
            'repeats',
          ] as const)
            assert.ok(
              after.counts[count] <= before.counts[count],
              `${count}: ${String(after.counts[count])} with every part placed, ${String(before.counts[count])} before`,
            );
          await w.publish(
            layoutCommand(pageOf(changed(design, first)), {
              action: 'addPart',
              part: { label: 'The assistant', entries: ofTrail },
            }),
          );
          const withTrail = await loaded();
          const types = (
            design as { entities: { lifecycle?: string }[] }
          ).entities.filter(({ lifecycle }) => lifecycle !== 'retired').length;
          const more =
            withTrail.counts.transactions - before.counts.transactions;
          // Once for each type, a list; never once for each record. Nothing was
          // done to this job yet, so the part is asked and has nothing to show.
          assert.ok(
            more > 0 && more <= ofTrail.length * (types + 5),
            `${String(more)} transactions more for ${String(types)} types`,
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
