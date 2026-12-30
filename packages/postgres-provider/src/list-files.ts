/**
 * PAY-FILE-1: the files that were made of a saved view which keeps them: each
 * with a number, and each record in one of them at a time. The database holds
 * that wall (migration `files_made`); what a file says is never stored, only a
 * digest of it, so the same file is written anew and compared.
 *
 * It knows no record type, view or program: whoever calls names the view, the
 * records and how they are written.
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  fileActOf,
  type WrittenFile,
} from '../../canonical-model/src/file-layout.js';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import { fieldsWithheldFrom } from '../../runtime/src/agreed-prices.js';
import { zoned } from '../../runtime/src/refusal-sentences.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { columnOf, entityOf, HERE } from './billed-stands.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { stagesOf } from './flow-stages.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { stageLabel } from './press-steps.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { recordTable } from './record-table.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';

/** Where files are kept: a record type, in one company or shared by all. */
export interface FilesOf {
  readonly entityId: string;
  readonly company: string | null;
}
export interface FileSum {
  readonly label: string;
  readonly value: string;
  readonly unit: string | null;
  /** The field that is added up; null for a figure that an engine works out,
   * whose sum is told on no list. */
  readonly field: string | null;
}
/** A record of a type that posts which is not posted, or voided since. */
export interface NotPosted {
  /** By the person's own read of it; null where they may not open it. */
  readonly name: string | null;
  /** “Void”, as its page writes the stage; null for one that is gone. */
  readonly stage: string | null;
}
export interface NotPostedOnes {
  /** At most ten of them. */
  readonly named: readonly NotPosted[];
  readonly more: number;
}
export interface MadeFile {
  readonly fileId: string;
  readonly viewId: string;
  readonly viewLabel: string;
  readonly number: string;
  /** The day the file bears, and the moment it was made, in words. */
  readonly day: string;
  readonly at: string;
  readonly madeAt: string;
  /** Null where the person may not be told a name. */
  readonly by: string | null;
  /** Null for who sees only a part of the records: it is told no count. */
  readonly records: number | null;
  /** Those of the fields this person sees; none for who sees only a part. */
  readonly sums: readonly FileSum[];
  readonly digest: string;
  readonly takenBack: {
    readonly at: string;
    readonly moment: string;
    readonly by: string | null;
    readonly reason: string;
  } | null;
  /** The records that were asked for, in the order of the file. */
  readonly held: readonly {
    readonly recordId: string;
    readonly revision: number;
  }[];
}
export type FileMade =
  | { readonly outcome: 'made'; readonly file: MadeFile }
  | ({ readonly outcome: 'notPosted' } & NotPostedOnes)
  /** Records of it stand in these files, which still count. */
  | { readonly outcome: 'taken'; readonly files: readonly MadeFile[] };

export interface ListFilesGateway {
  /** Whether this person may make a file of these records or take one back. */
  readonly may: (view: RequestRuntimeView, of: FilesOf) => Promise<boolean>;
  readonly make: (
    view: RequestRuntimeView,
    of: FilesOf,
    file: {
      /** The key of the form: the same press makes one file. */
      readonly fileId: string;
      readonly viewId: string;
      readonly viewLabel: string;
      readonly records: readonly {
        readonly recordId: string;
        readonly revision: number;
      }[];
      readonly column: (columnId: string) => Pick<FileSum, 'label' | 'field'>;
      readonly write: (number: string, day: string) => WrittenFile;
    },
  ) => Promise<FileMade>;
  /** The newest files of a view, or those named; null without the right. */
  readonly read: (
    view: RequestRuntimeView,
    of: FilesOf,
    asked:
      | { readonly viewId: string }
      | { readonly fileId: string }
      /** Those that count and hold one of these records. */
      | { readonly holding: readonly string[] },
  ) => Promise<readonly MadeFile[]>;
  /** Those of these records that may stand in no file now, because their type
   * posts and they are not posted, or were voided. */
  readonly notPosted: (
    view: RequestRuntimeView,
    of: FilesOf,
    recordIds: readonly string[],
  ) => Promise<NotPostedOnes>;
  /** False when somebody had taken it back before. */
  readonly takeBack: (
    view: RequestRuntimeView,
    of: FilesOf,
    fileId: string,
    reason: string,
  ) => Promise<boolean>;
}

export const FILES_SHOWN = 10;
/** More than one file can hold a record of those asked for; more are not named. */
const FILES_NAMED = 200;
export const digestOf = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

/** The right to read a record type, or null where the release has no read. */
const readRightOf = (view: RequestRuntimeView, entityId: string) =>
  pinnedRecordReadQuery(view, entityId)?.permissionId ?? null;
const actOf = (view: RequestRuntimeView, entityId: string) =>
  fileActOf(
    {
      operations: parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ),
    },
    entityId,
  );

type Json = Readonly<Record<string, unknown>>;
/**
 * The stages in which a record of this type is posted and not voided; null for
 * a type that posts nothing. A stage that is not known here is not posted.
 */
export function postedStagesOf(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
): {
  readonly stateFieldId: string;
  readonly stages: ReadonlySet<string>;
} | null {
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ) as readonly unknown[] as readonly Json[];
  for (const { openItem } of operations) {
    const binding = openItem as
      | { readonly item?: Item; readonly issue?: { readonly item?: Item } }
      | undefined;
    const item = [binding?.item, binding?.issue?.item].find(
      (one) => one?.entityId === entityId,
    );
    if (item)
      return {
        stateFieldId: item.stateFieldId,
        stages: new Set([
          item.states.open,
          item.states.partiallySettled,
          item.states.settled,
        ]),
      };
  }
  const posts = operations.flatMap(({ lifecycle, documentPosting }) => {
    const { header, state } = (documentPosting ?? {}) as {
      readonly header?: { readonly entity?: string };
      readonly state?: {
        readonly field: string;
        readonly from: string;
        readonly to: string;
      };
    };
    return lifecycle !== 'retired' && header?.entity === entityId && state
      ? [state]
      : [];
  });
  if (!posts.length) return null;
  const stateFieldId = posts[0]!.field;
  const states = posts.map(({ to }) => to);
  // Also a stage it went on to; never one before the post, or a cancelled one.
  const { placed } = stagesOf(view, { stateFieldId, states });
  const before = new Set(
    posts.map(({ from }) => from).filter((from) => !states.includes(from)),
  );
  return {
    stateFieldId,
    stages: new Set([...placed].filter((stage) => !before.has(stage))),
  };
}
interface Item {
  readonly entityId: string;
  readonly stateFieldId: string;
  readonly states: {
    readonly open: string;
    readonly partiallySettled: string;
    readonly settled: string;
  };
}

interface Row {
  readonly file_id: string;
  readonly view_id: string;
  readonly view_label: string;
  readonly file_number: string;
  readonly file_day: string;
  readonly record_count: number;
  readonly sums: readonly FileSum[];
  readonly file_sha256: string;
  readonly made_at: Date;
  readonly made_by: string | null;
  readonly taken_back_at: Date | null;
  readonly taken_back_by: string | null;
  readonly taken_back_reason: string | null;
  readonly held: readonly { readonly r: string; readonly v: number }[] | null;
}
/** Read as the serving login; with the company's own zone. */
async function filesRead(
  client: PoolClient,
  permission: string,
  { entityId, company }: FilesOf,
  asked: {
    readonly viewId?: string;
    readonly files?: readonly string[];
    readonly records?: readonly string[];
    readonly most?: number;
  },
): Promise<readonly MadeFile[]> {
  const { rows } = await client.query<Row>(
    `SELECT file_id::text, view_id, view_label, file_number::text, to_char(file_day,'YYYY-MM-DD') AS file_day,
            record_count, sums, file_sha256, made_at, made_by, taken_back_at, taken_back_by, taken_back_reason, held
       FROM platform.list_files_read($1,$2,$3,$4,$5,$6,$7)`,
    [
      permission,
      entityId,
      company,
      asked.viewId ?? null,
      asked.files ?? null,
      asked.records ?? null,
      asked.most ?? (asked.viewId ? FILES_SHOWN : FILES_NAMED),
    ],
  );
  if (!rows.length) return [];
  const zone =
    company === null
      ? null
      : ((
          await client.query<{ zone: string }>(
            'SELECT time_zone AS zone FROM platform.business_calendar_read($1)',
            [company],
          )
        ).rows[0]?.zone ?? null);
  const moment = (at: Date) =>
    `${zoned(at.toISOString(), zone)}${zone === null ? ' UTC' : ''}`;
  return rows.map((row) => ({
    fileId: row.file_id,
    viewId: row.view_id,
    viewLabel: row.view_label,
    number: row.file_number,
    day: row.file_day,
    at: moment(row.made_at),
    madeAt: row.made_at.toISOString(),
    by: row.made_by,
    records: row.record_count,
    sums: row.sums,
    digest: row.file_sha256,
    takenBack: row.taken_back_at
      ? {
          at: moment(row.taken_back_at),
          moment: row.taken_back_at.toISOString(),
          by: row.taken_back_by,
          reason: row.taken_back_reason!,
        }
      : null,
    held: (row.held ?? []).map(({ r, v }) => ({ recordId: r, revision: v })),
  }));
}

/** Every file of a type, for a list of them; read as the serving login. */
export const allFilesOf = async (
  client: PoolClient,
  view: RequestRuntimeView,
  of: FilesOf,
  most: number,
  /** Whether this person sees the field: its sum tells it. */
  sees: (fieldId: string) => boolean,
): Promise<readonly MadeFile[]> => {
  const permission = readRightOf(view, of.entityId);
  return permission
    ? (await filesRead(client, permission, of, { most })).map((file) => ({
        ...file,
        sums: file.sums.filter(({ field }) => field && sees(field)),
      }))
    : [];
};
/** What a file adds up to, "Amount CAD 1493.38". */
export const inFileWords = ({ sums }: Pick<MadeFile, 'sums'>) =>
  sums.map(({ label, value, unit }) =>
    [label, unit, value].filter(Boolean).join(' '),
  );

export function createListFiles(
  pool: Pool,
  operations: Pick<SemanticOperationGateway, 'previewTaskEligibility'>,
  {
    queries,
    policy,
    storage,
  }: {
    readonly queries: Pick<
      SemanticQueryGateway,
      'invoke' | 'previewOwnRecordsOnly' | 'previewWithheldFields'
    >;
    readonly policy: CurrentPolicyGateway;
    readonly storage: (
      releaseId: string,
    ) => Promise<StorageTargetPayloadV1 | null>;
  },
): ListFilesGateway {
  /** What this person may be told of the files: a sum tells the field it adds
   * up, and count and sums tell of every record. */
  const told = async (
    view: RequestRuntimeView,
    { entityId, company }: FilesOf,
    files: readonly MadeFile[],
  ): Promise<readonly MadeFile[]> => {
    const queryId = pinnedRecordReadQuery(view, entityId)?.queryId;
    if (!files.length || queryId === undefined) return [];
    const companies = company === null ? [] : [company];
    const asked = view as Parameters<typeof queries.previewWithheldFields>[0];
    if (await queries.previewOwnRecordsOnly(asked, queryId, companies))
      return files.map((file) => ({ ...file, records: null, sums: [] }));
    const fields = files.flatMap(({ sums }) =>
      sums.flatMap(({ field }) => field ?? []),
    );
    const hidden = new Set([
      ...(await fieldsWithheldFrom(policy, view, fields, undefined, companies)),
      ...(await queries.previewWithheldFields(asked, queryId, companies)),
    ]);
    return files.map((file) => ({
      ...file,
      sums: file.sums.filter(({ field }) => field && !hidden.has(field)),
    }));
  };
  /** Their stages now; `hold` keeps them so until the transaction ends. */
  const stagesNow = async (
    client: PoolClient,
    view: RequestRuntimeView,
    entityId: string,
    recordIds: readonly string[],
    hold: boolean,
  ) => {
    const posted = postedStagesOf(view, entityId);
    if (!posted) return null;
    const target = await storage(view.release.releaseId);
    if (!target) throw new Error('listFile.again');
    const entity = entityOf(target, entityId);
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ id: string; stage: string; revision: string }>(
        `SELECT record_id::text AS id, ${columnOf(target, entity, posted.stateFieldId)}::text AS stage, revision::text AS revision
           FROM ${recordTable(entity)}
          WHERE ${HERE} AND archived_at IS NULL AND record_id = ANY($1::uuid[])
          ORDER BY record_id${hold ? ' FOR SHARE' : ''}`,
        [recordIds],
      ),
    );
    const now = new Map(rows.map((row) => [row.id, row]));
    return {
      now,
      not: recordIds.flatMap((id) => {
        const stage = now.get(id)?.stage ?? null;
        return stage !== null && posted.stages.has(stage)
          ? []
          : [{ id, stage }];
      }),
    };
  };
  const named = async (
    view: RequestRuntimeView,
    { entityId, company }: FilesOf,
    not: readonly { readonly id: string; readonly stage: string | null }[],
  ): Promise<NotPostedOnes> => {
    const first = not.slice(0, 10);
    const names =
      first.length && company !== null
        ? await readRecordLabels(
            queries,
            view as Parameters<typeof readRecordLabels>[1],
            entityId,
            first.map(({ id }) => id),
            company,
          )
        : new Map<string, string>();
    return {
      named: first.map(({ id, stage }) => {
        const name = names.get(id);
        return {
          name: name === undefined || name === UNOPENABLE_RECORD ? null : name,
          stage: stage && stageLabel(view, stage),
        };
      }),
      more: not.length - first.length,
    };
  };
  const read = async (
    view: RequestRuntimeView,
    of: FilesOf,
    asked: Parameters<typeof filesRead>[3],
  ): Promise<readonly MadeFile[]> => {
    const permission = readRightOf(view, of.entityId);
    return permission
      ? told(
          view,
          of,
          await withTrustedRequestRead(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) => filesRead(client, permission, of, asked),
          ),
        )
      : [];
  };
  const one = async (view: RequestRuntimeView, of: FilesOf, fileId: string) =>
    (await read(view, of, { files: [fileId] }))[0];
  /** The right the database asks for, or a refusal it would give as well. */
  const right = (view: RequestRuntimeView, { entityId }: FilesOf): string => {
    const act = actOf(view, entityId);
    if (!act) throw new Error('listFile.right');
    return act.permissionId;
  };
  const may: ListFilesGateway['may'] = async (view, of) => {
    const act = actOf(view, of.entityId);
    return (
      act !== null &&
      (await operations
        .previewTaskEligibility(
          view as Parameters<typeof operations.previewTaskEligibility>[0],
          [act.operationId],
          of.company,
        )
        .catch(() => 'ineligible' as const)) === 'eligible'
    );
  };
  return {
    may,
    read: async (view, of, asked) =>
      'fileId' in asked
        ? read(view, of, { files: [asked.fileId] })
        : 'holding' in asked
          ? read(view, of, { records: asked.holding })
          : read(view, of, asked),
    make: async (view, of, file) => {
      const before = await one(view, of, file.fileId);
      if (before) return { outcome: 'made', file: before };
      const permission = right(view, of);
      // The database asks it too, but after the records are held and named.
      if (!(await may(view, of))) throw new Error('listFile.right');
      const context = trustedContextForRequestRuntimeView(view);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        // The files of a view come with the highest number first.
        const [last] = await read(view, of, { viewId: file.viewId });
        const number = String(BigInt(last?.number ?? '0') + 1n);
        const outcome = await withRecordWrite(pool, context, async (client) => {
          // Held first: who voids one at this moment is waited for and seen.
          const stands = await stagesNow(
            client,
            view,
            of.entityId,
            file.records.map(({ recordId }) => recordId),
            true,
          );
          if (stands?.not.length) return stands.not;
          // What is written was read before they were held.
          if (
            stands &&
            file.records.some(
              ({ recordId, revision }) =>
                stands.now.get(recordId)!.revision !== String(revision),
            )
          )
            throw new Error('listFile.changed');
          const day =
            of.company === null
              ? new Date().toISOString().slice(0, 10)
              : (
                  await withModuleRuntimeRole(client, () =>
                    readCompanyCivilDays(client, of.company!, new Date(), [0]),
                  )
                ).get(0)!.day;
          const written = file.write(number, day);
          const { rows } = await client.query<{ outcome: string }>(
            'SELECT platform.list_file_make($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS outcome',
            [
              permission,
              of.entityId,
              of.company,
              file.fileId,
              file.viewId,
              file.viewLabel,
              number,
              day,
              JSON.stringify(
                [...written.sums].map(([columnId, { value, unit }]) => ({
                  ...file.column(columnId),
                  value,
                  unit,
                })),
              ),
              digestOf(written.text),
              JSON.stringify(
                file.records.map(({ recordId, revision }) => ({
                  r: recordId,
                  v: revision,
                })),
              ),
            ],
          );
          return rows[0]!.outcome;
        });
        if (typeof outcome !== 'string')
          return {
            outcome: 'notPosted',
            ...(await named(view, of, outcome)),
          };
        if (outcome === 'made')
          return {
            outcome,
            file: (await one(view, of, file.fileId))!,
          };
        if (outcome === 'taken') {
          // The same press, sent twice at once: the other one made this file.
          const same = await one(view, of, file.fileId);
          if (same) return { outcome: 'made', file: same };
          return {
            outcome,
            files: await read(view, of, {
              records: file.records.map(({ recordId }) => recordId),
            }),
          };
        }
      }
      throw new Error('listFile.again');
    },
    notPosted: async (view, of, recordIds) => {
      const stands = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => stagesNow(client, view, of.entityId, recordIds, false),
      );
      return named(view, of, stands?.not ?? []);
    },
    takeBack: async (view, of, fileId, reason) => {
      const permission = right(view, of);
      return withRecordWrite(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ done: boolean }>(
              'SELECT platform.list_file_take_back($1,$2,$3,$4,$5) AS done',
              [permission, of.entityId, of.company, fileId, reason],
            )
          ).rows[0]!.done,
      );
    },
  };
}
