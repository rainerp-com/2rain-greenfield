/**
 * TASKS-RENTAL: the company of `tasks-rental-design.ts`, live on a database by
 * its own drafts, and its two people at their pages: Nora Vale, the owner (the
 * installed owner of the tests), and Theo Marsh, who has the role of the hire
 * desk and no other. The test's clock is moved from day to day of one month.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import { outcome } from './billing-drafts-world.js';
import {
  N,
  at,
  field,
  when,
  withProofWorld,
  type Booked,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import { companyOver } from './proof3-world.js';
import {
  DESK,
  HIRE,
  INVOICE,
  MACHINE,
  RENTAL_STEPS,
} from './tasks-rental-design.js';

/** The month the ten tasks are lived in: day 1 to day 31. */
const MONTH = '2027-07';
export const date = (day: number) => `${MONTH}-${String(day).padStart(2, '0')}`;
export const moment = (day: number, time = '09:00') => `${date(day)}T${time}`;

const headers = (actor: DemoActor) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});

/** What one person does at the pages, with only that person's rights. */
function personAt(
  w: ProofWorld,
  { made }: ReturnType<typeof companyOver>,
  actor: DemoActor,
) {
  const { runtime } = w.app;
  const { entry, operationGateway, operationMediation } = runtime;
  const invoke = (operation: string, input: unknown) =>
    w.world.invoke(operation, input as never, { actor });
  const tried = (operation: string, input: Json) =>
    outcome(invoke(operation, input));
  const press = async (operation: string, input: Json) => {
    const done = await invoke(operation, input);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const create = async (
    type: string,
    values: Json,
    links: Record<string, string> = {},
  ) => {
    const input = made(type, values, links);
    await press(`${type}_create`, input);
    return input.recordId as string;
  };
  const edit = async (
    type: string,
    recordId: string,
    values: Json,
    links: Record<string, string> = {},
  ) =>
    tried(`${type}_update`, {
      ...(await w.onRecord(type, recordId)),
      patch: {
        ...made(type, values).values,
        ...made(type, {}, links).relations,
      },
    });
  /** What the page showed is confirmed, by the grant it was given. */
  const confirm = (operation: string, input: unknown, grant?: string) =>
    outcome(
      entry.run(headers(actor), (view) =>
        operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${N}operation.${operation}`,
            input: (input ?? null) as never,
            idempotencyKey: randomUUID(),
            confirmationGrant: grant ?? null,
          },
          operationMediation.issueInvocation(view, 'UI'),
        ),
      ),
    );
  /** Issue, reviewed as its page reviews it: the total and the entry. */
  const issue = async (
    type: string,
    recordId: string,
    out?: { readonly source: string; readonly applicationId: string },
  ) => {
    const operation = `${type}_action_issue`;
    let shown: Awaited<
      ReturnType<typeof operationGateway.prepareIssueConfirmation>
    >;
    try {
      shown = await entry.run(headers(actor), (view) =>
        operationGateway.prepareIssueConfirmation(
          view,
          `${N}operation.${operation}`,
          recordId,
          COMPANY,
          out,
        ),
      );
    } catch (error) {
      const { code, message } = error as Error & { code?: string };
      return `${String(code)} ${message}`;
    }
    return confirm(operation, shown.review.input, shown.grant);
  };
  const voided = async (type: string, recordId: string) =>
    tried(`${type}_action_void`, await w.onRecord(type, recordId, {}));
  /** A move of a record; where it also does a step elsewhere, reviewed. */
  const move = async (type: string, recordId: string, action: string) =>
    tried(`${type}_action_${action}`, await w.onRecord(type, recordId));
  const reviewMove = (type: string, recordId: string, action: string) =>
    entry.run(headers(actor), (view) =>
      operationGateway.prepareMoveReview(
        view,
        operationMediation.issueInvocation(view, 'UI'),
        `${N}operation.${type}_action_${action}`,
        recordId,
        COMPANY,
      ),
    );
  /** Some of a payment used on a document, and taken back again. */
  const use = async (
    uses: string,
    type: string,
    source: string,
    target: string,
    amount: string,
    applicationId: string = randomUUID(),
  ) =>
    tried(
      `${uses}_create`,
      await w.onRecord(type, source, {
        lines: [{ applicationId, target, amount: String(Number(amount)) }],
      }),
    );
  const release = async (
    uses: string,
    type: string,
    source: string,
    applicationId: string,
  ) =>
    tried(
      `${uses}_archive`,
      await w.onRecord(type, source, { applicationIds: [applicationId] }),
    );
  /** A booking step of a hire; the booking it left behind. */
  const step = async (hire: string, verb: string, args: Json) => {
    const input = await w.onRecord(HIRE, hire, args);
    try {
      const done = await invoke(`${HIRE}_machines_${verb}`, input);
      return done.outcome === 'succeeded'
        ? {
            said: 'succeeded',
            booking: done.capabilityResult as unknown as Booked,
          }
        : { said: JSON.stringify(done) };
    } catch (error) {
      const { code, message } = error as Error & { code?: string };
      return { said: `${String(code)} ${message}` };
    }
  };
  /** A decision on what waits for this person. */
  const decide = (
    approvalId: string,
    decision: 'APPROVED' | 'DECLINED',
    reason: string,
  ) =>
    entry.run(headers(actor), (view) =>
      runtime.recordApprovals.decide(view, approvalId, decision, reason),
    );
  const ask = async (type: string, recordId: string, action: string) => {
    const input = await w.onRecord(type, recordId);
    return entry.run(headers(actor), (view) =>
      runtime.recordApprovals.submit(
        view,
        `${N}operation.${type}_action_${action}`,
        input as never,
        COMPANY,
      ),
    );
  };
  const waiting = () =>
    entry.run(headers(actor), (view) => runtime.recordApprovals.worklist(view));
  const page = async (url: URL) =>
    (await fetch(url, { headers: headers(actor).headers })).text();
  /** What this person's browser posts to a page. */
  const poster = (url: URL) => ({
    post: async (values: Record<string, string>) => {
      const answer = await fetch(url, {
        method: 'POST',
        redirect: 'manual',
        headers: { ...headers(actor).headers, origin: url.origin },
        body: new URLSearchParams(values),
      });
      return { status: answer.status, html: await answer.text() };
    },
  });
  return {
    actor,
    tried,
    press,
    create,
    edit,
    confirm,
    issue,
    voided,
    move,
    reviewMove,
    use,
    release,
    step,
    ask,
    decide,
    waiting,
    page,
    poster,
  };
}
export type Person = ReturnType<typeof personAt>;

export const principalOf = (
  runtime: ProofWorld['app']['runtime'],
  actor: DemoActor,
) =>
  runtime.entry.run(headers(actor), (view) =>
    Promise.resolve(view.principalId as string),
  );
/** The seat of a real owner holds the fixed asset steps; the demo's installed
 * owner does not by itself (FIXED-ASSETS-WIRING-1, ruling F). */
async function ownerSeat({ pool, app }: ProofWorld) {
  const { tenantId, environmentId } = app.runtime.identity;
  const principalId = await principalOf(app.runtime, 'manager');
  for (const name of ['configure', 'depreciate', 'dispose'])
    for (const [permission, resource] of [
      [
        `${N}permission.bookkeeping_fixed_asset_${name}`,
        `${N}entity.legal_entity`,
      ],
      [
        `northstar.ledger:permission.assets_${name}`,
        'northstar.ledger:capability.fixed_assets',
      ],
    ])
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
        [tenantId, environmentId, principalId, permission, resource],
      );
}

export async function rentalOver(w: ProofWorld) {
  const c = companyOver(w);
  const { pool } = w;
  await ownerSeat(w);
  /** Theo's roles that stand now, and how many rights they give. */
  const theosRoles = async () =>
    (
      await pool.query<{ role: string; rights: number }>(
        `SELECT r.role_key AS role, count(g.permission_id)::int AS rights
           FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
           JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
          WHERE m.principal_id=$1 AND m.revoked_at IS NULL AND g.revoked_at IS NULL
            AND m.environment_id IN (SELECT id FROM platform.environments WHERE trial_of IS NULL) GROUP BY 1`,
        [await principalOf(w.app.runtime, 'buyer')],
      )
    ).rows;
  let rights = 0;
  /** Theo has the role of the hire desk and no other. An application that
   * starts gives the demo's people their full role back, so this comes after
   * the last one has started, and is asked again at the end. */
  const deskOnly = async () => {
    await c.role(DESK as never);
    // The ticks of the role, as its version gives them.
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT m.tenant_id,m.environment_id,m.role_id,pair->>0,pair->>1
         FROM platform.current_policy_memberships m
         JOIN platform.active_release_pointers p USING (tenant_id,environment_id),
              jsonb_array_elements(north_star_internal.staff_choice_grants(
                platform.document_app(m.tenant_id,m.environment_id,p.release_id),$2::jsonb)) pair
        WHERE m.principal_id=$1 AND m.revoked_at IS NULL
       ON CONFLICT DO NOTHING`,
      [
        await principalOf(w.app.runtime, 'buyer'),
        JSON.stringify({
          applicationPermissions: DESK.permissions,
          choices: DESK.ticks,
        }),
      ],
    );
    rights = (await theosRoles())[0]!.rights;
    // More than his rights by name, and the three that open the program.
    assert.ok(rights > DESK.permissions.length + 3, String(rights));
    await onlyTheDesk();
  };
  const onlyTheDesk = async () => {
    const roles = await theosRoles();
    assert.equal(roles.length, 1, JSON.stringify(roles));
    assert.match(roles[0]!.role, /Hire desk/u);
    assert.equal(roles[0]!.rights, rights);
  };
  const nora = personAt(w, c, 'manager');
  const theo = personAt(w, c, 'buyer');
  /** A Task of the company page, as Nora confirms it. */
  const books = async (task: string, args: Json) =>
    nora.tried(`bookkeeping_${task}`, {
      recordId: COMPANY,
      expectedRevision: await w.revision('legal_entity', COMPANY),
      arguments: args,
    });
  /** Every account that does not stand at zero: debit less credit. */
  const accounts = async () => {
    const { rows } = await pool.query<{ code: string; net: string }>(
      `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`,
      [COMPANY],
    );
    return Object.fromEntries(
      rows
        .filter(({ net }) => net !== '0')
        .map(({ code, net }) => [code, (Number(net) / 100).toFixed(2)]),
    );
  };
  const entries = async () =>
    Number(
      (
        await pool.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id=$1',
          [COMPANY],
        )
      ).rows[0]!.n,
    );
  const value = async (type: string, id: string, name: string) =>
    (await w.world.read(type, id)).values[field(`${type}_${name}`)];
  const amount = async (type: string, id: string, name: string) =>
    Number(await value(type, id, name)).toFixed(2);
  /** A quote for one machine, with its price as the page of a hire says it. */
  const quote = (
    who: Person,
    name: string,
    customer: string,
    starts: string,
    ends: string,
  ) =>
    who.create(
      HIRE,
      { name, currency: 'CAD', starts_at: when(starts), ends_at: when(ends) },
      { customer },
    );
  /** The bookings of a hire as the engine keeps them; the live one first. */
  const booking = async (hire: string) =>
    (
      await pool.query<{ id: string; revision: number; state: string }>(
        `SELECT f.booking_id::text AS id, f.revision,
                (SELECT h.after_fact->>'state' FROM platform.booking_history h
                  WHERE (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
                  ORDER BY h.revision DESC LIMIT 1) AS state
           FROM platform.booking_commitments f
           JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
          WHERE o.record_id=$1 ORDER BY f.state='cancelled', f.booking_id LIMIT 1`,
        [hire],
      )
    ).rows[0];
  const now = async (hire: string) => {
    const one = (await booking(hire))!;
    return { bookingId: one.id, bookingRevision: one.revision };
  };
  /** The draft the last charge of a record stands on, dated by the desk, with
   * its machine; then issued. */
  const lineSet = async (type: string, id: string) =>
    openItemLineSetDigest(
      (await w.linesOf(type, id)).map(({ recordId, revision }) => ({
        recordId,
        revision,
      })),
    );
  return {
    w,
    c,
    pool,
    nora,
    theo,
    deskOnly,
    onlyTheDesk,
    books,
    accounts,
    entries,
    value,
    amount,
    quote,
    booking,
    now,
    lineSet,
    clock: w.clock,
    at,
    machine: (name: string) => nora.create(MACHINE, { name }),
    charged: async (record: string, type: string = INVOICE) =>
      (await w.charges(record, type)).map(
        ({ cents, component, invoice, line, from, to }) => ({
          amount: (Number(cents) / 100).toFixed(2),
          component,
          invoice,
          line,
          from,
          to,
        }),
      ),
  };
}
export type Rental = Awaited<ReturnType<typeof rentalOver>>;

export const withRental = (
  slug: string,
  run: (rental: Rental) => Promise<void>,
) => withProofWorld(slug, RENTAL_STEPS, async (w) => run(await rentalOver(w)));
