// postgres-suite: postgres-820 (estimate 200 s)
/**
 * ENTRY-SPEED-1: opening a list proves the company by one record of it, not by
 * all. Who may open what is judged against the way it was before: the whole
 * list read to its end, for every list and page a design has, and for each kind
 * of person. The types are test words (kilns, glazes) that no code knows. No
 * time is asked, only what PostgreSQL read by its own account.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  readCompiledSurfaceManifest,
  type CompiledSurfaceDefinition,
} from '../../apps/web/src/surface-contract.js';
import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import {
  resolveWorkspaceEntry,
  workspaceList,
} from '../../apps/web/src/workspace-entry.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SemanticQueryPolicyDeniedError } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  figureListsRelease,
  fillFigureLists,
  FIRING,
  GLAZE,
  KILN,
  KILNS,
  listAsker,
  tableOf,
} from '../helpers/figure-lists-world.js';
import { field, hide, relation } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';
import { writableColumns } from '../helpers/unit-stock-world.js';

const RECORDS = 1_000;
const N = 'northstar.app:';
const GLAZES = `${N}surface.${GLAZE}_list`;

interface PlanNode {
  readonly 'Relation Name'?: string;
  readonly 'Actual Rows': number;
  readonly 'Actual Loops': number;
  readonly 'Rows Removed by Filter'?: number;
  readonly 'Shared Hit Blocks'?: number;
  readonly 'Shared Read Blocks'?: number;
  readonly Plans?: readonly PlanNode[];
}
/** What a statement took of a table: rows, thrown away ones with them, and
 * pages; and the most that any step of it handled. */
function took(node: PlanNode, table: string) {
  const own = node['Relation Name'] === table;
  const loops = node['Actual Loops'];
  const all = {
    rows: own
      ? loops * (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0))
      : 0,
    pages: own
      ? (node['Shared Hit Blocks'] ?? 0) + (node['Shared Read Blocks'] ?? 0)
      : 0,
    most: loops * node['Actual Rows'],
  };
  for (const part of node.Plans ?? []) {
    const { rows, pages, most } = took(part, table);
    all.rows += rows;
    all.pages += pages;
    all.most = Math.max(all.most, most);
  }
  return all;
}

/** Every statement over one table, while something listens. In place before the
 * application is, which keeps the way to ask it finds. */
let heard: { table: string; took: ReturnType<typeof took>[] } | null = null;
const prototype = pg.Client.prototype as unknown as {
  query: (...of: unknown[]) => unknown;
};
const asked = prototype.query;
prototype.query = function (this: unknown, ...of: unknown[]) {
  const [given, values] = of;
  const config = given as { readonly text?: string; readonly values?: unknown };
  const text = typeof given === 'string' ? given : config?.text;
  const into = heard;
  if (
    into === null ||
    !text?.includes(into.table) ||
    !/^\s*(?:SELECT|WITH)\b/u.test(text) ||
    typeof of.at(-1) === 'function'
  )
    return asked.apply(this, of);
  return (async () => {
    const { rows } = (await asked.call(
      this,
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${text}`,
      values ?? config.values,
    )) as { rows: { 'QUERY PLAN': { Plan: PlanNode }[] }[] };
    into.took.push(took(rows[0]!['QUERY PLAN'][0]!.Plan, into.table));
    return asked.apply(this, of);
  })();
};
async function watched<T>(table: string, run: () => Promise<T>) {
  const listening = { table, took: [] };
  heard = listening;
  try {
    return {
      answer: await run(),
      took: listening.took as (typeof heard)['took'],
    };
  } finally {
    heard = null;
  }
}

test(
  'ENTRY-SPEED-1: a company is opened by one record, for whom it was before',
  { timeout: 900_000 },
  async (t) => {
    const w = await roleReadsWorldOf(
      'entry-speed',
      figureListsRelease(hide(GLAZE, field(`${GLAZE}_nickname`))),
    );
    const gateway = w.world.runtime.queryGateway;
    const { rows: pointers } = await w.admin.query<{
      plan: StorageTargetPayloadV1;
    }>(
      `SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
       FROM platform.active_release_pointers WHERE tenant_id = $1`,
      [w.tenant],
    );
    const storage = pointers[0]!.plan;
    const kiln = tableOf(storage, KILN);
    const surfaces = await w.run(w.ana.actor, async (view) =>
      readCompiledSurfaceManifest(view).surfaces.filter(
        ({ lifecycle, workspace }) =>
          lifecycle === 'active' && workspace?.entry,
      ),
    );
    const surfaceOf = (id: string) => {
      const found = surfaces.find(({ surfaceId }) => surfaceId === id);
      assert.ok(found, `no page ${id}`);
      return found;
    };
    // One of each: the same question asked for another page says nothing more.
    const kinds = [
      ...new Map(
        surfaces.map((one) => [
          JSON.stringify([
            one.workspace!.entry!.authorizationQueryId,
            one.surfaceRole,
            Boolean(one.launcher),
          ]),
          one,
        ]),
      ).values(),
    ];
    assert.ok(kinds.length > 20, String(kinds.length));

    /** As it was before: a company is open to whom its whole list answers. */
    const wholeList = async (
      view: RequestRuntimeView,
      surface: CompiledSurfaceDefinition,
    ) => {
      const policy = surface.workspace!.entry!;
      const open: string[] = [];
      const refused: string[] = [];
      for (const { recordId, values } of await workspaceList(
        view,
        gateway,
        policy.companyQueryId,
        null,
      ).catch(() => [])) {
        if (values[policy.companyStateFieldId] !== policy.activeStateId)
          continue;
        try {
          if (!surface.launcher)
            await workspaceList(
              view,
              gateway,
              policy.authorizationQueryId,
              recordId,
            );
          open.push(recordId);
        } catch (error) {
          if (error instanceof SemanticQueryPolicyDeniedError)
            refused.push(recordId);
        }
      }
      return { open, refused };
    };
    const enter = (
      view: RequestRuntimeView,
      surface: CompiledSurfaceDefinition,
      company?: string,
    ) => {
      const url = new URL('http://entry.local/');
      if (company) url.searchParams.set(scopeOf(surface), company);
      return resolveWorkspaceEntry(view, surface, url, gateway);
    };
    const scopes = new Map<string, string>();
    const scopeOf = (surface: CompiledSurfaceDefinition) =>
      scopes.get(surface.surfaceId)!;
    await w.run(w.ana.actor, async (view) => {
      for (const one of [...kinds, surfaceOf(KILNS), surfaceOf(GLAZES)])
        scopes.set(
          one.surfaceId,
          (await resolveWorkspaceEntry(
            view,
            one,
            new URL('http://entry.local/'),
            gateway,
          ))!.parameter,
        );
    });
    const NOWHERE = randomUUID();
    /** What a list says of each company: offered, "Not yours to open", or that
     * there is no such company for this person. */
    const says = (who: Person, id: string, others: readonly string[] = []) =>
      w.run(who.actor, async (view) => {
        const said: string[] = [];
        for (const company of [COMPANY, w.companyB, NOWHERE, ...others]) {
          const entry = (await enter(view, surfaceOf(id), company))!;
          said.push(
            entry.closed ? 'not yours' : entry.invalid ? 'unknown' : 'open',
          );
        }
        return said;
      });
    /** Every kind of page, and for each person's rights as they stand. */
    const asBefore = async (who: Person, what: string) => {
      await w.run(who.actor, async (view) => {
        for (const surface of kinds) {
          const before = await wholeList(view, surface);
          const at = `${what}: ${surface.surfaceId}`;
          const entry = (await enter(view, surface))!;
          assert.deepEqual(
            entry.options.map(({ recordId }) => recordId),
            before.open,
            at,
          );
          for (const company of [COMPANY, w.companyB, NOWHERE]) {
            const typed = (await enter(view, surface, company))!;
            assert.equal(typed.invalid, !before.open.includes(company), at);
            assert.equal(
              typed.closed,
              !typed.shared && before.refused.includes(company),
              at,
            );
          }
        }
      });
    };
    const kilnRight = (id: string) => id.includes(KILN);
    /** Ben's roles, each held in one company alone, or in every (null). */
    const benHolds = async (
      ...roles: readonly {
        readonly company: string | null;
        readonly may: (permissionId: string) => boolean;
      }[]
    ) => {
      await w.holdsOnly(
        w.ben,
        ...roles.map(({ may }, at) => ({ key: `role-${String(at)}`, may })),
      );
      for (const [at, { company }] of roles.entries())
        await w.admin.query(
          `UPDATE platform.current_policy_memberships m SET legal_entity_id = $4
           FROM platform.current_policy_roles r
          WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
            AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
            AND m.revoked_at IS NULL AND r.role_key LIKE $5`,
          [
            w.tenant,
            w.environment,
            w.ben.principal,
            company,
            `staff-business:role-${String(at)}:%`,
          ],
        );
    };

    await t.test('lists without a record open as they did', async () => {
      assert.deepEqual(await says(w.ana, KILNS), ['open', 'open', 'unknown']);
      await asBefore(w.ana, 'who may do all, nothing written yet');
    });

    const closed = randomUUID();
    const made = await w.invokeAs(w.ana, 'legal_entity_create', {
      recordId: closed,
      values: {
        [field('legal_entity_code')]: 'ES-C',
        [field('legal_entity_name')]: 'Company C',
        [field('legal_entity_is_default')]: false,
        [field('legal_entity_status')]:
          `${N}option.legal_entity_status_archived`,
      },
    });
    assert.equal(made.outcome, 'succeeded');
    const writer = await w.admin.connect();
    await writer.query('SET session_replication_role = replica');
    await fillFigureLists(
      writer as never,
      storage,
      {
        tenant: w.tenant,
        environment: w.environment,
        otherCompany: w.companyB,
        keepers: [w.ana.worker, w.ben.worker],
      },
      RECORDS,
    );

    await t.test('who may do all', async () => {
      assert.deepEqual(await says(w.ana, KILNS, [closed]), [
        'open',
        'open',
        'unknown',
        'unknown',
      ]);
      await asBefore(w.ana, 'who may do all');
    });

    await t.test(
      'who sees only their own, with some, with none, and linked to nobody',
      async () => {
        const own = () =>
          w.run(
            w.ben.actor,
            async (view) =>
              (await listAsker(gateway, view)({ surface: KILNS })).total,
          );
        assert.equal(await own(), 50);
        // Of glazes a field is kept from him, and there is none of them.
        assert.deepEqual(await says(w.ben, GLAZES), [
          'open',
          'open',
          'unknown',
        ]);
        assert.deepEqual(await says(w.ben, KILNS), ['open', 'open', 'unknown']);
        await asBefore(w.ben, 'own records');
        const keeper = kiln.link(relation(`${KILN}_keeper`));
        await w.admin.query(
          `UPDATE ${kiln.name} SET ${keeper} = $1 WHERE ${keeper} = $2`,
          [w.ana.worker, w.ben.worker],
        );
        assert.equal(await own(), 0);
        assert.deepEqual(await says(w.ben, KILNS), ['open', 'open', 'unknown']);
        await w.admin.query(
          `UPDATE platform.staff_record_links SET unlinked_at = clock_timestamp(), unlinked_by = linked_by
            WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND unlinked_at IS NULL`,
          [w.tenant, w.environment, w.ben.principal],
        );
        assert.deepEqual(await says(w.ben, KILNS), ['open', 'open', 'unknown']);
      },
    );

    await t.test(
      'one entry is one short question for each company',
      async () => {
        for (const [who, what] of [
          [w.ana, 'all'],
          [w.ben, 'their own'],
        ] as const) {
          const { answer, took: read } = await watched(
            kiln.found.physicalTableName,
            () => w.run(who.actor, (view) => enter(view, surfaceOf(KILNS))),
          );
          assert.equal(answer!.options.length, 2);
          assert.equal(
            read.length,
            2,
            `${what}: the list was read page by page`,
          );
          if (who === w.ana)
            for (const { rows, pages } of read)
              assert.ok(
                rows <= 1 && pages <= 8,
                `${String(rows)} records on ${String(pages)} pages were read to open a company`,
              );
        }
      },
    );

    await t.test(
      'who has no right to a list learns nothing of what is in it',
      async () => {
        await benHolds({ company: null, may: (id) => !kilnRight(id) });
        assert.deepEqual(
          await says(w.ben, KILNS),
          ['not yours', 'not yours', 'unknown'],
          'a refused company was opened',
        );
        await asBefore(w.ben, 'no right to one type');
        const { rows } = await w.admin.query<{ here: string; there: string }>(
          `SELECT (SELECT record_id FROM ${kiln.name} WHERE legal_entity_id = $1 LIMIT 1) AS here,
                (SELECT record_id FROM ${kiln.name} WHERE legal_entity_id = $2 LIMIT 1) AS there`,
          [COMPANY, w.companyB],
        );
        const { here, there } = rows[0]!;
        const detail = surfaces.find(
          ({ surfaceId }) => surfaceId === `${N}surface.${KILN}_detail`,
        )!;
        const page = async (
          who: Person,
          recordId: string,
          company = COMPANY,
        ) => {
          const { answer, took: read } = await watched(
            kiln.found.physicalTableName,
            () =>
              w.run(who.actor, (view) =>
                renderSurfaceRuntimeWithData(
                  view,
                  `/?${String(
                    new URLSearchParams({
                      surface: detail.surfaceId,
                      record: recordId,
                      [scopeOf(surfaceOf(KILNS)).replace('_list_', '_get_')]:
                        company,
                    }),
                  )}`,
                  w.world.runtime as never,
                ),
              ),
          );
          return {
            read: read.length,
            status: answer.statusCode,
            html: answer.html
              .replaceAll(recordId, 'RECORD')
              .replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu, 'ID'),
          };
        };
        // One that is there, one of another company, and one that is nowhere.
        const [real, far, none] = [
          await page(w.ben, here),
          await page(w.ben, there),
          await page(w.ben, NOWHERE),
        ];
        assert.match(real.html, /Not yours to open/u);
        assert.deepEqual(real, none);
        assert.deepEqual(far, none);
        assert.equal(real.read, 0, 'the records were asked for a refused page');
        // Who may read this company: a record of the other, typed by hand, is
        // answered as one that is nowhere.
        const [other, missing] = [
          await page(w.ana, there),
          await page(w.ana, NOWHERE),
        ];
        assert.deepEqual(
          [other.status, other.html],
          [missing.status, missing.html],
        );
        assert.equal((await page(w.ana, here)).status, 200);
      },
    );

    await t.test(
      'who works in one company, or has another right in each',
      async () => {
        await benHolds({ company: w.companyB, may: () => true });
        assert.deepEqual(await says(w.ben, KILNS), [
          'unknown',
          'open',
          'unknown',
        ]);
        await asBefore(w.ben, 'one company');
        await benHolds(
          { company: COMPANY, may: (id) => !kilnRight(id) },
          { company: w.companyB, may: () => true },
        );
        assert.deepEqual(
          await says(w.ben, KILNS),
          ['not yours', 'open', 'unknown'],
          'a company was opened by the right to another',
        );
        await asBefore(w.ben, 'another right in each company');
      },
    );

    await t.test('who has no role any more is offered no company', async () => {
      await benHolds();
      assert.deepEqual(await says(w.ben, KILNS), [
        'unknown',
        'unknown',
        'unknown',
      ]);
      await asBefore(w.ben, 'no role');
    });

    await t.test(
      'a view by a figure looks the parents of the lines up, however many there are',
      async () => {
        const firing = tableOf(storage, FIRING);
        const count = async () => {
          const { answer, took: read } = await watched(
            firing.found.physicalTableName,
            () =>
              w.run(w.ana.actor, (view) =>
                listAsker(gateway, view)({ surface: KILNS, view: 'Too much' }),
              ),
          );
          assert.equal(read.length, 1);
          return { total: answer.total, ...read[0]! };
        };
        const before = await count();
        const columns = (await writableColumns(writer as never, firing.name))
          .split(',')
          .map((one) => one.trim());
        const stage = firing.column(
          `${N}derived_state_field.machine.${FIRING}`,
        );
        await writer.query(
          `INSERT INTO ${firing.name} (${columns.join(', ')})
         SELECT ${columns.map((one) => (one.replaceAll('"', '') === 'record_id' ? 'gen_random_uuid()' : `r.${one}`)).join(', ')}
           FROM (SELECT * FROM ${firing.name} WHERE legal_entity_id = $1 AND ${stage} LIKE '%burning' LIMIT 1) r, generate_series(1, 20000)`,
          [COMPANY],
        );
        await writer.query(`ANALYZE ${firing.name}`);
        // As little memory as makes a list of these too long for a hash: with
        // PostgreSQL's own 4 MB that is so from about 150,000.
        await w.admin.query("ALTER SYSTEM SET work_mem = '256kB'");
        await w.admin.query('SELECT pg_reload_conf()');
        const after = await count();
        assert.equal(after.total, before.total);
        assert.ok(
          after.most <= 5 * 20_000,
          `${String(after.most)} parents were compared one by one`,
        );
        assert.ok(
          after.pages <= before.pages + 5_000,
          `${String(after.pages)} pages of parents were read, ${String(before.pages)} before`,
        );
      },
    );
    await writer.query('RESET session_replication_role');
    writer.release();
    await w.close();
  },
);
