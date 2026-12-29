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
import { zoned } from '../../runtime/src/refusal-sentences.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';

/** Where files are kept: a record type, in one company or shared by all. */
export interface FilesOf {
  readonly entityId: string;
  readonly company: string | null;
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
  readonly records: number;
  readonly sums: readonly {
    readonly label: string;
    readonly value: string;
    readonly unit: string | null;
  }[];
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
      readonly label: (columnId: string) => string;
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

interface Row {
  readonly file_id: string;
  readonly view_id: string;
  readonly view_label: string;
  readonly file_number: string;
  readonly file_day: string;
  readonly record_count: number;
  readonly sums: MadeFile['sums'];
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
): Promise<readonly MadeFile[]> => {
  const permission = readRightOf(view, of.entityId);
  return permission ? filesRead(client, permission, of, { most }) : [];
};
/** What a file adds up to, "Amount CAD 1493.38". */
export const inFileWords = ({ sums }: Pick<MadeFile, 'sums'>) =>
  sums.map(({ label, value, unit }) =>
    [label, unit, value].filter(Boolean).join(' '),
  );

export function createListFiles(
  pool: Pool,
  operations: Pick<SemanticOperationGateway, 'previewTaskEligibility'>,
): ListFilesGateway {
  const read = async (
    view: RequestRuntimeView,
    of: FilesOf,
    asked: Parameters<typeof filesRead>[3],
  ): Promise<readonly MadeFile[]> => {
    const permission = readRightOf(view, of.entityId);
    return permission
      ? withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) => filesRead(client, permission, of, asked),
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
  return {
    may: async (view, of) => {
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
    },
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
      const context = trustedContextForRequestRuntimeView(view);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        // Its files are made one after the other, so the newest has the most.
        const [last] = await read(view, of, { viewId: file.viewId });
        const number = String(BigInt(last?.number ?? '0') + 1n);
        const outcome = await withRecordWrite(pool, context, async (client) => {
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
                  label: file.label(columnId),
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
