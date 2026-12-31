import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import {
  composeMoveApproval,
  moveApprovalStockQuestion,
  moveApprovalTargets,
  releaseAuthored,
  savedMoveApproval,
  type MoveApprovalChoice,
  type MoveApprovalTarget,
} from '@north-star/customization';
import {
  approvalStepValues,
  belongsToCompany,
} from '../../canonical-model/src/approval-steps.js';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import { approversWithoutRead } from '../../compiler/src/move-approvals.js';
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
  STAFF_PART_CLOSED,
  STAFF_PRICE_PART_CLOSED,
} from './staff-review-kinds.js';
import {
  staffReviewNotSent,
  staffReviewOffer,
  submitConfirmedStaffChange,
} from './staff-refund-draft.js';
import { issuedBeforeSentence } from './issued-before.js';
import {
  ACTIVE_STAFF_DEFINITION_SQL,
  pairedBuilderEntity,
  type PairedTarget,
} from './staff-field-preview.js';

/**
 * APPROVAL-FORM-1: the approval of one move, set on the signed-in Customize
 * page. As the staff role composer: each call is one signed-in request that
 * takes the actor's issued view, the paired Builder and record target and the
 * person's choice, never a change or authority. It reads the active verified
 * release the view pins, offers only record types the actor may read, and
 * rebuilds the one `requireApproval` change. The token binds that change to
 * this actor, target and generation and grants nothing. Saving goes through
 * the staff draft writer, which checks the author grant and the generation
 * again under the release lock. APPROVAL-FORM-2: "Send for review" needs the
 * separate review token of that saved change, as a staff role does.
 */
/**
 * APPROVAL-STEPS-1: said before the go-live, where nobody could answer a step.
 * It refuses nothing: the role may be given after. A count that fails is said
 * to be one, and never taken for people.
 */
export async function stepsWithoutHolder(
  choice: Pick<MoveApprovalChoice, 'inOrder'>,
  roles: readonly { readonly roleKey: string; readonly label: string }[],
  holders: (roleKey: string) => Promise<{ readonly people: number } | null>,
): Promise<readonly string[]> {
  const said: string[] = [];
  for (const [at, { approver }] of (choice.inOrder?.steps ?? []).entries()) {
    if (approver.kind !== 'role') continue;
    const label =
      roles.find(({ roleKey }) => roleKey === approver.roleKey)?.label ??
      approver.roleKey;
    const found = await holders(approver.roleKey).catch(() => null);
    if (found === null)
      said.push(
        `Who holds “${label}” could not be counted just now. If nobody does, step ${String(at + 1)} waits until somebody is given it.`,
      );
    else if (found.people === 0)
      said.push(
        `Nobody holds “${label}” now, so nobody can decide step ${String(at + 1)}: every record that needs it waits until somebody is given that role.`,
      );
  }
  return said;
}

export function staffApprovalDraft(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit?: StaffReviewSubmit;
    /** The sentence shown in place of "Send for review". */
    readonly withheld?: StaffReviewWithheld;
    /** APPROVAL-STEPS-1: how many people hold a role now; null: not counted. */
    readonly holders?: PostgresCustomizationService['staffRoleHolderLosses'];
    /** What was opened for this customer; absent: nothing. */
    readonly openedKinds?: PostgresCustomizationService['staffOpenedKinds'];
  },
) {
  return async (
    view: RequestRuntimeView,
    target: PairedTarget,
    request?: MoveApprovalChoice,
  ) => {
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
        // The author's own newest approval drafts on this release, from this
        // page or the AI drafter: prefill only, checked again below.
        const saved =
          request === undefined
            ? await client.query<{ change: unknown }>(
                `SELECT convert_from(saved.payload,'UTF8')::jsonb AS change
                   FROM platform.customization_patches AS saved
                   JOIN platform.tenant_releases AS parent
                     ON parent.tenant_id = saved.tenant_id
                    AND parent.environment_id = saved.environment_id
                    AND parent.release_id = $3
                    AND parent.app_package_revision_id = saved.parent_revision_id
                  WHERE saved.tenant_id = $1 AND saved.environment_id = $2
                    AND saved.authored_by = $4 AND (saved.patch_kind = 'requireApproval'
                      -- PAIRS-FIX-1: an approval saved with where Take works.
                      OR (saved.patch_kind = 'changeSet'
                        AND convert_from(saved.payload,'UTF8')::jsonb#>>'{patches,0,kind}' = 'requireApproval'))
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
          saved: saved.rows.map(({ change }) => change),
        };
      },
    );
    if (!source) return null;
    const definition = parseNormalizedApplicationPackageJson(source.definition);
    const readable = async (ids: readonly string[]) => {
      for (const id of ids)
        if ((await queries.previewEligibility(view, id, null)) !== 'eligible')
          return false;
      return true;
    };
    if (
      !pairedBuilderEntity(definition, target) ||
      !(await readable([target.queryId]))
    )
      return null;
    // APPROVE-BY-AMOUNT-1: closed until it is opened by its own name.
    const opened = await drafts.openedKinds?.(context);
    const amountOpen = opened?.has('approvalAmount') === true;
    const linesOpen = opened?.has('approvalLines') === true;
    const stepsOpen = opened?.has('approvalSteps') === true;
    const types: Omit<MoveApprovalTarget, 'queryId'>[] = [];
    for (const { queryId, amounts, lines, ...plain } of moveApprovalTargets(
      definition,
    )) {
      const type = {
        ...plain,
        ...(amountOpen && amounts && { amounts }),
        ...(linesOpen && lines && { lines }),
      };
      if (await readable([queryId])) types.push(type);
    }
    // READ-RIGHT-1: roles of the live design that may approve, not read. As the
    // moves above: a type the author may not read is not named to them.
    const blind: string[] = [];
    for (const { sentence, entityIds } of approversWithoutRead(definition)) {
      const reads = entityIds.map(
        (entityId) => recordReadQuery(definition, entityId)?.queryId,
      );
      if (
        reads.every((id) => id !== undefined) &&
        (await readable(reads as string[]))
      )
        blind.push(sentence);
    }
    const offer = {
      types,
      roles: (definition.languageVersion === 'v6'
        ? (definition.staffRoles ?? [])
        : []
      ).map(({ roleKey, label }) => ({ roleKey, label })),
      blind,
      ...(stepsOpen && { stepsOpen: true as const }),
    };
    /** What the steps of one record type can be asked by, as the author reads it. */
    const stepValues = async (choice: MoveApprovalChoice | undefined) => {
      const of = types.find(({ entity }) => entity === choice?.entity);
      if (!choice?.inOrder || !of) return undefined;
      const values = [];
      const may = new Map<string, boolean>();
      for (const value of approvalStepValues(definition, of.entity)) {
        const { readBy } = value;
        if (readBy && !may.has(readBy))
          may.set(readBy, await readable([readBy]));
        if (!readBy || may.get(readBy)) values.push(value);
      }
      return {
        of: of.entity,
        label: of.label,
        values,
        ofCompany: belongsToCompany(definition, of.entity),
      };
    };
    const offered = (choice: MoveApprovalChoice) =>
      types.some(
        ({ entity, moves }) =>
          entity === choice.entity &&
          moves.some(({ action }) => action === choice.action),
      );
    // BATCH-267: in which stages goods are taken is a stock part of its own.
    const stockOpen = async () =>
      (await drafts.openedKinds?.(context))?.has('approvalStock') === true;
    if (request === undefined) {
      const found = source.saved
        .map(savedMoveApproval)
        .find((choice) => choice !== undefined && offered(choice));
      const saved =
        (found?.stock && !(await stockOpen())) ||
        (found?.byAmount && !amountOpen) ||
        (found?.byLines && !linesOpen) ||
        (found?.inOrder && !stepsOpen)
          ? undefined
          : found;
      // PAIRS-FIX-1: the saved answers stand beside the saved approval.
      const stockQuestion = saved?.stock
        ? moveApprovalStockQuestion(releaseAuthored(definition), saved)
        : undefined;
      const known = await stepValues(saved);
      return {
        status: 'ready' as const,
        ...offer,
        ...(saved && { saved }),
        ...(known && { stepValues: known }),
        ...(stockQuestion && { stockQuestion }),
      };
    }
    const known = stepsOpen ? await stepValues(request) : undefined;
    const steps = known && { stepValues: known };
    if (request.inOrder && !stepsOpen)
      return {
        status: 'invalid' as const,
        ...offer,
        refusal: {
          field: 'approver' as const,
          message: `This approval is asked in steps. ${STAFF_PRICE_PART_CLOSED}`,
        },
      };
    if ((request.byAmount && !amountOpen) || (request.byLines && !linesOpen))
      return {
        status: 'invalid' as const,
        ...offer,
        refusal: {
          field: 'approver' as const,
          message: `This approval goes by ${request.byAmount && !amountOpen ? 'the amount' : 'its lines'}. ${STAFF_PRICE_PART_CLOSED}`,
        },
      };
    // PAIRS-FIX-1: the one question left open is asked on this form.
    const stockQuestion = offered(request)
      ? moveApprovalStockQuestion(releaseAuthored(definition), request)
      : undefined;
    if ((stockQuestion || request.stock) && !(await stockOpen()))
      return {
        status: 'invalid' as const,
        ...offer,
        refusal: {
          field: 'move' as const,
          message: `This record takes goods from stock, so its approval also has to say in which stages goods may be taken. ${STAFF_PART_CLOSED}`,
        },
      };
    const asked = stockQuestion && { stockQuestion };
    const composed = offered(request)
      ? composeMoveApproval(definition, releaseAuthored(definition), request)
      : {
          status: 'refused' as const,
          field: 'move' as const,
          message: 'Choose a move from the list.',
        };
    if (composed.status !== 'proposed')
      return {
        status: 'invalid' as const,
        ...offer,
        ...steps,
        ...asked,
        refusal: { field: composed.field, message: composed.message },
      };
    // BILL-CONTROL-1: what was issued before the approval is counted for the author.
    const before = await withTrustedRequestRead(pool, context, (client) =>
      issuedBeforeSentence(client, context, definition, composed.change),
    );
    const nobody = drafts.holders
      ? await stepsWithoutHolder(composed.stored, offer.roles, (roleKey) =>
          drafts.holders!(context, roleKey, []),
        )
      : [];
    // What was typed goes back with the condition it stands for.
    const typed = composed.stored.inOrder && {
      ...composed.stored,
      inOrder: {
        ...composed.stored.inOrder,
        steps: composed.stored.inOrder.steps.map((step, at) => {
          const said = request.inOrder?.steps[at]?.said;
          return { ...step, ...(said && { said }) };
        }),
      },
    };
    const generation = {
      policyEpoch: source.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    const token = createHmac('sha256', drafts.key)
      .update('northstar.staff-approval-draft/v1\0')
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
        .update('northstar.staff-approval-review/v1\0')
        .update(token)
        .update(patchId)
        .digest();
    const submit = drafts.submit;
    return {
      status: 'preview' as const,
      ...offer,
      ...steps,
      ...asked,
      stored: typed ?? composed.stored,
      sentences: [
        ...composed.sentences,
        ...(before ? [before] : []),
        ...nobody,
      ],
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
          if (outcome.status === 'refused')
            // Nothing was saved, and the page says why in the service's words.
            return outcome.code === 'CUSTOMIZE_DRAFT_STALE'
              ? ('stale' as const)
              : { status: 'notSent' as const, message: outcome.message };
          if (outcome.status !== 'drafted') return 'refused' as const;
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
              // patch, confirm the change this request rebuilt (an approval
              // the assistant saved needs it; it proves bytes, never grants).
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
