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
import {
  namesOf,
  nothingInPlaces,
  ONLY_SUGGESTED,
  startingValueOf,
  StartingValueRefusal,
} from '../../canonical-model/src/starting-value.js';
import {
  startingValues,
  type CompiledStartingValue,
} from '../../canonical-model/src/starting-value-schema.js';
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
import { pageSetRead, readPageRows } from './charge-page.js';
import { designWords } from './design-words.js';
import { linkOfLineCost } from './line-cost-for.js';
import {
  readRecordLabels,
  recordLabel,
  recordLabelFields,
} from './record-labels.js';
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
import { stepRecord, stepRecords } from './step-record.js';

/** So many lines ask at a time what their values would start as. */
const LINES_AT_ONCE = 4;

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
    | 'invoke'
    | 'previewFollows'
    | 'previewLineFill'
    | 'previewTaskEligibility'
    | 'proposeChoices'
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

  /**
   * KIND-1-CURE: what a must of these rows would start as, read as this person
   * may read it, before anybody says yes. Nobody can type it here, so where
   * nothing is found the write refuses the whole fill. A sentence: nothing is
   * found, and why; `null`: something is; `undefined`: it cannot be told from
   * here (a mark-up table, a price of a list, a value that is hidden from
   * them), and the write alone decides.
   *
   * KIND-1-CURE-2: the write fills the values of a line one after another, so
   * what is still empty on it is nothing only where no one but a person fills
   * it in. A line is refused here only where the write refuses it for certain.
   */
  const startsOf = (
    view: RequestRuntimeView,
    thing: StepThing,
    fill: LineFillBinding,
    relations: StorageTargetPayloadV1['relations'],
  ) => {
    type Row = LineFillPreview['rows'][number];
    /** `undefined`: not known; `null`: there is nothing. */
    type Found = unknown;
    const started = startedLinks(view, fill);
    const contract = contractOf(view, fill);
    const typed = new Set<string>([
      ...(contract?.fields ?? []).map(({ fieldId }) => fieldId),
      ...(contract?.relationInputs ?? []).map(({ relationId }) => relationId),
    ]);
    // The write itself says what the parts of a line are for, also where the
    // copied one no longer fits.
    const costFor = linkOfLineCost(view, fill.targetLineEntity);
    /** Whether the write may still put something in an empty value of a line. */
    const fillsItself = (id: string) =>
      id === costFor || started.has(id) || !typed.has(id);
    const linkOf = (id: string) =>
      relations.find(({ relationId }) => relationId === id);
    /** A record a value starts from, with this one link of it: all lines that
     * start from this type are answered by one question. */
    const open = async (entityId: string, recordId: string, link?: string) =>
      (
        await pageSetRead(
          JSON.stringify(['line-fill', thing.company, entityId, link ?? null]),
          [recordId],
          (ids) =>
            stepRecords(
              queryGateway,
              view,
              { ...thing, entityId },
              ids,
              link === undefined ? [] : [link],
            ),
        )
      ).get(recordId);
    const holds = async (
      entityId: string,
      recordId: string,
      id: string,
    ): Promise<Found> => {
      const link = linkOf(id);
      const record = await open(entityId, recordId, link && id);
      if (!record) return undefined;
      if (link) {
        const linked = record.relationLabels?.[id];
        // There is one, and it is not theirs to know of: the write may follow it.
        return !linked || (linked.recordId === null && linked.label !== null)
          ? undefined
          : linked.recordId;
      }
      return record.withheldFieldIds?.includes(id) || !(id in record.values)
        ? undefined
        : (record.values[id] ?? null);
    };
    /** A value of the line as the write will find it, whatever it fills first. */
    const onLine = (value: unknown, { fieldId }: { fieldId: string }): Found =>
      fieldId === costFor || (isEmpty(value) && fillsItself(fieldId))
        ? undefined
        : (value ?? null);
    return async (
      rule: CompiledStartingValue,
      row: Row,
    ): Promise<string | null | undefined> => {
      const { names, fieldId } = rule;
      if (rule.suggest) return ONLY_SUGGESTED;
      if (rule.prices) return undefined;
      if (rule.remembers) {
        // What it goes by may stand on the record these lines are added to.
        const same: Record<string, never> = {};
        for (const one of rule.remembers.same) {
          const value =
            one.via === undefined
              ? onLine(
                  row.relations[one.fieldId] ?? row.values[one.fieldId],
                  one,
                )
              : await holds(thing.entityId!, thing.recordId!, one.fieldId);
          if (value === undefined) return undefined;
          if (value !== null) same[one.fieldId] = value as never;
        }
        const key = JSON.stringify(same);
        const before = await pageSetRead(
          JSON.stringify(['line-fill-choices', thing.company, fieldId]),
          [key],
          async (asked) => {
            const chosen = await operationGateway.proposeChoices(view, {
              entityId: fill.targetLineEntity,
              fieldId,
              company: thing.company,
              same: asked.map((one) => JSON.parse(one) as typeof same),
            });
            return new Map(asked.map((one, at) => [one, !!chosen[at]]));
          },
        );
        if (before.get(key)) return null;
      }
      const at = async (
        relationId: string | undefined,
        through: string | undefined,
        id: string,
      ): Promise<Found> => {
        // On the line itself: only what is copied is known by now.
        if (relationId === undefined)
          return row.values[id] === undefined
            ? undefined
            : onLine(row.values[id], { fieldId: id });
        if (relationId === costFor) return undefined;
        const first = linkOf(relationId);
        const linked =
          relationId === fill.targetLines
            ? thing.recordId
            : row.relations[relationId];
        if (!first) return undefined;
        // A link that starts by itself is not followed.
        if (!linked) return fillsItself(relationId) ? undefined : null;
        if (through === undefined)
          return holds(first.targetEntityId, linked, id);
        const next = await holds(first.targetEntityId, linked, through);
        const further = linkOf(through);
        return typeof next === 'string' && further
          ? holds(further.targetEntityId, next, id)
          : (next as null | undefined);
      };
      /** Something is there; one too large for the field the write refuses. */
      const fits = (value: Found) => {
        if (!rule.decimal) return null;
        try {
          startingValueOf(rule, { source: value as string });
          return null;
        } catch (error) {
          if (error instanceof StartingValueRefusal) return undefined;
          throw error;
        }
      };
      const { otherwise, places } = rule;
      if (places) {
        const asked: { name: string; why?: 'long' }[] = [];
        for (const place of places) {
          const found = await at(
            place.relationId,
            place.through,
            place.fieldId,
          );
          if (found === undefined) return undefined;
          const value =
            place.options && found !== null
              ? place.options[String(found)]
              : found;
          const long =
            typeof value === 'string' &&
            rule.longest !== undefined &&
            [...value].length > rule.longest;
          if (!isEmpty(value) && !long) return fits(value);
          asked.push({ name: place.name, ...(long && { why: 'long' }) });
        }
        return otherwise?.kind === 'fixed'
          ? null
          : nothingInPlaces(asked, namesOf(rule));
      }
      const [source, atLeast, other] = [
        await at(rule.relationId, undefined, rule.sourceFieldId),
        rule.atLeastFieldId === undefined
          ? null
          : await at(rule.relationId, undefined, rule.atLeastFieldId),
        otherwise === undefined
          ? null
          : otherwise.kind === 'fixed'
            ? otherwise.value
            : await at(otherwise.relationId, undefined, otherwise.fieldId),
      ];
      if ([source, atLeast, other].includes(undefined)) return undefined;
      // The table and the currencies are read by the write itself.
      if (
        (rule.bands && source !== null) ||
        (rule.currencies &&
          (source !== null ||
            atLeast !== null ||
            (otherwise?.kind === 'linked' && other !== null)))
      )
        return undefined;
      try {
        const { value } = startingValueOf(rule, {
          source: source as string | null,
          atLeast: atLeast as string | null,
          otherwise: other as string | null,
        });
        return value === null
          ? `Nothing in “${names.source}”${names.otherwise ? ` or “${names.otherwise}”` : ''}`
          : null;
      } catch (error) {
        // Too large for the field: the write says the same.
        if (error instanceof StartingValueRefusal)
          return error.message.replace(/ Type the .*$/u, '');
        throw error;
      }
    };
  };
  const isEmpty = (value: unknown) =>
    typeof value === 'string'
      ? value.trim() === ''
      : value === undefined || value === null;
  const contractOf = (view: RequestRuntimeView, fill: LineFillBinding) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      ({ operationId }) => operationId === fill.createOperation,
    )?.inputContract;
  const startedLinks = (view: RequestRuntimeView, fill: LineFillBinding) =>
    new Set<string>(
      (contractOf(view, fill)?.resolvedValues ?? []).map(
        ({ fieldId }) => fieldId,
      ),
    );

  /** A line that cannot be saved as it would be filled: the design leaves out
   * what it needs, or the record it is filled from has none. */
  const missingIn = async (
    view: RequestRuntimeView,
    thing: StepThing,
    fill: LineFillBinding,
    { rows }: LineFillPreview,
  ): Promise<StepRefused | { readonly told: readonly string[] }> => {
    const contract = contractOf(view, fill);
    if (!contract) return { told: [] };
    const words = designWords(view, fill.targetEntity);
    const name = (id: string) => `“${words.column(fill.targetLines, id)}”`;
    const started = startedLinks(view, fill);
    const storage = await options.storage(view.release.releaseId);
    const relations = storage?.relations ?? [];
    // A form may leave empty what starts by itself, so its contract asks for
    // none; the table does, and the write says so before it.
    const hasToBe = new Set(
      [
        ...(
          storage?.entities.find(
            ({ entityId }) => entityId === fill.targetLineEntity,
          )?.columns ?? []
        ).map(({ canonicalFieldId: id, nullable }) => ({ id, nullable })),
        ...relations.map(({ relationId: id, relationColumn }) => ({
          id,
          nullable: relationColumn.nullable,
        })),
      ].flatMap(({ id, nullable }) =>
        !nullable && started.has(id) ? [id as string] : [],
      ),
    );
    const musts = [
      ...contract.fields
        .filter(({ required, fieldId }) => required || hasToBe.has(fieldId))
        .map(({ fieldId }) => ({
          id: fieldId as string,
          empty: ({ values }: LineFillPreview['rows'][number]) =>
            isEmpty(values[fieldId]),
        })),
      ...contract.relationInputs
        .filter(
          ({ required, relationId }) =>
            (required || hasToBe.has(relationId)) &&
            relationId !== fill.targetLines,
        )
        .map(({ relationId }) => ({
          id: relationId as string,
          empty: ({ relations }: LineFillPreview['rows'][number]) =>
            !relations[relationId],
        })),
    ].filter(({ empty }) => rows.some(empty));
    // What the setup starts by itself is filled in when the line is saved, or
    // it is not: then nobody could type it.
    const missing = musts
      .filter(({ id }) => !started.has(id))
      .map(({ id }) => name(id));
    if (missing.length)
      return {
        kind: 'refused',
        reason: 'leavesOut',
        sentence: `A line cannot be saved without ${missing.join(', ')}, and ${words.link(fill.sourceLink)} gives none for every line. Nothing was added. Add the lines by hand, or ask whoever sets up the app to have ${missing.length === 1 ? 'it' : 'them'} copied too.`,
      };
    const rules = startingValues(contract.resolvedValues).filter((rule) =>
      musts.some(({ id }) => id === rule.fieldId),
    );
    if (!rules.length) return { told: [] };
    const whyNot = startsOf(view, thing, fill, relations);
    const said: string[] = [];
    const told: string[] = [];
    // All lines ask together: the records they start from are read at once.
    const whys = await readPageRows(
      rules.flatMap((_, of) =>
        rows.map((_, at) => `${String(of)} ${String(at)}`),
      ),
      LINES_AT_ONCE,
      (key) => {
        const [of, at] = key.split(' ').map(Number) as [number, number];
        const rule = rules[of]!;
        const { empty } = musts.find(({ id }) => id === rule.fieldId)!;
        return empty(rows[at]!)
          ? whyNot(rule, rows[at]!)
          : Promise.resolve(null);
      },
    );
    for (const [of, rule] of rules.entries()) {
      /** The rows by why it would stay empty; they stand in no order. */
      const lines = new Map<string, LineFillPreview['rows'][number][]>();
      let unknown = false;
      for (const [at, row] of rows.entries()) {
        const why = whys.get(`${String(of)} ${String(at)}`);
        if (why === undefined) unknown = true;
        else if (why !== null) lines.set(why, [...(lines.get(why) ?? []), row]);
      }
      if (unknown)
        told.push(
          `${name(rule.fieldId)} is looked up when the lines are added. If none is found for one of them, no line is added.`,
        );
      // Which record to fill it in on, as far as this person may open it.
      const over = rule.places?.[0]?.relationId ?? rule.relationId ?? '';
      const target = relations.find(({ relationId }) => relationId === over);
      for (const [why, empties] of lines) {
        const ids = empties.flatMap(({ relations: to }) => to[over] ?? []);
        const labels =
          target && ids.length
            ? [
                ...new Set(
                  [
                    ...(
                      await stepRecords(
                        queryGateway,
                        view,
                        { ...thing, entityId: target.targetEntityId },
                        [...new Set(ids)],
                      )
                    ).values(),
                  ].map(
                    (record) =>
                      `“${recordLabel(record, recordLabelFields(view, target.targetEntityId))}”`,
                  ),
                ),
              ].sort()
            : [];
        const more = labels.length - 5;
        said.push(
          `${name(rule.fieldId)} has to be filled in on every line, and ${String(empties.length)} of ${String(rows.length)} would have none. ${why.replace(/\.$/u, '')}${labels.length ? `: ${labels.slice(0, 5).join(', ')}${more > 0 ? ` and ${String(more)} more` : ''}` : ''}.`,
        );
      }
    }
    return said.length
      ? {
          kind: 'refused',
          reason: 'leavesOut',
          sentence: `${said.join(' ')} Nothing was added. Fill it in there and press again, or add the lines by hand and type it yourself.`,
        }
      : { told };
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
    const leftOut = await missingIn(view, thing, fill, preview);
    if ('kind' in leftOut) return leftOut;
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
    const sentences = [
      ...notes,
      ...leftOut.told,
      ...(follows?.sentences ?? []),
    ];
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
