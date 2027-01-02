/**
 * EXCEL-IN-1: "Records from a file" as a job of the one engine (`bulk-jobs.ts`),
 * for a file of any number of rows.
 *
 * Two jobs. The first holds the file as it was read, every sheet, cell by cell;
 * it is never begun. When the person has said where the columns go, the second
 * is made of it: one record for each row, or for the rows that belong together.
 * Each is checked by the type's own create or edit in a transaction that is
 * undone, fifty at a time; then all of it is shown, and one yes begins it. What
 * is written comes in with its mark and with the word of which row it was, in
 * one transaction of up to fifty, so nothing is made twice and nothing is lost.
 *
 * Nothing here knows a record type, and nobody gets a right by it: every record
 * is made, changed, brought back and archived by its type's own operations, as
 * the person whose job it is.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { canonicalize } from '@north-star/canonical-model';
import { repeatDayWords } from '../../canonical-model/src/monthly-books.js';
import { givenBackLine } from '../../runtime/src/report-csv-cell.js';
import { detectSpreadsheet } from '@north-star/runtime/file-table';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  add,
  equal,
  toDecimalString,
  typedNumber,
  ZERO,
  type ExactDecimal,
} from '../../runtime/src/import-profile/plan.js';
import { parseStoredNumber } from '../../runtime/src/import-profile/exact-decimal.js';
import type {
  ColumnAsk,
  KeptRow,
  KeptSheet,
} from '../../runtime/src/import-profile/sheet-table.js';
import {
  FileImportUnavailable,
  type FileImportFile,
  type FileImportGivenBack,
  type FileImportState,
  type FileImportTarget,
  type FileJobPress,
  type FileJobReview,
  type FileJobSummary,
  type FileKept,
  type FileSheetsChosen,
  type FileTells,
  type FileWordAsk,
  type RecordFileImportGateway,
} from '../../runtime/src/record-file-import.js';
import { RecordImportRefusal } from '../../runtime/src/record-import.js';
import {
  doubtWords,
  FollowRefused,
  thereWords,
  type GivenRecord,
  type RecordWithLinesFollow,
  type RecordWithLinesGateway,
  type RecordWithLinesRequest,
} from '../../runtime/src/record-with-lines.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { booksRefused } from './books-refused.js';
import {
  connectionLost,
  type BulkDoer,
  type BulkGathered,
  type BulkJob,
  type BulkJobs,
  type BulkMark,
  type BulkTaken,
} from './bulk-jobs.js';
import { fileLists, type FileLists } from './file-import-lists.js';
import {
  archiveMade,
  archiveOf,
  HAPPENED,
  NamedMeanwhile,
  sinceWords,
  typeLabel,
  usesOf,
} from './file-import-return.js';
import {
  archivedByHand,
  archivedWords,
  besideEarlier,
  inWithAnotherDay,
  recordsOfContent,
  wentBack,
  type RowStands,
} from './file-row-records.js';
import {
  fileRowContent,
  FILE_ROWS_LIMITS,
  FileRowsBusy,
  FileRowsRefusal,
  openedFile,
  openFileRows,
  planFileRows,
  plannedFile,
  type PlanHead,
  type PlannedRecord,
  type PlanRequest,
} from './file-rows.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { linkNamed, partnerColumns } from './named-link.js';
import { pinnedPartnerCodes } from '../../canonical-model/src/partner-codes.js';
import { rowStepNow } from './file-import-part.js';
import { recordNamed } from './record-by-name.js';
import { takenSavepoint } from './taken-limits.js';
import type { StepEngineKind } from '../../canonical-model/src/step-catalog.js';
import {
  plainSentence,
  type StepEngines,
  type StepPart,
  type StepRefused,
  type StepStood,
} from './step-engines.js';
import type {
  Linked,
  Replacing,
  RowsOfFile,
  Target,
} from './record-file-import.js';
import {
  readRecordLabels,
  recordLabel,
  recordLabelFields,
  UNTITLED_RECORD,
} from './record-labels.js';
import { lockForMerge } from './record-merge-lock.js';
import { lineIdsOf } from './record-with-lines.js';
import {
  commitConfirmedSteps,
  recordWriterRequestKey,
  rehearseConfirmedSteps,
  rehearseRecordWrites,
  triedInRehearsal,
  withConfirmedStepRequest,
  withRecordRead,
  withRecordWrite,
  withRecordWriterChildRequest,
  rowPastOthers,
  type RecordWriterMode,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import {
  cleanWords,
  foldedKey,
  idsWithAmount,
  recordsOfKeys,
  takenIds,
} from './row-matches.js';
import { WRITE_FENCE_REFUSAL_CODE } from './write-fence.js';
import { placeOfTotal } from './two-sided-amount.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';

type Json = ImmutableJsonValue;

/** What the first job says of its file, and the second of the way it is read. */
export interface FileOfJob {
  readonly entityId: string;
  readonly page: string;
  readonly name: string;
  readonly sha256: string;
  /** What the page said of the fields: labels, choices, currencies. It is no
   * authority: every turn joins it to the release anew. */
  readonly target: FileImportTarget;
  // ---- The first job: the file as it stands.
  readonly sheets?: readonly (KeptSheet & {
    /** Its first record in the job. */
    readonly from: number;
  })[];
  readonly hiddenSheets?: number;
  // ---- The second.
  /** Records, all of which are there before anything is checked. */
  readonly count?: number;
  readonly headers?: readonly string[];
  readonly choices?: readonly (string | null)[];
  readonly currencies?: readonly (string | null)[];
  /** PARTNER-CODES-1: whose numbers a column of links holds, as was said. */
  readonly whose?: NonNullable<FileImportFile['whose']>;
  readonly kinds?: readonly string[];
  /** What was said before there was this file: only held against it. */
  readonly told?: FileImportFile['told'];
  /** The type of the role beside each record. */
  readonly kindType?: string;
  /** The day a person named for what stayed because its month was closed. */
  readonly undoDay?: string;
  /** What runs on each record it makes, and what undoes that. */
  readonly step?: {
    readonly run: string;
    readonly undo: string | null;
    /** Which one, where its operation has several. */
    readonly kind?: string;
    /** It makes no record. */
    readonly act?: true;
    /** One stands on the other (`RowStep.inOrder`). */
    readonly inOrder?: true;
  };
  /** Its pieces come in one after another: the records are numbered, as the file
   * has them, or are one company's, whose row every create holds until its end.
   * Two pieces would only wait for each other, and people for both. */
  readonly ordered?: true;
  readonly notes?: readonly string[];
  readonly leftOut?: PlanHead['leftOut'];
  readonly leftOutCount?: number;
  /** Totals that a person typed and that every row together has. */
  readonly typed?: readonly {
    readonly label: string;
    readonly total: string;
    readonly currency: string | null;
  }[];
}
interface RowOfJob {
  readonly n: number;
  /** The heading it came from, where one line was several rows. */
  readonly h?: string;
  /** As it stands in the file. */
  readonly w: readonly string[];
  /** Where the field reads it otherwise. */
  readonly c?: Readonly<Record<string, string>>;
}
type Kind = 'waits' | 'new' | 'change' | 'same' | 'wrong';
interface RecordOfJob extends Partial<RowOfJob> {
  readonly k: Kind;
  readonly n: number;
  /** A record with lines: how often it came in before and was undone. */
  readonly b?: number;
  /** Which of the rows that are the same in every cell it is, from the second. */
  readonly o?: number;
  /** An import brought it in before, and was taken back. */
  readonly r?: true;
  /** Taken back: it goes on the later day a person named (`bulk_job_undo`). */
  readonly late?: true;
  /** One record of several rows, which are its lines. */
  readonly rows?: readonly RowOfJob[];
  /** Its key, where rows belong to one record by it. */
  readonly key?: string;
  /** The records its links lead to. */
  readonly l?: Linked;
  /** Of them, those that are made with it: the link, and the name. */
  readonly m?: Readonly<Record<string, string>>;
  /** What the yes was given to, of a record with lines. */
  readonly kept?: string;
  /** The mark of what follows on it, and what that adds up to: words, amount,
   * currency. */
  readonly after?: string;
  readonly t?: readonly (readonly [string, string, string])[];
  /** What it books: amount, currency. */
  readonly a?: readonly [string, string];
  /** What its step said of it when it read the whole list. */
  readonly whole?: Readonly<Record<string, string>>;
  /** What an act on the company was told by its row. */
  readonly act?: Readonly<Record<string, string>>;
  /** What the step tells of it, where that is more than sums. */
  readonly tells?: FileTells;
  /** Names of accounts and the like that a line has and nobody knows. */
  readonly miss?: readonly string[];
  /** Amounts of the record that the file does not say. */
  readonly f?: Readonly<Record<string, string>>;
  /** Where the design of the company works a given value out otherwise. */
  readonly d?: readonly string[];
  /** What a row changes: field, value. */
  readonly p?: Readonly<Record<string, Json>>;
  /** The same in words: field, before, after. */
  readonly s?: readonly (readonly [string, string, string])[];
}
const fileOf = (job: Pick<BulkJob, 'description'>): FileOfJob => {
  const { file } = job.description;
  if (!file) throw new FileImportUnavailable();
  return file as unknown as FileOfJob;
};
const recordOf = (one: { readonly after: unknown }): RecordOfJob =>
  one.after as RecordOfJob;
const stored = (one: RecordOfJob) =>
  one as unknown as Readonly<Record<string, Json>>;
/** The rows of one record: its lines, or the one it is. */
const rowsOf = (record: RecordOfJob): readonly RowOfJob[] =>
  record.rows ?? [record as RowOfJob];
const cellsOf = ({ w, c }: Pick<RowOfJob, 'w' | 'c'>): readonly string[] =>
  w.map((word, at) => c?.[at] ?? word);

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
/** Rows in one transaction, when they are checked and when they are written. */
const PIECE = 50;
/** So many milliseconds a piece that is written looks for missing names. */
const NAMING = 500;
/** Records in one transaction when they are taken back: each asks every table
 * that could name it. */
const PIECE_BACK = 20;
const PIECE_BACK_WITH_LINES = 4;
/** Pieces that are checked beside each other. Nothing of them stands, so they
 * hold little; the engine writes two beside each other. */
const BESIDE = 3;
const PAGE = 500;
/** The page of a file that nobody has said yet where it goes. */
const ANYWHERE = '';
/** Rows a page looks at to propose where the columns go. */
const LOOKED_AT = 200;
/** Wrong rows that a page lists; the file of them has all. */
const LISTED = 200;
/** After so many rounds a row that is held up is told as such. */
const HELD_UP_TIMES = 5;
const LIMITS = {
  statementMs: 10_000,
  lockMs: 2_000,
  totalMs: 60_000,
} as const;

/** The application or the rights moved while a piece was under way: nothing of
 * it stands, and it is done again as things are then. */
class Moved extends Error {
  readonly code = WRITE_FENCE_REFUSAL_CODE;
}

/** The parts of the import that are the same for one row and for a million. */
export interface FileJobParts {
  readonly pool: Pool;
  readonly operations: SemanticOperationGateway;
  readonly queries: SemanticQueryGateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly jobs: BulkJobs;
  readonly withLines: RecordWithLinesGateway;
  /** The engine halves of the step catalogue, by kind. */
  readonly engines: StepEngines;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
  readonly target: (
    view: RequestRuntimeView,
    input: FileImportTarget,
  ) => Promise<Target>;
  readonly rows: RowsOfFile;
}

export function fileImportJobs(parts: FileJobParts): {
  readonly doer: BulkDoer;
  readonly lists: FileLists;
  readonly open: (
    view: RequestRuntimeView,
    t: Target,
    file: { readonly bytes: Uint8Array; readonly name: string },
  ) => Promise<string | { readonly problem: string }>;
  readonly columns: (
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
  ) => Promise<FileImportState>;
  readonly plan: (
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
  ) => Promise<FileImportState>;
  readonly look: (
    view: RequestRuntimeView,
    input: FileImportTarget,
    jobId: string,
    milliseconds: number,
  ) => Promise<FileImportState>;
  readonly press: (
    view: RequestRuntimeView,
    input: FileImportTarget,
    jobId: string,
    press: FileJobPress,
    key: string,
    milliseconds: number,
    day?: string,
  ) => Promise<FileImportState>;
  readonly mine: (
    view: RequestRuntimeView,
    input: FileImportTarget,
  ) => Promise<readonly FileJobSummary[]>;
  readonly isMine: (
    view: RequestRuntimeView,
    input: FileImportTarget,
    jobId: string,
  ) => Promise<boolean>;
} & Pick<
  NonNullable<RecordFileImportGateway['jobs']>,
  'keep' | 'kept' | 'held' | 'read'
> {
  const { pool, operations, queries, mediation, jobs, withLines, rows } = parts;
  const context = trustedContextForRequestRuntimeView;

  // ---- What a turn rests on --------------------------------------------------

  /** Each view asks once: it is one request's, or one turn's of the worker. */
  const targets = new WeakMap<
    RequestRuntimeView,
    Map<string, Promise<Target>>
  >();
  const targetOf = (
    view: RequestRuntimeView,
    job: Pick<BulkJob, 'description' | 'companyId'>,
  ): Promise<Target> => {
    const { target } = fileOf(job);
    const input = { ...target, company: job.companyId };
    const own = targets.get(view) ?? new Map<string, Promise<Target>>();
    targets.set(view, own);
    const key = `${job.companyId} ${input.entityId} ${input.page ?? ''}`;
    let found = own.get(key);
    if (!found) {
      found = parts.target(view, input);
      // A refusal is asked again; nobody waits for this promise alone.
      found.catch(() => own.delete(key));
      own.set(key, found);
    }
    return found;
  };
  /** The right to read a type, as its own ordinary read asks for it. */
  const readRightOf = (view: RequestRuntimeView, entityId: string) =>
    (
      recordReadQuery(
        {
          operations: rowsIn(view.projections.operation.payload, 'operations'),
          queries: rowsIn(view.projections.query.payload, 'queries'),
        },
        entityId,
      ) as { readonly permissionId?: string } | undefined
    )?.permissionId ?? null;
  const operationOf = (
    view: RequestRuntimeView,
    kind: string,
    entityId: string,
  ) => {
    const all = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).filter(
      (one) =>
        one.effect.kind === kind &&
        one.lifecycle === 'active' &&
        (one.effect as { entity?: { targetId?: string } }).entity?.targetId ===
          entityId,
    );
    return all.length === 1 ? all[0] : undefined;
  };
  const digest = (value: unknown) =>
    createHash('sha256')
      .update(canonicalize(value as never))
      .digest('hex');
  const storageFor = async (view: RequestRuntimeView) => {
    const storage = await parts.storage(view.release.releaseId);
    if (!storage) throw new RecordImportRefusal('import.targetUnavailable');
    return storage;
  };
  const may = async (
    view: RequestRuntimeView,
    t: Pick<Target, 'owned' | 'input'>,
    operationIds: readonly string[],
  ) =>
    (await operations.previewTaskEligibility(
      view,
      [...operationIds],
      t.owned ? t.input.company : null,
    )) === 'eligible';

  /** Taking back rests on other operations than bringing in. */
  async function contract(
    view: RequestRuntimeView,
    job: Pick<BulkJob, 'description' | 'companyId' | 'undoOf'>,
  ): Promise<string | null> {
    const { target, step } = fileOf(job);
    if (job.undoOf && step) {
      const undo =
        step.undo === null
          ? undefined
          : parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find(
              (one) =>
                one.operationId === step.undo && one.lifecycle === 'active',
            );
      return undo &&
        (await may(
          view,
          { owned: true, input: { ...target, company: job.companyId } },
          [undo.operationId],
        ))
        ? digest([undo, step.run])
        : null;
    }
    if (job.undoOf) {
      const archive = archiveOf(view, target.entityId);
      const edit = operationOf(view, 'updateRecordEffect', target.entityId);
      const owned = Boolean(
        operationOf(view, 'createRecordEffect', target.entityId)?.inputContract
          ?.systemInput,
      );
      return archive &&
        (await may(
          view,
          { owned, input: { ...target, company: job.companyId } },
          [archive.operationId],
        ))
        ? digest([archive, edit ?? null])
        : null;
    }
    let t: Target;
    try {
      t = await targetOf(view, job);
    } catch (error) {
      if (error instanceof FileImportUnavailable) return null;
      throw error;
    }
    return digest([
      t.part,
      operationOf(view, 'createRecordEffect', target.entityId) ?? null,
      t.edit ?? null,
      t.lines?.create ?? null,
      ...(t.part.step
        ? [
            parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find((one) => one.operationId === t.part.step!.operationId) ??
              null,
          ]
        : []),
    ]);
  }

  // ---- The file as it stands -------------------------------------------------

  const descriptionOf = (
    t: Pick<Target, 'operationId' | 'input'>,
    file: FileOfJob,
  ) => ({
    operationId: t.operationId,
    queryId: t.input.listQueryId,
    list: {},
    change: {},
    file: file as unknown as Record<string, never>,
  });

  async function open(
    view: RequestRuntimeView,
    t: Pick<Target, 'operationId' | 'input'>,
    {
      bytes,
      name,
      asSheet,
    }: {
      readonly bytes: Uint8Array;
      readonly name: string;
      readonly asSheet?: boolean;
    },
  ): Promise<string | { readonly problem: string }> {
    if (bytes.length > FILE_ROWS_LIMITS.bytes)
      return {
        problem: `The file is larger than ${String(FILE_ROWS_LIMITS.bytes / 1024 / 1024)} MB. Split it and bring each part; a row that is in already is not added again.`,
      };
    const format =
      detectSpreadsheet(Buffer.from(bytes), undefined, name) ?? 'csv';
    const jobId = randomUUID();
    const { company, page = t.input.entityId } = t.input;
    let next = 1;
    try {
      await openFileRows(
        bytes,
        format,
        async (opened) => {
          let from = 1;
          await jobs.make(
            view,
            company,
            jobId,
            descriptionOf(t, {
              entityId: t.input.entityId,
              page,
              name,
              sha256: opened.sha256,
              target: t.input,
              hiddenSheets: opened.hiddenSheets,
              sheets: opened.sheets.map((sheet) => {
                const first = from;
                from += sheet.name === '' ? sheet.rows + 1 : sheet.rows;
                return { ...sheet, from: first };
              }),
            }),
            digest('northstar.file-import.file/v1'),
            false,
          );
        },
        async (some) => {
          await jobs.gather(
            view,
            company,
            jobId,
            next,
            some.map((row, at) => ({
              id: numbered(jobId, next + at),
              revision: 1,
              label: null,
              before: {},
              after: {
                sheet: row.sheet,
                row: row.row,
                cells: row.cells as unknown as Json,
                ...(row.formulas && { formulas: row.formulas }),
              },
              seen: null,
              state: 'open' as const,
              why: null,
            })),
          );
          next += some.length;
        },
        asSheet,
      );
    } catch (error) {
      return { problem: fileWords(error) };
    }
    return jobId;
  }

  /** The first of them with words in it, as the file has them. */
  async function kept(
    view: RequestRuntimeView,
    company: string,
    name: string,
  ): Promise<FileKept | null> {
    const job = (await jobs.mine(view, company, 100)).find(
      ({ state, description: { file } }) =>
        state === 'gathering' && file?.page === ANYWHERE && file.name === name,
    );
    const { sheets } = job ? fileOf(job) : {};
    if (!job || !sheets) return null;
    return {
      job: job.jobId,
      name,
      sheets: await Promise.all(
        sheets.slice(0, 20).map(async (sheet) => {
          const first = (
            await jobs.records(
              view,
              company,
              job.jobId,
              ['open'],
              sheet.from - 1,
              20 + Math.min(sheet.headerRow, LOOKED_AT),
            )
          )
            .map(({ after }) => after as unknown as KeptRow & { sheet: number })
            .filter((row) => row.sheet === sheet.sheet);
          const said = {
            sheet: sheet.sheet,
            name: sheet.name,
            rows: sheet.rows,
            headerRow: sheet.headerRow,
          };
          try {
            const { head } = plannedFile(
              { sheet: { ...sheet, sheets: 1 }, fields: [], filled: [] },
              first,
            );
            return {
              ...said,
              columns: head.headers.map((header, at) => ({
                name: header,
                sample: head.columns[at]!.profile.secret
                  ? ''
                  : (head.columns[at]!.profile.samples[0] ?? ''),
              })),
            };
          } catch (error) {
            return { ...said, columns: [], problem: fileWords(error) };
          }
        }),
      ),
    };
  }

  /** A file as it is read: from the job that holds it, or as it was given. */
  interface Held {
    readonly job?: BulkJob;
    readonly rows?: readonly KeptRow[];
    readonly file: Pick<FileOfJob, 'name' | 'sha256'>;
    readonly sheet: NonNullable<FileOfJob['sheets']>[number] & {
      readonly sheets: number;
    };
    readonly last: number;
    readonly chosen?: FileSheetsChosen;
  }
  /** The job that holds the file, of this very page. */
  async function heldFile(
    view: RequestRuntimeView,
    t: Target,
    { job: jobId, sheet: asked, headerRow, bytes, name }: FileImportFile,
  ): Promise<Held> {
    if (jobId === undefined) {
      const opened = await openedFile(bytes, 'csv');
      const [only] = opened.sheets;
      return {
        rows: opened.rows,
        file: { name, sha256: opened.sha256 },
        sheet: { ...only!, sheets: 1, from: 1 },
        last: opened.rows.length,
      };
    }
    const job = await jobs.look(view, t.input.company, jobId);
    const file = fileOf(job);
    if (
      job.state !== 'gathering' ||
      job.emptied ||
      !file.sheets ||
      (file.page !== ANYWHERE &&
        (file.entityId !== t.input.entityId ||
          file.page !== (t.input.page ?? t.input.entityId)))
    )
      throw new FileImportUnavailable();
    const sheet =
      file.sheets.find((one) => one.sheet === asked) ??
      file.sheets.find(({ rows: count }) => count > 1) ??
      file.sheets[0]!;
    const plain = sheet.name === '';
    return {
      job,
      file,
      sheet: {
        ...sheet,
        sheets: file.sheets.length + (file.hiddenSheets ?? 0),
        headerRow: headerRow ?? sheet.headerRow,
      },
      last: sheet.from + sheet.rows - (plain ? 0 : 1),
      ...(!plain && {
        chosen: {
          sheets: file.sheets.map((one) => ({
            sheet: one.sheet,
            name: one.name,
          })),
          sheet: sheet.sheet,
          headerRow: headerRow ?? sheet.headerRow,
        },
      }),
    };
  }
  const rowsOfSheet = async (
    view: RequestRuntimeView,
    { job, rows: own, last }: Held,
    after: number,
    most: number,
  ): Promise<KeptRow[]> =>
    job
      ? (
          await jobs.records(
            view,
            job.companyId,
            job.jobId,
            ['open'],
            after,
            Math.min(most, Math.max(0, last - after)),
          )
        ).map(
          ({ after: kept }) => kept as unknown as KeptRow & { sheet: number },
        )
      : (own ?? []).slice(after, after + most);

  const requestOf = (
    t: Target,
    held: Held,
    file: FileImportFile,
    storage: StorageTargetPayloadV1 | null,
  ): PlanRequest => ({
    sheet: held.sheet,
    fields: t.fields.map((field) => ({ ...field, scalar: undefined })),
    ...(file.choices && { choices: file.choices }),
    ...(file.currencies && { currencies: file.currencies }),
    ...(file.reads && { reads: file.reads }),
    filled: t.currencies.map(({ fieldId }) => fieldId),
    ...(t.absent.length && { absent: t.absent }),
    ...rows.acrossOf(t),
    ...(t.part.sides && {
      sides: {
        ...t.part.sides,
        ...(t.part.step?.rest && { rest: t.part.step.rest }),
      },
    }),
    ...(t.part.same && { keyed: rows.keyOf(t)! }),
    ...(t.lines && { lineFields: t.lines.fieldIds }),
    ...(t.part.step?.once && {
      once: t.part.step.once,
      wordsOf: [t.part.step.once],
    }),
    ...(file.means && { means: file.means }),
    ...(storage && { unique: uniqueFields(storage, t.input.entityId) }),
    ...(file.repeats && { repeats: file.repeats }),
    ...(file.joined && { joined: file.joined }),
    totals: (t.part.totals ?? []).flatMap(({ column }) =>
      (file.typed?.[column] ?? '').trim() ? [column] : [],
    ),
  });

  /** Where the columns could go, and what is still to be said of them. */
  async function columns(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    more: {
      readonly problem?: string;
      readonly asks?: readonly ColumnAsk[];
      readonly repeated?: PlanHead['repeated'];
      readonly apart?: PlanHead['apart'];
      readonly words?: readonly FileWordAsk[];
    } = {},
  ): Promise<FileImportState> {
    const held = await heldFile(view, t, file);
    const at = held.sheet.headerRow;
    const first = await rowsOfSheet(
      view,
      held,
      held.sheet.from - 1,
      LOOKED_AT + Math.min(at, LOOKED_AT),
    );
    const { choices: _choices, ...looked } = requestOf(t, held, file, null);
    void _choices;
    let head: PlanHead;
    try {
      ({ head } = plannedFile(looked, first));
    } catch (error) {
      return {
        ...rows.companyOf(t),
        stage: 'file',
        problem: more.problem ?? fileWords(error),
        ...(held.job && { job: held.job.jobId }),
        ...(held.chosen && { chosen: held.chosen }),
      };
    }
    // Columns of another sheet, or under other names, are chosen anew.
    const fits = file.choices?.length === head.headers.length;
    return {
      ...rows.matching(
        t,
        head,
        held.sheet.rows - (held.sheet.name === '' ? 0 : 1),
        fits ? file : withoutChoices(file),
        more.problem,
      ),
      ...(held.job && { job: held.job.jobId }),
      ...(held.chosen && { chosen: held.chosen }),
      ...(file.reads && fits && { reads: file.reads }),
      ...(more.asks?.length && { asks: more.asks }),
      ...(more.repeated && { repeated: more.repeated }),
      ...(more.apart && { apart: more.apart }),
      ...(more.words?.length && { words: more.words }),
      ...(t.part.step?.ways && {
        ways: { ...t.part.step.ways, ...(file.way && { said: file.way }) },
      }),
    };
  }

  /** Words of the file that a person has to say something of: one that no choice
   * of a list is called, and what the engine of the step cannot take as it is. */
  async function wordsAsked(
    view: RequestRuntimeView,
    t: Target,
    head: PlanHead,
    /** False: what the engine of the step asks is left for its turn. */
    ofStep: boolean,
  ): Promise<readonly FileWordAsk[]> {
    const { step } = t.part;
    const asks: FileWordAsk[] = [];
    for (const { fieldId, words } of head.words ?? []) {
      const field = t.fields.find((one) => one.fieldId === fieldId);
      if (!field) continue;
      const { label } = field;
      if (fieldId !== step?.once) {
        const choices = (field.options ?? []).map((one) => ({
          id: one.label,
          label: one.label,
        }));
        asks.push(...words.map((one) => ({ ...one, fieldId, label, choices })));
        continue;
      }
      if (!ofStep) continue;
      const found = await parts.engines.of(step.kind)?.words?.(
        view,
        {
          entityId: t.input.entityId,
          company: t.input.company,
          recordId: null,
          rowId: null,
        },
        words.map(({ word }) => word),
      );
      for (const { word, says, choices } of found ?? [])
        asks.push({
          fieldId,
          label,
          word,
          row: words.find((one) => one.word === word)!.row,
          says,
          choices,
        });
    }
    return asks;
  }

  /** The records of a list as its step reads them together: its lines are those of
   * the file, with the side, the amount and the day that the step gives them. */
  async function turnedList(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    asked: readonly (string | null)[],
    head: PlanHead,
    records: readonly PlannedRecord[],
    before?: readonly StepStood[],
  ): Promise<{ head: PlanHead; records: readonly PlannedRecord[] }> {
    const { step, sides, same } = t.part;
    const choices = head.choices ?? asked;
    const at = (fieldId: string | undefined) =>
      choices.findIndex((one) => one !== null && one === fieldId);
    const [of, side, amount] = [
      at(step!.once),
      at(sides!.side),
      at(sides!.amount),
    ];
    const day = at(
      same!.columns.find((column) =>
        t.fields.some(
          (one) => one.fieldId === column && one.kind === 'dateFieldType',
        ),
      ),
    );
    const currency = at(t.part.step!.key.find((id) => id !== choices[day]));
    const said = (head.currencies ?? file.currencies ?? []).find((one) => one);
    const options = t.fields.find(
      (one) => one.fieldId === sides!.side,
    )!.options!;
    const isSecond = (cell: string) =>
      [options[1]!.optionId, options[1]!.label.toLowerCase()].includes(
        cell === options[1]!.optionId ? cell : cell.trim().toLowerCase(),
      );
    const turned = await parts.engines.of(step!.kind)!.turns!(
      view,
      {
        entityId: t.input.entityId,
        company: t.input.company,
        recordId: null,
        rowId: null,
      },
      {
        way: file.way ?? null,
        records: records.map((one) => ({
          day: one.rows[0]!.cells[day] ?? '',
          currency:
            (currency < 0 ? '' : (one.rows[0]!.cells[currency] ?? '')).trim() ||
            (said ?? ''),
          good: one.why === undefined,
          lines:
            one.why === undefined
              ? one.rows.map(({ cells }) => ({
                  of: cells[of]!.trim(),
                  side: isSecond(cells[side]!) ? (1 as const) : (0 as const),
                  amount: cells[amount]!,
                }))
              : [],
        })),
      },
      before,
    );
    const own = turned.records.map((one): PlannedRecord => {
      const listed = records[one.at]!;
      if ('why' in one)
        return listed.why === undefined ? { ...listed, why: one.why } : listed;
      return {
        ...listed,
        told: {
          ...one.told,
          ...(one.memo && { memo: one.memo.slice(0, 200) }),
        },
        rows: one.lines.map(
          ({ from: [record, line], side: which, amount: is }) => {
            const row = records[record]!.rows[line]!;
            return {
              ...row,
              cells: row.cells.map((cell, column) =>
                column === day
                  ? one.day
                  : column === side
                    ? options[which]!.label
                    : column === amount
                      ? is
                      : cell,
              ),
            };
          },
        ),
      };
    });
    return {
      head: {
        ...head,
        count: own.length,
        notes: [...head.notes, ...turned.says],
      },
      records: own,
    };
  }

  /** What stops a list before anything is made of it, for its page to ask. */
  type Stopped = NonNullable<Parameters<typeof columns>[3]>;
  /** The file read through, with all that was said of it: `begin` with what is
   * known of the whole, then its records, some at a time. What a step reads as a
   * whole is there before the first record is handed on. */
  async function readThrough(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    held: Held,
    storage: StorageTargetPayloadV1,
    begin: (
      head: PlanHead,
      agreed: ReturnType<typeof typedTotals>['typed'],
    ) => Promise<void>,
    keep: (records: readonly PlannedRecord[]) => Promise<void>,
    /** False: what its step would make of the whole list, or asks of its words,
     * is left for its turn. */
    now = { turn: true, words: true },
  ): Promise<Stopped | undefined> {
    const choices = file.choices!;
    let after = held.sheet.from - 1;
    let stopped: Stopped | undefined;
    let agreed: ReturnType<typeof typedTotals>['typed'] = [];
    /** Whether something is to be said first. */
    const asks = async (head: PlanHead): Promise<boolean> => {
      const totals = typedTotals(t, choices, file, head);
      // An answer is for the records that were asked about, and for no
      // others: another column of the key makes others.
      const joined =
        file.joined !== undefined &&
        (file.joined.of === undefined || file.joined.of === head.apart.of);
      const stops = [...head.stops, ...totals.stops];
      const words =
        head.asks.length || stops.length
          ? []
          : await wordsAsked(view, t, head, now.words);
      if (
        head.asks.length ||
        words.length ||
        stops.length ||
        (head.repeated.groups > 0 && !file.repeats) ||
        (head.apart.count > 0 && !joined)
      ) {
        stopped = {
          asks: head.asks,
          words,
          ...(head.repeated.groups > 0 &&
            !file.repeats && { repeated: head.repeated }),
          ...(head.apart.count > 0 && !joined && { apart: head.apart }),
          ...(stops.length && { problem: stops.slice(0, 5).join(' ') }),
        };
        return true;
      }
      agreed = totals.typed;
      return false;
    };
    const list =
      now.turn && t.part.step?.turned ? { all: [] as PlannedRecord[] } : null;
    let read: PlanHead | undefined;
    await planFileRows(
      requestOf(t, held, file, storage),
      async () => {
        const some = await rowsOfSheet(view, held, after, PAGE);
        after += some.length;
        return some;
      },
      async (head) => {
        if (list) read = head;
        else if (!(await asks(head))) await begin(head, agreed);
      },
      async (records) => {
        if (list) list.all.push(...records);
        else if (!stopped) await keep(records);
      },
    );
    if (list && read && !(await asks(read))) {
      const turned = await turnedList(view, t, file, choices, read, list.all);
      await begin(turned.head, agreed);
      for (let from = 0; from < turned.records.length; from += PIECE)
        await keep(turned.records.slice(from, from + PIECE));
    }
    return stopped;
  }
  /** Whether everything was said that can be known without reading the rows; the
   * page of the columns where it was not. */
  async function saidOfColumns(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
  ): Promise<{ readonly held: Held } | { readonly state: FileImportState }> {
    const held = await heldFile(view, t, file);
    const looked = await columns(view, t, file);
    if (looked.stage !== 'match') return { state: looked };
    const headers = looked.columns.map(({ header }) => header);
    const chosen = rows.chosen(t, file.choices, headers.length);
    const problem = chosen
      ? rows.problem(t, headers, chosen, file)
      : 'Choose a different field for each column, or leave the column out. Match at least one.';
    if (!chosen || problem)
      return { state: { ...looked, ...(problem && { problem }) } };
    const { ways } = t.part.step ?? {};
    return ways && !ways.choices.some(({ id }) => id === file.way)
      ? {
          state: {
            ...looked,
            problem: `Say first: ${ways.label.toLowerCase()}.`,
          },
        }
      : { held };
  }

  /** The second job, of all rows of the sheet; or what stops it, in words. */
  async function plan(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    /** BOOKS-START-1: its ID, where whoever asks has to find it again. */
    jobId: string = randomUUID(),
  ): Promise<FileImportState> {
    const said = await saidOfColumns(view, t, file);
    if ('state' in said) return said.state;
    const { held } = said;
    const { choices } = file;
    const { company, page = t.input.entityId } = t.input;
    const mark = await contract(view, {
      companyId: company,
      undoOf: null,
      description: descriptionOf(t, {
        entityId: t.input.entityId,
        page,
        name: held.file.name,
        sha256: held.file.sha256,
        target: t.input,
      }),
    });
    if (mark === null) throw new FileImportUnavailable();
    const storage = await storageFor(view);
    const keyed = t.part.same !== undefined;
    let next = 1;
    let stopped: Stopped | undefined;
    try {
      stopped = await readThrough(
        view,
        t,
        file,
        held,
        storage,
        async (head, agreed) => {
          await jobs.make(
            view,
            company,
            jobId,
            descriptionOf(t, {
              entityId: t.input.entityId,
              page,
              name: held.file.name,
              sha256: held.file.sha256,
              target: t.input,
              count: head.count,
              headers: head.headers,
              choices: head.choices ?? choices!,
              ...((head.currencies ?? file.currencies) && {
                currencies: head.currencies ?? file.currencies,
              }),
              ...(file.whose?.some(Boolean) && { whose: file.whose }),
              ...(file.kinds?.length &&
                t.part.companion && {
                  kinds: file.kinds,
                  kindType: t.part.companion.entityId,
                }),
              ...((t.owned ||
                operationOf(view, 'createRecordEffect', t.input.entityId)
                  ?.inputContract?.assignedFields?.length) && {
                ordered: true as const,
              }),
              ...(t.part.step && {
                step: {
                  run: t.part.step.operationId,
                  undo: t.part.step.undo,
                  ...(t.part.step.byKind && { kind: t.part.step.kind }),
                  ...(t.part.step.act && { act: true as const }),
                  ...(t.part.step.inOrder && { inOrder: true as const }),
                },
              }),
              ...(file.told?.length && { told: file.told }),
              notes: head.notes,
              leftOut: head.leftOut,
              leftOutCount: head.leftOutCount,
              ...(agreed.length && { typed: agreed }),
            }),
            mark,
            goTogether(t),
          );
        },
        async (records) => {
          await jobs.gather(
            view,
            company,
            jobId,
            next,
            records.map((one, at) => ({
              ...gathered(
                one,
                t.lines || keyed
                  ? numbered(jobId, next + at)
                  : rows.rowId(view, t, one.content, one.same),
                Boolean(t.lines),
                Boolean(t.part.step),
              ),
              ...(t.part.step?.inOrder && { wave: next + at }),
            })),
          );
          next += records.length;
        },
      );
    } catch (error) {
      return columns(view, t, file, { problem: fileWords(error) });
    }
    return stopped
      ? columns(view, t, file, stopped)
      : look(view, t.input, jobId, 1_000);
  }

  // ---- The check ---------------------------------------------------------------

  interface Waiting {
    readonly ordinal: number;
    readonly recordId: string;
    readonly record: RecordOfJob;
  }
  /** Names that were looked up, for as long as a job is checked here. */
  const named = new Map<string, Map<string, ReturnType<typeof recordNamed>>>();
  const checking = new Map<string, Promise<void>>();

  /** One check of a job at a time on this server; who comes later waits for it.
   * Two servers may check the same rows, which changes nothing. */
  async function check(
    view: RequestRuntimeView,
    job: BulkJob,
    milliseconds: number,
    signal?: AbortSignal,
  ): Promise<void> {
    const file = fileOf(job);
    // The file itself is never checked and never begun.
    if (file.count === undefined) return;
    if (job.gathered && job.gathered.rows < file.count) return;
    const under = checking.get(job.jobId);
    if (under) return under;
    const work = checkNow(view, job, milliseconds, signal)
      .catch((error: unknown) => {
        // Another server ended it while this one was still at it.
        if ((error as Error).name !== 'BulkNotNow') throw error;
      })
      .finally(() => checking.delete(job.jobId));
    checking.set(job.jobId, work);
    return work;
  }
  async function checkNow(
    view: RequestRuntimeView,
    job: BulkJob,
    milliseconds: number,
    signal?: AbortSignal,
  ): Promise<void> {
    const until = performance.now() + milliseconds;
    const t = await targetOf(view, job);
    const alone = Boolean(t.lines ?? t.part.step);
    const most = alone ? 1 : PIECE;
    let after = 0;
    do {
      const some = await jobs.records(
        view,
        job.companyId,
        job.jobId,
        ['alone'],
        after,
        most * (alone ? 8 : BESIDE),
      );
      if (!some.length) {
        if (after === 0) {
          named.delete(job.jobId);
          await jobs
            .show(view, job.companyId, job.jobId)
            // Another server was first.
            .catch((error: unknown) => {
              if ((error as Error).name !== 'BulkNotNow') throw error;
            });
          return;
        }
        after = 0;
        continue;
      }
      after = some.at(-1)!.ordinal;
      const waiting = some.map((one): Waiting => ({
        ordinal: one.ordinal,
        recordId: one.recordId,
        record: recordOf(one),
      }));
      const pieces: Waiting[][] = [];
      for (let at = 0; at < waiting.length; at += most)
        pieces.push(waiting.slice(at, at + most));
      if (alone)
        // The writer looks at one record with its lines at a time.
        for (const one of waiting) {
          await keepFound(view, job, [
            await (t.part.step?.act ? checkAct : checkWhole)(view, job, t, one),
          ]);
          if (signal?.aborted || performance.now() >= until) return;
        }
      else {
        const ended = await Promise.allSettled(
          pieces.map(async (piece) =>
            keepFound(view, job, await patiently(view, job, t, piece)),
          ),
        );
        for (const one of ended)
          if (one.status === 'rejected') throw one.reason as Error;
      }
    } while (!signal?.aborted && performance.now() < until);
  }
  type Found = BulkGathered & { readonly ordinal: number };
  const held = new Map<string, number>();
  /** Somebody else holds what these rows need, also another check of the same
   * file: then each is tried by itself, and one that is still held waits for
   * the next round. */
  async function patiently(
    view: RequestRuntimeView,
    job: BulkJob,
    t: Target,
    piece: readonly Waiting[],
  ): Promise<readonly Found[]> {
    try {
      return await checkPiece(view, job, t, piece);
    } catch (error) {
      if (!heldUp(error)) throw error;
    }
    const found: Found[] = [];
    for (const one of piece) {
      const place = `${job.jobId} ${String(one.ordinal)}`;
      try {
        found.push(...(await checkPiece(view, job, t, [one])));
        held.delete(place);
      } catch (error) {
        if (!heldUp(error)) throw error;
        const times = (held.get(place) ?? 0) + 1;
        held.set(place, times);
        if (times >= HELD_UP_TIMES) {
          held.delete(place);
          found.push(wrong(one, SAYS.heldUp));
        }
      }
    }
    return found;
  }
  /** Rows that follow each other are written in one call. */
  async function keepFound(
    view: RequestRuntimeView,
    job: BulkJob,
    found: readonly Found[],
  ): Promise<void> {
    const sorted = [...found].sort((a, b) => a.ordinal - b.ordinal);
    for (let at = 0; at < sorted.length;) {
      let to = at + 1;
      while (
        to < sorted.length &&
        sorted[to]!.ordinal === sorted[to - 1]!.ordinal + 1
      )
        to++;
      await jobs.gather(
        view,
        job.companyId,
        job.jobId,
        sorted[at]!.ordinal,
        sorted.slice(at, to).map(({ ordinal, ...one }) => ({
          ...one,
          ...(fileOf(job).step?.inOrder && { wave: ordinal }),
        })),
      );
      at = to;
    }
  }
  const outcome = (
    one: Waiting,
    more: Partial<RecordOfJob> & { readonly k: Kind },
    rest: Partial<Omit<Found, 'ordinal' | 'after'>> = {},
  ): Found => ({
    ordinal: one.ordinal,
    id: one.recordId,
    revision: 1,
    label: null,
    before: {},
    seen: null,
    why: null,
    ...rest,
    state: more.k === 'wrong' || more.k === 'same' ? 'skipped' : 'open',
    after: stored({ ...one.record, ...more }),
  });
  const wrong = (one: Waiting, why: string): Found =>
    outcome(one, { k: 'wrong' }, { why: why.slice(0, 1990) || 'It is wrong.' });

  /** Every link of these rows: a record that is there, one that will be made
   * with the row, or why neither. */
  async function linksOf(
    view: RequestRuntimeView,
    job: BulkJob,
    t: Target,
    storage: StorageTargetPayloadV1,
    chosen: readonly (Target['fields'][number] | null)[],
    some: readonly Waiting[],
  ) {
    const own = named.get(job.jobId) ?? new Map();
    named.set(job.jobId, own);
    const make = new Set(t.part.links?.map(({ column }) => column));
    const answer = new Map<
      number,
      {
        links: Record<string, string>;
        made: Record<string, string>;
        why: string[];
      }
    >();
    const { headers, whose } = fileOf(job);
    // The columns that name a partner first, as a small file has them.
    const { order, namedIn, keyOf } = partnerColumns(view, chosen);
    for (const { ordinal, record } of some) {
      const said = {
        links: {} as Record<string, string>,
        made: {} as Record<string, string>,
        why: [] as string[],
      };
      answer.set(ordinal, said);
      const cells = cellsOf(record as RowOfJob);
      const found = new Map<number, Awaited<ReturnType<typeof recordNamed>>>();
      const why = new Map<number, string>();
      for (const [at, field] of order) {
        const name = cells[at]!.trim();
        if (!field?.linkTo || !name) continue;
        const partners = namedIn(cells, at, (column) => found.get(column));
        const key = `${field.fieldId} ${keyOf(name, partners)}`;
        let looked = own.get(key) as ReturnType<typeof recordNamed> | undefined;
        if (!looked) {
          looked = linkNamed(
            queries,
            view,
            t.input.company,
            asLink(storage, field),
            name,
            partners,
            whose?.[at] ?? null,
          );
          looked.catch(() => own.delete(key));
          own.set(key, looked);
        }
        const to = await looked;
        found.set(at, to);
        if ('id' in to) said.links[field.fieldId] = to.id;
        else if (to.none && make.has(field.fieldId))
          said.made[field.fieldId] = name;
        else why.set(at, `${headers![at]!}: ${to.reason}`);
      }
      // In the order of the columns.
      for (const [at] of chosen.entries())
        if (why.has(at)) said.why.push(why.get(at)!);
    }
    return answer;
  }

  /** The record a missing name becomes, the same for every row and every file
   * that has it: so it is made once. `again`: how often it was made by a file
   * before and went when that was taken back. */
  const madeId = (
    view: RequestRuntimeView,
    t: Target,
    entityId: string,
    name: string,
    again: number,
  ) =>
    rows.derived([
      'northstar.file-import.link/v1',
      view.tenantId,
      view.environmentId,
      operationOf(view, 'createRecordEffect', entityId)?.inputContract
        ?.systemInput
        ? t.input.company
        : null,
      entityId,
      foldedKey(name),
      ...(again ? [again] : []),
    ]);
  const asLink = (
    storage: StorageTargetPayloadV1,
    field: { readonly linkTo?: string | undefined; readonly label: string },
  ) => ({
    entityId: field.linkTo!,
    label: field.label,
    codes: uniqueFields(storage, field.linkTo!).map(({ fieldId }) => fieldId),
  });
  /** The record of this type and name, found as this person. */
  const nameNow = (
    view: RequestRuntimeView,
    t: Target,
    storage: StorageTargetPayloadV1,
    field: { readonly linkTo?: string | undefined; readonly label: string },
    name: string,
  ) =>
    recordNamed(queries, view, t.input.company, asLink(storage, field), name);

  /** A name as it stands at this moment: the record that has it, or the ID of
   * the one that is made. */
  type Name =
    { readonly id: string; readonly make: boolean } | { readonly why: string };
  /** The names of one piece, each looked up once. */
  type Names = Map<string, Name>;
  async function nameOf(
    client: PoolClient,
    view: RequestRuntimeView,
    t: Target,
    storage: StorageTargetPayloadV1,
    names: Names,
    /** At the yes the list is asked again: somebody may have added it by hand
     * since the check, and then there would be two. */
    anew: boolean,
    fieldId: string,
    name: string,
  ): Promise<Name> {
    const field = t.fields.find((one) => one.fieldId === fieldId)!;
    const entityId = field.linkTo!;
    const key = `${fieldId} ${foldedKey(name)}`;
    const known = names.get(key);
    if (known) return known;
    const find = async (): Promise<Name | null> => {
      const to = await nameNow(view, t, storage, field, name);
      return 'id' in to
        ? { id: to.id, make: false }
        : to.none
          ? null
          : { why: `${field.label}: ${to.reason}` };
    };
    const decide = async (): Promise<Name> => {
      const found = anew ? await find() : null;
      if (found) return found;
      for (let again = 0; ; again++) {
        const id = madeId(view, t, entityId, name, again);
        const there = (await takenIds(client, storage, entityId, [id])).get(id);
        if (there === undefined) return { id, make: true };
        if (there === 'stands')
          return (
            (anew ? null : await find()) ?? {
              why: `${field.label}: “${name}” was added by a file before, and is called otherwise now or is not yours to open. Write the name it has now.`,
            }
          );
        if (
          !(
            await wentBack(
              client,
              view,
              t.input.company,
              entityId,
              readRightOf(view, entityId),
              [id],
            )
          ).has(id)
        )
          return {
            why: `${field.label}: “${name}” was added by a file before, and somebody archived it by hand. Bring it back first, or write another name.`,
          };
      }
    };
    const now = await decide();
    names.set(key, now);
    return now;
  }
  /** All of them for one row: its links, or why one cannot be. */
  async function namesOf(
    client: PoolClient,
    view: RequestRuntimeView,
    t: Target,
    storage: StorageTargetPayloadV1,
    names: Names,
    anew: boolean,
    made: Readonly<Record<string, string>>,
  ): Promise<Linked | string> {
    const links: Record<string, string> = {};
    for (const [fieldId, name] of Object.entries(made)) {
      const now = await nameOf(
        client,
        view,
        t,
        storage,
        names,
        anew,
        fieldId,
        name,
      );
      if ('why' in now) return now.why;
      links[fieldId] = now.id;
    }
    return links;
  }

  /** Makes those that nobody made yet; what it made, or why one cannot be. */
  async function makeMissing(
    client: PoolClient,
    view: RequestRuntimeView,
    t: Target,
    storage: StorageTargetPayloadV1,
    mode: RecordWriterMode,
    jobId: string,
    ordinal: number,
    made: Readonly<Record<string, string>>,
    names: Names,
  ): Promise<readonly { e: string; r: string }[] | string> {
    const fresh: { e: string; r: string }[] = [];
    for (const [index, [fieldId, name]] of Object.entries(made).entries()) {
      const now = names.get(`${fieldId} ${foldedKey(name)}`)!;
      if ('why' in now) return now.why;
      if (!now.make) continue;
      const { id } = now;
      const field = t.fields.find((one) => one.fieldId === fieldId)!;
      const entityId = field.linkTo!;
      // A row before it, or another link of the same type, made it.
      if ((await takenIds(client, storage, entityId, [id])).has(id)) continue;
      const create = operationOf(view, 'createRecordEffect', entityId);
      const label = recordLabelFields(view, entityId);
      const title = label.name ?? label.title;
      const needs = [
        ...(create?.inputContract?.fields ?? []).filter(
          (one) => one.required && one.fieldId !== title,
        ),
        ...(create?.inputContract?.relationInputs ?? []).filter(
          (one) => one.required,
        ),
      ];
      if (!create?.inputContract || !title || needs.length)
        return `${field.label}: no record is called “${name}”, and one cannot be made from its name alone.`;
      const { systemInput } = create.inputContract;
      try {
        const done = await rowPastOthers(() =>
          withRecordWriterChildRequest(
            view,
            (child) =>
              operations.invoke(
                child,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: create.operationId,
                  input: {
                    recordId: id,
                    values: { [title]: name },
                    ...(systemInput
                      ? { [systemInput.argumentKey]: t.input.company }
                      : {}),
                  },
                  confirmationGrant: null,
                  idempotencyKey: recordWriterRequestKey(
                    mode,
                    jobId,
                    1,
                    ordinal,
                    20 + index,
                  ),
                },
                mediation.issueInvocation(child, 'IMPORT'),
              ),
            'once',
          ),
        );
        if (done.outcome !== 'succeeded')
          return `${field.label}: “${name}” could not be made.`;
      } catch (error) {
        return `${field.label}: “${name}” could not be made. ${rows.refusal(error)}`;
      }
      fresh.push({ e: entityId, r: id });
    }
    return fresh;
  }

  /** The release and the rights as this turn read them, held to its end. */
  const hold = async (
    client: PoolClient,
    view: RequestRuntimeView,
    t: Target,
  ) => {
    if (!(await rows.asRead(client, view, t))) throw new Moved();
  };

  /** Fifty rows through the type's own create or edit, and all of it undone. */
  async function checkPiece(
    view: RequestRuntimeView,
    job: BulkJob,
    t: Target,
    piece: readonly Waiting[],
  ): Promise<readonly Found[]> {
    const file = fileOf(job);
    const storage = await storageFor(view);
    const chosen = rows.chosen(t, file.choices, file.headers!.length)!;
    const looked = await linksOf(view, job, t, storage, chosen, piece);
    const found: Found[] = [];
    const open: Waiting[] = [];
    for (const one of piece) {
      const { why } = looked.get(one.ordinal)!;
      if (why.length) found.push(wrong(one, why.join(' ')));
      else open.push(one);
    }
    if (!open.length) return found;
    const work = async (client: PoolClient): Promise<Found[]> => {
      await hold(client, view, t);
      const answers: Found[] = [];
      const names: Names = new Map();
      const linked = new Map<number, Linked>();
      const next: Waiting[] = [];
      for (const one of open) {
        const { links, made } = looked.get(one.ordinal)!;
        const more = await namesOf(
          client,
          view,
          t,
          storage,
          names,
          false,
          made,
        );
        if (typeof more === 'string') {
          answers.push(wrong(one, more));
          continue;
        }
        linked.set(one.ordinal, { ...links, ...more });
        next.push(one);
      }
      const stands = await standing(
        client,
        view,
        t,
        storage,
        file,
        next,
        linked,
      );
      const fresh: (Waiting & {
        readonly id: string;
        readonly again: boolean;
      })[] = [];
      for (const one of next) {
        const { links } = looked.get(one.ordinal)!;
        const l = Object.keys(links).length ? { l: links } : {};
        const is = stands.get(one.ordinal)!;
        if ('why' in is) answers.push(wrong(one, is.why));
        else if ('same' in is)
          answers.push(
            outcome(
              one,
              { k: 'same' },
              { id: numbered(job.jobId, one.ordinal), why: SAYS.same },
            ),
          );
        else if ('replaces' in is) {
          const { replaces } = is;
          const came = await rows.replace(
            client,
            'rehearsal',
            view,
            t,
            replaces,
          );
          answers.push(
            typeof came === 'string'
              ? wrong(one, came)
              : outcome(
                  one,
                  {
                    k: 'change',
                    ...l,
                    p: replaces.patch,
                    s: replaces.changes.map(
                      ({ label, from, to }) => [label, from, to] as const,
                    ),
                  },
                  {
                    id: replaces.id,
                    revision: replaces.revision,
                    label: replaces.name.slice(0, 300),
                    before: replaces.stood,
                    seen: digest([
                      replaces.id,
                      replaces.revision,
                      replaces.patch,
                    ]),
                  },
                ),
          );
        } else {
          const made = await makeMissing(
            client,
            view,
            t,
            storage,
            'rehearsal',
            job.jobId,
            one.ordinal,
            looked.get(one.ordinal)!.made,
            names,
          );
          if (typeof made === 'string') answers.push(wrong(one, made));
          else fresh.push({ ...one, ...is });
        }
      }
      if (fresh.length) {
        const came = await rows.create(client, 'rehearsal', view, t, {
          jobId: job.jobId,
          headers: file.headers!,
          chosen,
          file: saidOf(file),
          rows: fresh.map((one) => ({
            ordinal: one.ordinal,
            id: one.id,
            cells: cellsOf(one.record as RowOfJob),
            links: linked.get(one.ordinal)!,
          })),
        });
        for (const one of fresh) {
          const { links, made } = looked.get(one.ordinal)!;
          const is = came.get(one.ordinal)!;
          if ('why' in is) {
            answers.push(wrong(one, is.why));
            continue;
          }
          const cells = cellsOf(one.record as RowOfJob);
          const other = rows.otherAmount(
            t,
            chosen,
            cells,
            is.values,
            saidOf(file).currencies ?? [],
          );
          if (other) {
            answers.push(wrong(one, other));
            continue;
          }
          const filled = rows.filledAmounts(t, chosen, cells, is.values);
          answers.push(
            outcome(
              one,
              {
                k: 'new',
                ...(one.again && { r: true as const }),
                ...(Object.keys(links).length && { l: links }),
                ...(Object.keys(made).length && { m: made }),
                ...(Object.keys(filled).length && { f: filled }),
              },
              {
                id: one.id,
                label: labelOf(view, t, {
                  recordId: one.id,
                  entityId: t.input.entityId,
                  revision: is.revision,
                  archived: false,
                  values: is.values,
                } as SemanticRecordDto),
                seen: is.digest,
              },
            ),
          );
        }
      }
      return answers;
    };
    return [
      ...found,
      ...(await rehearseRecordWrites(
        pool,
        context(view),
        randomUUID(),
        work,
        LIMITS,
      )),
    ];
  }

  type Stands =
    | Exclude<RowStands, { readonly byHand: string }>
    | { readonly replaces: Replacing }
    | { readonly why: string };
  /** What is there already for each row: by its key, or by its own content. */
  async function standing(
    client: PoolClient,
    view: RequestRuntimeView,
    t: Target,
    storage: StorageTargetPayloadV1,
    file: FileOfJob,
    some: readonly Waiting[],
    linked: ReadonlyMap<number, Linked>,
  ): Promise<ReadonlyMap<number, Stands>> {
    const answer = new Map<number, Stands>();
    if (t.part.same) {
      const found = await rows.againstRecords(client, view, t, storage, {
        headers: file.headers!,
        choices: file.choices!,
        file: saidOf(file),
        rows: some.map((one, at) => ({
          row: at + 2,
          place: one.record.n,
          cells: cellsOf(one.record as RowOfJob),
          links: linked.get(one.ordinal)!,
        })),
      });
      for (const [at, one] of some.entries()) {
        const row = at + 2;
        const why = found.refused.filter((each) => each.row === row);
        const replaces = found.replaces.find((each) => each.row === row);
        answer.set(
          one.ordinal,
          why.length
            ? {
                why: why
                  .map(({ header, reason }) =>
                    header ? `${header}: ${reason}` : reason,
                  )
                  .join(' '),
              }
            : found.already.includes(row)
              ? { same: true }
              : replaces
                ? { replaces }
                : { id: found.ids.get(row)!, again: found.again.has(row) },
        );
      }
      return answer;
    }
    const stands = await recordsOfContent(
      client,
      view,
      t,
      storage,
      some,
      ({ record }, again) =>
        rows.rowId(
          view,
          t,
          fileRowContent(file.headers!, record.w!),
          record.o ?? 1,
          again,
        ),
    );
    for (const [{ ordinal }, is] of stands)
      answer.set(
        ordinal,
        'byHand' in is
          ? { why: await archivedWords(queries, view, t, is.byHand) }
          : is,
      );
    return answer;
  }

  // ---- A record with its lines -------------------------------------------------

  function wholeRequest(
    view: RequestRuntimeView,
    job: BulkJob,
    t: Target,
    ordinal: number,
    record: RecordOfJob,
    /** How often it came in before and was undone with its import. */
    again = record.b ?? 0,
  ): RecordWithLinesRequest {
    const file = fileOf(job);
    const chosen = rows.chosen(t, file.choices, file.headers!.length)!;
    const own = new Set(t.lines?.fieldIds);
    const said = rows.saidCurrencies(t, chosen, saidOf(file));
    const all = rowsOf(record).map(cellsOf);
    const { step } = t.part;
    const start = t.start ?? {};
    const given = (
      line: boolean,
      cellAt: (at: number) => string,
    ): GivenRecord => {
      const values: Record<string, Json> = {};
      const links: Record<string, Json> = {};
      const before: [string, string][] = [];
      for (const [fieldId, code] of Object.entries(said))
        if (own.has(fieldId) === line) values[fieldId] = code;
      for (const [at, field] of chosen.entries()) {
        if (!field || own.has(field.fieldId) !== line) continue;
        const cell = cellAt(at);
        if (cell === '') continue;
        const ask = t.part.step?.asks.find(
          ({ column }) => column === field.fieldId,
        );
        if (ask) {
          if (ask.before) before.push([ask.before, cell.trim()]);
          // The old number is its name too, and what is left its whole amount.
          for (const id of ask.fills) values[id] = cleanWords(cell);
          continue;
        }
        if (field.linkTo) links[field.fieldId] = cell.trim();
        else
          values[field.fieldId] =
            field.kind === 'booleanFieldType' ? cell === 'true' : cell;
      }
      // What a list calls it stands in front of the record's own words.
      for (const [fieldId, word] of before)
        values[fieldId] = [word, String(values[fieldId] ?? '')]
          .join(' ')
          .trim();
      return { values, links };
    };
    const lines = t.lines
      ? all.map((cells) => given(true, (at) => cells[at]!))
      : [];
    const head = given(
      false,
      (at) => all.map((cells) => cells[at]!).find((cell) => cell !== '') ?? '',
    );
    const values: Record<string, Json> = { ...head.values };
    if (step?.dated && start.day) values[step.dated] = start.day;
    const text = step?.asks.find(({ ofLine }) => ofLine)?.ofLine;
    if (text && start.memo) {
      // Only where one value stands on several rows does a line need its text.
      const at = chosen.findIndex((field) => field?.fieldId === step?.once);
      const own = chosen.findIndex(
        (field) =>
          field && step?.asks.some((ask) => ask.column === field.fieldId),
      );
      const named = all.flatMap((cells, line) =>
        own >= 0 &&
        cells[own]!.trim() &&
        all.filter((other) => other[at] === cells[at]).length > 1
          ? [`line ${String(line + 1)} ${cells[own]!.trim()}`]
          : [],
      );
      values[text] = [String(values[text] ?? '') || start.memo, ...named].join(
        '; ',
      );
    }
    if (step?.memo && record.whole?.memo) values[step.memo] = record.whole.memo;
    return {
      entityId: t.input.entityId,
      company: t.input.company,
      key: numbered(job.jobId, ordinal),
      ...(step?.mostLines && { mostLines: step.mostLines }),
      channel: 'IMPORT',
      // The same record of the same file, whoever brings it, is one.
      source: {
        kind: 'northstar.file-import',
        id: digest([
          t.input.entityId,
          t.part.same!.columns,
          record.key,
          ...(again ? [again] : []),
          ...(step?.byKind ? [step.kind] : []),
        ]),
      },
      ...head,
      values,
      lines: t.lines ? [{ entityId: t.lines.entityId, rows: lines }] : [],
    };
  }
  /** The same record where its rows name a thing by what their partner calls it:
   * found as `linksOf` finds it for rows without lines, and handed on by its ID.
   * Or why one of them cannot be told. */
  async function byPartners(
    view: RequestRuntimeView,
    job: BulkJob,
    t: Target,
    record: RecordOfJob,
    request: RecordWithLinesRequest,
    /** What this check looked up so far; at the yes everything is asked anew. */
    looks = new Map<string, ReturnType<typeof recordNamed>>(),
  ): Promise<RecordWithLinesRequest | { readonly why: string }> {
    const { choices, headers, whose } = fileOf(job);
    const chosen = rows.chosen(t, choices, headers!.length)!;
    const things = new Set(
      pinnedPartnerCodes(view.projections.surface.payload).map(
        ({ thing }) => thing.entityId as string,
      ),
    );
    if (!chosen.some((field) => field?.linkTo && things.has(field.linkTo)))
      return request;
    const storage = await storageFor(view);
    const ofLine = new Set(t.lines?.fieldIds);
    const { order, namedIn, keyOf } = partnerColumns(view, chosen);
    const head: Record<string, Json> = {};
    const lines: Record<string, Json>[] = [];
    for (const row of rowsOf(record)) {
      const cells = cellsOf(row);
      const found = new Map<number, Awaited<ReturnType<typeof recordNamed>>>();
      const line: Record<string, Json> = {};
      for (const [at, field] of order) {
        const name = cells[at]!.trim();
        if (!field?.linkTo || !name) continue;
        const partners = namedIn(cells, at, (column) => found.get(column));
        const key = `${field.fieldId} ${keyOf(name, partners)}`;
        const looked =
          looks.get(key) ??
          linkNamed(
            queries,
            view,
            t.input.company,
            asLink(storage, field),
            name,
            partners,
            whose?.[at] ?? null,
          );
        looks.set(key, looked);
        looked.catch(() => looks.delete(key));
        const to = await looked;
        found.set(at, to);
        if (!things.has(field.linkTo)) continue;
        if ('reason' in to) return { why: `${headers![at]!}: ${to.reason}` };
        (ofLine.has(field.fieldId) ? line : head)[field.fieldId] ??= to.id;
      }
      lines.push(line);
    }
    return {
      ...request,
      links: { ...request.links, ...head },
      lines: (request.lines ?? []).map((one) => ({
        ...one,
        rows: one.rows.map((given, at) => ({
          ...given,
          links: { ...given.links, ...lines[at] },
        })),
      })),
    };
  }
  /** What the row says to the step itself: a number, an amount. */
  const askedOf = (
    job: BulkJob,
    t: Target,
    record: RecordOfJob,
    request: RecordWithLinesRequest,
  ): Readonly<Record<string, string>> => {
    const { step } = t.part;
    if (!step || step.lines || !step.asks.length) return record.whole ?? {};
    const chosen = rows.chosen(
      t,
      fileOf(job).choices,
      fileOf(job).headers!.length,
    )!;
    const [cells] = rowsOf(record).map(cellsOf);
    const money = step.asks.find((ask) => ask.currencyFieldId);
    return {
      ...Object.fromEntries(
        step.asks.map(({ name, column }) => [
          name,
          cleanWords(
            cells![chosen.findIndex((one) => one?.fieldId === column)] ?? '',
          ),
        ]),
      ),
      ...(money && {
        currency: rows.currencyStored(
          t,
          money.currencyFieldId!,
          String(request.values?.[money.currencyFieldId!] ?? ''),
        ),
      }),
    };
  };
  /** "Row 14, Pieces: …": where a doubt about a line stands in the file. */
  const doubtsOf = (
    record: RecordOfJob,
    doubts: readonly Parameters<typeof doubtWords>[0][],
  ) =>
    doubts
      .slice(0, 12)
      .map((doubt) => {
        const at = doubt.line === null ? null : rowsOf(record)[doubt.line - 1];
        const words = doubtWords({ ...doubt, line: null, kind: null });
        return at ? `Row ${String(at.n)}, ${words}` : words;
      })
      .join(' ') +
    (doubts.length > 12 ? ` And ${String(doubts.length - 12)} more.` : '');

  /** The key of a record with lines as its type's records keep it: a link by
   * the record it leads to. `null`: no record can have it. */
  async function keyOfWhole(
    view: RequestRuntimeView,
    t: Target,
    storage: StorageTargetPayloadV1,
    request: RecordWithLinesRequest,
    said: Readonly<Record<string, string>>,
  ): Promise<string | null> {
    // Others of the type have the same values: its engine says what is there.
    if (t.part.step?.known === 'byEngine') return null;
    const parts: string[] = [];
    for (const { column, as } of rows.keyOf(t)!) {
      // Nothing of the record keeps it: it is known by where it came from.
      const ask = t.part.step?.asks.find((one) => one.column === column);
      if (ask) {
        if (!ask.keptIn) return null;
        parts.push(rows.compared(as, said[ask.name] ?? ''));
        continue;
      }
      const name = request.links?.[column];
      if (name === undefined)
        parts.push(rows.compared(as, String(request.values?.[column] ?? '')));
      else {
        const field = t.fields.find((one) => one.fieldId === column)!;
        const to = UUID.test(String(name))
          ? { id: String(name) }
          : await nameNow(view, t, storage, field, String(name));
        if (!('id' in to)) return null;
        parts.push(to.id);
      }
    }
    return JSON.stringify(parts);
  }
  /** Records of this key, however they came: those that are live, or those
   * that are archived. */
  const ofKey = async (
    client: PoolClient,
    t: Target,
    storage: StorageTargetPayloadV1,
    key: string,
    archived: boolean,
  ) =>
    (
      await recordsOfKeys(
        client,
        storage,
        {
          entityId: t.input.entityId,
          company: t.owned ? t.input.company : null,
          columns: rows.keyOf(t)!,
          ...(archived && { archived: true }),
        },
        new Set([key]),
      )
    ).get(key) ?? [];

  /** Of these records, those whose step was undone for good, by whatever door: a
   * paper that is void, an entry that was turned back. They stay where they are,
   * and count as gone wherever a row asks whether it is here. */
  async function goneOf(
    view: RequestRuntimeView,
    t: {
      readonly input: Pick<Target['input'], 'entityId' | 'company'>;
      readonly part: Pick<Target['part'], 'step'>;
    },
    ids: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const gone = new Set<string>();
    const { step } = t.part;
    if (!step || !ids.length) return gone;
    const { entityId, company } = t.input;
    if (step.gone) {
      const storage = await storageFor(view);
      const now = await withRecordRead(pool, context(view), (client) =>
        takenIds(client, storage, entityId, ids, step.gone),
      );
      for (const [id, is] of now) if (is === 'undone') gone.add(id);
    }
    const engine = step.undoneBy && parts.engines.of(step.undoneBy.kind);
    if (engine)
      for (const recordId of ids) {
        const now = await engine.read(
          view,
          { entityId, company, recordId, rowId: null },
          step.undoneBy!.answers,
          { filled: false, search: {} },
        );
        if (now.kind === 'refused' && now.reason === 'already' && !now.planned)
          gone.add(recordId);
      }
    return gone;
  }
  const standingOnes = async <R extends { readonly id: string }>(
    view: RequestRuntimeView,
    t: Target,
    found: readonly R[],
  ): Promise<readonly R[]> => {
    const gone = await goneOf(
      view,
      t,
      found.map(({ id }) => id),
    );
    return found.filter(({ id }) => !gone.has(id));
  };

  /** What the step of a page said of a record, for its review. */
  interface Heard {
    totals: (readonly [string, string, string])[];
    missing: string[];
    moves?: readonly [string, string];
    tells?: FileTells;
  }
  /** The step of the page on the record that was just made with its lines, in
   * the same transaction: what it would do is its mark, and doing it is part of
   * a look too, which is undone. */
  function followOf(
    view: RequestRuntimeView,
    t: Target,
    record: RecordOfJob,
    mode: 'try' | 'yes',
    heard: Heard,
    said: Readonly<Record<string, string>>,
  ): RecordWithLinesFollow | undefined {
    const { step } = t.part;
    if (!step) return undefined;
    return async (_view, made) => {
      const engine = parts.engines.of(step.kind);
      if (!engine) throw new FollowRefused('This step is not available here.');
      const idOf = (part: string) =>
        rows.derived([
          'northstar.file-import.follow/v1',
          made.recordId,
          mode,
          part,
        ]);
      const thing = {
        entityId: t.input.entityId,
        company: t.input.company,
        recordId: made.recordId,
        rowId: null,
      };
      return withConfirmedStepRequest(view, idOf('request'), async (child) => {
        const answers = {
          ...said,
          operation: step.operationId,
          revision: String(made.revision),
          mode,
        };
        if (!(await engine.may(child, thing, answers)))
          throw new FollowRefused('You do not have the right to do this here.');
        const reading = await engine.read(child, thing, answers, {
          filled: true,
          search: {},
        });
        if (reading.kind !== 'review') {
          const lines = reading.kind === 'refused' ? (reading.lines ?? []) : [];
          heard.missing.push(...lines.flatMap(({ missing }) => missing ?? []));
          throw new FollowRefused(
            lines.length
              ? lines
                  .slice(0, 12)
                  .map(
                    ({ line, says }) =>
                      `Row ${String(rowsOf(record)[line - 1]?.n ?? record.n)}: ${says}`,
                  )
                  .join(' ')
              : reading.kind === 'refused'
                ? (reading.sentence ?? 'This step cannot be done here.')
                : reading.kind === 'nothing' || reading.kind === 'onward'
                  ? reading.says
                  : ('problem' in reading && reading.problem) ||
                    'This step asks for more.',
          );
        }
        const mark = digest(reading.agreed);
        const done = await reading.run({
          requestKey: idOf('step'),
          proof: null,
          carry: null,
          stillAgreed: (again) => digest(again) === mark,
        });
        if (done.kind === 'refused')
          throw new FollowRefused(
            done.sentence ?? 'This step cannot be done here.',
          );
        // Its version is what the way back starts from.
        if (done.revision === undefined)
          throw new FollowRefused(
            'It could not be read again after this step, so it is not kept.',
          );
        const { moves } = reading;
        if (moves) heard.moves = [moves.amount, moves.currency];
        if (step.known === 'byEngine') heard.tells = tellsOf(reading.parts);
        else {
          const rates = tellsOf(
            reading.parts.filter(
              (part) => part.kind === 'follows' && part.rate,
            ),
          );
          if (rates.sentences.length)
            heard.tells = { ...rates, rates: true as const };
        }
        heard.totals = reading.parts.flatMap((part) =>
          part.kind === 'totals'
            ? part.rows.map(
                ({ label, amount, currency }) =>
                  [label, amount, currency] as const,
              )
            : [],
        );
        return { mark, revision: done.revision };
      });
    };
  }

  async function checkWhole(
    view: RequestRuntimeView,
    job: BulkJob,
    t: Target,
    one: Waiting,
  ): Promise<Found> {
    const { record } = one;
    let again = 0;
    const looks = named.get(job.jobId) ?? new Map();
    named.set(job.jobId, looks);
    const asked = await byPartners(
      view,
      job,
      t,
      record,
      wholeRequest(view, job, t, one.ordinal, record, again),
      looks,
    );
    if ('why' in asked) return wrong(one, asked.why);
    let request = asked;
    const heard: Heard = { totals: [], missing: [] };
    const said = askedOf(job, t, record, request);
    const follow = followOf(view, t, record, 'try', heard, said);
    const names = t.part
      .same!.columns.map(
        (column) => t.fields.find((f) => f.fieldId === column)?.label ?? column,
      )
      .join(' and ');
    // Somebody else's record is being made on this server: it is ours next.
    const lookNow = async () => {
      let now = await withLines.look(view, request, follow);
      for (let times = 0; now.status === 'busy' && times < 20; times++)
        now = await withLines.look(view, request, follow);
      if (now.status === 'busy') throw new Moved();
      return now;
    };
    let seen = await lookNow();
    // What was posted and then taken back with its import stands in the books
    // twice, once each way: the row means a new one.
    while (t.part.step && seen.status === 'there' && seen.record) {
      if (!(await goneOf(view, t, [seen.record.recordId])).size) break;
      again++;
      const { key, source } = wholeRequest(
        view,
        job,
        t,
        one.ordinal,
        record,
        again,
      );
      request = { ...request, key, ...(source && { source }) };
      seen = await lookNow();
    }
    if (seen.status === 'there')
      return seen.other
        ? wrong(
            one,
            t.part.step?.known === 'byEngine'
              ? SAYS.backFirst
              : thereWords(seen),
          )
        : outcome(
            one,
            { k: 'same' },
            { id: numbered(job.jobId, one.ordinal), why: SAYS.same },
          );
    const storage = await storageFor(view);
    const key = await keyOfWhole(view, t, storage, request, said);
    const {
      live: found,
      archived,
      byHand,
    } = await withTrustedRequestRead(pool, context(view), async (client) => {
      const [live, archived] =
        key === null
          ? [[], []]
          : [
              await ofKey(client, t, storage, key, false),
              await ofKey(client, t, storage, key, true),
            ];
      return {
        live,
        archived,
        byHand: await archivedByHand(
          client,
          view,
          t,
          new Map([[one, archived.map(({ id }) => id)]]),
        ),
      };
    });
    const live = await standingOnes(view, t, found);
    if (live.length)
      return wrong(
        one,
        `A record with this ${names} is there already. It is not brought in a second time.`,
      );
    if (seen.status === 'doubts')
      return wrong(one, doubtsOf(record, seen.doubts));
    if (seen.status === 'refused')
      return {
        ...wrong(one, seen.reason),
        ...(heard.missing.length && {
          after: stored({
            ...one.record,
            k: 'wrong',
            miss: [...new Set(heard.missing)],
          }),
        }),
      };
    const left = byHand.get(one);
    if (left) return wrong(one, await archivedWords(queries, view, t, left));
    return outcome(
      one,
      {
        k: 'new',
        ...((archived.length || again > 0 || found.length > 0) && {
          r: true as const,
        }),
        ...(again > 0 && { b: again }),
        ...(seen.followed !== undefined && {
          after: seen.followed,
          t: heard.totals,
          ...(heard.moves && { a: heard.moves }),
          ...(heard.tells && {
            tells: {
              ...heard.tells,
              sentences: [
                ...toldBefore(t, fileOf(job).told, request),
                ...heard.tells.sentences,
              ],
            },
          }),
        }),
        kept: seen.kept,
        ...(seen.differs.length && {
          d: seen.differs
            .slice(0, 5)
            .map(
              ({ line, column, given, ours, kept }) =>
                `${line === null ? '' : `Row ${String(rowsOf(record)[line - 1]?.n ?? 0)}, `}${column ?? ''}: ${given} in the file, ${ours} by your own setup; ${kept === 'given' ? 'the file’s' : 'your setup’s'} is taken`,
            ),
        }),
      },
      {
        id: seen.recordId,
        label:
          (request.values?.[t.part.same!.columns[0]!] as string | undefined) ??
          null,
        seen: digest([seen.kept, seen.followed ?? null]),
      },
    );
  }

  // ---- An act on the company -----------------------------------------------------

  /** What a row tells an act, by its asks. */
  const actOf = (job: BulkJob, t: Target, record: RecordOfJob) => {
    const chosen = rows.chosen(
      t,
      fileOf(job).choices,
      fileOf(job).headers!.length,
    )!;
    const cells = cellsOf(record as RowOfJob);
    return Object.fromEntries(
      t.part.step!.asks.map(({ name, column }) => [
        name,
        (
          cells[chosen.findIndex((field) => field?.fieldId === column)] ?? ''
        ).trim(),
      ]),
    );
  };
  /** One act, read and done in the transaction of the caller. With `agreed` it is
   * the yes to exactly that; without, it is only tried. */
  const doAct = (
    view: RequestRuntimeView,
    { entityId, company }: { entityId: string; company: string },
    kind: string,
    answers: Readonly<Record<string, string>>,
    key: (part: string) => string,
    agreed?: string,
  ): Promise<
    | { readonly mark: string; readonly tells: FileTells }
    | { readonly refused: StepRefused }
  > =>
    withConfirmedStepRequest(view, key('request'), async (child) => {
      const engine = parts.engines.of(kind as StepEngineKind);
      const thing = { entityId, company, recordId: company, rowId: null };
      const no = (reason: string, sentence?: string) => ({
        refused: {
          kind: 'refused' as const,
          reason,
          ...(sentence && { sentence }),
        },
      });
      if (!engine) return no('unavailable', SAYS.notNow);
      if (!(await engine.may(child, thing, answers))) return no('notAllowed');
      const reading = await engine.read(child, thing, answers, {
        filled: true,
        search: {},
      });
      if (reading.kind !== 'review')
        return reading.kind === 'refused'
          ? { refused: reading }
          : no(
              'unavailable',
              reading.kind === 'nothing' ? reading.says : undefined,
            );
      const mark = digest(reading.agreed);
      if (agreed !== undefined && mark !== agreed)
        return no('changed', SAYS.otherwise);
      const done = await reading.run({
        requestKey: key('step'),
        proof: null,
        carry: null,
        stillAgreed: (again) => digest(again) === mark,
      });
      return done.kind === 'refused'
        ? { refused: done }
        : { mark, tells: tellsOf(reading.parts) };
    });
  const actKey =
    (job: BulkJob, ordinal: number, mode: 'try' | 'yes' | 'back') =>
    (part: string) =>
      rows.derived([
        'northstar.file-import.act/v1',
        job.jobId,
        ordinal,
        mode,
        part,
      ]);

  async function checkAct(
    view: RequestRuntimeView,
    job: BulkJob,
    t: Target,
    one: Waiting,
  ): Promise<Found> {
    const act = actOf(job, t, one.record);
    let came: Awaited<ReturnType<typeof doAct>>;
    try {
      came = await rehearseConfirmedSteps(
        pool,
        context(view),
        randomUUID(),
        () =>
          doAct(
            view,
            t.input,
            t.part.step!.kind,
            act,
            // Every look is one of its own; nothing of it stands.
            (part) => rows.derived([randomUUID(), one.ordinal, part]),
          ),
      );
    } catch (error) {
      if (uncertainFailure(error)) throw error;
      return wrong(one, booksRefused(error) ?? SAYS.notNow);
    }
    if ('refused' in came) {
      const { reason, sentence } = came.refused;
      return reason === 'already'
        ? outcome(
            one,
            { k: 'same' },
            {
              id: numbered(job.jobId, one.ordinal),
              why: sentence ?? SAYS.same,
            },
          )
        : wrong(
            one,
            sentence ??
              (reason === 'notAllowed'
                ? SAYS.mayNot
                : 'It cannot be done here.'),
          );
    }
    return outcome(
      one,
      {
        k: 'new',
        act,
        after: came.mark,
        ...(came.tells.sentences.length && { tells: came.tells }),
      },
      {
        label: Object.values(act).slice(0, 2).join(' ').slice(0, 300),
        seen: digest([came.mark]),
      },
    );
  }

  /** The yes to one row, or its way back, with its mark. */
  async function pressAct(
    view: RequestRuntimeView,
    job: BulkJob,
    ordinal: number,
    kind: string,
    answers: Readonly<Record<string, string>>,
    agreed?: string,
  ): Promise<BulkMark> {
    const { entityId } = fileOf(job);
    const back = job.undoOf !== null;
    const no = ({ reason, sentence }: StepRefused): BulkMark =>
      reason === 'already'
        ? back
          ? { ordinal, state: 'done', revision: 1 }
          : { ordinal, state: 'skipped', why: SAYS.addedMeanwhile }
        : {
            ordinal,
            state: back ? 'skipped' : 'failed',
            why: (
              sentence ?? (reason === 'notAllowed' ? SAYS.mayNot : SAYS.notNow)
            ).slice(0, 1990),
          };
    try {
      await commitConfirmedSteps(
        pool,
        context(view),
        randomUUID(),
        async () => {
          const came = await doAct(
            view,
            { entityId, company: job.companyId },
            kind,
            answers,
            actKey(job, ordinal, back ? 'back' : 'yes'),
            agreed,
          );
          if ('refused' in came) throw new StaysAsItIs(came.refused);
          await withRecordWrite(pool, context(view), (client) =>
            client.query('SELECT platform.bulk_job_mark($1,$2,$3)', [
              job.companyId,
              job.jobId,
              JSON.stringify([{ ordinal, state: 'done', revision: 1 }]),
            ]),
          );
        },
      );
      return { ordinal, state: 'done', revision: 1 };
    } catch (error) {
      if (error instanceof StaysAsItIs) return no(error.refused);
      if (uncertainFailure(error)) throw error;
      return no({
        kind: 'refused',
        reason: 'refused',
        sentence: booksRefused(error) ?? SAYS.notNow,
      });
    }
  }

  // ---- The yes: what is written ------------------------------------------------

  const originOf = (
    client: PoolClient,
    t: Target,
    job: BulkJob,
    records: readonly {
      readonly e: string;
      readonly r: string;
      readonly n: number;
      readonly w?: readonly unknown[];
    }[],
  ) => {
    const file = fileOf(job);
    return records.length
      ? client.query(
          'SELECT platform.record_file_import($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [
            job.jobId,
            file.entityId,
            t.owned ? job.companyId : null,
            file.name,
            file.sha256,
            JSON.stringify(records),
            file.page,
            file.step?.run ?? null,
            file.step?.undo ?? null,
          ],
        )
      : null;
  };

  async function together(
    client: PoolClient,
    view: RequestRuntimeView,
    job: BulkJob,
    taken: readonly BulkTaken[],
    goOn: () => boolean,
  ): Promise<readonly BulkMark[]> {
    if (job.undoOf) return takeBack(client, view, job, taken);
    const file = fileOf(job);
    const t = await targetOf(view, job);
    const storage = await storageFor(view);
    const chosen = rows.chosen(t, file.choices, file.headers!.length)!;
    await hold(client, view, t);
    const marks: BulkMark[] = [];
    const origins: { e: string; r: string; n: number; w?: unknown[] }[] = [];
    const mark = (
      { ordinal }: BulkTaken,
      state: BulkMark['state'],
      more: Partial<BulkMark> = {},
    ) => marks.push({ ordinal, state, ...more });
    // What is missing by name, as it is now; then what the rows bring that
    // somebody added since, also by hand.
    const names: Names = new Map();
    const linked = new Map<number, Linked>();
    const wanted: BulkTaken[] = [];
    // Looking for a missing name takes long, and a row must not stay behind once
    // its name is made. So names are looked for a while, and the rows that got
    // so far are written to their end; the others are the next piece's. The
    // first row always: a piece that did nothing would come again.
    const naming = taken.some((one) => {
      const { k, m } = recordOf(one);
      return k === 'new' && Object.keys(m ?? {}).length > 0;
    });
    const began = performance.now();
    const some: BulkTaken[] = [];
    for (const one of taken) {
      if (naming && some.length && performance.now() - began > NAMING) break;
      some.push(one);
      const { k, l, m } = recordOf(one);
      if (k !== 'new') continue;
      const more = await namesOf(
        client,
        view,
        t,
        storage,
        names,
        true,
        m ?? {},
      );
      if (typeof more === 'string') mark(one, 'failed', { why: more });
      else {
        linked.set(one.ordinal, { ...l, ...more });
        wanted.push(one);
      }
    }
    const since = await standing(
      client,
      view,
      t,
      storage,
      file,
      wanted.map(asWaiting),
      linked,
    );
    /** Rows for which a name is made here. */
    const making = new Set<number>();
    const makes = (fieldId: string, name: string) => {
      const now = names.get(`${fieldId} ${foldedKey(name)}`);
      return now !== undefined && 'make' in now && now.make;
    };
    const fresh: { one: BulkTaken; links: Linked }[] = [];
    for (const [at, one] of some.entries()) {
      if (at > 0 && !naming && !goOn()) break;
      const record = recordOf(one);
      if (record.k === 'change') {
        const came = await rows.replace(client, 'commit', view, t, {
          row: one.ordinal + 1,
          id: one.recordId,
          revision: one.revision,
          name: '',
          changes: [],
          patch: record.p ?? {},
          before: [],
          stood: {},
        });
        if (typeof came === 'string')
          mark(one, came === SAYS.changedMeanwhile ? 'skipped' : 'failed', {
            why: came,
          });
        else {
          mark(one, 'done', { revision: came.revision });
          origins.push({
            e: file.entityId,
            r: one.recordId,
            n: record.n,
            w: Object.entries(one.before).map(([f], at) => ({
              f,
              l: record.s?.[at]?.[0] ?? f,
              v: (record.s?.[at]?.[1] ?? '').slice(0, 200),
            })),
          });
        }
        continue;
      }
      const links = linked.get(one.ordinal);
      if (!links) continue;
      const is = since.get(one.ordinal)!;
      if (!('id' in is && is.id === one.recordId)) {
        mark(one, 'skipped', {
          why: 'why' in is ? is.why.slice(0, 1990) : SAYS.addedMeanwhile,
        });
        continue;
      }
      if (record.m) {
        if (Object.keys(record.m).some((id) => makes(id, record.m![id]!)))
          making.add(one.ordinal);
        const made = await makeMissing(
          client,
          view,
          t,
          storage,
          'commit',
          job.jobId,
          one.ordinal,
          record.m,
          names,
        );
        if (typeof made === 'string') {
          mark(one, 'failed', { why: made });
          continue;
        }
        for (const { e, r } of made) origins.push({ e, r, n: record.n });
      }
      fresh.push({ one, links });
    }
    if (fresh.length) {
      const came = await rows.create(client, 'commit', view, t, {
        jobId: job.jobId,
        headers: file.headers!,
        chosen,
        file: saidOf(file),
        rows: fresh.map(({ one, links }) => ({
          ordinal: one.ordinal,
          id: one.recordId,
          cells: cellsOf(recordOf(one) as RowOfJob),
          links,
          seen: one.seen!,
        })),
        ...(!naming && { goOn }),
      });
      for (const { one } of fresh) {
        const is = came.get(one.ordinal);
        if (!is) continue;
        if ('why' in is) mark(one, 'failed', { why: is.why });
        else {
          mark(one, 'done', { revision: is.revision });
          const { n } = recordOf(one);
          origins.push(
            { e: file.entityId, r: one.recordId, n },
            ...rows
              .kindIds(one.recordId, file.kindType, file.kinds ?? [])
              .map(({ e, r }) => ({ e, r, n })),
          );
        }
      }
    }
    // A name that was made for a row which then failed was made for nobody.
    const done = new Set(
      marks
        .filter(({ state }) => state === 'done')
        .map(({ ordinal }) => ordinal),
    );
    const orphan = [...making].some((ordinal) => !done.has(ordinal));
    if (orphan && taken.length > 1) throw new Together();
    if (orphan) throw new RowFailed(marks);
    await originOf(client, t, job, origins);
    return marks;
  }

  /** A record with lines has its own transaction, its writer's; what it was made
   * from and its mark are written in it. */
  function one(
    view: RequestRuntimeView,
    job: BulkJob,
    taken: BulkTaken,
  ): Promise<BulkMark | null> | undefined {
    const { step } = fileOf(job);
    if (step?.act) {
      const own = (job.undoOf
        ? taken.before
        : taken.after) as unknown as RecordOfJob;
      return pressAct(
        view,
        job,
        taken.ordinal,
        rowStepNow(view, fileOf(job).entityId, step.run, step.kind)?.kind ?? '',
        {
          ...own.act,
          ...(job.undoOf && { way: 'back' }),
        },
        job.undoOf ? undefined : own.after,
      );
    }
    if (job.undoOf && step) return undoStep(view, job, taken);
    const record = recordOf(taken);
    if (job.undoOf || !(record.rows || step) || record.k !== 'new')
      return undefined;
    return (async (): Promise<BulkMark | null> => {
      const { ordinal } = taken;
      const t = await targetOf(view, job);
      const request = await byPartners(
        view,
        job,
        t,
        record,
        wholeRequest(view, job, t, ordinal, record),
      );
      if ('why' in request)
        return { ordinal, state: 'failed', why: request.why.slice(0, 1990) };
      let revision = 1;
      const said = askedOf(job, t, record, request);
      const follow = followOf(
        view,
        t,
        record,
        'yes',
        { totals: [], missing: [] },
        said,
      );
      // The page has another step now than when it was checked.
      if (Boolean(follow) !== (record.after !== undefined))
        return { ordinal, state: 'failed', why: SAYS.otherwise };
      /** With a step, a record of this key that was undone for good is no other
       * one: the step's engine is asked, in the same transaction. */
      const alone: RecordWithLinesFollow | undefined =
        follow &&
        (async (_view, came) => {
          const storage = await storageFor(view);
          const key = await keyOfWhole(view, t, storage, request, said);
          const others =
            key === null
              ? []
              : (
                  await withRecordRead(pool, context(view), (client) =>
                    ofKey(client, t, storage, key, false),
                  )
                )
                  .map(({ id }) => id)
                  .filter((id) => id !== came.recordId);
          const gone = await goneOf(view, t, others);
          if (others.some((id) => !gone.has(id))) throw new KeyUsed();
          return follow(view, came);
        });
      const made = await withLines
        .make(view, request, {
          kept: record.kept!,
          ...(alone && { follow: { run: alone, mark: record.after! } }),
          beside: async (client, came) => {
            const own = client as PoolClient;
            const storage = await storageFor(view);
            const key = await keyOfWhole(view, t, storage, request, said);
            const live =
              key === null || t.part.step
                ? []
                : await ofKey(own, t, storage, key, false);
            if (live.some(({ id }) => id !== came.recordId))
              throw new KeyUsed();
            revision = came.revision;
            await originOf(own, t, job, [
              { e: t.input.entityId, r: came.recordId, n: record.n },
              ...came.lines.map((line, at) => ({
                e: line.entityId,
                r: line.recordId,
                n: rowsOf(record)[at]!.n,
              })),
            ]);
            await own.query('SELECT platform.bulk_job_mark($1,$2,$3)', [
              job.companyId,
              job.jobId,
              JSON.stringify([
                { ordinal, state: 'done', revision: came.revision },
              ]),
            ]);
          },
        })
        .catch((error: unknown) => {
          for (let one = error; one instanceof Error; one = one.cause)
            if (one instanceof KeyUsed) return null;
          throw error;
        });
      if (made === null)
        return { ordinal, state: 'skipped', why: SAYS.addedMeanwhile };
      switch (made.status) {
        case 'made':
          return { ordinal, state: 'done', revision };
        case 'there':
          // Our own press whose answer was lost has its mark already.
          return { ordinal, state: 'skipped', why: SAYS.addedMeanwhile };
        case 'busy':
          return made.waiting ? { ordinal, state: 'alone' } : null;
        case 'doubts':
          return {
            ordinal,
            state: 'failed',
            why: doubtsOf(record, made.doubts),
          };
        case 'refused':
          return { ordinal, state: 'failed', why: made.reason };
        case 'changed':
          return { ordinal, state: 'failed', why: SAYS.otherwise };
      }
    })();
  }

  // ---- Taking it back -----------------------------------------------------------

  /** What rests on what the step did to these, so that it stays: its own word. */
  const heldBy = async (
    view: RequestRuntimeView,
    job: BulkJob,
    records: readonly RecordOfJob[],
    own?: ReadonlySet<string>,
  ): Promise<string | null> => {
    const { step, entityId } = fileOf(job);
    const kind =
      step && (step.kind ?? rowStepNow(view, entityId, step.run)?.kind);
    const { holds } = (kind && parts.engines.of(kind)) || {};
    if (!holds) return null;
    const thing = {
      entityId,
      company: job.companyId,
      recordId: null,
      rowId: null,
    };
    const moved = new Set(records.map(({ a }) => a?.[1] ?? null));
    const said = new Set<string>();
    for (const currency of moved) {
      const word = await holds(view, thing, currency, own);
      if (word) said.add(word);
    }
    return said.size ? [...said].join(' ') : null;
  };
  /** A record whose step was run is not archived: it is undone by the step's own
   * way back, in a transaction of its own, with the word that it went and its
   * mark. What cannot be undone stays, in the engine's words. */
  async function undoStep(
    view: RequestRuntimeView,
    job: BulkJob,
    { ordinal, recordId, revision, before }: BulkTaken,
  ): Promise<BulkMark | null> {
    const { entityId, step, undoDay } = fileOf(job);
    // Only one that stayed because its month was closed has another day.
    const later =
      (before as unknown as Partial<RecordOfJob>).late === true && undoDay;
    const stays = (why: string = SAYS.notAsLeft, closed = false): BulkMark => ({
      ordinal,
      state: 'skipped',
      why: why.slice(0, 1990),
      ...((closed || later) && { stays: 'closed' as const }),
    });
    const now = rowStepNow(view, entityId, step!.run, step!.kind);
    const engine =
      now?.undoneBy && parts.engines.of(now.undoneBy.kind as StepEngineKind);
    const idOf = (part: string) =>
      rows.derived(['northstar.file-import.undo/v1', job.jobId, ordinal, part]);
    const undone = async (
      child: RequestRuntimeView,
    ): Promise<StepRefused | null> => {
      const no = (reason: string, sentence: string): StepRefused => ({
        kind: 'refused',
        reason,
        sentence,
      });
      const undo = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).some(
        (one) => one.operationId === step!.undo && one.lifecycle === 'active',
      );
      if (!undo || (!now && step!.undo === step!.run))
        return no('changed', SAYS.notNow);
      if (now?.undoneBy) {
        if (!engine) return no('unavailable', SAYS.notNow);
        const thing = {
          entityId,
          company: job.companyId,
          recordId,
          rowId: null,
        };
        const answers =
          later && now.undoneBy.day
            ? { [now.undoneBy.day]: later }
            : now.undoneBy.answers;
        if (!(await engine.may(child, thing, answers)))
          return no('notAllowed', SAYS.mayNotUndo);
        const reading = await engine.read(child, thing, answers, {
          filled: true,
          search: {},
        });
        // Somebody took this one back by hand: it is done.
        if (reading.kind === 'refused' && reading.reason === 'already')
          throw new DoneAlready();
        if (reading.kind !== 'review')
          return reading.kind === 'refused'
            ? reading
            : no('changed', SAYS.notAsLeft);
        const mark = digest(reading.agreed);
        const done = await reading.run({
          requestKey: idOf('undo'),
          proof: null,
          carry: null,
          stillAgreed: (again) => digest(again) === mark,
        });
        return done.kind === 'refused' ? done : null;
      }
      const input = { recordId, expectedRevision: revision, arguments: {} };
      const done = await operations.invoke(
        child,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: step!.undo!,
          input,
          confirmationGrant: mediation.issueOrdinaryGrant(
            child,
            step!.undo!,
            input,
          ),
          idempotencyKey: idOf('undo'),
        },
        mediation.issueInvocation(child, 'UI', job.companyId),
      );
      return done.outcome === 'succeeded'
        ? null
        : no('changed', SAYS.notAsLeft);
    };
    // Somebody took this one back by hand, by its own button: it is done.
    if (
      now?.gone &&
      (
        await goneOf(
          view,
          { input: { entityId, company: job.companyId }, part: { step: now } },
          [recordId],
        )
      ).size
    )
      return { ordinal, state: 'done' };
    const held = await heldBy(view, job, [before as unknown as RecordOfJob]);
    if (held) return stays(held);
    try {
      await commitConfirmedSteps(
        pool,
        context(view),
        randomUUID(),
        async () => {
          await withConfirmedStepRequest(
            view,
            idOf('request'),
            async (child) => {
              const why = await undone(child);
              // What was begun of it goes with the transaction, in which nothing
              // can be asked any more where the database itself said no.
              if (why !== null) throw new StaysAsItIs(why);
            },
          );
          await withRecordWrite(pool, context(view), async (client) => {
            await client.query('SELECT platform.return_file_import($1,$2)', [
              job.undoOf,
              JSON.stringify([{ e: entityId, r: recordId }]),
            ]);
            await client.query('SELECT platform.bulk_job_mark($1,$2,$3)', [
              job.companyId,
              job.jobId,
              JSON.stringify([{ ordinal, state: 'done' }]),
            ]);
          });
        },
      );
      return { ordinal, state: 'done' };
    } catch (error) {
      if (error instanceof StaysAsItIs) {
        const { reason, sentence } = error.refused;
        return stays(
          sentence ??
            {
              notAllowed: SAYS.mayNotUndo,
              unavailable: SAYS.notNow,
            }[reason],
          reason === 'closed',
        );
      }
      if (error instanceof SemanticOperationPolicyDeniedError)
        return stays(SAYS.mayNotUndo);
      if (error instanceof DoneAlready) return { ordinal, state: 'done' };
      // It ended without an answer, or something else holds what it needs.
      if (uncertainFailure(error)) throw error;
      const { sentence } = error as { readonly sentence?: unknown };
      return stays(
        typeof sentence === 'string'
          ? sentence
          : closedMonth(error)
            ? SAYS.monthClosed
            : (booksRefused(error) ?? undefined),
      );
    }
  }

  async function takeBack(
    client: PoolClient,
    view: RequestRuntimeView,
    job: BulkJob,
    taken: readonly BulkTaken[],
  ): Promise<readonly BulkMark[]> {
    const file = fileOf(job);
    const { entityId } = file;
    const storage = await storageFor(view);
    const owned = Boolean(
      operationOf(view, 'createRecordEffect', entityId)?.inputContract
        ?.systemInput,
    );
    const company = owned ? job.companyId : null;
    const lineType = fileLines(storage, file);
    const marks: BulkMark[] = [];
    const made = taken
      .filter((one) => Object.keys(one.after).length === 0)
      .map((one) => {
        const record = one.before as unknown as RecordOfJob;
        return {
          taken: one,
          record,
          lines:
            lineType && record.rows
              ? lineIdsOf(one.recordId, lineType, record.rows.length)
              : [],
          kinds: rows.kindIds(one.recordId, file.kindType, file.kinds ?? []),
        };
      });
    const ids = made.map(({ taken: { recordId } }) => recordId);
    const beside = made.flatMap(({ lines, kinds }) => [
      ...lines,
      ...kinds.map(({ r }) => r),
    ]);
    const named = await withModuleRuntimeRole(client, async () => {
      for (const id of [...ids, ...beside].sort())
        await lockForMerge(client, id);
      return usesOf(client, storage, entityId, ids, beside);
    });
    const since = () =>
      happenedSince(
        client,
        view,
        job.companyId,
        made.flatMap(({ taken: { recordId, revision }, lines, kinds }) => [
          { e: entityId, r: recordId, revision },
          ...lines.map((r) => ({ e: lineType!, r, revision: 1 })),
          ...kinds.map(({ e, r }) => ({ e, r, revision: 1 })),
        ]),
      );
    const before = await since();
    const gone: { e: string; r: string }[] = [];
    for (const one of made) {
      const { ordinal, recordId, revision } = one.taken;
      const stays = (why: string) =>
        marks.push({ ordinal, state: 'skipped', why: why.slice(0, 1990) });
      const use = named.get(recordId);
      if (use) {
        stays(await usedWords(view, job.companyId, use));
        continue;
      }
      const parts_ = [
        ...one.lines.map((r) => ({ entityId: lineType!, recordId: r })),
        ...one.kinds.map(({ e, r }) => ({ entityId: e, recordId: r })),
        { entityId, recordId },
      ];
      const what = sinceWords(parts_, before);
      if (what) {
        stays(
          typeof what === 'string'
            ? what
            : 'Something has happened with it since.',
        );
        continue;
      }
      const back = await takenSavepoint(client, 'file_job_back');
      let refused: string | null = null;
      for (const [step, part] of parts_.entries()) {
        refused = await archiveMade(
          { operations, mediation },
          view,
          company,
          part,
          {
            // What came in with it is as the import left it, or it stays.
            revision: String(part.recordId === recordId ? revision : 1),
            archived: false,
          },
          recordWriterRequestKey('commit', job.jobId, 1, ordinal, step + 1),
        );
        if (refused) break;
      }
      if (refused) {
        await back();
        stays(refused);
      } else {
        marks.push({ ordinal, state: 'done', revision: revision + 1 });
        gone.push(
          ...parts_.map((part) => ({ e: part.entityId, r: part.recordId })),
        );
      }
      await client.query('RELEASE SAVEPOINT file_job_back');
    }
    // Whoever named one of these, or worked on it, in between: all anew.
    if (made.length) {
      const late = await withModuleRuntimeRole(client, () =>
        usesOf(
          client,
          storage,
          entityId,
          gone.filter(({ e }) => e === entityId).map(({ r }) => r),
          beside,
        ),
      );
      const after = await since();
      if (
        late.size ||
        gone.some(({ r }) =>
          [...(after.get(r) ?? [])].some((what) => what !== 'changed'),
        )
      )
        throw new NamedMeanwhile();
    }
    gone.push(...(await emptyNames(client, view, job, storage, made, marks)));
    if (gone.length)
      await client.query('SELECT platform.return_file_import($1,$2)', [
        job.undoOf,
        JSON.stringify(gone),
      ]);
    // What a row changed gets its old values back, at the revision it left.
    const edit = operationOf(view, 'updateRecordEffect', entityId);
    for (const one of taken) {
      if (Object.keys(one.after).length === 0) continue;
      const input = {
        recordId: one.recordId,
        expectedRevision: one.revision,
        patch: one.after,
      };
      try {
        if (!edit) throw new Error('No edit');
        const done = await rowPastOthers(() =>
          withRecordWriterChildRequest(
            view,
            (child) =>
              operations.invoke(
                child,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: edit.operationId,
                  input,
                  confirmationGrant:
                    edit.confirmation === 'humanRequired'
                      ? mediation.issueOrdinaryGrant(
                          child,
                          edit.operationId,
                          input,
                        )
                      : null,
                  idempotencyKey: recordWriterRequestKey(
                    'commit',
                    job.jobId,
                    1,
                    one.ordinal,
                    1,
                  ),
                },
                mediation.issueInvocation(child, 'UI', company),
              ),
            'once',
          ),
        );
        marks.push(
          done.outcome === 'succeeded'
            ? {
                ordinal: one.ordinal,
                state: 'done',
                revision: done.readBack?.revision ?? null,
              }
            : {
                ordinal: one.ordinal,
                state: 'failed',
                why: 'It could not be changed back.',
              },
        );
      } catch (error) {
        if (
          error instanceof ModuleRuntimeInterpreterError &&
          error.code === 'MODULE_REVISION_CONFLICT'
        )
          marks.push({
            ordinal: one.ordinal,
            state: 'skipped',
            why: HAPPENED.changed!,
          });
        else if (
          error instanceof ModuleRuntimeInterpreterError &&
          !error.providerMetadata
        )
          marks.push({
            ordinal: one.ordinal,
            state: 'failed',
            why:
              rows.refusal(error).slice(0, 1990) ||
              'It could not be changed back.',
          });
        else throw error;
      }
    }
    return marks;
  }

  /** The live record that this very import made for a name; none: somebody added
   * it by hand, or another file did, and it is not this one's to take away. */
  async function madeByThis(
    client: PoolClient,
    view: RequestRuntimeView,
    t: Target,
    storage: StorageTargetPayloadV1,
    entityId: string,
    name: string,
    /** A record that came in with it. */
    { recordId }: BulkTaken,
  ): Promise<string | null> {
    for (let again = 0; ; again++) {
      const id = madeId(view, t, entityId, name, again);
      const there = (await takenIds(client, storage, entityId, [id])).get(id);
      if (there === undefined) return null;
      if (there !== 'stands') continue;
      // One import has one moment; the database tells no page its ID.
      const { rowCount } = await client.query(
        `SELECT FROM platform.file_import_of($1, $2, $3, $4) n
           JOIN platform.file_import_of($5, $6, $3, $7) own
             ON (n.imported_at, n.file_name) = (own.imported_at, own.file_name)`,
        [
          readRightOf(view, entityId),
          entityId,
          t.input.company,
          id,
          t.part.permissionId,
          t.input.entityId,
          recordId,
        ],
      );
      return rowCount ? id : null;
    }
  }

  /** Records that were made only because a row named them go with the last row
   * that did, if nothing else rests on them. */
  async function emptyNames(
    client: PoolClient,
    view: RequestRuntimeView,
    job: BulkJob,
    storage: StorageTargetPayloadV1,
    made: readonly {
      readonly taken: BulkTaken;
      readonly record: RecordOfJob;
    }[],
    marks: readonly BulkMark[],
  ): Promise<readonly { e: string; r: string }[]> {
    const done = new Set(
      marks
        .filter(({ state }) => state === 'done')
        .map(({ ordinal }) => ordinal),
    );
    const t = await targetOf(view, job).catch(() => null);
    if (!t) return [];
    const wanted = new Map<
      string,
      { e: string; name: string; taken: BulkTaken }
    >();
    for (const { taken, record } of made)
      if (done.has(taken.ordinal))
        for (const [fieldId, name] of Object.entries(record.m ?? {})) {
          const e = t.fields.find((one) => one.fieldId === fieldId)?.linkTo;
          if (e) wanted.set(`${e} ${foldedKey(name)}`, { e, name, taken });
        }
    const gone: { e: string; r: string }[] = [];
    for (const { e, name, taken } of wanted.values()) {
      const r = await madeByThis(client, view, t, storage, e, name, taken);
      if (r === null) continue;
      const uses = await withModuleRuntimeRole(client, async () => {
        await lockForMerge(client, r);
        return usesOf(client, storage, e, [r]);
      });
      if (uses.size) continue;
      if (
        (
          await happenedSince(client, view, job.companyId, [
            { e, r, revision: 1 },
          ])
        ).size
      )
        continue;
      const back = await takenSavepoint(client, 'file_job_name');
      const refused = await archiveMade(
        { operations, mediation },
        view,
        operationOf(view, 'createRecordEffect', e)?.inputContract?.systemInput
          ? job.companyId
          : null,
        { entityId: e, recordId: r },
        { revision: '1', archived: false },
        recordWriterRequestKey(
          'commit',
          job.jobId,
          1,
          taken.ordinal,
          30 + gone.length,
        ),
      );
      if (refused) await back();
      else gone.push({ e, r });
      await client.query('RELEASE SAVEPOINT file_job_name');
    }
    return gone;
  }

  const usedWords = async (
    view: RequestRuntimeView,
    company: string,
    use: { readonly entityId: string; readonly recordId: string },
  ) => {
    const label =
      (
        await readRecordLabels(
          queries,
          view,
          use.entityId,
          [use.recordId],
          company,
        ).catch(() => new Map<string, string>())
      ).get(use.recordId) ?? UNTITLED_RECORD;
    return `Used by ${typeLabel(view, use.entityId) ?? 'another record'}: ${label}.`;
  };

  // ---- What the page shows -------------------------------------------------------

  /** A review never changes once it is shown: it is added up once. */
  const reviews = new Map<string, Promise<FileJobReview>>();
  function reviewOf(
    view: RequestRuntimeView,
    t: Target,
    job: BulkJob,
  ): Promise<FileJobReview> {
    const key = `${job.jobId} ${String(job.skipped)}`;
    let found = reviews.get(key);
    if (!found) {
      found = reviewNow(view, t, job);
      found.catch(() => reviews.delete(key));
      reviews.set(key, found);
      if (reviews.size > 20) reviews.delete(reviews.keys().next().value!);
    }
    return found;
  }
  async function reviewNow(
    view: RequestRuntimeView,
    t: Target,
    job: BulkJob,
  ): Promise<FileJobReview> {
    const file = fileOf(job);
    const headers = file.headers!;
    const chosen = rows.chosen(t, file.choices, headers.length)!;
    const count: Record<Kind, number> = {
      waits: 0,
      new: 0,
      change: 0,
      same: 0,
      wrong: 0,
    };
    let again = 0;
    const lines = { records: 0 };
    const makes = new Map<string, Set<string>>();
    const sums = new Map<
      number,
      { sum: ExactDecimal; filled: ExactDecimal; without: number }
    >();
    const comes = new Map<string, ExactDecimal>();
    const books = movesTogether();
    const missing = new Set<string>();
    const called: { row: number; key: Record<string, string> }[] = [];
    const tells: FileTells[] = [];
    const told = new Set<string>();
    /** How many there are of each choice, where rows make no record. */
    const kinds = new Map<number, Map<string, number>>();
    const examples: { row: number; cells: string[]; more?: number }[] = [];
    const changes: FileJobReview['changes'][number][] = [];
    const differs: string[] = [];
    let differing = 0;
    const own = new Set(t.lines?.fieldIds);
    for await (const some of allOf(view, job, ['open', 'skipped']))
      for (const each of some) {
        const record = recordOf(each);
        const { k } = record;
        count[k]++;
        if (record.r) again++;
        for (const one of record.miss ?? []) missing.add(one);
        if (k !== 'new' && k !== 'change') continue;
        books.add(record);
        if (record.tells) {
          // What many say alike stands there once.
          const sentences = record.tells.sentences.filter(
            (one) => !told.has(one),
          );
          for (const one of sentences) told.add(one);
          if (
            (sentences.length || record.tells.tables.length) &&
            (tells.length < TOLD || record.tells.rates)
          )
            tells.push({ sentences, tables: record.tells.tables });
        }
        const all = (record.rows ?? [record as RowOfJob]).map(cellsOf);
        lines.records += record.rows?.length ?? 0;
        for (const [fieldId, name] of Object.entries(record.m ?? {}))
          makes.set(
            fieldId,
            (makes.get(fieldId) ?? new Set()).add(foldedKey(name)),
          );
        if (record.d) {
          differing++;
          if (differs.length < 5)
            differs.push(...record.d.slice(0, 5 - differs.length));
        }
        // What follows says itself what it comes to.
        for (const [label, amount, currency] of record.t ?? []) {
          const key = JSON.stringify([label, currency]);
          comes.set(
            key,
            add(comes.get(key) ?? ZERO, parseStoredNumber(amount) ?? ZERO),
          );
        }
        if (record.act)
          for (const [at, field] of chosen.entries()) {
            if (!field?.options) continue;
            const own = kinds.get(at) ?? new Map<string, number>();
            const is = rows.cellWords(field, all[0]![at]!);
            kinds.set(at, own.set(is, (own.get(is) ?? 0) + 1));
          }
        for (const [at, field] of chosen.entries()) {
          if (field?.currency === undefined) continue;
          if (record.t && field.fieldId === t.part.sides?.amount) continue;
          const now = sums.get(at) ?? { sum: ZERO, filled: ZERO, without: 0 };
          // What the record says once stands on each of its rows.
          for (const cells of t.lines && !own.has(field.fieldId)
            ? all.slice(0, 1)
            : all) {
            const value = parseStoredNumber(cells[at]!);
            if (value) now.sum = add(now.sum, value);
            else if (record.f?.[field.fieldId]) {
              now.without++;
              now.filled = add(
                now.filled,
                parseStoredNumber(record.f[field.fieldId]!) ?? ZERO,
              );
            }
          }
          sums.set(at, now);
        }
        if (k === 'new' && t.part.step?.asks.some(({ before }) => before))
          if (t.part.same)
            called.push({
              row: record.n,
              key: Object.fromEntries(
                t.part.same.columns.map((column) => {
                  const at = chosen.findIndex((f) => f?.fieldId === column);
                  return [
                    column,
                    all.map((cells) => cells[at] ?? '').find(Boolean) ?? '',
                  ];
                }),
              ),
            });
        if (k === 'new' && examples.length < 5)
          examples.push({
            row: record.n,
            cells: chosen.flatMap((field, at) =>
              field ? [rows.cellWords(field, all[0]![at]!)] : [],
            ),
            ...(all.length > 1 && { more: all.length - 1 }),
          });
        if (k === 'change' && changes.length < 5)
          changes.push({
            row: record.n,
            name: each.label ?? '',
            changes: (record.s ?? []).map(([label, from, to]) => ({
              label,
              from,
              to,
            })),
          });
      }
    const beside = count.new
      ? await withTrustedRequestRead(pool, context(view), (client) =>
          besideEarlier(client, t),
        )
      : null;
    const otherDay = called.length
      ? await inWithAnotherDay(
          (ask) => withTrustedRequestRead(pool, context(view), ask),
          t,
          await storageFor(view),
          called,
          (ids) => goneOf(view, t, ids),
        )
      : null;
    return {
      new: count.new,
      change: count.change,
      again,
      same: count.same,
      wrong: count.wrong,
      ...(t.lines && { lines: lines.records }),
      makes: [...makes].map(([fieldId, names]) => ({
        label: t.fields.find((f) => f.fieldId === fieldId)!.label,
        count: names.size,
      })),
      columns: chosen.flatMap((field) => (field ? [field.label] : [])),
      examples,
      changes,
      differs: { records: differing, some: differs },
      ...(t.part.step && { does: t.part.step.says, ...books.said() }),
      ...(missing.size && { missing: [...missing].sort().slice(0, LISTED) }),
      ...(comes.size && {
        follows: [...comes].map(([key, sum]) => {
          const [label, currency] = JSON.parse(key) as [string, string];
          return {
            label,
            currency,
            sum: rows.cellWords(
              { kind: 'moneyFieldType', currency } as never,
              toDecimalString(sum),
            ),
          };
        }),
      }),
      totals: [...sums].map(([at, { sum, filled, without }]) => ({
        label: chosen[at]!.label,
        currency: file.currencies?.[at] ?? null,
        sum: rows.cellWords(chosen[at]!, toDecimalString(sum)),
        ...(without > 0 && {
          filled: {
            records: without,
            sum: rows.cellWords(chosen[at]!, toDecimalString(filled)),
          },
        }),
      })),
      typed: file.typed ?? [],
      ...((tells.length > 0 || kinds.size > 0) && {
        tells: [
          ...[...kinds].map(([at, own]) => ({
            sentences: [],
            tables: [
              {
                title: `By ${chosen[at]!.label}`,
                columns: [chosen[at]!.label, 'How many'],
                rows: [...own].map(([word, count]) => [word, String(count)]),
              },
            ],
          })),
          ...tells,
        ],
      }),
      notes: [
        ...(file.notes ?? []),
        ...(beside ? [beside] : []),
        ...(otherDay ? [otherDay] : []),
      ],
      leftOut: file.leftOut ?? [],
      leftOutCount: file.leftOutCount ?? 0,
      ignored: headers.filter((_, at) => !chosen[at]),
    };
  }
  async function* allOf(
    view: RequestRuntimeView,
    job: BulkJob,
    states: Parameters<BulkJobs['records']>[3],
  ) {
    for (let after = 0; ;) {
      const some = await jobs.records(
        view,
        job.companyId,
        job.jobId,
        states,
        after,
        PAGE,
      );
      if (some.length) yield some;
      if (some.length < PAGE) return;
      after = some.at(-1)!.ordinal;
    }
  }

  /** The rows that are not in, as they stood, each with why. */
  async function notSaved(
    view: RequestRuntimeView,
    job: BulkJob,
  ): Promise<{
    readonly refused: readonly { row: number; header: null; reason: string }[];
    readonly givenBack?: FileImportGivenBack;
  }> {
    const file = fileOf(job);
    const refused: { row: number; header: null; reason: string }[] = [];
    const out: string[] = [];
    for await (const some of allOf(view, job, ['skipped', 'failed']))
      for (const each of some) {
        const record = recordOf(each);
        if (record.k === 'same') continue;
        if (each.state === 'skipped' && record.k !== 'wrong' && !each.why)
          continue;
        const why = each.why ?? '';
        refused.push({ row: record.n, header: null, reason: why });
        for (const row of record.rows ?? [record as RowOfJob])
          out.push(givenBackLine([...row.w, why]));
      }
    return {
      refused: refused.slice(0, LISTED),
      ...(refused.length && {
        givenBack: {
          rows: out.length,
          name:
            file.name.replace(/\.(?:csv|xlsx)$/iu, '') + ' - to correct.csv',
          csv: rows.givenBackText(file.headers!, out),
        },
      }),
    };
  }

  async function look(
    view: RequestRuntimeView,
    input: FileImportTarget,
    jobId: string,
    milliseconds: number,
  ): Promise<FileImportState> {
    let job = await ownJob(view, input, jobId);
    if (job.state === 'gathering' || job.state === 'running')
      job = await jobs.advance(view, input.company, jobId, milliseconds);
    return shown(view, job);
  }
  async function ownJob(
    view: RequestRuntimeView,
    input: FileImportTarget,
    jobId: string,
  ): Promise<BulkJob> {
    const job = await jobs.look(view, input.company, jobId);
    const file = fileOf(job);
    if (
      file.count === undefined ||
      job.emptied ||
      file.entityId !== input.entityId ||
      file.page !== (input.page ?? input.entityId)
    )
      throw new FileImportUnavailable();
    return job;
  }
  const summaryOf = (job: BulkJob): FileJobSummary => ({
    jobId: job.jobId,
    name: fileOf(job).name,
    state: job.state,
    ...(job.why && { why: job.why }),
    ...(job.undoOf && { undo: true as const }),
    ...(job.undoOf &&
      fileOf(job).undoDay && { laterDay: fileOf(job).undoDay! }),
    ...(job.gathered && {
      checked: job.gathered.rows - job.gathered.waiting,
      of: fileOf(job).count ?? job.gathered.rows,
    }),
    total: job.total,
    done: job.done,
    skipped: job.skipped,
    failed: job.failed,
    rest: job.rest,
    madeAt: job.madeAt,
  });

  /** Whether something of this one stayed because its month was closed, and can
   * be tried on a day a person names. */
  const anotherDayOf = async (
    view: RequestRuntimeView,
    job: BulkJob,
  ): Promise<boolean> => {
    const { step, entityId } = fileOf(job);
    if (
      job.undoOf === null ||
      (job.state !== 'done' && job.state !== 'stopped') ||
      job.skipped === 0 ||
      step === undefined ||
      rowStepNow(view, entityId, step.run, step.kind)?.undoneBy?.day ===
        undefined
    )
      return false;
    for await (const some of allOf(view, job, ['skipped']))
      if (some.some(({ stays }) => stays === 'closed')) return true;
    return false;
  };
  /** What the yes to taking back is given to: how many go on their own day, and
   * how many on the later one that a person named. */
  const goingBack = async (view: RequestRuntimeView, job: BulkJob) => {
    const { step, entityId, undoDay } = fileOf(job);
    const now = step && rowStepNow(view, entityId, step.run, step.kind);
    const records = job.total - job.skipped;
    let late = 0;
    const first = new Map<string | null, RecordOfJob>();
    const own = new Set<string>();
    const books = movesTogether();
    if (step)
      for await (const some of allOf(view, job, ['open', 'alone']))
        for (const { before, recordId } of some) {
          const record = before as unknown as RecordOfJob;
          own.add(recordId);
          if (record.late) late++;
          first.set(record.a?.[1] ?? null, record);
          books.add(record);
        }
    const held = await heldBy(view, job, [...first.values()], own);
    return {
      records,
      ...(step && books.said()),
      ...(step && {
        how: held
          ? `${held} Until then each of them stays.`
          : (now?.undoes ?? SAYS.ownWayBack),
      }),
      ...(late > 0 && {
        later: {
          records: late,
          day: undoDay!,
          how: (now?.undoesLater ?? SAYS.laterDay).replaceAll(
            '{day}',
            repeatDayWords(undoDay!),
          ),
        },
      }),
    };
  };

  async function shown(
    view: RequestRuntimeView,
    job: BulkJob,
  ): Promise<FileImportState> {
    // Taking back rests on no page: it may be gone.
    const t = job.undoOf ? null : await targetOf(view, job);
    const over = job.state === 'done' || job.state === 'stopped';
    const some =
      !job.undoOf && (job.state === 'shown' || over || job.failed > 0);
    const [review, not, stays, undo, anotherDay] = await Promise.all([
      t && job.state === 'shown' ? reviewOf(view, t, job) : null,
      some && job.skipped + job.failed > 0 ? notSaved(view, job) : null,
      job.undoOf && job.skipped + job.failed > 0
        ? jobs.records(
            view,
            job.companyId,
            job.jobId,
            ['skipped', 'failed'],
            0,
            LISTED,
          )
        : null,
      job.undoOf && job.state === 'shown' ? goingBack(view, job) : null,
      anotherDayOf(view, job),
    ]);
    return {
      ...(t ? rows.companyOf(t) : {}),
      stage: 'job',
      job: summaryOf(job),
      ...(review && { review }),
      ...(undo && { undo }),
      ...(anotherDay && { anotherDay: true as const }),
      ...(not && {
        refused: not.refused,
        ...(not.givenBack && { givenBack: not.givenBack }),
      }),
      ...(stays && {
        stay: stays.map((one) => ({
          row: (one.before as { n?: number }).n ?? 0,
          name: one.label ?? UNTITLED_RECORD,
          why: one.why ?? '',
        })),
      }),
    };
  }

  async function press(
    view: RequestRuntimeView,
    input: FileImportTarget,
    jobId: string,
    how: FileJobPress,
    key: string,
    milliseconds: number,
    day?: string,
  ): Promise<FileImportState> {
    const pressed = await ownJob(view, input, jobId);
    const { company } = input;
    switch (how) {
      case 'begin':
        await jobs.begin(view, company, jobId, key);
        break;
      case 'pause':
      case 'stop':
        return shown(view, await jobs.turn(view, company, jobId, how));
      case 'goOn':
        await jobs.turn(view, company, jobId, how);
        break;
      case 'undo':
        return shown(view, (await jobs.undo(view, company, jobId)).job);
      case 'undoOn': {
        if (
          !pressed.undoOf ||
          !(await anotherDayOf(view, pressed)) ||
          !/^\d{4}-\d{2}-\d{2}$/u.test(day ?? '')
        )
          throw new FileImportUnavailable();
        return shown(
          view,
          (await jobs.undo(view, company, pressed.undoOf, day)).job,
        );
      }
      case 'rest':
        return look(
          view,
          input,
          (await jobs.rest(view, company, jobId)).job.jobId,
          milliseconds,
        );
    }
    return look(view, input, jobId, milliseconds);
  }

  /** A record with lines has a transaction of its own, and so has a step. */
  const goTogether = (t: Target) => !t.lines && !t.part.step;
  /** Exactly the rows that a stopped job did not do, checked anew. */
  async function rest(
    view: RequestRuntimeView,
    job: BulkJob,
  ): Promise<BulkJob> {
    const t = await targetOf(view, job);
    const jobId = randomUUID();
    const mark = await contract(view, { ...job, undoOf: null });
    if (mark === null) throw new FileImportUnavailable();
    const states = ['open', 'alone', 'failed'] as const;
    await jobs.make(
      view,
      job.companyId,
      jobId,
      {
        ...job.description,
        file: {
          ...job.description.file,
          count: job.total - job.done - job.skipped,
        },
      },
      mark,
      goTogether(t),
      job.jobId,
    );
    let next = 1;
    for await (const some of allOf(view, job, states)) {
      await jobs.gather(
        view,
        job.companyId,
        jobId,
        next,
        some.map((one, at) => {
          const { n, h, w, c, rows: own, key, o, whole } = recordOf(one);
          return {
            id:
              t.lines || t.part.same
                ? numbered(jobId, next + at)
                : one.recordId,
            revision: 1,
            label: null,
            before: {},
            after: stored({
              k: 'waits',
              n,
              ...(h !== undefined && { h }),
              ...(w && { w }),
              ...(c && { c }),
              ...(own && { rows: own }),
              ...(key !== undefined && { key }),
              ...(o !== undefined && { o }),
              // What the step said of it when it read the whole list.
              ...(whole && { whole }),
            }),
            seen: null,
            state: 'alone' as const,
            why: null,
            ...(t.part.step?.inOrder && { wave: next + at }),
          };
        }),
      );
      next += some.length;
    }
    return jobs.look(view, job.companyId, jobId);
  }

  // ---- Under a yes that covers more than one list ---------------------------------

  const lists = fileLists({
    pool,
    jobs,
    target: (view, input) => parts.target(view, input),
    engine: (kind) => parts.engines.of(kind as StepEngineKind) ?? undefined,
    async readWhole(view, t, file, words) {
      const said = await saidOfColumns(view, t, file);
      if ('state' in said) return { page: said.state };
      const all: PlannedRecord[] = [];
      let read: PlanHead | undefined;
      let stopped: Stopped | undefined;
      try {
        stopped = await readThrough(
          view,
          t,
          file,
          said.held,
          await storageFor(view),
          (head) => {
            read = head;
            return Promise.resolve();
          },
          (some) => {
            all.push(...some);
            return Promise.resolve();
          },
          { turn: false, words },
        );
      } catch (error) {
        return {
          page: await columns(view, t, file, { problem: fileWords(error) }),
        };
      }
      return stopped || !read
        ? { page: await columns(view, t, file, stopped) }
        : { head: read, records: all, sha256: said.held.file.sha256 };
    },
    async tryActs(view, t, choices, records) {
      const { step } = t.part;
      const problems: string[] = [];
      for (const { rows: own } of records)
        for (const { cells, row } of own) {
          const answers = Object.fromEntries(
            step!.asks.map(({ name, column }) => [
              name,
              (cells[choices.indexOf(column)] ?? '').trim(),
            ]),
          );
          const came = await triedInRehearsal(pool, context(view), () =>
            doAct(view, t.input, step!.kind, answers, () => randomUUID()),
          );
          if ('refused' in came && came.refused.reason !== 'already')
            problems.push(
              `Row ${String(row)}: ${came.refused.sentence ?? (came.refused.reason === 'notAllowed' ? SAYS.mayNot : 'It cannot be done here.')}`,
            );
        }
      return problems;
    },
    async unknownNames(view, t, choices, records, whose) {
      const storage = await storageFor(view);
      const made = new Set(t.part.links?.map(({ column }) => column));
      const fields = choices.map(
        (id) => t.fields.find((one) => one.fieldId === id) ?? null,
      );
      // As the job itself finds them: also by what the partner of a row calls one.
      const { order, namedIn, keyOf } = partnerColumns(view, fields);
      const looked = new Map<string, ReturnType<typeof recordNamed>>();
      const problems = new Map<string, string>();
      for (const { rows: own } of records)
        for (const { cells, row } of own) {
          const found = new Map<
            number,
            Awaited<ReturnType<typeof recordNamed>>
          >();
          for (const [at, field] of order) {
            const name = (cells[at] ?? '').trim();
            if (!field?.linkTo || !name) continue;
            const partners = namedIn(cells, at, (column) => found.get(column));
            const key = `${String(at)} ${keyOf(foldedKey(name), partners)}`;
            const asked =
              looked.get(key) ??
              linkNamed(
                queries,
                view,
                t.input.company,
                asLink(storage, field),
                name,
                partners,
                whose?.[at] ?? null,
              );
            looked.set(key, asked);
            const to = await asked;
            found.set(at, to);
            if (
              'reason' in to &&
              !(to.none && made.has(field.fieldId)) &&
              !problems.has(key)
            )
              problems.set(
                key,
                `Row ${String(row)}, ${field.label}: ${to.reason}`,
              );
          }
        }
      return [...problems.values()];
    },
    turned: async (view, t, file, head, records, before) => {
      const { head: now, records: own } = await turnedList(
        view,
        t,
        file,
        file.choices ?? [],
        { ...head, notes: [] },
        records,
        before,
      );
      return { notes: now.notes, records: own };
    },
    plan,
    shown,
    async standsNow(view, job, goes) {
      const { step, entityId } = fileOf(job);
      const now = step && rowStepNow(view, entityId, step.run, step.kind);
      const books = movesTogether();
      const first = new Map<string | null, RecordOfJob>();
      const own = new Set<string>();
      const named: string[] = [];
      let count = 0;
      let missing = 0;
      for await (const some of allOf(view, job, ['done'])) {
        // An act on the company makes no record: it is asked at its turn.
        const gone =
          now && !step.act
            ? await goneOf(
                view,
                {
                  input: { entityId, company: job.companyId },
                  part: { step: now },
                },
                some.map(({ recordId }) => recordId),
              )
            : new Set<string>();
        missing += gone.size;
        const left = some.filter(({ recordId }) => !gone.has(recordId));
        for (const one of left) {
          const record = recordOf(one);
          count++;
          books.add(record);
          first.set(record.a?.[1] ?? null, record);
          if (!step?.act) own.add(one.recordId);
        }
        const { putOnIt } = now ?? {};
        if (putOnIt && left.length) {
          const storage = await storageFor(view);
          const on = await withRecordRead(pool, context(view), (client) =>
            idsWithAmount(
              client,
              storage,
              entityId,
              left.map(({ recordId }) => recordId),
              putOnIt.fieldId,
            ),
          );
          // Named as the list itself named it.
          const at = fileOf(job).choices?.indexOf(now!.key[0] ?? null) ?? -1;
          for (const one of left)
            if (on.has(one.recordId)) {
              const [row] = rowsOf(recordOf(one));
              named.push(
                (row && cellsOf(row)[at]?.trim()) || `Row ${String(row?.n)}`,
              );
            }
        }
      }
      const may = await contract(view, { ...job, undoOf: job.jobId });
      const staying = async (): Promise<string | null> => {
        if (may === null || !step) return doer.mayNotGoBack!(job);
        if (step.act || !own.size) return null;
        const engine = now && parts.engines.of(now.kind as StepEngineKind);
        const why = [
          ...(named.length
            ? [
                `${named.slice(0, TOLD).join(', ')}${named.length > TOLD ? ` and ${String(named.length - TOLD)} more` : ''}: ${now!.putOnIt!.says}. Take that off first.`,
              ]
            : []),
          await heldBy(
            view,
            job,
            [...first]
              .filter(
                ([currency]) =>
                  currency === null || !goes.currencies.has(currency),
              )
              .map(([, record]) => record),
            own,
          ),
          (await engine?.stays?.(
            view,
            { entityId, company: job.companyId, recordId: null, rowId: null },
            [...own],
            goes.records,
          )) ?? null,
        ].filter((one) => one !== null);
        return why.length ? [...new Set(why)].join(' ') : null;
      };
      return {
        count,
        missing,
        records: [...own],
        moves: books.said().moves ?? [],
        how: now?.undoes ?? SAYS.ownWayBack,
        stays: await staying(),
      };
    },
    toldDiffers,
    mayStayInPart: (job) => fileOf(job).step?.act === true,
    numbered,
    digest,
  });

  const doer: BulkDoer = {
    limits: LIMITS,
    busy: SAYS.busy,
    most: (job) =>
      job.undoOf === null
        ? PIECE
        : fileOf(job).target.fields.some(({ line }) => line !== undefined)
          ? PIECE_BACK_WITH_LINES
          : PIECE_BACK,
    beside: (job) => job.undoOf !== null || !fileOf(job).ordered,
    laterDay: (job) => fileOf(job).undoDay ?? null,
    backTogether: (job) => fileOf(job).step === undefined,
    mayNotGoBack: (job) => {
      const { step } = fileOf(job);
      return !step
        ? 'You may not take this back: it takes the right to archive these records.'
        : step.undo === null
          ? 'This cannot be taken back in one press: what was done with each record has no way back of its own.'
          : 'You may not take this back: it takes the right to undo what was done with each record.';
    },
    contract,
    check,
    together,
    one,
    rest,
  };
  return {
    lists,
    doer,
    open,
    columns: (view, t, file) => columns(view, t, file),
    plan,
    look,
    press,
    kept,
    async keep(view, company, file) {
      const input = {
        company,
        entityId: ANYWHERE,
        entityLabel: '',
        listQueryId: 'northstar.file-import:query.file',
        page: ANYWHERE,
        fields: [],
      };
      const made = await open(
        view,
        { operationId: 'northstar.file-import:operation.file', input },
        file,
      );
      return typeof made === 'string' ? { job: made, name: file.name } : made;
    },
    async held(view, company, jobId) {
      let job;
      try {
        job = await jobs.look(view, company, jobId);
      } catch {
        // Another person's, another company's, or gone: the same answer.
        return null;
      }
      const file = job.emptied ? null : fileOf(job);
      if (job.state !== 'gathering' || file?.page !== ANYWHERE || !file.sheets)
        return null;
      const rows: (KeptRow & { readonly sheet: number })[] = [];
      for (;;) {
        const some = await jobs.records(
          view,
          company,
          jobId,
          ['open'],
          rows.length,
          500,
        );
        for (const { after } of some)
          rows.push(after as unknown as KeptRow & { sheet: number });
        if (some.length < 500) break;
      }
      return {
        name: file.name,
        sha256: file.sha256,
        sheets: file.sheets.map(({ sheet, name }) => ({
          name,
          rows: rows.filter((row) => row.sheet === sheet),
        })),
      };
    },
    async read(view, company, jobId, milliseconds) {
      let job = await jobs.look(view, company, jobId);
      const file = fileOf(job);
      if (file.count === undefined || job.emptied)
        throw new FileImportUnavailable();
      if (job.state === 'gathering' || job.state === 'running')
        job = await jobs.advance(view, company, jobId, milliseconds);
      // Taking back may go on where its page is gone: then its own type is
      // what is known.
      const t = await targetOf(view, job).catch((error: unknown) => {
        if (job.undoOf && error instanceof FileImportUnavailable) return null;
        throw error;
      });
      const made = new Set(t?.part.links?.map(({ column }) => column));
      const state = await shown(view, job);
      if (state.stage !== 'job') throw new FileImportUnavailable();
      return {
        state,
        entityId: file.entityId,
        page: file.page,
        ...(file.step &&
          (job.undoOf ? file.step.undo !== null : true) && {
            act: job.undoOf ? file.step.undo! : file.step.run,
          }),
        types: [
          ...new Set([
            file.entityId,
            ...(file.kindType === undefined ? [] : [file.kindType]),
            ...(t?.lines ? [t.lines.entityId] : []),
            ...(t?.fields ?? []).flatMap(({ fieldId, linkTo }) =>
              made.has(fieldId) && linkTo ? [linkTo] : [],
            ),
          ]),
        ],
      };
    },
    async mine(view, input) {
      return (await jobs.mine(view, input.company))
        .filter(({ description }) => {
          const file = description.file as unknown as FileOfJob | undefined;
          return (
            file?.count !== undefined &&
            file.entityId === input.entityId &&
            file.page === (input.page ?? input.entityId)
          );
        })
        .map(summaryOf);
    },
    isMine: (view, input, jobId) =>
      ownJob(view, input, jobId).then(
        () => true,
        (error: unknown) => {
          if (
            error instanceof FileImportUnavailable ||
            (error as Error).name === 'BulkNotNow'
          )
            return false;
          throw error;
        },
      ),
  };
}

// ---- Words ----------------------------------------------------------------------

const SAYS = {
  same: 'It is in already, from an import before.',
  addedMeanwhile:
    'It was added since you read this, so it was not added again.',
  changedMeanwhile:
    'Somebody changed the record meanwhile. Check the rows again.',
  backFirst:
    'Another list of the same is in already. Take that import back first, and then bring this one in.',
  mayNot: 'You do not have the right to do this here.',
  heldUp:
    'It could not be checked: something else held what it needs for too long. Bring it again.',
  busy: 'Something else held what it needs each time it was its turn, so nothing was done to it. Do it again.',
  otherwise: 'It came out differently from what you read. It was not saved.',
  notAsLeft:
    'It is no longer as the import left it: something stands on it, or it was changed since.',
  mayNotUndo:
    'You do not have the right to undo this now, so nothing was done to it. Once you have the right again, take the import back again.',
  ownWayBack:
    'What was done with each record is undone by its own way back, under the right to that. One that something rests on stays and is named.',
  laterDay:
    'What was done with each is undone on {day}, because the month of its own day was closed when it was last tried.',
  monthClosed:
    'The books of its day are closed now, so nothing was done to it. Once that month is open again, take the import back again.',
  notNow:
    'The application was changed, and what undoes this is not there now. Nothing was done to it. Once it is there again, take the import back again.',
} as const;
/** A row of several was refused after a name had been made for it. */
class Together extends Error {}
class KeyUsed extends Error {}
/** Its way back says no, in words; nothing of it was done. */
class StaysAsItIs extends Error {
  constructor(readonly refused: StepRefused) {
    super(refused.sentence ?? refused.reason);
  }
}
class DoneAlready extends Error {}
/** The database gave up waiting: for a lock, for another transaction that waits
 * for this one, or for its time. Nothing was done. A lost connection is told. */
const heldUp = (error: unknown): boolean =>
  uncertainFailure(error) && !connectionLost(error);
const closedMonth = (error: unknown): boolean => {
  for (let one = error; one instanceof Error; one = one.cause)
    if (one.message.startsWith('ledger.closedBooks')) return true;
  return false;
};
/** So many records tell something of their own in one review. */
const TOLD = 12;
/** What a step says beside its sums, in plain cells. */
/** Amounts that were said before there was the file, held against it: the file
 * counts, and each that it has otherwise or not at all is named. */
function toldBefore(
  t: Target,
  told: FileImportFile['told'],
  request: RecordWithLinesRequest,
): readonly string[] {
  const { sides, step } = t.part;
  if (!told?.length || !sides || !step?.once) return [];
  const second = t.fields.find(({ fieldId }) => fieldId === sides.side)!
    .options![1]!;
  return toldDiffers(
    told,
    request.lines.flatMap(({ rows: lines }) =>
      lines.map(({ values = {} }) => ({
        of: String(values[step.once!] ?? ''),
        amount: `${values[sides.side] === second.optionId ? '-' : ''}${String(values[sides.amount] ?? '0')}`,
      })),
    ),
    second.label,
  );
}
/** The same of amounts with their sign, below nothing for the second side. */
export function toldDiffers(
  told: NonNullable<FileImportFile['told']>,
  list: readonly { readonly of: string; readonly amount: string }[],
  second: string,
): readonly string[] {
  const listed = new Map<string, bigint>();
  const add = (to: Map<string, bigint>, of: string, units: bigint) =>
    to.set(of, (to.get(of) ?? 0n) + units);
  for (const { of, amount } of list)
    add(
      listed,
      of,
      amount.startsWith('-')
        ? -tenThousandths(amount.slice(1))
        : tenThousandths(amount),
    );
  const said = new Map<string, bigint>();
  for (const { of, sides: own } of told)
    add(said, of, tenThousandths(own[0]) - tenThousandths(own[1]));
  const words = (units: bigint) => {
    const digits = String(units < 0n ? -units : units).padStart(5, '0');
    const part = digits.slice(-4).replace(/0{1,2}$/u, '');
    return `${digits.slice(0, -4).replace(/\B(?=(?:\d{3})+$)/gu, ',')}.${part}${units < 0n ? ` ${second.toLowerCase()}` : ''}`;
  };
  return [...said].flatMap(([of, units]) => {
    const now = listed.get(of);
    if (now === units) return [];
    return [
      now === undefined
        ? `${of}: ${words(units)} was typed before, and the list does not have it. The list counts, so it does not come in.`
        : `${of}: ${words(units)} was typed before, and the list says ${words(now)}. The list counts.`,
    ];
  });
}
const tenThousandths = (amount: string): bigint => {
  const [whole = '0', part = ''] = amount.trim().split('.');
  return BigInt((whole || '0') + part.slice(0, 4).padEnd(4, '0'));
};
const tellsOf = (parts: readonly StepPart[]): FileTells => ({
  sentences: parts.flatMap((part) =>
    part.kind === 'follows' ? part.sentences.map(plainSentence) : [],
  ),
  tables: parts.flatMap((part) =>
    part.kind === 'table'
      ? [
          {
            title: part.title ?? '',
            columns: part.columns.map(({ label }) => label),
            rows: part.rows.map((cells) =>
              cells.map((cell) => plainSentence([cell])),
            ),
          },
        ]
      : [],
  ),
});
/** What records book, added up by currency; nothing where one does not say it. */
function movesTogether() {
  const sums = new Map<string, ExactDecimal>();
  let known = true;
  return {
    add: ({ a }: Pick<RecordOfJob, 'a'>) => {
      const amount = a && parseStoredNumber(a[0]);
      if (!a || !amount) known = false;
      else sums.set(a[1], add(sums.get(a[1]) ?? ZERO, amount));
    },
    said: () =>
      known && sums.size
        ? {
            moves: [...sums].map(([currency, sum]) => ({
              currency,
              total: toDecimalString(sum),
            })),
          }
        : {},
  };
}
class RowFailed extends Error {
  readonly sentence: string;
  constructor(marks: readonly BulkMark[]) {
    super('A row was refused.');
    this.sentence = marks.find(({ why }) => why)?.why ?? 'It was refused.';
  }
}

function fileWords(error: unknown): string {
  if (error instanceof FileRowsBusy)
    return 'Several files are being read just now. Nothing was added; try again in a moment.';
  if (error instanceof FileRowsRefusal)
    switch (error.code) {
      case 'import.fileTooLarge':
        return `The file is larger than ${String(FILE_ROWS_LIMITS.bytes / 1024 / 1024)} MB. Split it and bring each part.`;
      case 'import.invalidHeader':
        return 'The first row must name every column, each with a different name.';
      case 'import.emptyFile':
        return 'The file has no rows under its headings.';
      case 'import.invalidUtf8':
        return 'This is not a file this page can read. In your spreadsheet save it as an Excel workbook (.xlsx), or as CSV UTF-8.';
      default:
        return error.message;
    }
  // Thrown by the reader of a sheet, on this thread.
  if (error instanceof Error && error.constructor.name === 'SheetRefusal')
    return error.message;
  throw error;
}
const withoutChoices = ({
  choices: _choices,
  currencies: _currencies,
  whose: _whose,
  ...file
}: FileImportFile): FileImportFile => (
  void _choices,
  void _currencies,
  void _whose,
  file
);
const rowsIn = (payload: unknown, of: string) =>
  ((payload as Record<string, unknown>)[of] ?? []) as readonly never[];

const labelOf = (
  view: RequestRuntimeView,
  t: Target,
  record: SemanticRecordDto,
): string =>
  recordLabel(record, recordLabelFields(view, t.input.entityId)).slice(0, 300);
const saidOf = (file: FileOfJob): FileImportFile => ({
  bytes: new Uint8Array(),
  name: file.name,
  ...(file.choices && { choices: file.choices }),
  ...(file.currencies && { currencies: file.currencies }),
  ...(file.whose && { whose: file.whose }),
  ...(file.kinds && { kinds: file.kinds }),
});
const asWaiting = (one: BulkTaken) => ({
  ordinal: one.ordinal,
  recordId: one.recordId,
  record: recordOf(one),
});

/** The place of a row in its job, as an ID that no record has. */
const numbered = (jobId: string, ordinal: number): string => {
  const hex = createHash('sha256')
    .update(`northstar.file-import.place/v1 ${jobId} ${String(ordinal)}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};
function gathered(
  one: PlannedRecord,
  id: string,
  lines: boolean,
  step: boolean,
): BulkGathered {
  const rows = one.rows.map((row): RowOfJob => {
    const c = Object.fromEntries(
      row.cells.flatMap((cell, at) =>
        cell === row.words[at] ? [] : [[String(at), cell]],
      ),
    );
    return {
      n: row.row,
      ...(row.heading && { h: row.heading }),
      w: row.words,
      ...(Object.keys(c).length && { c }),
    };
  });
  const record: RecordOfJob = {
    k: one.why === undefined ? 'waits' : 'wrong',
    // What makes one of the rows is known by its key as well.
    ...(lines ? { rows } : rows[0]!),
    ...((lines || step) && { key: one.content }),
    ...(one.told && { whole: one.told }),
    ...(one.same > 1 && { o: one.same }),
    n: rows[0]!.n,
  };
  return {
    id,
    revision: 1,
    label: null,
    before: {},
    after: stored(record),
    seen: null,
    state: one.why === undefined ? 'alone' : 'skipped',
    why: one.why ?? null,
  };
}

/** The fields of a type that are different on each of its records, over the
 * whole of its company: each is a code by which one is found. `folded`: capitals
 * do not make two of them different. */
export function uniqueFields(
  storage: StorageTargetPayloadV1,
  entityId: string,
): readonly { readonly fieldId: string; readonly folded: boolean }[] {
  const entity = storage.entities.find((one) => one.entityId === entityId);
  if (!entity) return [];
  const scope = new Set<string>([
    ...entity.scopeKeyColumns,
    ...(entity.businessKeyScopeColumns ?? []),
  ]);
  const names = new Set(
    [
      ...entity.uniqueKeys.map(({ columns }) => columns),
      ...entity.indexes
        .filter(({ indexKind }) => indexKind === 'scopedUnique')
        .map(({ columnNames }) => columnNames),
    ].flatMap((columns) => {
      const own = columns.filter((column) => !scope.has(column));
      return own.length === 1 ? own : [];
    }),
  );
  const of = (
    columns: readonly {
      readonly physicalName: string;
      readonly canonicalFieldId: string;
    }[],
    folded: boolean,
  ) =>
    columns
      .filter(({ physicalName }) => names.has(physicalName))
      .map(({ canonicalFieldId: fieldId }) => ({ fieldId, folded }));
  return [
    ...of(entity.foldedColumns ?? [], true),
    ...of(entity.columns, false),
  ];
}

/** The kind of lines this job made, from the page as it is now or was. */
const fileLines = (
  storage: StorageTargetPayloadV1,
  file: FileOfJob,
): string | null => {
  const id = file.target.fields.find(({ line }) => line)?.line;
  return id && storage.entities.some(({ entityId }) => entityId === id)
    ? id
    : null;
};
/** What has happened with each record since the press that left it so, asked of
 * every table that names one (`press_touched`, 0340). */
async function happenedSince(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  records: readonly {
    readonly e: string;
    readonly r: string;
    readonly revision: number;
  }[],
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
  const found = new Map<string, Set<string>>();
  if (!records.length) return found;
  const { rows } = await client.query<{ press: string; e: string; r: string }>(
    `SELECT d.writer_xid::text AS press, d.record_type AS e, d.record_id AS r
       FROM platform.trust_business_change_documents d
       JOIN unnest($1::text[], $2::text[], $3::bigint[]) a(e, r, revision)
         ON (d.record_type, d.record_id, d.revision) = (a.e, a.r, a.revision)
      WHERE d.tenant_id = $4 AND d.environment_id = $5`,
    [
      records.map(({ e }) => e),
      records.map(({ r }) => r),
      records.map(({ revision }) => revision),
      view.tenantId,
      view.environmentId,
    ],
  );
  const presses = new Map<string, { e: string[]; r: string[] }>();
  for (const { press, e, r } of rows) {
    const own = presses.get(press) ?? { e: [], r: [] };
    presses.set(press, own);
    own.e.push(e);
    own.r.push(r);
  }
  for (const [press, { e, r }] of presses) {
    const answer = await client.query<{ record: string; what: string }>(
      'SELECT record::text, what FROM platform.press_touched($1,$2,$3,$4)',
      [company, press, e, r],
    );
    for (const { record, what } of answer.rows)
      found.set(record, (found.get(record) ?? new Set()).add(what));
  }
  return found;
}

/** What a person typed as the total of their list, against every row of it. */
function typedTotals(
  t: Target,
  choices: readonly (string | null)[],
  file: FileImportFile,
  head: PlanHead,
) {
  const stops: string[] = [];
  const typed: NonNullable<FileOfJob['typed']>[number][] = [];
  for (const [column, { sum, without }] of Object.entries(head.sums)) {
    const field = t.fields.find((one) => one.fieldId === column);
    const at = placeOfTotal(choices, t.part.sides, column);
    if (!field || at < 0) continue;
    const text = file.typed![column]!.trim();
    const said = typedNumber(text, null);
    if (said === null || said === 'ambiguous') {
      stops.push(
        `The total of ${field.label} “${text}” cannot be read one way. Write it without separators, for example 1500.00.`,
      );
      continue;
    }
    if (without !== undefined) {
      stops.push(
        `Row ${String(without)} has no ${field.label} that can be read, so the rows cannot be compared with the total. Nothing is saved.`,
      );
      continue;
    }
    const all = parseStoredNumber(sum) ?? ZERO;
    if (equal(all, said))
      typed.push({
        label: field.label,
        total: toDecimalString(said),
        currency: file.currencies?.[at] ?? null,
      });
    else
      stops.push(
        `The rows add up to ${sum}, and the total of ${field.label} you typed is ${toDecimalString(said)}. Nothing is saved.`,
      );
  }
  return { stops, typed };
}
