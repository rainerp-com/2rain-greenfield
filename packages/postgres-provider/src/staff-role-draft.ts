import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import {
  APP_ROLE_GRANT,
  ERASING_HOLD_GRANT,
  BANK_READ_GRANT,
  COMPANY_PAGE_GRANT,
  OWN_RESULT_GRANT,
  PROGRAM_PROVIDER,
  SHARED_NAMES_PERMISSION_ID,
  STOCK_COST_UNSEEN_PERMISSION_ID,
  PRESS_TICK_NAMES,
  canonicalize,
  choiceOfRecordMark,
  parseNormalizedApplicationPackageJson,
  pressTickGrant,
  roleChoiceGrants,
  type RoleChoice,
} from '@north-star/canonical-model';
import {
  ROLE_CHOICE_LABELS,
  composeStaffRole,
  fillReadyRole,
  offeredRoleChoices,
  ownFieldsNotShown,
  rolesMissingRead,
  staffRoleChoices,
  type FilledReadyRole,
  type ReadyRole,
  type StaffRolePermissionChoice,
  type StaffRoleTerms,
} from '@north-star/customization';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  PostgresCustomizationService,
  StaffReviewSubmit,
  StaffReviewWithheld,
  StaffRoleWaiting,
} from './customization-service.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import { ROLE_TICK_PARTS } from './staff-review-kinds.js';
import {
  staffReviewNotSent,
  staffReviewOffer,
  staffSaveWaits,
  submitConfirmedStaffChange,
  type StaffReviewNotSent,
} from './staff-refund-draft.js';
import {
  ACTIVE_STAFF_DEFINITION_SQL,
  pairedBuilderEntity,
  type PairedTarget,
} from './staff-field-preview.js';
import { rolesForWorkflows } from './workflow-roles.js';

export interface StaffRoleDraftRequest {
  readonly label: string;
  readonly permissionIds: readonly string[];
  /** SHARED-NAMES-1 */
  readonly sharedNames?: boolean;
  /** ROLE-CHOICES-1 */
  readonly ticks?: readonly RoleChoice[];
}

/** What the people who hold the role now would lose (narrowing ruling). */
export interface StaffRoleHolderLosses {
  readonly people: number;
  readonly lost: readonly {
    readonly permissionId: string;
    readonly label: string;
    readonly people: number;
  }[];
}

export type StaffRoleDraftResult =
  | {
      readonly status: 'ready' | 'invalid';
      readonly entityLabel: string;
      readonly choices: readonly StaffRolePermissionChoice[];
      /** A saved role (from either channel) the form reopens with. */
      readonly saved?: StaffRoleDraftRequest;
      readonly unread?: ReturnType<typeof rolesMissingRead>;
      readonly ticksOpen?: boolean;
      readonly ticksOffered?: readonly RoleChoice[];
      readonly anyTicked?: boolean;
      readonly ownFields?: string | null;
      readonly waiting?: readonly StaffRoleWaiting[];
      readonly ready?: readonly FilledReadyRole[];
    }
  | {
      readonly status: 'preview';
      readonly entityLabel: string;
      readonly choices: readonly StaffRolePermissionChoice[];
      readonly role: StaffRoleTerms & {
        /** Present for a changed role; null when the count was unreadable. */
        readonly losses?: StaffRoleHolderLosses | null;
      };
      readonly unread?: ReturnType<typeof rolesMissingRead>;
      readonly ticksOpen?: boolean;
      readonly ticksOffered?: readonly RoleChoice[];
      readonly anyTicked?: boolean;
      readonly ownFields?: string | null;
      readonly waiting?: readonly StaffRoleWaiting[];
      readonly ready?: readonly FilledReadyRole[];
      readonly draft: {
        readonly token: string;
        save(token: string): Promise<
          | 'stale'
          | 'refused'
          | 'saved'
          | 'reused'
          | {
              readonly status: 'saved' | 'reused';
              readonly reviewToken: string;
            }
          | { readonly status: 'saved' | 'reused'; readonly withheld: string }
          | StaffReviewNotSent
        >;
        submit?(
          token: string,
        ): Promise<'submitted' | 'stale' | 'refused' | StaffReviewNotSent>;
      };
    };

/**
 * ROLE-PUBLISH-SIGNED-1: a company staff role composed in the signed-in
 * Builder, as one ordinary reviewed Customize change. Each call is one
 * signed-in request: it takes the actor's issued view, the paired Builder and
 * record target and the person's name and selection, never a change or
 * authority. It reads the active verified release the view pins and the
 * permissions the actor holds now, then rebuilds a single `saveStaffRole`
 * change from them. The token binds that change to this actor, target and
 * generation. Saving is a later request through the staff draft writer, which
 * checks the author grant, the delegation and the generation again under the
 * release lock; submitting needs the separate review token of that saved
 * patch. Neither grants anything: a different person approves with a passkey,
 * and only an owner's later assignment gives the role to anyone.
 */
/**
 * Ruling D3 (same-company rule): what an author may put into one role. Every
 * permission held anywhere is offered; a selection is composed against the
 * environment-wide grants plus those of the one company that holds all of it,
 * or against the environment-wide grants alone (so it is refused) when no
 * single company does.
 */
function heldScopes(
  rows: readonly {
    company: string | null;
    permission_id: string;
    /** SHARED-NAMES-1: held in a role that sees the shared names. */
    names: boolean;
  }[],
) {
  const everywhere = new Set<string>();
  const companies = new Map<string, Set<string>>();
  // SHARED-NAMES-1: what a person may put in a role that sees shared names:
  // what they hold everywhere, or in a role that sees those names itself.
  const seeing = new Map<string, Set<string>>();
  for (const row of rows) {
    if (row.company === null) everywhere.add(row.permission_id);
    else {
      const set = companies.get(row.company) ?? new Set<string>();
      set.add(row.permission_id);
      companies.set(row.company, set);
      if (row.names) {
        const named = seeing.get(row.company) ?? new Set<string>();
        named.add(row.permission_id);
        seeing.set(row.company, named);
      }
    }
  }
  const scopesOf = (
    held: ReadonlyMap<string, ReadonlySet<string>>,
  ): readonly ReadonlySet<string>[] => [
    everywhere,
    ...[...held.values()].map(
      (company) => new Set([...everywhere, ...company]),
    ),
  ];
  const scopes = scopesOf(companies);
  const naming = scopesOf(seeing);
  return {
    offered: new Set(
      rows.map((row) => row.permission_id),
    ) as ReadonlySet<string>,
    within(
      selection: readonly unknown[],
      sharedNames = false,
    ): ReadonlySet<string> {
      return (
        (sharedNames ? naming : scopes).find((scope) =>
          selection.every((id) => typeof id === 'string' && scope.has(id)),
        ) ?? everywhere
      );
    },
  };
}

/** ROLE-CHOICES-1: one line for a tick, not one for each right it brought. */
function lossesOfTicks(
  lost: readonly { readonly permissionId: string; readonly people: number }[],
): readonly {
  readonly permissionId: string;
  readonly people: number;
  readonly label?: string;
}[] {
  const pressed = (id: string) =>
    PRESS_TICK_NAMES.find((tick) => pressTickGrant(tick)[0] === id);
  const words = (id: string) =>
    pressed(id)
      ? ROLE_CHOICE_LABELS[pressed(id)!]
      : id === STOCK_COST_UNSEEN_PERMISSION_ID
        ? ROLE_CHOICE_LABELS.takeStock
        : id === ERASING_HOLD_GRANT[0]
          ? ROLE_CHOICE_LABELS.holdErasing
          : id === OWN_RESULT_GRANT[0]
            ? ROLE_CHOICE_LABELS.ownResult
            : id === BANK_READ_GRANT[0]
              ? ROLE_CHOICE_LABELS.readBank
              : id === COMPANY_PAGE_GRANT[0]
                ? ROLE_CHOICE_LABELS.seeCompany
                : choiceOfRecordMark(id)
                  ? ROLE_CHOICE_LABELS[choiceOfRecordMark(id)!]
                  : id.includes(':permission.document_paper_')
                    ? ROLE_CHOICE_LABELS.makePapers
                    : id.includes(':permission.document_send_')
                      ? ROLE_CHOICE_LABELS.sendPapers
                      : id.startsWith(`${PROGRAM_PROVIDER}:permission.`)
                        ? ROLE_CHOICE_LABELS[
                            id === APP_ROLE_GRANT[0] ? 'app' : 'appShared'
                          ]
                        : id.startsWith('northstar.documents:permission.')
                          ? ROLE_CHOICE_LABELS[
                              id.endsWith('.upload') ? 'addFiles' : 'openFiles'
                            ]
                          : id.includes(':permission.document_attach_')
                            ? ROLE_CHOICE_LABELS.addFiles
                            : /:permission\.custom_report_field_|:derived_state_field\.|:query\./u.test(
                                  id,
                                )
                              ? ROLE_CHOICE_LABELS.reportFigures
                              : undefined;
  const shown = new Map<
    string,
    { permissionId: string; people: number; label?: string }
  >();
  for (const { permissionId, people } of lost) {
    const label = words(permissionId);
    const key = label ?? permissionId;
    const before = shown.get(key);
    if (!before || before.people < people)
      shown.set(key, { permissionId, people, ...(label && { label }) });
  }
  return [...shown.values()];
}

export function staffRoleDraft(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit?: StaffReviewSubmit;
    /** Review r2 R4: the sentence shown in place of "Send for review". */
    readonly withheld?: StaffReviewWithheld;
    /** Review fix S1: required; the composer never previews uncounted. */
    readonly losses: PostgresCustomizationService['staffRoleHolderLosses'];
    /** ROLE-CHOICES-1: what was opened for this customer; absent: nothing. */
    readonly openedKinds?: PostgresCustomizationService['staffOpenedKinds'];
    readonly waiting?: PostgresCustomizationService['staffRoleWaiting'];
    /** LOOK-ONLY-1: roles as data, offered as this form filled in. */
    readonly readyRoles?: readonly ReadyRole[];
  },
) {
  return async (
    view: RequestRuntimeView,
    target: PairedTarget,
    request?: StaffRoleDraftRequest,
  ): Promise<StaffRoleDraftResult | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    const source = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        if (!snapshot) return null;
        const { rows } = await client.query<{ desired_state: Buffer }>(
          ACTIVE_STAFF_DEFINITION_SQL,
          [
            context.tenantId,
            context.environmentId,
            view.pointer.pointerId,
            view.pointer.fence,
            view.release.releaseId,
            view.release.contentHash,
          ],
        );
        if (rows.length !== 1) return null;
        // What the author may delegate: their own live grants, by the scope
        // they are held in (null: every company). Ruling D3, same-company
        // rule: one role draws on the environment-wide grants plus those of
        // at most one company.
        const held = await client.query<{
          company: string | null;
          permission_id: string;
          names: boolean;
        }>(
          `SELECT DISTINCT m.legal_entity_id::text AS company, g.permission_id,
                  EXISTS (SELECT FROM platform.current_policy_permission_grants mark
                    WHERE (mark.tenant_id, mark.environment_id, mark.role_id) = (r.tenant_id, r.environment_id, r.role_id)
                      AND mark.permission_id = '${SHARED_NAMES_PERMISSION_ID}' AND mark.revoked_at IS NULL) AS names
             FROM platform.current_policy_memberships m
             JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
             JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
            WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
              AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL`,
          [context.tenantId, context.environmentId, context.principalId],
        );
        // The author's newest saved roles on this release, from the Builder
        // or the AI drafter: the form reopens with one the composer rebuilds
        // byte for byte, so it can be sent for review like any draft.
        const saved =
          request === undefined
            ? await client.query<{ payload: Buffer; payload_digest: string }>(
                `SELECT saved.payload, saved.payload_digest
                   FROM platform.customization_patches AS saved
                   JOIN platform.tenant_releases AS parent
                     ON parent.tenant_id = saved.tenant_id
                    AND parent.environment_id = saved.environment_id
                    AND parent.release_id = $3
                    AND parent.app_package_revision_id = saved.parent_revision_id
                  WHERE saved.tenant_id = $1 AND saved.environment_id = $2
                    AND saved.authored_by = $4 AND saved.patch_kind = 'saveStaffRole'
                    AND saved.channel IN ('visualBuilder','conversationalAi')
                    AND saved.resulting_release_id <> $3
                  ORDER BY saved.created_at DESC, saved.patch_id
                  LIMIT 8`,
                [
                  context.tenantId,
                  context.environmentId,
                  view.release.releaseId,
                  context.principalId,
                ],
              )
            : { rows: [] };
        return {
          definition: rows[0]!.desired_state,
          policyEpoch: snapshot.policyVersion,
          // PROGRAMS-ROLE-1: a role for each workflow that a record starts.
          forWorkflows: await rolesForWorkflows(client, view),
          held: heldScopes(held.rows),
          saved: saved.rows.flatMap((row) => {
            if (
              createHash('sha256').update(row.payload).digest('hex') !==
              row.payload_digest
            )
              return [];
            try {
              return [JSON.parse(row.payload.toString('utf8')) as unknown];
            } catch {
              return [];
            }
          }),
        };
      },
    );
    if (!source) return null;
    const definition = parseNormalizedApplicationPackageJson(source.definition);
    const paired = pairedBuilderEntity(definition, target);
    if (!paired) return null;
    if (
      (await queries.previewEligibility(view, target.queryId, null)) !==
      'eligible'
    )
      return null;
    const choices = staffRoleChoices(definition, source.held.offered);
    // BATCH-250A fix (ruling): existing roles that may write an owner-built
    // record but not view it, named on the roles page; nothing is widened.
    const unread = rolesMissingRead(
      definition as unknown as Record<string, unknown>,
    );
    // ROLE-CHOICES-1: the boxes wait for a yes of their own. A role is never
    // drafted here with a tick while they are closed.
    const opened = await drafts.openedKinds?.(context);
    const ticksOpen = opened?.has('roleChoices') === true;
    // A box may wait for a yes of its own beside theirs, each by its own name.
    const waits = (tick: RoleChoice): boolean => {
      const part = ROLE_TICK_PARTS[tick];
      return (
        !ticksOpen ||
        (part !== undefined && opened?.has(part) !== true) ||
        // ROLE-SEND-1: nothing is sent where no paper is made.
        (tick === 'sendPapers' && waits('makePapers'))
      );
    };
    const ticked = new Set(
      (
        (
          definition as {
            staffRoles?: readonly { label: string; choices?: unknown }[];
          }
        ).staffRoles ?? []
      ).flatMap((role) => (role.choices ? [role.label] : [])),
    );
    const openTicks = offeredRoleChoices(definition).filter(
      (tick) => !waits(tick),
    );
    // LOOK-ONLY-1: only what this person could draft, and what would change
    // something: a role that stands there as it is, is not offered again.
    const ready = [
      ...(drafts.readyRoles ?? []).flatMap(
        (one) =>
          fillReadyRole(definition, one, {
            held: source.held.offered,
            ticks: new Set(openTicks),
          }) ?? [],
      ),
      ...source.forWorkflows.filter(({ ticks }) =>
        ticks.every((tick) => openTicks.includes(tick)),
      ),
    ].filter(
      (filled) =>
        composeStaffRole(
          definition,
          source.held.within(filled.permissionIds, filled.sharedNames),
          filled,
        ).status === 'proposed',
    );
    const beside = {
      ready,
      ticksOpen,
      ticksOffered: openTicks,
      anyTicked: ticked.size > 0,
      ownFields: ownFieldsNotShown(definition),
      // Who was not given a role's newer version yet, for a role with a tick: a
      // company that never ticked one is told nothing new. A side note, so its
      // failure leaves the form as it is.
      waiting: ticked.size
        ? ((await drafts.waiting?.(context).catch(() => [])) ?? []).filter(
            ({ roleLabel }) => ticked.has(roleLabel),
          )
        : [],
    };
    if (request?.ticks?.some(waits))
      return {
        status: 'invalid',
        entityLabel: paired.label,
        choices,
        unread,
        ...beside,
      };
    if (request === undefined) {
      for (const patch of source.saved) {
        const role = (patch as { kind?: unknown; role?: unknown }).role as
          | {
              label?: unknown;
              applicationPermissions?: unknown;
              sharedNames?: unknown;
              choices?: unknown;
            }
          | undefined;
        if ((patch as { kind?: unknown }).kind !== 'saveStaffRole' || !role)
          continue;
        if (
          typeof role.label !== 'string' ||
          !Array.isArray(role.applicationPermissions) ||
          !role.applicationPermissions.every((id) => typeof id === 'string')
        )
          continue;
        const choice = {
          label: role.label,
          permissionIds: role.applicationPermissions as string[],
          ...(role.sharedNames === true && { sharedNames: true }),
          ...(Array.isArray(role.choices) && {
            ticks: role.choices as RoleChoice[],
          }),
        };
        if (choice.ticks?.some(waits)) continue;
        const rebuilt = composeStaffRole(
          definition,
          source.held.within(choice.permissionIds, choice.sharedNames === true),
          choice,
        );
        if (
          rebuilt.status !== 'proposed' ||
          canonicalize(rebuilt.change) !== canonicalize(patch)
        )
          continue;
        return {
          status: 'ready',
          entityLabel: paired.label,
          choices,
          saved: choice,
          unread,
          ...beside,
        };
      }
      return {
        status: 'ready',
        entityLabel: paired.label,
        choices,
        unread,
        ...beside,
      };
    }
    const composed = composeStaffRole(
      definition,
      source.held.within(
        Array.isArray(request.permissionIds) ? request.permissionIds : [],
        request.sharedNames === true,
      ),
      request,
    );
    if (composed.status !== 'proposed')
      return {
        status: 'invalid',
        entityLabel: paired.label,
        choices,
        unread,
        ...beside,
      };
    // Narrowing ruling: the preview says how many people lose what when a
    // narrower version goes live. Nobody gains an added permission then.
    // Review fix S1 / ruling 2: a count that cannot be read is null, and the
    // preview then says the count is unavailable, never that nobody loses.
    let losses: StaffRoleHolderLosses | null | undefined;
    if (composed.terms.revises) {
      // Kept: what the new version still brings, by a permission or a tick.
      const ticked = roleChoiceGrants(definition, composed.change.role);
      const counted = await drafts
        .losses(context, composed.terms.roleKey, [
          ...composed.change.role.applicationPermissions,
          ...(composed.change.role.sharedNames
            ? [SHARED_NAMES_PERMISSION_ID]
            : []),
          ...ticked.map(([permissionId]) => permissionId),
        ])
        .catch(() => null);
      const labelOf = new Map<string, string>(
        definition.permissions.map((p) => [p.permissionId, p.label] as const),
      ).set(
        SHARED_NAMES_PERMISSION_ID,
        'The names of records every company shares',
      );
      losses = counted && {
        people: counted.people,
        lost: lossesOfTicks(counted.lost).map((entry) => ({
          ...entry,
          label:
            entry.label ??
            labelOf.get(entry.permissionId) ??
            entry.permissionId,
        })),
      };
    }

    const generation = {
      policyEpoch: source.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    // The token grants nothing. It binds the server-built change to this
    // actor, target and generation.
    const token = createHmac('sha256', drafts.key)
      .update('northstar.staff-role-draft/v1\0')
      .update(
        JSON.stringify([
          context.tenantId,
          context.environmentId,
          context.principalId,
          generation,
          [
            target.recordSurfaceId,
            target.builderSurfaceId,
            target.queryId,
            target.entityId,
          ],
          composed.change,
        ]),
      )
      .digest();
    const reviewSignature = (patchId: string) =>
      createHmac('sha256', drafts.key)
        .update('northstar.staff-role-review/v1\0')
        .update(token)
        .update(patchId)
        .digest();
    const submit = drafts.submit;
    return {
      status: 'preview',
      entityLabel: paired.label,
      choices,
      unread,
      ...beside,
      role: {
        ...composed.terms,
        ...(losses !== undefined && { losses }),
      },
      draft: {
        token: token.toString('hex'),
        async save(supplied: string) {
          if (!/^[a-f0-9]{64}$/u.test(supplied)) return 'refused' as const;
          if (!timingSafeEqual(Buffer.from(supplied, 'hex'), token))
            return 'stale' as const;
          let outcome: Awaited<ReturnType<typeof drafts.write>>;
          try {
            outcome = await drafts.write(composed.change, context, generation);
          } catch (error) {
            const waits = submit && staffSaveWaits(error);
            if (waits) return waits;
            throw error;
          }
          if (outcome.status === 'drafted') {
            const status = outcome.reused
              ? ('reused' as const)
              : ('saved' as const);
            if (!submit) return status;
            return staffReviewOffer(
              status,
              outcome.patchId,
              context,
              drafts.withheld,
              () =>
                outcome.patchId +
                '.' +
                reviewSignature(outcome.patchId).toString('hex'),
            );
          }
          return outcome.code === 'CUSTOMIZE_DRAFT_STALE'
            ? ('stale' as const)
            : ('refused' as const);
        },
        ...(submit && {
          async submit(supplied: string) {
            const parts =
              /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([a-f0-9]{64})$/u.exec(
                supplied,
              );
            if (!parts) return 'refused' as const;
            const patchId = parts[1]!;
            if (
              !timingSafeEqual(
                Buffer.from(parts[2]!, 'hex'),
                reviewSignature(patchId),
              )
            )
              return 'stale' as const;
            try {
              // Only now, with this request's review token verified for this
              // patch, confirm the change this request rebuilt. The service
              // needs it for a role the AI drafter saved and the author
              // reopened here; it proves the saved bytes, never grants.
              await submitConfirmedStaffChange(
                patchId,
                composed.change,
                context,
                generation,
                (proof) => submit(patchId, context, generation, proof),
              );
              return 'submitted' as const;
            } catch (error) {
              if (
                error instanceof Error &&
                'code' in error &&
                (error.code === 'CUSTOMIZE_DRAFT_STALE' ||
                  error.code === 'CUSTOMIZE_ROLE_NOT_DELEGABLE')
              )
                return error.code === 'CUSTOMIZE_DRAFT_STALE'
                  ? ('stale' as const)
                  : ('refused' as const);
              const notSent = staffReviewNotSent(error);
              if (notSent) return notSent;
              throw error;
            }
          },
        }),
      },
    };
  };
}
