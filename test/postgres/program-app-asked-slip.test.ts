// postgres-suite: postgres-166 (estimate 190 s)
/**
 * STANDING-YES-1, slice 1: an app of the company asks for a slip on a record whose
 * lines take stock. From the owner's tick to a person's yes: the proposal stands
 * under the record whose lines it takes, as the application and the database both
 * say, and nothing is made before a person said yes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  actedElsewhere,
  WORKFLOW_OPEN_SOURCE,
} from '../../packages/canonical-model/src/workflow-sources.js';
import {
  pressedList,
  seatTheOwner,
  takeReadyList,
} from '../helpers/app-lists.js';
import {
  ent,
  hostChange,
  lineStockMember,
} from '../helpers/line-stock-fixture.js';
import { NS } from '../helpers/program-door-world.js';
import { withSignedApp } from '../helpers/signed-app-world.js';

const JOB = { label: 'Glim job', lifecycle: false } as const;
// What every company of the fixture has.
const ITEM = '71000000-0000-4000-8000-000000000011';
const LOCATION = '71000000-0000-4000-8000-000000000021';
const HOST = 'custom_glim_job';
const STOCK = deriveLineStockIds(ent('glim_job_lines'));
const right = (name: string) => `${NS}permission.${name}`;
const role = (names: readonly string[]) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'yard-app',
    label: 'Yard app',
    applicationPermissions: [...names].sort(),
    choices: ['app', 'appShared'],
  },
});
const FIRST = [right('custom_zibbet_read')];
const ALL = [
  ...FIRST,
  right(`${HOST}_read`),
  right(`${HOST}_lines_read`),
  STOCK.draftPermissionId,
];

test('an app asks for a slip, and a person makes it on the page', async () => {
  await withSignedApp(
    [role(FIRST), hostChange(JOB), lineStockMember(JOB)],
    async (signed) => {
      const { pool, tenant, environment } = signed;
      const release = async () =>
        (
          await pool.query<{ app: unknown }>(
            'SELECT platform.document_app($1,$2,release_id) AS app FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
            [tenant, environment],
          )
        ).rows[0]!.app;
      const given = (
        await pool.query<{ p: string; r: string }>(
          `SELECT DISTINCT x->>0 AS p, x->>1 AS r FROM jsonb_array_elements(
             north_star_internal.staff_selected_grants($1::jsonb,$2::jsonb,false)) x`,
          [JSON.stringify(await release()), JSON.stringify(ALL)],
        )
      ).rows.map(({ p, r }) => [p, r] as const);
      await signed.member(signed.owner, await signed.role(given), null);
      await signed.goLive(role(ALL));
      await takeReadyList(signed, WORKFLOW_OPEN_SOURCE);
      await seatTheOwner(signed);
      assert.equal(await signed.choose(), 'needsPasskey');
      await signed.sign();
      const job = await signed.create(
        HOST,
        { name: 'Bracket' },
        { take_from: LOCATION },
      );
      await signed.create(
        `${HOST}_lines`,
        { line_number: '1', description: 'Sheet', qty: '2', price: '5' },
        { parent: job.recordId, item: ITEM },
      );
      const slips = async () =>
        Number(
          (
            await pool.query<{ n: string }>(
              `SELECT count(*)::text AS n FROM ${await signed.tableOf(STOCK.slipEntityId.split('.').at(-1)!)} WHERE archived_at IS NULL`,
            )
          ).rows[0]!.n,
        );
      const row = (
        await pool.query<{ revision: string }>(
          `SELECT revision::text FROM ${await signed.tableOf(HOST)} WHERE record_id=$1`,
          [job.recordId],
        )
      ).rows[0]!;
      await signed.forgetCalls();
      const asked = await signed.call(
        signed.connection,
        signed.key,
        {
          key: randomUUID(),
          act: STOCK.takeOperationId,
          record: job.recordId,
          revision: Number(row.revision),
        },
        { path: 'ask' },
      );
      assert.equal(asked.status, 200, JSON.stringify(asked.body));
      const { ask } = asked.body as unknown as { readonly ask: string };

      // The database and the application name the same type.
      const [kept] = (
        await pool.query<{ type: string }>(
          'SELECT record_type AS type FROM platform.workflow_proposals WHERE proposal_id=$1',
          [ask],
        )
      ).rows;
      const [act] = (
        await pool.query<{ act: unknown }>(
          "SELECT jsonb_path_query_first($1::jsonb,'$.** ? (@.operationId == $id && exists(@.lineStock))',jsonb_build_object('id',$2::text)) AS act",
          [JSON.stringify(await release()), STOCK.takeOperationId],
        )
      ).rows.map((one) => one.act);
      assert.equal(actedElsewhere(act), ent('glim_job'));
      assert.equal(kept!.type, ent('glim_job'));

      const list = pressedList(
        signed,
        `${NS}surface.custom_asked_by_a_workflow_or_an_app_list`,
      );
      const read = await list.review('sayYes', ask);
      assert.match(read.says, /Bracket/u);
      assert.equal(await slips(), 0);
      assert.match(await read.yes(), /Done/u);
      assert.equal(await slips(), 1);
      await read.yes();
      assert.equal(await slips(), 1);
    },
  );
});
