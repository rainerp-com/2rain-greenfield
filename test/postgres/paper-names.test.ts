// postgres-suite: postgres-684 (estimate 150 s)
/**
 * PAPER-NAMES-1 on PostgreSQL: a packing slip says for whom, where to and what
 * is in the box, though its lines hold a quantity and links only; a work order
 * says the machine's serial number and its site. By the page's own requests,
 * with the rights of the person who makes the paper: what they may not see is
 * named before it is made, stays empty, and a kept paper that shows it does
 * not open for them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { sharedRecordPermissionId } from '../../packages/canonical-model/src/role-choices.js';
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryGateway,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  entity,
  field,
  JOB_TYPES,
  paper,
  query,
  SLIP_EDIT,
  SLIP_TYPES,
} from '../helpers/paper-names-design.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'northstar.app:';
const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const TYPES = [SLIP_TYPES, JOB_TYPES].map((patches) =>
  parsed({ kind: 'changeSet', patches }),
);
const applied = applyCustomizationPatches(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  TYPES,
  undefined,
  true,
);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const papers = {
  slip: paper(applied.authored, 'slip'),
  job: paper(applied.authored, 'job'),
  plain: paper(applied.authored, 'slip', {
    ...SLIP_EDIT,
    label: 'Plain slip',
    fields: [field('slip_name')],
    table: {
      ...SLIP_EDIT.table,
      columns: [field('slip_lines_quantity')],
    },
  }),
};

test(
  'a paper prints the names of linked records',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres('paper-names', async ({ connection: c, pool }) => {
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        compiledApplication: installableRelease([
          ...TYPES,
          ...Object.values(papers).map(parsed),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'paper-names',
        documentDemoScanner: true,
      });
      try {
        const world = worldOver(app.runtime, String(c.database));
        const { tenantId, environmentId } = app.runtime.identity;
        const request = async (
          local: string,
          record: string,
          more: Record<string, string>,
          { as = 'manager', company = COMPANY as string } = {},
        ) => {
          const url = new URL('/documents', app.baseUrl);
          url.search = new URLSearchParams({
            surface: `${NS}surface.custom_${local}_detail`,
            record,
            company,
            ...more,
          }).toString();
          return fetch(url, {
            method: more.mode === 'generate' ? 'POST' : 'GET',
            headers: {
              origin: app.baseUrl,
              cookie: `northstar-demo-actor=${as}`,
            },
          });
        };
        type Who = Parameters<typeof request>[3];
        const press = (
          local: string,
          record: string,
          template: string,
          who?: Who,
          without?: string,
        ) =>
          request(
            local,
            record,
            {
              template,
              mode: 'generate',
              retryKey: randomUUID(),
              ...(without && { without }),
            },
            who,
          );
        const made = async (...args: Parameters<typeof press>) => {
          const [local, record, template, who] = args;
          const response = await press(...args);
          assert.equal(response.status, 201, await response.clone().text());
          const kept = (await response.json()) as {
            versionId: string;
            linkId: string;
            fileName: string;
          };
          const open = (as: Who = who) =>
            request(
              local,
              record,
              {
                template,
                mode: 'download',
                version: kept.versionId,
                link: kept.linkId,
              },
              as,
            );
          const bytes = async () => {
            const answer = await open();
            assert.equal(answer.status, 200, await answer.clone().text());
            return Buffer.from(await answer.arrayBuffer());
          };
          return { ...kept, open, bytes, text: documentPdfText(await bytes()) };
        };
        const inOrder = (text: string, words: readonly string[]) => {
          let from = 0;
          for (const word of words) {
            const at = text.indexOf(word, from);
            assert.ok(at >= 0, `${word} after ${String(from)} in:\n${text}`);
            from = at + word.length;
          }
        };
        /** A record of a type that all companies share. */
        const item = async (name: string, number: string) => {
          const recordId = randomUUID();
          const done = await world.invoke('item_create', {
            recordId,
            values: {
              [`${NS}field.item_name`]: name,
              [`${NS}field.item_sku`]: number,
              [`${NS}field.item_base_unit`]: 'EA',
              [`${NS}field.item_standard_cost_cad`]: '17.25',
            },
            relations: {},
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const add = async (
          ...args: Parameters<typeof world.create>
        ): Promise<string> =>
          (await world.create(`custom_${args[0]}`, args[1], args[2])).recordId;
        const rename = async (
          local: string,
          recordId: string,
          values: Record<string, string>,
        ) => {
          const { revision } = await world.read(`custom_${local}`, recordId);
          const done = await world.invoke(`custom_${local}_update`, {
            recordId,
            expectedRevision: revision,
            patch: Object.fromEntries(
              Object.entries(values).map(([name, value]) => [
                field(`${local}_${name}`),
                value,
              ]),
            ),
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };

        const filter = await item('Filter 10 inch', 'F-10');
        const belt = await item('Belt', 'B-2');
        const farm = await add('client', {
          name: 'Maple Farm',
          address: '12 Hill Road',
          hourly_pay: '31.5',
        });
        const order = await add(
          'request',
          { name: 'Order 7' },
          { client: farm },
        );
        const askedLine = await add(
          'request_lines',
          { line_number: '1', quantity: '6' },
          { parent: order, part: filter },
        );
        const slip = await add(
          'slip',
          { name: 'Slip 1' },
          { client: farm, request: order },
        );
        await add(
          'slip_lines',
          { line_number: '1', quantity: '3' },
          { parent: slip, part: filter, asked_line: askedLine },
        );
        let first: Awaited<ReturnType<typeof made>>;
        let original: Buffer;

        await t.test(
          'the slip says for whom, where to and what is in the box: 3 of 6',
          async () => {
            first = await made('slip', slip, papers.slip.templateId);
            original = await first.bytes();
            inOrder(first.text, [
              'Name: Slip 1',
              'Client · Name: Maple Farm',
              'Client · Address: 12 Hill Road',
              'Request · Name: Order 7',
              'Request · Client · Name: Maple Farm',
              'In the box',
              '3',
              'Filter 10 inch',
              'F-10',
              'F-10',
            ]);
            const box = first.text.slice(first.text.indexOf('In the box'));
            assert.ok(!/(^|\D)6(\D|$)/u.test(box), box);
            for (const hidden of ['17.25', '31.5'])
              assert.ok(!first.text.includes(hidden), hidden);
          },
        );

        await t.test(
          'the work order says the machine’s serial number and its site',
          async () => {
            const site = await add('site', {
              name: 'North barn',
              address: '4 Mill Lane',
            });
            const machine = await add(
              'machine',
              { name: 'Loader 7', serial_number: 'SN-4471' },
              { site },
            );
            const job = await add('job', { name: 'Job 9' }, { machine });
            const use = await add(
              'use',
              { name: 'Belts', quantity: '2' },
              { job, part: belt },
            );
            await add(
              'use_lines',
              { line_number: '1', quantity: '1' },
              { parent: use, part: filter },
            );
            const { text } = await made('job', job, papers.job.templateId);
            inOrder(text, [
              'Machine · Name: Loader 7',
              'Machine · Serial number: SN-4471',
              'Machine · Site · Name: North barn',
              'Machine · Site · Address: 4 Mill Lane',
              'Parts used',
              '2',
              'Belt',
              '1',
              'F-10',
            ]);
          },
        );

        await t.test(
          'a link that names nobody leaves its place empty',
          async () => {
            const bare = await add('slip', { name: 'Slip 2' });
            await add(
              'slip_lines',
              { line_number: '1', quantity: '4' },
              { parent: bare },
            );
            const { text, fileName } = await made(
              'slip',
              bare,
              papers.slip.templateId,
            );
            inOrder(text, [
              'Client · Name: -',
              'Request · Client · Name: -',
              'In the box',
              '4',
              '-',
            ]);
            assert.ok(!fileName.includes('left out'), fileName);
          },
        );

        await t.test(
          'renamed later, the made paper keeps its bytes and a new one says the new name',
          async () => {
            await rename('client', farm, { name: 'Maple Farm East' });
            assert.ok((await first.bytes()).equals(original));
            const second = await made('slip', slip, papers.slip.templateId);
            inOrder(second.text, [
              'Client · Name: Maple Farm East',
              'Request · Client · Name: Maple Farm East',
            ]);
            await rename('client', farm, { name: 'Maple Farm' });
          },
        );

        await t.test(
          'a record archived, as a merge leaves it, is still who the link names',
          async () => {
            // A page refuses to archive what a live record names; a merge does
            // it, and leaves the names of older records as they were.
            const archive = async (at: string) => {
              for (const [type, record] of [
                [entity('client'), farm],
                [`${NS}entity.item`, filter],
              ] as const)
                assert.equal(
                  (
                    await pool.query(
                      `UPDATE north_star_module.${physicalNameFor('table', type)} SET archived_at=${at} WHERE record_id=$1`,
                      [record],
                    )
                  ).rowCount,
                  1,
                );
            };
            await archive('clock_timestamp()');
            try {
              const later = await made('slip', slip, papers.slip.templateId);
              inOrder(later.text, [
                'Client · Name: Maple Farm',
                'Client · Address: 12 Hill Road',
                'Filter 10 inch',
                'F-10',
              ]);
              assert.ok((await first.bytes()).equals(original));
            } finally {
              await archive('NULL');
            }
          },
        );

        const withdraw = async (permission: string) => {
          const taken = await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
            [permission],
          );
          assert.ok(taken.rowCount, permission);
          return () =>
            pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
              [permission],
            );
        };

        await t.test(
          'without the right to clients the places are named, stay empty, and the older paper is closed',
          async (one) => {
            const back = await withdraw(`${NS}permission.custom_client_read`);
            one.after(back);
            const count = async () =>
              (
                await pool.query<{ n: string }>(
                  'SELECT count(*) AS n FROM platform.document_versions',
                )
              ).rows[0]!.n;
            const before = await count();
            const response = await press('slip', slip, papers.slip.templateId);
            const question = (await response.json()) as {
              message: string;
              without: string;
            };
            assert.equal(response.status, 409, question.message);
            assert.match(
              question.message,
              /^This paper leaves out what you may not see: “Client · Name”, “Client · Address”, “Request · Client · Name”\. Nothing was made\./u,
            );
            assert.ok(!question.message.includes('Maple'), question.message);
            assert.equal(await count(), before, 'made before the yes');
            const without = await made(
              'slip',
              slip,
              papers.slip.templateId,
              undefined,
              question.without,
            );
            inOrder(without.text, [
              'Client · Name: -',
              'Client · Address: -',
              'Request · Name: Order 7',
              'Request · Client · Name: -',
              '3',
              'Filter 10 inch',
            ]);
            assert.match(without.fileName, /parts left out/u);
            const closed = await first.open();
            assert.equal(closed.status, 404);
            assert.match(
              ((await closed.json()) as { message: string }).message,
              /shows something you may not see/u,
            );
            await back();
            assert.ok((await first.bytes()).equals(original));
          },
        );

        await t.test(
          'a field kept from the person closes the older paper that shows it',
          async (one) => {
            const hides = one.mock.method(
              app.runtime.queryGateway,
              'previewWithheldFields',
              () => Promise.resolve(new Set([field('client_address')])),
            );
            const closed = await first.open();
            hides.mock.restore();
            assert.equal(closed.status, 404, 'a paper with a withheld field');
            assert.equal((await first.open()).status, 200);
          },
        );

        await t.test(
          'the database refuses a paper that hides what it leaves out',
          async () => {
            const { rows } = await pool.query<{ source: unknown }>(
              'SELECT generated_source AS source FROM platform.document_versions WHERE version_id=$1',
              [first.versionId],
            );
            const source = rows[0]!.source as Record<string, unknown> & {
              linkedNames: Record<string, unknown>[];
            };
            const places = (changed: unknown, at: string, block: number) =>
              pool.query<{ ok: boolean }>(
                'SELECT platform.document_names_place($1,$2,$3,$4,$5) AS ok',
                [
                  changed,
                  at,
                  query('slip_get'),
                  papers.slip.layout[block],
                  String(block),
                ],
              );
            const ok = async (changed: unknown, block = 2) =>
              (await places(changed, 'header', block)).rows[0]!.ok;
            assert.equal(await ok(source), true);
            assert.equal(await ok(source, 5), true, 'two links');
            assert.equal(await ok({ ...source, linkedNames: [] }), false);
            assert.equal(
              await ok({
                ...source,
                linkedNames: source.linkedNames.map((one) => ({
                  ...one,
                  fields: [],
                })),
              }),
              false,
              'a field nobody would ask for',
            );
            assert.equal(
              await ok(
                {
                  ...source,
                  linkedNames: source.linkedNames.filter(
                    ({ path }) => (path as string[]).length === 2,
                  ),
                },
                5,
              ),
              false,
              'the record between',
            );
          },
        );

        await t.test('two companies: each reads its own records', async () => {
          const otherId: string = randomUUID();
          const done = await world.invoke('legal_entity_create', {
            recordId: otherId,
            values: {
              [`${NS}field.legal_entity_code`]: 'EAST',
              [`${NS}field.legal_entity_name`]: 'East company',
              [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
              [`${NS}field.legal_entity_is_default`]: false,
            },
            relations: {},
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          const east = worldOver(
            app.runtime,
            String(c.database),
            '',
            'paper-names',
            otherId,
          );
          const theirs = await east.create('custom_client', {
            name: 'Birch Mill',
            address: '9 Quay',
          });
          const theirSlip = await east.create(
            'custom_slip',
            { name: 'Slip E' },
            { client: theirs.recordId },
          );
          const { text } = await made(
            'slip',
            theirSlip.recordId,
            papers.slip.templateId,
            { company: otherId },
          );
          inOrder(text, ['Client · Name: Birch Mill', '9 Quay']);
          // A slip of one company naming the other's client is no slip.
          await assert.rejects(
            world.create(
              'custom_slip',
              { name: 'Crossed' },
              { client: theirs.recordId },
            ),
          );
          // Asked for by its ID, in the wrong company, it is not there.
          const asks = (company: string) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: query('client_list'),
                  arguments: {
                    includeArchived: true,
                    [`${NS}parameter.custom_client_list_legal_entity_scope`]:
                      company,
                    list: {
                      schemaVersion: SHARED_LIST_QUERY_VERSION,
                      cursor: null,
                      pageSize: 2,
                      search: '',
                      matchMode: 'prefix',
                      sort: [],
                      relationLabels: [],
                      recordIds: [theirs.recordId, farm],
                    },
                  },
                }),
            );
          const ids = async (company: string) =>
            (await asks(company)).records.map(({ recordId }) => recordId);
          assert.deepEqual(await ids(COMPANY), [farm]);
          assert.deepEqual(await ids(otherId), [theirs.recordId]);
        });

        await t.test(
          'two hundred lines with two hundred parts are read in a few reads',
          async () => {
            const job = await add('job', { name: 'Overhaul' });
            const parts = await Promise.all(
              [0, 1, 2, 3].map(async (lane) => {
                const own: string[] = [];
                for (let n = lane; n < 200; n += 4)
                  own[n] = await item(`Bolt ${String(n)}`, `BOLT-${String(n)}`);
                return own;
              }),
            );
            await Promise.all(
              [0, 1, 2, 3].map(async (lane) => {
                for (let n = lane; n < 100; n += 4) {
                  const use = await add(
                    'use',
                    { name: `Use ${String(n)}`, quantity: '1' },
                    { job, part: belt },
                  );
                  for (const half of [0, 1])
                    await add(
                      'use_lines',
                      { line_number: String(half + 1), quantity: '1' },
                      {
                        parent: use,
                        part: parts[(n * 2 + half) % 4]![n * 2 + half]!,
                      },
                    );
                }
              }),
            );
            const reads = new Map<string, number>();
            const { invoke } = SemanticQueryGateway.prototype;
            SemanticQueryGateway.prototype.invoke = function (view, ask, more) {
              const { queryId, arguments: args } = ask as {
                queryId: string;
                arguments: { list?: { recordIds?: unknown } };
              };
              if (args.list?.recordIds)
                reads.set(queryId, (reads.get(queryId) ?? 0) + 1);
              return invoke.call(this, view, ask, more);
            };
            let text: string;
            const from = performance.now();
            try {
              const response = await press('job', job, papers.job.templateId);
              assert.equal(response.status, 201, await response.clone().text());
              const seconds = (performance.now() - from) / 1000;
              t.diagnostic(`200 lines: ${seconds.toFixed(1)} s`);
              assert.ok(seconds < 20, `${seconds.toFixed(1)} s`);
              const { versionId } = (await response.json()) as {
                versionId: string;
              };
              const { rows } = await pool.query<{ bytes: Buffer }>(
                `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                   USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`,
                [versionId],
              );
              text = documentPdfText(rows[0]!.bytes);
            } finally {
              SemanticQueryGateway.prototype.invoke = invoke;
            }
            for (let n = 0; n < 200; n++)
              assert.ok(
                new RegExp(`BOLT-${String(n)}(?!\\d)`, 'u').test(text),
                `BOLT-${String(n)}`,
              );
            t.diagnostic(JSON.stringify([...reads]));
            // The links of 200 lines, their 200 parts, and the one belt.
            assert.equal(reads.get(query('use_lines_list')), 2);
            assert.equal(reads.get(`${NS}query.item_list`), 3);
            assert.ok([...reads.values()].reduce((a, b) => a + b, 0) <= 7);
          },
        );

        await t.test(
          'a role of one company prints a shared part only by the tick that shows names',
          async (one) => {
            const buyer = await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              (view) => view.principalId,
            );
            const at = [tenantId, environmentId, buyer];
            const { rows } = await pool.query<{ role: string }>(
              `UPDATE platform.current_policy_memberships SET legal_entity_id=$4
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL
                RETURNING role_id::text AS role`,
              [...at, COMPANY],
            );
            assert.ok(rows.length);
            const roles = rows.map(({ role }) => role);
            // Every paper carries the company's name: a right of its own.
            await pool.query(
              `WITH made AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
                 VALUES($1,$2,gen_random_uuid(),'demo-company-names') RETURNING role_id),
               given AS (INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT $1,$2,role_id,'northstar.app:permission.legal_entity_read','northstar.app:entity.legal_entity' FROM made)
               INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
                 SELECT $1,$2,gen_random_uuid(),$3,role_id FROM made`,
              at,
            );
            const response = await press('slip', slip, papers.slip.templateId, {
              as: 'buyer',
            });
            const question = (await response.json()) as { message: string };
            assert.equal(response.status, 409, question.message);
            assert.match(
              question.message,
              /may not see: “Part · Item name” in “In the box”, “Part · SKU” in “In the box”, “Asked line · Part · SKU” in “In the box”\./u,
            );
            assert.equal((await first.open({ as: 'buyer' })).status, 404);
            const database = async () =>
              (
                await pool.query<{ ok: boolean }>(
                  `WITH who AS MATERIALIZED (SELECT set_config('north_star.tenant_id',$1,true) AS t, set_config('north_star.environment_id',$2,true) AS e,
                      set_config('north_star.principal_id',$3,true) AS p)
                   SELECT platform.document_names_right(platform.document_app(who.t::uuid,who.e::uuid,NULL),'northstar.app:query.item_list',$4) AS ok
                     FROM who WHERE who.p IS NOT NULL`,
                  [...at, COMPANY],
                )
              ).rows[0]!.ok;
            assert.equal(
              await database(),
              false,
              'the database for a right held in one company',
            );
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,id,$4,$5 FROM unnest($3::uuid[]) id`,
              [
                tenantId,
                environmentId,
                roles,
                SHARED_NAMES_PERMISSION_ID,
                SHARED_NAMES_RESOURCE_ID,
              ],
            );
            one.after(() =>
              pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1',
                [SHARED_NAMES_PERMISSION_ID],
              ),
            );
            const named = await made('slip', slip, papers.slip.templateId, {
              as: 'buyer',
            });
            assert.equal(await database(), true, 'with the mark for names');
            inOrder(named.text, ['3', 'Filter 10 inch', 'F-10', 'F-10']);
            assert.equal((await first.open({ as: 'buyer' })).status, 200);
          },
        );

        const buyerId = () =>
          app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=buyer' } },
            (view) => view.principalId,
          );
        const asked = async (...args: Parameters<typeof press>) => {
          const response = await press(...args);
          const answer = (await response.json()) as {
            message: string;
            without: string;
          };
          return { status: response.status, ...answer };
        };
        await t.test(
          'a tick of the role that shows items serves too, without the right to read them',
          async (one) => {
            const at = [tenantId, environmentId, await buyerId()];
            const roles = (
              await pool.query<{ role: string }>(
                `SELECT role_id::text AS role FROM platform.current_policy_memberships
                  WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NOT NULL AND revoked_at IS NULL`,
                at,
              )
            ).rows.map(({ role }) => role);
            const taken = (when: string) =>
              pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=${when} WHERE role_id=ANY($1::uuid[]) AND permission_id=$2`,
                [roles, `${NS}permission.item_read`],
              );
            assert.ok((await taken('clock_timestamp()')).rowCount);
            one.after(() => taken('NULL'));
            const mark = sharedRecordPermissionId(`${NS}entity.item`)!;
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,id,$4,$5 FROM unnest($3::uuid[]) id`,
              [tenantId, environmentId, roles, mark, `${NS}entity.item`],
            );
            const { text } = await made('slip', slip, papers.slip.templateId, {
              as: 'buyer',
            });
            inOrder(text, ['3', 'Filter 10 inch', 'F-10', 'F-10']);
            assert.equal((await first.open({ as: 'buyer' })).status, 200);
            await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1',
              [mark],
            );
            assert.equal((await first.open({ as: 'buyer' })).status, 404);
          },
        );

        await t.test(
          'the record between may not be read: what stands behind it is not told',
          async (one) => {
            const back = await withdraw(`${NS}permission.custom_request_read`);
            one.after(back);
            const question = await asked('slip', slip, papers.slip.templateId);
            assert.equal(question.status, 409, question.message);
            assert.match(
              question.message,
              /may not see: “Request · Name”, “Request · Client · Name”/u,
            );
            // Another right goes before the second press: it is asked anew.
            const items = await withdraw(`${NS}permission.item_read`);
            one.after(items);
            const second = await press(
              'slip',
              slip,
              papers.slip.templateId,
              undefined,
              question.without,
            );
            assert.equal(second.status, 409, 'a yes to a shorter list');
          },
        );

        await t.test(
          'a letter the paper cannot show is named by its place',
          async () => {
            const client = await add('client', { name: 'Łukasz' });
            const record = await add('slip', { name: 'Slip L' }, { client });
            const refused = await asked('slip', record, papers.slip.templateId);
            assert.equal(refused.status, 422);
            assert.equal(
              refused.message,
              '“Client · Name” holds the character “Ł”, which the printed document cannot show. Nothing was made.',
            );
            await rename('client', client, { name: 'Lukas' });
            await add(
              'slip_lines',
              { line_number: '1', quantity: '1' },
              { parent: record, part: await item('Ωμέγα', 'O-1') },
            );
            const again = await asked('slip', record, papers.slip.templateId);
            assert.equal(again.status, 422);
            assert.match(
              again.message,
              /^“Part · Item name” in “In the box”, line 1, holds the character “Ω”/u,
            );
          },
        );

        await t.test(
          'an old paper opens after the list of linked records was taken away',
          async () => {
            const { rows } = await pool.query<{ ok: boolean[] }>(
              `WITH who AS MATERIALIZED (SELECT set_config('north_star.tenant_id',$1,true) AS t, set_config('north_star.environment_id',$2,true) AS e,
                  set_config('north_star.principal_id',$3,true) AS p),
                kept AS MATERIALIZED (SELECT platform.document_app(who.t::uuid,who.e::uuid,v.release_id) AS made, one FROM who,
                  platform.document_versions v, jsonb_array_elements(v.generated_source->'linkedNames') one
                  WHERE who.p IS NOT NULL AND v.version_id=$4 AND one->>'queryId'=$5 LIMIT 1),
                gone AS (SELECT made, one, jsonb_set(made,'{queries}',(SELECT jsonb_agg(q) FROM jsonb_array_elements(made->'queries') q
                  WHERE q->>'queryId'<>$5)) AS today FROM kept)
              SELECT ARRAY[platform.document_names_allowed(today,made,one,$6,false),
                platform.document_names_allowed(today,made,one,$6,true),
                platform.document_names_allowed(today,made || jsonb_build_object('roleReads',jsonb_build_array(jsonb_build_object('entityId',one->'entityId'))),one,$6,false),
                platform.document_names_allowed(made,made,one,$6,true),
                platform.document_names_allowed(made,made,jsonb_set(one,'{companyId}',to_jsonb($1::text)),$6,false)] AS ok FROM gone`,
              [
                tenantId,
                environmentId,
                await app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) => view.principalId,
                ),
                first.versionId,
                query('client_list'),
                COMPANY,
              ],
            );
            assert.deepEqual(
              rows[0]!.ok,
              // Opened later, yes; made anew, no; not where some role saw only a
              // part of those records, which nothing tells apart any more; made
              // with the list, yes; a record of another company, never.
              [true, false, false, true, false],
              'who opens a paper by the design it was made with',
            );
          },
        );

        await t.test(
          'two hundred lines of its own are printed, three hundred and one are refused',
          async () => {
            const record = await add('slip', { name: 'Slip 200' });
            const lines = (from: number, to: number) =>
              Promise.all(
                [0, 1, 2, 3].map(async (lane) => {
                  for (let n = from + lane; n < to; n += 4)
                    await add(
                      'slip_lines',
                      { line_number: String(n + 1), quantity: String(n + 1) },
                      { parent: record, part: n % 2 ? belt : filter },
                    );
                }),
              );
            await lines(0, 200);
            const whole = await made('slip', record, papers.slip.templateId);
            const box = whole.text.slice(whole.text.indexOf('In the box'));
            assert.equal(box.split('B-2').length - 1, 100);
            assert.equal(box.split('Filter 10 inch').length - 1, 100);
            for (const n of [1, 100, 101, 200])
              assert.match(box, new RegExp(`(^|\\D)${String(n)}(\\D|$)`, 'u'));
            await lines(200, 301);
            const refused = await asked('slip', record, papers.slip.templateId);
            assert.equal(refused.status, 422);
            assert.match(
              refused.message,
              /has 301 lines and a paper prints at most 300/u,
            );
          },
        );

        await t.test(
          'a paper without the new choice is stored as before',
          async () => {
            const sheet = await made('slip', slip, papers.plain.templateId);
            const { rows } = await pool.query<{ keys: string[] }>(
              `SELECT array(SELECT jsonb_object_keys(generated_source) ORDER BY 1) AS keys
               FROM platform.document_versions WHERE version_id=$1`,
              [sheet.versionId],
            );
            assert.ok(!rows[0]!.keys.includes('linkedNames'));
            assert.ok(!rows[0]!.keys.includes('leftOut'));
          },
        );
      } finally {
        await app.close();
      }
    }),
);
