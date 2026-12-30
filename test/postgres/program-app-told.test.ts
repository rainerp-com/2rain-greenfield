// postgres-suite: postgres-857 (estimate 420 s)
/**
 * DOOR-2, slice 3: the owner says how many changes a day an app makes by itself,
 * reads what it did, takes it back, and is told of a day far above its ordinary
 * one, with Pause beside it. A draft of an app says so until a person worked on
 * it. By the pages a company makes itself, on types that no code names.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  DID,
  PROGRAM_SOURCES,
  UNUSUAL,
} from '../../packages/canonical-model/src/program-source.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { NS } from '../helpers/program-door-world.js';
import { field, withSignedApp, ZIBBET } from '../helpers/signed-app-world.js';
import { readSourceView } from '../helpers/source-lists.js';

const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const DESIGN = [
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'yard-app',
      label: 'Yard app',
      applicationPermissions: ['create', 'read', 'update'].map(right),
      choices: ['app', 'appAlone'],
    },
  },
  {
    kind: 'declareLifecycle',
    entity: ZIBBET,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
  },
];
const LISTS = {
  did: `${NS}surface.custom_what_apps_did_list`,
  unusual: `${NS}surface.custom_apps_that_do_far_more_than_usual_list`,
} as const;
const OWNER = { cookie: 'northstar-demo-actor=manager' };
const words = (html: string) =>
  html
    .replaceAll(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ');

test('the owner limits an app, reads what it did and takes it back', async (t) => {
  await withSignedApp(DESIGN, async (signed) => {
    const { app, pool, company, tenant, environment, connection } = signed;
    const { choose, sign, goLive, key } = signed;
    const send = async (asked: Record<string, unknown>) => {
      await signed.forgetCalls();
      return signed.call(connection, key, asked, { path: 'do' });
    };
    const make = (name: string) =>
      send({
        act: act('create'),
        key: `make-${name}`,
        values: { [field('name')]: name },
      });

    await t.test(
      'the yes asks how many a day, and says when there is no limit',
      async () => {
        try {
          assert.equal(await choose('Yard app', 2), 'needsPasskey');
          assert.match(await sign(), /"changesADay":"At most 2 a day"/u);
          assert.equal((await make('Alder')).status, 200);
          // One that is refused, or sent again, is no change.
          assert.equal(
            (await make('x'.repeat(5000).slice(0, 190))).status,
            200,
          );
          assert.equal((await make('Alder')).status, 200, 'sent again');
          const third = await make('Cedar');
          assert.equal(third.status, 429, JSON.stringify(third.body));
          assert.match(
            third.body.error!,
            /as many changes today as the owner allows/u,
          );
          const { rows } = await pool.query<{ n: number }>(
            "SELECT refused::int AS n FROM platform.connection_refusals WHERE connection_id=$1 AND code='tooManyToday'",
            [connection],
          );
          assert.equal(rows[0]?.n, 1);
          // Fewer holds at once; more, and no limit, waits for the passkey.
          assert.equal(await choose('Yard app', 1), 'holds');
          assert.equal(await choose('Yard app', 2), 'needsPasskey');
          assert.equal(await choose('Yard app', null), 'needsPasskey');
          assert.match(
            await sign(),
            /"changesADay":"No limit: [^"]*170,000 a day".*"untilNowADay":"At most 1 a day"/u,
          );
          assert.equal((await make('Cedar')).status, 200);
        } finally {
          // The steps after this one work without a limit, however it went.
          if ((await choose('Yard app', null)) === 'needsPasskey') await sign();
        }
      },
    );

    // The two lists, as one press each in Customize makes them.
    const { rows: live } = await pool.query<{ app: Record<string, unknown> }>(
      'SELECT platform.document_app($1,$2,release_id) AS app FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
      [tenant, environment],
    );
    for (const source of [PROGRAM_SOURCES.did, PROGRAM_SOURCES.unusual]) {
      const { patches } = customizationTargets(
        live[0]!.app as never,
      ).lists.find(({ surfaceId }) => surfaceId === source)!.ofSource!
        .ready![0]!;
      await goLive(
        patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
      );
    }
    const seat = await app.runtime.entry.run({ headers: OWNER }, (view) =>
      Promise.resolve(view.principalId),
    );
    const { rows: owners } = await pool.query<{ id: string }>(
      `SELECT role_id AS id FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner')`,
      [tenant, environment],
    );
    await pool.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,'Ona Marsh','attended','active') ON CONFLICT DO NOTHING`,
      [tenant, environment, seat, randomBytes(32)],
    );
    await signed.member(seat, owners[0]!.id, null);
    const rows = (list: keyof typeof LISTS, label: string) =>
      app.runtime.entry
        .run({ headers: OWNER }, (view) =>
          readSourceView(
            app.runtime.queryGateway,
            view,
            LISTS[list],
            label,
            company,
          ),
        )
        .then((read) => read.rows);
    const press = async (
      list: keyof typeof LISTS,
      action: StepEngineKind,
      rowId: string,
    ) => {
      const { path, actionId } = await app.runtime.entry.run(
        { headers: OWNER },
        (view) => {
          const surface = (
            view.projections.surface.payload as unknown as {
              surfaces: {
                surfaceId: string;
                dataSourceQueryId: string;
                popupActions?: {
                  revision: { actionId: string; target: { action?: string } };
                }[];
              }[];
            }
          ).surfaces.find(({ surfaceId }) => surfaceId === LISTS[list])!;
          const { queries } = view.projections.query.payload as unknown as {
            queries: {
              queryId: string;
              legalEntityScope: { operand: { parameterId: string } };
            }[];
          };
          const parameter = queries.find(
            ({ queryId }) => queryId === surface.dataSourceQueryId,
          )!.legalEntityScope.operand.parameterId;
          return Promise.resolve({
            path: `/?${new URLSearchParams({ surface: LISTS[list], [parameter]: company }).toString()}`,
            actionId: surface.popupActions!.find(
              ({ revision }) => revision.target.action === action,
            )!.revision.actionId,
          });
        },
      );
      const http = engineHttp(app.baseUrl, OWNER);
      const review = await http.review(path, actionId, {}, rowId);
      const form = engineForm(review.html, 'review');
      const done = form.stepDigest ? await http.post(path, form) : review;
      return { review: words(review.html), says: words(done.html), path };
    };
    const nameOf = async (record: string) =>
      (
        await pool.query<{ n: string | null; gone: boolean }>(
          `SELECT archived_at IS NOT NULL AS gone, to_jsonb(r)->>(SELECT c->>'physicalName' FROM jsonb_array_elements(north_star_internal.connection_release_storage($2,$3)->'entities') e,
             LATERAL jsonb_array_elements(e->'columns') c WHERE e->>'entityId'=$4 AND c->>'canonicalFieldId'=$5) AS n
             FROM ${await signed.tableOf('custom_zibbet')} r WHERE record_id=$1`,
          [record, tenant, environment, ZIBBET, field('name')],
        )
      ).rows[0]!;

    await t.test(
      'what an app did stands in a list, with Undo beside it',
      async () => {
        assert.equal((await make('Elder')).status, 200);
        const birch = await make('Birch');
        assert.equal(birch.status, 200, JSON.stringify(birch.body));
        const record = birch.body.record!;
        const changed = await send({
          act: act('update'),
          key: 'change-Birch',
          record,
          revision: 1,
          values: { [field('name')]: 'Willow' },
        });
        assert.equal(changed.status, 200, JSON.stringify(changed.body));
        const all = await rows('did', 'All');
        const [last, before] = all.filter(
          ({ recordId }) => recordId === record,
        );
        assert.equal(last!.text[DID.app], 'Yard Planner');
        assert.equal(last!.text[DID.what], 'Name: Willow');
        assert.equal(before!.text[DID.what], 'Name: Birch');
        const back = await press('did', 'undoAppAct', last!.rowId);
        assert.match(back.review, /Willow.*Birch/u);
        assert.match(back.says, /It is undone/u);
        assert.equal((await nameOf(record)).n, 'Birch');
        // The person worked on it now, so the making of it is not undone from here.
        const late = await press('did', 'undoAppAct', before!.rowId);
        assert.match(late.says, /Somebody worked on this record since/u);
        const again = await press('did', 'undoAppAct', last!.rowId);
        assert.match(again.says, /values from before stand there already/u);
        assert.equal((await nameOf(record)).gone, false);
        const elder = all.find(({ text }) => text[DID.what] === 'Name: Elder')!;
        const away = await press('did', 'undoAppAct', elder.rowId);
        assert.match(away.says, /It is undone/u);
        assert.equal((await nameOf(elder.recordId!)).gone, true);
      },
    );

    await t.test(
      'a draft of an app says so until a person worked on it',
      async () => {
        const rowan = await make('Rowan');
        const record = rowan.body.record!;
        const warned = () =>
          app.runtime.entry.run({ headers: OWNER }, (view) =>
            app.runtime.operationGateway.previewMoveWarnings(
              view,
              act('action_finish'),
              record,
              company,
            ),
          );
        const said = 'Made by the app Yard Planner. Nobody has checked it.';
        assert.deepEqual(await warned(), [said]);
        assert.equal(
          await app.runtime.entry.run({ headers: OWNER }, (view) =>
            app.runtime.appUnchecked(view, ZIBBET, record),
          ),
          said,
        );
        const byHand = await app.runtime.entry.run({ headers: OWNER }, (view) =>
          app.runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: act('update'),
              input: {
                recordId: record,
                expectedRevision: 1,
                patch: { [field('name')]: 'Rowan, looked at' },
              },
              idempotencyKey: randomUUID(),
              confirmationGrant: null,
            },
            app.runtime.operationMediation.issueInvocation(view, 'UI'),
          ),
        );
        assert.equal(byHand.outcome, 'succeeded');
        assert.deepEqual(await warned(), []);
      },
    );

    await t.test(
      'the list opens however much an app did, and says what it leaves out',
      async () => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role='replica'");
          await client.query(
            `INSERT INTO platform.connection_acts(tenant_id,environment_id,company_id,connection_id,call_hash,operation,record_type,record_id,makes,act_key,release_id,stands,invocation_id,opened_at)
             SELECT a.tenant_id,a.environment_id,a.company_id,a.connection_id,sha256(n::text::bytea),a.operation,a.record_type,a.record_id,a.makes,gen_random_uuid(),a.release_id,'done',a.invocation_id,
               now()-interval '2 days'-n*interval '1 second'
               FROM (SELECT * FROM platform.connection_acts WHERE connection_id=$1 AND stands='done' LIMIT 1) a, generate_series(1,50010) n`,
            [connection],
          );
          await client.query('COMMIT');
        } finally {
          client.release(true);
        }
        const maple = await make('Maple');
        const [newest] = await rows('did', 'All');
        assert.equal(newest!.recordId, maple.body.record);
        const undone = await press('did', 'undoAppAct', newest!.rowId);
        assert.match(undone.says, /It is undone/u);
        const page = await fetch(new URL(undone.path, app.baseUrl), {
          headers: OWNER,
        });
        assert.match(
          words(await page.text()),
          /The newest 50,000 changes stand here\. \d+ older ones of these days do not\./u,
        );
        // One of those that are not here is taken back all the same, by its row.
        await pool.query(
          "UPDATE platform.connection_acts SET opened_at=now()-interval '3 days' WHERE act_id=$1",
          [newest!.rowId],
        );
        const old = await press('did', 'undoAppAct', newest!.rowId);
        assert.match(old.says, /put away already/u);
      },
    );

    await t.test(
      'a day far above its ordinary one is told, with Pause beside it',
      async () => {
        assert.deepEqual(await rows('unusual', 'Today'), []);
        const days = (today: number) =>
          pool.query(
            `INSERT INTO platform.connection_act_days(tenant_id,environment_id,company_id,connection_id,day,done)
           SELECT c.tenant_id,c.environment_id,c.company_id,c.connection_id,north_star_internal.program_day(c)-n,CASE n WHEN 0 THEN $2 ELSE 20 END
             FROM platform.connections c, generate_series(0,9) n WHERE c.connection_id=$1
             ON CONFLICT (connection_id,day) DO UPDATE SET done=excluded.done`,
            [connection, today],
          );
        await days(100);
        assert.deepEqual(
          await rows('unusual', 'Today'),
          [],
          'five times as many',
        );
        await days(101);
        const [told] = await rows('unusual', 'Today');
        assert.equal(told!.text[UNUSUAL.app], 'Yard Planner');
        assert.equal(told!.text[UNUSUAL.today], '101');
        assert.equal(told!.text[UNUSUAL.ordinary], '20');
        const page = await fetch(app.baseUrl, { headers: OWNER });
        assert.match(
          await page.text(),
          /data-shell-calls="1"[^>]*>Apps that do far more than usual/u,
        );
        const paused = await press('unusual', 'pauseApp', told!.rowId);
        assert.match(paused.says, /turned off/u);
        assert.equal((await make('After')).status, 401);
        assert.deepEqual(await rows('unusual', 'Today'), []);
        // What it did stays to be read, and to be taken back.
        assert.ok((await rows('did', 'All')).length > 3);
      },
    );
  });
});
