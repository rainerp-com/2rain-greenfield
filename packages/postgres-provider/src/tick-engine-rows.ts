/**
 * TICK-ACT-1: an act of an engine on ticked rows, one after the other. The
 * engine half (`StepEngine`) is the one its own button uses, and each row goes
 * through the same doors in the same order as one press of that button: the
 * right, whether this very form did it already, everything read again and
 * compared with what the person read, and then the engine. What the button does
 * not ask starts as the engine says.
 */
import { canonicalizeAndHash } from '@north-star/canonical-model';

import {
  BUTTON_REFUSALS,
  type StepButtonEntry,
} from '../../canonical-model/src/step-catalog.js';
import type { CompiledTickAction } from '../../canonical-model/src/tick-actions.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  TickRefusal,
  type TickAnswers,
  type TickedRow,
  type TickStart,
  type TickResult,
} from '../../runtime/src/tick-engine.js';
import {
  wrongAnswer,
  plainSentence,
  type StepAnswers,
  type StepDone,
  type StepEngine,
  type StepPart,
  type StepReading,
  type StepRefused,
  type StepThing,
  type StepValue,
} from './step-engines.js';

/** A row as it would be done, and one digest of everything read. */
export interface TickRowRead {
  readonly seen: StepReading;
  readonly read: string;
}
interface Context {
  readonly view: RequestRuntimeView;
  readonly company: string | null;
  readonly action: CompiledTickAction;
  readonly answers: TickAnswers;
}

/** A row, or any of a record type: whether the button is there at all. */
type Asked = Pick<TickedRow, 'entityId' | 'rowId' | 'stands'> & {
  readonly recordId: string | null;
};

const ONE_AT_A_TIME =
  'It opens a page, so it is done for one record at a time.';
const words = (value: StepValue): string =>
  typeof value === 'string' ? value : value.label;
/** The general parts of an engine, as one result of a review shows them. */
export function resultOf(
  parts: readonly StepPart[],
): Pick<TickResult, 'columns' | 'rows' | 'said' | 'tables' | 'files'> {
  const tables: NonNullable<TickResult['tables']>[number][] = [];
  const said: string[] = [];
  const files: NonNullable<TickResult['files']>[number][] = [];
  const add = (value: StepValue): string => {
    if (typeof value !== 'string' && 'kind' in value) {
      const { kind: _kind, ...file } = value;
      void _kind;
      files.push(file);
    }
    return words(value);
  };
  for (const part of parts)
    switch (part.kind) {
      case 'facts':
        tables.push({
          columns: [],
          rows: part.rows.map(({ label, value }) => [label, add(value)]),
        });
        break;
      case 'changes':
        tables.push({
          columns: ['', 'Now', 'Becomes'],
          rows: part.rows.map(({ label, now, becomes }) => [
            label,
            add(now),
            add(becomes),
          ]),
        });
        break;
      case 'table':
        tables.push({
          ...(part.title && { title: part.title }),
          columns: part.columns.map(({ label }) => label),
          rows: part.rows.map((row) => row.map(add)),
        });
        break;
      case 'totals':
        tables.push({
          columns: ['', 'Total'],
          rows: part.rows.map(({ label, amount, currency }) => [
            label,
            `${currency} ${amount}`,
          ]),
        });
        break;
      case 'follows':
        said.push(...part.sentences.map(plainSentence));
        break;
      case 'withheld':
        said.push(part.says);
        break;
    }
  return { columns: [], rows: [], said, tables, files };
}

export function tickedEngineRow(engine: StepEngine, entry: StepButtonEntry) {
  const thingOf = (
    { company }: Pick<Context, 'company'>,
    row: Asked,
  ): StepThing => ({
    entityId: row.entityId,
    company,
    recordId: row.stands ?? row.recordId,
    rowId: row.rowId ?? (row.stands === undefined ? null : row.recordId),
  });
  const refusal = ({ reason, sentence }: StepRefused) =>
    new TickRefusal(
      sentence ?? entry.button.refusals[reason] ?? BUTTON_REFUSALS.unavailable,
    );
  /** What was typed, by the engine's own names. */
  const typedOf = ({ action, answers }: Context, row: TickedRow): StepAnswers =>
    Object.fromEntries(
      action.asks.flatMap(({ fieldId, per, own }) => {
        const value = (per === 'row' ? row.answers : answers.once)[fieldId];
        return own && value !== undefined ? [[own.id, String(value)]] : [];
      }),
    );
  const start = async (
    { view, company }: Pick<Context, 'view' | 'company'>,
    row: Pick<TickedRow, 'entityId' | 'recordId' | 'rowId' | 'stands'>,
    typed: StepAnswers = {},
  ): Promise<TickStart> => {
    const seen = await engine.read(view, thingOf({ company }, row), typed, {
      filled: false,
      search: {},
      ticked: true,
    });
    if (seen.kind === 'refused') throw refusal(seen);
    if (seen.kind === 'nothing') throw new TickRefusal(seen.says);
    if (seen.kind === 'opens') throw new TickRefusal(ONE_AT_A_TIME);
    return seen.kind === 'ask'
      ? {
          starts: seen.starts,
          ...(seen.choices && { choices: seen.choices }),
          ...((seen.hints ?? seen.closed) && {
            facts: [
              ...(seen.hints ?? []).map((one) =>
                typeof one === 'string' ? one : one.says,
              ),
              ...Object.values(seen.closed ?? {}),
            ],
          }),
        }
      : { starts: {} };
  };
  /** The row as it would be done, or why not. */
  const read = async (
    context: Context,
    row: TickedRow,
  ): Promise<TickRowRead> => {
    const { view } = context;
    const thing = thingOf(context, row);
    const typed = typedOf(context, row);
    const { starts } = await start(context, row, typed);
    const answers: StepAnswers = { ...starts, ...typed };
    for (const ask of entry.button.asks) {
      if (ask.type === 'lines') continue;
      const label =
        context.action.asks.find(({ own }) => own?.id === ask.id)?.label ??
        ask.label;
      const problem = wrongAnswer(ask, label, answers[ask.id] ?? '');
      if (problem) throw new TickRefusal(problem);
    }
    const seen = await engine.read(view, thing, answers, {
      filled: true,
      search: {},
      ticked: true,
    });
    if (seen.kind === 'refused') throw refusal(seen);
    if (seen.kind === 'nothing') throw new TickRefusal(seen.says);
    if (seen.kind === 'onward') throw new TickRefusal(seen.says);
    if (seen.kind === 'opens') throw new TickRefusal(ONE_AT_A_TIME);
    if (seen.kind === 'ask')
      throw new TickRefusal(
        seen.problem ?? 'Something it needs is not filled in.',
      );
    return {
      seen,
      read: canonicalizeAndHash({
        releaseId: view.release.releaseId,
        answers: { ...answers },
        agreed: seen.agreed,
      }).contentHash,
    };
  };
  const may = (
    { view, company }: Pick<Context, 'view' | 'company'>,
    row: Asked,
  ) => engine.may(view, thingOf({ company }, row), {});
  return {
    may,
    start,
    read,
    result: (row: TickedRow, { seen, read }: TickRowRead): TickResult => ({
      recordIds: [row.recordId],
      summary: '',
      ...resultOf(seen.parts),
      read,
    }),
    did: async (
      { view, company }: Pick<Context, 'view' | 'company'>,
      row: TickedRow,
      key: string,
    ): Promise<StepDone | null> =>
      engine.did ? engine.did(view, thingOf({ company }, row), key) : null,
    async run(
      row: TickedRow,
      { seen }: TickRowRead,
      key: string,
    ): Promise<TickResult> {
      const agreed = canonicalizeAndHash(seen.agreed as never).contentHash;
      const done = await seen.run({
        requestKey: key,
        proof: seen.proof?.() ?? null,
        stillAgreed: (again) =>
          canonicalizeAndHash(again as never).contentHash === agreed,
        carry: null,
      });
      if (done.kind === 'refused') throw refusal(done);
      const [made] = done.made ?? [];
      return {
        recordIds: [row.recordId],
        summary: '',
        columns: [],
        rows: [],
        said: [
          ...done.says,
          ...(done.left ?? []),
          ...(done.stopped ? [done.stopped] : []),
          ...(done.more ? [done.more] : []),
        ],
        ...(made && {
          made: { entityId: made.entityId, recordId: made.recordId },
        }),
      };
    },
  };
}
