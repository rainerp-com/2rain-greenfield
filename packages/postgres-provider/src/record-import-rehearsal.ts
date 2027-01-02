import { partAwaySentence } from '../../runtime/src/part-press.js';
import { inOneChoicePress } from './choice-memory.js';
import { RecordImportRefusal } from '../../runtime/src/record-import.js';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import { setTransactionDeadline } from './request-context.js';
import { canonicalize } from '@north-star/canonical-model';
import {
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  legalEntityIdsFromIssuedReadScope,
  trustedContextForRequestRuntimeView,
  verifyLegalEntityReadScope,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type LegalEntityReadScope,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  ImportTargetUnavailableError,
  stableFailureCode,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  RecordImportInputError,
  readImportCsv,
  type CsvLimits,
} from './record-import-csv.js';
import {
  bindImportColumns,
  importRecordValues,
  importResultDigest,
  type ScalarImportField,
} from './record-import-mapping.js';
import {
  rehearseRecordWrites,
  withRecordWriterChildRequest,
  recordWriterRequestKey,
  type RecordWriterMode,
  rowPastOthers,
} from './record-writer-transaction.js';

export const CAME_OUT_OTHERWISE = 'import.cameOutOtherwise';
interface ScalarRehearsal {
  readonly jobId: string;
  readonly revision: number;
  readonly attemptId: string;
  readonly operationId: string;
  readonly fields: readonly ScalarImportField[];
  readonly choices: readonly (string | null)[];
  readonly artifact: Uint8Array;
  readonly limits?: Partial<CsvLimits>;
  readonly onEvaluated?: (row: number) => void;
  readonly recordIds: readonly string[];
  readonly firstRow: number;
  readonly provisional: readonly (readonly string[])[];
  /** AI-IMPORT-S1: the governed read-back of each accepted row. */
  readonly observe?: (
    row: number,
    values: Readonly<Record<string, unknown>>,
    revision: number,
  ) => void;
  /** EXCEL-IN-1: how each row came out when it was checked; one that comes out
   * differently is refused and leaves nothing. */
  readonly expected?: (row: number) => string;
  /** The number of a row in its job, where these are a part of it. */
  readonly keyOf?: (row: number) => number;
  /** EXCEL-IN-1: the caller asked for all of these at once that none is there,
   * under the same transaction. The operation's own read-back, which asks the
   * same right, is then the one read of each row. */
  readonly asked?: true;
  /** Asked after each row: whether the next one is still for this piece. */
  readonly goOn?: () => boolean;
  /** BULK-1: the rights are read once for each row. */
  readonly rights?: 'once';
  /** IMPORT-FILE-1: the links of a row, as the ordinary create takes them. */
  readonly links?: (row: number) => Readonly<Record<string, string>>;
  /** IMPORT-BOOKS-1: what a row takes beside its cells: the currency a person
   * said once for all of them. */
  readonly more?: Readonly<Record<string, ImmutableJsonValue>>;
  /** IMPORT-FILE-1: what is made with the row (a customer's role); if it
   * fails, the row is refused and leaves nothing. */
  readonly beside?: (row: number, recordId: string) => Promise<void>;
}

export type RehearsalRow =
  | { readonly row: number; readonly outcome: 'ok'; readonly digest: string }
  | {
      readonly row: number;
      readonly outcome: 'refused';
      readonly code: string;
      readonly subjectId: string | null;
      readonly column: number | null;
      readonly header?: string;
      readonly reason?: string;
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
) {
  const { rows, commitInput } = await rehearseRecordWrites(
    pool,
    trustedContextForRequestRuntimeView(view),
    job.attemptId,
    (client) =>
      evaluateScalarRecordRows(
        client,
        'rehearsal',
        gateway,
        queries,
        mediation,
        policy,
        view,
        companyScope,
        job,
      ),
  );
  return { rows, commitInput };
}

/** CHOICE-MEMORY-1: the rows of a file are one press; what was chosen before is
 * asked for all of them in one read. */
export const evaluateScalarRecordRows = (
  ...given: Parameters<typeof evaluateRows>
): ReturnType<typeof evaluateRows> =>
  inOneChoicePress(() => evaluateRows(...given));

async function evaluateRows(
  client: PoolClient,
  mode: RecordWriterMode,
  gateway: SemanticOperationGateway,
  queries: SemanticQueryGateway,
  mediation: SemanticOperationMediationAuthority,
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  companyScope: LegalEntityReadScope,
  job: ScalarRehearsal,
) {
  const companies = legalEntityIdsFromIssuedReadScope(companyScope, view);
  if (
    companies.length !== 1 ||
    !Number.isSafeInteger(job.firstRow) ||
    job.firstRow < 1 ||
    job.recordIds.length === 0 ||
    new Set(job.recordIds).size !== job.recordIds.length
  )
    throw new ImportTargetUnavailableError();
  const company = companies[0]!;
  const csv = await readImportCsv([job.artifact], job.limits);
  const { columns, digest: mappingHash } = bindImportColumns(
    csv.headers,
    job.fields,
    job.choices,
  );
  if (job.firstRow + job.recordIds.length - 1 > csv.rows.length)
    throw new ImportTargetUnavailableError();
  const definition = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((operation) => operation.operationId === job.operationId);
  if (
    definition?.effect.kind !== 'createRecordEffect' ||
    definition.lifecycle !== 'active' ||
    !definition.inputContract ||
    columns.some(
      (field) =>
        field &&
        (!definition.inputContract?.writableFieldIds.includes(field.fieldId) ||
          !definition.inputContract.fields.some(
            (input) =>
              input.fieldId === field.fieldId &&
              input.fieldKind === field.type.kind,
          )),
    )
  )
    throw new ImportTargetUnavailableError();
  const systemInput = definition.inputContract.systemInput;
  const readRecord = importRecordReader(
    queries,
    view,
    companyScope,
    definition.readBackQueryId,
    Boolean(systemInput),
  );
  await verifyLegalEntityReadScope(policy, companyScope, view, job.operationId);
  const rows: RehearsalRow[] = [];
  const links: {
    row: number;
    recordId: string;
    invocationId: string;
    requestKey: string;
  }[] = [];
  await gateway.askChoicesTogether(
    view,
    job.operationId,
    job.recordIds.flatMap((_id, index) => {
      const row = job.firstRow + index;
      try {
        return [
          {
            values: {
              ...importRecordValues(columns, csv.rows[row - 1]!, row, company),
              ...job.more,
            },
            links: job.links?.(row) ?? {},
          },
        ];
      } catch {
        // Its own turn refuses it, by name.
        return [];
      }
    }),
    company,
  );
  for (const [index, recordId] of job.recordIds.entries()) {
    const row = job.firstRow + index;
    const remaining = requestDeadline.getStore();
    if (remaining)
      await setTransactionDeadline(client, () => Math.min(1000, remaining()));
    await client.query('SAVEPOINT import_source_row');
    const read = () => readRecord(recordId);
    try {
      // Exercise the target's current read permission before a uniqueness
      // or validation refusal can describe one of its fields.
      if (!job.asked && (await read()).outcome !== 'not-found')
        throw new ImportTargetUnavailableError();
      const values = importRecordValues(
        columns,
        csv.rows[row - 1]!,
        row,
        company,
      );
      const input = {
        recordId,
        values: { ...values, ...job.more },
        ...(job.links && { relations: job.links(row) }),
        ...(systemInput ? { [systemInput.argumentKey]: company } : {}),
      };
      const keyRow = job.keyOf?.(row) ?? row;
      const result = await rowPastOthers(() =>
        withRecordWriterChildRequest(
          view,
          (child) =>
            gateway.invoke(
              child,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: job.operationId,
                input,
                confirmationGrant: null,
                idempotencyKey: recordWriterRequestKey(
                  mode,
                  job.jobId,
                  job.revision,
                  keyRow,
                  1,
                ),
              },
              mediation.issueInvocation(child, 'IMPORT'),
            ),
          job.rights,
        ),
      ).catch((error: unknown) => {
        // Field and validation errors are mapped below. Provider faults keep
        // their SQLSTATE so the host can enforce its retry/timeout policy.
        if (
          error instanceof ModuleRuntimeInterpreterError ||
          (error instanceof Error && 'sqlState' in error && error.sqlState)
        )
          throw error;
        const code =
          error instanceof ImportTargetUnavailableError
            ? error.code
            : stableFailureCode(error);
        throw childRefusal(row, code, error);
      });
      if (result.outcome === 'unsupported')
        throw childRefusal(
          row,
          result.unsupportedReason ?? 'import.targetUnavailable',
        );
      if (!result.trust || result.readBack?.recordId !== recordId)
        throw new ImportTargetUnavailableError();
      const readBack = job.asked
        ? { outcome: 'exact' as const, records: [result.readBack] }
        : await read();
      if (
        readBack.outcome !== 'exact' ||
        readBack.records.length !== 1 ||
        readBack.records[0]?.recordId !== recordId
      )
        throw new ImportTargetUnavailableError();
      await job.beside?.(row, recordId);
      const readProvisional = job.provisional
        .filter((path) => path[0] === 'readBack')
        .map((path) => ['records', '0', ...path.slice(1)]);
      const digest = createHash('sha256')
        .update(importResultDigest(result, job.provisional))
        .update(
          'kind' in readBack
            ? importResultDigest(readBack, readProvisional)
            : '',
        )
        .digest('hex');
      if (job.expected && job.expected(row) !== digest)
        throw new RecordImportInputError(
          CAME_OUT_OTHERWISE,
          'It came out differently from what you read. It was not saved.',
          row,
          0,
        );
      links.push({
        row,
        recordId,
        invocationId: result.trust.invocationId,
        requestKey: recordWriterRequestKey(
          mode,
          job.jobId,
          job.revision,
          keyRow,
          1,
        ),
      });
      rows.push({ row, outcome: 'ok', digest });
      job.observe?.(
        row,
        readBack.records[0].values,
        readBack.records[0].revision,
      );
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT import_source_row');
      if (error instanceof RecordImportInputError) {
        rows.push({
          row,
          outcome: 'refused',
          code: error.code,
          subjectId: error.fieldId ?? null,
          column: error.column,
          ...(error.column > 0 && csv.headers[error.column - 1]
            ? { header: csv.headers[error.column - 1]! }
            : {}),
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
        const index = columns.findIndex(
          (field) => field !== null && anchors.includes(field.fieldId),
        );
        rows.push({
          row,
          outcome: 'refused',
          code: error.code,
          subjectId: error.subjectId,
          ...(error.details.reason &&
          /^[A-Z][A-Z0-9_]{1,79}$/u.test(error.details.reason)
            ? { reason: error.details.reason }
            : {}),
          column: index === -1 ? null : index + 1,
          ...(index >= 0 ? { header: csv.headers[index]! } : {}),
          fieldAnchors: anchors,
          message: error.message,
        });
      } else throw error;
    }
    await client.query('RELEASE SAVEPOINT import_source_row');
    job.onEvaluated?.(row);
    if (job.goOn && !job.goOn()) break;
  }
  // Only a complete successful rehearsal can supply the six terms for a
  // decision. Bind stable record IDs and row order even if a target declares
  // generated receipt fields provisional.
  const commitInput = rows.every((row) => row.outcome === 'ok')
    ? {
        jobId: job.jobId,
        revision: job.revision,
        artifactSha256: csv.sha256,
        mappingHash,
        rowCount: rows.length,
        rehearsalResultDigest: createHash('sha256')
          .update(
            canonicalize(
              rows.map((row, index) => [
                row.row,
                job.recordIds[index],
                row.digest,
              ]),
            ),
          )
          .digest('hex'),
      }
    : null;
  return { rows, commitInput, links };
}

function childRefusal(row: number, code: string, cause?: unknown) {
  return new RecordImportRefusal(code, undefined, cause, undefined, [
    {
      row,
      outcome: 'refused',
      code,
      column: null,
      fieldAnchors: [],
      message: partAwaySentence(cause) ?? 'The row could not be created.',
    },
  ]);
}

/** Resolve the same exact, currently authorized Get for row evaluation and receipt links. */
export function importRecordReader(
  queries: SemanticQueryGateway,
  view: RequestRuntimeView,
  companyScope: LegalEntityReadScope,
  queryId: string,
  owned: boolean,
  /** AI-IMPORT-S1: an archived record still stands for the row it came from. */
  includeArchived = false,
) {
  const companies = legalEntityIdsFromIssuedReadScope(companyScope, view);
  if (companies.length !== 1) throw new ImportTargetUnavailableError();
  const company = companies[0]!;
  const readDefinition = registeredQueryFromPinnedView(view, queryId);
  if (readDefinition?.queryType !== 'get')
    throw new ImportTargetUnavailableError();
  const scopeOperand = readDefinition.legalEntityScope;
  const readArguments = scopeOperand
    ? {
        [scopeOperand.operand.parameterId]:
          scopeOperand.cardinality === 'exactlyOne' ? company : [company],
      }
    : {};
  const executionContext =
    owned && !scopeOperand ? { legalEntityReadScope: companyScope } : {};
  return (recordId: string) =>
    queries.invoke(
      view,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          recordId,
          ...(includeArchived ? { includeArchived } : {}),
          ...readArguments,
        },
      },
      executionContext,
    );
}
