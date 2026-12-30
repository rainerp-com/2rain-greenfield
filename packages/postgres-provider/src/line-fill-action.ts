/**
 * BOM-1 behind the catalogue since BUTTON-ACTS-2: a record's lines are added
 * from the lines of the record one of its links names. Which rows, how much of
 * each and that the same ones are never added twice is the fill's own
 * (`previewLineFill`, `previewDigest`); here they stand as a table to read.
 */
import { randomUUID } from 'node:crypto';

import {
  LineFillRefusal,
  type LineFillBinding,
} from '../../canonical-model/src/line-fill.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../runtime/src/record-follows.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LineFillPreview,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { designWords } from './design-words.js';
import { readRecordLabels } from './record-labels.js';
import type {
  FormReceipts,
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepRecord,
  StepRefused,
  StepThing,
  StepValue,
} from './step-engines.js';
import { stepRecord } from './step-record.js';

/** What the press said of records it left alone. */
const saidBy = (result: unknown): readonly string[] => {
  const notes = (result as { readonly notes?: unknown } | null | undefined)
    ?.notes;
  return Array.isArray(notes)
    ? notes.filter((one): one is string => typeof one === 'string')
    : [];
};
/** A refusal of the fill, or of a record that has to follow it; null raises. */
function refusalOf(error: unknown): StepRefused | null {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    if (e instanceof LineFillRefusal)
      return { kind: 'refused', reason: e.code.replace(/^lineFill\./u, '') };
    if (e instanceof RecordFollowsReview)
      return { kind: 'refused', reason: 'stalePreview' };
    if (e instanceof RecordFollowsRefusal)
      return { kind: 'refused', reason: 'follows', sentence: e.sentence };
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

export function fillLinesEngine(options: {
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewFollows' | 'previewLineFill' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly receipts: FormReceipts;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}): StepEngine {
  const { operationGateway, mediation, queryGateway } = options;

  const fillsOf = (
    view: RequestRuntimeView,
    entityId: string,
  ): readonly LineFillBinding[] =>
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      (op) =>
        op.lifecycle === 'active' &&
        'lineFill' in op &&
        op.lineFill?.targetEntity === entityId
          ? [op.lineFill]
          : [],
    );
  const may = async (
    view: RequestRuntimeView,
    { id }: LineFillBinding,
    company: string | null,
  ) =>
    (await operationGateway.previewTaskEligibility(view, [id], company)) ===
    'eligible';

  /** The fills this person may press at the stage the record is in, and the
   * record each would read; null: the record is not theirs to open. */
  const standing = async (view: RequestRuntimeView, thing: StepThing) => {
    const found: {
      readonly fill: LineFillBinding;
      readonly from: string | null;
    }[] = [];
    for (const fill of fillsOf(view, thing.entityId!)) {
      if (!(await may(view, fill, thing.company))) continue;
      const record = await stepRecord(queryGateway, view, thing, [
        fill.sourceLink,
      ]);
      if (!record) return null;
      if (
        fill.allowedStates.some(
          (state) => state === record.values[fill.stateField],
        )
      )
        found.push({
          fill,
          from: record.relationLabels?.[fill.sourceLink]?.recordId ?? null,
        });
    }
    return found;
  };

  const named = async (
    view: RequestRuntimeView,
    entityId: string,
    ids: readonly string[],
    company: string | null,
  ): Promise<ReadonlyMap<string, StepRecord>> =>
    new Map(
      [
        ...(await readRecordLabels(
          queryGateway,
          view,
          entityId,
          ids,
          company ?? '',
          true,
        )),
      ].map(([recordId, label]) => [recordId, { entityId, recordId, label }]),
    );

  /** The rows as they will stand on the record, each in its own column. */
  const tableOf = async (
    view: RequestRuntimeView,
    thing: StepThing,
    fill: LineFillBinding,
    preview: LineFillPreview,
  ): Promise<StepPart> => {
    const words = designWords(view, thing.entityId!);
    const relations =
      (await options.storage(view.release.releaseId))?.relations ?? [];
    const filled = [...fill.map, ...(fill.amounts ?? [])];
    const names = new Map<string, StepRecord>();
    for (const { to } of filled) {
      const target = relations.find(({ relationId }) => relationId === to);
      const ids = preview.rows.flatMap((row) => row.relations[to] ?? []);
      if (target && ids.length)
        for (const [id, one] of await named(
          view,
          target.targetEntityId,
          ids,
          thing.company,
        ))
          names.set(id, one);
    }
    return {
      kind: 'table',
      title: 'Lines to add',
      columns: filled.map((one) => ({
        label:
          'label' in one ? one.label : words.column(fill.targetLines, one.to),
        ...(('scaled' in one ? one.scaled : true) && {
          figures: true as const,
        }),
      })),
      rows: preview.rows.map((row) =>
        filled.map(({ to }): StepValue => {
          const linked = row.relations[to];
          return linked
            ? (names.get(linked) ?? 'a record you cannot open')
            : // SMALL-CURES-1: an amount reads as on every page.
              words.value(to, row.values[to]);
        }),
      ),
    };
  };

  /** A line that cannot be saved as it would be filled: the design leaves out
   * what it needs, or the record it is filled from has none. */
  const missingIn = (
    view: RequestRuntimeView,
    fill: LineFillBinding,
    { rows }: LineFillPreview,
  ): StepRefused | null => {
    const contract = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      ({ operationId }) => operationId === fill.createOperation,
    )?.inputContract;
    if (!contract) return null;
    const words = designWords(view, fill.targetEntity);
    // What the setup starts by itself is filled in when the line is saved.
    const started = new Set<string>(
      (contract.resolvedValues ?? []).map(({ fieldId }) => fieldId),
    );
    const missing = [
      ...contract.fields
        .filter(
          ({ required, fieldId }) =>
            required &&
            !started.has(fieldId) &&
            rows.some(({ values }) => {
              const value = values[fieldId];
              return typeof value === 'string'
                ? value.trim() === ''
                : value === undefined || value === null;
            }),
        )
        .map(({ fieldId }) => fieldId),
      ...contract.relationInputs
        .filter(
          ({ required, relationId }) =>
            required &&
            !started.has(relationId) &&
            relationId !== fill.targetLines &&
            rows.some(({ relations }) => !relations[relationId]),
        )
        .map(({ relationId }) => relationId),
    ].map((id) => `“${words.column(fill.targetLines, id)}”`);
    return missing.length
      ? {
          kind: 'refused',
          reason: 'leavesOut',
          sentence: `A line cannot be saved without ${missing.join(', ')}, and ${words.link(fill.sourceLink)} gives none for every line. Nothing was added. Add the lines by hand, or ask whoever sets up the app to have ${missing.length === 1 ? 'it' : 'them'} copied too.`,
        }
      : null;
  };

  const reviewing = async (
    view: RequestRuntimeView,
    thing: StepThing,
    fill: LineFillBinding,
    about: StepPart,
  ): ReturnType<StepEngine['read']> => {
    const { recordId, company } = thing;
    const preview = await operationGateway.previewLineFill(
      view,
      fill.id,
      recordId!,
    );
    const leftOut = missingIn(view, fill, preview);
    if (leftOut) return leftOut;
    const invoke = (grant: string, key: string) => ({
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId: fill.id,
      idempotencyKey: key,
      confirmationGrant: grant,
      input: preview.input,
    });
    // RECORD-FOLLOWS-1: the lines may need records that follow them.
    const follows = await operationGateway
      .previewFollows(
        view,
        invoke(
          mediation.issueOrdinaryGrant(view, fill.id, preview.input),
          randomUUID(),
        ),
        mediation.issueInvocation(view, 'UI', company ?? undefined),
      )
      .catch((error: unknown) => {
        if (refusalOf(error) || uncertainFailure(error)) throw error;
        return null;
      });
    const notes = preview.notes ?? [];
    const sentences = [...notes, ...(follows?.sentences ?? [])];
    return {
      kind: 'review',
      parts: [
        about,
        await tableOf(view, thing, fill, preview),
        ...(sentences.length ? [{ kind: 'follows' as const, sentences }] : []),
      ],
      // The rows, how much of each and the version of both records are in the
      // fill's own digest; the write compares it again under its locks.
      agreed: { fill: fill.id, input: preview.input, notes, follows },
      locks: null,
      proof: () => mediation.issueOrdinaryGrant(view, fill.id, preview.input),
      run: async ({ proof, requestKey }): Promise<StepDone | StepRefused> => {
        if (proof === null) return { kind: 'refused', reason: 'changed' };
        try {
          const done = await operationGateway.invoke(
            view,
            invoke(proof, requestKey),
            mediation.issueInvocation(
              view,
              'UI',
              company ?? undefined,
              undefined,
              follows?.digest,
            ),
          );
          if (done.outcome !== 'succeeded')
            return { kind: 'refused', reason: 'unavailable' };
          return {
            kind: 'done',
            says: [
              `${preview.rows.length === 1 ? '1 line was' : `${String(preview.rows.length)} lines were`} added.`,
            ],
            left: saidBy(done.capabilityResult),
          };
        } catch (error) {
          const why = refusalOf(error);
          if (why) return why;
          throw error;
        }
      },
    };
  };

  return Object.freeze({
    kind: 'fillLines',
    may: async (
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
    ) => {
      // The exact one that was answered; without an answer, any.
      for (const fill of fillsOf(view, thing.entityId!))
        if (
          (!answers.from || answers.from === fill.id) &&
          (await may(view, fill, thing.company))
        )
          return true;
      return false;
    },
    there: async (view: RequestRuntimeView, thing: StepThing) =>
      (await standing(view, thing))?.length ? {} : null,
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
      { filled }: { readonly filled: boolean },
    ): ReturnType<StepEngine['read']> {
      const all = await standing(view, thing);
      if (!all) return { kind: 'refused', reason: 'notFound' };
      if (!all.length) return { kind: 'refused', reason: 'stateRefused' };
      const words = designWords(view, thing.entityId!);
      const chosen =
        all.find(({ fill }) => fill.id === answers.from) ??
        (all.length === 1 && !answers.from ? all[0] : undefined);
      if (answers.from && !chosen)
        return { kind: 'refused', reason: 'stateRefused' };
      const from =
        chosen?.from &&
        (
          await named(
            view,
            chosen.fill.sourceEntity,
            [chosen.from],
            thing.company,
          )
        ).get(chosen.from);
      const about: StepPart = {
        kind: 'facts',
        rows: [
          {
            label: words.own,
            value: (
              await named(
                view,
                thing.entityId!,
                [thing.recordId!],
                thing.company,
              )
            ).get(thing.recordId!)!,
          },
          ...(chosen
            ? [
                {
                  label: words.link(chosen.fill.sourceLink),
                  value: from || 'empty',
                },
              ]
            : []),
        ],
      };
      if (!filled || !chosen)
        return {
          kind: 'ask',
          parts: [about],
          starts: all.length === 1 ? { from: all[0]!.fill.id } : {},
          choices: {
            from: all.map(({ fill }) => ({
              id: fill.id,
              label: words.link(fill.sourceLink),
            })),
          },
          problem: filled ? 'Say from which one the lines come.' : null,
          problemAt: 'from',
        };
      try {
        return await reviewing(view, thing, chosen.fill, about);
      } catch (error) {
        const why = refusalOf(error);
        if (why) return why;
        throw error;
      }
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      const fills = fillsOf(view, thing.entityId!).map(({ id }) => id);
      return fills.length && (await options.receipts(view, fills, requestKey))
        ? { kind: 'done', says: ['The lines were added.'] }
        : null;
    },
  });
}
