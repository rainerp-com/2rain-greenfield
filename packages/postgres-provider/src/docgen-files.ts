import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { DocumentGenerationFiles } from '../../canonical-model/src/document-generation-schema.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { CopiedLine } from './docgen-copied-lines.js';
import { documentDefinition } from './document-attachments.js';

/**
 * OUTSIDE-1-A6: the files a button takes along, linked in the transaction that
 * makes the records. The database asks for each file whether this person may
 * open it and may add it there, whether it stands and was checked, and whether
 * there is room (0473); here is only said from what into what.
 */
interface Move {
  readonly fromEntity: string;
  readonly fromRecord: string;
  readonly toEntity: string;
  readonly toRecord: string;
  readonly stop: boolean;
  readonly places: readonly {
    readonly fromField: string;
    readonly fromKind: string | null;
    readonly toField: string;
    readonly toKind: string | null;
  }[];
}
/** One record a press makes, and what it is made from. */
export interface MadeWithFiles {
  readonly recordId: string;
  readonly from: readonly {
    readonly entityId: string;
    readonly recordId: string;
  }[];
  readonly lines: readonly {
    readonly recordId: string;
    readonly copied: CopiedLine;
  }[];
}

export function fileMoves(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  createdEntityId: string,
  taken: readonly DocumentGenerationFiles[],
  made: readonly MadeWithFiles[],
): readonly Move[] {
  const owner = new Map(
    (documentDefinition(view)?.fields ?? []).map((one) => [
      one.fieldId as string,
      one.entityId as string,
    ]),
  );
  const lineType = (relationId: string | undefined) =>
    storage.relations.find((one) => one.relationId === relationId)
      ?.sourceEntityId;
  const sent = new Set<string>();
  const move = (
    files: DocumentGenerationFiles,
    from: { readonly entityId: string; readonly recordId: string },
    to: { readonly entityId: string; readonly recordId: string },
  ): Move[] => {
    const places = files.places.flatMap((pair) => {
      // Two buttons that make one record together: the first one says where.
      const once = JSON.stringify([
        from.recordId,
        to.recordId,
        pair.from.fieldId,
        pair.from.categoryId ?? null,
      ]);
      if (
        owner.get(pair.from.fieldId) !== from.entityId ||
        owner.get(pair.to.fieldId) !== to.entityId ||
        sent.has(once)
      )
        return [];
      sent.add(once);
      return [
        {
          fromField: pair.from.fieldId,
          fromKind: pair.from.categoryId ?? null,
          toField: pair.to.fieldId,
          toKind: pair.to.categoryId ?? null,
        },
      ];
    });
    return places.length
      ? [
          {
            fromEntity: from.entityId,
            fromRecord: from.recordId,
            toEntity: to.entityId,
            toRecord: to.recordId,
            stop: files.whenLeft === 'stop',
            places,
          },
        ]
      : [];
  };
  return taken.flatMap((files) =>
    made.flatMap((one) => {
      const record = { entityId: createdEntityId, recordId: one.recordId };
      return [
        ...one.from.flatMap((from) => move(files, from, record)),
        ...one.lines.flatMap(({ recordId, copied }) => {
          const entityId = lineType(copied.fromRelationId);
          const into = lineType(copied.toRelationId);
          if (!copied.from || !entityId || !into) return [];
          const from = { entityId, recordId: copied.from };
          return [
            ...move(files, from, { entityId: into, recordId }),
            ...move(files, from, record),
          ];
        }),
      ];
    }),
  );
}

type Reasons = Readonly<
  Record<
    'closed' | 'off' | 'unchecked' | 'refused' | 'adding' | 'place',
    number
  >
>;
interface Carried {
  readonly carried: number;
  readonly left: Reasons;
  /** Of those, the ones that stop the press: never one that was taken off, nor
   * one the check refused, which nobody can put right. */
  readonly held: Reasons;
  readonly stopped: boolean;
  readonly full: 'place' | 'store' | null;
}

export async function carryFiles(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  moves: readonly Move[],
): Promise<Carried> {
  const { rows } = await client.query<{ said: Carried }>(
    'SELECT platform.carry_record_files($1,$2::jsonb,$3) AS said',
    [company, JSON.stringify(moves), view.release.releaseId],
  );
  return rows[0]!.said;
}

const files = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${String(count)} ${many}`;
/** How many did not go, and why: never which. */
const leftWords = (left: Reasons): readonly string[] =>
  (
    [
      ['closed', 'that you may not open', 'that you may not open'],
      ['off', 'that was taken off', 'that were taken off'],
      ['unchecked', 'that is not checked yet', 'that are not checked yet'],
      ['refused', 'that did not pass the check', 'that did not pass the check'],
      [
        'adding',
        'that you may not add to the new record',
        'that you may not add to the new record',
      ],
      [
        'place',
        'that the new place does not take',
        'that the new place does not take',
      ],
    ] as const
  ).flatMap(([why, one, many]) =>
    left[why] > 0 ? [files(left[why], `file ${one}`, `files ${many}`)] : [],
  );

/** Why nothing is made; undefined when all is well. */
export function filesRefusal(
  button: string,
  said: Carried,
): string | undefined {
  if (!said.stopped) return undefined;
  if (said.full === 'place')
    return `${button}: the new record has no room for all files that go along. Nothing was made.`;
  if (said.full === 'store')
    return `${button}: there is no more room for files in this business. Nothing was made.`;
  const waits =
    said.held.unchecked > 0
      ? ' A file that is not checked yet was sent within the last day, and this passes by itself.'
      : '';
  return `${button} takes files along, and not all of them can go: ${leftWords(said.held).join(', ')}. Nothing was made.${waits} Put that right, or let the button go on without them.`;
}
/** What a press that made its records says of the files. `said` is undefined
 * for a press sent again: what it said the first time is not known any more. */
export const filesNotes = (said: Carried | undefined): readonly string[] => {
  if (!said)
    return [
      'This press was made before. Which files went along stands on the new record.',
    ];
  const left = leftWords(said.left);
  return [
    ...(said.carried > 0
      ? [`${files(said.carried, 'file', 'files')} went along.`]
      : []),
    ...(left.length ? [`Left behind: ${left.join(', ')}.`] : []),
  ];
};
