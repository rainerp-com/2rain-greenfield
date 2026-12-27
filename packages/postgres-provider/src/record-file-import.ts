import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { canonicalize } from '@north-star/canonical-model';
import { scalarCreateProvisional } from '../../canonical-model/src/record-import.js';
import {
  add,
  asksCurrency,
  currenciesNamed,
  chosenFields,
  equal,
  IMPORT_FIELD_KINDS,
  NUMERIC_KINDS,
  proposeColumns,
  sumAmounts,
  toDecimalString,
  typedNumber,
  ZERO,
  type CellRefusal,
  type ExactDecimal,
  type ImportField,
} from '../../runtime/src/import-profile/plan.js';
import {
  ISO_4217_CODES,
  negated,
  normalize,
  parseStoredNumber,
} from '../../runtime/src/import-profile/exact-decimal.js';
import {
  FILE_IMPORT_LIMITS,
  FileImportUnavailable,
  type FileImportFile,
  type FileImportFilled,
  type FileImportGivenBack,
  type FileImportReplaced,
  type FileImportState,
  type FileImportTarget,
  type FileImportTotal,
  type RecordFileImportGateway,
} from '../../runtime/src/record-file-import.js';
import {
  fileImportOf,
  importIdOf,
  type BoundFileImport,
} from '../../canonical-model/src/file-import.js';
import { RecordImportRefusal } from '../../runtime/src/record-import.js';
import {
  assertRequestRuntimeView,
  issueLegalEntityReadScope,
  LegalEntityReadScopePolicyDeniedError,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type LegalEntityReadScope,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { RecordImportInputError } from './record-import-csv.js';
import {
  boundedFileRead,
  FileReadBusy,
  FileReadExpired,
  REASON_COLUMN,
  type FileRead,
} from './record-file-read.js';
import {
  loadPinnedStorageTarget,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  boundedImportAttempt,
  publicImportFailure,
} from './record-import-jobs.js';
import type { ScalarImportField } from './record-import-mapping.js';
import {
  evaluateScalarRecordRows,
  importRecordReader,
} from './record-import-rehearsal.js';
import {
  commitRecordWrites,
  FILE_IMPORT_ATTEMPT_LIMITS,
  recordWriterRequestKey,
  rehearseRecordWrites,
  withRecordWriterChildRequest,
  type RecordWriterMode,
} from './record-writer-transaction.js';
import { recordLabel, recordLabelFields } from './record-labels.js';
import {
  comparedAs,
  recordsOfKeys,
  takenIds,
  type KeyColumn,
} from './row-matches.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { withTrustedRequestRead } from './request-context.js';
import { fileImportReturns } from './file-import-return.js';
import { holdBusinessWriteFence } from './write-fence.js';

/**
 * The names an owner gave the fields, from the release this view pins (a
 * page's own label may be derived from the field's id). Asked only for the
 * fields of a create this person was just found to hold.
 */
const FIELD_LABELS_SQL = `SELECT field->>'fieldId' AS id, field->>'label' AS label
  FROM platform.tenant_releases AS release
  JOIN platform.app_package_revisions AS revision
    ON revision.tenant_id = release.tenant_id
   AND revision.revision_id = release.app_package_revision_id
 CROSS JOIN LATERAL jsonb_array_elements(
         convert_from(revision.desired_state,'UTF8')::jsonb->'fields') AS field
 WHERE release.tenant_id = $1 AND release.environment_id = $2
   AND release.release_id = $3 AND release.content_hash = $4
   AND field->>'fieldId' = ANY($5::text[])`;

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

interface Target {
  readonly input: FileImportTarget;
  readonly scope: LegalEntityReadScope;
  readonly companyName: string | undefined;
  readonly operationId: string;
  readonly readBackQueryId: string;
  readonly owned: boolean;
  readonly provisional: readonly (readonly string[])[];
  readonly part: BoundFileImport;
  /** What the create writes, joined to the form's labels. */
  readonly fields: readonly (ImportField & {
    /** Null: a link, resolved by name and given to the create beside it. */
    readonly scalar: ScalarImportField | null;
  })[];
  /** A currency field no column names takes what the person said for all. */
  readonly currencies: readonly ImportField[];
  /** The type's own Edit, where a row may replace what stands on a record and
   * this person may do it by hand. */
  readonly edit?: {
    readonly operationId: string;
    readonly confirmation: string;
  };
}
interface Checked {
  readonly state: Extract<FileImportState, { stage: 'check' }>;
  /** Everything the person was shown and everything that would be written. */
  readonly terms: unknown;
  readonly ids: readonly {
    readonly id: string;
    readonly row: number;
    /** What stood there before, for a record that a row changed. */
    readonly before?: string;
  }[];
}
type Links = (
  column: number,
  cell: string,
) => { readonly id: string } | { readonly reason: string } | undefined;

/**
 * AI-IMPORT-S1, IMPORT-FILE-1. A person's own ordinary creates, many at once: the right it
 * asks for is the right to create this record type here (there is no import
 * permission), each row runs through that one released operation with its
 * grants, rules and audit. The rows that are right are written in one
 * transaction, all of them or none; the ones that are wrong are named and given
 * back as a file. Only a type whose design says that its list takes a file.
 *
 * "The same file twice": a record's id is derived from the company, the record
 * type and the row's own content (every cell by its column name, with a count
 * for identical rows), never from the matching or the file's bytes. A row
 * added before therefore already has its record, whoever sends it again, in
 * whatever order, and the primary key refuses a second one.
 */
export function recordFileImport(
  pool: Pool,
  operations: SemanticOperationGateway,
  queries: SemanticQueryGateway,
  mediation: SemanticOperationMediationAuthority,
  policy: CurrentPolicyGateway,
  options: {
    readonly key: Buffer;
    readonly field?: RecordFileImportGateway['field'];
    readonly storage: (
      releaseId: string,
    ) => Promise<StorageTargetPayloadV1 | null>;
  },
): RecordFileImportGateway {
  /** The one create a file can fill, from the pinned release alone. */
  function creating(
    view: RequestRuntimeView,
    input: Omit<FileImportTarget, 'company'>,
  ) {
    const part = fileImportOf(
      view.projections.surface.payload,
      input.entityId,
      input.page,
    );
    if (!part) return null;
    const creates = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).flatMap((o) =>
      o.effect.kind === 'createRecordEffect' &&
      o.lifecycle === 'active' &&
      o.effect.entity.targetId === input.entityId
        ? [o]
        : [],
    );
    const create = creates[0];
    const contract = create?.inputContract;
    // A record type with two ways to make one has no spreadsheet form.
    if (
      creates.length !== 1 ||
      !create ||
      !contract ||
      registeredQueryFromPinnedView(view, input.listQueryId)?.sourceEntityId !==
        input.entityId
    )
      return null;
    const shown = new Map(input.fields.map((field) => [field.fieldId, field]));
    const fields = contract.fields.flatMap((field) => {
      const form = shown.get(field.fieldId);
      if (
        !form ||
        form.kind !== field.fieldKind ||
        !contract.writableFieldIds.includes(field.fieldId) ||
        !IMPORT_FIELD_KINDS.has(field.fieldKind)
      )
        return [];
      const { precision, scale } = field.bounds;
      return [
        {
          ...form,
          required: field.required,
          scalar: {
            fieldId: field.fieldId,
            label: form.label,
            signed: true,
            type: {
              kind: field.fieldKind,
              precision,
              scale,
              minorUnit: scale,
            } as unknown as ScalarImportField['type'],
          },
        },
      ];
    });
    const links = contract.relationInputs.flatMap((relation) => {
      const form = shown.get(relation.relationId);
      const { targetEntityId } = relation;
      return targetEntityId &&
        form?.kind === 'link' &&
        nameQuery(view, targetEntityId)
        ? [
            {
              ...form,
              required: relation.required,
              linkTo: targetEntityId,
              scalar: null,
            },
          ]
        : [];
    });
    // A link that must be there and cannot be found by name: no file can.
    if (
      contract.relationInputs.some(
        ({ required, relationId }) =>
          required && !links.some((link) => link.fieldId === relationId),
      )
    )
      return null;
    if (!fields.length) return null;
    const all = [...fields, ...links];
    const currencies = all.filter(({ fieldId }) =>
      all.some((field) => field.currencyFieldId === fieldId),
    );
    if (!part.columns)
      return { create, contract, part, fields: all, currencies };
    // The company's own columns, in its order and under its names.
    const chosen = part.columns.flatMap(({ column, label, month }) => {
      const field = all.find((one) => one.fieldId === column);
      return field ? [{ ...field, label, ...(month && { month }) }] : [];
    });
    return chosen.length === part.columns.length
      ? { create, contract, part, fields: chosen, currencies }
      : null;
  }

  async function target(
    view: RequestRuntimeView,
    input: FileImportTarget,
  ): Promise<Target> {
    assertRequestRuntimeView(view);
    const found = uuid.test(input.company) ? creating(view, input) : null;
    if (!found) throw new FileImportUnavailable();
    const { create, contract, fields, part, currencies } = found;
    const owned = Boolean(contract.systemInput);
    const owner = owned ? input.company : null;
    const role =
      part.companion && createOf(view, part.companion.entityId)?.operationId;
    if (
      (part.companion && !role) ||
      (await operations.previewTaskEligibility(
        view,
        [create.operationId, ...(role ? [role] : [])],
        owner,
      )) !== 'eligible' ||
      (await queries.previewEligibility(view, input.listQueryId, owner)) !==
        'eligible' ||
      (await queries.previewEligibility(
        view,
        create.readBackQueryId,
        owner,
      )) !== 'eligible'
    )
      throw new FileImportUnavailable();
    let scope: LegalEntityReadScope;
    try {
      scope = await issueLegalEntityReadScope(policy, view, [input.company]);
    } catch (error) {
      if (error instanceof LegalEntityReadScopePolicyDeniedError)
        throw new FileImportUnavailable();
      throw error;
    }
    const context = trustedContextForRequestRuntimeView(view);
    const { labels, companyName } = await withTrustedRequestRead(
      pool,
      context,
      async (client) => ({
        labels: new Map(
          (
            await client.query<{ id: string; label: string }>(
              FIELD_LABELS_SQL,
              [
                view.tenantId,
                view.environmentId,
                view.release.releaseId,
                view.release.contentHash,
                fields.map((field) => field.fieldId),
              ],
            )
          ).rows.map(({ id, label }) => [id, label]),
        ),
        companyName: await companyNameOf(client, view, context, input.company),
      }),
    );
    return {
      input,
      scope,
      companyName,
      owned,
      part,
      currencies,
      ...(await editing(view, input, part, owner)),
      operationId: create.operationId,
      readBackQueryId: create.readBackQueryId,
      provisional: scalarCreateProvisional(contract.assignedFields),
      fields: fields.map((field) => ({
        ...field,
        formLabel: field.label,
        label: part.columns
          ? field.label
          : (labels.get(field.fieldId) ?? field.label),
      })),
    };
  }

  /** Only a row that replaces something asks for the right to edit. */
  async function editing(
    view: RequestRuntimeView,
    input: FileImportTarget,
    part: BoundFileImport,
    owner: string | null,
  ): Promise<Pick<Target, 'edit'>> {
    if (part.same?.then !== 'replace') return {};
    const [edit, ...more] = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).filter(
      (o) =>
        o.effect.kind === 'updateRecordEffect' &&
        o.lifecycle === 'active' &&
        o.effect.entity.targetId === input.entityId,
    );
    return edit &&
      !more.length &&
      (await operations.previewTaskEligibility(
        view,
        [edit.operationId],
        owner,
      )) === 'eligible'
      ? {
          edit: {
            operationId: edit.operationId,
            confirmation: edit.confirmation,
          },
        }
      : {};
  }

  /** The columns whose values make two rows the same, or null: the whole row. */
  const keyOf = (t: Target): readonly (KeyColumn & { column: string })[] | null =>
    t.part.same?.columns.map((column) => {
      const field = t.fields.find((f) => f.fieldId === column)!;
      const asked = t.part.step?.asks.find((ask) => ask.column === column);
      return {
        column,
        stored: asked?.keptIn ?? column,
        as: field.month
          ? ('month' as const)
          : NUMERIC_KINDS.has(field.kind)
            ? ('number' as const)
            : field.kind === 'textFieldType'
              ? ('text' as const)
              : ('plain' as const),
      };
    }) ?? null;

  /** The whole read, plan included, off this thread and under a time limit. */
  const read = (file: FileImportFile, t: Target): Promise<FileRead> =>
    boundedFileRead({
      bytes: file.bytes,
      limits: { ...FILE_IMPORT_LIMITS, records: rowsAtOnce(t.part) },
      fields: t.fields.map((field) => ({ ...field, scalar: undefined })),
      filled: t.currencies.map(({ fieldId }) => fieldId),
      ...(file.style ? { style: file.style } : {}),
      ...acrossOf(t),
      ...(file.choices ? { choices: file.choices } : {}),
      ...(file.currencies ? { currencies: file.currencies } : {}),
    });

  /** The record each row stands for. `again`: how often that row's record was
   * taken back with its import; a row taken back is a new one next time. */
  function recordIds(
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    again: ReadonlyMap<number, number> = new Map(),
  ) {
    const seen = new Map<string, number>();
    return csv.rows.map((cells, index) => {
      const content = canonicalize(
        csv.headers
          .map((header, i) => [header, cells[i]!])
          .sort(([a], [b]) => (a! < b! ? -1 : 1)),
      );
      const same = (seen.get(content) ?? 0) + 1;
      seen.set(content, same);
      const taken = again.get(index) ?? 0;
      return derivedUuid([
        'northstar.file-import.row/v1',
        view.tenantId,
        view.environmentId,
        t.owned ? t.input.company : null,
        t.input.entityId,
        content,
        same,
        ...(taken ? [taken] : []),
      ]);
    });
  }

  /**
   * The rows that already have their record, archived ones included, and the
   * record each row stands for. A record that was taken back with its import
   * and is still archived is no longer its row's: the row may come again. Read
   * before the timed writer transaction: a record that appears after this is
   * met there again, by the row's own read and by the primary key, and then
   * nothing is added.
   */
  async function addedBefore(
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
  ) {
    const reader = importRecordReader(
      queries,
      view,
      t.scope,
      t.readBackQueryId,
      t.owned,
      true,
    );
    const again = new Map<number, number>();
    const already = new Set<number>();
    let ids = recordIds(view, t, csv);
    let open = [...ids.keys()];
    while (open.length) {
      const asked = ids;
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ id: string }>(
            'SELECT id FROM platform.file_rows_returned($1,$2,$3,$4) AS id',
            [
              t.part.permissionId,
              t.input.entityId,
              t.owned ? t.input.company : null,
              open.map((index) => asked[index]),
            ],
          ),
      );
      const returned = new Set(rows.map(({ id }) => id));
      const next: number[] = [];
      for (const index of open) {
        const { outcome, records } = await reader(ids[index]!);
        if (outcome === 'not-found') continue;
        // Any other answer is not knowledge that the row was added.
        if (outcome !== 'exact')
          throw new RecordImportRefusal('import.targetUnavailable');
        if (returned.has(ids[index]!) && records[0]?.archived) {
          again.set(index, (again.get(index) ?? 0) + 1);
          next.push(index);
        } else already.add(index + 2);
      }
      open = next;
      ids = recordIds(view, t, csv, again);
    }
    return { already: [...already].sort((a, b) => a - b), ids };
  }

  /** Each name a link column holds, found once as this person. */
  async function linksOf(
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    choices: readonly (Target['fields'][number] | null)[],
  ): Promise<Links> {
    const found: Map<string, { readonly id: string } | { reason: string }>[] =
      [];
    for (const [column, field] of choices.entries()) {
      const names = new Map<string, { id: string } | { reason: string }>();
      found.push(names);
      if (!field?.linkTo) continue;
      for (const cells of csv.rows) {
        const name = cells[column]!.trim();
        if (name && !names.has(name))
          names.set(name, await linkNamed(view, t, field, name));
      }
    }
    return (column, cell) => found[column]!.get(cell.trim());
  }

  async function linkNamed(
    view: RequestRuntimeView,
    t: Target,
    field: Target['fields'][number],
    name: string,
  ): Promise<{ id: string } | { reason: string }> {
    const entityId = field.linkTo!;
    const query = nameQuery(view, entityId)!;
    const scope = query.legalEntityScope;
    const { company } = t.input;
    const shown = name.length > 40 ? name.slice(0, 40) + '…' : name;
    const none = {
      reason: `No ${field.label} called "${shown}" was found that you may open. Write its name or its code as it stands there, or add it first.`,
    };
    if (name.length > 200) return none;
    let records: readonly SemanticRecordDto[];
    try {
      const result = await queries.invoke(
        view,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            text: name,
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
          },
        },
        {},
      );
      if (result.outcome === 'unsupported') return none;
      records = result.records.filter((record) => !record.archived);
    } catch {
      // A read that is refused tells nothing about what is there.
      return none;
    }
    if (!records.length) return none;
    if (records.length === 1) return { id: records[0]!.recordId };
    const fields = recordLabelFields(view, entityId);
    const names = records.slice(0, 3).map((one) => recordLabel(one, fields));
    return {
      reason: `More than one ${field.label} is called "${shown}": ${names.join(', ')}${records.length > 3 ? ' and more' : ''}. Write the code of the one you mean.`,
    };
  }

  /** The whole check, in one writer transaction; the mode decides its end. */
  async function evaluate(
    client: PoolClient,
    mode: RecordWriterMode,
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    choices: readonly (Target['fields'][number] | null)[],
    file: FileImportFile,
    { already, ids: all }: Awaited<ReturnType<typeof addedBefore>>,
    links: Links,
    attemptId: string,
    onEvaluated: (row: number) => void,
  ): Promise<Checked> {
    // The release and the person's rights as this request read them, held to
    // the end; then one import of this record type at a time, so two presses
    // of the same Confirm are seen in order.
    if (
      !(await holdBusinessWriteFence(client, {
        ...view.pointer,
        releaseId: view.release.releaseId,
      }))
    )
      throw new RecordImportRefusal('import.reviewChanged');
    const epoch = await client.query<{ version: string }>(
      'SELECT platform.lock_current_policy_epoch($1,$2) AS version',
      [view.tenantId, view.environmentId],
    );
    if (
      currentPolicyVersionOf(epoch.rows[0]?.version) !==
        t.scope.policyVersion ||
      t.scope.policyVersion !== view.entryPolicyVersion
    )
      throw new RecordImportRefusal('import.reviewChanged');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      ['file-import', view.tenantId, view.environmentId, t.input.entityId].join(
        ':',
      ),
    ]);
    const { headers } = csv;
    const plan = csv.plan!;
    const { repeats } = file;
    const before = new Set(already);
    const { copies, repeated } = repeatsOf(plan.repeated, before, repeats);
    const refused: CellRefusal[] = plan.read.refused.filter(
      ({ row }) => !before.has(row) && !copies.has(row),
    );
    const linked = new Map<number, Record<string, string>>();
    const rows = plan.read.rows.filter(({ row }) => {
      if (before.has(row) || copies.has(row)) return false;
      const own: Record<string, string> = {};
      let ok = true;
      for (const [column, field] of choices.entries()) {
        const cell = csv.rows[row - 2]![column]!;
        if (!field?.linkTo || !cell.trim()) continue;
        const to = links(column, cell);
        if (to && 'id' in to) own[field.fieldId] = to.id;
        else {
          ok = false;
          refused.push({
            row,
            header: headers[column]!,
            reason: to?.reason ?? 'This name could not be looked up.',
          });
        }
      }
      if (ok) linked.set(row, own);
      return ok;
    });
    const ids = rows.map(({ row }) => all[row - 2]!);
    const stored = new Map<number, Readonly<Record<string, unknown>>>();
    let digest: string | null = null;
    // Nothing of a file that is wrong as a whole is tried.
    if (rows.length && !plan.read.stops.length) {
      const artifact = Buffer.from(
        [headers, ...rows.map((r) => r.cells)]
          .map((cells) =>
            cells.map((c) => '"' + c.replaceAll('"', '""') + '"').join(','),
          )
          .join('\n') + '\n',
      );
      try {
        const jobId = derivedUuid(['northstar.file-import.job/v1', ...ids]);
        const result = await evaluateScalarRecordRows(
          client,
          mode,
          operations,
          queries,
          mediation,
          policy,
          view,
          t.scope,
          {
            jobId,
            revision: 1,
            attemptId,
            onEvaluated: (row) => onEvaluated(rows[row - 1]!.row),
            operationId: t.operationId,
            fields: t.fields.flatMap((f) => (f.scalar ? [f.scalar] : [])),
            choices: choices.map((field) =>
              field?.scalar ? field.fieldId : null,
            ),
            links: (row) => linked.get(rows[row - 1]!.row) ?? {},
            ...(t.part.companion && {
              beside: (row: number, recordId: string) =>
                addKinds(view, t, file, mode, jobId, row, recordId),
            }),
            artifact,
            recordIds: ids,
            firstRow: 1,
            provisional: t.provisional,
            observe: (row, values) => stored.set(rows[row - 1]!.row, values),
          },
        );
        for (const finding of result.rows)
          if (finding.outcome === 'refused') {
            const field = t.fields.find((f) =>
              finding.fieldAnchors.includes(f.fieldId),
            );
            refused.push({
              row: rows[finding.row - 1]!.row,
              header: finding.header ?? field?.label ?? null,
              reason: rowReason(finding.code, finding.message),
            });
          }
        digest = createHash('sha256')
          .update(
            canonicalize(
              result.rows.flatMap((row) =>
                row.outcome === 'ok' ? [[ids[row.row - 1], row.digest]] : [],
              ),
            ),
          )
          .digest('hex');
      } catch (error) {
        if (!(error instanceof RecordImportRefusal) || !error.findings?.length)
          throw error;
        for (const finding of error.findings)
          refused.push({
            row: rows[finding.row - 1]?.row ?? finding.row,
            header: null,
            reason: rowReason(
              finding.code ?? error.code,
              finding.message ?? '',
            ),
          });
      }
    }
    refused.sort((a, b) => a.row - b.row);
    // The file's own cells against what the records hold, read back through
    // the ordinary query, row for row: a figure that changed on the way is
    // never silent. A row whose cell is empty is in neither sum: what the
    // design fills in there is told beside them.
    const filled: FileImportFilled[] = [];
    const inFile = sumAmounts(plan.amounts, new Set(stored.keys()));
    const totals = plan.amounts.flatMap(({ fieldId, header, rows: cells }) => {
      const field = t.fields.find((f) => f.fieldId === fieldId)!;
      const records = new Map<string | null, ExactDecimal>();
      const changed = new Set<string | null>();
      const own = new Map<string | null, ExactDecimal[]>();
      for (const [row, values] of stored) {
        const value = values[fieldId];
        if (value === null || value === undefined || value === '') continue;
        const number = parseStoredNumber(String(value));
        if (!number) throw new Error('A stored number could not be read back.');
        const named = field.currencyFieldId && values[field.currencyFieldId];
        const currency =
          field.currency ??
          (typeof named === 'string' && named
            ? currencyStored(t, field.currencyFieldId!, named)
            : null);
        const cell = cells.get(row);
        if (!cell) {
          own.set(currency, [...(own.get(currency) ?? []), number]);
          continue;
        }
        // Each by itself too: two that changed never make up for each other.
        if (cell.currency !== currency || !equal(cell.value, number))
          changed.add(currency);
        records.set(currency, add(records.get(currency) ?? ZERO, number));
      }
      for (const [currency, numbers] of own)
        filled.push({
          label: field.label,
          currency,
          records: numbers.length,
          each: numbers.every((one) => equal(one, numbers[0]!))
            ? toDecimalString(numbers[0]!)
            : null,
          sum: toDecimalString(numbers.reduce(add, ZERO)),
        });
      const file = new Map<string | null, ExactDecimal>(
        inFile.flatMap((sum) =>
          sum.fieldId === fieldId ? [[sum.currency, sum.sum] as const] : [],
        ),
      );
      const currencies = new Set([...file.keys(), ...records.keys()]);
      if (!currencies.size) currencies.add(field.currency ?? null);
      // One line for each currency: a sum over two of them says nothing.
      return [...currencies].map((currency): FileImportTotal => {
        const [said, held] = [file.get(currency), records.get(currency)];
        return {
          header,
          label: field.label,
          currency,
          file: toDecimalString(said ?? ZERO),
          records: toDecimalString(held ?? ZERO),
          agrees:
            !changed.has(currency) &&
            (said === undefined) === (held === undefined) &&
            equal(said ?? ZERO, held ?? ZERO),
        };
      });
    });
    const { stops } = plan.read;
    const state = {
      stage: 'check' as const,
      toAdd: stored.size,
      already,
      leftOut: [
        ...plan.read.leftOut,
        ...[...copies].map(([row, first]) => ({
          row,
          kind: `the same as row ${String(first)}`,
        })),
      ].sort((a, b) => a.row - b.row),
      refused,
      stops,
      repeated,
      ...(repeats && repeated.length ? { repeats } : {}),
      ignored: headers.filter((_, i) => !choices[i]),
      totals,
      ...(filled.length ? { filled } : {}),
    };
    return {
      state,
      ids: rows.flatMap(({ row }, i) =>
        stored.has(row) ? [{ id: ids[i]!, row }] : [],
      ),
      // Rows that are wrong are named and stay out; a file that is wrong as a
      // whole, an open question or a figure that changed on the way stops all.
      terms:
        stops.length === 0 &&
        stored.size > 0 &&
        (!repeated.length || repeats !== undefined) &&
        digest !== null &&
        totals.every((total) => total.agrees)
          ? {
              ...state,
              ids,
              digest,
              file: csv.sha256,
              name: file.name,
              currencies: file.currencies ?? [],
              kinds: file.kinds ?? [],
              links: [...linked],
              choices: choices.map((c) => c?.fieldId ?? null),
            }
          : null,
    };
  }

  /** Binds what was shown to this person, company, release and rights. */
  const token = (view: RequestRuntimeView, t: Target, terms: unknown) =>
    createHmac('sha256', options.key)
      .update('northstar.file-import/v1\0')
      .update(
        canonicalize([
          view.tenantId,
          view.environmentId,
          view.principalId,
          view.release.releaseId,
          view.pointer.fence,
          view.entryPolicyVersion,
          t.input.company,
          t.input.entityId,
          terms,
        ]),
      )
      .digest();

  const refusedFile = (
    csv: FileRead,
    file: FileImportFile,
    refused: Extract<FileImportState, { stage: 'check' }>['refused'],
  ) => (refused.length ? { givenBack: givenBack(csv, file, refused) } : {});

  function shownState(
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    file: FileImportFile,
    { terms, state }: Checked,
  ): Extract<FileImportState, { stage: 'check' }> {
    return {
      ...companyOf(t),
      ...state,
      ...refusedFile(csv, file, state.refused),
      ...(terms ? { token: token(view, t, terms).toString('hex') } : {}),
    };
  }

  /** A customer, a supplier or both: one role beside the new record for each,
   * through its own create, in the same step. */
  async function addKinds(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    mode: RecordWriterMode,
    jobId: string,
    row: number,
    recordId: string,
  ) {
    const companion = t.part.companion!;
    const create = createOf(view, companion.entityId)!;
    for (const [index, kind] of (file.kinds ?? []).entries()) {
      const done = await withRecordWriterChildRequest(view, (child) =>
        operations.invoke(
          child,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: create.operationId,
            input: {
              recordId: kindRecordId(recordId, kind),
              values: {
                [companion.kindFieldId]: kind,
                [companion.statusFieldId]: companion.activeOptionId,
              },
              relations: { [companion.relationId]: recordId },
            },
            confirmationGrant: null,
            idempotencyKey: recordWriterRequestKey(
              mode,
              jobId,
              1,
              row,
              index + 2,
            ),
          },
          mediation.issueInvocation(child, 'IMPORT'),
        ),
      );
      if (done.outcome !== 'succeeded')
        throw new RecordImportRefusal('import.targetUnavailable');
    }
  }

  /** The kinds this file may say its records are, or what is missing. */
  function kindsProblem(t: Target, file: FileImportFile): string | undefined {
    const kinds = t.part.companion?.kinds.map(({ optionId }) => optionId);
    const said = file.kinds ?? [];
    if (!kinds) return said.length ? 'Start again from the file.' : undefined;
    return said.length &&
      new Set(said).size === said.length &&
      said.every((kind) => kinds.includes(kind))
      ? undefined
      : `Say what the records of this file are: ${t.part.companion!.kinds.map(({ label }) => label.toLowerCase()).join(', ')}.`;
  }

  function matching(
    t: Target,
    csv: FileRead,
    file: FileImportFile,
    problem?: string,
  ): FileImportState {
    const { choices, currencies } = file;
    const proposals = proposeColumns(csv.profile.columns, t.fields);
    const matched = new Set(
      proposals.flatMap((p) => (p.kind === 'field' ? [p.fieldId] : [])),
    );
    return {
      ...companyOf(t),
      stage: 'match',
      fields: t.fields.map(({ fieldId, label }) => ({ fieldId, label })),
      money: t.fields.filter(asksCurrency).map(({ fieldId }) => fieldId),
      ...(t.part.companion && { kinds: t.part.companion.kinds }),
      rows: csv.rows.length,
      columns: csv.headers.map((header, i) => {
        const column = csv.profile.columns[i]!;
        return {
          header,
          // A secret-shaped column or value is never shown back.
          sample: column.secret ? '' : (column.samples[0] ?? ''),
          proposal: proposals[i]!,
        };
      }),
      missing: t.fields
        .filter((f) => f.required && !matched.has(f.fieldId))
        .map((f) => f.label),
      ...(choices ? { choices } : {}),
      ...(currencies ? { currencies } : {}),
      ...(problem ? { problem } : {}),
    };
  }

  async function prepared(
    view: RequestRuntimeView,
    input: FileImportTarget,
    file: FileImportFile,
  ) {
    const t = await target(view, input);
    try {
      return { t, csv: await read(file, t) };
    } catch (error) {
      if (error instanceof RecordImportInputError)
        return {
          t,
          state: {
            ...companyOf(t),
            stage: 'file' as const,
            problem: fileProblem(error),
          },
        };
      if (error instanceof FileReadBusy)
        return {
          t,
          state: {
            ...companyOf(t),
            stage: 'file' as const,
            problem:
              'Several files are being read just now. Nothing was added; try again in a moment.',
          },
        };
      if (error instanceof FileReadExpired)
        return {
          t,
          state: {
            ...companyOf(t),
            stage: 'file' as const,
            problem:
              'The file took too long to read. Nothing was added. Split it, or look for a cell with a very long run of characters.',
          },
        };
      throw error;
    }
  }

  async function rehearse(
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    choices: readonly (Target['fields'][number] | null)[],
    file: FileImportFile,
  ) {
    const attempt = randomUUID();
    const before = await addedBefore(view, t, csv);
    const links = await linksOf(view, t, csv, choices);
    return boundedImportAttempt(
      (onEvaluated) =>
        rehearseRecordWrites(
          pool,
          trustedContextForRequestRuntimeView(view),
          attempt,
          (client) =>
            evaluate(
              client,
              'rehearsal',
              view,
              t,
              csv,
              choices,
              file,
              before,
              links,
              attempt,
              onEvaluated,
            ),
          FILE_IMPORT_ATTEMPT_LIMITS,
        ),
      FILE_IMPORT_ATTEMPT_LIMITS.totalMs,
    );
  }

  const returns = fileImportReturns({
    pool,
    operations,
    queries,
    mediation,
    policy,
    storage: options.storage,
    target,
  });
  return {
    supports: (view, input) => creating(view, input) !== null,
    async open(view, input) {
      return companyOf(await target(view, input));
    },
    async match(view, input, file) {
      const { t, csv, state } = await prepared(view, input, file);
      return state ?? matching(t, csv, file);
    },
    async check(view, input, file) {
      const { t, csv, state } = await prepared(view, input, file);
      if (state) return state;
      const choices = chosenFields(t.fields, file.choices, csv.headers.length);
      const problem = choices
        ? (saidProblem(csv, choices, file) ?? kindsProblem(t, file))
        : 'Choose a different field for each column, or leave the column out. Match at least one.';
      if (!choices || problem) return matching(t, csv, file, problem);
      try {
        return shownState(
          view,
          t,
          csv,
          file,
          await rehearse(view, t, csv, choices, file),
        );
      } catch (error) {
        return matching(t, csv, file, jobProblem(error));
      }
    },
    async confirm(view, input, file, supplied) {
      const { t, csv, state } = await prepared(view, input, file);
      if (state) return state;
      const choices = chosenFields(t.fields, file.choices, csv.headers.length);
      if (
        !choices ||
        saidProblem(csv, choices, file) ||
        kindsProblem(t, file) ||
        !/^[a-f0-9]{64}$/u.test(supplied)
      )
        throw new FileImportUnavailable();
      const attempt = randomUUID();
      let committed: Checked;
      try {
        const before = await addedBefore(view, t, csv);
        const links = await linksOf(view, t, csv, choices);
        committed = await boundedImportAttempt(
          (onEvaluated) =>
            commitRecordWrites(
              pool,
              trustedContextForRequestRuntimeView(view),
              attempt,
              async (client) => {
                const now = await evaluate(
                  client,
                  'commit',
                  view,
                  t,
                  csv,
                  choices,
                  file,
                  before,
                  links,
                  attempt,
                  onEvaluated,
                );
                // Every row, count, refusal and total must be the one the
                // person confirmed; anything else rolls all of it back.
                if (
                  !now.terms ||
                  !timingSafeEqual(
                    Buffer.from(supplied, 'hex'),
                    token(view, t, now.terms),
                  )
                )
                  throw new ConfirmedCheckChanged();
                // Which file each record came from, kept with the records.
                await client.query(
                  'SELECT platform.record_file_import($1,$2,$3,$4,$5,$6)',
                  [
                    attempt,
                    t.input.entityId,
                    t.owned ? t.input.company : null,
                    file.name,
                    csv.sha256,
                    JSON.stringify(
                      now.ids.flatMap(({ id, row }) => [
                        { e: t.input.entityId, r: id, n: row },
                        ...(file.kinds ?? []).map((kind) => ({
                          e: t.part.companion!.entityId,
                          r: kindRecordId(id, kind),
                          n: row,
                        })),
                      ]),
                    ),
                  ],
                );
                return now;
              },
              FILE_IMPORT_ATTEMPT_LIMITS,
            ),
          FILE_IMPORT_ATTEMPT_LIMITS.totalMs,
        );
      } catch (error) {
        try {
          const now = await rehearse(view, t, csv, choices, file);
          // A double click's second press: the first one added them.
          if (
            !now.state.toAdd &&
            now.state.already.length &&
            !now.state.stops.length
          )
            return {
              ...companyOf(t),
              stage: 'done',
              before: true,
              added: 0,
              already: now.state.already.length,
              leftOut: now.state.leftOut,
              refused: now.state.refused,
              ...refusedFile(csv, file, now.state.refused),
              totals: [],
            };
          if (!(error instanceof ConfirmedCheckChanged))
            return matching(t, csv, file, jobProblem(error));
          return {
            ...shownState(view, t, csv, file, now),
            changed: true as const,
          };
        } catch (again) {
          return matching(t, csv, file, jobProblem(again));
        }
      }
      const { already, leftOut, totals, filled, refused } = committed.state;
      const done = {
        ...companyOf(t),
        stage: 'done' as const,
        already: already.length,
        leftOut,
        totals,
        ...(filled ? { filled } : {}),
        refused,
        ...refusedFile(csv, file, refused),
        importId: attempt,
      };
      try {
        // Count what is there, not what was asked for.
        const reader = importRecordReader(
          queries,
          view,
          t.scope,
          t.readBackQueryId,
          t.owned,
        );
        let added = 0;
        for (const { id } of committed.ids)
          if ((await reader(id)).outcome === 'exact') added++;
        return { ...done, added };
      } catch {
        // They are committed: a failed count never reads as a refusal.
        return { ...done, added: committed.ids.length, uncounted: true };
      }
    },
    ...returns,
    ...(options.field ? { field: options.field } : {}),
  };
}

class ConfirmedCheckChanged extends Error {}

const companyOf = (t: Target) => ({
  ...(t.companyName ? { company: t.companyName } : {}),
  ...(t.owned ? {} : { shared: true as const }),
});

/** The one ordinary way a record type is added to, or none. */
function createOf(view: RequestRuntimeView, entityId: string) {
  const creates = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter(
    (o) =>
      o.effect.kind === 'createRecordEffect' &&
      o.lifecycle === 'active' &&
      o.effect.entity.targetId === entityId,
  );
  return creates.length === 1 ? creates[0] : undefined;
}

/** The type's own lookup: a record by exactly its name or its code. */
function nameQuery(view: RequestRuntimeView, entityId: string) {
  const { queries = [] } = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId: string;
      readonly queryType?: string;
      readonly lifecycle?: string;
      readonly sourceEntityId?: string;
    }[];
  };
  const own = queries.filter(
    (query) =>
      query.queryType === 'resolve' &&
      query.lifecycle === 'active' &&
      query.sourceEntityId === entityId,
  );
  return own.length === 1
    ? registeredQueryFromPinnedView(view, own[0]!.queryId)
    : undefined;
}

const kindRecordId = (recordId: string, kind: string) =>
  derivedUuid(['northstar.file-import.kind/v1', recordId, kind]);

/** The code a record's own currency field holds: a choice by its label. */
function currencyStored(t: Target, fieldId: string, value: string) {
  const option = t.fields
    .find((field) => field.fieldId === fieldId)
    ?.options?.find(({ optionId }) => optionId === value);
  const [code, ...more] = currenciesNamed(option?.label ?? value);
  return code && !more.length ? code : value;
}

/** What the person still has to say of the columns of amounts. Nothing is
 * filled in for them. */
function saidProblem(
  csv: FileRead,
  choices: readonly (ImportField | null)[],
  file: FileImportFile,
): string | undefined {
  const missing = csv.headers.filter(
    (_, i) =>
      asksCurrency(choices[i]) &&
      !ISO_4217_CODES.has(file.currencies?.[i] ?? ''),
  );
  return missing.length
    ? `Say in which currency the amounts of ${missing.map((header) => `"${header}"`).join(', ')} are. The page never guesses it.`
    : undefined;
}

/** The refused rows as they were, each with its reason in one column more. */
function givenBack(
  csv: FileRead,
  file: FileImportFile,
  refused: Extract<FileImportState, { stage: 'check' }>['refused'],
): FileImportGivenBack {
  const reasons = new Map<number, string[]>();
  for (const { row, header, reason } of refused)
    reasons.set(row, [
      ...(reasons.get(row) ?? []),
      header ? `${header}: ${reason}` : reason,
    ]);
  const line = (cells: readonly string[]) =>
    cells.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(',');
  return {
    rows: reasons.size,
    name: file.name.replace(/\.csv$/iu, '') + ' - to correct.csv',
    csv:
      // The mark a spreadsheet needs to read the letters right.
      '\uFEFF' +
      [
        line([...csv.headers, REASON_COLUMN]),
        ...[...reasons].map(([row, why]) =>
          line([...csv.rows[row - 2]!, why.join(' ')]),
        ),
      ].join('\r\n') +
      '\r\n',
  };
}

/** The company's own name, for a person just found to create records in it. */
async function companyNameOf(
  client: PoolClient,
  view: RequestRuntimeView,
  context: TrustedRequestContext,
  company: string,
): Promise<string | undefined> {
  const storage = await loadPinnedStorageTarget(
    client,
    { view, context } as never,
    () => undefined,
  );
  const master = storage.entities.find((entity) => entity.legalEntityMaster);
  if (!master?.legalEntityMaster) return undefined;
  const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ name: string }>(
      `SELECT ${quoted(master.legalEntityMaster!.fieldColumns.name)} AS name
         FROM north_star_module.${quoted(master.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(master.recordIdentity.column)} = $1::uuid`,
      [company],
    ),
  );
  return rows[0]?.name.trim() || undefined;
}

/**
 * The groups of same rows not all added yet, and, when one of each is wanted,
 * the rows that stay out with the row each repeats.
 */
function repeatsOf(
  groups: readonly (readonly number[])[],
  before: ReadonlySet<number>,
  repeats: FileImportFile['repeats'],
) {
  const repeated = groups.filter((g) => g.some((row) => !before.has(row)));
  const copies = new Map<number, number>();
  if (repeats === 'one')
    for (const group of repeated) {
      const first = group.find((row) => before.has(row)) ?? group[0]!;
      for (const row of group)
        if (row !== first && !before.has(row)) copies.set(row, first);
    }
  return { repeated, copies };
}

function derivedUuid(parts: readonly unknown[]): string {
  const bytes = createHash('sha256').update(JSON.stringify(parts)).digest();
  bytes[6] = (bytes[6]! & 15) | 0x80;
  bytes[8] = (bytes[8]! & 63) | 0x80;
  const hex = bytes.toString('hex', 0, 16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

const rowReason = (code: string, message: string) =>
  code === 'MODULE_UNIQUE_VIOLATION'
    ? 'Another record, here or earlier in this file, already has this value, and it must be different on each.'
    : code === 'import.invalidScalar'
      ? 'The value does not fit this field: too long, too many decimals, or not a whole number.'
      : code === 'MODULE_REQUIRED_FIELD_MISSING' ||
          code === 'MODULE_REQUIRED_RELATION_MISSING'
        ? 'This value is required.'
        : message || `The record could not be created (${code}).`;

function fileProblem(error: RecordImportInputError): string {
  const at = error.row > 0 ? ` (row ${String(error.row + 1)})` : '';
  switch (error.code) {
    case 'import.fileTooLarge':
      return 'The file is larger than 256 KB. Split it and import each part.';
    case 'import.tooManyRecords':
      return 'The file has more than 100 rows. Split it and import each part; a row already added is not added again.';
    case 'import.tooManyColumns':
      return 'The file has more than 64 columns.';
    case 'import.cellTooLarge':
      return `A cell${at} holds more than 8 KB of text. Shorten it.`;
    case 'import.emptyFile':
      return 'The file has no rows under its headings.';
    case 'import.invalidHeader':
      return 'The first row must name every column, each with a different name.';
    case 'import.invalidUtf8':
      return 'This is not a CSV file this page can read. In your spreadsheet choose Save as, CSV UTF-8.';
    default:
      return `The file could not be read as a CSV${at}: ${error.message}`;
  }
}

function jobProblem(error: unknown): string {
  const refusal = publicImportFailure(error);
  switch (refusal.code) {
    case 'import.reviewChanged':
      return 'The application or your rights changed meanwhile. Nothing was added; check the file again.';
    case 'import.timeout':
      return 'The check took too long. Nothing was added; split the file into smaller parts.';
    default:
      return 'The file could not be checked as a whole. Nothing was added; try again in a moment.';
  }
}
