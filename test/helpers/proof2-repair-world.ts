/**
 * PROOF-2: a company whose owner's changes are compiled as the installed
 * application, worked over the operations its pages press. A person's review
 * comes before each press that posts, as on the page. Two things are the
 * test's own: the day the program reads, and the hours of the time clock.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { outcome } from './billing-drafts-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { N, entity, field, relation, type Json } from './proof-names.js';
import { composeSteps, initialOf, type Step } from './three-in-one-setup.js';

const as = (actor: DemoActor) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
const SHARED = ['party', 'party_role', 'item', 'location', 'legal_entity'];
const NOW = '(SELECT instant FROM public.proof_clock)';
/** The instant its books stand at: a paper of today is dated by it. The day of
 * the machine is another one when a test goes on past the company's midnight. */
let stands: number | null = null;
export const booksNow = () => stands ?? Date.now();
type Database = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];

async function openRepairWorld(
  { connection: c, pool }: Database,
  slug: string,
  steps: readonly Step[],
  place?: Parameters<typeof initialOf>[1],
  /** Papers can be made and read back. */
  papers = false,
) {
  const made = composeSteps(steps);
  if (papers)
    await pool.query(
      "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
    );
  const app = await startComposedApplication({
    compiledApplication: initialOf(made, place).compiled,
    databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
    ...(papers && { documentDemoScanner: true }),
    port: 0,
    tenantSlug: slug,
  });
  const { runtime } = app;

  // Every "today" of the books and of what is due is the test's own instant.
  await pool.query(
    'CREATE TABLE public.proof_clock(instant timestamptz NOT NULL)',
  );
  stands = Date.now();
  await pool.query('INSERT INTO public.proof_clock VALUES ($1)', [
    new Date(stands),
  ]);
  await pool.query('GRANT SELECT ON public.proof_clock TO PUBLIC');
  const { rows: timed } = await pool.query<{ sql: string }>(
    `SELECT pg_get_functiondef(p.oid) AS sql
       FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
        AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp'`,
  );
  for (const { sql } of timed)
    await pool.query(
      sql.replace(
        /(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu,
        NOW,
      ),
    );
  const clock = (instant: string | null) =>
    pool.query('UPDATE public.proof_clock SET instant=COALESCE($1,now())', [
      instant,
    ]);

  let parties = 0;
  /** The operations and pages of one company. */
  const over = (company: string) => {
    const world = worldOver(runtime, String(c.database), '', slug, company);
    const press = async (operation: string, input: Json, actor?: DemoActor) => {
      const done = await world.invoke(
        operation,
        input as never,
        {
          ...(actor && { actor }),
        } as never,
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return done;
    };
    /** A press that may be refused: its code and sentence, or 'succeeded'. */
    const tried = (operation: string, input: Json, actor?: DemoActor) =>
      outcome(
        world.invoke(
          operation,
          input as never,
          {
            ...(actor && { actor }),
          } as never,
        ),
      );
    const named = (type: string, kind: typeof field, given: Json) =>
      Object.fromEntries(
        Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]),
      );
    const create = async (
      type: string,
      values: Json,
      links: Record<string, string> = {},
    ) => {
      const recordId = randomUUID();
      await press(`${type}_create`, {
        recordId,
        ...(!SHARED.includes(type) && { legalEntityId: company }),
        values: named(type, field, values),
        relations: named(type, relation, links),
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
    const edit = async (
      type: string,
      recordId: string,
      values: Json,
      links?: Record<string, string>,
    ) =>
      press(`${type}_update`, {
        ...(await onRecord(type, recordId)),
        patch: named(type, field, values),
        ...(links && { relations: named(type, relation, links) }),
      });
    const move = async (type: string, recordId: string, action: string) =>
      press(`${type}_action_${action}`, await onRecord(type, recordId));
    /** Reviewed, then confirmed, as the page of a posting action does it. */
    const post = async (operation: string, recordId: string) => {
      const operationId = `${N}operation.${operation}`;
      const reviewed = await runtime.entry.run(as('manager'), (view) =>
        runtime.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          recordId,
          company,
        ),
      );
      const done = await runtime.entry.run(as('manager'), (view) =>
        runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: randomUUID(),
          },
          runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return done;
    };
    const values = async (type: string, id: string) =>
      (await world.read(type, id)).values;
    const value = async (type: string, id: string, name: string) =>
      (await values(type, id))[field(`${type}_${name}`)] ?? null;
    const state = async (type: string, id: string) =>
      String(
        (await values(type, id))[`${N}derived_state_field.machine.${type}`],
      ).split(`state.${type}_`)[1];
    const all = (type: string) => world.list(`${N}query.${type}_list`);
    const linesOf = (type: string, parent: string) =>
      world.list(`${N}query.${type}_list`, {
        parentScope: {
          recordId: parent,
          relationId: relation(`${type}_parent`),
        },
      });
    const party = (name: string) =>
      create('party', { number: `C-${String((parties += 1))}`, name });
    /** A worker of this name, whose record this signed-in person is. The
     * account itself is the deployment's, so it is written as its operator does. */
    const seat = async (actor: DemoActor, name: string) => {
      const person = await party(name);
      await create(
        'party_role',
        { kind: `${N}option.worker`, status: `${N}option.active` },
        { party: person },
      );
      const view = await runtime.entry.run(as(actor), (one) =>
        Promise.resolve({
          t: one.tenantId,
          e: one.environmentId,
          p: one.principalId,
        }),
      );
      await pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`,
        [view.t, view.e, view.p, randomBytes(32), name],
      );
      await pool.query(
        `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,$4,$5,$3)`,
        [view.t, view.e, view.p, entity('party'), person],
      );
      return person;
    };
    /** A page of the application as this person reads it, in words. */
    const page = async (
      surface: string,
      parameters: Readonly<Record<string, string>>,
      actor: DemoActor = 'manager',
    ) => {
      const url = new URL('/', app.baseUrl);
      url.searchParams.set('surface', `${N}surface.${surface}`);
      for (const [name, value] of Object.entries(parameters))
        url.searchParams.set(name, value);
      const html = await (await fetch(url, as(actor))).text();
      return html
        .replace(
          /<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu,
          ' ',
        )
        .replace(/<[^>]+>/gu, ' ')
        .replace(/&quot;|&#34;/gu, '"')
        .replace(/&#39;/gu, "'")
        .replace(/&amp;/gu, '&')
        .replace(/\s+/gu, ' ');
    };
    return {
      company,
      app,
      pool,
      seat,
      page,
      world,
      authored: made.authored as Json,
      clock,
      press,
      tried,
      create,
      revision,
      onRecord,
      edit,
      move,
      post,
      value,
      values,
      state,
      all,
      linesOf,
      party,
      /** What is due, as the Due page reads it. */
      due: () =>
        runtime.entry.run(as('manager'), (view) =>
          runtime.dueAgain.read(view, { company }),
        ),
      archive: async (type: string, id: string) =>
        tried(`${type}_archive`, await onRecord(type, id)),
      restore: (type: string, id: string, expectedRevision: number) =>
        tried(`${type}_restore`, { recordId: id, expectedRevision }),
    };
  };
  /** Another company beside the first; its ID. */
  const secondCompany = async (name: string, code: string) => {
    const first = over(COMPANY);
    return first.create('legal_entity', {
      name,
      code,
      is_default: false,
      status: `${N}option.legal_entity_status_active`,
    });
  };
  return {
    ...over(COMPANY),
    over,
    secondCompany,
    close: () => app.close(),
  };
}
type Opened = Awaited<ReturnType<typeof openRepairWorld>>;
export type RepairWorld = Omit<Opened, 'close'>;
/** What one company's people press and read. */
export type CompanyWorld = ReturnType<Opened['over']>;
/** One database with these steps installed; a file shares one. */
export const withRepairWorld = (
  slug: string,
  steps: readonly Step[],
  run: (world: RepairWorld) => Promise<void>,
  place?: Parameters<typeof initialOf>[1],
  papers = false,
) =>
  withEphemeralPostgres(
    slug,
    async (database) => {
      const { close, ...world } = await openRepairWorld(
        database,
        slug,
        steps,
        place,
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
/** What a refused press says, with its code, or 'done'. */
export const said = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );
