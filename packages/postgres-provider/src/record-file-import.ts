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
  type ColumnProposal,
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
  type FileImportWhose,
  type FileImportFilled,
  type FileImportGivenBack,
  type FileImportReplaced,
  type FileImportStart,
  type FileImportState,
  type FileImportTarget,
  type FileImportTotal,
  type RecordFileImportGateway,
} from '../../runtime/src/record-file-import.js';
import {
  fileImportOf,
  importIdOf,
} from '../../canonical-model/src/file-import.js';
import { RecordImportRefusal } from '../../runtime/src/record-import.js';
import {
  assertRequestRuntimeView,
  issueLegalEntityReadScope,
  LegalEntityReadScopePolicyDeniedError,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type LegalEntityReadScope,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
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
  importRecordValues,
  type ScalarImportField,
} from './record-import-mapping.js';
import {
  boundedFileRead,
  FileReadBusy,
  FileReadExpired,
  REASON_COLUMN,
  type FileRead,
} from './record-file-read.js';
import {
  loadPinnedStorageTarget,
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  boundedImportAttempt,
  publicImportFailure,
} from './record-import-jobs.js';
import {
  evaluateScalarRecordRows,
  importRecordReader,
} from './record-import-rehearsal.js';
import {
  commitConfirmedSteps,
  commitRecordWrites,
  FILE_IMPORT_ATTEMPT_LIMITS,
  recordWriterRequestKey,
  rehearseConfirmedSteps,
  rehearseRecordWrites,
  withConfirmedStepRequest,
  withRecordWrite,
  withRecordWriterChildRequest,
  type RecordWriterMode,
} from './record-writer-transaction.js';
import { recordLabel, recordLabelFields } from './record-labels.js';
import {
  plainSentence,
  type StepEngines,
  type StepPart,
} from './step-engines.js';
import {
  cleanWords,
  comparedAs,
  foldedKey,
  recordsOfKeys,
  takenIds,
  type KeyColumn,
} from './row-matches.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { withTrustedRequestRead } from './request-context.js';
import { servedFileImport, type ServedFileImport } from './file-import-part.js';
import { fileImportReturns, type StoodBefore } from './file-import-return.js';
import {
  partnerCodesNamed,
  partnersNamed,
  thingsOf,
  type LinkedRecord,
} from '../../runtime/src/partner-codes.js';
import { pinnedPartnerCodes } from '../../canonical-model/src/partner-codes.js';
import { partnerCodeTakenSentence } from './partner-code-guard.js';
import { partnerCodeStandsFor } from './partner-code-refusal.js';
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
  readonly part: ServedFileImport;
  /** What the create writes, joined to the form's labels. */
  readonly fields: readonly (ImportField & {
    /** Null: a link, resolved by name and given to the create beside it. */
    readonly scalar: ScalarImportField | null;
  })[];
  /** PARTNER-CODES-1: the links a row may name by a partner's code. */
  readonly coded: readonly string[];
  /** A currency field no column names takes what the person said for all. */
  readonly currencies: readonly ImportField[];
  /** The type's own Edit, where a row may replace what stands on a record and
   * this person may do it by hand. */
  readonly edit?: {
    readonly operationId: string;
    readonly confirmation: string;
  };
}
/** A row that a step follows, before it is tried. */
interface Planned {
  readonly row: number;
  readonly cells: readonly string[];
  readonly recordId: string;
  readonly links: Readonly<Record<string, string>>;
}
type Tried =
  | {
      readonly values: Readonly<Record<string, unknown>>;
      /** Everything the step said it would do. */
      readonly agreed: string;
      readonly parts: readonly StepPart[];
    }
  | { readonly reason: string; readonly cause?: unknown };
interface Checked {
  readonly planned?: readonly Planned[];
  readonly tried?: ReadonlyMap<number, Tried>;
  readonly state: Extract<FileImportState, { stage: 'check' }>;
  /** Everything the person was shown and everything that would be written. */
  readonly terms: unknown;
  readonly ids: readonly {
    readonly id: string;
    readonly row: number;
    /** What stood there before, for a record that a row changed. */
    readonly before?: readonly StoodBefore[];
  }[];
}
type Links = (
  column: number,
  cell: string,
  /** The whole row: whose code it is may stand in another column. */
  cells: readonly string[],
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
    /** The engine halves of the step catalogue, by kind. */
    readonly engines: StepEngines;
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
    const part = servedFileImport(
      view,
      fileImportOf(
        view.projections.surface.payload,
        input.entityId,
        input.page,
      ),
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
    const written = new Set(part.step?.writes);
    const fields = contract.fields.flatMap((field) => {
      const form = shown.get(field.fieldId);
      if (
        !form ||
        written.has(field.fieldId) ||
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
    const asked = (part.step?.asks ?? []).map((ask) => ({
      fieldId: ask.column,
      label: ask.label,
      kind: ask.kind,
      required: true,
      ...(ask.currencyFieldId && {
        currency: null,
        currencyFieldId: ask.currencyFieldId,
      }),
      scalar: null,
    }));
    const needed = new Set(part.step?.needs);
    const all = [...asked, ...links, ...fields].map((field) =>
      needed.has(field.fieldId) ? { ...field, required: true } : field,
    );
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
        [
          create.operationId,
          ...(role ? [role] : []),
          ...(part.step ? [part.step.operationId] : []),
        ],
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
      coded: codedLinks(view, fields),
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
    part: ServedFileImport,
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
  const keyOf = (
    t: Target,
  ): readonly (KeyColumn & { column: string })[] | null =>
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
    file: FileImportFile,
  ): Promise<Links> {
    const found = choices.map(
      () => new Map<string, { readonly id: string } | { reason: string }>(),
    );
    // PARTNER-CODES-1: a row that names a partner is read with that partner's
    // codes, so the columns that name one are looked up before the others.
    const codes = pinnedPartnerCodes(view.projections.surface.payload);
    const partners = new Set(
      codes
        .filter(({ thing }) =>
          choices.some((field) => field?.linkTo === thing.entityId),
        )
        .map(({ partner }) => partner.entityId),
    );
    const names = (field: Target['fields'][number] | null) =>
      field?.linkTo !== undefined && partners.has(field.linkTo);
    /** The partners a row names in its other columns. */
    const namedIn = (
      cells: readonly string[],
      but: number,
    ): readonly LinkedRecord[] =>
      choices.flatMap((field, column) => {
        const one =
          column !== but && names(field)
            ? found[column]!.get(cells[column]!.trim())
            : undefined;
        return one && 'id' in one
          ? [{ entityId: field!.linkTo!, recordId: one.id }]
          : [];
      });
    const keyOf = (column: number, cell: string, cells: readonly string[]) =>
      names(choices[column]!) || !partners.size
        ? cell.trim()
        : [
            ...namedIn(cells, column).map(({ recordId }) => recordId),
            cell.trim(),
          ].join(' ');
    const order = [...choices.entries()].sort(
      ([, a], [, b]) => Number(names(b)) - Number(names(a)),
    );
    for (const [column, field] of order) {
      if (!field?.linkTo) continue;
      for (const cells of csv.rows) {
        const name = cells[column]!.trim();
        const key = keyOf(column, name, cells);
        if (name && !found[column]!.has(key))
          found[column]!.set(
            key,
            await linkNamed(
              view,
              t,
              field,
              name,
              names(field) ? [] : namedIn(cells, column),
              file.whose?.[column] ?? null,
            ),
          );
      }
    }
    return (column, cell, cells) =>
      found[column]!.get(keyOf(column, cell, cells));
  }

  /** PARTNER-CODES-1: one of a link column by what the row's partner calls it,
   * by its own name or code, or by neither. Two answers are never guessed
   * between: the row says both. */
  async function linkNamed(
    view: RequestRuntimeView,
    t: Target,
    field: Target['fields'][number],
    name: string,
    named: readonly LinkedRecord[],
    whose: FileImportWhose | null,
  ): Promise<{ id: string } | { reason: string }> {
    const types = pinnedPartnerCodes(view.projections.surface.payload).filter(
      ({ thing }) => thing.entityId === field.linkTo,
    );
    const shown = name.length > 40 ? name.slice(0, 40) + '…' : name;
    const theirs = whose === 'theirs' && types.length > 0;
    if (theirs && !types.some((type) => partnersNamed(type, named).length))
      return {
        reason: `"${shown}" is said to be the number of a partner, and the row names none. Fill in whose it is, or say that the column holds our own names and codes.`,
      };
    const { none, ...own } = theirs
      ? {
          none: true as const,
          reason: `"${shown}" is no code of the partner in this row that you may see. Add the code first, or write ours and say so of the column.`,
        }
      : await linkByName(view, t, field, name);
    if (!types.length || whose === 'ours') return own;
    let things: ReturnType<typeof thingsOf>;
    try {
      const { codes, more } = await partnerCodesNamed(
        {
          view,
          company: t.input.company,
          queries,
          thingType: field.linkTo!,
          named,
        },
        name,
      );
      if (more) throw new Error('more');
      things = thingsOf(codes);
    } catch {
      return {
        reason: `The codes of partners could not be read to their end. Write the name or code of the ${field.label} itself.`,
      };
    }
    const [one, ...others] = things;
    if (!one) return own;
    if (
      !others.length &&
      (none || ('id' in own && own.id === one.thing.recordId))
    )
      return { id: one.thing.recordId };
    return {
      reason: `"${shown}" is ${things
        .slice(0, 3)
        .map(
          ({ thing, said }) =>
            `${thing.label ?? 'one without a name'} (${said})`,
        )
        .join(
          ' and ',
        )}${others.length > 2 ? ' and more' : ''}${none ? '' : `, and another ${field.label} has it as its own name or code`}. Write the name of the one you mean${none ? '' : ', or say of the column whose numbers it holds'}.`,
    };
  }

  /** PARTNER-CODES-1: a row that brings a code in use says for what it stands,
   * to who may open that. */
  async function tellTaken(
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    choices: readonly (Target['fields'][number] | null)[],
    links: Links,
    refused: readonly CellRefusal[],
  ): Promise<readonly CellRefusal[]> {
    const type = pinnedPartnerCodes(view.projections.surface.payload).find(
      ({ entityId }) => entityId === t.input.entityId,
    );
    const at = (id: string) => choices.findIndex((one) => one?.fieldId === id);
    if (!type) return refused;
    const told: CellRefusal[] = [];
    for (const one of refused) {
      const cells = csv.rows[one.row - 2];
      const code = cells?.[at(type.codeFieldId)]?.trim();
      const link = (id: string) => {
        const cell = cells?.[at(id)];
        const to = cell === undefined ? undefined : links(at(id), cell, cells!);
        return to && 'id' in to ? to.id : null;
      };
      const partner = link(type.partnerRelationId);
      const name =
        code && partner && one.reason === partnerCodeTakenSentence(code)
          ? await partnerCodeStandsFor(
              queries,
              view,
              t.input.company,
              type.entityId,
              partner,
              code,
              link(type.thingRelationId),
            )
          : null;
      told.push(
        name ? { ...one, reason: partnerCodeTakenSentence(code!, name) } : one,
      );
    }
    return told;
  }

  async function linkByName(
    view: RequestRuntimeView,
    t: Target,
    field: Target['fields'][number],
    name: string,
  ): Promise<({ id: string } | { reason: string }) & { none?: true }> {
    const entityId = field.linkTo!;
    const query = nameQuery(view, entityId)!;
    const scope = query.legalEntityScope;
    const { company } = t.input;
    const shown = name.length > 40 ? name.slice(0, 40) + '…' : name;
    const none = {
      none: true as const,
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
      // A code counts whatever its capitals, a name only as it is written. So
      // the list is asked for the name too: two that differ in capitals or
      // spaces only are two of one name.
      const alike = await sameName(view, entityId, company, name);
      if (alike === 'unread')
        return {
          reason: `The list was not read to its end, so there may be more than one ${field.label} called "${shown}". Write its code.`,
        };
      records = [
        ...records,
        ...alike.filter(
          (one) => !records.some(({ recordId }) => recordId === one.recordId),
        ),
      ];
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

  /** The live records whose name is this one, capitals and spaces aside. */
  async function sameName(
    view: RequestRuntimeView,
    entityId: string,
    company: string,
    name: string,
  ): Promise<readonly SemanticRecordDto[] | 'unread'> {
    const queryId = `${entityId.replace(':entity.', ':query.')}_list`;
    const query = registeredQueryFromPinnedView(view, queryId);
    const fields = recordLabelFields(view, entityId);
    const title = fields.name ?? fields.title;
    if (query?.sourceEntityId !== entityId || !title) return [];
    const scope = query.legalEntityScope;
    const wanted = foldedKey(name);
    const found: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < NAME_PAGES; page++) {
      const result: Awaited<ReturnType<typeof queries.invoke>> =
        await queries.invoke(
          view,
          {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
              includeArchived: false,
              list: {
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                cursor,
                matchMode: 'substring',
                pageSize: query.maximumResultCount,
                relationLabels: [],
                search: cleanWords(name),
                sort: [],
              },
              ...(scope && {
                [scope.operand.parameterId]:
                  scope.cardinality === 'exactlyOne' ? company : [company],
              }),
            },
          },
          { acceptNamesOnly: true },
        );
      if (result.outcome !== 'exact') return [];
      for (const record of result.records) {
        const value = record.displayValues?.[title] ?? record.values[title];
        if (typeof value === 'string' && foldedKey(value) === wanted)
          found.push(record);
      }
      cursor = result.listCoverage?.nextCursor ?? null;
      if (cursor === null) return found;
    }
    return 'unread';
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
    storage: StorageTargetPayloadV1 | null,
    attemptId: string,
    onEvaluated: (row: number) => void,
    /** IMPORT-BOOKS-1: where a step follows, how each row went when it was
     * tried in a transaction of its own; absent, the rows are only planned. */
    tried?: ReadonlyMap<number, Tried>,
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
    await lockType(client, view, t);
    const { headers } = csv;
    const plan = csv.plan!;
    const { repeats } = file;
    const before = new Set(already);
    const keyed = keyOf(t);
    // Rows with a key are never asked about: two of one key are named.
    const { copies, repeated } = keyed
      ? { copies: new Map<number, number>(), repeated: [] }
      : repeatsOf(plan.repeated, before, repeats);
    const refused: CellRefusal[] = plan.read.refused.filter(
      ({ row }) => !before.has(row) && !copies.has(row),
    );
    const linked = new Map<number, Record<string, string>>();
    const good = plan.read.rows.filter(({ row }) => {
      if (before.has(row) || copies.has(row)) return false;
      const own: Record<string, string> = {};
      let ok = true;
      for (const [column, field] of choices.entries()) {
        const cell = csv.rows[row - 2]![column]!;
        if (!field?.linkTo || !cell.trim()) continue;
        const to = links(column, cell, csv.rows[row - 2]!);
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
    const typed = typedTotals(t, csv, choices, file);
    const stops = [...plan.read.stops, ...typed.stops];
    const sorted =
      keyed && !stops.length
        ? await againstRecords(
            client,
            view,
            t,
            csv,
            keyed,
            choices,
            file,
            good,
            linked,
            storage,
          )
        : null;
    if (t.part.step && !tried)
      return {
        ...NOTHING_CHECKED,
        // Without what makes two rows the same, a row goes by its own content.
        planned: (stops.length ? [] : (sorted?.rows ?? good)).map(
          ({ row, cells }) => ({
            row,
            cells,
            recordId: sorted?.ids.get(row) ?? all[row - 2]!,
            links: linked.get(row) ?? {},
          }),
        ),
      };
    refused.push(...(sorted?.refused ?? []));
    const there = sorted?.already ?? already;
    const replaces = sorted?.replaces ?? [];
    const rows = sorted?.rows ?? good;
    const idOf = (row: number) => sorted?.ids.get(row) ?? all[row - 2]!;
    const ids = rows.map(({ row }) => idOf(row));
    const stored = new Map<number, Readonly<Record<string, unknown>>>();
    let digest: string | null = null;
    // Nothing of a file that is wrong as a whole is tried.
    const outcomes: unknown[] = [];
    if (t.part.step) {
      for (const { row } of stops.length ? [] : rows) {
        const one = tried?.get(row);
        if (one && 'values' in one) {
          stored.set(row, one.values);
          outcomes.push([row, idOf(row), one.agreed]);
        } else if (tried)
          refused.push({
            row,
            header: null,
            reason:
              one?.reason ?? 'It changed while it was read. Read it again.',
            ...(one?.cause !== undefined && { cause: one.cause }),
          });
      }
      digest = createHash('sha256')
        .update(canonicalize(outcomes as never))
        .digest('hex');
    } else if (rows.length && !stops.length) {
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
            more: saidCurrencies(t, choices, file),
            limits: { records: rowsAtOnce(t.part) },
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
    const changed: Replacing[] = [];
    for (const one of stops.length ? [] : replaces) {
      const answer = await replace(client, mode, view, t, one);
      if (typeof answer === 'string')
        refused.push({ row: one.row, header: null, reason: answer });
      else {
        stored.set(one.row, answer);
        changed.push(one);
      }
      onEvaluated(one.row);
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
    const state = {
      stage: 'check' as const,
      toAdd: stored.size - changed.length,
      already: there,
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
      ...(typed.typed.length
        ? {
            typed: typed.typed.map(({ fieldId, field, ...one }) => {
              const cells = plan.amounts.find((a) => a.fieldId === fieldId)!;
              const out = [...new Set(refused.map(({ row }) => row))]
                .flatMap((row) => cells.rows.get(row)?.value ?? [])
                .reduce(add, ZERO);
              return {
                ...one,
                ...(out.units !== 0n && {
                  notSaved: cellWords(field, toDecimalString(out)),
                }),
              };
            }),
          }
        : {}),
      ...(changed.length
        ? {
            replaces: changed.map(
              ({ row, name, changes }): FileImportReplaced => ({
                row,
                name,
                changes,
              }),
            ),
          }
        : {}),
      ...(csv.notes.length ? { notes: csv.notes } : {}),
      read: {
        columns: choices.flatMap((field) => (field ? [field.label] : [])),
        rows: [
          ...rows.filter(({ row }) => stored.has(row)),
          ...good.filter(({ row }) => changed.some((one) => one.row === row)),
        ]
          .sort((a, b) => a.row - b.row)
          .map(({ row, cells }) => ({
            row,
            cells: choices.flatMap((field, at) =>
              field ? [cellWords(field, cells[at]!)] : [],
            ),
            ...(changed.some((one) => one.row === row) && {
              replaces: true as const,
            }),
          })),
      },
    };
    return {
      state,
      ids: [
        ...rows.flatMap(({ row }, i) =>
          stored.has(row) ? [{ id: ids[i]!, row }] : [],
        ),
        ...changed.map(({ row, id, before: words }) => ({
          id,
          row,
          before: words,
        })),
      ],
      // Rows that are wrong are named and stay out; a file that is wrong as a
      // whole, an open question or a figure that changed on the way stops all.
      terms:
        stops.length === 0 &&
        stored.size > 0 &&
        (!repeated.length || repeats !== undefined) &&
        (digest !== null || !rows.length) &&
        totals.every((total) => total.agrees)
          ? {
              ...state,
              ids,
              digest,
              page: importIdOf(t.part),
              // Which record, as it stood, and what it takes.
              replaced: changed.map((one) => [one.id, one.revision, one.patch]),
              file: csv.sha256,
              name: file.name,
              currencies: file.currencies ?? [],
              ...(file.whose?.some(Boolean) && { whose: file.whose }),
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

  /** Every row against the records that are there, by the columns that make two
   * rows the same. Under the lock of the type, inside the writing transaction:
   * of two people with one list, the second finds what the first has saved. */
  async function againstRecords(
    client: PoolClient,
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    keyed: NonNullable<ReturnType<typeof keyOf>>,
    choices: readonly (Target['fields'][number] | null)[],
    file: FileImportFile,
    good: readonly {
      readonly row: number;
      readonly cells: readonly string[];
    }[],
    linked: ReadonlyMap<number, Readonly<Record<string, string>>>,
    storage: StorageTargetPayloadV1 | null,
  ) {
    if (!storage) throw new RecordImportRefusal('import.targetUnavailable');
    const labelOf = (column: string) =>
      t.fields.find((f) => f.fieldId === column)?.label ?? column;
    const names = keyed.map(({ column }) => labelOf(column)).join(' and ');
    const refused: CellRefusal[] = [];
    const refuse = (
      row: number,
      reason: string,
      header: string | null = null,
    ) => refused.push({ row, header, reason });
    const keys = new Map<number, string>();
    const first = new Map<string, number>();
    for (const { row, cells } of good) {
      const parts = keyed.map(({ column, as }) => {
        const at = choices.findIndex((field) => field?.fieldId === column);
        return choices[at]?.linkTo
          ? (linked.get(row)?.[column] ?? '')
          : comparedAs(as, cells[at] ?? '');
      });
      const empty = parts.findIndex((part) => part === '');
      if (empty >= 0) {
        const { column } = keyed[empty]!;
        refuse(
          row,
          `Without it nobody can tell whether this row is there already.`,
          csv.headers[choices.findIndex((f) => f?.fieldId === column)] ??
            labelOf(column),
        );
        continue;
      }
      const key = JSON.stringify(parts);
      const other = first.get(key);
      if (other === undefined) {
        first.set(key, row);
        keys.set(row, key);
      } else
        refuse(
          row,
          `The same ${names} as row ${String(seatOf(csv, other))}. One of the two is too many.`,
        );
    }
    const links = choices.flatMap((field) =>
      field?.linkTo ? [field.fieldId] : [],
    );
    const found = await recordsOfKeys(
      client,
      storage,
      {
        entityId: t.input.entityId,
        company: t.owned ? t.input.company : null,
        columns: keyed,
        ...(t.part.step?.gone && { gone: t.part.step.gone }),
      },
      new Set(keys.values()),
      links,
    );
    const reader = importRecordReader(
      queries,
      view,
      t.scope,
      t.readBackQueryId,
      t.owned,
    );
    const already: number[] = [];
    const replaces: Replacing[] = [];
    const rows: { readonly row: number; readonly cells: readonly string[] }[] =
      [];
    const scalars = choices.map((field) => field?.scalar ?? null);
    const said = Object.entries(saidCurrencies(t, choices, file));
    for (const one of good) {
      const { row, cells } = one;
      const key = keys.get(row);
      if (key === undefined) continue;
      const matches = found.get(key) ?? [];
      if (!matches.length) {
        rows.push(one);
        continue;
      }
      const seen = [];
      for (const { id } of matches) {
        const { outcome, records } = await reader(id);
        if (outcome === 'exact') seen.push(records[0]!);
      }
      // What a person may not open is not told, not by its place in a list.
      if (seen.length !== matches.length) {
        refuse(row, 'This row cannot be brought in.');
        continue;
      }
      if (seen.length > 1) {
        refuse(
          row,
          `${String(seen.length)} records have this ${names} already. Archive all but one of them first.`,
        );
        continue;
      }
      const [record] = seen as [SemanticRecordDto];
      const changes: Replacing['changes'][number][] = [];
      const stood: StoodBefore[] = [];
      const patch: Record<string, ImmutableJsonValue> = {};
      let kept: string | null = null;
      const values = importRecordValues(scalars, cells, row, t.input.company);
      for (const [at, field] of choices.entries()) {
        const cell = cells[at]!;
        if (!field || keyed.some(({ column }) => column === field.fieldId))
          continue;
        if (field.linkTo) {
          const to = linked.get(row)?.[field.fieldId];
          if (to && matches[0]!.links[field.fieldId] !== to)
            kept = `its ${field.label} is another one. A row never changes a link.`;
          continue;
        }
        const asked = t.part.step?.asks.find(
          (ask) => ask.column === field.fieldId,
        );
        const at_ = asked?.keptIn ?? field.fieldId;
        if (cell === '' || (asked && !asked.keptIn)) continue;
        if (record.withheldFieldIds?.includes(at_) || !(at_ in record.values)) {
          kept = 'you may not see all that stands on it.';
          continue;
        }
        const now = record.values[at_];
        if (sameValue(field, now, cell)) continue;
        changes.push({
          label: field.label,
          from: cellWords(
            field,
            typeof now === 'string' ? now : String(now ?? ''),
          ),
          to: cellWords(field, cell),
        });
        stood.push({
          f: at_,
          l: field.label,
          v: changes.at(-1)!.from.slice(0, 200),
        });
        if (field.scalar) patch[field.fieldId] = values[field.fieldId]!;
      }
      // The currency said once for all rows is no column, and counts as one:
      // the same amount in another currency is another amount.
      for (const [fieldId, value] of said) {
        const now = record.values[fieldId];
        if (record.withheldFieldIds?.includes(fieldId) || now === undefined)
          kept = 'you may not see all that stands on it.';
        else if (now !== value) {
          const code = (stored: unknown) =>
            typeof stored === 'string' && stored
              ? currencyStored(t, fieldId, stored)
              : 'empty';
          kept = `its currency is ${code(now)}, not ${code(value)}. It is not brought in, and nothing is converted.`;
        }
      }
      const differs = changes
        .map(
          ({ label, from, to }) =>
            `its ${label} is ${from || 'empty'}, not ${to}`,
        )
        .join('; ');
      if (kept)
        refuse(row, `A record with this ${names} is there, and ${kept}`);
      else if (!changes.length) already.push(row);
      else if (t.part.same!.then === 'refuse')
        refuse(
          row,
          `A record with this ${names} is there already, and ${differs}. It is not brought in a second time.`,
        );
      else if (!t.edit)
        refuse(
          row,
          `A record with this ${names} is there already, and ${differs}. You may not edit it.`,
        );
      else
        replaces.push({
          row,
          id: record.recordId,
          revision: record.revision,
          name: recordLabel(record, recordLabelFields(view, t.input.entityId)),
          changes,
          patch,
          before: stood,
        });
    }
    // The record a row stands for goes by its key as the row says it, so the
    // primary key refuses a second one. One that was archived or undone keeps
    // its ID, and the row may come again. One that stands was only given other
    // words since: the row is in, and never comes a second time.
    const ids = new Map<number, string>();
    const became = new Set<number>();
    let open = rows.map(({ row }) => row);
    for (let again = 0; open.length; again++) {
      const next = new Map(
        open.map((row) => [
          row,
          derivedUuid([
            'northstar.file-import.key/v1',
            view.tenantId,
            view.environmentId,
            t.owned ? t.input.company : null,
            t.input.entityId,
            t.part.same!.columns,
            keys.get(row)!,
            again,
          ]),
        ]),
      );
      const taken = await takenIds(
        client,
        storage,
        t.input.entityId,
        [...next.values()],
        t.part.step?.gone,
      );
      for (const [row, id] of next) {
        const now = taken.get(id);
        if (now === undefined) ids.set(row, id);
        else if (now === 'stands') {
          became.add(row);
          const { outcome, records } = await reader(id);
          refuse(
            row,
            outcome === 'exact'
              ? `This row was brought in before. Its record is there as “${recordLabel(records[0]!, recordLabelFields(view, t.input.entityId))}”, and somebody changed its ${names} since. It is not brought in a second time.`
              : 'This row cannot be brought in.',
          );
        }
      }
      open = open.filter((row) => !ids.has(row) && !became.has(row));
    }
    return {
      rows: rows.filter(({ row }) => !became.has(row)),
      ids,
      already,
      replaces,
      refused,
    };
  }

  /** The type's own Edit on the revision that was read; or why it refuses. */
  async function replace(
    client: PoolClient,
    mode: RecordWriterMode,
    view: RequestRuntimeView,
    t: Target,
    one: Replacing,
  ): Promise<Readonly<Record<string, unknown>> | string> {
    const input = {
      recordId: one.id,
      expectedRevision: one.revision,
      patch: one.patch,
    };
    const { operationId, confirmation } = t.edit!;
    try {
      const done = await withRecordWriterChildRequest(view, (child) =>
        operations.invoke(
          child,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            confirmationGrant:
              confirmation === 'humanRequired'
                ? mediation.issueOrdinaryGrant(child, operationId, input)
                : null,
            idempotencyKey: recordWriterRequestKey(
              mode,
              derivedUuid([
                'northstar.file-import.replace/v1',
                one.id,
                one.revision,
                canonicalize(one.patch),
              ]),
              1,
              one.row,
              1,
            ),
          },
          mediation.issueInvocation(
            child,
            'IMPORT',
            t.owned ? t.input.company : null,
          ),
        ),
      );
      if (done.outcome !== 'succeeded')
        return 'The record could not be changed.';
    } catch (error) {
      if (
        !(error instanceof ModuleRuntimeInterpreterError) ||
        error.providerMetadata
      )
        throw error;
      return error.code === 'MODULE_REVISION_CONFLICT'
        ? 'Somebody changed the record meanwhile. Check the rows again.'
        : rowReason(error.code, error.message);
    }
    await client.query('SELECT 1');
    const { outcome, records } = await importRecordReader(
      queries,
      view,
      t.scope,
      t.readBackQueryId,
      t.owned,
    )(one.id);
    if (outcome !== 'exact')
      throw new RecordImportRefusal('import.targetUnavailable');
    return records[0]!.values;
  }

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
      ...seated(csv, state),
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
    const proposals = byPlace(
      t.part,
      proposeColumns(csv.profile.columns, t.fields),
    );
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
      ...(csv.plan?.asksStyle || file.style
        ? { asksStyle: true as const }
        : {}),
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
      ...(t.coded.length && { coded: t.coded }),
      ...(file.whose ? { whose: file.whose } : {}),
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
            problem: fileProblem(error, rowsAtOnce(t.part)),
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
    const { before, links, storage } = await beforehand(
      view,
      t,
      csv,
      choices,
      file,
    );
    const context = trustedContextForRequestRuntimeView(view);
    const once = (tried?: ReadonlyMap<number, Tried>) =>
      boundedImportAttempt(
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
                storage,
                attempt,
                onEvaluated,
                tried,
              ),
            limitsOf(csv),
          ),
        limitsOf(csv).totalMs,
      );
    const first = await once();
    if (!first.planned)
      return {
        ...first,
        state: {
          ...first.state,
          refused: await tellTaken(
            view,
            t,
            csv,
            choices,
            links,
            first.state.refused,
          ),
        },
      };
    // Every row is tried whole, its record and its step, each in a transaction
    // of its own that is undone: the ledger takes one opening entry in each.
    const tried = new Map<number, Tried>();
    // Two rows that bring the step the same are each good alone. Where the list
    // says when rows are the same, they were compared already.
    const key = t.part.same ? [] : t.part.step!.key;
    const seats = new Map<string, number>();
    for (const one of first.planned) {
      const said = JSON.stringify(
        key.map((column) =>
          cleanWords(
            one.cells[choices.findIndex((f) => f?.fieldId === column)] ?? '',
          )
            .normalize('NFKC')
            .toLowerCase(),
        ),
      );
      const other = key.length ? seats.get(said) : undefined;
      if (other !== undefined) {
        const names = key.map(
          (column) =>
            choices.find((f) => f?.fieldId === column)?.label ?? column,
        );
        tried.set(one.row, {
          reason: `The same ${names.join(' and ')} as row ${String(seatOf(csv, other))}. One of the two is too many.`,
        });
        continue;
      }
      seats.set(said, one.row);
      tried.set(
        one.row,
        await rehearseConfirmedSteps(pool, context, randomUUID(), () =>
          stepRow(view, t, file, choices, one, null),
        ).catch(refusalOf),
      );
    }
    const now = await once(tried);
    const good = first.planned.filter(({ row }) =>
      now.ids.some((id) => id.row === row),
    );
    return {
      ...now,
      planned: good,
      tried,
      state: {
        ...now.state,
        ...followsOf(
          good.map(({ row }) => ({
            row: seatOf(csv, row),
            parts: (tried.get(row) as { parts: readonly StepPart[] }).parts,
          })),
        ),
      },
    };
  }
  /** Why a row is refused; what is no refusal of the row is thrown. */
  const refusalOf = (cause: unknown): Tried => {
    if (cause instanceof RowRefused) return { reason: cause.message };
    if (cause instanceof RecordImportInputError)
      return { reason: rowReason(cause.code, cause.message) };
    if (
      cause instanceof ModuleRuntimeInterpreterError &&
      !cause.providerMetadata
    )
      return { reason: rowReason(cause.code, cause.message) };
    const { sentence } = cause as { sentence?: unknown };
    return typeof sentence === 'string'
      ? { reason: sentence }
      : {
          reason: 'Something changed since you read it. Read it again.',
          cause,
        };
  };

  /** The person's yes to rows a step follows. All of them were just tried once
   * more and are what was read; then each is written with its entry, whole or
   * not at all. The first one that is refused now stops the rest. */
  async function writeRows(
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    choices: readonly (Target['fields'][number] | null)[],
    file: FileImportFile,
    checked: Checked,
  ): Promise<FileImportState> {
    const step = t.part.step!;
    const context = trustedContextForRequestRuntimeView(view);
    const importId = randomUUID();
    const reader = importRecordReader(
      queries,
      view,
      t.scope,
      t.readBackQueryId,
      t.owned,
    );
    const wrote: Planned[] = [];
    let stopped: { row: number; reason: string; cause?: unknown } | undefined;
    for (const one of checked.planned!) {
      try {
        const { agreed } = checked.tried!.get(one.row) as { agreed: string };
        await commitConfirmedSteps(pool, context, randomUUID(), async () => {
          await withRecordWrite(pool, context, (client) =>
            lockType(client, view, t),
          );
          await stepRow(view, t, file, choices, one, agreed);
          await withRecordWrite(pool, context, (client) =>
            client.query(
              'SELECT platform.record_file_import($1,$2,$3,$4,$5,$6,$7,$8,$9)',
              [
                importId,
                t.input.entityId,
                t.owned ? t.input.company : null,
                file.name,
                csv.sha256,
                JSON.stringify([
                  {
                    e: t.input.entityId,
                    r: one.recordId,
                    n: seatOf(csv, one.row),
                  },
                ]),
                importIdOf(t.part),
                step.operationId,
                step.undo,
              ],
            ),
          );
        });
        wrote.push(one);
      } catch (error) {
        const answer = refusalOf(error) as { reason: string; cause?: unknown };
        stopped = { row: seatOf(csv, one.row), ...answer };
        break;
      }
    }
    // Read back what stands there now, also where the last answer was lost.
    let added = 0;
    const there = new Set<number>();
    for (const one of checked.planned!)
      if ((await reader(one.recordId)).outcome === 'exact') {
        added++;
        there.add(one.row);
      }
    const { state } = checked;
    // A fault is no refusal: its answer may have been lost on the way, and the
    // row may still go in. So it is not counted as not in; the page
    // says of a fault what is known.
    const lost =
      stopped?.cause === undefined
        ? undefined
        : checked.planned!.find(
            ({ row }) => seatOf(csv, row) === stopped!.row && !there.has(row),
          )?.row;
    // One form pressed twice at one moment: the other press brought them in, so
    // nothing stopped. That is said only because all of them were just read.
    if (stopped && !wrote.length && there.size === checked.planned!.length)
      return {
        ...companyOf(t),
        stage: 'done',
        before: true,
        added: 0,
        already: state.already.length + there.size,
        leftOut: state.leftOut,
        refused: seated(csv, state).refused,
        ...refusedFile(csv, file, state.refused),
        totals: [],
        ...(await saysNow(view, t)),
      };
    const sums = csv.plan!.amounts.map(({ fieldId, rows }) => {
      const field = t.fields.find((f) => f.fieldId === fieldId)!;
      const sum = (is: boolean) =>
        cellWords(
          field,
          toDecimalString(
            checked
              .planned!.filter(({ row }) => there.has(row) === is)
              .flatMap(({ row }) => rows.get(row)?.value ?? [])
              .reduce(add, ZERO),
          ),
        );
      return {
        label: field.label,
        currency: file.currencies?.[choices.indexOf(field)] ?? null,
        in: sum(true),
        out: sum(false),
      };
    });
    const mine = seated(csv, state);
    return {
      ...companyOf(t),
      stage: 'done',
      added,
      already: state.already.length,
      leftOut: state.leftOut,
      totals: stopped ? [] : state.totals,
      ...(state.typed && !stopped ? { typed: state.typed } : {}),
      refused: mine.refused,
      ...refusedFile(csv, file, state.refused),
      ...(wrote.length ? { importId } : {}),
      ...(stopped
        ? {
            stopped: {
              ...stopped,
              notIn: checked
                .planned!.filter(({ row }) => !there.has(row) && row !== lost)
                .map(({ row }) => seatOf(csv, row)),
              sums,
            },
          }
        : {}),
      ...(await saysNow(view, t)),
    };
  }
  /** The step as its form opens: what follows from it, and how things stand. */
  const opened = async (view: RequestRuntimeView, t: Target) =>
    t.part.step
      ? options.engines.of(t.part.step.kind)?.read(
          view,
          {
            entityId: t.input.entityId,
            company: t.input.company,
            recordId: null,
            rowId: null,
          },
          { operation: t.part.step.operationId },
          { filled: false, search: {} },
        )
      : undefined;
  const standingOf = (reading: Awaited<ReturnType<typeof opened>>) => {
    const says =
      reading?.kind === 'ask'
        ? reading.parts.flatMap((part) =>
            part.kind === 'facts'
              ? part.rows.map(({ label, value }) => {
                  const words = typeof value === 'string' ? value : value.label;
                  return label ? `${label}: ${words}` : words;
                })
              : [],
          )
        : [];
    return says.length ? { says } : {};
  };
  const saysNow = async (view: RequestRuntimeView, t: Target) =>
    standingOf(await opened(view, t));
  const lockType = (client: PoolClient, view: RequestRuntimeView, t: Target) =>
    client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      ['file-import', view.tenantId, view.environmentId, t.input.entityId].join(
        ':',
      ),
    ]);
  /** What is read before the timed transaction. */
  async function beforehand(
    view: RequestRuntimeView,
    t: Target,
    csv: FileRead,
    choices: readonly (Target['fields'][number] | null)[],
    file: FileImportFile,
  ) {
    return {
      before: t.part.same
        ? { already: [], ids: [] }
        : await addedBefore(view, t, csv),
      links: await linksOf(view, t, csv, choices, file),
      storage: t.part.same
        ? await options.storage(view.release.releaseId)
        : null,
    };
  }

  /** One row: its record through the type's own create, then the step, in the
   * one transaction of the caller. With `agreed` it is the person's yes to
   * exactly that; without, it is only tried. */
  async function stepRow(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    choices: readonly (Target['fields'][number] | null)[],
    one: Planned,
    agreed: string | null,
  ): Promise<Extract<Tried, { values: unknown }>> {
    const step = t.part.step!;
    const engine = options.engines.of(step.kind);
    if (!engine) throw new RowRefused('This step is not available here.');
    const { company } = t.input;
    const said = saidCurrencies(t, choices, file);
    const cellOf = (column: string) =>
      one.cells[choices.findIndex((f) => f?.fieldId === column)] ?? '';
    const answers = Object.fromEntries(
      step.asks.map((ask) => [ask.name, cleanWords(cellOf(ask.column))]),
    );
    const filled = Object.fromEntries(
      step.asks.flatMap((ask) =>
        ask.fills.map((field) => [field, answers[ask.name]!]),
      ),
    );
    const mode = agreed === null ? 'try' : 'yes';
    const keyOfPart = (part: string) =>
      derivedUuid(['northstar.file-import.step/v1', one.recordId, mode, part]);
    const create = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(({ operationId }) => operationId === t.operationId)!;
    const system =
      'inputContract' in create ? create.inputContract?.systemInput : undefined;
    const made = await withConfirmedStepRequest(
      view,
      keyOfPart('create request'),
      (child) =>
        operations.invoke(
          child,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: t.operationId,
            input: {
              recordId: one.recordId,
              values: {
                ...importRecordValues(
                  choices.map((field) => field?.scalar ?? null),
                  one.cells,
                  one.row,
                  company,
                ),
                ...said,
                ...filled,
              },
              relations: one.links,
              ...(system ? { [system.argumentKey]: company } : {}),
            },
            confirmationGrant: null,
            idempotencyKey: keyOfPart('create'),
          },
          mediation.issueInvocation(child, 'IMPORT', t.owned ? company : null),
        ),
    );
    if (made.outcome !== 'succeeded' || !made.readBack)
      throw new RowRefused('The record could not be made.');
    const revision = String(made.readBack.revision);
    const money = step.asks.find((ask) => ask.currencyFieldId);
    const currency = money
      ? currencyStored(
          t,
          money.currencyFieldId!,
          said[money.currencyFieldId!] ?? cellOf(money.currencyFieldId!),
        )
      : '';
    const thing = {
      entityId: t.input.entityId,
      company,
      recordId: one.recordId,
      rowId: null,
    };
    const { parts, now } = await withConfirmedStepRequest(
      view,
      keyOfPart('step request'),
      async (child) => {
        const all = {
          ...answers,
          operation: step.operationId,
          revision,
          currency,
        };
        if (!(await engine.may(child, thing, all)))
          throw new RowRefused('You do not have the right to do this here.');
        const reading = await engine.read(child, thing, all, {
          filled: true,
          search: {},
        });
        if (reading.kind !== 'review')
          throw new RowRefused(
            reading.kind === 'nothing'
              ? reading.says
              : reading.kind === 'onward'
                ? reading.says
                : reading.kind === 'refused'
                  ? (reading.sentence ?? 'This step cannot be done here.')
                  : (reading.kind === 'ask' && reading.problem) ||
                    'This step asks for more.',
          );
        const hash = (value: unknown) =>
          createHash('sha256')
            .update(canonicalize(value as never))
            .digest('hex');
        const read = hash(reading.agreed);
        const done = await reading.run({
          requestKey: keyOfPart('step'),
          proof: null,
          carry: null,
          stillAgreed: (again) => hash(again) === (agreed ?? read),
        });
        if (done.kind === 'refused')
          throw new RowRefused(
            done.sentence ?? 'This step cannot be done here.',
          );
        return { parts: reading.parts, now: read };
      },
    );
    const back = await importRecordReader(
      queries,
      view,
      t.scope,
      t.readBackQueryId,
      t.owned,
    )(one.recordId);
    if (back.outcome !== 'exact')
      throw new RecordImportRefusal('import.targetUnavailable');
    const { values } = back.records[0]!;
    return {
      parts,
      agreed: now,
      // What a row brings for the step is compared where the record keeps it.
      values: {
        ...values,
        ...Object.fromEntries(
          step.asks.flatMap((ask) =>
            ask.keptIn ? [[ask.column, values[ask.keptIn]]] : [],
          ),
        ),
      },
    };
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
    offers: async (view, input) => {
      const found = creating(view, input);
      if (!found) return false;
      const { step } = found.part;
      // Without a step it reads nothing: the list offers New to who may create.
      return (
        !step ||
        (await operations.previewTaskEligibility(
          view,
          [found.create.operationId, step.operationId],
          found.contract.systemInput ? input.company : null,
        )) === 'eligible'
      );
    },
    async open(view, input) {
      const t = await target(view, input);
      const { step } = t.part;
      const reading = await opened(view, t);
      if (step && (!reading || reading.kind === 'refused'))
        throw new FileImportUnavailable();
      return {
        ...companyOf(t),
        start: {
          ...startOf(t),
          ...standingOf(reading),
          ...(reading?.kind === 'nothing' && { closed: reading.says }),
          ...(reading?.kind === 'ask' && {
            follows: reading.parts.flatMap((part) =>
              part.kind === 'follows' ? part.sentences.map(plainSentence) : [],
            ),
          }),
        },
      };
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
        ? (saidProblem(csv, choices, file, t) ?? kindsProblem(t, file))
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
        saidProblem(csv, choices, file, t) ||
        kindsProblem(t, file) ||
        !/^[a-f0-9]{64}$/u.test(supplied)
      )
        throw new FileImportUnavailable();
      if (t.part.step) {
        let now: Checked;
        try {
          now = await rehearse(view, t, csv, choices, file);
        } catch (error) {
          return matching(t, csv, file, jobProblem(error));
        }
        // The same form sent twice: the first press brought them in.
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
            refused: seated(csv, now.state).refused,
            ...refusedFile(csv, file, now.state.refused),
            totals: [],
            ...(await saysNow(view, t)),
          };
        if (
          !now.terms ||
          !timingSafeEqual(
            Buffer.from(supplied, 'hex'),
            token(view, t, now.terms),
          )
        )
          return { ...shownState(view, t, csv, file, now), changed: true };
        return writeRows(view, t, csv, choices, file, now);
      }
      const attempt = randomUUID();
      let committed: Checked;
      let looked: Links = () => undefined;
      try {
        const { before, links, storage } = await beforehand(
          view,
          t,
          csv,
          choices,
          file,
        );
        looked = links;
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
                  storage,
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
                  'SELECT platform.record_file_import($1,$2,$3,$4,$5,$6,$7,$8,$9)',
                  [
                    attempt,
                    t.input.entityId,
                    t.owned ? t.input.company : null,
                    file.name,
                    csv.sha256,
                    JSON.stringify(
                      now.ids.flatMap(({ id, row, before: w }) => [
                        {
                          e: t.input.entityId,
                          r: id,
                          n: seatOf(csv, row),
                          ...(w !== undefined && { w }),
                        },
                        ...(file.kinds ?? []).map((kind) => ({
                          e: t.part.companion!.entityId,
                          r: kindRecordId(id, kind),
                          n: row,
                        })),
                      ]),
                    ),
                    importIdOf(t.part),
                    null,
                    null,
                  ],
                );
                return now;
              },
              limitsOf(csv),
            ),
          limitsOf(csv).totalMs,
        );
      } catch (error) {
        try {
          const now = await rehearse(view, t, csv, choices, file);
          // A double click's second press: the first one added them.
          if (
            !now.state.toAdd &&
            !now.state.replaces?.length &&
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
              refused: seated(csv, now.state).refused,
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
      const { already, leftOut, totals, filled, typed, replaces } =
        committed.state;
      const refused = await tellTaken(
        view,
        t,
        csv,
        choices,
        looked,
        committed.state.refused,
      );
      const done = {
        ...companyOf(t),
        stage: 'done' as const,
        already: already.length,
        leftOut,
        totals,
        ...(filled ? { filled } : {}),
        ...(typed ? { typed } : {}),
        ...(replaces ? { replaced: replaces.length } : {}),
        refused: seated(csv, { ...committed.state, refused }).refused,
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
        for (const { id, before } of committed.ids)
          if (before === undefined && (await reader(id)).outcome === 'exact')
            added++;
        return { ...done, added };
      } catch {
        // They are committed: a failed count never reads as a refusal.
        return { ...done, added: committed.state.toAdd, uncounted: true };
      }
    },
    ...returns,
    ...(options.field ? { field: options.field } : {}),
  };
}

/** Pages of names one search is read through before it says it cannot tell. */
const NAME_PAGES = 20;
class ConfirmedCheckChanged extends Error {}
/** The step of a row says no, in its engine's words. */
class RowRefused extends Error {}
const NOTHING_CHECKED: Checked = {
  terms: null,
  ids: [],
  state: {
    stage: 'check',
    toAdd: 0,
    already: [],
    leftOut: [],
    refused: [],
    stops: [],
    ignored: [],
    totals: [],
    repeated: [],
  },
};

/** A record that is there and what a row changes on it. */
interface Replacing {
  readonly row: number;
  readonly id: string;
  readonly revision: number;
  readonly name: string;
  readonly changes: FileImportReplaced['changes'];
  readonly patch: Readonly<Record<string, ImmutableJsonValue>>;
  /** What stood there, kept with the import. */
  readonly before: readonly StoodBefore[];
}

function startOf(t: Target): FileImportStart {
  const { part, fields } = t;
  const label = (column: string) =>
    fields.find((f) => f.fieldId === column)?.label ?? column;
  return {
    ...(part.title && { title: part.title }),
    ...(part.button && { button: part.button }),
    ...(part.columns && { columns: part.columns.map((one) => one.label) }),
    known: fields.flatMap((f) => [
      f.label,
      ...(f.formLabel ? [f.formLabel] : []),
    ]),
    money: fields
      .filter(asksCurrency)
      .map((f) => ({ column: f.fieldId, label: f.label })),
    totals: (part.totals ?? []).map(({ column, must }) => ({
      column,
      label: label(column),
      must: must === true,
    })),
    ...(part.step && { step: true as const }),
    ...(part.across && { across: label(part.across) }),
    ...(part.same && {
      same: { columns: part.same.columns.map(label), then: part.same.then },
    }),
    most: rowsAtOnce(part),
  };
}

const rowsAtOnce = (part: ServedFileImport): number =>
  part.step
    ? FILE_IMPORT_LIMITS.stepRecords
    : part.same
      ? FILE_IMPORT_LIMITS.keyedRecords
      : FILE_IMPORT_LIMITS.records;
/** What the steps of all rows say together: sums for each currency, every
 * sentence once, and the entries a person reads, by their row. */
function followsOf(
  rows: readonly {
    readonly row: number;
    readonly parts: readonly StepPart[];
  }[],
): Pick<Extract<FileImportState, { stage: 'check' }>, 'follows' | 'entries'> {
  const sums = new Map<string, ExactDecimal>();
  const sentences = new Set<string>();
  const entries: {
    row: number;
    title: string;
    columns: string[];
    rows: string[][];
  }[] = [];
  for (const { row, parts } of rows)
    for (const part of parts)
      if (part.kind === 'totals')
        for (const { label, amount, currency } of part.rows) {
          const key = JSON.stringify([label, currency]);
          sums.set(
            key,
            add(sums.get(key) ?? ZERO, parseStoredNumber(amount) ?? ZERO),
          );
        }
      else if (part.kind === 'follows')
        for (const one of part.sentences) sentences.add(plainSentence(one));
      else if (part.kind === 'table')
        entries.push({
          row,
          title: part.title ?? '',
          columns: part.columns.map(({ label }) => label),
          rows: part.rows.map((cells) =>
            cells.map((cell) => (typeof cell === 'string' ? cell : cell.label)),
          ),
        });
  const follows = [
    ...[...sums].map(([key, sum]) => {
      const [label, currency] = JSON.parse(key) as [string, string];
      return `${label}: ${currency} ${cellWords({ kind: 'moneyFieldType', currency } as never, toDecimalString(sum))}.`;
    }),
    ...sentences,
  ];
  return {
    ...(follows.length ? { follows } : {}),
    ...(entries.length ? { entries } : {}),
  };
}
/** A hundred rows took four seconds here: three hundred get three times as
 * long. One statement waits no longer. */
const limitsOf = (csv: FileRead) => ({
  ...FILE_IMPORT_ATTEMPT_LIMITS,
  totalMs:
    FILE_IMPORT_ATTEMPT_LIMITS.totalMs *
    Math.max(1, Math.ceil(csv.rows.length / FILE_IMPORT_LIMITS.records)),
});

/** Headings a company did not name, where the list has exactly its columns:
 * each is offered the field of its place, for the person to read and change. */
function byPlace(
  part: ServedFileImport,
  proposals: ColumnProposal[],
): ColumnProposal[] {
  const { columns } = part;
  if (columns?.length !== proposals.length) return proposals;
  const matched = new Set(
    proposals.flatMap((one) => (one.kind === 'field' ? [one.fieldId] : [])),
  );
  return proposals.map((one, at) => {
    const fieldId = columns[at]!.column;
    return one.kind === 'field' ||
      (one.kind === 'none' && one.reason === 'secret') ||
      matched.has(fieldId)
      ? one
      : { kind: 'field', fieldId, by: 'place' };
  });
}

/** One column for each month or choice: the heading names its value. */
function acrossOf(t: Target) {
  const field = t.fields.find((f) => f.fieldId === t.part.across);
  const value = t.fields.find((f) => NUMERIC_KINDS.has(f.kind));
  return field && value
    ? {
        across: {
          label: field.label,
          value: value.label,
          ...(field.month
            ? { month: true as const }
            : { choices: field.options?.map(({ label }) => label) ?? [] }),
        },
      }
    : {};
}

/** The line of the person's own list a row came from. */
const seatOf = (csv: FileRead, row: number): number =>
  csv.origins?.[row - 2]?.row ?? row;
/** The rows as the person counts them, where one line is several of them. */
function seated<S extends Extract<FileImportState, { stage: 'check' }>>(
  csv: FileRead,
  state: S,
): S {
  if (!csv.origins) return state;
  const heading = (row: number, header: string | null) =>
    [csv.origins![row - 2]?.heading, header].filter(Boolean).join(', ');
  return {
    ...state,
    already: state.already.map((row) => seatOf(csv, row)),
    refused: state.refused.map((one) => ({
      ...one,
      row: seatOf(csv, one.row),
      header: heading(one.row, one.header),
    })),
    ...(state.replaces && {
      replaces: state.replaces.map((one) => ({
        ...one,
        row: seatOf(csv, one.row),
      })),
    }),
    ...(state.read && {
      read: {
        ...state.read,
        rows: state.read.rows.map((one) => ({
          ...one,
          row: seatOf(csv, one.row),
        })),
      },
    }),
  };
}

/** A value as a person reads it: money and quantities with their thousands. */
function cellWords(field: ImportField, cell: string): string {
  if (cell === '') return '';
  if (NUMERIC_KINDS.has(field.kind)) {
    const value = parseStoredNumber(cell);
    if (!value) return cell;
    const plain = toDecimalString(normalize(value));
    const [whole, part = ''] = plain.split('.') as [string, string?];
    const cents = field.currency !== undefined ? part.padEnd(2, '0') : part;
    const grouped = whole.replace(/\B(?=(?:\d{3})+$)/gu, ',');
    return cents ? `${grouped}.${cents}` : grouped;
  }
  if (field.month) return cell.slice(0, 7);
  if (field.kind === 'booleanFieldType') return cell === 'true' ? 'Yes' : 'No';
  return (
    field.options?.find(({ optionId }) => optionId === cell)?.label ?? cell
  );
}
function sameValue(field: ImportField, now: unknown, cell: string): boolean {
  if (now === null || now === undefined) return cell === '';
  const text = typeof now === 'string' ? now : String(now as number | boolean);
  if (NUMERIC_KINDS.has(field.kind)) {
    const [a, b] = [parseStoredNumber(text), parseStoredNumber(cell)];
    return a !== null && b !== null && equal(a, b);
  }
  return field.month
    ? text.slice(0, 7) === cell.slice(0, 7)
    : text.trim() === cell.trim();
}

/** The currency a person said of the amounts goes onto each record, where no
 * column of the list names it. */
function saidCurrencies(
  t: Target,
  choices: readonly (ImportField | null)[],
  file: FileImportFile,
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    t.currencies.flatMap((currency) => {
      if (choices.some((one) => one?.fieldId === currency.fieldId)) return [];
      const at = choices.findIndex(
        (one) => one?.currencyFieldId === currency.fieldId,
      );
      const code = file.currencies?.[at];
      if (!code) return [];
      const option = currency.options?.find(({ label }) =>
        currenciesNamed(label).has(code),
      );
      return [[currency.fieldId, option?.optionId ?? code]];
    }),
  );
}

/** What a person typed as the total of their list, against every row of it:
 * those that are there already and those that are refused count too. */
function typedTotals(
  t: Target,
  csv: FileRead,
  choices: readonly (ImportField | null)[],
  file: FileImportFile,
) {
  const stops: string[] = [];
  const typed: {
    fieldId: string;
    field: ImportField;
    label: string;
    currency: string | null;
    typed: string;
  }[] = [];
  const { read, amounts } = csv.plan!;
  const lines = new Set([
    ...read.rows.map(({ row }) => row),
    ...read.refused.map(({ row }) => row),
  ]);
  for (const { column } of t.part.totals ?? []) {
    const text = (file.typed?.[column] ?? '').trim();
    const at = choices.findIndex((field) => field?.fieldId === column);
    if (!text || at < 0) continue;
    const label = choices[at]!.label;
    const profile = csv.profile.columns[at];
    const style =
      profile && !profile.secret && profile.numberStyle !== 'ambiguous'
        ? profile.numberStyle
        : (file.style ?? null);
    const said = typedNumber(text, style);
    if (said === null || said === 'ambiguous') {
      stops.push(
        `The total of ${label} “${text}” cannot be read one way. Write it without separators, for example 1500.00.`,
      );
      continue;
    }
    const cells = amounts.find(({ fieldId }) => fieldId === column)?.rows;
    const unread = [...lines].find((row) => !cells?.get(row));
    if (unread !== undefined) {
      stops.push(
        `Row ${String(seatOf(csv, unread))} has no ${label} that can be read, so the rows cannot be compared with the total. Nothing is saved.`,
      );
      continue;
    }
    const sum = [...lines]
      .map((row) => cells!.get(row)!.value)
      .reduce(add, ZERO);
    const currency = file.currencies?.[at] ?? null;
    const money = (value: ExactDecimal) =>
      cellWords(choices[at]!, toDecimalString(value)) +
      (currency ? ` ${currency}` : '');
    if (equal(sum, said)) {
      typed.push({
        fieldId: column,
        field: choices[at]!,
        label,
        currency,
        typed: cellWords(choices[at]!, toDecimalString(said)),
      });
      continue;
    }
    const gap = add(said, negated(sum));
    stops.push(
      `The rows add up to ${money(sum)}, and the total you typed is ${money(said)}: ${money(gap.units < 0n ? negated(gap) : gap)} is ${gap.units < 0n ? 'too much' : 'missing'}. Nothing is saved.`,
    );
  }
  return { stops, typed };
}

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

/** Links to what a partner has codes for, where a row can name the partner. */
const codedLinks = (
  view: RequestRuntimeView,
  fields: readonly ImportField[],
): readonly string[] => {
  const to = new Set(fields.map(({ linkTo }) => linkTo));
  const things = new Set(
    pinnedPartnerCodes(view.projections.surface.payload).flatMap(
      ({ partner, thing }) =>
        to.has(partner.entityId) ? [thing.entityId] : [],
    ),
  );
  return fields.flatMap(({ fieldId, linkTo }) =>
    linkTo && things.has(linkTo) ? [fieldId] : [],
  );
};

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
  t: Target,
): string | undefined {
  const label = (column: string) =>
    `“${t.fields.find((f) => f.fieldId === column)?.label ?? column}”`;
  const chosen = new Set(choices.map((field) => field?.fieldId));
  const without = (t.part.same?.columns ?? []).filter(
    (column) => !chosen.has(column),
  );
  if (without.length)
    return `Match a column to ${without.map(label).join(' and ')}: by ${without.length === 1 ? 'it' : 'them'} a row is known again.`;
  const untold = (t.part.totals ?? []).filter(
    ({ column, must }) => must && !(file.typed?.[column] ?? '').trim(),
  );
  if (untold.length)
    return `Type the total of ${untold.map(({ column }) => label(column)).join(' and ')} as your list has it. Nothing is saved unless the rows add up to it.`;
  // A total that was typed is compared, or nothing goes on.
  const uncounted = (t.part.totals ?? []).filter(
    ({ column }) => (file.typed?.[column] ?? '').trim() && !chosen.has(column),
  );
  if (uncounted.length)
    return `You typed the total of ${uncounted.map(({ column }) => label(column)).join(' and ')}, and no column goes to ${uncounted.length === 1 ? 'it' : 'them'}, so the rows cannot be compared with it. Match the column${uncounted.some(({ must }) => must) ? '' : ', or leave the total empty'}. Nothing is saved.`;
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

function fileProblem(error: RecordImportInputError, most: number): string {
  const at = error.row > 0 ? ` (row ${String(error.row + 1)})` : '';
  switch (error.code) {
    case 'import.fileTooLarge':
      return 'The file is larger than 256 KB. Split it and import each part.';
    case 'import.tooManyRecords':
      return `The file has more than ${String(most)} rows. Split it and import each part; a row already added is not added again.`;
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
