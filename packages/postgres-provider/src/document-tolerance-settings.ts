import type { PoolClient } from 'pg';

import {
  documentToleranceProblems,
  type DocumentTolerance,
  type DocumentTolerancePreset,
  type DocumentToleranceValue,
} from '@north-star/canonical-model';

import type { CurrentPolicyPermissionBinding } from './current-policy.js';

/**
 * P2P-0: the caller of a company's document tolerance settings (migration
 * 0150). The configure permission is a fixed platform ID that no release
 * declares and no seed grants: until an administrator grants it, every put is
 * refused, and every company reads the stored default (the built-in behaviour
 * today). The SQL checks the live grant on a membership covering the company.
 *
 * The client is a runtime-role client inside a trusted request transaction
 * (`withTrustedRequestTransaction`), read committed.
 */
export const DOCUMENT_TOLERANCE_RESOURCE_ID =
  'northstar.runtime:settings.document_tolerance';

export const DOCUMENT_TOLERANCE_CONFIGURE_BINDING = Object.freeze({
  action: 'configure',
  permissionId: 'northstar.runtime:permission.document_tolerance_configure',
  resourceId: DOCUMENT_TOLERANCE_RESOURCE_ID,
  scopeMode: 'resource',
} as const satisfies CurrentPolicyPermissionBinding);

export const DOCUMENT_TOLERANCE_REFUSALS = [
  'DOCUMENT_TOLERANCE_DENIED',
  'DOCUMENT_TOLERANCE_INVALID',
  'DOCUMENT_TOLERANCE_STALE',
  'DOCUMENT_TOLERANCE_UNREADABLE',
] as const;
export type DocumentToleranceRefusalCode =
  (typeof DOCUMENT_TOLERANCE_REFUSALS)[number];

export class DocumentToleranceRefusal extends Error {
  override readonly name = 'DocumentToleranceRefusal';
  constructor(
    readonly code: DocumentToleranceRefusalCode,
    readonly detail: readonly string[] = [],
  ) {
    super(detail.length === 0 ? code : `${code}: ${detail.join(' ')}`);
  }
}

interface ToleranceRow {
  revision: string;
  price_percent: string | null;
  line_absolute_minor: string | null;
  document_absolute_minor: string | null;
  absolute_currency: string | null;
  over_receipt_percent: string;
  hold_favourable: boolean;
  preset: DocumentTolerancePreset;
}

export interface DocumentToleranceRevision extends DocumentTolerance {
  readonly principalId: string;
  readonly recordedAt: string;
}

const COLUMNS = `revision::text AS revision, price_percent, line_absolute_minor::text AS line_absolute_minor,
  document_absolute_minor::text AS document_absolute_minor, absolute_currency, over_receipt_percent,
  hold_favourable, preset`;

const minor = (text: string | null) => (text === null ? null : BigInt(text));

function tolerance(settingId: string, row: ToleranceRow): DocumentTolerance {
  return Object.freeze({
    settingId,
    revision: Number(row.revision),
    preset: row.preset,
    pricePercent: row.price_percent,
    lineAbsoluteMinor: minor(row.line_absolute_minor),
    documentAbsoluteMinor: minor(row.document_absolute_minor),
    absoluteCurrency: row.absolute_currency,
    overReceiptPercent: row.over_receipt_percent,
    holdFavourable: row.hold_favourable,
  });
}

function refused(error: unknown): never {
  const message = error instanceof Error ? error.message : '';
  const code = DOCUMENT_TOLERANCE_REFUSALS.find((name) => name === message);
  if (code === undefined) throw error;
  const detail = (error as { detail?: unknown }).detail;
  throw new DocumentToleranceRefusal(
    code,
    typeof detail === 'string' ? [detail] : [],
  );
}

/**
 * The company's current limits for one setting. Revision 0 is the stored
 * default. Refuses when the caller has no membership covering the company.
 */
export async function readDocumentTolerance(
  client: PoolClient,
  companyId: string,
  settingId: string,
): Promise<DocumentTolerance> {
  const { rows } = await client.query<ToleranceRow>(
    `SELECT ${COLUMNS} FROM platform.document_tolerance($1::uuid, $2::text)`,
    [companyId, settingId],
  );
  if (rows.length !== 1)
    throw new DocumentToleranceRefusal('DOCUMENT_TOLERANCE_UNREADABLE');
  return tolerance(settingId, rows[0]!);
}

/** Every stored revision of one setting, oldest first, with who and when. */
export async function documentToleranceHistory(
  client: PoolClient,
  companyId: string,
  settingId: string,
): Promise<readonly DocumentToleranceRevision[]> {
  const { rows } = await client.query<
    ToleranceRow & { principal_id: string; recorded_at: string }
  >(
    `SELECT ${COLUMNS}, principal_id::text AS principal_id, recorded_at::text AS recorded_at
       FROM platform.document_tolerance_history($1::uuid, $2::text)`,
    [companyId, settingId],
  );
  return rows.map((row) =>
    Object.freeze({
      ...tolerance(settingId, row),
      principalId: row.principal_id,
      recordedAt: row.recorded_at,
    }),
  );
}

export interface DocumentTolerancePut {
  readonly companyId: string;
  readonly settingId: string;
  /** The revision the person edited (0 when they edited the stored default). */
  readonly expectedRevision: number;
  readonly value: DocumentToleranceValue;
}

/**
 * The governed put: appends the next revision and returns it. The stored preset
 * label is derived from the values by the SQL, never sent. Refuses by name:
 * DENIED (no live configure grant covering the company), STALE (another put
 * landed after the edited revision), INVALID (a value storage refuses, or an
 * edited revision that is not a whole number from 0).
 */
export async function putDocumentTolerance(
  client: PoolClient,
  put: DocumentTolerancePut,
): Promise<number> {
  const problems = [...documentToleranceProblems(put.settingId, put.value)];
  // A revision is a whole number SQL bigint holds exactly; 1.5 or 2**63 would
  // otherwise reach the cast and fail as a raw database error.
  if (!Number.isSafeInteger(put.expectedRevision) || put.expectedRevision < 0)
    problems.push('The edited revision is a whole number from 0.');
  if (problems.length > 0)
    throw new DocumentToleranceRefusal('DOCUMENT_TOLERANCE_INVALID', problems);
  const { value } = put;
  try {
    const { rows } = await client.query<{ revision: string }>(
      `SELECT platform.document_tolerance_put($1::uuid, $2::text, $3::bigint, $4::numeric, $5::bigint,
         $6::bigint, $7::text, $8::numeric, $9::boolean)::text AS revision`,
      [
        put.companyId,
        put.settingId,
        put.expectedRevision,
        value.pricePercent,
        value.lineAbsoluteMinor?.toString() ?? null,
        value.documentAbsoluteMinor?.toString() ?? null,
        value.absoluteCurrency,
        value.overReceiptPercent,
        value.holdFavourable,
      ],
    );
    return Number(rows[0]!.revision);
  } catch (error) {
    refused(error);
  }
}
