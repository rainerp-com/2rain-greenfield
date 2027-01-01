/**
 * PUBLISH-RETRY-1: probe records an earlier, unfinished verification left
 * live, recognised by proof and never by a name pattern or by age.
 *
 * A record is a leftover of release R when, in its change documents (the
 * audit row every audited write leaves):
 *
 * - its first change document is revision 1, written under R by the
 *   verification identity (the trusted context verification runs as: a HUMAN
 *   execution principal that is also the initiating human, with no subject,
 *   approver or delegation);
 * - R has neither admission nor evidence, and was never a fresh install's
 *   intermediate release (so R was never live: only its own verification can
 *   have written under it);
 * - every later change document of the record is by that same identity under
 *   that same release (no later change by anyone else);
 * - its last change document is not its archive.
 *
 * A record that verification of R created but that someone else changed
 * afterwards (another principal, another release) is "touched": verification
 * of R refuses by name and changes nothing. A record whose last change
 * document is an archive by the verification identity is clean.
 *
 * The finder reads candidates for R and, when the caller holds the release
 * scope lock (so no other verification can be running on this tenant
 * environment), for every other release of the environment with neither
 * admission nor evidence: abandoned drafts.
 */
import type { PoolClient } from 'pg';

/**
 * One tenant environment's release-scope lock key (`withReleaseScopeLock`).
 * The only place the key string is built: every lock taker and the
 * `pg_locks` read below call this (review M4).
 */
export function releaseScopeLockKey(identity: {
  readonly tenantId: string;
  readonly environmentId: string;
}): string {
  return `northstar.release-scope:${identity.tenantId}:${identity.environmentId}`;
}

/** A change document of a candidate record, as the finder reads it. */
export interface LeftoverChangeDocument {
  readonly recordType: string;
  readonly recordId: string;
  readonly revision: number;
  readonly releaseId: string;
  readonly executionPrincipalKind: string;
  readonly executionPrincipalId: string;
  readonly subjectPrincipalId: string | null;
  readonly initiatingHumanId: string | null;
  readonly approvingHumanId: string | null;
  readonly delegationId: string | null;
  /** Its changes set `archiveStatus` to true. */
  readonly archives: boolean;
  /** The `legalEntityId` its changes set, if any. */
  readonly legalEntityId: string | null;
  /** Microseconds since the epoch, as text. */
  readonly at: string;
}

export interface LeftoverRecord {
  readonly entityId: string;
  readonly recordId: string;
  /** The release whose verification created it. */
  readonly releaseId: string;
  readonly legalEntityId: string | null;
  /** The revision of its last change document, as the proof saw it. */
  readonly revision: number;
  /**
   * Its change documents as the proof saw them (`changeDocumentsProof`).
   * Review H3: just before its archive they are read again; if any was
   * written since (a person's edit always writes one), it is refused as
   * touched. Its row revision is not compared: a line write refreshes its
   * header's stored totals and moves the header's revision with no change
   * document of the header's own.
   */
  readonly documents: string;
}

export interface TouchedRecord extends LeftoverRecord {
  readonly reason: string;
}

export interface LeftoverFindings {
  /** Live leftovers, oldest first (the order verification created them). */
  readonly leftovers: readonly LeftoverRecord[];
  /** Records a candidate release's verification created that someone else changed. */
  readonly touched: readonly TouchedRecord[];
  /** Every record proven written only by a candidate's verification, live or archived. */
  readonly proven: readonly LeftoverRecord[];
  /**
   * Review H1: some change document of a candidate record was written by the
   * verification identity under `binding.releaseId` (its own probe records, or another draft's leftovers
   * an earlier attempt of it archived): that release had an earlier attempt.
   */
  readonly attempted: boolean;
}

/** `recordId of entity`, as refusals name records. */
export function recordName(record: {
  readonly entityId: string;
  readonly recordId: string;
}): string {
  return `${record.recordId} of ${record.entityId}`;
}

/**
 * One record's change documents, as a proof that changes when any change
 * document is written to the record (or removed from it).
 */
export function changeDocumentsProof(
  documents: readonly LeftoverChangeDocument[],
): string {
  return documents
    .map(
      (doc) =>
        `${String(doc.revision)}@${doc.at}@${doc.releaseId}@${doc.executionPrincipalKind}:${doc.executionPrincipalId}${doc.archives ? '@archive' : ''}`,
    )
    .sort()
    .join(';');
}

function byVerifier(doc: LeftoverChangeDocument, principalId: string): boolean {
  return (
    doc.executionPrincipalKind === 'HUMAN' &&
    doc.executionPrincipalId === principalId &&
    doc.initiatingHumanId === principalId &&
    doc.subjectPrincipalId === null &&
    doc.approvingHumanId === null &&
    doc.delegationId === null
  );
}

/**
 * Classifies the change documents of every record that has a revision-1
 * change document under a candidate release by the verification identity.
 * `documents` is ordered by record, then revision, then time.
 */
export function classifyLeftovers(
  documents: readonly LeftoverChangeDocument[],
  binding: {
    readonly principalId: string;
    readonly candidateReleaseIds: ReadonlySet<string>;
    /** The release being verified (`attempted`). */
    readonly releaseId?: string;
  },
): LeftoverFindings {
  const attempted =
    binding.releaseId !== undefined &&
    documents.some(
      (doc) =>
        doc.releaseId === binding.releaseId &&
        byVerifier(doc, binding.principalId),
    );
  const groups = new Map<string, LeftoverChangeDocument[]>();
  for (const doc of documents) {
    const key = `${doc.recordType}\u0000${doc.recordId}`;
    const group = groups.get(key);
    if (group) group.push(doc);
    else groups.set(key, [doc]);
  }
  const leftovers: (LeftoverRecord & { readonly at: bigint })[] = [];
  const touched: TouchedRecord[] = [];
  const proven: LeftoverRecord[] = [];
  for (const docs of groups.values()) {
    const ordered = [...docs].sort(
      (a, b) =>
        a.revision - b.revision ||
        (BigInt(a.at) < BigInt(b.at)
          ? -1
          : BigInt(a.at) > BigInt(b.at)
            ? 1
            : 0),
    );
    const created = ordered.find(
      (doc) =>
        doc.revision === 1 &&
        byVerifier(doc, binding.principalId) &&
        binding.candidateReleaseIds.has(doc.releaseId),
    );
    // Not created by a candidate release's verification: never a leftover.
    if (!created) continue;
    const last = ordered[ordered.length - 1]!;
    const record = {
      entityId: created.recordType,
      recordId: created.recordId,
      releaseId: created.releaseId,
      legalEntityId: created.legalEntityId,
      revision: last.revision,
      documents: changeDocumentsProof(ordered),
    };
    // Archived by a verification (its own, or a later one clearing an
    // abandoned draft's leftovers): nothing to do.
    const archived = last.archives && byVerifier(last, binding.principalId);
    let reason: string | null = null;
    if (
      ordered[0] !== created ||
      ordered.some((doc) => doc !== created && doc.revision === 1)
    )
      reason = 'it was created more than once';
    else
      for (const doc of ordered.slice(1)) {
        if (!byVerifier(doc, binding.principalId)) {
          reason = `revision ${String(doc.revision)} was made by someone else`;
          break;
        }
        if (
          doc.releaseId !== created.releaseId &&
          !(doc === last && archived)
        ) {
          reason = `revision ${String(doc.revision)} was made under another release`;
          break;
        }
      }
    if (reason !== null) {
      if (!archived) touched.push({ ...record, reason });
      continue;
    }
    proven.push(record);
    if (!archived) leftovers.push({ ...record, at: BigInt(created.at) });
  }
  leftovers.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return {
    leftovers: leftovers.map((entry) => ({
      entityId: entry.entityId,
      recordId: entry.recordId,
      releaseId: entry.releaseId,
      legalEntityId: entry.legalEntityId,
      revision: entry.revision,
      documents: entry.documents,
    })),
    touched,
    proven,
    attempted,
  };
}

/** A change document that archives its record. */
const ARCHIVES = `'[{"fieldId": "archiveStatus", "newState": {"state": "VALUE", "value": true}}]'::jsonb`;

/**
 * Releases of this tenant environment whose leftovers may be looked for: R
 * when it has neither admission nor evidence, and, when `others`, every other
 * release with neither. Review M2: a fresh install's intermediate release is
 * admitted in its own table only and was the live pointer in turn, so it is
 * never a candidate.
 */
export async function leftoverCandidateReleases(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  releaseId: string,
  others: boolean,
): Promise<string[]> {
  const { rows } = await client.query<{ release_id: string }>(
    `SELECT r.release_id::text AS release_id
       FROM platform.tenant_releases r
      WHERE r.tenant_id = $1 AND r.environment_id = $2
        AND ($4 OR r.release_id = $3::uuid)
        AND NOT EXISTS (
          SELECT 1 FROM platform.tenant_release_admissions a
           WHERE a.tenant_id = r.tenant_id AND a.environment_id = r.environment_id
             AND a.release_id = r.release_id)
        AND NOT EXISTS (
          SELECT 1 FROM platform.release_verification_evidence e
           WHERE e.tenant_id = r.tenant_id AND e.environment_id = r.environment_id
             AND e.verification_evidence_id = r.verification_evidence_id)
        AND NOT EXISTS (
          SELECT 1 FROM platform.fresh_tenant_intermediate_release_admissions f
           WHERE f.tenant_id = r.tenant_id AND f.environment_id = r.environment_id
             AND f.release_id = r.release_id)
      ORDER BY r.release_id`,
    [scope.tenantId, scope.environmentId, releaseId, others],
  );
  return rows.map((row) => row.release_id);
}

/** The columns a `LeftoverChangeDocument` is read from (`d`: change documents). */
const DOCUMENT_COLUMNS = `d.record_type, d.record_id, d.revision::text AS revision,
            d.release_id::text AS release_id, d.execution_principal_kind,
            d.execution_principal_id::text AS execution_principal_id,
            d.subject_principal_id::text AS subject_principal_id,
            d.initiating_human_id::text AS initiating_human_id,
            d.approving_human_id::text AS approving_human_id,
            d.delegation_id::text AS delegation_id,
            d.changes @> ${ARCHIVES} AS archives,
            (SELECT c->'newState'->>'value'
               FROM jsonb_array_elements(d.changes) AS c
              WHERE c->>'fieldId' = 'legalEntityId'
              LIMIT 1) AS legal_entity_id,
            (extract(epoch FROM d.recorded_at) * 1000000)::bigint::text AS at`;

interface DocumentRow {
  record_type: string;
  record_id: string;
  revision: string;
  release_id: string;
  execution_principal_kind: string;
  execution_principal_id: string;
  subject_principal_id: string | null;
  initiating_human_id: string | null;
  approving_human_id: string | null;
  delegation_id: string | null;
  archives: boolean;
  legal_entity_id: string | null;
  at: string;
}

function documentFromRow(row: DocumentRow): LeftoverChangeDocument {
  return {
    recordType: row.record_type,
    recordId: row.record_id,
    revision: Number(row.revision),
    releaseId: row.release_id,
    executionPrincipalKind: row.execution_principal_kind,
    executionPrincipalId: row.execution_principal_id,
    subjectPrincipalId: row.subject_principal_id,
    initiatingHumanId: row.initiating_human_id,
    approvingHumanId: row.approving_human_id,
    delegationId: row.delegation_id,
    archives: row.archives,
    legalEntityId: row.legal_entity_id,
    at: row.at,
  };
}

/**
 * Review H3: one record's change documents now, read again just before its
 * archive and compared with its proof (`LeftoverRecord.documents`).
 */
export async function recordChangeDocuments(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  record: { readonly entityId: string; readonly recordId: string },
): Promise<LeftoverChangeDocument[]> {
  const { rows } = await client.query<DocumentRow>(
    `SELECT ${DOCUMENT_COLUMNS}
       FROM platform.trust_business_change_documents d
      WHERE d.tenant_id = $1 AND d.environment_id = $2
        AND d.record_type = $3 AND d.record_id = $4
      ORDER BY d.revision, d.recorded_at`,
    [scope.tenantId, scope.environmentId, record.entityId, record.recordId],
  );
  return rows.map(documentFromRow);
}

/**
 * The record types there are documents of, each found by one step in the index
 * (tenant, environment, type, time), so that a look at what is new reads what is
 * new and not all that a company ever wrote.
 */
const RECORD_TYPES = `types(record_type) AS (
       (SELECT record_type FROM platform.trust_business_change_documents
         WHERE tenant_id = $1 AND environment_id = $2
         ORDER BY record_type LIMIT 1)
       UNION ALL
       SELECT (SELECT n.record_type
                 FROM platform.trust_business_change_documents n
                WHERE n.tenant_id = $1 AND n.environment_id = $2
                  AND n.record_type > types.record_type
                ORDER BY n.record_type LIMIT 1)
         FROM types WHERE types.record_type IS NOT NULL),
     `;

/** Every change document of every candidate record (see `classifyLeftovers`). */
export async function leftoverChangeDocuments(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  principalId: string,
  releaseIds: readonly string[],
  /** Only records first written from this moment on (as the database wrote it). */
  since: string | null = null,
): Promise<LeftoverChangeDocument[]> {
  if (!releaseIds.length) return [];
  const { rows } = await client.query<DocumentRow>(
    `WITH RECURSIVE ${since === null ? '' : RECORD_TYPES}created AS (
       SELECT DISTINCT d.record_type, d.record_id
         FROM ${
           since === null
             ? 'platform.trust_business_change_documents d'
             : `types CROSS JOIN LATERAL (
           SELECT * FROM platform.trust_business_change_documents
            WHERE tenant_id = $1 AND environment_id = $2
              AND record_type = types.record_type
              AND recorded_at >= $5::timestamptz) d`
         }
        WHERE d.tenant_id = $1 AND d.environment_id = $2
          AND d.release_id = ANY($4::uuid[]) AND d.revision = 1
          AND d.execution_principal_kind = 'HUMAN'
          AND d.execution_principal_id = $3::uuid)
     SELECT ${DOCUMENT_COLUMNS}
       FROM platform.trust_business_change_documents d
       JOIN created USING (record_type, record_id)
      WHERE d.tenant_id = $1 AND d.environment_id = $2
      ORDER BY d.record_type, d.record_id, d.revision, d.recorded_at`,
    [
      scope.tenantId,
      scope.environmentId,
      principalId,
      releaseIds,
      ...(since === null ? [] : [since]),
    ],
  );
  return rows.map(documentFromRow);
}

/** What unfinished checks left in a tenant environment, and when it was looked. */
export interface UnfinishedChecks {
  /** Somebody holds the release scope lock: what is found may be a check that runs. */
  readonly held: boolean;
  /** From where the next look may begin once nothing was found and `held` is false. */
  readonly next: string;
  readonly findings: LeftoverFindings;
}

/**
 * PUBLISH-CLEAN-1: what checks of any release left live, by the same proof,
 * without a release of one's own to check. With no check running, everything
 * that was written is committed, so the next look needs only what came after
 * this one; five minutes are looked at twice, for a statement that a killed
 * program had already sent.
 */
export async function unfinishedChecks(
  client: PoolClient,
  scope: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly principalId: string;
  },
  since: string | null,
  /** The environment whose lock stands for this one, when this is its trial place. */
  lockOf: { readonly tenantId: string; readonly environmentId: string } = scope,
): Promise<UnfinishedChecks> {
  const { rows } = await client.query<{ next: string }>(
    `SELECT (clock_timestamp() - interval '5 minutes')::text AS next`,
  );
  const held = await releaseScopeLockHeld(client, lockOf);
  // With `others` every release is looked at; the one named here is none.
  const releases = await leftoverCandidateReleases(
    client,
    scope,
    scope.tenantId,
    true,
  );
  const findings = classifyLeftovers(
    await leftoverChangeDocuments(
      client,
      scope,
      scope.principalId,
      releases,
      since,
    ),
    {
      principalId: scope.principalId,
      candidateReleaseIds: new Set(releases),
    },
  );
  return { held, next: rows[0]!.next, findings };
}

/**
 * The probe records an earlier, unfinished check of `releaseId` (run as
 * `scope.principalId`) left live, by entity: its own leftovers by the proof
 * rule (`classifyLeftovers`); empty once the release has admission or
 * evidence. The approval-time stored-computation row check leaves them out
 * (`assertNoLiveRows`): the release's check archives them first.
 */
export async function ownLeftoverRecordIds(
  client: PoolClient,
  scope: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly principalId: string;
  },
  releaseId: string,
): Promise<ReadonlyMap<string, readonly string[]>> {
  const releases = await leftoverCandidateReleases(
    client,
    scope,
    releaseId,
    false,
  );
  const { leftovers } = classifyLeftovers(
    await leftoverChangeDocuments(client, scope, scope.principalId, releases),
    {
      principalId: scope.principalId,
      candidateReleaseIds: new Set(releases),
      releaseId,
    },
  );
  const byEntity = new Map<string, string[]>();
  for (const record of leftovers) {
    if (record.releaseId !== releaseId) continue;
    const ids = byEntity.get(record.entityId);
    if (ids) ids.push(record.recordId);
    else byEntity.set(record.entityId, [record.recordId]);
  }
  return byEntity;
}

/**
 * COMPANY-2: whether an unfinished check left this live record, by the same
 * proof, whoever that check ran as. The caller holds the release scope lock, so
 * no check is running.
 */
export async function leftByUnfinishedCheck(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  record: { readonly entityId: string; readonly recordId: string },
  /** `leftoverCandidateReleases` of all releases. */
  candidateReleaseIds: ReadonlySet<string>,
): Promise<boolean> {
  const documents = await recordChangeDocuments(client, scope, record);
  const first = documents[0];
  return (
    first !== undefined &&
    classifyLeftovers(documents, {
      principalId: first.executionPrincipalId,
      candidateReleaseIds,
    }).leftovers.length === 1
  );
}

/** Whether any session holds this tenant environment's release-scope lock. */
export async function releaseScopeLockHeld(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
): Promise<boolean> {
  const { rows } = await client.query<{ held: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_catalog.pg_locks
        WHERE locktype = 'advisory' AND granted AND objsubid = 1
          AND database = (SELECT oid FROM pg_catalog.pg_database
                           WHERE datname = pg_catalog.current_database())
          AND ((classid::bigint << 32) | objid::bigint)
              = pg_catalog.hashtextextended($1, 0)) AS held`,
    [releaseScopeLockKey(scope)],
  );
  return rows[0]?.held === true;
}

/**
 * Every refusal code of this family, as a sentence a person can act on. The
 * Customize page and the start-up log show the sentence first, then the
 * detail.
 */
export const VERIFICATION_REFUSAL_SENTENCES: Readonly<Record<string, string>> =
  Object.freeze({
    VERIFICATION_PROBE_RECORDS_LEFT_LIVE:
      'An earlier check of this change stopped before it finished and left test records behind, and they could not be cleared safely now. Try again; if it keeps happening, ask support to clear the listed test records.',
    VERIFICATION_PROBE_RECORDS_TOUCHED:
      'An earlier check of this change left test records behind, and someone has changed them since, so they were left as they are and the change was not approved. Ask support to look at the listed records; nothing was changed.',
    VERIFICATION_LEFTOVER_CLEANUP_FAILED:
      'An earlier check of this change left test records behind and clearing them failed, so the change was not approved. Try again in a few minutes; if it keeps happening, ask support and quote the listed records.',
    VERIFICATION_PROBE_RECORD_UNREADABLE:
      'The check of this change could not read back some of its own test records to clear them, so the change was not approved. Try again; if it keeps happening, ask support and quote the listed records.',
    VERIFICATION_CLEANUP_INCOMPLETE:
      'The check of this change did not clear all of its test records, so the change was not approved. Approve it again: the next check clears what is left first.',
    VERIFICATION_CLEANUP_CONNECTION_WAIT:
      'The database was too busy to clear the test records of this check, so the change was not approved. Approve it again when the system is quieter: the next check clears what is left first.',
  });

/** The sentence for a refusal code of this family, or null. */
export function verificationRefusalSentence(code: unknown): string | null {
  return typeof code === 'string' &&
    Object.hasOwn(VERIFICATION_REFUSAL_SENTENCES, code)
    ? VERIFICATION_REFUSAL_SENTENCES[code]!
    : null;
}

/**
 * The refusal code of this family an error carries (its own, or its cleanup
 * error's, `runThenCleanup`), with its sentence; null for any other error.
 */
export function explainVerificationRefusal(
  error: unknown,
): { readonly code: string; readonly sentence: string } | null {
  for (const candidate of [
    error,
    (error as { cleanupError?: unknown } | null)?.cleanupError,
  ]) {
    const code = (candidate as { code?: unknown } | null)?.code;
    const sentence = verificationRefusalSentence(code);
    if (sentence) return { code: code as string, sentence };
  }
  return null;
}

/**
 * Puts the sentence first in an error of this family (the Customize page
 * shows the message); the detail stays after it. Returns the error.
 */
export function leadWithVerificationSentence<T>(error: T): T {
  const explained = explainVerificationRefusal(error);
  if (
    explained &&
    error instanceof Error &&
    !error.message.startsWith(explained.sentence)
  )
    error.message = `${explained.sentence} Detail: ${error.message}`;
  return error;
}
