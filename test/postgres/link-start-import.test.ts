// postgres-suite: postgres-706 (estimate 70 s)
/**
 * LINK-START-1 on PostgreSQL: an imported row is filled in like any new
 * record. An import names no links, so a blank cell takes the owner's set
 * amount, or stays empty and says why; what a cell holds is a person's.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  customer,
  field,
  importApplication,
  shared,
  taskId,
} from '../helpers/record-import-fixture.js';

const entity = (local: string) => `northstar.app:entity.${local}`;
const rate = { label: 'Rate', type: 'decimal', scale: 2 };
const start = (to: string, from: string, more: object = {}) => ({
  kind: 'declareStartingValue',
  entity: entity(customer),
  fieldId: field(customer, to),
  from: `northstar.app:relation.${customer}_note ${field(shared, from)}`,
  ...more,
});

test('blank cells of an import are filled in, and what a cell holds stays', () =>
  withEphemeralPostgres(
    'link-start-import',
    async ({ connection: c, pool }) => {
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'link-start-import',
        port: 0,
        compiledApplication: importApplication({
          columns: ['rate', 'remark'],
          also: [
            { kind: 'addField', entity: entity(shared), field: rate },
            { kind: 'addField', entity: entity(customer), field: rate },
            {
              kind: 'addField',
              entity: entity(customer),
              field: { label: 'Remark', type: 'text' },
            },
            {
              kind: 'addLink',
              entity: entity(customer),
              target: entity(shared),
              label: 'Note',
              required: false,
            },
            start('rate', 'rate', { otherwiseAmount: '95.00' }),
            start('remark', 'description'),
          ],
        }),
        documentDemoScanner: true,
      });
      try {
        const as = <T>(body: (view: never) => Promise<T>) =>
          app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            body as never,
          ) as Promise<T>;
        const imports = app.runtime.recordImports!;
        const submit = (form: Record<string, string>) =>
          as((view) =>
            imports.submit(
              view,
              taskId(customer),
              COMPANY,
              form,
              app.runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
        const read = (jobId: string) =>
          as((view) => imports.read(view, taskId(customer), COMPANY, jobId));
        const job = await submit({
          importAction: 'upload',
          artifact: Buffer.from(
            'Customer Code,Trading Name,Rate,Remark\r\nI-1,Blank,,\r\nI-2,Given,80,Mine\r\n',
          ).toString('base64'),
        });
        await submit({
          importAction: 'rehearse',
          ...job,
          revision: '1',
          ...Object.fromEntries(
            ['customer_code', 'trading_name', 'rate', 'remark'].map(
              (key, at) => [`column-${String(at + 1)}`, field(customer, key)],
            ),
          ),
        });
        const review = await read(job.jobId);
        assert.ok(
          review.stage === 'review' && review.terms,
          JSON.stringify(review),
        );
        await submit({
          importAction: 'confirm',
          ...Object.fromEntries(
            Object.entries(review.terms).map(([key, value]) => [
              key,
              String(value),
            ]),
          ),
        });
        const saved = await worldOver(app.runtime, String(c.database)).list(
          `northstar.app:query.${customer}_list`,
        );
        assert.deepEqual(
          saved
            .map(({ values }) => [
              values[field(customer, 'customer_code')],
              Number(values[field(customer, 'rate')]),
              values[field(customer, 'rate_comes_from')],
              values[field(customer, 'remark')] ?? null,
              values[field(customer, 'remark_comes_from')],
            ])
            .sort(),
          [
            ['I-1', 95, 'Set amount', null, 'Nothing in “Description of Note”'],
            ['I-2', 80, 'Typed over: Set amount', 'Mine', 'Chosen by a person'],
          ],
        );
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ));
