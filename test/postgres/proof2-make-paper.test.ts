// postgres-suite: postgres-362 (estimate 180 s)
/**
 * PROOF-2, SCENARIOS-MAKE.md 10 and 17: the customer's paper of a job, made
 * from the record by the page's own download, on PostgreSQL. A paper prints
 * what is stored on the job and on its own lines, so the sections and both
 * totals are typed again; what it works out by itself cannot be set up (see
 * `proof2-make-contract`).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  CONTRACT_STEPS,
  DEAL,
  QUOTE_PAPER,
} from '../helpers/proof2-make-contract.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { N, field, relation, type Json } from '../helpers/proof-names.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';

const STEPS = CONTRACT_STEPS.filter(({ name }) =>
  ['Projects', 'A quote on paper'].includes(name),
);

test('the paper of a job', { timeout: 600_000 }, (t) =>
  withEphemeralPostgres(
    'proof2-make-paper',
    async ({ connection: c, pool }) => {
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        compiledApplication: initialOf(composeSteps(STEPS)).compiled,
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'proof2-make-paper',
        documentDemoScanner: true,
      });
      try {
        const world = worldOver(app.runtime, String(c.database));
        const create = async (type: string, values: Json, links: Json = {}) => {
          const recordId = randomUUID();
          const done = await world.invoke(`${type}_create`, {
            recordId,
            ...(type !== 'party' && { legalEntityId: COMPANY }),
            values: Object.fromEntries(
              Object.entries(values).map(([k, v]) => [
                field(`${type}_${k}`),
                v,
              ]),
            ) as never,
            relations: Object.fromEntries(
              Object.entries(links).map(([k, v]) => [
                relation(`${type}_${k}`),
                v,
              ]),
            ) as never,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const customer = await create('party', {
          number: 'C-1',
          name: 'Customer A',
        });
        const job = async (
          name: string,
          total: string,
          rows: readonly (readonly [string, string])[],
        ) => {
          const id = await create(
            DEAL,
            { name, currency: 'CAD', total_on_paper: total },
            { customer },
          );
          const add = (
            [section, price]: readonly [string, string],
            n: number,
          ) =>
            create(
              `${DEAL}_lines`,
              { line_number: String(n), section, price },
              { parent: id },
            );
          for (const [k, row] of rows.entries()) await add(row, k + 1);
          return { id, add };
        };
        const files = (record: string, more: Record<string, string>) => {
          const url = new URL('/documents', app.baseUrl);
          url.search = new URLSearchParams({
            surface: `${N}surface.${DEAL}_detail`,
            record,
            company: COMPANY,
            ...more,
          }).toString();
          return url;
        };
        const make = async (record: string) => {
          const made = await fetch(
            files(record, {
              template: QUOTE_PAPER,
              mode: 'generate',
              retryKey: randomUUID(),
            }),
            { method: 'POST', headers: { origin: app.baseUrl } },
          );
          assert.equal(made.status, 201, await made.clone().text());
          return (await made.json()) as { versionId: string; linkId: string };
        };
        const read = async (
          record: string,
          paper: { versionId: string; linkId: string },
        ) => {
          const printed = await fetch(
            files(record, {
              mode: 'download',
              version: paper.versionId,
              link: paper.linkId,
            }),
          );
          assert.equal(printed.status, 200, await printed.clone().text());
          return documentPdfText(Buffer.from(await printed.arrayBuffer()));
        };
        const total = async (record: string, value: string) => {
          const { revision } = await world.read(DEAL, record);
          const done = await world.invoke(`${DEAL}_update`, {
            recordId: record,
            expectedRevision: revision,
            patch: { [field(`${DEAL}_total_on_paper`)]: value },
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };

        await t.test(
          '10 two sections and their total, and a later paper leaves the first as it was',
          async () => {
            const gate = await job('Gate', '10000', [
              ['North', '8000'],
              ['South', '2000'],
            ]);
            const first = await make(gate.id);
            const text = await read(gate.id, first);
            for (const words of ['North', 'South', '8,000.00', '2,000.00'])
              assert.ok(text.includes(words), `${words}\n${text}`);
            assert.match(text, /10,000\.00/u);
            await gate.add(['Extra', '700'], 3);
            await total(gate.id, '10700');
            const second = await read(gate.id, await make(gate.id));
            assert.match(second, /10,700\.00/u);
            assert.match(second, /Extra/u);
            assert.equal(await read(gate.id, first), text);
          },
        );
        await t.test(
          '17 the paper of an extra, its adjustment and the new total',
          async () => {
            const extra = await job('Extra 2', '11050', [
              ['Agreed', '10000'],
              ['Extra approved before', '700'],
              ['This extra', '380'],
              ['Adjustment', '-30'],
            ]);
            const paper = await make(extra.id);
            const text = await read(extra.id, paper);
            for (const amount of [
              '10,000.00',
              '700.00',
              '380.00',
              '30.00',
              '11,050.00',
            ])
              assert.ok(text.includes(amount), `${amount}\n${text}`);
            // One approved later does not change this paper.
            await extra.add(['Later', '100'], 5);
            await total(extra.id, '11150');
            assert.equal(await read(extra.id, paper), text);
          },
        );
      } finally {
        await app.close();
      }
    },
  ),
);
