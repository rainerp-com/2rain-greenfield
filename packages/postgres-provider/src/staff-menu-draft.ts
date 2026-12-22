import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import {
  canonicalize,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  composeMenuVisibility,
  menuVisibilityOffers,
  type MenuListChoice,
  type MenuVisibilityOffer,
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
} from './customization-service.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import {
  ACTIVE_STAFF_DEFINITION_SQL,
  pairedBuilderEntity,
  type PairedTarget,
} from './staff-field-preview.js';
import {
  staffReviewNotSent,
  staffReviewOffer,
  submitConfirmedStaffChange,
  type StaffReviewNotSent,
} from './staff-refund-draft.js';

/** The lists a person ticked. Never a change, grant or actor. */
export interface StaffMenuRequest {
  readonly hide: readonly string[];
  readonly show: readonly string[];
}

export type StaffMenuDraftResult =
  | {
      readonly status: 'ready';
      readonly menu: MenuVisibilityOffer;
      /** A saved choice (from either channel) the form reopens with. */
      readonly saved?: StaffMenuRequest;
    }
  | {
      readonly status: 'invalid';
      readonly menu: MenuVisibilityOffer;
      readonly message: string;
    }
  | {
      readonly status: 'preview';
      readonly menu: MenuVisibilityOffer;
      readonly terms: {
        readonly hide: readonly MenuListChoice[];
        readonly show: readonly MenuListChoice[];
      };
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
 * A release is recorded once under one parent, so a change whose result is
 * exactly an earlier version of this company's application is refused when it
 * is saved (`ensurePersistedRelease`). Until that is lifted, the person reads
 * why and what works.
 */
export const MENU_SEEN_BEFORE =
  'With this choice the application would be exactly as it was at an earlier time, and an earlier version cannot be published again yet. Choose a different set of lists, or publish another change first and then make this choice.';

const isIds = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string');

/**
 * MENU-VISIBILITY-1: which lists the menu shows, composed in the signed-in
 * Builder as one ordinary reviewed Customize change. Each call is one
 * signed-in request: it takes the actor's issued view, the paired Builder and
 * record target and the ticked lists, never a change or authority. The active
 * definition is read only for a person who may customize; one
 * `saveMenuVisibility` change is rebuilt from it. The token binds that change
 * to this actor, target and generation. Saving goes through the staff draft
 * writer, which checks the author grant and the generation again under the
 * release lock; submitting needs the separate review token of the saved
 * change. Nothing here grants, revokes or reads access to a record.
 */
export function staffMenuDraft(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit?: StaffReviewSubmit;
    /** Review r2 R4: the sentence shown in place of "Send for review". */
    readonly withheld?: StaffReviewWithheld;
  },
) {
  return async (
    view: RequestRuntimeView,
    target: PairedTarget,
    request?: StaffMenuRequest,
  ): Promise<StaffMenuDraftResult | null> => {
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
        const saved = request
          ? { rows: [] }
          : await client.query<{ payload: Buffer; payload_digest: string }>(
              `SELECT saved.payload, saved.payload_digest
                 FROM platform.customization_patches AS saved
                 JOIN platform.tenant_releases AS parent
                   ON parent.tenant_id = saved.tenant_id
                  AND parent.environment_id = saved.environment_id
                  AND parent.release_id = $3
                  AND parent.app_package_revision_id = saved.parent_revision_id
                WHERE saved.tenant_id = $1 AND saved.environment_id = $2
                  AND saved.authored_by = $4 AND saved.patch_kind = 'saveMenuVisibility'
                  AND saved.channel IN ('visualBuilder','conversationalAi')
                  AND saved.resulting_release_id <> $3
                ORDER BY saved.created_at DESC, saved.patch_id
                LIMIT 1`,
              [
                context.tenantId,
                context.environmentId,
                view.release.releaseId,
                context.principalId,
              ],
            );
        return {
          definition: rows[0]!.desired_state,
          policyEpoch: snapshot.policyVersion,
          saved: saved.rows[0],
        };
      },
    );
    if (!source) return null;
    const parsed = parseNormalizedApplicationPackageJson(source.definition);
    if (!pairedBuilderEntity(parsed, target)) return null;
    if (
      (await queries.previewEligibility(view, target.queryId, null)) !==
      'eligible'
    )
      return null;
    const definition = parsed as unknown as Record<string, unknown>;
    const [menu] = menuVisibilityOffers(definition);
    if (!menu) return null;
    if (request === undefined) {
      const saved = savedChoice(definition, source.saved);
      return { status: 'ready', menu, ...(saved && { saved }) };
    }
    const composed = composeMenuVisibility(definition, request);
    if (composed.status !== 'proposed')
      return { status: 'invalid', menu, message: composed.message };

    const generation = {
      policyEpoch: source.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    // The token grants nothing. It binds the server-built change to this
    // actor, target and generation.
    const token = createHmac('sha256', drafts.key)
      .update('northstar.staff-menu-draft/v1\0')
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
        .update('northstar.staff-menu-review/v1\0')
        .update(token)
        .update(patchId)
        .digest();
    const submit = drafts.submit;
    return {
      status: 'preview',
      menu,
      terms: { hide: composed.hide, show: composed.show },
      draft: {
        token: token.toString('hex'),
        async save(supplied: string) {
          if (!/^[a-f0-9]{64}$/u.test(supplied)) return 'refused' as const;
          if (!timingSafeEqual(Buffer.from(supplied, 'hex'), token))
            return 'stale' as const;
          const outcome = await drafts.write(
            composed.change,
            context,
            generation,
          );
          if (
            outcome.status === 'refused' &&
            outcome.code === 'CUSTOMIZE_RELEASE_REVISION_CONFLICT'
          )
            return { status: 'notSent' as const, message: MENU_SEEN_BEFORE };
          if (outcome.status !== 'drafted')
            return outcome.code === 'CUSTOMIZE_DRAFT_STALE'
              ? ('stale' as const)
              : ('refused' as const);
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
              // patch, confirm the change this request rebuilt. It proves the
              // saved bytes (an AI draft the author reopened here), never a
              // grant.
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
                error.code === 'CUSTOMIZE_DRAFT_STALE'
              )
                return 'stale' as const;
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

/** The author's newest saved choice, only when today's menu rebuilds it. */
function savedChoice(
  definition: Readonly<Record<string, unknown>>,
  row: { payload: Buffer; payload_digest: string } | undefined,
): StaffMenuRequest | undefined {
  if (
    !row ||
    createHash('sha256').update(row.payload).digest('hex') !==
      row.payload_digest
  )
    return undefined;
  try {
    const patch = JSON.parse(row.payload.toString('utf8')) as {
      hide?: unknown;
      show?: unknown;
    };
    if (!isIds(patch.hide) || !isIds(patch.show)) return undefined;
    const choice = { hide: patch.hide, show: patch.show };
    const rebuilt = composeMenuVisibility(definition, choice);
    return rebuilt.status === 'proposed' &&
      canonicalize(rebuilt.change) === canonicalize(patch)
      ? choice
      : undefined;
  } catch {
    return undefined;
  }
}
