// postgres-suite: postgres-703 (estimate 120 s)
/**
 * BATCH-277: LINK-START-1 and PAPER-NAMES-1. A slip that names only its request
 * gets the client of that request by itself, and the paper prints that name; a
 * person without the right to clients gets neither the link nor a name, before
 * the paper is made and on it. The words are test data only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  entity,
  field,
  paper,
  relation,
  SLIP_EDIT,
  SLIP_TYPES,
  via,
} from '../helpers/paper-names-design.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'northstar.app:';
const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const TYPES = [
  parsed({ kind: 'changeSet', patches: SLIP_TYPES }),
  parsed({
    kind: 'declareStartingValue',
    entity: entity('slip'),
    fieldId: relation('slip_client'),
    from: `${relation('slip_request')} ${relation('request_client')}`,
  }),
];
const applied = applyCustomizationPatches(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  TYPES,
  undefined,
  true,
);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const slipPaper = paper(applied.authored, 'slip', {
  ...SLIP_EDIT,
  fields: [
    field('slip_name'),
    via(relation('slip_client'), field('client_name')),
  ],
});

test(
  'BATCH-277: a paper names the record behind a link that filled itself in',
  { timeout: 900_000 },
  async () =>
    withEphemeralPostgres(
      'batch-277-paper-link',
      async ({ connection: c, pool }) => {
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const app = await startComposedApplication({
          compiledApplication: installableRelease([
            ...TYPES,
            parsed(slipPaper),
          ]),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'batch-277-paper-link',
          documentDemoScanner: true,
        });
        try {
          const world = worldOver(app.runtime, String(c.database));
          const add = async (local: string, values: object, links = {}) =>
            (
              await world.create(
                `custom_${local}`,
                values as Record<string, string>,
                links,
              )
            ).recordId;
          const request = (record: string, more: Record<string, string>) => {
            const url = new URL('/documents', app.baseUrl);
            url.search = new URLSearchParams({
              surface: `${NS}surface.custom_slip_detail`,
              record,
              company: COMPANY,
              template: slipPaper.templateId,
              ...more,
            }).toString();
            return fetch(url, {
              method: more.mode === 'generate' ? 'POST' : 'GET',
              headers: {
                origin: app.baseUrl,
                cookie: 'northstar-demo-actor=manager',
              },
            });
          };
          const press = (record: string, without?: string) =>
            request(record, {
              mode: 'generate',
              retryKey: randomUUID(),
              ...(without && { without }),
            });
          const open = async (record: string, made: Response) => {
            assert.equal(made.status, 201, await made.clone().text());
            const kept = (await made.json()) as {
              versionId: string;
              linkId: string;
            };
            return () =>
              request(record, {
                mode: 'download',
                version: kept.versionId,
                link: kept.linkId,
              });
          };
          const printed = async (answer: Response) => {
            assert.equal(answer.status, 200, await answer.clone().text());
            return documentPdfText(Buffer.from(await answer.arrayBuffer()));
          };
          const said = async (slip: string) =>
            (await world.read('custom_slip', slip)).values[
              field('slip_client_comes_from')
            ];

          const farm = await add('client', { name: 'Maple Farm' });
          const asked = await add(
            'request',
            { name: 'Order 7' },
            { client: farm },
          );
          const slip = await add(
            'slip',
            { name: 'Slip 1' },
            { request: asked },
          );
          assert.equal(await said(slip), 'Client of Request');
          const first = await open(slip, await press(slip));
          assert.match(
            await printed(await first()),
            /Client · Name: Maple Farm/u,
          );

          // Without the right to clients.
          const taken = await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
            [`${NS}permission.custom_client_read`],
          );
          assert.ok(taken.rowCount);
          assert.equal((await first()).status, 404, 'the paper made before');
          const question = await press(slip);
          assert.equal(question.status, 409);
          const { message, without } = (await question.json()) as {
            message: string;
            without: string;
          };
          assert.match(message, /may not see: “Client · Name”\./u);
          assert.ok(!message.includes('Maple'), message);
          const bare = await printed(
            await (
              await open(slip, await press(slip, without))
            )(),
          );
          assert.match(bare, /Client · Name: -/u);
          assert.ok(!bare.includes('Maple'), bare);
          // A slip they make themselves: nothing is filled in, and no name told.
          const own = await add('slip', { name: 'Slip 2' }, { request: asked });
          const words = String(await said(own));
          assert.ok(!words.includes('Maple'), words);
          const { rows } = await pool.query<{ n: string }>(
            `SELECT count(*)::text AS n FROM platform.document_versions`,
          );
          assert.equal(rows[0]!.n, '2');
          await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
            [`${NS}permission.custom_client_read`],
          );
          assert.match(
            await printed(await (await open(own, await press(own)))()),
            /Client · Name: -/u,
            'the link was filled in behind their back',
          );
        } finally {
          await app.close();
        }
      },
    ),
);
