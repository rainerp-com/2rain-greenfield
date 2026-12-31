/**
 * PROOF-1: a blank company set up only by the ways its owner has. Every change
 * of the application is drafted by the functions behind Customize's own forms,
 * saved, approved and made live by the Customize service; every record, price
 * and invoice goes through the operation its page presses. Nothing here writes
 * a table. One thing is not real: the clock of bookings and of a charge
 * review, because nobody can wait two months for a bill.
 *
 * Hires and pumps are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { resolveTypedEntry } from '../../packages/canonical-model/src/date-time-field.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  moveDeclaresLinkedStep,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome, previewPosting } from './billing-drafts-world.js';
import { installableRelease } from './combined-business.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { N, ZONE, field, relation, type Json } from './proof-names.js';
import { composeSteps, type Step } from './three-in-one-setup.js';

export * from './proof-names.js';
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** The instant of a wall-clock time in the company's zone. */
export const at = (civil: string) => {
  const read = resolveTypedEntry(civil, ZONE);
  assert.ok(read.status === 'resolved', civil);
  return Date.parse(read.instant);
};
export const when = (civil: string) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil,
  zone: ZONE,
});
export const words = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ');

/** The steps tried one after the other, and each draft as its form sends it:
 * the Customize service itself records what a posting is pinned to. */
function composedAsDrafted(steps: readonly Step[]) {
  const drafts: CustomizationPatch[] = [];
  const made = composeSteps(
    steps.map((step) => ({
      name: step.name,
      draft: (authored: Json) => {
        const draft = step.draft(authored);
        // A second button for the same document names its IDs where a design is
        // compiled; saved, the service gives them, and refuses them from a form.
        const asSent = { ...(draft as Json) };
        delete asSent.ids;
        drafts.push(asSent as unknown as CustomizationPatch);
        return draft;
      },
    })),
  );
  return { ...made, drafts };
}

/** What reads the present for a hire and its charge. */
const CLOCKED = [
  'billing_quote_terms',
  'billing_quote_terms_page',
  'billing_quote_terms_for',
  'booking_owner_live',
  'booking_owner_usage',
  'booking_owner_page',
];

/** What Customize takes as a change of its own, never inside a set. */
const ALONE = new Set([
  'addValidation',
  'guardMove',
  'saveLogicBlock',
  'saveWorkflow',
]);

type Database = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];

/** The world, for as long as its database lives. */
export async function openProofWorld(
  { connection, pool }: Database,
  slug: string,
  first: readonly Step[],
  /** BATCH-277: what the company was installed with, before the first change. */
  installed: readonly Step[] = [],
  /** Papers can be made and read back. */
  papers = false,
) {
  if (papers)
    await pool.query(
      "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
    );
  const options = {
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: slug,
  };
  const application = {
    ...options,
    ...(installed.length && {
      compiledApplication: installableRelease(
        composedAsDrafted(installed).drafts,
      ),
    }),
  };
  const app = await startComposedApplication({
    ...application,
    ...(papers && { documentDemoScanner: true }),
    port: 0,
  });
  const opened = await openCustomizeService(application);
  const close = async () => {
    await opened.close();
    await app.close();
  };
  try {
    let steps = [...installed, ...first];
    let made = composedAsDrafted(steps);
    const saveOne = async (members: readonly CustomizationPatch[]) => {
      const change = await opened.service.draft(
        (members.length === 1
          ? members[0]!
          : { kind: 'changeSet', patches: members }) as CustomizationPatch,
        'visualBuilder',
      );
      assert.ok(change.status === 'drafted', JSON.stringify(change));
      await opened.service.approve(change.patchId);
      const live = await opened.service.activate(change.patchId);
      assert.equal(live.status, 'activated', JSON.stringify(live));
    };
    /** Saved, approved, live: as one change, but each rule of what must be
     * true in a change of its own, as the service asks it. */
    const save = async (patches: readonly CustomizationPatch[]) => {
      let together: CustomizationPatch[] = [];
      const flush = async () => {
        if (together.length) await saveOne(together);
        together = [];
      };
      for (const patch of patches) {
        if (ALONE.has(patch.kind)) {
          await flush();
          await saveOne([patch]);
        } else {
          const members = patch.kind === 'changeSet' ? patch.patches : [patch];
          // One change takes at most 100 members; the next one takes the rest.
          if (together.length + members.length > 100) await flush();
          together.push(...members);
        }
      }
      await flush();
    };
    /** More changes, drafted on what is live; `instead` of the last one, which
     * is rolled back first. */
    const ship = async (more: readonly Step[], instead?: 'instead') => {
      const kept = instead ? steps.slice(0, -1) : steps;
      const before = kept.length;
      steps = [...kept, ...more];
      made = composedAsDrafted(steps);
      // The clock is no table of a release, so it is put away meanwhile.
      const { rows } = await pool.query<{ instant: Date }>(
        'SELECT instant FROM public.booking_test_clock',
      );
      // What is under way is asked while a design goes live: it stands still.
      await bookingNow(`'${rows[0]!.instant.toISOString()}'::timestamptz`);
      await pool.query('DROP TABLE public.booking_test_clock');
      if (instead)
        assert.equal((await opened.service.rollback()).status, 'rolledBack');
      await save(made.drafts.slice(before));
      await startClock(rows[0]!.instant);
      await bookingNow(NOW);
    };
    const NOW = '(SELECT instant FROM public.booking_test_clock)';
    const bookingNow = (now: string) =>
      pool.query(
        `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT ${now} $$`,
      );
    const startClock = async (instant: Date) => {
      await pool.query(
        'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
      );
      await pool.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
        instant,
      ]);
    };
    await save(made.drafts.slice(installed.length));

    // The test clock: bookings, and the day a charge review reads.
    await startClock(new Date());
    await bookingNow(NOW);
    // Every read of "now" that a hire, its charge and its invoice share takes
    // the test's clock, so they agree on the day as they do on a real one.
    const { rows: timed } = await pool.query<{ sql: string }>(
      `SELECT pg_get_functiondef(p.oid) AS sql
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE (n.nspname='platform' AND p.proname = ANY($1))
           OR (n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
               AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp')`,
      [CLOCKED],
    );
    for (const { sql } of timed) {
      const reads = CLOCKED.some((name) => sql.includes(`platform.${name}(`))
        ? /statement_timestamp\(\)/gu
        : /(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu;
      const own = sql.replace(reads, NOW);
      assert.notEqual(own, sql, sql.slice(0, 120));
      await pool.query(own);
    }
    const clock = (instant: number | string) =>
      pool.query('UPDATE public.booking_test_clock SET instant=$1', [
        new Date(
          typeof instant === 'number' ? instant : at(instant),
        ).toISOString(),
      ]);

    const world = worldOver(app.runtime, String(connection.database));
    const press = async (operation: string, input: Json) => {
      const done = await world.invoke(operation, input as never);
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return done;
    };
    /** A press that may be refused: its code and sentence, or 'succeeded'. */
    const tried = (operation: string, input: Json) =>
      outcome(world.invoke(operation, input as never));
    const shared = ['party', 'item', 'location', 'legal_entity'];
    const create = async (
      type: string,
      values: Json,
      links: Record<string, string> = {},
    ) => {
      const recordId = randomUUID();
      await press(`${type}_create`, {
        recordId,
        ...(!shared.includes(type) && { legalEntityId: COMPANY }),
        values: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([k, v]) => [relation(`${type}_${k}`), v]),
        ),
      });
      return recordId;
    };
    const revision = async (type: string, recordId: string) =>
      (await world.read(type, recordId)).revision;
    const onRecord = async (type: string, recordId: string, args?: Json) => ({
      recordId,
      expectedRevision: await revision(type, recordId),
      ...(args && { arguments: args }),
    });
    const edit = async (type: string, recordId: string, values: Json) =>
      press(`${type}_update`, {
        ...(await onRecord(type, recordId)),
        patch: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
        ),
      });
    /** One move of a record, reviewed first where it also moves another one,
     * as its page does; `args` where its page asks something. */
    const move = async (
      type: string,
      recordId: string,
      action: string,
      args?: Json,
    ) => {
      const operation = `${type}_action_${action}`;
      const alsoMoves = await app.runtime.entry.run(MANAGER, (view) =>
        Promise.resolve(
          moveDeclaresLinkedStep(view, `${N}operation.${operation}`),
        ),
      );
      if (!alsoMoves)
        return press(operation, await onRecord(type, recordId, args));
      const reviewed = await app.runtime.entry.run(MANAGER, (view) =>
        app.runtime.operationGateway.prepareMoveReview(
          view,
          app.runtime.operationMediation.issueInvocation(view, 'UI'),
          `${N}operation.${operation}`,
          recordId,
          COMPANY,
        ),
      );
      if (!reviewed.grant)
        throw new Error(
          `refused at the review: ${JSON.stringify(
            reviewed,
            (_, one: unknown) =>
              // The sentence of a refusal is no field of its own.
              one instanceof Error ? { ...one, message: one.message } : one,
          )}`,
        );
      const done = await app.runtime.entry.run(MANAGER, (view) =>
        app.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${N}operation.${operation}`,
            input: reviewed.input ?? null,
            idempotencyKey: randomUUID(),
            confirmationGrant: reviewed.grant ?? null,
          },
          app.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return done;
    };
    const state = async (type: string, recordId: string) => {
      const { values } = await world.read(type, recordId);
      return String(values[`${N}derived_state_field.machine.${type}`]).split(
        `state.${type}_`,
      )[1];
    };
    let parties = 0;
    const party = (name: string) =>
      create('party', { number: `C-${String((parties += 1))}`, name });

    /** Books as the company page's two tasks start them. */
    const books = async () => {
      const company = async (args: Json) => ({
        recordId: COMPANY,
        expectedRevision: await revision('legal_entity', COMPANY),
        arguments: args,
      });
      await press(
        'bookkeeping_books_start_set',
        await company({ date: '2020-01-01', expectedPrior: '' }),
      );
      await press(
        'bookkeeping_chart_setup',
        await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }),
      );
    };

    const urlOf = (type: string, recordId: string) => {
      const url = new URL('/', app.baseUrl);
      url.searchParams.set('surface', `${N}surface.${type}_detail`);
      url.searchParams.set('record', recordId);
      url.searchParams.set(
        `${N}parameter.${type}_get_legal_entity_scope`,
        COMPANY,
      );
      return url;
    };
    /** The record's own page, as words. */
    const page = async (type: string, recordId: string) =>
      words(await (await fetch(urlOf(type, recordId), MANAGER)).text());

    /**
     * Prices of a rule, published by its own action from a record's proposal
     * field; `customer` for a price of that customer's own.
     */
    const publish = async (
      type: string,
      holder: string,
      planId: string,
      values: Record<string, string>,
      {
        from = '2020-01-01T00:00:00.000Z',
        until,
        customer,
        own,
        version = randomUUID().slice(0, 8),
        currency = 'CAD',
      }: {
        readonly from?: string;
        readonly until?: string;
        readonly customer?: string;
        /** A price agreed for this record alone. */
        readonly own?: true;
        readonly version?: string;
        readonly currency?: string;
      } = {},
    ) => {
      const plan = BillingPlanSchema.parse(
        (
          made.authored.billingPlans as { id: string; bindings?: unknown }[]
        ).find((p) => p.id === planId && p.bindings),
      );
      // The binding names its own actions, and the field a proposal is typed in.
      const action = String(
        plan.bindings![
          customer || own ? 'overrideOperationId' : 'publishOperationId'
        ],
      ).split(':operation.')[1]!;
      const proposal = action
        .slice(type.length + 1)
        .replace(/_(?:publish|override)$/u, '_proposal');
      await edit(type, holder, {
        [proposal]: JSON.stringify({
          schemaVersion: 'northstar.billing-rate-table/v1',
          version,
          currency,
          selector: customer
            ? { kind: 'customer', customerId: customer }
            : own
              ? { kind: 'record', recordId: holder }
              : { kind: 'base' },
          planDigest: compileRatePlan(plan).digest,
          effectiveFrom: from,
          ...(until && { effectiveEnd: until }),
          values,
        }),
      });
      await press(action, await onRecord(type, holder));
    };

    const generate = async (type: string, recordId: string) =>
      tried(`${type}_billing_generate`, await onRecord(type, recordId));
    /** A record's charges: the live lines on invoices that are not void. */
    const charges = async (
      recordId: string,
      invoiceType = 'custom_hire_invoice',
    ) => {
      const { rows } = await pool.query<{
        cents: string;
        component: string;
        line: string;
        invoice: string;
        from: Date;
        to: Date;
      }>(
        `SELECT l.cents::text, l.component_id AS component, l.line_id::text AS line,
                  s.document_id::text AS invoice, l.period_start AS "from", l.period_end AS "to"
             FROM platform.billing_charge_lines l
             JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
             JOIN platform.open_item_supplied_lines i USING (tenant_id,environment_id,line_id)
            WHERE s.service_record=$1 AND i.released_at IS NULL
            ORDER BY l.period_start, l.component_id, l.cents DESC`,
        [recordId],
      );
      const live = new Set<string>();
      for (const invoice of new Set(rows.map((r) => r.invoice)))
        for (const line of await linesOf(invoiceType, invoice))
          live.add(line.recordId);
      return rows.filter((r) => live.has(r.line));
    };
    const amounts = async (recordId: string) =>
      (await charges(recordId)).map((c) => (Number(c.cents) / 100).toFixed(2));

    const linesOf = (invoiceType: string, invoice: string) =>
      world.list(`${N}query.${invoiceType}_lines_list`, {
        parentScope: {
          recordId: invoice,
          relationId: relation(`${invoiceType}_lines_parent`),
        },
      });
    /** Dates and issues a drafted invoice at the total its page shows. */
    const issue = async (type: string, invoice: string, day: string) => {
      await edit(type, invoice, { document_date: day });
      const lines = await linesOf(type, invoice);
      const total = lines.reduce(
        (sum, { values }) =>
          sum + Math.round(Number(values[field(`${type}_lines_amount`)]) * 100),
        0,
      );
      const { postingDigest } = await previewPosting(
        pool,
        world,
        `${type}_action_issue`,
        invoice,
      );
      return tried(
        `${type}_action_issue`,
        await onRecord(type, invoice, {
          total: String(total / 100),
          postingDigest,
          lineSetDigest: openItemLineSetDigest(
            lines.map(({ recordId, revision }) => ({ recordId, revision })),
          ),
        }),
      );
    };
    const voided = async (type: string, invoice: string) =>
      tried(`${type}_action_void`, await onRecord(type, invoice, {}));

    return {
      app,
      pool,
      world,
      service: opened.service,
      authored: () => made.authored,
      ship,
      clock,
      press,
      tried,
      create,
      revision,
      onRecord,
      edit,
      move,
      state,
      party,
      books,
      page,
      urlOf,
      publish,
      generate,
      charges,
      amounts,
      linesOf,
      issue,
      voided,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
export type ProofWorld = Omit<
  Awaited<ReturnType<typeof openProofWorld>>,
  'close'
>;

/** One database with these steps live; each file shares one among its tests. */
export const withProofWorld = (
  slug: string,
  steps: readonly Step[],
  run: (world: ProofWorld) => Promise<void>,
  installed: readonly Step[] = [],
  papers = false,
) =>
  withEphemeralPostgres(
    slug,
    async (database) => {
      const { close, ...world } = await openProofWorld(
        database,
        slug,
        steps,
        installed,
        papers,
      );
      try {
        await run(world);
      } finally {
        await close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
/** A booking step's answer. */
export interface Booked {
  readonly bookingId: string;
  readonly revision: number;
}
export type Input = Record<string, ImmutableJsonValue>;
