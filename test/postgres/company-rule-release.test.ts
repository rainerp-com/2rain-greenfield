// postgres-suite: postgres-302 (estimate 420 s)
/**
 * COMPANY-RULES-1 slice 1 on PostgreSQL: customer A puts a rule on, takes it
 * off and puts it on again, beside customer B in one database. B's release,
 * every artifact digest of it, its definition's bytes and its live pointer stay
 * what they were. A's release with a rule passes the release check, in which
 * the rule would propose nothing. An action with a rule is done only with the
 * yes of its review; an ordinary save never meets the rule. The press itself is
 * `company-rule-press.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import {
  cleaningRule,
  hireAuthored,
  hireDesign,
  HIRE,
  raiseOf,
  RETURNED_OP,
  takeOffCleaningRule,
} from '../helpers/company-rule-fixture.js';
import { hirePresses } from '../helpers/company-rule-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const stateField = (local: string) =>
  `northstar.app:derived_state_field.machine.${local}`;

/** The release check makes up a hire of up to a thousand million hours: this
 * rule proposes nothing for it, and must be admitted all the same. */
const rule = cleaningRule({
  block: {
    body: 'const over = input.hours > 2500 && input.hours <= 90000; return { service: over, charge: over };',
  },
});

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
          const world = worldOver(
            app.runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          return {
            app,
            opened,
            ship,
            stored,
            world,
            ...hirePresses(app.runtime as never, world, pool, tenantId),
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
            rule,
            'conversationalAi',
          );
          assert.equal(
            byAssistant.status === 'unsupported' &&
              byAssistant.missingCapability,
            'company rules here',
          );

          const drafted = await a.ship(rule);
          assert.match(
            drafted.renderedDiff,
            /Adds company rule “Cleaning rule”/u,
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
          // Never without the review: an ordinary grant is refused.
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

          // Customer B beside it: its own action makes its record as before,
          // once, with no word of a rule; A cannot ask about B's hire.
          const own = await b.world.create('custom_hire', {
            name: 'B1',
            hours_used: '300',
            charge_quantity: '1',
            cleaning_price: '150',
            returned_on: '2026-12-23',
          });
          await assert.rejects(a.review(RETURNED_OP, own.recordId));
          const pressB = () => b.page('custom_hire', RETURNED_OP, own.recordId);
          const shown = await pressB();
          assert.equal(shown.statusCode, 200, shown.html);
          assert.doesNotMatch(shown.text, /rule|still stands/iu);
          assert.ok((await shown.confirm()).statusCode < 400);
          assert.equal((await b.raised(own.recordId)).length, 1);
          await b.world.invoke('custom_hire_action_reopen', {
            recordId: own.recordId,
            expectedRevision: (await b.world.read('custom_hire', own.recordId))
              .revision,
          });
          const refused = await pressB();
          assert.equal(
            refused.statusCode,
            422,
            'customer B’s own action goes on over a charge that stands',
          );
          assert.match(refused.text, /already raised one/u);
          assert.equal(await b.stage('custom_hire', own.recordId), 'out');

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
          await a.ship(rule);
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
