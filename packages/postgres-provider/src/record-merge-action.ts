/**
 * MERGE-RECORDS-1 behind the catalogue since BUTTON-ACTS-2: one of two records
 * that were made for the same thing goes away. What may be merged, what stands in
 * the way and what moves is the merge's own (`record-merge.ts`); here both
 * records and every effect are put into the general parts.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type {
  MergeBlockerGroup,
  MergePair,
  RecordMergeAnswer,
  RecordMergeGateway,
  RecordMergeStanding,
} from './record-merge.js';
import {
  mergeEffects,
  mergeReason,
  RECORD_MERGE_GUARDS,
} from './record-merge-words.js';
import { recordChoices } from './record-choices.js';
import { recordSides } from './record-sides.js';
import type {
  FormReceipts,
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepReading,
  StepRecord,
  StepRefused,
  StepSentence,
  StepThing,
} from './step-engines.js';

type Preview = Extract<RecordMergeAnswer, { readonly kind: 'preview' }>;
type Ready = NonNullable<Preview['confirmation']>;
const MOST_CHOICES = 20;
const STAYS = [
  { id: 'other', label: 'The other one' },
  { id: 'this', label: 'This one' },
] as const;

const readProof = (proof: string | null): Ready | null => {
  try {
    const value = JSON.parse(proof ?? '') as Partial<Ready> | null;
    return value &&
      typeof value.token === 'string' &&
      typeof value.digest === 'string' &&
      (value.stockToken === null || typeof value.stockToken === 'string')
      ? (value as Ready)
      : null;
  } catch {
    return null;
  }
};

export function mergeDuplicateEngine(options: {
  readonly merges: RecordMergeGateway;
  readonly queryGateway: SemanticQueryGateway;
  readonly receipts: FormReceipts;
}): StepEngine {
  const { merges, queryGateway } = options;

  const blockersOf = (groups: readonly MergeBlockerGroup[]): StepSentence[] =>
    groups.map((group) => {
      const more = group.count - group.shown.length;
      return [
        `${group.typeLabel}: `,
        ...group.shown.flatMap((one, at) => [
          ...(at ? [', '] : []),
          {
            entityId: group.entityId,
            recordId: one.recordId,
            label: one.label,
          },
          ...(one.why?.length ? [` (${mergeReason(one.why)})`] : []),
        ]),
        ...(more > 0
          ? [
              `${group.shown.length ? ', ' : ''}${String(more)} more${group.shown.length < Math.min(5, group.count) ? ' (some you cannot open)' : ''}`,
            ]
          : []),
      ];
    });
  const blocked = (seen: Preview): StepRefused => ({
    kind: 'refused',
    reason: 'open',
    sentence: `${seen.duplicate.label} cannot be merged yet: something on these is not finished, or not billed, paid or returned yet. Finish them first, or change them to name ${seen.keep.label}:`,
    parts: [
      {
        kind: 'follows',
        title: 'What stands in the way',
        sentences: [
          ...blockersOf(seen.blockers),
          ...seen.guards.map(
            (guard) =>
              RECORD_MERGE_GUARDS[guard] ?? 'Something else still uses it.',
          ),
        ],
      },
    ],
  });
  const refusalOf = (
    answer: Exclude<RecordMergeAnswer, { readonly kind: 'merged' }>,
  ): StepRefused =>
    answer.kind === 'refused'
      ? { kind: 'refused', reason: answer.reason }
      : blocked(answer);
  const mergedSays = (
    entityId: string,
    pressedOn: string,
    done: Extract<RecordMergeAnswer, { readonly kind: 'merged' }>,
  ): StepDone => ({
    kind: 'done',
    says: [
      `${done.duplicate.label} was merged into ${done.keep.label}.${done.stockMoved ? ' Its stock moved with it.' : ''}`,
    ],
    made: [
      { entityId, ...done.duplicate, archived: true },
      { entityId, ...done.keep },
    ],
    ...(done.duplicate.recordId === pressedOn && { gone: true as const }),
  });

  const asking = async (
    view: RequestRuntimeView,
    thing: StepThing,
    standing: RecordMergeStanding,
    answers: StepAnswers,
    search: string,
    problem: string | null,
  ): ReturnType<StepEngine['read']> => {
    const entityId = thing.entityId!;
    const { record, company, alike, from } = standing;
    const link = (one: { recordId: string; label: string }): StepRecord => ({
      entityId,
      recordId: one.recordId,
      label: one.label,
    });
    const own = alike
      .find((group) =>
        group.some(({ recordId }) => recordId === record.recordId),
      )
      ?.filter(({ recordId }) => recordId !== record.recordId);
    const others = alike.filter(
      (group) => !group.some(({ recordId }) => recordId === record.recordId),
    );
    const found = await recordChoices(
      queryGateway,
      view,
      entityId,
      [search],
      answers.other ? [answers.other] : [],
      company,
      MOST_CHOICES,
    );
    // The probable ones come first, while nothing is searched for.
    const first = search ? [] : (own ?? []);
    const offered = [
      ...first.map(({ recordId, label }) => ({
        id: recordId,
        label,
        detail: 'almost the same name or code',
      })),
      ...found.filter(
        ({ id }) =>
          id !== record.recordId &&
          !first.some(({ recordId }) => recordId === id),
      ),
    ];
    const parts: StepPart[] = [
      {
        kind: 'facts',
        rows: [{ label: standing.typeLabel, value: link(record) }],
      },
      ...(from.length
        ? [
            {
              kind: 'follows' as const,
              title: 'Merged into this record',
              sentences: from.map(({ label }) => label),
            },
          ]
        : []),
      ...(others.length
        ? [
            {
              kind: 'follows' as const,
              title: 'Other probable duplicates',
              sentences: [
                'Their names or codes differ only by capitals, spaces, punctuation or a word such as Inc. Open one of them to merge it. At most ten groups are shown.',
                ...others.map((group) =>
                  group.flatMap((one, at) => [
                    ...(at ? [' or '] : []),
                    link(one),
                  ]),
                ),
              ],
            },
          ]
        : []),
    ];
    return {
      kind: 'ask',
      parts,
      starts: { stays: 'other' },
      choices: { other: offered, stays: STAYS },
      hints: [
        ...(found.length >= MOST_CHOICES
          ? [
              {
                ask: 'other',
                says: 'There are more. Search to find another one.',
              },
            ]
          : []),
        ...(offered.length
          ? []
          : [{ ask: 'other', says: 'No other record matches.' }]),
      ],
      problem,
      ...(problem && { problemAt: 'stays' }),
    };
  };

  /** Both records, and every effect of it. */
  const reviewing = async (
    view: RequestRuntimeView,
    pair: MergePair,
    pressedOn: string,
    seen: Preview,
    ready: Ready,
  ): Promise<StepReading | StepRefused> => {
    const { entityId } = pair;
    const names = await merges.fields(view, entityId);
    const fields = await recordSides(queryGateway, view, {
      entityId,
      records: [pair.duplicateId, pair.keepId],
      company: seen.company,
      ...names,
    });
    if (!fields) return { kind: 'refused', reason: 'notFound' };
    const parts: StepPart[] = [
      {
        kind: 'sides',
        heads: ['Goes away', 'Stays'],
        records: [
          { entityId, ...seen.duplicate },
          { entityId, ...seen.keep },
        ],
        zone: 'UTC',
        fields,
      },
      { kind: 'follows', sentences: mergeEffects(seen) },
    ];
    return {
      kind: 'review',
      parts,
      agreed: JSON.parse(
        JSON.stringify([
          pair,
          ready.digest,
          fields.map(({ what }) => what),
          mergeEffects(seen),
        ]),
      ) as unknown,
      // Its stock keys are known only when the plan is made again.
      locks: null,
      proof: () => JSON.stringify(ready),
      run: async ({ proof, requestKey }) => {
        const confirmation = readProof(proof);
        if (!confirmation) return { kind: 'refused', reason: 'changed' };
        const done = await merges.confirm(view, {
          ...pair,
          ...confirmation,
          requestKey,
        });
        return done.kind === 'merged'
          ? mergedSays(entityId, pressedOn, done)
          : refusalOf(done);
      },
    };
  };

  return Object.freeze({
    kind: 'mergeDuplicate',
    may: (view: RequestRuntimeView, thing: StepThing) =>
      merges.may(view, thing.entityId!, thing.company),
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
      { filled, search }: Parameters<StepEngine['read']>[3],
    ): ReturnType<StepEngine['read']> {
      const entityId = thing.entityId!;
      const standing = await merges.standing(view, entityId, thing.recordId!);
      if (!standing) return { kind: 'refused', reason: 'notFound' };
      // Asked in the company the record itself belongs to.
      if (!standing.mayMerge)
        return {
          kind: 'refused',
          reason: standing.into
            ? 'mergedElsewhere'
            : standing.record.archived
              ? 'archived'
              : 'notAllowed',
        };
      const stays = answers.stays || 'other';
      const wrong = !STAYS.some(({ id }) => id === stays);
      if (!filled || !answers.other || wrong)
        return asking(
          view,
          thing,
          standing,
          answers,
          search.other ?? '',
          filled && wrong ? 'Say which of the two stays.' : null,
        );
      const [duplicateId, keepId] =
        stays === 'this'
          ? [answers.other, thing.recordId!]
          : [thing.recordId!, answers.other];
      const pair: MergePair = { entityId, duplicateId, keepId };
      const seen = await merges.preview(view, pair);
      if (seen.kind === 'merged')
        return {
          kind: 'nothing',
          says: mergedSays(entityId, thing.recordId!, seen).says[0]!,
        };
      return seen.kind === 'preview' && seen.confirmation
        ? reviewing(view, pair, thing.recordId!, seen, seen.confirmation)
        : refusalOf(seen);
    },
    async did(
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> {
      const archive = await merges.archives(view, thing.entityId!);
      if (!archive || !(await options.receipts(view, [archive], requestKey)))
        return null;
      const standing = await merges.standing(
        view,
        thing.entityId!,
        thing.recordId!,
      );
      return standing?.into
        ? {
            kind: 'done',
            says: [
              `${standing.record.label} was merged into ${standing.into.label}.`,
            ],
            made: [
              {
                entityId: thing.entityId!,
                recordId: standing.into.recordId,
                label: standing.into.label,
              },
            ],
            gone: true,
          }
        : { kind: 'done', says: [] };
    },
  });
}
