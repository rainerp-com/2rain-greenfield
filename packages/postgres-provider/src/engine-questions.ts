/**
 * OUTSIDE-1-B1: the one door every answer to a question leaves by. It knows no
 * engine and no question by name: the page's part says which is asked, the
 * catalogue what it is given, and the reader of that provider answers.
 *
 * What it keeps, for every engine there is and every one to come:
 *
 * 1. The part is the page's own, out of the running release. Nothing of a
 *    request says what may be asked, how many, or in what words it is answered.
 * 2. Every record that is named is read first, as this person and in this
 *    company. One they may not read and one that is not there never reach the
 *    engine, and are answered alike.
 * 3. An answer is one of three sentences of the company, and which of the three
 *    it was is not told beside it. A number, a name or a reason that an engine
 *    gives instead reads “cannot be said”. Of what was typed wrong it names the
 *    box alone; the sentence there is the catalogue's.
 * 4. OUTSIDE-1-B2: a question of amounts is answered with an amount and its
 *    currency, and nothing else of what an engine gives: a reason or a note it
 *    names by a key, and the sentence is the catalogue's. No amount is a refusal,
 *    never a nothing, and then there is no total.
 * 5. Nothing is written, held or booked.
 */
import type { Pool } from 'pg';

import { wallTimeInstant } from '../../canonical-model/src/date-maths.js';
import { compareDecimal } from '../../canonical-model/src/document-generation.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import type {
  EngineGivenAsk,
  ProvidedQuestion,
} from '../../canonical-model/src/engine-sources.js';
import type { TryPart } from '../../canonical-model/src/page-parts.js';
import { isAway } from '../../runtime/src/part-reads.js';
import { restsAsker } from '../../runtime/src/engine-rests.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { companyDays } from './condition-sql.js';
import { addDecimal } from './docgen-taken.js';
import { engineSourceReader, type EngineAsked } from './engine-source-reads.js';
import { recordChoices } from './record-choices.js';
import {
  recordLabel,
  recordLabelFields,
  typeReadQuery,
} from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
import { wrongAnswer, type StepAskShown } from './step-engines.js';

export interface QuestionShown {
  readonly label: string;
  readonly about: string;
  readonly once: readonly StepAskShown[];
  readonly each: {
    readonly id: string;
    readonly label: string;
    readonly most: number;
    readonly lines: readonly (readonly StepAskShown[])[];
  };
  /** What was typed cannot be asked: which box, and why. */
  readonly problem?: { readonly at: string; readonly says: string };
  /** What was asked, in words, and what it comes to. */
  readonly said?: {
    readonly at: string;
    /** The company's, by which every moment here is said. */
    readonly zone: string | null;
    readonly once: readonly QuestionAsked[];
    readonly lines: readonly {
      readonly asked: readonly QuestionAsked[];
      readonly words: string;
      /** Of an amount: why there is none, or what is so of it. */
      readonly beside?: string;
    }[];
    /** Of several amounts: what they come to together, or why that is not told. */
    readonly total?: string;
  };
}
export interface QuestionAsked {
  readonly label: string;
  readonly value: string;
}
export interface QuestionTyped {
  /** By the ask, of a line `<lines>.<number>.<ask>`. */
  readonly answers: Readonly<Record<string, string>>;
  /** What is looked for, for all records that can be chosen. */
  readonly find: string;
  /** Asked for an answer, and not only for the form. */
  readonly asks: boolean;
}
/** Null: it is not this person's to ask, or not asked here any more. */
export type EngineQuestionsGateway = (
  view: RequestRuntimeView,
  part: TryPart,
  company: string,
  typed: QuestionTyped,
) => Promise<QuestionShown | null>;

const SPARE_LINES = 1;
/** No record is said by this name to an engine or a reader. */
const nobodyCanSay = 'Something you cannot open';

export function engineQuestionsGateway(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly policy: (view: RequestRuntimeView) => Promise<CurrentPolicyGateway>;
  readonly mayDo?: Parameters<typeof restsAsker>[0]['mayDo'];
}): EngineQuestionsGateway {
  const { pool, queryGateway, mayDo } = options;
  return async (view, part, company, { answers, find, asks }) => {
    const question = view.engines?.questions?.find(
      ({ questionId }) => questionId === part.question,
    );
    if (!question || isAway(view, 'reads', question.questionId, [company]))
      return null;
    const ask = restsAsker(
      {
        gateway: queryGateway,
        policy: await options.policy(view),
        ...(mayDo && { mayDo }),
      },
      view,
      company,
    );
    if (!(await ask(question.rests))) return null;
    const { once, each } = question.given;
    const valueOf = (id: string) => (answers[id] ?? '').trim();
    const idIn = (at: number, id: string) => `${each.id}.${String(at)}.${id}`;
    const filled = linesIn(question, answers);

    /** What each record that is named is called; one that this person may not
     * read in this company is not here, as one that does not exist. */
    const names = new Map<string, string>();
    const named = [
      ...once.map((one) => [one, valueOf(one.id)] as const),
      // Each costs a read: none for a line beyond what may be asked.
      ...filled
        .filter((at) => at < each.most)
        .flatMap((at) =>
          each.asks.map((one) => [one, valueOf(idIn(at, one.id))] as const),
        ),
    ];
    const keyOf = (type: string, id: string) => `${type} ${id.toLowerCase()}`;
    const read = new Set<string>();
    for (const [{ ofType }, id] of named) {
      if (!ofType || !UUID.test(id) || read.has(keyOf(ofType, id))) continue;
      read.add(keyOf(ofType, id));
      const name = await nameOf(queryGateway, view, ofType, id, company);
      if (name !== null) names.set(keyOf(ofType, id), name);
    }
    const choices = new Map<
      string,
      readonly { readonly id: string; readonly label: string }[]
    >();
    for (const { ofType } of [...once, ...each.asks])
      if (ofType && !choices.has(ofType))
        choices.set(
          ofType,
          await recordChoices(queryGateway, view, ofType, [find], [], company),
        );

    const shown = (one: EngineGivenAsk, id: string): StepAskShown => {
      const value = valueOf(id);
      const name = one.ofType && names.get(keyOf(one.ofType, value));
      const offered = (one.ofType && choices.get(one.ofType)) || [];
      return {
        id,
        label: one.label,
        type: one.type,
        required: one.required,
        ...(one.maximumLength && { maximumLength: one.maximumLength }),
        value: one.ofType && !name ? '' : value,
        ...(one.ofType && {
          choices:
            name && !offered.some((choice) => choice.id === value)
              ? [{ id: value, label: name }, ...offered]
              : offered,
        }),
      };
    };
    const count = Math.min(each.most, (filled.at(-1) ?? -1) + 1 + SPARE_LINES);
    const form: QuestionShown = {
      label: question.label,
      about: question.about,
      once: once.map((one) => shown(one, one.id)),
      each: {
        id: each.id,
        label: each.label,
        most: each.most,
        lines: Array.from({ length: count }, (_, at) =>
          each.asks.map((one) => shown(one, idIn(at, one.id))),
        ),
      },
    };
    if (!asks) return form;
    const problem = wrong(question, valueOf, filled, idIn);
    if (problem) return { ...form, problem };

    /** Every record it names is one this person may read. */
    const readable = (
      asked: readonly EngineGivenAsk[],
      of: (id: string) => string,
    ) =>
      asked.every(
        ({ id, ofType }) =>
          !ofType || !of(id) || names.has(keyOf(ofType, of(id))),
      );
    const zone = await zoneOf(pool, view, company);
    // Without the company's own clock nobody knows which moment was meant.
    const mayAsk = zone !== null && readable(once, valueOf);
    const given = (one: EngineGivenAsk, value: string): string =>
      one.type === 'minute' && value
        ? new Date(
            wallTimeInstant(Date.parse(`${value.slice(0, 16)}:00Z`), zone!),
          ).toISOString()
        : value;
    // Lines that differ in how many alone are one question about them all.
    const groups = new Map<
      string,
      { line: Record<string, string>; howMany: string; at: number[] }
    >();
    const { howMany, amount } = question;
    for (const at of filled) {
      const of = (id: string) => valueOf(idIn(at, id));
      if (!mayAsk || !readable(each.asks, of)) continue;
      const line = Object.fromEntries(
        each.asks.flatMap((one) =>
          one.id === howMany ? [] : [[one.id, given(one, of(one.id))]],
        ),
      );
      // Two amounts are two, each rounded for itself, and never one for both.
      const key = amount ? String(at) : JSON.stringify(line).toLowerCase();
      const many = plainDecimal((howMany && of(howMany)) || '1');
      const group = groups.get(key);
      groups.set(key, {
        line,
        howMany: group ? addDecimal(group.howMany, many) : many,
        at: [...(group?.at ?? []), at],
      });
    }
    // Above the highest number that may be asked nobody is asked at all.
    const asked = [...groups.values()].filter(
      (group) => (compareDecimal(group.howMany, String(part.most)) ?? 1) <= 0,
    );
    const tooMany = new Set(
      [...groups.values()].flatMap((group) =>
        asked.includes(group) ? [] : group.at,
      ),
    );
    const answersAt = new Map<number, unknown>();
    if (asked.length) {
      const about: EngineAsked = {
        once: Object.fromEntries(
          once.map((one) => [one.id, given(one, valueOf(one.id))]),
        ),
        lines: asked.map((group) => ({
          ...group.line,
          ...(howMany && { [howMany]: group.howMany }),
        })),
        zone: zone!,
      };
      const answered = await engineSourceReader(question.provider).answer!(
        { view, company, pool, queryGateway },
        question.questionId,
        about,
      );
      if ('problem' in answered) {
        // The box and its sentence are the catalogue's; an engine that names no
        // such box is told as one that cannot say.
        const box = once.find(({ id }) => id === answered.problem.ask);
        if (box?.refused)
          return { ...form, problem: { at: box.id, says: box.refused } };
      } else
        asked.forEach((group, i) => {
          for (const at of group.at) answersAt.set(at, answered.lines[i]);
        });
    }
    const words = (one: EngineGivenAsk, id: string): QuestionAsked[] => {
      const value = valueOf(id);
      if (!value) return [];
      return [
        {
          label: one.label,
          value: one.ofType
            ? (names.get(keyOf(one.ofType, value)) ?? nobodyCanSay)
            : one.type === 'minute'
              ? value.slice(0, 16).replace('T', ', ')
              : one.type === 'yesNo'
                ? value === 'yes'
                  ? 'Yes'
                  : 'No'
                : value,
        },
      ];
    };
    const priced = filled.map((at) =>
      amount ? amountOf(answersAt.get(at)) : null,
    );
    const total =
      amount && filled.length > 1 ? totalOf(priced, amount.beside) : null;
    return {
      ...form,
      said: {
        at: new Date().toISOString(),
        zone,
        once: once.flatMap((one) => words(one, one.id)),
        lines: filled.map((at, i) => {
          const asked = each.asks.flatMap((one) =>
            words(one, idIn(at, one.id)),
          );
          const given = answersAt.get(at);
          if (!amount) return { asked, words: sentenceOf(part, given) };
          const price = priced[i];
          const beside = tooMany.has(at)
            ? MORE_THAN_ASKED
            : besideOf(amount, given);
          return {
            asked,
            words: price ? amountWords(price, amount.beside) : part.says.unsure,
            ...(beside && { beside }),
          };
        }),
        ...(total && { total }),
      },
    };
  };
}

/** The company's sentence for what an engine gave, and nothing beside it.
 * Whatever it is but yes and no is not told, and not that it gave something. */
const sentenceOf = ({ says }: TryPart, given: unknown): string =>
  given === 'yes' || given === 'no' ? says[given] : says.unsure;

/** Beside a price alone: of what is free it would tell how many there are. */
const MORE_THAN_ASKED = 'That is more than may be asked here at once.';

interface Amount {
  readonly amount: string;
  readonly currency: string;
}
/** An amount and its currency, each written as one or not one at all. */
function amountOf(given: unknown): Amount | null {
  const { amount, currency } = (given ?? {}) as Partial<
    Record<keyof Amount, unknown>
  >;
  return typeof amount === 'string' &&
    /^\d{1,130}\.\d{2}$/u.test(amount) &&
    typeof currency === 'string' &&
    /^[A-Z]{3}$/u.test(currency)
    ? { amount, currency }
    : null;
}
const amountWords = ({ amount, currency }: Amount, beside: string) =>
  `${currency} ${moneyText(amount)} ${beside}`;
type Amounts = NonNullable<ProvidedQuestion['amount']>;
/** The catalogue's sentences for the keys an engine names; any other key says
 * nothing, and not that it said something. */
function besideOf({ whys, also }: Amounts, given: unknown): string {
  const { why, also: so } = (given ?? {}) as {
    readonly why?: unknown;
    readonly also?: unknown;
  };
  const said = (of: Readonly<Record<string, string>>, key: unknown) =>
    typeof key === 'string' && Object.hasOwn(of, key) ? [of[key]!] : [];
  return (
    amountOf(given)
      ? (Array.isArray(so) ? so : []).flatMap((key) => said(also, key))
      : said(whys, why)
  ).join(' ');
}
/** Only of amounts that are all there and in one currency. */
function totalOf(priced: readonly (Amount | null)[], beside: string): string {
  const without = priced.filter((one) => one === null).length;
  if (without)
    return `There is no total, because ${without === 1 ? 'one line has' : `${String(without)} lines have`} no amount.`;
  const all = priced as readonly Amount[];
  const { currency } = all[0]!;
  if (all.some((one) => one.currency !== currency))
    return 'There is no total, because the amounts are in two currencies.';
  const amount = all.reduce((sum, one) => addDecimal(sum, one.amount), '0.00');
  return `Total: ${amountWords({ amount, currency }, beside)}`;
}

/** 1.50 is 1.5, and 1.0 is 1. */
const plainDecimal = (value: string): string =>
  value.includes('.') ? value.replace(/\.?0+$/u, '') : value;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** The numbers of the lines that say anything at all; one beyond what may be
 * asked is still one of them, so that it is refused and never left out. */
const linesIn = (
  { given: { each } }: ProvidedQuestion,
  answers: QuestionTyped['answers'],
): readonly number[] =>
  [
    ...new Set(
      Object.entries(answers).flatMap(([key, value]) => {
        const [, group, at, ask] =
          /^([^.]+)\.(\d{1,4})\.([^.]+)$/u.exec(key) ?? [];
        return value.trim() &&
          group === each.id &&
          each.asks.some(({ id }) => id === ask)
          ? [Number(at)]
          : [];
      }),
    ),
  ].sort((a, b) => a - b);

function wrong(
  { given: { once, each } }: ProvidedQuestion,
  valueOf: (id: string) => string,
  filled: readonly number[],
  idIn: (at: number, id: string) => string,
): QuestionShown['problem'] | null {
  for (const one of once) {
    const says = wrongAnswer(one, one.label, valueOf(one.id));
    if (says) return { at: one.id, says };
  }
  if (filled.length === 0)
    return { at: each.id, says: `Fill in one line of “${each.label}”.` };
  if (filled.at(-1)! >= each.most)
    return {
      at: each.id,
      says: `“${each.label}” takes ${String(each.most)} lines at most. Ask in parts.`,
    };
  for (const at of filled)
    for (const one of each.asks) {
      const says = wrongAnswer(
        one,
        `${one.label}, line ${String(at + 1)}`,
        valueOf(idIn(at, one.id)),
      );
      if (says) return { at: idIn(at, one.id), says };
    }
  return null;
}

async function nameOf(
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  entityId: string,
  recordId: string,
  company: string,
): Promise<string | null> {
  const query = typeReadQuery(view, entityId);
  if (!query) return null;
  const scope = query.legalEntityScope;
  try {
    const { outcome, records } = await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    });
    const [record] = records;
    return outcome === 'exact' && record && !record.archived
      ? recordLabel(record, recordLabelFields(view, entityId))
      : null;
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
}

const zoneOf = async (
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
): Promise<string | null> =>
  withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => (await companyDays(client, [company]))[0]?.zone ?? null,
  );
