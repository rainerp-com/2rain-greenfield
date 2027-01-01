import { createHash } from 'node:crypto';

import {
  UpgradeAnswersSchema,
  type AcknowledgementInput,
  type UpgradeAnswer,
} from '@north-star/customization';
import type { MintedUuid } from '@north-star/platform-runtime';

/** A prepared new version of ours as its own row says it. Whoever reads one, the
 * service or the verifier of an approval, reads it here: a row whose bytes do
 * not say what it says is no upgrade. */
export interface UpgradeRecord {
  readonly compilerAcknowledgement?: AcknowledgementInput | null;
  readonly upgradeId: MintedUuid;
  readonly sourceReleaseId: MintedUuid;
  readonly baseReleaseId: MintedUuid;
  readonly candidateReleaseId: MintedUuid;
  readonly candidateRevisionId: MintedUuid;
  readonly patchIds: readonly MintedUuid[];
  /** UPGRADE-REPAIR-1: every answer that holds in it, those of the upgrade
   * before it included. */
  readonly answers: readonly UpgradeAnswer[];
}

export interface UpgradeRow {
  compiler_acknowledgement: AcknowledgementInput | null;
  upgrade_id: MintedUuid;
  source_release_id: MintedUuid;
  base_release_id: MintedUuid;
  candidate_release_id: MintedUuid;
  candidate_revision_id: MintedUuid;
  payload: Uint8Array;
  payload_digest: string;
}

export function parseUpgradeRecord(row: UpgradeRow): UpgradeRecord | null {
  const bytes = Buffer.from(row.payload);
  let payload: Record<string, unknown> | null;
  try {
    payload = JSON.parse(bytes.toString('utf8')) as Record<
      string,
      unknown
    > | null;
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  const patchIds = payload.patchIds;
  // The approval names the upgrade by its ID, and the ID is made from these
  // very bytes: with other answers, or without them, it is not that upgrade.
  const answers = UpgradeAnswersSchema.safeParse(payload.answers ?? []);
  if (
    !answers.success ||
    (madeFromItsBytes(row.upgrade_id)
      ? upgradeIdOf(bytes) !== row.upgrade_id
      : 'answers' in payload)
  )
    return null;
  if (
    createHash('sha256').update(bytes).digest('hex') !== row.payload_digest ||
    payload.version !== 'northstar.customization-upgrade/v1' ||
    payload.sourceReleaseId !== row.source_release_id ||
    payload.baseReleaseId !== row.base_release_id ||
    payload.candidateReleaseId !== row.candidate_release_id ||
    payload.candidateRevisionId !== row.candidate_revision_id ||
    !Array.isArray(patchIds) ||
    patchIds.length === 0 ||
    patchIds.some(
      (id) =>
        typeof id !== 'string' ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id),
    ) ||
    new Set(patchIds).size !== patchIds.length
  )
    return null;
  return {
    compilerAcknowledgement: row.compiler_acknowledgement,
    upgradeId: row.upgrade_id,
    sourceReleaseId: row.source_release_id,
    baseReleaseId: row.base_release_id,
    candidateReleaseId: row.candidate_release_id,
    candidateRevisionId: row.candidate_revision_id,
    patchIds: patchIds as MintedUuid[],
    answers: answers.data,
  };
}

/** UPGRADE-REPAIR-1: a UUID of version 8 (RFC 9562) out of the row's SHA-256.
 * Version 4 are the rows from before, which hold no answers. */
export function upgradeIdOf(payload: Uint8Array): MintedUuid {
  const hex = createHash('sha256')
    .update('northstar.customization-upgrade-id/v1\0')
    .update(payload)
    .digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${((parseInt(hex[16]!, 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-') as MintedUuid;
}
const madeFromItsBytes = (upgradeId: string) => upgradeId[14] === '8';
