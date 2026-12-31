// postgres-suite: postgres-399 (estimate 171 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { placeButtons } from '../helpers/as-saved.js';
import { joinedOnce } from '../helpers/engine-joined.js';
import { engineForm, placedButton } from '../helpers/engine-press.js';
import { escapeIdentifier } from 'pg';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { equipment, startRuntime } from '../helpers/customization-fixture.js';
import { fillFixture, fill, field, id } from '../helpers/line-fill-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { tableHolding } from '../helpers/line-totals-suite.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { LineFillRefusal } from '../../packages/canonical-model/src/line-fill.js';

test(
  'line fill guards its exact preview, source scope and generated lines across releases',
  { timeout: 900000 },
  async () => {
    const slug = 'line-fill';
    await withEphemeralPostgres(
      slug,
      async ({ connection, pool }) => {
        const databaseUrl =
          'postgresql://' +
          String(connection.user) +
          '@' +
          String(connection.host) +
          ':' +
          String(connection.port) +
          '/' +
          String(connection.database);
        const { authored, bindings } = fillFixture();
        placeButtons(['custom_sheet', 'fillLines'])(
          authored as unknown as Record<string, unknown>,
        );
        const compiledApplication = rentalApplication(authored, bindings);
        const runtime = await startRuntime(databaseUrl, slug, {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const cookie = (actor: DemoActor) => ({
            headers: { cookie: 'northstar-demo-actor=' + actor },
          });
          const preview = (record: string, actor: DemoActor = 'manager') =>
            runtime.entry.run(cookie(actor), (view) =>
              runtime.operationGateway.previewLineFill(view, fill.id, record),
            );
          const who = (actor: DemoActor) =>
            runtime.entry.run(cookie(actor), (view) =>
              Promise.resolve({
                principal: view.principalId,
                release: view.release.releaseId,
              }),
            );
          const pattern = async (company: string = COMPANY) => {
            const result = await world.invoke('custom_pattern_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: {
                [field('pattern_name')]: 'Pattern',
                [field('pattern_batch')]: '4',
              },
            });
            return result.readBack!.recordId;
          };
          const sheet = async (source: string) => {
            const result = await world.invoke('custom_sheet_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('sheet_name')]: 'Sheet',
                [field('sheet_ordered')]: '9',
              },
              relations: { [fill.sourceLink]: source },
            });
            return result.readBack!.recordId;
          };
          const source = await pattern(),
            target = await sheet(source);
          const createSourceLine = (number: number) =>
            world.invoke('custom_pattern_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('pattern_lines_note')]: 'Strip',
                [field('pattern_lines_amount')]: '2.5',
                [field('pattern_lines_line_number')]: String(number),
              },
              relations: { [fill.sourceLines]: source },
            });
          const sourceLine = (await createSourceLine(1)).readBack!;
          for (const number of [2, 3, 4]) await createSourceLine(number);
          const first = await preview(target);
          assert.equal(
            first.rows[0]?.values[field('sheet_lines_amount')],
            '5.63',
          );
          await world.invoke('custom_pattern_lines_update', {
            recordId: sourceLine.recordId,
            expectedRevision: 1,
            patch: { [field('pattern_lines_note')]: 'Revised strip' },
          });
          await assert.rejects(
            world.invoke('custom_sheet_fill', first.input),
            { code: 'lineFill.stalePreview' },
            'changed source was committed without fresh review',
          );
          const unchangedCells = await preview(target);
          await world.invoke('custom_pattern_update', {
            recordId: source,
            expectedRevision: 1,
            patch: { [field('pattern_name')]: 'Renamed pattern' },
          });
          await assert.rejects(
            world.invoke('custom_sheet_fill', unchangedCells.input),
            { code: 'lineFill.stalePreview' },
          );
          const confirmed = await preview(target);
          assert.deepEqual(confirmed.rows, unchangedCells.rows);
          const key = randomUUID();
          const receipt = await world.invoke(
            'custom_sheet_fill',
            confirmed.input,
            { idempotencyKey: key },
          );
          assert.equal(receipt.outcome, 'succeeded');
          assert.deepEqual(
            (
              await world.invoke('custom_sheet_fill', confirmed.input, {
                idempotencyKey: key,
              })
            ).trust,
            receipt.trust,
          );
          const generated = (receipt.capabilityResult as { lines: string[] })
            .lines;
          assert.equal(generated.length, 4);
          const line = (
            await world.invoke('custom_sheet_lines_update', {
              recordId: generated[0]!,
              expectedRevision: 1,
              patch: { [field('sheet_lines_note')]: 'Checked' },
            })
          ).readBack!;
          assert.equal(line.values[field('sheet_lines_amount')], '5.63');
          await world.invoke('custom_sheet_update', {
            recordId: target,
            expectedRevision: confirmed.input.expectedRevision + 1,
            patch: { [field('sheet_ordered')]: '18' },
          });
          for (const recordId of generated)
            await world.invoke('custom_sheet_lines_archive', {
              recordId,
              expectedRevision: recordId === line.recordId ? line.revision : 1,
            });
          const refill = await preview(target);
          assert.equal(
            refill.rows[0]?.values[field('sheet_lines_amount')],
            '11.25',
          );
          const second = await world.invoke('custom_sheet_fill', refill.input);
          const regenerated = (second.capabilityResult as { lines: string[] })
            .lines;
          assert.equal(regenerated.length, 4);
          // A second real activation retains the data and recompiles the same fill.
          const clerkA = await who('manager'),
            clerkB = await who('buyer');
          assert.notEqual(clerkA.principal, clerkB.principal);
          const { tenantId, environmentId } = runtime.identity;
          await pool.query(
            `INSERT INTO platform.current_policy_memberships (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
        SELECT tenant_id,environment_id,gen_random_uuid(),$4,role_id,legal_entity_id FROM platform.current_policy_memberships m
        WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.current_policy_memberships b WHERE b.tenant_id=m.tenant_id AND b.environment_id=m.environment_id AND b.principal_id=$4 AND b.role_id=m.role_id AND b.revoked_at IS NULL)`,
            [tenantId, environmentId, clerkA.principal, clerkB.principal],
          );
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: slug,
            compiledApplication: compiledApplication as never,
          });
          try {
            const drafted = await opened.service.draft(
              equipment,
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
          } finally {
            await opened.close();
          }
          assert.notEqual((await who('buyer')).release, clerkA.release);
          await assert.rejects(
            preview(target, 'buyer'),
            { code: 'lineFill.targetNotEmpty' },
            'another release and principal lost the live fill claim',
          );
          await assert.rejects(
            world.invoke('custom_sheet_fill', confirmed.input, {
              actor: 'buyer',
            }),
            { code: 'lineFill.targetNotEmpty' },
          );
          await assert.rejects(
            world.invoke(
              'custom_sheet_lines_restore',
              {
                recordId: line.recordId,
                expectedRevision: line.revision + 1,
              },
              { actor: 'buyer', channel: 'AGENT' },
            ),
            new LineFillRefusal('lineFill.targetNotEmpty'),
            'an archived line from an earlier fill was restored beside a live generation',
          );
          const currentLine = regenerated[0]!;
          await world.invoke('custom_sheet_lines_archive', {
            recordId: currentLine,
            expectedRevision: 1,
          });
          const restored = await world.invoke('custom_sheet_lines_restore', {
            recordId: currentLine,
            expectedRevision: 2,
          });
          assert.equal(
            restored.readBack!.values[field('sheet_lines_amount')],
            '11.25',
          );
          const lineTable = await tableHolding(pool, currentLine);
          const live = await pool.query<{ record_id: string }>(
            `SELECT record_id FROM north_star_module.${escapeIdentifier(lineTable)}
               WHERE record_id = ANY($1::uuid[]) AND archived_at IS NULL`,
            [[...generated, ...regenerated]],
          );
          assert.deepEqual(
            live.rows.map((r) => r.record_id).sort(),
            [...regenerated].sort(),
          );
          const count = await pool.query(
            'SELECT count(*)::int AS n FROM platform.line_fill_claims WHERE target_id=$1',
            [target],
          );
          assert.equal(count.rows[0].n, 8);
          const frozen = await sheet(source);
          await world.invoke('custom_sheet_action_close', {
            recordId: frozen,
            expectedRevision: 1,
          });
          await assert.rejects(preview(frozen), {
            code: 'lineFill.stateRefused',
          });

          const uiTarget = await sheet(source);
          const pageUrl =
            '/?' +
            new URLSearchParams({
              surface: id('surface', 'sheet_detail'),
              record: uiTarget,
              [id('parameter', 'sheet_get_legal_entity_scope')]: COMPANY,
            });
          const gateways = {
            queryGateway: runtime.queryGateway,
            operationGateway: runtime.operationGateway,
            operationMediation: runtime.operationMediation,
            stepButtons: runtime.stepButtons,
          };
          const page = await runtime.entry.run(cookie('manager'), (view) =>
            renderSurfaceRuntimeWithData(view, pageUrl, gateways),
          );
          assert.equal(page.statusCode, 200);
          assert.ok(
            page.html.includes('>Fill lines</button>'),
            'draft record offers the fill',
          );
          const post = (input: Record<string, string>) =>
            runtime.entry.run(cookie('manager'), (view) =>
              submitSurfaceRuntimeIntent(view, pageUrl, input, gateways),
            );
          const review = await post({
            stepButton: placedButton('fillLines', 'custom_sheet', 'detail'),
            stepStage: 'review',
            'ask:from': fill.id,
          });
          assert.equal(review.statusCode, 200);
          assert.ok(review.html.includes('>5.63</td>'));
          const confirmedForm = engineForm(review.html, 'review');
          const added = await post(confirmedForm);
          assert.equal(added.statusCode, 200);
          assert.match(
            added.html,
            /data-step-done>\d+ lines? (?:was|were) added/u,
          );
          // The same form again adds nothing and says so.
          assert.match(
            (await post(confirmedForm)).html,
            /done already by this very form/u,
          );
          await assert.rejects(preview(uiTarget), {
            code: 'lineFill.targetNotEmpty',
          });

          // STANDING-YES-1: it is whole in one transaction.
          const whole = await sheet(source);
          await joinedOnce(
            runtime,
            'fillLines',
            {
              entityId: id('entity', 'sheet'),
              recordId: whole,
              company: COMPANY,
            },
            { from: fill.id },
            async () => {
              try {
                await preview(whole);
                return 0;
              } catch (e) {
                assert.ok(e instanceof LineFillRefusal, String(e));
                return 1;
              }
            },
          );

          const other = randomUUID();
          await world.invoke('legal_entity_create', {
            recordId: other,
            values: {
              'northstar.app:field.legal_entity_code': 'SOUTH',
              'northstar.app:field.legal_entity_name': 'South',
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
              'northstar.app:field.legal_entity_is_default': false,
            },
          });
          const foreign = await pattern(other),
            archived = await pattern();
          await world.invoke('custom_pattern_archive', {
            recordId: archived,
            expectedRevision: 1,
          });
          const probe = await sheet(source);
          const table = await tableHolding(pool, probe);
          const column = await pool.query<{ name: string }>(
            `SELECT a.attname AS name FROM pg_attribute a WHERE a.attrelid=$1::regclass AND a.atttypid='uuid'::regtype AND a.attnum>0 AND NOT a.attisdropped`,
            ['north_star_module.' + table],
          );
          let link: string | undefined;
          for (const { name } of column.rows) {
            const row = await pool.query(
              'SELECT ' +
                escapeIdentifier(name) +
                ' AS id FROM north_star_module.' +
                escapeIdentifier(table) +
                ' WHERE record_id=$1',
              [probe],
            );
            if (row.rows[0].id === source) link = name;
          }
          assert.ok(link);
          const pointAt = async (sourceId: string) => {
            // Simulate legacy or inconsistent references, even where today's FK
            // prevents a normal caller from creating them in the first place.
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role='replica'",
              );
              await client.query(
                'UPDATE north_star_module.' +
                  escapeIdentifier(table) +
                  ' SET ' +
                  escapeIdentifier(link) +
                  '=$1 WHERE record_id=$2',
                [sourceId, probe],
              );
              await client.query('COMMIT');
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          const refusal = async () => {
            try {
              await preview(probe);
              return null;
            } catch (e) {
              assert.ok(e instanceof LineFillRefusal, String(e));
              return JSON.stringify({
                status: e.status,
                code: e.code,
                message: e.message,
                details: e.details,
              });
            }
          };
          await pointAt(randomUUID());
          const missing = await refusal();
          assert.ok(missing?.includes('lineFill.sourceUnavailable'));
          await pointAt(foreign);
          assert.equal(
            await refusal(),
            missing,
            'foreign template leaked into the review',
          );
          await pointAt(archived);
          assert.equal(await refusal(), missing);
          await pointAt(source);
          assert.equal((await preview(probe)).rows.length, 4);
          const revoked = await pool.query(
            'DELETE FROM platform.current_policy_permission_grants WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3',
            [tenantId, environmentId, id('permission', 'pattern_read')],
          );
          assert.ok(revoked.rowCount);
          assert.equal(await refusal(), missing);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
