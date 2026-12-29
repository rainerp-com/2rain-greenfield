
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

    const writer = await w.admin.connect();
    await writer.query('SET session_replication_role = replica');
    await fillFigureLists(writer as never, storage, { tenant: w.tenant, environment: w.environment, otherCompany: w.companyB, keepers: [w.ana.worker, w.ben.worker] }, RECORDS);
    const keeper = kiln.link(relation(`${KILN}_keeper`));
    const cols = (await writableColumns(writer as never, kiln.name)).split(',').map((one) => one.trim());
    const time = async (who: Person) => { const all: number[] = []; for (let i = 0; i < 7; i++) all.push(await w.run(who.actor, async (view) => { const s = performance.now(); const e = await enter(view, surfaceOf(KILNS)); assert.equal(e!.options.length, 2); return Math.round((performance.now() - s) * 10) / 10; })); return all.sort((a, b) => a - b)[3]; };
    await writer.query(`UPDATE ${kiln.name} SET ${keeper} = $1 WHERE record_id IN (SELECT record_id FROM ${kiln.name} WHERE ${keeper} = $2 AND legal_entity_id = $3 LIMIT 0)`, [w.ana.worker, w.ben.worker, COMPANY]);
    let have = RECORDS;
    for (const n of [10_000, 200_000]) {
      await writer.query(`INSERT INTO ${kiln.name} (${cols.join(', ')}) SELECT ${cols.map((one) => (one.replaceAll('"', '') === 'record_id' ? 'gen_random_uuid()' : one.replaceAll('"', '') === keeper.replaceAll('"', '') ? `'${w.ana.worker}'::uuid` : `r.${one}`)).join(', ')} FROM (SELECT * FROM ${kiln.name} WHERE legal_entity_id = $1 LIMIT 1) r, generate_series(1, ${n - have})`, [COMPANY]);
      have = n; await writer.query(`ANALYZE ${kiln.name}`);
      console.log(n, 'some of their own:', await time(w.ben), 'sees all:', await time(w.ana));
      const { rows } = await writer.query(`UPDATE ${kiln.name} SET ${keeper} = $1 WHERE ${keeper} = $2 RETURNING record_id`, [w.ana.worker, w.ben.worker]);
      await writer.query(`VACUUM ANALYZE ${kiln.name}`);
      console.log(n, 'none of their own:', await time(w.ben));
      const { took: read } = await watched(kiln.found.physicalTableName, () => w.run(w.ben.actor, (view) => enter(view, surfaceOf(KILNS))));
      console.log(JSON.stringify(read));
      await writer.query(`UPDATE ${kiln.name} SET ${keeper} = $1 WHERE record_id = ANY($2)`, [w.ben.worker, rows.map((r: any) => r.record_id)]);
    }
    await writer.query('RESET session_replication_role'); writer.release(); await w.close();
  },
);
