import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  type SemanticQueryGateway,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  legalEntityIdsFromIssuedReadScope,
  trustedContextForRequestRuntimeView,
  verifyLegalEntityReadScope,
  type CurrentPolicyGateway,
  type LegalEntityReadScope,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  ImportTargetUnavailableError,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import { RecordImportInputError, CSV_LIMITS } from './record-import-csv.js';
import {
  importRecordValues,
  importResultDigest,
  type ScalarImportField,
} from './record-import-mapping.js';
import {
  rehearseRecordWrites,
  recordWriterRequestKey,
} from './record-writer-transaction.js';

interface ScalarRehearsal {
  readonly jobId: string;
  readonly revision: number;
  readonly attemptId: string;
  readonly operationId: string;
  readonly columns: readonly (ScalarImportField | null)[];
  readonly rows: readonly {
    readonly cells: readonly string[];
    readonly recordId: string;
  }[];
  readonly firstRow: number;
  readonly provisional: readonly (readonly string[])[];
}

export type RehearsalRow =
  | { readonly row: number; readonly outcome: 'ok'; readonly digest: string }
  | {
      readonly row: number;
      readonly outcome: 'refused';
      readonly code: string;
      readonly subjectId: string | null;
      readonly column: number | null;
      readonly message: string;
      readonly fieldAnchors: readonly string[];
    };

/** Internal evaluation for a bounded scalar create. The job host supplies its
 * scoped artifact, released mapping and stable record IDs. All successful rows
 * remain visible to the next operation until the SQL-fenced rehearsal ends. */
export async function rehearseScalarRecordRows(
  pool: Pool,
  gateway: SemanticOperationGateway,
  queries: SemanticQueryGateway,
  mediation: SemanticOperationMediationAuthority,
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  companyScope: LegalEntityReadScope,
  job: ScalarRehearsal,
): Promise<RehearsalRow[]> {
  const companies = legalEntityIdsFromIssuedReadScope(companyScope, view);
  if (
    companies.length !== 1 ||
    !Number.isSafeInteger(job.firstRow) ||
    job.firstRow < 1 ||
    job.rows.length === 0 ||
    job.firstRow + job.rows.length - 1 > CSV_LIMITS.records
  )
    throw new ImportTargetUnavailableError();
  const company = companies[0]!;
  const definition = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((operation) => operation.operationId === job.operationId);
  if (
    definition?.effect.kind !== 'createRecordEffect' ||
    definition.lifecycle !== 'active' ||
    !definition.inputContract ||
    job.columns.some(
      (field) =>
        field &&
        !definition.inputContract?.writableFieldIds.includes(field.fieldId),
    )
  )
    throw new ImportTargetUnavailableError();
  const systemInput = definition.inputContract.systemInput;
  const context = trustedContextForRequestRuntimeView(view);
  const invocation = mediation.issueInvocation(view, 'IMPORT');
  return rehearseRecordWrites(pool, context, job.attemptId, async (client) => {
    await verifyLegalEntityReadScope(
      policy,
      companyScope,
      view,
      job.operationId,
    );
    const findings: RehearsalRow[] = [];
    for (const [index, source] of job.rows.entries()) {
      const row = job.firstRow + index;
      await client.query('SAVEPOINT import_source_row');
      const read = () =>
        queries.invoke(
          view,
          {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: definition.readBackQueryId,
            arguments: { recordId: source.recordId },
          },
          systemInput ? { legalEntityReadScope: companyScope } : {},
        );
      try {
        // Exercise the target's current read permission before a uniqueness
        // or validation refusal can describe one of its fields.
        const prior = await read();
        if (prior.outcome !== 'not-found')
          throw new ImportTargetUnavailableError();
        const values = importRecordValues(
          job.columns,
          source.cells,
          row,
          company,
        );
        const input = {
          recordId: source.recordId,
          values,
          ...(systemInput ? { [systemInput.argumentKey]: company } : {}),
        };
        const result = await gateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: job.operationId,
            input,
            confirmationGrant: null,
            idempotencyKey: recordWriterRequestKey(
              'rehearsal',
              job.jobId,
              job.revision,
              row,
              1,
            ),
          },
          invocation,
        );
        if (
          result.outcome !== 'succeeded' ||
          !result.trust ||
          result.readBack?.recordId !== source.recordId
        )
          throw new ImportTargetUnavailableError();
        const readBack = await read();
        if (
          readBack.outcome !== 'exact' ||
          readBack.records.length !== 1 ||
          readBack.records[0]?.recordId !== source.recordId
        )
          throw new ImportTargetUnavailableError();
        const readProvisional = job.provisional
          .filter((path) => path[0] === 'readBack')
          .map((path) => ['records', '0', ...path.slice(1)]);
        const digest = createHash('sha256')
          .update(importResultDigest(result, job.provisional))
          .update(importResultDigest(readBack, readProvisional))
          .digest('hex');
        findings.push({ row, outcome: 'ok', digest });
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT import_source_row');
        if (error instanceof RecordImportInputError) {
          findings.push({
            row,
            outcome: 'refused',
            code: error.code,
            subjectId: error.fieldId ?? null,
            column: error.column,
            fieldAnchors: error.fieldId ? [error.fieldId] : [],
            message: error.message,
          });
        } else if (
          error instanceof ModuleRuntimeInterpreterError &&
          !error.providerMetadata
        ) {
          const rawAnchors: unknown = error.details.fieldAnchors
            ? JSON.parse(error.details.fieldAnchors)
            : [];
          const anchors = Array.isArray(rawAnchors)
            ? rawAnchors.filter(
                (id): id is string =>
                  typeof id === 'string' &&
                  definition.inputContract!.writableFieldIds.includes(id),
              )
            : [];
          if (
            error.subjectId &&
            definition.inputContract!.writableFieldIds.includes(
              error.subjectId,
            ) &&
            !anchors.includes(error.subjectId)
          )
            anchors.push(error.subjectId);
          const index = job.columns.findIndex(
            (field) => field !== null && anchors.includes(field.fieldId),
          );
          findings.push({
            row,
            outcome: 'refused',
            code: error.code,
            subjectId: error.subjectId,
            column: index === -1 ? null : index + 1,
            fieldAnchors: anchors,
            message: error.message,
          });
        } else throw error;
      }
      await client.query('RELEASE SAVEPOINT import_source_row');
    }
    return findings;
  });
}
