// postgres-suite: postgres-910 (estimate 200 s)
/**
 * PUBLISH-CLEAN-1 slice 2 on PostgreSQL: a version is tried in a place of its
 * own. A second person opens every page of the menu (lists and reports), the
 * forms with their choices, and searches, all through a publish, on a record
 * type made up here and on the company's own: no trial record is on any. A kill
 * (SIGKILL, in a child process) at each point of the check leaves nothing live
 * in the company, with no clean-up. What a program from before the trial places
 * left there is archived by the next start. The database holds what a trial place
 * is, and its rights are those of the check's identity, added and taken away.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { killChild, now } from '../helpers/verification-retry.js';

const KILN = 'northstar.app:entity.custom_kiln';

test(
  'nobody in the company sees a trial record, at any moment of a publish or after a kill',
  { timeout: 1_200_000 },
  async () => {
    const label = 'trial-place';
    await withEphemeralPostgres(
      label,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const start = () =>
          startComposedApplication({
            databaseUrl,
            tenantSlug: label,
            port: 0,
            seedProfile: 'distributor',
          });
        const app = await start();
        const opened = await openCustomizeService({
          databaseUrl,
          tenantSlug: label,
        });
        const { service } = opened;
        const { tenantId, environmentId } = app.runtime.identity;
        const draft = async (change: unknown) => {
          const drafted = await service.draft(
            change as never,
            'declarativeEditor',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          return (drafted as { patchId: string }).patchId;
        };
        const relabel = (text: string) => ({
          kind: 'arrangeLayout',
          surface: 'northstar.app:surface.item_list',
          relabel: [{ field: 'northstar.app:field.item_name', label: text }],
        });
        /** Records the company's own environment holds, written since. */
        const writtenInCompany = async (from: string) =>
          (
            await pool.query<{ key: string }>(
              `SELECT record_id || ' of ' || record_type AS key
                 FROM platform.trust_business_change_documents
                WHERE (tenant_id, environment_id) = ($1, $2) AND recorded_at >= $3::timestamptz`,
              [tenantId, environmentId, from],
            )
          ).rows.map((row) => row.key);
        /** What else a write leaves for ever: events, and what starts workflows. */
        const traces = async () =>
          (
            await pool.query<Record<string, string>>(
              `SELECT (SELECT count(*) FROM platform.trust_outbox WHERE (tenant_id, environment_id) = ($1, $2)) AS outbox,
                      (SELECT count(*) FROM platform.workflow_event_sources WHERE (tenant_id, environment_id) = ($1, $2)) AS sources,
                      (SELECT count(*) FROM platform.trust_domain_events WHERE (tenant_id, environment_id) = ($1, $2)) AS events`,
              [tenantId, environmentId],
            )
          ).rows[0];
        const page = async (path: string) => {
          const answer = await fetch(
            new URL(path.replaceAll('&amp;', '&'), app.baseUrl),
          );
          assert.equal(answer.status, 200, path);
          return answer.text();
        };
        const menu = async () => [
          ...new Set(
            [
              ...(await page('/')).matchAll(/href="(\/\?surface=[^"#]+)"/gu),
            ].map((match) => match[1]!),
          ),
        ];
        try {
          // 1. A record type made up here goes live, and is in the menu.
          const kiln = await draft({
            kind: 'addRecordType',
            label: 'Kiln',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
          });
          await service.approve(kiln);
          await service.activate(kiln);
          const paths = await menu();
          const lists = paths.filter((path) => /_list\b/u.test(path));
          assert.ok(
            lists.some((path) => path.includes('kiln')) &&
              paths.some((path) => path.includes('inventory_value')),
            paths.join('\n'),
          );
          // The forms, whose choices are records, and a search on each list.
          const forms = [
            ...new Set(
              (
                await Promise.all(
                  ['kiln', 'item_list', 'location_list', 'price_list'].map(
                    (name) => page(lists.find((path) => path.includes(name))!),
                  ),
                )
              ).flatMap((body) =>
                [
                  ...body.matchAll(
                    /href="(\/\?[^"#]*(?:_create|_form|_new)[^"#]*)"/gu,
                  ),
                ].map((match) => match[1]!),
              ),
            ),
          ];
          assert.ok(forms.length > 0, 'no form was found to open');
          const searches = lists.flatMap((path) =>
            ['verif', 'a', '0'].map((text) => `${path}&search=${text}`),
          );
          const all = [...paths, ...forms, ...searches];

          // 2. Everybody works on while the next version is tried.
          const from = await now(pool);
          const before = await traces();
          const patch = await draft(relabel('Name one'));
          let running = true;
          const approved = service.approve(patch).finally(() => {
            running = false;
          });
          const seen: { path: string; body: string }[] = [];
          let rounds = 0;
          while (running) {
            for (const path of all) {
              seen.push({ path, body: await page(path) });
              if (!running) break;
            }
            rounds += 1;
          }
          assert.equal((await approved).status, 'approved');
          const tried = (
            await pool.query<{ record_id: string; record_type: string }>(
              `SELECT DISTINCT d.record_id, d.record_type
                 FROM platform.trust_business_change_documents d
                WHERE d.recorded_at >= $1::timestamptz AND d.revision = 1`,
              [from],
            )
          ).rows;
          console.log(
            `${label} ${JSON.stringify({ tried: tried.length, pages: all.length, read: seen.length, rounds })}`,
          );
          assert.ok(seen.length >= all.length, 'not every page was read');
          for (const type of [KILN, 'northstar.app:entity.item'])
            assert.ok(
              tried.some((record) => record.record_type === type),
              `${type} was not tried`,
            );
          const ids = new Set(tried.map((record) => record.record_id));
          const uuid = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu;
          assert.deepEqual(
            [
              ...new Set(
                seen
                  .filter(({ body }) =>
                    [...body.matchAll(uuid)].some(([id]) => ids.has(id)),
                  )
                  .map(({ path }) => path),
              ),
            ],
            [],
            'a person saw trial records',
          );
          assert.deepEqual(await writtenInCompany(from), []);
          assert.deepEqual(await traces(), before);
          await service.activate(patch);

          // 3. Killed at each point: nothing in the company, with no clean-up.
          for (const killAt of [
            'scenarios',
            'beforeCleanup',
            'cleanup',
          ] as const) {
            const cut = await now(pool);
            const next = await draft(relabel(`Name ${killAt}`));
            const child = await killChild({
              run: 'approve',
              databaseUrl,
              slug: label,
              patchId: next,
              killAt,
            });
            assert.equal(child.signal, 'SIGKILL', child.output.slice(-800));
            assert.deepEqual(
              await writtenInCompany(cut),
              [],
              `killed in ${killAt}: trial records stand in the company`,
            );
            // The next try goes through, whatever the one before left.
            assert.equal((await service.approve(next)).status, 'approved');
            await service.activate(next);
          }

          // 4. The database holds what a trial place is, whoever asks.
          const place = (
            await pool.query<{ id: string }>(
              'SELECT id FROM platform.environments WHERE trial_of = $1',
              [environmentId],
            )
          ).rows[0]!.id;
          await assert.rejects(
            pool.query(
              'INSERT INTO platform.active_release_pointers(tenant_id,environment_id,pointer_id) VALUES ($1,$2,$3)',
              [tenantId, place, randomUUID()],
            ),
            /nothing goes live in a trial place/u,
          );
          for (const [sql, values, told] of [
            [
              "INSERT INTO platform.environments(tenant_id,id,slug,trial_of) VALUES ($1,gen_random_uuid(),'t2',$2)",
              [tenantId, place],
              /no trial place of its own/u,
            ],
            [
              'UPDATE platform.environments SET trial_of=NULL WHERE (tenant_id,id)=($1,$2)',
              [tenantId, place],
              /from its first moment or never/u,
            ],
          ] as const)
            await assert.rejects(pool.query(sql, [...values]), told);
          const copied = (changes: string) =>
            pool.query(
              `INSERT INTO platform.release_verification_evidence
               SELECT (jsonb_populate_record(v, jsonb_build_object('verification_evidence_id',gen_random_uuid())||${changes})).*
                 FROM platform.release_verification_evidence v
                WHERE v.environment_id=$1 AND v.executed_environment_id=$2 LIMIT 1`,
              [environmentId, place],
            );
          await copied("'{}'");
          await assert.rejects(
            copied("jsonb_build_object('result_set_digest',repeat('a',64))"),
            /execution_source_fkey/u,
            'a proof named one with another result',
          );
          await assert.rejects(
            copied("jsonb_build_object('release_root',repeat('a',64))"),
            /execution_source_fkey/u,
            'a proof named one of another version',
          );
          await assert.rejects(
            copied(
              "jsonb_build_object('executed_environment_id',v.environment_id,'executed_evidence_id',v.verification_evidence_id)",
            ),
            /made here or in the trial place/u,
          );

          // 5. The rights there are those of the check's identity here.
          const principal = (
            await pool.query<{ id: string }>(
              `SELECT DISTINCT principal_id AS id FROM platform.current_policy_memberships WHERE environment_id=$1 AND revoked_at IS NULL`,
              [place],
            )
          ).rows;
          assert.equal(principal.length, 1);
          const checker = principal[0]!.id;
          const rights = async (environment: string) =>
            (
              await pool.query<{ held: string }>(
                `SELECT r.role_key||' '||g.permission_id||' '||g.resource_id||' '||coalesce(m.legal_entity_id::text,'all') AS held
                   FROM platform.current_policy_memberships m
                   JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
                   JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                  WHERE m.environment_id=$1 AND m.principal_id=$2 AND m.revoked_at IS NULL
                    AND r.revoked_at IS NULL AND g.revoked_at IS NULL ORDER BY 1`,
                [environment, checker],
              )
            ).rows.map((row) => row.held);
          const again = () =>
            pool.query('SELECT platform.trial_environment($1,$2,$3)', [
              tenantId,
              environmentId,
              checker,
            ]);
          await again();
          const first = await rights(environmentId);
          assert.ok(first.length > 0);
          assert.deepEqual(await rights(place), first);
          const grant = `UPDATE platform.current_policy_permission_grants SET revoked_at=$2::timestamptz
            WHERE environment_id=$1 AND permission_id='northstar.app:permission.item_read'`;
          assert.ok(
            (await pool.query(grant, [environmentId, new Date().toISOString()]))
              .rowCount,
          );
          await again();
          const fewer = await rights(environmentId);
          assert.ok(fewer.length < first.length);
          assert.deepEqual(
            await rights(place),
            fewer,
            'a right taken away in the company stayed in the trial place',
          );
          await pool.query(grant, [environmentId, null]);
          await again();
          assert.deepEqual(await rights(place), first);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
