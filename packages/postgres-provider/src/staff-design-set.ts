import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  canonicalAuthoredProjection,
  canonicalize,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  composeDesignSet,
  designKey,
  designParts,
  designSetProblem,
  designSetReads,
  isDesignSet,
  MAX_DESIGNS_PER_SET,
  parseCustomizationPatch,
  sameDesigns,
  savedDesignKey,
  type CustomizationPatch,
  type DesignPart,
  type DesignSet,
  type SavedDesign,
} from '@north-star/customization';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { ChangeSetPreview } from '@north-star/customization';
import { customizeChangeTitle } from './change-title.js';
import type {
  DraftOutcome,
  StaffPreviewBase,
  StaffReviewSubmit,
  StaffReviewWithheld,
} from './customization-service.js';
import {
  callStaffReviewFunction,
  isStaffRequest,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

type Context = ReturnType<typeof trustedContextForRequestRuntimeView>;
type Client = Pick<PoolClient, 'query'>;

interface SavedRow extends SavedDesign {
  readonly author: string;
  readonly channel: string;
  readonly parent: string;
  /** Its place among the rows read, oldest first. */
  readonly at: number;
}

/**
 * Saved changes, oldest first, whose stored bytes match their digest. With
 * `ids` those rows whoever saved them (the caller judges the author);
 * otherwise every one the author saved on this parent.
 */
async function savedRows(
  client: Client,
  context: Pick<Context, 'tenantId' | 'environmentId' | 'principalId'>,
  parentRevisionId: string,
  ids: readonly string[],
): Promise<SavedRow[]> {
  const { rows } = await client.query<{
    patch_id: string;
    payload: Buffer;
    payload_digest: string;
    channel: string;
    authored_by: string;
    parent_revision_id: string;
  }>(
    `SELECT patch_id, payload, payload_digest, channel, authored_by, parent_revision_id
       FROM platform.customization_patches
      WHERE tenant_id = $1 AND environment_id = $2
        AND (patch_id = ANY($5::uuid[])
          OR (authored_by = $3 AND parent_revision_id = $4))
      ORDER BY created_at, patch_id`,
    [
      context.tenantId,
      context.environmentId,
      context.principalId,
      parentRevisionId,
      ids,
    ],
  );
  return rows.flatMap((row, at): SavedRow[] => {
    if (
      createHash('sha256').update(row.payload).digest('hex') !==
      row.payload_digest
    )
      return [];
    let raw: unknown;
    try {
      raw = JSON.parse(row.payload.toString('utf8'));
    } catch {
      return [];
    }
    const parsed = parseCustomizationPatch(raw);
    return parsed.status === 'parsed'
      ? [
          {
            patchId: row.patch_id,
            change: parsed.patch,
            author: row.authored_by,
            channel: row.channel,
            parent: row.parent_revision_id,
            at,
          },
        ]
      : [];
  });
}

/** Only a set's own new design is a version of a design; a set of saved ones is not. */
const isVersion = (change: CustomizationPatch) =>
  !isDesignSet(change) || designParts(change)?.at(-1)?.saved === undefined;

/** Whether the author saved the design of this name again after `at`. */
function savedAgain(
  rows: readonly SavedRow[],
  design: CustomizationPatch,
  at: number,
  author: string,
): boolean {
  const key = designKey(design);
  return rows.some(
    (row) =>
      row.at > at &&
      row.author === author &&
      row.channel === 'visualBuilder' &&
      isVersion(row.change) &&
      savedDesignKey(row.change) === key &&
      canonicalize(designParts(row.change)!.at(-1)!.change) !==
        canonicalize(design),
  );
}

export interface DesignSetRefusal {
  readonly kind: 'stale' | 'notAdmitted';
  readonly message: string;
}

/**
 * STAFF-PUBLISH-SET-1: why this set may not be sent, or null. Asked when the
 * set is saved, when it is sent, and by the staff worker before it prepares
 * the review. Each design must be the author's own, saved on the live
 * application through the signed-in Builder, unchanged since, still the
 * newest of its name, and rebuilt whole from its own choices by the matcher
 * that judges a design sent alone.
 */
export async function designSetRefusal(
  client: Client,
  context: Pick<Context, 'tenantId' | 'environmentId' | 'principalId'>,
  parent: { readonly revisionId: string; readonly authored: unknown },
  set: DesignSet,
  /** The set's own saved row, once it has one. */
  setPatchId?: string,
): Promise<DesignSetRefusal | null> {
  const parts = designParts(set);
  if (!parts)
    return {
      kind: 'notAdmitted',
      message: 'The list of designs does not match the changes in the set.',
    };
  const rows = await savedRows(
    client,
    context,
    parent.revisionId,
    parts.flatMap(({ saved }) => (saved ? [saved] : [])),
  );
  const byId = new Map(rows.map((row) => [row.patchId, row]));
  for (const part of parts) {
    const title = customizeChangeTitle(part.change);
    const source = part.saved ?? setPatchId;
    const row = source === undefined ? undefined : byId.get(source);
    if (part.saved !== undefined) {
      if (!row || row.author !== context.principalId)
        return {
          kind: 'stale',
          message: `“${title}” is not one of your own saved designs. Nothing was sent.`,
        };
      const own = designParts(row.change)?.at(-1);
      if (
        !own ||
        own.saved !== undefined ||
        canonicalize(own.change) !== canonicalize(part.change)
      )
        return {
          kind: 'stale',
          message: `“${title}” is not the design you saved. Choose the designs again.`,
        };
      if (row.channel !== 'visualBuilder')
        return {
          kind: 'notAdmitted',
          message: `“${title}” was drafted by the assistant. Open it in Customize, save it there, then add it to the set.`,
        };
      if (row.parent !== parent.revisionId)
        return {
          kind: 'stale',
          message: `The application changed after you saved “${title}”. Preview it again and save it.`,
        };
    }
    if (row && savedAgain(rows, part.change, row.at, context.principalId))
      return {
        kind: 'stale',
        message: `You saved “${title}” again after this. Choose the designs again, with the newest one.`,
      };
  }
  const refused = designSetProblem(parent.authored, parts);
  return refused === null
    ? null
    : { kind: 'notAdmitted', message: notInASet(parts[refused]!) };
}

/** The one sentence for a design no set may hold. */
const notInASet = ({ change }: DesignPart) =>
  change.kind === 'saveStaffRole'
    ? `“${customizeChangeTitle(change)}” is a staff role. A role is always reviewed by itself; send it on its own.`
    : `“${customizeChangeTitle(change)}” cannot be sent for review by itself, so it cannot be sent in a set. Nothing was sent.`;

/**
 * A design saved again makes every set that holds its earlier version stale.
 * The author's own undecided review of such a set is withdrawn in the
 * transaction that saves the new version, so nobody can approve it.
 */
export async function withdrawStaleSets(
  client: PoolClient,
  context: Context,
  parentRevisionId: string,
  saved: CustomizationPatch,
): Promise<void> {
  if (!isVersion(saved)) return;
  const design = designParts(saved)?.at(-1)?.change;
  if (!design) return;
  const key = designKey(design);
  const bytes = canonicalize(design);
  for (const row of await savedRows(client, context, parentRevisionId, []))
    if (
      isDesignSet(row.change) &&
      designParts(row.change)?.some(
        ({ change }) =>
          designKey(change) === key && canonicalize(change) !== bytes,
      )
    )
      await callStaffReviewFunction(
        client,
        context,
        'staff_withdraw_review_request',
        [row.patchId],
      );
}

/** One of the author's saved designs, as the drafting screen lists it. */
export interface StaffSavedDesign {
  readonly patchId: string;
  readonly title: string;
  /** The saved designs it is built on, in order. */
  readonly on: readonly string[];
}

/** How many saved designs the screen lists, newest first. */
const SAVED_DESIGNS_SHOWN = 12;

/**
 * The author's own saved designs on the live application that are not out
 * for review: the newest of each name, never a set of others or a role.
 */
export async function staffSavedDesigns(
  pool: Pool,
  context: Context,
  releaseId: string,
): Promise<readonly StaffSavedDesign[]> {
  return withTrustedRequestTransaction(pool, context, async (client) => {
    const { rows } = await client.query<{ revision: string }>(
      `SELECT app_package_revision_id AS revision FROM platform.tenant_releases
        WHERE tenant_id = $1 AND environment_id = $2 AND release_id = $3`,
      [context.tenantId, context.environmentId, releaseId],
    );
    return rows[0] ? listSavedDesigns(client, context, rows[0].revision) : [];
  });
}

async function listSavedDesigns(
  client: PoolClient,
  context: Context,
  parentRevisionId: string,
): Promise<readonly StaffSavedDesign[]> {
  const rows = await savedRows(client, context, parentRevisionId, []);
  const listed: StaffSavedDesign[] = [];
  for (const row of [...rows].reverse()) {
    if (listed.length === SAVED_DESIGNS_SHOWN) break;
    const parts = designParts(row.change);
    const own = parts?.at(-1);
    if (
      !parts ||
      !own ||
      row.channel !== 'visualBuilder' ||
      !isVersion(row.change) ||
      (own.change.kind !== 'addField' && own.change.kind !== 'changeSet') ||
      savedAgain(rows, own.change, row.at, context.principalId)
    )
      continue;
    const [request] =
      (await callStaffReviewFunction<{ status: string }>(
        client,
        context,
        'staff_review_request_status',
        [row.patchId],
      )) ?? [];
    if (
      request &&
      ['REQUESTED', 'PREPARING', 'PREPARED', 'APPROVED'].includes(
        request.status,
      )
    )
      continue;
    listed.push({
      patchId: row.patchId,
      title: customizeChangeTitle(own.change),
      on: parts.slice(0, -1).map(({ change }) => customizeChangeTitle(change)),
    });
  }
  return listed.reverse();
}

/** The live revision the author builds on, and one of their saved designs. */
export async function savedDesignBase(
  client: Client,
  context: Context,
  releaseId: string,
  patchId: string,
): Promise<{ row: SavedDesign; definition: Buffer } | null> {
  const { rows } = await client.query<{
    parent: string;
    desired_state: Buffer;
  }>(
    `SELECT patch.parent_revision_id AS parent, revision.desired_state
       FROM platform.customization_patches AS patch
       JOIN platform.tenant_releases AS live
         ON live.tenant_id = patch.tenant_id
        AND live.environment_id = patch.environment_id
        AND live.release_id = $4
        AND live.app_package_revision_id = patch.parent_revision_id
       JOIN platform.app_package_revisions AS revision
         ON revision.tenant_id = patch.tenant_id
        AND revision.revision_id = patch.resulting_revision_id
      WHERE patch.tenant_id = $1 AND patch.environment_id = $2
        AND patch.authored_by = $3 AND patch.patch_id = $5
        AND patch.channel = 'visualBuilder'`,
    [
      context.tenantId,
      context.environmentId,
      context.principalId,
      releaseId,
      patchId,
    ],
  );
  const found = rows[0];
  if (!found) return null;
  const row = (await savedRows(client, context, found.parent, [patchId])).find(
    (saved) => saved.patchId === patchId,
  );
  return row ? { row, definition: found.desired_state } : null;
}

/**
 * The first read the set's designs need that this person does not have now,
 * by the live gateway; a query the live application does not have belongs to
 * a design of the set itself.
 */
export async function designSetReadable(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  view: RequestRuntimeView,
  authored: { readonly queries?: readonly { readonly queryId: string }[] },
  parts: readonly DesignPart[],
): Promise<boolean> {
  const live = new Set(authored.queries?.map(({ queryId }) => queryId));
  for (const id of designSetReads(authored, parts))
    if (
      live.has(id) &&
      (await queries.previewEligibility(view, id, null)) !== 'eligible'
    )
      return false;
  return true;
}

const LIVE_BASE_SQL = `SELECT revision.desired_state, revision.revision_id
   FROM platform.tenant_releases AS release
   JOIN platform.tenant_release_admissions AS admission
     ON admission.tenant_id = release.tenant_id
    AND admission.environment_id = release.environment_id
    AND admission.release_id = release.release_id
    AND admission.verification_evidence_id = release.verification_evidence_id
   JOIN platform.app_package_revisions AS revision
     ON revision.tenant_id = release.tenant_id
    AND revision.revision_id = release.app_package_revision_id
  WHERE release.tenant_id = $1 AND release.environment_id = $2
    AND release.release_id = $3 AND release.content_hash = $4
    AND EXISTS (SELECT FROM platform.customization_permission_roles())`;

export type StaffDesignSetResult =
  | { readonly status: 'refused'; readonly message: string }
  | { readonly status: 'submitted'; readonly titles: readonly string[] }
  | {
      readonly status: 'preview';
      readonly titles: readonly string[];
      /** The reviewer's text, word for word. */
      readonly text: string;
      readonly effects?: ChangeSetPreview;
      readonly token?: string;
      readonly withheld?: string;
    };

/**
 * STAFF-PUBLISH-SET-1: the signed-in author's ticked designs as one review.
 * The first call saves the set (an ordinary draft) and returns the text the
 * reviewer reads with a token for exactly this set, person and live version;
 * the second sends it. Every check runs in both. `finishReads` ends the page
 * snapshot before anything is written.
 */
export function staffDesignSet(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts: {
    readonly key: Buffer;
    readonly write: (
      input: unknown,
      actor: Context,
      preview: StaffPreviewBase,
    ) => Promise<DraftOutcome>;
    readonly submit: StaffReviewSubmit;
    readonly withheld?: StaffReviewWithheld;
  },
) {
  return async (
    view: RequestRuntimeView,
    ids: readonly string[],
    token: string | undefined,
    finishReads: () => Promise<void>,
  ): Promise<StaffDesignSetResult | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    const refused = (message: string) => ({
      status: 'refused' as const,
      message,
    });
    if (ids.length < 1 || ids.length > MAX_DESIGNS_PER_SET)
      return refused(
        `Choose two to ${String(MAX_DESIGNS_PER_SET)} saved designs.`,
      );
    const source = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        if (!snapshot) return null;
        const { rows } = await client.query<{
          desired_state: Buffer;
          revision_id: string;
        }>(LIVE_BASE_SQL, [
          context.tenantId,
          context.environmentId,
          view.release.releaseId,
          view.release.contentHash,
        ]);
        const live = rows[0];
        if (!live) return null;
        return {
          definition: live.desired_state,
          policyEpoch: snapshot.policyVersion,
          rows: (await savedRows(client, context, live.revision_id, [])).filter(
            (row) => ids.includes(row.patchId),
          ),
        };
      },
    );
    if (!source) return null;
    if (source.rows.length !== new Set(ids).size)
      return refused(
        'One of these is not a design you saved on the application as it is now. Go back to Customize and choose again.',
      );
    const composed = composeDesignSet(source.rows);
    if (!composed) return refused('Choose at least two saved designs.');
    // Ticking a design together with the ones it is built on names the set
    // it was saved in: the same set, never a second one of the same content.
    const change =
      source.rows.find(
        (row) => isDesignSet(row.change) && sameDesigns(row.change, composed),
      )?.change ?? composed;
    const parts = designParts(change)!;
    const titles = parts.map((part) => customizeChangeTitle(part.change));
    if (parts.length > MAX_DESIGNS_PER_SET)
      return refused(
        `These are ${String(parts.length)} designs with the ones they are built on; one review holds at most ${String(MAX_DESIGNS_PER_SET)}.`,
      );
    const authored = canonicalAuthoredProjection(
      parseNormalizedApplicationPackageJson(source.definition),
    );
    // Asked again when the set is saved, sent and prepared; asked here so
    // nothing is saved for a set that could never be sent.
    const problem = designSetProblem(authored, parts);
    if (problem !== null) return refused(notInASet(parts[problem]!));
    if (!(await designSetReadable(queries, view, authored, parts)))
      return refused(
        'You can no longer open a record type one of these designs names, so the set cannot be sent.',
      );
    const generation: StaffPreviewBase = {
      policyEpoch: source.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    const sign = (patchId: string) =>
      createHmac('sha256', drafts.key)
        .update('northstar.staff-design-set/v1\0')
        .update(
          JSON.stringify([
            context.tenantId,
            context.environmentId,
            context.principalId,
            generation,
            canonicalize(change),
            patchId,
          ]),
        )
        .digest();
    await finishReads();
    if (token !== undefined) {
      const [patchId = '', signature = ''] = token.split('.');
      if (!timingSafeEqual(Buffer.from(signature, 'hex'), sign(patchId)))
        return refused(
          'The application, your access or one of these designs changed. Go back to Customize and choose again.',
        );
      try {
        await drafts.submit(patchId, context, generation);
      } catch (error) {
        if (
          error instanceof Error &&
          error.name === 'CustomizationServiceRefusal'
        )
          return refused(error.message);
        throw error;
      }
      return { status: 'submitted', titles };
    }
    const outcome = await drafts.write(change, context, generation);
    if (outcome.status !== 'drafted') return refused(outcome.message);
    const withheld = await drafts.withheld?.(outcome.patchId, context);
    return {
      status: 'preview',
      titles,
      text: outcome.renderedDiff,
      ...(outcome.changeSet && { effects: outcome.changeSet }),
      ...(withheld
        ? { withheld }
        : {
            token:
              outcome.patchId + '.' + sign(outcome.patchId).toString('hex'),
          }),
    };
  };
}
