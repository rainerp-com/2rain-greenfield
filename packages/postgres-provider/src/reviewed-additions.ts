import { createHash } from 'node:crypto';

import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
} from '@north-star/customization';
import type { MintedUuid } from '@north-star/platform-runtime';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { PoolClient } from 'pg';

import type { ParsedRelease } from './composed-application-runtime.js';
import { withCount, type CountedAtZero } from './credit-limit-zero.js';
import { liveWords } from './live-change-numbers.js';
import { ReleaseApprovalError } from './release-approval-error.js';
import { loadPersistedDiffRelease } from './release-diff-binding.js';
import type { StepBackCounted } from './step-back-text.js';
import { whatReturns, type ReviewedAdditions } from './reviewed-text.js';
import { parseUpgradeRecord, type UpgradeRow } from './upgrade-record.js';

interface SavedChange {
  readonly id: MintedUuid;
  readonly kind: string;
  readonly payload: string;
  readonly digest: string;
}
/** What `platform.staff_reviewed_rows` gives of one review. */
interface ReviewedRows {
  readonly change:
    | (SavedChange & {
        readonly helped: boolean | null;
        readonly wasLive: boolean;
      })
    | null;
  readonly upgrade:
    | (Omit<UpgradeRow, 'payload'> & {
        readonly payload: string;
        /** The shipped version that the live design stands on. */
        readonly shipped: MintedUuid;
        readonly changes: readonly SavedChange[];
      })
    | null;
}

/** Refused for good, as other words are: the person who said yes is told. */
const altered = (what: string) =>
  new ReleaseApprovalError(
    'REVIEWED_DIFF_MISMATCH',
    `${what} of this review cannot be read as it was saved`,
  );

/** The change as it was saved, or nothing at all. */
function read(saved: SavedChange): {
  readonly raw: unknown;
  readonly patch: CustomizationPatch;
} {
  if (
    createHash('sha256').update(saved.payload, 'utf8').digest('hex') !==
    saved.digest
  )
    throw altered('a change');
  const raw: unknown = JSON.parse(saved.payload);
  const parsed = parseCustomizationPatch(raw);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== saved.kind)
    throw altered('a change');
  return { raw, patch: parsed.patch };
}

/**
 * ANSWERS-SIGNED-1: what stands beside the comparison in the text of one review,
 * read by the verifier from the stored rows: the saved change, or the new version
 * with its answers. Every field is filled in here, so what is added to the text
 * later does not compile until the verifier knows where to read it.
 */
export async function storedAdditions(
  client: PoolClient,
  context: TrustedRequestContext,
  review: {
    readonly preparation_id: MintedUuid;
    readonly reviewed_counted: CountedAtZero | StepBackCounted | null;
    /** ROAD-SIGNED-1: who asked for this step back; null for everything else. */
    readonly staff_step_back_by: string | null;
  },
  source: ParsedRelease,
  candidate: ParsedRelease,
): Promise<ReviewedAdditions> {
  const {
    rows: [row],
  } = await client.query<{ found: ReviewedRows }>(
    'SELECT platform.staff_reviewed_rows($1,$2,$3) AS found',
    [context.tenantId, context.environmentId, review.preparation_id],
  );
  const { change, upgrade } = row!.found;
  const saved = change && read(change);
  const design = ({ normalizedDefinitionBytes }: ParsedRelease) =>
    parseNormalizedApplicationPackageJson(normalizedDefinitionBytes);
  const counted = review.reviewed_counted;
  const underWay = counted && 'underWay' in counted ? counted.underWay : [];
  return {
    answers: upgrade
      ? await answersOf(client, context, upgrade, source, candidate)
      : null,
    change: saved && {
      now: withCount(
        saved.patch,
        counted && 'underWay' in counted ? null : counted,
      ),
      drafted: saved.patch,
    },
    returning:
      change && saved
        ? whatReturns(saved.raw, change.wasLive, source, candidate)
        : [],
    // A program of a company is signed beside this text, as a term of its own.
    workflow: null,
    assistantHelped: change?.helped === true,
    live: liveWords(saved?.patch, source, candidate),
    stepBack:
      review.staff_step_back_by === null
        ? null
        : { live: design(source), back: design(candidate), underWay },
  };
}

async function answersOf(
  client: PoolClient,
  context: TrustedRequestContext,
  row: NonNullable<ReviewedRows['upgrade']>,
  source: ParsedRelease,
  candidate: ParsedRelease,
): Promise<ReviewedAdditions['answers']> {
  const upgrade = parseUpgradeRecord({
    ...row,
    payload: Buffer.from(row.payload, 'utf8'),
  });
  if (!upgrade) throw altered('the new version');
  if (!upgrade.answers.length) return null;
  const changes = new Map(row.changes.map((one) => [one.id, one]));
  const design = ({ normalizedDefinitionBytes }: ParsedRelease) =>
    parseNormalizedApplicationPackageJson(normalizedDefinitionBytes);
  return {
    given: upgrade.answers,
    patchIds: upgrade.patchIds,
    changes: upgrade.patchIds.map((id) => {
      const one = changes.get(id);
      if (!one) throw altered('a change');
      return read(one).patch;
    }),
    live: design(source),
    result: design(candidate),
    shipped: {
      before: design(
        await loadPersistedDiffRelease(client, context, row.shipped),
      ),
      after: design(
        await loadPersistedDiffRelease(client, context, upgrade.baseReleaseId),
      ),
    },
  };
}
