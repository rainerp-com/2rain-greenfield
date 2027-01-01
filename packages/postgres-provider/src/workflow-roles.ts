/**
 * PROGRAMS-ROLE-1: the role of a workflow that a record starts. It works with
 * the rights of its own robot, so an owner gives that robot a role that is made
 * for programs; the database keeps the choice, asks who may, and lets it count
 * from the passkey on (migration `*_programs_role.sql`). What stands here says
 * how it stands, in words, and offers the choice; it gives nothing by itself.
 */
import type { Pool, PoolClient } from 'pg';

import {
  ROLE_CHOICE_LABELS,
  staffRoleKey,
  type FilledReadyRole,
} from '@north-star/customization';

import type { CLOCK_ROLE } from '../../canonical-model/src/clock-source.js';
import { PROGRAM_PROVIDER } from '../../canonical-model/src/program-source-ids.js';
import { programAskPermissionId } from '../../canonical-model/src/program-rights.js';
import type { RoleChoice } from '../../canonical-model/src/role-choices.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { actLabel, typeWords, wordsOf } from './workflow-acts.js';
import {
  CLOCK_DUE_EVENT_TYPE,
  FILE_HANDED_IN_EVENT_TYPE,
  MAIL_RECEIVED_EVENT_TYPE,
} from '../../canonical-model/src/workflows.js';
import { workflowRoleNeeds, type RoleNeed } from './workflow-role-needs.js';

/** `before`: a workflow that was taken off had it, and another has its ID now. */
export type RoleKept = 'before' | 'gone' | 'rests' | 'other';

export interface WorkflowRoleStanding {
  readonly workflowId: string;
  readonly stands: keyof typeof CLOCK_ROLE;
  /** The role it has; null: none. */
  readonly role: string | null;
  /** What waits for a passkey. */
  readonly waits: { readonly gives: string | null } | null;
  readonly needs: readonly RoleNeed[];
  readonly lacks: readonly RoleNeed[];
  readonly approver: string | null;
  readonly approverLacks: readonly RoleNeed[];
  /** Types that every company shares, of which its role lacks the tick. */
  readonly shared: readonly string[];
  readonly mayGive: boolean;
  /** ROLE-OUTLIVES-1: why it has a role that it does not use; null: it uses it,
   * or has none. */
  readonly kept: RoleKept | null;
  /** Needs in words of the pages: "read Outing, make Levy". */
  readonly say: (needs: readonly RoleNeed[]) => string;
}
export interface Choice {
  readonly version: string;
  readonly label: string;
  readonly reads: string;
  readonly does: string | null;
  readonly grants: readonly (readonly [string, string])[];
}
export type RoleAnswer = 'needsPasskey' | 'takenBack' | 'nothing' | StepRefused;

/** What the database refuses, as a reason of the catalogue and in words. */
const REFUSED: Readonly<Record<string, readonly [string, string?]>> = {
  'connection.ownerOnly': ['notAllowed'],
  'programs.closed': ['closed'],
  'connection.roleNotForApps': [
    'changed',
    'This role is no longer there for programs. Choose again.',
  ],
  'workflowRole.notLive': [
    'changed',
    'This workflow is not live any more, or something else starts it now. Nothing was chosen.',
  ],
};

const wordsIn =
  (view: RequestRuntimeView) =>
  (needs: readonly RoleNeed[]): string => {
    const named = (does: boolean) => [
      ...new Set(
        needs
          .filter((one) => one.does === does)
          .map(({ of }) =>
            does
              ? `“${actLabel(view, of)}”`
              : of.includes(':entity.')
                ? typeWords(view, of)
                : wordsOf(of),
          ),
      ),
    ];
    const [reads, does] = [named(false), named(true)];
    return [
      ...(reads.length ? [`read ${reads.join(', ')}`] : []),
      ...(does.length ? [`do ${does.join(', ')} by itself`] : []),
    ].join(', and ');
  };

type Live = Parameters<typeof workflowRoleNeeds>[1] & {
  readonly workflow_id: string;
  readonly event_type: string;
};
const STARTS_FOR_A_PERSON: ReadonlySet<string> = new Set([
  CLOCK_DUE_EVENT_TYPE,
  MAIL_RECEIVED_EVENT_TYPE,
  FILE_HANDED_IN_EVENT_TYPE,
]);
/** The workflows of this release that a record starts, with their text. */
async function startedByRecords(
  client: Pick<PoolClient, 'query'>,
  view: RequestRuntimeView,
): Promise<readonly Live[]> {
  const { rows } = await client.query<Live>(
    `SELECT d.workflow_id, d.event_type, d.grants, convert_from(b.bundle, 'UTF8')::jsonb->>'body' AS body
       FROM platform.workflow_definitions d JOIN platform.workflow_body_blobs b USING (tenant_id, environment_id, body_digest)
      WHERE (d.tenant_id, d.environment_id, d.release_id) = ($1, $2, $3) ORDER BY d.workflow_id`,
    [view.tenantId, view.environmentId, view.release.releaseId],
  );
  return rows.filter(({ event_type }) => !STARTS_FOR_A_PERSON.has(event_type));
}
/** A role with what a workflow was approved for, and nothing else: as a person
 * would fill in the form. What an engine asks beside it is ticked by hand. */
const roleFor = (workflowId: string, needs: readonly RoleNeed[]) => ({
  label: `Workflow ${workflowId}`.slice(0, 80).trim(),
  permissionIds: needs
    .filter(
      ({ does, of, permissionId }) =>
        does ||
        (of.includes(':entity.') && !permissionId.startsWith(PROGRAM_PROVIDER)),
    )
    .map(({ permissionId }) => permissionId)
    .sort(),
  ticks: [
    'app',
    ...(needs.some(({ does }) => does) ? ['appAlone' as const] : []),
    ...(needs.some(({ permissionId }) =>
      permissionId.startsWith(PROGRAM_PROVIDER),
    )
      ? ['appShared' as const]
      : []),
  ] satisfies readonly RoleChoice[],
});
/** The same, for the form “Staff role” of the real sign-in (LOOK-ONLY-1). */
export async function rolesForWorkflows(
  client: Pick<PoolClient, 'query'>,
  view: RequestRuntimeView,
): Promise<readonly FilledReadyRole[]> {
  return (await startedByRecords(client, view)).flatMap((one) => {
    const { needs } = workflowRoleNeeds(view, one);
    const role = roleFor(one.workflow_id, needs);
    return role.permissionIds.length
      ? [
          {
            ...role,
            id: `workflow-${one.workflow_id}`,
            about: `For the workflow ${one.workflow_id}, which a record starts: what it was approved for, and nothing else. Once this role is live, an owner gives it to the workflow on the list of clocks.`,
            reached: [],
            sharedNames: false,
            leftOut: [],
          },
        ]
      : [];
  });
}

export function workflowRoles(pool: Pool) {
  const reading = <T extends object>(
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => (await client.query<T>(sql, [...values])).rows,
      'read committed',
    );
  return Object.freeze({
    async standing(
      view: RequestRuntimeView,
      company: string,
    ): Promise<ReadonlyMap<string, WorkflowRoleStanding>> {
      const live = await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => startedByRecords(client, view),
        'read committed',
      );
      const needed = new Map(
        live.map((one) => [one.workflow_id, workflowRoleNeeds(view, one)]),
      );
      const rows = await reading<{
        workflow_id: string;
        role_label: string | null;
        waits: 'give' | 'takeAway' | null;
        waits_role: string | null;
        lacks: readonly string[];
        approver: string | null;
        approver_lacks: readonly string[];
        may_give: boolean;
        kept: RoleKept | null;
      }>(
        view,
        `SELECT workflow_id, role_label, waits, waits_role, lacks, approver, approver_lacks, may_give, kept
           FROM platform.workflow_role_standing($1, $2)`,
        [
          company,
          JSON.stringify(
            Object.fromEntries(
              [...needed].map(([id, { needs }]) => [
                id,
                needs.map(({ permissionId }) => permissionId),
              ]),
            ),
          ),
        ],
      );
      const say = wordsIn(view);
      return new Map(
        rows.map((row) => {
          const { needs, shared } = needed.get(row.workflow_id) ?? {
            needs: [],
            shared: new Map<string, string>(),
          };
          const of = (ids: readonly string[]) =>
            needs.filter(({ permissionId }) => ids.includes(permissionId));
          const [lacks, approverLacks] = [
            of(row.lacks),
            of(row.approver_lacks),
          ];
          return [
            row.workflow_id,
            {
              workflowId: row.workflow_id,
              stands:
                row.kept !== null && row.kept !== 'before'
                  ? 'left'
                  : row.kept || lacks.length || approverLacks.length
                    ? 'waits'
                    : needs.length || row.role_label !== null
                      ? 'enough'
                      : 'none',
              role: row.role_label,
              waits: row.waits && {
                gives: row.waits === 'give' ? row.waits_role : null,
              },
              needs,
              lacks,
              approver: row.approver,
              approverLacks,
              shared: [...shared].flatMap(([type, mark]) =>
                row.lacks.includes(mark) ? [typeWords(view, type)] : [],
              ),
              mayGive: row.may_give,
              kept: row.kept,
              say,
            } satisfies WorkflowRoleStanding,
          ] as const;
        }),
      );
    },
    choices: (view: RequestRuntimeView, company: string) =>
      reading<Choice>(
        view,
        'SELECT version::text, label, reads, does, grants FROM platform.workflow_role_choices($1)',
        [company],
      ),
    /** `role` null: take it away. */
    async put(
      view: RequestRuntimeView,
      company: string,
      workflowId: string,
      role: string | null,
    ): Promise<RoleAnswer> {
      try {
        const [row] = await reading<{
          said: Exclude<RoleAnswer, StepRefused>;
        }>(view, 'SELECT platform.workflow_role_put($1, $2, $3) AS said', [
          company,
          workflowId,
          role,
        ]);
        return row!.said;
      } catch (error) {
        const known = REFUSED[(error as Error).message];
        if (!known) throw error;
        const [reason, sentence] = known;
        return { kind: 'refused', reason, ...(sentence && { sentence }) };
      }
    },
  });
}
export type WorkflowRoles = ReturnType<typeof workflowRoles>;

const approverWords = ({
  approver,
  approverLacks,
  say,
}: WorkflowRoleStanding): string | null =>
  approverLacks.length
    ? `${approver ?? 'Whoever'} approved the version that is live, and may not ${say(approverLacks)}, or might not on that day, so the workflow may not either. The next change of your design has to be approved by somebody who may.`
    : null;
const sharedWords = ({ shared }: WorkflowRoleStanding): string | null =>
  shared.length
    ? `All your companies share ${shared.join(', ')}. For that the role needs the tick “${ROLE_CHOICE_LABELS.appShared}” beside the right to read it.`
    : null;
/** Of a role that stands there and is not used. */
const KEPT: Readonly<Record<RoleKept, (role: string) => string>> = {
  before: (role) =>
    `The role “${role}” was given to another workflow with this ID, which was taken off. This one does not work with it, and stands still until an owner gives it a role or takes that one away.`,
  gone: (role) =>
    `This workflow is not there any more, its role is: “${role}”.`,
  rests: (role) =>
    `This workflow rests, and keeps its role “${role}”. It works with it again once it no longer rests.`,
  other: (role) =>
    `What starts this workflow now takes no role, and it still has one: “${role}”.`,
};
/** What the list says beside a workflow; null for one that needs no role. */
export function roleWords(
  one: WorkflowRoleStanding | undefined,
): string | null {
  if (!one) return null;
  const { role, lacks, needs, waits, say, kept } = one;
  const says = [
    kept && role ? KEPT[kept](role) : null,
    role && !kept
      ? lacks.length
        ? `It waits for more than its role “${role}” has: to ${say(lacks)}.`
        : `It has the role “${role}”.`
      : lacks.length
        ? `It waits for a role that lets it ${say(needs)}. Without one it stands still at that step.`
        : null,
    waits &&
      (waits.gives === null
        ? 'Taking its role away waits for an owner’s passkey, on Decisions.'
        : `The role “${waits.gives}” waits for an owner’s passkey, on Decisions.`),
    approverWords(one),
    needs.length || role ? sharedWords(one) : null,
  ].filter((words) => words);
  return says.length ? says.join(' ') : null;
}

const SIGN =
  'Then open Decisions, choose “Connect a provider account” and sign it with your passkey. Nothing changes before that.';
const [NO_ROLE, NEW_ROLE] = ['none', 'new'];

export function workflowRoleEngine(roles: WorkflowRoles): StepEngine {
  const rowOf = async (view: RequestRuntimeView, thing: StepThing) =>
    thing.rowId && thing.company
      ? ((await roles.standing(view, thing.company)).get(thing.rowId) ?? null)
      : null;
  return {
    kind: 'giveWorkflowRole',
    may: async (view, thing) =>
      thing.rowId === null || (await rowOf(view, thing))?.mayGive === true,
    // Whoever presses again finds it as it is by now.
    did: () => Promise.resolve(null),
    async read(view, thing, given, { filled }) {
      const row = await rowOf(view, thing);
      if (!row) return { kind: 'refused', reason: 'notFound' };
      if (!row.mayGive) return { kind: 'refused', reason: 'notAllowed' };
      const company = thing.company!;
      const { workflowId, say, needs } = row;
      const facts: StepPart = {
        kind: 'facts',
        rows: [
          { label: 'Workflow', value: workflowId },
          { label: 'Its role now', value: row.role ?? 'None' },
          ...(needs.length
            ? [{ label: 'What it was approved for', value: say(needs) }]
            : []),
          ...(roleWords(row)
            ? [{ label: 'How it stands', value: roleWords(row)! }]
            : []),
        ],
      };
      // One that is not there, or takes no role, can only lose the one it has.
      const offered =
        row.stands === 'left' ? [] : await roles.choices(view, company);
      const missing = (grants: Choice['grants']) =>
        needs.filter(
          ({ permissionId }) => !grants.some(([id]) => id === permissionId),
        );
      const has = row.role !== null || row.waits !== null;
      // One that brings all of it is there: a second one is nobody's wish.
      const draws =
        needs.length > 0 &&
        !offered.some(({ grants }) => !missing(grants).length);
      const options = [
        ...offered.map(({ version, label, grants }) => ({
          id: version,
          label: missing(grants).length ? `${label} (not all it needs)` : label,
        })),
        ...(draws
          ? [{ id: NEW_ROLE!, label: 'A new role, made for this workflow' }]
          : []),
        ...(has ? [{ id: NO_ROLE!, label: 'No role: take it away' }] : []),
      ];
      if (!options.length)
        return {
          kind: 'nothing',
          says: 'It was approved for nothing that takes a role, and there is no role for programs here.',
        };
      const chosen = options.find(({ id }) => id === given.role);
      if (!filled || !chosen)
        return {
          kind: 'ask',
          parts: [facts],
          starts: {},
          choices: { role: options },
          problem: filled ? 'Choose a role.' : null,
        };
      const answered = (
        answer: RoleAnswer,
        says: readonly string[],
      ): StepDone | StepRefused =>
        typeof answer === 'object'
          ? answer
          : answer === 'needsPasskey'
            ? { kind: 'done', says }
            : {
                kind: 'done',
                says: [
                  answer === 'takenBack'
                    ? 'The choice that waited for a passkey is taken back. Nothing else changed.'
                    : `${workflowId} has no role. Nothing was changed.`,
                ],
              };
      const review = (
        sentences: readonly string[],
        more: readonly StepPart[],
        run: () => Promise<StepDone | StepRefused>,
      ) => ({
        kind: 'review' as const,
        parts: [facts, ...more, { kind: 'follows' as const, sentences }],
        agreed: {
          workflow: workflowId,
          role: chosen.id,
          now: row.role,
          waits: row.waits,
          needs: needs.map(({ permissionId }) => permissionId),
          sentences,
        },
        locks: null,
        run,
      });
      if (chosen.id === NO_ROLE)
        return review(
          [
            ...(row.role
              ? [
                  row.kept && row.kept !== 'rests'
                    ? `Nothing works with the role “${row.role}” here, and this takes it away.${row.kept === 'before' ? ' The workflow that is here now stands still until then; after it, it does the steps that need no role.' : ''}`
                    : 'It stops at its next step, also a run that is under way, and what that run asked for can no longer be answered. Taken off the design and put back later, it is like one that never had a role: it does the steps that need none.',
                  SIGN,
                ]
              : ['The choice that waits for a passkey is taken back.']),
          ],
          [],
          async () =>
            answered(await roles.put(view, company, workflowId, null), [
              `Taking the role from ${workflowId} is chosen.`,
              SIGN,
            ]),
        );
      if (chosen.id === NEW_ROLE) {
        const { label, permissionIds, ticks } = roleFor(workflowId, needs);
        const change = {
          kind: 'saveStaffRole',
          role: {
            roleKey: staffRoleKey(label),
            label,
            applicationPermissions: permissionIds,
            choices: ticks,
          },
        };
        return review(
          [
            `The role “${label}” is written down as a change of your design: to ${say(needs)}, and nothing else. You read it, change it if you like, and send it to be approved like any role.`,
            'Once it is live, press “Give it a role” again and choose it. Nothing is given now.',
          ],
          [],
          () =>
            Promise.resolve({
              kind: 'done',
              says: [
                'Nothing was given yet: the role has to be made first.',
                `“${label}” stands filled in with the form “Staff role”.`,
              ],
              suggests: {
                says: `A role for ${workflowId}, with what it was approved for: to ${say(needs)}.`,
                label: 'Draft this role',
                change,
              },
            }),
        );
      }
      const role = offered.find(({ version }) => version === chosen.id)!;
      const lacks = missing(role.grants);
      const onlyAsks = lacks.filter(
        ({ does, permissionId }) =>
          does &&
          role.grants.some(
            ([id]) => id === programAskPermissionId(permissionId),
          ),
      );
      return review(
        [
          'It does only what its approved text does, and only what whoever approved it may do themselves. The role adds nothing to that.',
          ...(lacks.length
            ? [
                `This role does not let it ${say(lacks)}, so it will stand still there.`,
              ]
            : []),
          ...(onlyAsks.length
            ? [
                `The role names ${onlyAsks.map(({ of }) => `“${actLabel(view, of)}”`).join(', ')}, but only to ask a person for it. Tick “by itself” on the role; if that does not help, no program may do it alone, and the workflow has to propose it instead.`,
              ]
            : []),
          ...[approverWords(row), sharedWords(row)].flatMap((one) =>
            one ? [one] : [],
          ),
          'A later version of this workflow that is approved works with the same role, and gets no more than is in it.',
          SIGN,
        ],
        [
          {
            kind: 'facts',
            rows: [
              { label: 'Role', value: role.label },
              { label: 'It lets it read', value: role.reads },
              ...(role.does
                ? [{ label: 'It lets it do by itself', value: role.does }]
                : []),
            ],
          },
        ],
        async () =>
          answered(await roles.put(view, company, workflowId, role.version), [
            `The role “${role.label}” is chosen for ${workflowId}.`,
            SIGN,
          ]),
      );
    },
  };
}
