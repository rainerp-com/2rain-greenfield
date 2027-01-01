/**
 * PEOPLE-1. Only the owner reads this warning. It decides nothing, signs
 * nothing and is never part of a challenge, proof, design or decision digest.
 */
import {
  SETUP_WAIT_MS,
  SETUP_WORDS,
  toldTo,
  type ToldSetUp,
} from '../../../packages/canonical-model/src/config-told.js';
import { inThread } from '../../../packages/postgres-provider/src/setup-check.js';
import type {
  CheckedOwner,
  StaffChange,
  StaffReader,
  StaffSnapshot,
} from '../../../packages/postgres-provider/src/staff-roster.js';
import { withinTime } from '../../../packages/runtime/src/request-deadline.js';
import { scoped, type StaffIdentity } from './staff-identity.js';

type Question =
  | { readonly kind: 'present' }
  | { readonly kind: 'deactivate'; readonly subject: unknown }
  | { readonly kind: 'review'; readonly terms: unknown };

/** The terms returned by the review, never a role, right or target from the form. */
function reviewedRole(owner: CheckedOwner, terms: unknown): StaffChange | null {
  const { tenant, environment, principal, kind, outcome, company, targets } =
    (terms ?? {}) as Record<string, unknown>;
  if (kind !== 'grant' && kind !== 'revoke') return null;
  if (
    tenant !== owner.tenantId ||
    environment !== owner.environmentId ||
    principal !== owner.principal ||
    outcome !== kind ||
    typeof company !== 'string' ||
    !Array.isArray(targets)
  )
    return null;
  const items = targets as readonly Record<string, unknown>[];
  const person = items.find((one) => typeof one.staff === 'string');
  const previous = person?.previousRoleVersion;
  const revision = person?.assignmentRevision;
  if (
    typeof person?.staff !== 'string' ||
    (previous !== null && typeof previous !== 'string') ||
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision)
  )
    return null;
  const common = {
    kind: 'role' as const,
    subject: person.staff,
    company,
    previous,
    revision,
  };
  if (kind === 'revoke') return { ...common, give: null };
  const role = items.find((one) => typeof one.roleVersion === 'string');
  if (
    !role ||
    typeof role.roleKey !== 'string' ||
    typeof role.roleVersion !== 'string' ||
    typeof role.release !== 'string' ||
    typeof role.fence !== 'number' ||
    !Array.isArray(role.permissions) ||
    !role.permissions.every(
      (pair: unknown) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every((part: unknown) => typeof part === 'string'),
    )
  )
    return null;
  return {
    ...common,
    give: {
      key: `staff-business:${role.roleKey}:${role.roleVersion}`,
      grants: role.permissions as [string, string][],
      release: role.release,
      fence: role.fence,
    },
  };
}

/** Never disclose the role of a person the owner cannot take off staff. */
async function mayManage(
  identity: StaffIdentity,
  owner: CheckedOwner,
  subject: string,
  remaining: () => number,
): Promise<boolean> {
  return scoped(identity.pool, identity.realm, async (client) => {
    await client.query("SELECT set_config('statement_timeout',$1,true)", [
      String(remaining()),
    ]);
    const { rows } = await client.query<{ allowed: boolean }>(
      `SELECT platform.staff_can_manage($1,$2,$3,$4) AS allowed
       FROM platform.staff_accounts
       WHERE (tenant_id,environment_id,principal_id) = ($1,$2,$4)
         AND status='active'`,
      [owner.tenantId, owner.environmentId, owner.principal, subject],
    );
    return rows[0]?.allowed === true;
  });
}

/** Only the words, with the same omissions as the review of a design. */
function statements({ job, hidden }: StaffSnapshot, report: unknown): string[] {
  if (
    !Array.isArray(report) ||
    report.length !== job.companies.length ||
    !report.length
  )
    return [SETUP_WORDS.notChecked];
  return job.companies.flatMap(({ company, after }, at) => {
    const answer = toldTo(report[at] as ToldSetUp, (one) => hidden(at, one));
    if (answer.state !== 'checked') return [SETUP_WORDS.notChecked];
    const inCompany = (words: string) => `In ${company.name}, ${words}`;
    return [
      ...answer.brings.map(({ says, cure }) =>
        inCompany(`this change affects who can do the work. ${says} ${cure}`),
      ),
      ...answer.stood.map(({ says, cure }) =>
        inCompany(`this work already needs someone. ${says} ${cure}`),
      ),
      ...(answer.leftOut ? [SETUP_WORDS.leftOut(answer.leftOut)] : []),
      ...(answer.brings.length || answer.stood.length
        ? [
            'This check covers the usual staff roles. The approval itself checks any exceptions for sole owners.',
          ]
        : []),
      ...(after && answer.cannotFollow.length
        ? [inCompany('some work could not be checked.')]
        : []),
    ];
  });
}

/** One warning per review. No source in the live sign-in, no query or worker.
 * Account, authority, fresh read, comparison and wording share one wait. */
export function staffPeopleCheck(
  identity: StaffIdentity,
  read?: StaffReader,
  run = inThread,
  waitMs = SETUP_WAIT_MS,
) {
  let working = 0;
  return async (
    session: string,
    question: Question,
  ): Promise<readonly string[]> => {
    if (!read) return [];
    if (question.kind === 'review') {
      const kind = (question.terms as { kind?: unknown } | null)?.kind;
      if (kind !== 'grant' && kind !== 'revoke') return [];
    }
    try {
      return (
        (await withinTime(waitMs, async (remaining) => {
          const { principal, owner } = await identity.account(session);
          if (!owner) return [];
          if (working >= 2) return [SETUP_WORDS.notInTime];
          working += 1;
          try {
            const { tenantId, environmentId } = identity.realm;
            const who = { principal, tenantId, environmentId };
            let change: StaffChange;
            if (question.kind === 'review') {
              const role = reviewedRole(who, question.terms);
              if (!role) return [];
              change = role;
            } else if (question.kind === 'deactivate') {
              const { subject } = question;
              if (
                typeof subject !== 'string' ||
                !(await mayManage(identity, who, subject, remaining))
              )
                return [];
              change = { kind: 'deactivate', subject };
            } else change = question;
            if (remaining() <= 1) return [SETUP_WORDS.notInTime];
            const snapshot = await read(who, change, remaining);
            if (!snapshot) return [SETUP_WORDS.notChecked];
            if (remaining() <= 1) return [SETUP_WORDS.notInTime];
            return statements(snapshot, await run(snapshot.job, remaining()));
          } finally {
            working -= 1;
          }
        })) ?? [SETUP_WORDS.notInTime]
      );
    } catch {
      // The warning cannot deny a decision or print a database error.
      return [SETUP_WORDS.notChecked];
    }
  };
}
