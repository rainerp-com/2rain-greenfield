// postgres-suite: postgres-367 (estimate 278 s)
/**
 * COST-LATER-1 on PostgreSQL: a step and a button copied what an item costs,
 * and what a customer agreed to pay, onto other records. Taken off, or gone
 * with an older release, they leave those amounts, and whoever may not read
 * them still does not. A kept paper that prints one opens for who may read it,
 * or by the tick for papers.
 *
 * Kilns, slips and tickets are made up and stand in no runtime code.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  formerValuesOf,
  READ_AT_ONCE_AT_MOST,
} from '../../packages/postgres-provider/src/former-starting-values.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { guardedFieldIds } from '../../packages/runtime/src/agreed-prices.js';
import {
  documentDeadline,
  DocumentRequestError,
} from '../../packages/runtime/src/document-gateway.js';
import {
  SHARED_LIST_QUERY_VERSION,
  SharedListContractError,
} from '../../packages/runtime/src/list-behavior/index.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  COST,
  FEE,
  field,
  KEPT_COST_STEPS,
  KILN,
  MAKES_TICKET,
  OPENS_NOTHING,
  OPENS_SLIP,
  OWN_RATE,
  REPORT,
  SLIP,
  TICKET,
  TICKET_COST,
} from '../helpers/kept-cost-design.js';
import { manyReleasesBefore } from '../helpers/many-releases.js';
import { ARRIVAL } from '../helpers/part-for-record-designs.js';
import { withProofWorld, words } from '../helpers/proof-world.js';
import { PIXEL } from '../helpers/role-papers-design.js';

const N = 'northstar.app:';
const ANA = 'manager';
const BEN = 'buyer';
const NO_COSTS = [`${ARRIVAL}_read`];
const NO_PRICES = ['price_list_read'];
const COST_SAID = /41\.37/u;
const FEE_SAID = /88\.25/u;

test(
  'an amount copied once stays with who may read it, after its step is gone and on a kept paper',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld('kept-cost-later', KEPT_COST_STEPS, async (w) => {
      await w.ship([OPENS_SLIP]);
      const { rows: named } = await w.pool.query<{ name: string }>(
        'SELECT current_database() AS name',
      );
      await w.pool.query(
        `ALTER DATABASE "${named[0]!.name}" SET north_star.isolated_document_demo = 'on'`,
      );
      const { options } = w.pool as unknown as {
        options: { user: string; host: string; port: number; database: string };
      };
      const app = await startComposedApplication({
        databaseUrl: `postgresql://${options.user}@${options.host}:${String(options.port)}/${options.database}`,
        port: 0,
        tenantSlug: 'kept-cost-later',
        documentDemoScanner: true,
      });
      try {
        const { runtime } = app;
        const documents = runtime.documents!;
        const as = <T>(
          actor: string,
          work: (view: RequestRuntimeView) => Promise<T>,
        ) =>
          runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            work,
          );
        const ben = await as(BEN, (view) => Promise.resolve(view));
        const at = {
          tenantId: ben.tenantId,
          environmentId: ben.environmentId,
        };
        const give = await rolesOf(w.pool, at, ben.principalId);
        const lacks = (without: readonly string[]) =>
          give({ company: null, without });
        /** The tick for papers of slips, on the role Ben has now. */
        const tick = (on = true) =>
          w.pool.query(
            on
              ? `INSERT INTO platform.current_policy_permission_grants
                   (tenant_id, environment_id, role_id, permission_id, resource_id)
                 SELECT tenant_id, environment_id, role_id, $4, $5
                   FROM platform.current_policy_memberships
                  WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`
              : `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
                   FROM platform.current_policy_memberships m
                  WHERE (m.tenant_id, m.environment_id, m.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                    AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                    AND (g.permission_id, g.resource_id) = ($4, $5) AND g.revoked_at IS NULL`,
            [
              at.tenantId,
              at.environmentId,
              ben.principalId,
              `${N}permission.document_paper_${SLIP}`,
              `${N}entity.${SLIP}`,
            ],
          );
        const read = async (actor: string, type: string, recordId: string) =>
          (
            await as(actor, (view) =>
              runtime.queryGateway.invoke(view, {
                schemaVersion: 'northstar.semantic-query-request/v1',
                queryId: `${N}query.${type}_get`,
                arguments: {
                  recordId,
                  [`${N}parameter.${type}_get_legal_entity_scope`]: COMPANY,
                },
              } as never),
            )
          ).records[0]!;
        const list = (actor: string, type: string, more: object = {}) =>
          as(actor, (view) =>
            runtime.queryGateway.invoke(view, {
              schemaVersion: 'northstar.semantic-query-request/v1',
              queryId: `${N}query.${type}_list`,
              arguments: {
                [`${N}parameter.${type}_list_legal_entity_scope`]: COMPANY,
                includeArchived: false,
                list: {
                  cursor: null,
                  matchMode: 'substring',
                  pageSize: 25,
                  relationLabels: [],
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  search: '',
                  sort: [],
                  ...more,
                },
              },
            } as never),
          ).then(({ records }) => records);
        const page = async (actor: string, query: Record<string, string>) =>
          words(
            await (
              await fetch(
                `${app.baseUrl}/?${new URLSearchParams(query).toString()}`,
                { headers: { cookie: `northstar-demo-actor=${actor}` } },
              )
            ).text(),
          );

        const item = await w.create('item', {
          sku: 'KLN-7',
          name: 'Kiln 7',
          standard_cost_cad: '41.37',
          base_unit: 'EA',
          description: 'Test kiln',
        });
        const keeper = await w.party('Keeper One');
        await w.press('party_update', {
          ...(await w.onRecord('party', keeper)),
          patch: { [OWN_RATE]: '88.25' },
        });
        const kiln = await w.create(KILN, { name: 'North' }, { item, keeper });
        await w.move(KILN, kiln, 'fire');
        const slip = (await list(ANA, SLIP))[0]!.recordId;
        let ticket: string | null = null;

        /** Whether this person reads each of the three copied amounts. */
        const reads = async (actor: string) => {
          const s = await read(actor, SLIP, slip);
          const shown = (
            { values, withheldFieldIds }: typeof s,
            id: string,
          ) => {
            const there = id in values && values[id] !== null;
            assert.equal(
              withheldFieldIds?.includes(id) ?? false,
              !there,
              `${id} is neither shown nor named as withheld`,
            );
            return there;
          };
          return [
            shown(s, COST),
            shown(s, FEE),
            ticket === null ||
              shown(await read(actor, TICKET, ticket), TICKET_COST),
          ];
        };
        const ALL = [true, true, true];
        const stays = async (what: string) => {
          assert.deepEqual(await reads(ANA), ALL);
          await lacks(NO_COSTS);
          assert.deepEqual(
            await reads(BEN),
            [false, true, ticket === null],
            what,
          );
          await lacks(NO_PRICES);
          assert.deepEqual(await reads(BEN), [true, false, true], what);
        };

        await t.test('while the step is there', () =>
          stays('a live copy tells the amount'),
        );

        // One paper of the slip, and a photo somebody added.
        const target = {
          surfaceId: `${N}surface.${SLIP}_detail`,
          recordId: slip,
          companyId: COMPANY as string,
        };
        const template = (
          await w.pool.query<{ id: string }>(
            `SELECT app->'documentTemplatePointers'->0->>'templateId' AS id
               FROM platform.document_app($1,$2) AS app`,
            [at.tenantId, at.environmentId],
          )
        ).rows[0]!.id;
        const limit = documentDeadline();
        const paper = await as(ANA, (view) =>
          documents.generate!(
            view,
            target,
            template,
            randomUUID(),
            limit.signal,
            limit,
            null,
          ),
        );
        const photo = await as(ANA, (view) =>
          documents.upload(
            view,
            target,
            {
              retryKey: randomUUID(),
              fieldId: null,
              categoryId: null,
              fileName: 'photo.png',
              contentType: 'image/png',
            },
            () => Promise.resolve(PIXEL),
            limit.signal,
            limit,
          ),
        );
        type File = { linkId: string; versionId: string };
        const open = async (actor: string, file: File) => {
          let body = Buffer.alloc(0);
          await as(actor, (view) =>
            documents.read(
              view,
              target,
              file.linkId,
              file.versionId,
              (_, bytes) => {
                body = Buffer.from(bytes);
              },
            ),
          );
          return body;
        };
        const files = async (actor: string) =>
          (await as(actor, (view) => documents.list(view, target)))
            .map(({ versionId }) => versionId)
            .sort();
        const both = [paper.versionId, photo.versionId].sort();
        const said = `“${paper.fileName}” prints an amount you may not see, so it does not open for you. The owner of your company can let your role open it: in Customize, “Staff role”, tick “May make and open papers of records it reads whole”.`;
        const refused = (work: Promise<unknown>, message: string) =>
          assert.rejects(work, (error: unknown) => {
            assert.ok(error instanceof DocumentRequestError, String(error));
            assert.deepEqual([error.status, error.message], [404, message]);
            return true;
          });
        const opens = async (actor: string) => {
          const text = documentPdfText(await open(actor, paper));
          assert.match(text, COST_SAID);
          assert.match(text, FEE_SAID);
        };
        const paperStays = async () => {
          await opens(ANA);
          for (const without of [NO_COSTS, NO_PRICES]) {
            await lacks(without);
            await refused(open(BEN, paper), said);
            // It is still told that the paper is there, and a photo opens.
            assert.deepEqual(await files(BEN), both);
            assert.deepEqual(await open(BEN, photo), PIXEL);
          }
        };

        await t.test(
          'a kept paper opens for who may read what it prints, and no other',
          async () => {
            await paperStays();
            // Everything but one unrelated right: nothing is noticed.
            await lacks([]);
            await opens(BEN);
          },
        );
        await t.test('or by the tick, beside the right to files', async () => {
          await lacks(NO_COSTS);
          await tick();
          await opens(BEN);
          await tick(false);
          await refused(open(BEN, paper), said);
        });
        await t.test('the tick alone opens no such paper', async () => {
          await lacks(NO_COSTS);
          await w.pool.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
               FROM platform.current_policy_memberships m
              WHERE (m.tenant_id, m.environment_id, m.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                AND g.permission_id LIKE 'northstar.documents:%' AND g.revoked_at IS NULL`,
            [at.tenantId, at.environmentId, ben.principalId],
          );
          await tick();
          await assert.rejects(open(BEN, paper), DocumentRequestError);
          assert.deepEqual(await files(BEN), []);
        });

        await t.test('the step is taken off: its copies stay', async () => {
          await w.ship([OPENS_NOTHING]);
          await stays('the step is gone and its copy is shown');
          await paperStays();
        });
        await t.test('so does an amount typed there by hand', async () => {
          const byHand = await w.create(SLIP, { name: 'Hand', cost: '12.34' });
          await lacks(NO_COSTS);
          assert.ok(!(COST in (await read(BEN, SLIP, byHand)).values));
          await lacks([]);
          assert.equal(
            Number((await read(BEN, SLIP, byHand)).values[COST]),
            12.34,
          );
        });
        await t.test(
          'no list, search, sort, page or report tells it',
          async () => {
            assert.equal(
              (await list(ANA, SLIP, { search: '41.37' })).length,
              1,
            );
            const sort = [{ fieldId: COST, direction: 'ascending' }];
            const reportId = await as(ANA, (view) =>
              Promise.resolve(
                (
                  view.projections.surface.payload as unknown as {
                    surfaces: { surfaceId: string; label: string }[];
                  }
                ).surfaces.find(({ label }) => label === REPORT)!.surfaceId,
              ),
            );
            const pages: Record<string, string>[] = [
              {
                surface: target.surfaceId,
                record: slip,
                [`${N}parameter.${SLIP}_get_legal_entity_scope`]: COMPANY,
              },
              {
                surface: `${N}surface.${SLIP}_list`,
                [`${N}parameter.${SLIP}_list_legal_entity_scope`]: COMPANY,
              },
              {
                surface: reportId,
                [`${N}parameter.${SLIP}_list_legal_entity_scope`]: COMPANY,
              },
            ];
            // The total of the report: 41.37 and 12.34 typed by hand.
            const tells = /41\.37|12\.34|53\.71/u;
            for (const one of pages)
              assert.match(await page(ANA, one), tells, one.surface);
            await lacks(NO_COSTS);
            assert.equal(
              (await list(BEN, SLIP, { search: '41.37' })).length,
              0,
            );
            assert.doesNotMatch(JSON.stringify(await list(BEN, SLIP)), tells);
            await assert.rejects(
              list(BEN, SLIP, { sort }),
              SharedListContractError,
            );
            for (const one of pages)
              assert.doesNotMatch(await page(BEN, one), tells, one.surface);
          },
        );
        await t.test(
          'a button that is live copies the cost as well',
          async () => {
            await w.ship([MAKES_TICKET]);
            const button = (
              w.authored().documentGenerations as { operationId: string }[]
            )[0]!.operationId.split(':operation.')[1]!;
            await w.press(button, await w.onRecord(KILN, kiln));
            ticket = (await list(ANA, TICKET))[0]!.recordId;
            await stays('a live copy tells the amount');
          },
        );
        await t.test('Customize says why, and what can be done', async () => {
          const text = words(
            await (
              await fetch(`${w.app.baseUrl}/?customize=`, {
                headers: { cookie: `northstar-demo-actor=${ANA}` },
              })
            ).text(),
          );
          for (const label of ['Cost', 'Fee'])
            assert.match(
              text,
              new RegExp(
                `“${label}” of Slips: the step “Fire” copied an amount into it until [^.]+\\d{4}[^.]*\\. .*? add a new field\\.`,
                'u',
              ),
            );
          // The button is live, so its field needs no such word.
          assert.doesNotMatch(text, /of Tickets: the button/u);
        });

        await t.test(
          'an older release is live again, without the button',
          async () => {
            await w.service.rollback();
            const live = await as(ANA, (view) => Promise.resolve(view));
            assert.equal(
              (
                (
                  live.projections.surface.payload as unknown as {
                    documentGenerations?: unknown[];
                  }
                ).documentGenerations ?? []
              ).length,
              0,
              'the button is still live',
            );
            await stays('an older release shows what the button copied');
            await paperStays();
          },
        );

        await t.test(
          'another customer has none of it, nor has another company of this one its files',
          async () => {
            const live = await as(ANA, (view) => Promise.resolve(view));
            const own = await formerValuesOf(w.pool as never, at, live);
            assert.ok(own.copies.length > 2);
            const other = await formerValuesOf(
              w.pool as never,
              { ...at, tenantId: randomUUID() as never },
              live,
            );
            assert.deepEqual([other.starts, other.copies], [[], []]);
            await give({ company: randomUUID() });
            await assert.rejects(open(BEN, paper), DocumentRequestError);
            await assert.rejects(files(BEN), DocumentRequestError);
          },
        );

        await t.test(
          'hundreds of older releases: withheld until they are read, and nobody waits',
          async () => {
            await lacks(NO_COSTS);
            await manyReleasesBefore(w.pool, at, READ_AT_ONCE_AT_MOST + 5);
            const requests = new pg.Pool({
              host: options.host,
              port: options.port,
              database: options.database,
              user: 'north_star_runtime',
            });
            const loader = new PostgresRequestRuntimeViewService(requests);
            const context = await as(BEN, (view) =>
              Promise.resolve(trustedContextForRequestRuntimeView(view)),
            );
            const first = await loader.load(context);
            const guarded = guardedFieldIds(first as never);
            for (const id of [COST, FEE, TICKET_COST, field(`${KILN}_worth`)])
              assert.ok(guarded.has(id), `${id} is shown before it is known`);
            assert.ok(first.formerUnread?.length);
            let then = first;
            for (let tries = 0; then.formerUnread && tries < 200; tries += 1) {
              await new Promise((next) => setTimeout(next, 100));
              then = await loader.load(context);
            }
            assert.equal(then.formerUnread, undefined, 'they are never read');
            assert.ok(guardedFieldIds(then as never).has(COST));
            await requests.end();
          },
        );
      } finally {
        await app.close();
      }
    }),
);
