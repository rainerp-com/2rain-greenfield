/**
 * PROGRAMS-SIGNED-1: a company's own programs in a store with the real sign-in:
 * its owner, a second approver, the staff ERP, the process that runs programs
 * (`staff programs`) and rooms that are not this process. Two made-up trades that
 * no code names (`workflow-flow-world.ts`).
 *
 * The opening is made here as a migration would make it, and nowhere else: the
 * one word (`programs-word.ts`), and `saveWorkflow` off the closed list, in the
 * database and in the application.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

import { openStaffPrograms } from '../../apps/api/src/staff-programs.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { provisionLocalDemoAuthorization } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  staffRequestEntry,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import {
  STAFF_ACTS_OPENABLE,
  STAFF_KINDS_NEVER_OPENED,
  STAFF_PARTS_CLOSED,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { openPrograms } from './programs-word.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { CUSTOMIZE, signedInOwnerOf } from './staff-engine-part.js';
import { anotherApprover } from './staff-other-approver.js';
import { field as hidden, ownerSession } from './staff-preview-client.js';
import { visibleText } from './visible-text.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { pageOf } from './workflow-flow-pages.js';
import { companyOf, entity, type FlowMade } from './workflow-flow-world.js';

/** The acts beside a program's rows, which stand on no list of what may be opened. */
export const PROGRAM_ACTS = [
  'sayYes',
  'sayNo',
  'stopRun',
  'tryAgain',
  'answerFailed',
  'setClock',
  'holdClock',
  'giveWorkflowRole',
] as const;
const KINDS = [
  'saveWorkflow',
  'addLayoutRevision',
  'addPopupActionRevision',
  'saveListView',
];

/** The two lists of the application (`staff-review-kinds.ts`) as the lines of an
 * opening would leave them, until it is given back. */
export function asOpened(): () => void {
  const real = Array.prototype.includes;
  const { some } = Array.prototype;
  const onAPage = STAFF_PARTS_CLOSED.untilOwnReview.addLayoutRevision;
  // The list of clocks, where a role is given: a list with a name of its own.
  const ofAList = STAFF_PARTS_CLOSED.untilOwnReview.saveListView!;
  const others = ofAList.filter(
    (part) => part !== 'listLabel' && part !== 'written',
  );
  const says = (list: unknown, asked: unknown): boolean | undefined =>
    list === STAFF_KINDS_NEVER_OPENED && asked === 'saveWorkflow'
      ? false
      : list === STAFF_ACTS_OPENABLE &&
          (PROGRAM_ACTS as readonly unknown[]).indexOf(asked) >= 0
        ? true
        : undefined;
  Array.prototype.includes = function (this: unknown[], ...asked: unknown[]) {
    return says(this, asked[0]) ?? real.apply(this, asked as [unknown]);
  };
  // What an engine knows of a record, placed on its page: closed for all of them.
  Array.prototype.some = function (this: unknown[], ...asked: unknown[]) {
    return (
      this !== onAPage &&
      some.apply(this === ofAList ? others : this, asked as [never])
    );
  } as typeof some;
  return () => {
    Array.prototype.includes = real;
    Array.prototype.some = some;
  };
}
/** What an owner's Customize page would take then. */
export const openedForOwner = () =>
  Promise.resolve({
    byPerson: [...KINDS, ...PROGRAM_ACTS],
    byAssistant: [...KINDS, ...PROGRAM_ACTS],
    inSet: [...KINDS, ...PROGRAM_ACTS],
  });

/** All that the opening does, in one test database. */
export async function openAll(pool: Pool, scope: readonly string[]) {
  await openPrograms(pool);
  for (const [named, was, becomes] of [
    ['staff_kind_never_opened(text)', `'saveWorkflow',`, ''],
    [
      'staff_act_opened(text[],jsonb)',
      // Beside those that open by their name already.
      `ARRAY['setCalendar',`,
      `ARRAY['setCalendar',${PROGRAM_ACTS.map((act) => `'${act}'`).join(',')},`,
    ],
    ...['listLabel', 'written'].map(
      (part) =>
        [
          'staff_member_closed_part(jsonb)',
          `('saveListView','$.**.${part}'),`,
          '',
        ] as const,
    ),
    ...['arrangeParts', 'placePart'].map(
      (kind) =>
        [
          'staff_member_closed_part(jsonb)',
          `('addLayoutRevision','$.**.kind ? (@ == "${kind}")'),`,
          '',
        ] as const,
    ),
  ] as const) {
    const { rows } = await pool.query<{ said: string }>(
      `SELECT pg_get_functiondef($1::regprocedure) AS said`,
      [`north_star_internal.${named}`],
    );
    const { said } = rows[0]!;
    assert.equal(said.split(was).length, 2, named);
    await pool.query(said.replace(was, becomes));
  }
  for (const one of [...KINDS, ...PROGRAM_ACTS])
    await pool.query(
      `INSERT INTO north_star_internal.staff_change_admissions(tenant_id,environment_id,change_kind,opened,ruling)
         VALUES($1,$2,$3,true,'test ruling')`,
      [...scope, one],
    );
}

export async function programsWalk(f: BrowserStaffFixture) {
  const review = f.review!;
  const { tenantId, environmentId } = f.realm;
  const scope = [tenantId, environmentId];
  const who = await signedInOwnerOf(f);
  /** A request of a person who is signed in now, as the ERP takes it. */
  const requestOf = async (handle: string) =>
    staffRequestEntry(review.runtime, () => ({
      tenantId,
      environmentId,
      digest: digest(handle),
      foreground: false,
    })).enter({});
  const ownerNow = async () => requestOf(await ownerSession(f));
  const gateway = new PostgresWorkflowGateway(
    review.runtime,
    INVENTORY_WRITE_INVARIANTS,
  );
  let now = new Date();
  const lines: string[] = [];
  /** The process that runs programs, as `staff programs` starts it. */
  const programs = () =>
    openStaffPrograms({
      realm: f.realm,
      workerDatabaseUrl: review.databaseUrl('north_star_workflow_worker'),
      runtimeDatabaseUrl: review.databaseUrl('north_star_runtime'),
      report: (line) => lines.push(line),
      businessClock: () => now,
      looksEvery: 200,
    });
  /** The words of a workflow and its examples, kept as its author writes them. */
  const written = async (made: FlowMade) => {
    const owner = await ownerNow();
    const sdk = generateWorkflowSdk(
      await gateway.loadView(owner),
      made.grants,
      undefined,
      undefined,
      made.trigger as never,
    );
    const bodyDigest = await withTrustedRequestTransaction(
      review.runtime,
      owner,
      (client) =>
        storeWorkflowBundle(client, owner, {
          body: made.body,
          executable: compileWorkflowBody(made.body, sdk).executable,
          authoredBy: owner.principalId,
          fixtures: made.fixtures as never,
        }),
    );
    return {
      kind: 'saveWorkflow',
      workflow: {
        schemaVersion: 'v6',
        workflowId: made.workflowId,
        trigger: made.trigger,
        bodyDigest,
        grants: made.grants,
      },
    };
  };
  /** NOT IN THE PRODUCT (the record, "Before it opens"): nobody can give the
   * robot of a workflow a right. */
  const robotMay = async (
    workflowId: string,
    rights: readonly (readonly [type: string, action: string])[],
    more = '',
  ) =>
    provisionLocalDemoAuthorization(
      f.pool,
      {
        tenantId,
        environmentId,
        principalId: workflowAutomationPrincipal(
          tenantId,
          environmentId,
          workflowId,
        ),
      },
      rights.map(([type, action]) => ({
        action,
        permissionId: `northstar.app:permission.custom_${type}_${action}`,
        resourceId: entity(type),
      })) as never,
      `flow-${workflowId}${more}`,
    );
  const latest = async (sql: string, values: readonly unknown[] = []) =>
    (await f.pool.query<{ id: MintedUuid }>(sql, [...values])).rows[0]?.id;
  const liveRelease = () =>
    latest(
      'SELECT release_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
      scope,
    );
  /** This person, signed in at the identity origin with their passkey. */
  const atIdentity = async (principal: string) => {
    const handle = secret();
    await f.pool.query(
      `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
       VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
      [...scope, principal, digest(handle), randomBytes(32), randomBytes(32)],
    );
    return handle;
  };
  /** What this person reads on Decisions, and their passkey. Only the ceremony of
   * the passkey is a fixture: the terms are read, bound and checked as ever. */
  const signs = async (
    principal: string,
    choice: {
      kind: string;
      company: string | null;
      targets: string[];
      outcome?: string;
    },
  ) => {
    const handle = await atIdentity(principal);
    const read = await f.identity.review(choice as never, handle);
    await scoped(f.identity.pool, f.realm, (client) =>
      client.query(
        `SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes',$9)`,
        [
          ...scope,
          digest(handle),
          principal,
          choice.company,
          choice.kind,
          choice.targets,
          read.digest,
          choice.outcome ?? 'approve',
        ],
      ),
    );
    return read as unknown as { terms: { targets: Record<string, unknown>[] } };
  };
  /** Another owner of the company, who may approve what the first one makes. */
  const secondOwner = async () => {
    const principal = await anotherApprover(f.pool, {
      tenantId,
      environmentId,
    });
    await f.pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
         SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id FROM platform.current_policy_roles
          WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner')`,
      [...scope, principal],
    );
    return principal;
  };
  /** Drafted by the owner's assistant, read and sent by them on Customize. */
  const sent = async (change: unknown) => {
    const drafted = await review.draftByAi(change, await ownerNow());
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    await who.signInAgain();
    const { patchId } = drafted;
    const page = await who.visit(CUSTOMIZE, {
      action: 'reviewChange',
      patchId,
    });
    assert.ok(
      page.html.includes('name="reviewToken"'),
      /data-review-withheld>([^<]*)</u.exec(page.html)?.[1] ??
        visibleText(page.html).slice(-1500),
    );
    const answer = await who.visit(CUSTOMIZE, {
      action: 'sendReview',
      reviewToken: hidden(page.html, 'reviewToken'),
    });
    assert.match(answer.html, /data-customize-result="sent"/u);
    const outcomes = await review.prepareRequested();
    // The same change sent again after a step back has one of each time.
    const preparation = await latest(
      'SELECT preparation_id AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1 ORDER BY expected_fence DESC LIMIT 1',
      [patchId],
    );
    assert.ok(preparation, JSON.stringify(outcomes));
    return preparation;
  };
  /** The staff worker's pass after somebody signed: it is live. */
  const goesLive = async () => {
    const before = await liveRelease();
    const went = await review.activations();
    assert.notEqual(await liveRelease(), before, JSON.stringify(went));
    await who.signInAgain();
  };
  /** Sent, signed by `by`, live. */
  const live = async (change: unknown, by: string = who.owner) => {
    const preparation = await sent(change);
    await signs(by, {
      kind: 'customize',
      company: null,
      targets: [preparation],
    });
    await goesLive();
  };
  /** The owner enters something, as their pages do. */
  const entering = async <T>(
    act: (at: Awaited<ReturnType<typeof staffStockCommands>>) => Promise<T>,
  ) => act(await staffStockCommands(f, await ownerSession(f)));
  return {
    f,
    who,
    create: (
      type: string,
      values: Record<string, string>,
      relations: Record<string, string> = {},
    ) => entering(({ create }) => create(`custom_${type}`, values, relations)),
    move: (type: string, action: string, recordId: string, revision = 1) =>
      entering(({ invoke }) =>
        invoke(`custom_${type}_action_${action}`, {
          recordId,
          expectedRevision: revision,
        }),
      ),
    /** The page of a record, as a link in the menu opens it. */
    page: (type: string, record: string) =>
      `/?${new URLSearchParams({
        surface: pageOf(type),
        record,
        [companyOf(`${type}_get`)]: f.company,
      }).toString()}`,
    ownerNow,
    scope,
    lines,
    programs,
    written,
    robotMay,
    live,
    sent,
    goesLive,
    signs,
    /** The targets that Decisions lists for this person. */
    offered: async (principal: string) =>
      (await f.identity.choices(await atIdentity(principal))).map(
        ({ target }) => target,
      ),
    secondOwner,
    /** Drafted for the signed-in owner by their assistant's channel. */
    draft: async (change: unknown) =>
      review.draftByAi(change, await ownerNow()),
    later: (milliseconds: number) => {
      now = new Date(now.getTime() + milliseconds);
    },
    run: async (workflowId: string) =>
      (
        await f.pool.query<{ status: string; reason: string | null }>(
          `SELECT status, reason FROM platform.workflow_runs WHERE workflow_id=$1 ORDER BY created_at DESC`,
          [workflowId],
        )
      ).rows,
  };
}
export type ProgramsWalk = Awaited<ReturnType<typeof programsWalk>>;
