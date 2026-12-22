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
  assistantRequest,
  equal,
  fileTotals,
  IMPORT_FIELD_KINDS,
  profileCsv,
  proposeColumns,
  readRows,
  toDecimalString,
  withAssistant,
  ZERO,
  type CellRefusal,
  type ImportAssistant,
  type ImportField,
} from '../../runtime/src/import-profile/plan.js';
import { parseStoredNumber } from '../../runtime/src/import-profile/exact-decimal.js';
import type { TableProfile } from '../../runtime/src/import-profile/profile.js';
import {
  FILE_IMPORT_LIMITS,
  FileImportUnavailable,
  type FileImportFile,
  type FileImportState,
  type FileImportTarget,
  type FileImportTotal,
  type RecordFileImportGateway,
} from '../../runtime/src/record-file-import.js';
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
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { readImportCsv, RecordImportInputError } from './record-import-csv.js';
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
  rehearseRecordWrites,
  type RecordWriterMode,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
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
  readonly operationId: string;
  readonly readBackQueryId: string;
  readonly owned: boolean;
  readonly provisional: readonly (readonly string[])[];
  /** What the create writes, joined to the form's labels. */
  readonly fields: readonly (ImportField & {
    readonly scalar: ScalarImportField;
  })[];
}
interface Csv {
  readonly headers: string[];
  readonly rows: string[][];
  readonly profile: TableProfile;
}
interface Checked {
  readonly state: Extract<FileImportState, { stage: 'check' }>;
  /** Everything the person was shown and everything that would be written. */
  readonly terms: unknown;
  readonly ids: readonly string[];
}

/**
 * AI-IMPORT-S1. A person's own ordinary creates, many at once: the right it
 * asks for is the right to create this record type here (there is no import
 * permission), each row runs through that one released operation with its
 * grants, rules and audit, and one transaction holds them all or none.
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
    readonly assistant?: ImportAssistant;
    readonly field?: RecordFileImportGateway['field'];
  },
): RecordFileImportGateway {
  /** The one create a file can fill, from the pinned release alone. */
  function creating(
    view: RequestRuntimeView,
    input: Omit<FileImportTarget, 'company'>,
  ) {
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
    // A create that needs a link, or a record type with two ways to make one,
    // has no spreadsheet form yet.
    if (
      creates.length !== 1 ||
      !create ||
      !contract ||
      contract.relationInputs.some((relation) => relation.required) ||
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
    return fields.length ? { create, contract, fields } : null;
  }

  async function target(
    view: RequestRuntimeView,
    input: FileImportTarget,
  ): Promise<Target> {
    assertRequestRuntimeView(view);
    const found = uuid.test(input.company) ? creating(view, input) : null;
    if (!found) throw new FileImportUnavailable();
    const { create, contract, fields } = found;
    const owned = Boolean(contract.systemInput);
    const owner = owned ? input.company : null;
    if (
      (await operations.previewTaskEligibility(
        view,
        [create.operationId],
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
    const labels = new Map(
      (
        await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query<{ id: string; label: string }>(FIELD_LABELS_SQL, [
              view.tenantId,
              view.environmentId,
              view.release.releaseId,
              view.release.contentHash,
              fields.map((field) => field.fieldId),
            ]),
        )
      ).rows.map(({ id, label }) => [id, label]),
    );
    return {
      input,
      scope,
      owned,
      operationId: create.operationId,
      readBackQueryId: create.readBackQueryId,
      provisional: scalarCreateProvisional(contract.assignedFields),
      fields: fields.map((field) => ({
        ...field,
        formLabel: field.label,
        label: labels.get(field.fieldId) ?? field.label,
      })),
    };
  }

  async function read(file: FileImportFile, t: Target): Promise<Csv> {
    const { headers, rows } = await readImportCsv([file.bytes], {
      bytes: FILE_IMPORT_LIMITS.bytes,
      records: FILE_IMPORT_LIMITS.records,
      columns: FILE_IMPORT_LIMITS.columns,
    });
    const currencies = new Set(
      t.fields.flatMap((f) => (f.currency ? [f.currency] : [])),
    );
    return {
      headers,
      rows,
      // The profile's own currency only names sums this module never uses.
      profile: profileCsv(
        headers,
        rows,
        currencies.size === 1 ? [...currencies][0]! : 'XXX',
      ),
    };
  }

  function chosen(t: Target, csv: Csv, file: FileImportFile) {
    const choices = file.choices;
    if (!choices || choices.length !== csv.headers.length) return null;
    const used = new Set<string>();
    const fields = choices.map((id) => {
      if (id === null) return null;
      const field = t.fields.find((f) => f.fieldId === id);
      if (!field || used.has(id)) return undefined;
      used.add(id);
      return field;
    });
    return used.size && fields.every((f) => f !== undefined)
      ? (fields as (Target['fields'][number] | null)[])
      : null;
  }

  function recordIds(view: RequestRuntimeView, t: Target, csv: Csv) {
    const seen = new Map<string, number>();
    return csv.rows.map((cells) => {
      const content = canonicalize(
        csv.headers
          .map((header, i) => [header, cells[i]!])
          .sort(([a], [b]) => (a! < b! ? -1 : 1)),
      );
      const same = (seen.get(content) ?? 0) + 1;
      seen.set(content, same);
      return derivedUuid([
        'northstar.file-import.row/v1',
        view.tenantId,
        view.environmentId,
        t.owned ? t.input.company : null,
        t.input.entityId,
        content,
        same,
      ]);
    });
  }

  /**
   * The rows that already have their record, archived ones included. Read
   * before the timed writer transaction: a record that appears after this is
   * met there again, by the row's own read and by the primary key, and then
   * nothing is added.
   */
  async function addedBefore(view: RequestRuntimeView, t: Target, csv: Csv) {
    const reader = importRecordReader(
      queries,
      view,
      t.scope,
      t.readBackQueryId,
      t.owned,
      true,
    );
    const already: number[] = [];
    for (const [index, id] of recordIds(view, t, csv).entries())
      if ((await reader(id)).outcome !== 'not-found') already.push(index + 2);
    return already;
  }

  /** The whole check, in one writer transaction; the mode decides its end. */
  async function evaluate(
    client: PoolClient,
    mode: RecordWriterMode,
    view: RequestRuntimeView,
    t: Target,
    csv: Csv,
    choices: readonly (Target['fields'][number] | null)[],
    already: readonly number[],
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
    const plain = readRows(headers, csv.rows, csv.profile, choices);
    const all = recordIds(view, t, csv);
    const before = new Set(already);
    const rows = plain.rows.filter(({ row }) => !before.has(row));
    const refused: CellRefusal[] = plain.refused.filter(
      ({ row }) => !before.has(row),
    );
    const ids = rows.map(({ row }) => all[row - 2]!);
    const stored = new Map<number, Readonly<Record<string, unknown>>>();
    let digest: string | null = null;
    if (rows.length) {
      const artifact = Buffer.from(
        [headers, ...rows.map((r) => r.cells)]
          .map((cells) =>
            cells.map((c) => '"' + c.replaceAll('"', '""') + '"').join(','),
          )
          .join('\n') + '\n',
      );
      try {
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
            jobId: derivedUuid(['northstar.file-import.job/v1', ...ids]),
            revision: 1,
            attemptId,
            onEvaluated: (row) => onEvaluated(rows[row - 1]!.row),
            operationId: t.operationId,
            fields: t.fields.map((f) => f.scalar),
            choices: choices.map((field) => field?.fieldId ?? null),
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
        digest = result.commitInput?.rehearsalResultDigest ?? null;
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
    // never silent. A row in neither sum is refused above or stops Confirm.
    const totals: FileImportTotal[] = fileTotals(
      headers,
      csv.rows,
      csv.profile,
      choices,
      new Set(stored.keys()),
    ).map((total) => {
      const field = t.fields.find((f) => f.fieldId === total.fieldId)!;
      const records = [...stored.values()].reduce((sum, values) => {
        const value = values[total.fieldId];
        if (value === null || value === undefined || value === '') return sum;
        const read = parseStoredNumber(String(value));
        if (!read) throw new Error('A stored number could not be read back.');
        return add(sum, read);
      }, ZERO);
      return {
        header: total.header,
        label: field.label,
        currency: field.currency ?? null,
        file: toDecimalString(total.sum),
        records: toDecimalString(records),
        agrees: equal(total.sum, records),
      };
    });
    const state = {
      stage: 'check' as const,
      toAdd: stored.size,
      already,
      leftOut: plain.leftOut,
      refused,
      ignored: headers.filter((_, i) => !choices[i]),
      totals,
    };
    return {
      state,
      ids,
      terms:
        refused.length === 0 &&
        digest !== null &&
        stored.size === rows.length &&
        totals.every((total) => total.agrees)
          ? {
              ...state,
              ids,
              digest,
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

  function shownState(
    view: RequestRuntimeView,
    t: Target,
    { terms, state }: Checked,
  ): Extract<FileImportState, { stage: 'check' }> {
    return terms
      ? { ...state, token: token(view, t, terms).toString('hex') }
      : state;
  }

  async function matching(
    t: Target,
    csv: Csv,
    choices?: readonly (string | null)[],
    problem?: string,
  ): Promise<FileImportState> {
    const plain = proposeColumns(csv.profile.columns, t.fields);
    const answer =
      options.assistant && plain.some((p) => p.kind !== 'field')
        ? await options
            .assistant(
              assistantRequest(
                t.input.entityLabel,
                csv.profile.columns,
                t.fields,
              ),
            )
            .catch(() => null)
        : null;
    const proposals = withAssistant(
      answer,
      csv.profile.columns,
      t.fields,
      plain,
    );
    const matched = new Set(
      proposals.flatMap((p) => (p.kind === 'field' ? [p.fieldId] : [])),
    );
    return {
      stage: 'match',
      fields: t.fields.map(({ fieldId, label }) => ({ fieldId, label })),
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
          state: { stage: 'file' as const, problem: fileProblem(error) },
        };
      throw error;
    }
  }

  async function rehearse(
    view: RequestRuntimeView,
    t: Target,
    csv: Csv,
    choices: readonly (Target['fields'][number] | null)[],
  ) {
    const attempt = randomUUID();
    const already = await addedBefore(view, t, csv);
    return boundedImportAttempt((onEvaluated) =>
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
            already,
            attempt,
            onEvaluated,
          ),
      ),
    );
  }

  return {
    supports: (view, input) => creating(view, input) !== null,
    async open(view, input) {
      await target(view, input);
    },
    async match(view, input, file) {
      const { t, csv, state } = await prepared(view, input, file);
      return state ?? matching(t, csv, file.choices);
    },
    async check(view, input, file) {
      const { t, csv, state } = await prepared(view, input, file);
      if (state) return state;
      const choices = chosen(t, csv, file);
      if (!choices)
        return matching(
          t,
          csv,
          undefined,
          'Choose a different field for each column, or leave the column out. Match at least one.',
        );
      try {
        return shownState(view, t, await rehearse(view, t, csv, choices));
      } catch (error) {
        return matching(t, csv, file.choices, jobProblem(error));
      }
    },
    async confirm(view, input, file, supplied) {
      const { t, csv, state } = await prepared(view, input, file);
      if (state) return state;
      const choices = chosen(t, csv, file);
      if (!choices || !/^[a-f0-9]{64}$/u.test(supplied))
        throw new FileImportUnavailable();
      const attempt = randomUUID();
      let committed: Checked;
      try {
        const already = await addedBefore(view, t, csv);
        committed = await boundedImportAttempt((onEvaluated) =>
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
                already,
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
              return now;
            },
          ),
        );
      } catch (error) {
        if (!(error instanceof ConfirmedCheckChanged))
          return matching(t, csv, file.choices, jobProblem(error));
        try {
          return {
            ...shownState(view, t, await rehearse(view, t, csv, choices)),
            changed: true,
          };
        } catch (again) {
          return matching(t, csv, file.choices, jobProblem(again));
        }
      }
      // Count what is there, not what was asked for.
      const reader = importRecordReader(
        queries,
        view,
        t.scope,
        t.readBackQueryId,
        t.owned,
      );
      let added = 0;
      for (const id of committed.ids)
        if ((await reader(id)).outcome === 'exact') added++;
      return {
        stage: 'done',
        added,
        already: committed.state.already.length,
        totals: committed.state.totals,
      };
    },
    ...(options.field ? { field: options.field } : {}),
  };
}

class ConfirmedCheckChanged extends Error {}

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
      : message === 'required operation input field is missing'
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
