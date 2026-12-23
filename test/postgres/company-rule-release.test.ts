// postgres-suite: postgres-302 (estimate 240 s)
/**
 * COMPANY-RULES-1 slice 1 on PostgreSQL: customer A puts a rule on, takes it
 * off and puts it on again, beside customer B in one database. B's release,
 * every artifact digest of it, its definition's bytes and its live pointer stay
 * what they were. A's release with a rule passes the release check, in which
 * the rule would propose nothing. Until the press can ask a rule (slice 2), an
 * action with a rule offers no yes and does nothing; an ordinary save never
 * meets the rule.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { RULE_NOT_ASKED } from '../../packages/postgres-provider/src/linked-step-runner.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  cleaningRule,
  hireAuthored,
  hireDesign,
  HIRE,
  raiseOf,
  RETURNED_OP,
  takeOffCleaningRule,
} from '../helpers/company-rule-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const stateField = (local: string) =>
  `northstar.app:derived_state_field.machine.${local}`;

test(
  'customer A puts a rule on, takes it off and puts it on again, and customer B’s stored release stays byte for byte the same',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'company-rule-release',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const closing: (() => Promise<unknown>)[] = [];
        const customer = async (tenantSlug: string) => {
          const options = { databaseUrl, tenantSlug };
          const app = await startComposedApplication({ ...options, port: 0 });
          closing.push(() => app.close());
          const opened = await openCustomizeService(options);
          closing.push(() => opened.close());
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const live = await opened.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated');
            return drafted;
          };
          const { tenantId, environmentId } = app.runtime.identity;
          /** Everything stored of the live release, read from the tables. */
          const stored = async () =>
            (
              await pool.query<{
                release: string;
                root: string;
                fence: string;
                definition: string;
                artifacts: string[];
              }>(
                `SELECT p.release_id::text AS release, r.content_hash AS root, p.fence::text AS fence,
                        encode(sha256(convert_to(platform.document_app($1,$2,p.release_id)::text,'UTF8')),'hex') AS definition,
                        (SELECT array_agg(l.artifact_kind||' '||l.content_hash||' '||encode(sha256(b.canonical_bytes),'hex') ORDER BY l.artifact_kind, l.content_hash)
                           FROM platform.tenant_release_artifact_links l JOIN platform.release_artifact_blobs b USING (content_hash)
                          WHERE (l.tenant_id,l.environment_id,l.release_id)=(p.tenant_id,p.environment_id,p.release_id)) AS artifacts
                   FROM platform.active_release_pointers p
                   JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
                  WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
                [tenantId, environmentId],
              )
            ).rows[0]!;
          return {
            app,
            opened,
            ship,
            stored,
            world: worldOver(
              app.runtime,
              String(connection.database),
              databaseUrl,
              tenantSlug,
            ),
          };
        };
        try {
          const a = await customer('rule-a');
          const b = await customer('rule-b');
          await a.ship({ kind: 'changeSet', patches: hireDesign() });
          await b.ship({
            kind: 'changeSet',
            patches: [
              ...hireDesign(),
              {
                kind: 'addLinkedStep',
                entity: HIRE,
                action: 'Returned',
                operation: raiseOf(hireAuthored()),
              },
            ],
          });
          const [plain, other] = [await a.stored(), await b.stored()];
          assert.ok(other.artifacts.length > 5, 'B’s artifacts were not read');

          // The assistant writes none, and nobody makes one of a set.
          const byAssistant = await a.opened.service.draft(
            cleaningRule(),
            'conversationalAi',
          );
          assert.equal(
            byAssistant.status === 'unsupported' &&
              byAssistant.missingCapability,
            'company rules here',
          );

          const drafted = await a.ship(cleaningRule());
          assert.match(
            drafted.renderedDiff,
            /Adds company rule “Cleaning rule”/u,
          );
          assert.match(
            drafted.renderedDiff,
            /This version cannot ask the rule yet: while the rule is on, nobody can do “Returned” on a Hire/u,
          );
          assert.match(
            drafted.renderedDiff,
            /Example “250 hours”: Hours used 250: nothing to add\./u,
          );
          const ruled = await a.stored();
          assert.notEqual(ruled.definition, plain.definition);
          assert.deepEqual(await b.stored(), other, 'B changed with A’s rule');

          // An ordinary save never meets the rule, with the hours left empty.
          const { world } = a;
          const loader = await world.create('custom_loader', {
            name: 'Loader 7',
          });
          const hire = await world.create(
            'custom_hire',
            {
              name: 'Hire 1',
              hours_used: '251',
              charge_quantity: '1',
              cleaning_price: '150',
              returned_on: '2026-12-23',
            },
            { loader: loader.recordId },
          );
          await world.create('custom_hire', { name: 'No hours yet' });
          // The press: no yes while the rule cannot be asked, and no change.
          const press = () =>
            a.app.runtime.entry.run(MANAGER, (view) =>
              a.app.runtime.operationGateway.prepareMoveReview(
                view,
                a.app.runtime.operationMediation.issueInvocation(view, 'UI'),
                RETURNED_OP,
                hire.recordId,
                COMPANY,
              ),
            );
          const asked = await press();
          assert.equal(
            asked.grant,
            undefined,
            'an action with a rule offered a yes although nobody asked the rule',
          );
          assert.equal(asked.review.linkedSteps, undefined);
          assert.deepEqual(
            [
              asked.review.moveLines?.map(({ outcome, message }) => [
                outcome,
                message,
              ]),
              asked.review.actionLines?.map(({ outcome, refusal }) => [
                outcome,
                (refusal as Error).message,
              ]),
            ],
            [[['rule', RULE_NOT_ASKED]], [['rule', RULE_NOT_ASKED]]],
          );
          await assert.rejects(
            world.invoke('custom_hire_action_returned', {
              recordId: hire.recordId,
              expectedRevision: hire.revision,
            }),
            'the action ran without its review',
          );
          const stage = async (local: string, recordId: string) =>
            (await world.read(local, recordId)).values[stateField(local)];
          assert.equal(
            await stage('custom_hire', hire.recordId),
            'northstar.app:state.custom_hire_out',
          );
          assert.equal(
            await stage('custom_loader', loader.recordId),
            'northstar.app:state.custom_loader_ready',
          );

          // Off: the definition is what it was, and the action works again.
          await a.ship(takeOffCleaningRule);
          const off = await a.stored();
          assert.equal(
            off.definition,
            plain.definition,
            'taking the rule off left something in the definition',
          );
          assert.deepEqual(
            await b.stored(),
            other,
            'B changed with the removal',
          );
          const returned = await world.invoke('custom_hire_action_returned', {
            recordId: hire.recordId,
            expectedRevision: hire.revision,
          });
          assert.equal(returned.outcome, 'succeeded');
          assert.equal(
            await stage('custom_loader', loader.recordId),
            'northstar.app:state.custom_loader_ready',
          );
          // And on again: the same definition as before.
          await a.ship(cleaningRule());
          assert.equal((await a.stored()).definition, ruled.definition);
          assert.deepEqual(
            await b.stored(),
            other,
            'B changed with the rule again',
          );
        } finally {
          for (const close of closing.reverse()) await close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
