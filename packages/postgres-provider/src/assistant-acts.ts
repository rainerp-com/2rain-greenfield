/**
 * SAY-ENTRY-1: the acts of the step catalogue that the company's assistant may do
 * for a person, through the engines behind the buttons and nothing beside them.
 * It knows no act, type or page by name: which acts there are is the mark
 * `byAssistant` of the catalogue. One done `withYes` is there where the design
 * has it, and who may is the engine's own `may` with the operations it rests on.
 * One it may do `alone` (AI-SEND-1) rests on no operation and is there on every
 * record: its engine alone says who may, and what it is to the limits.
 *
 * What was read is held to one digest, as for a button: at the yes the engine
 * reads again, and a reading that differs is refused before anything is done.
 */
import { canonicalizeAndHash } from '@north-star/canonical-model';

import {
  buttonEntry,
  buttonOffers,
  stepEffects,
  type StepAsk,
  type StepAskType,
  type StepButtonEntry,
  type StepOffer,
} from '../../canonical-model/src/step-catalog.js';
import type { ActDeed } from '../../operations-agent/src/step-acts.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../runtime/src/semantic-operation-gateway.js';
import {
  plainSentence,
  wrongAnswer,
  type FormReceipts,
  type StepAlike,
  type StepAnswers,
  type StepByAi,
  type StepChoice,
  type StepEngine,
  type StepEngines,
  type StepPart,
  type StepRefused,
  type StepThing,
  type StepValue,
} from './step-engines.js';

export interface AssistantAsk {
  readonly id: string;
  readonly label: string;
  readonly type: StepAskType;
  /** It has to be said: nothing stands in its place. */
  readonly required: boolean;
}
/** An act as a design has it on one record type. */
export interface AssistantAct {
  readonly act: string;
  readonly entityId: string;
  readonly label: string;
  readonly does: string;
  readonly effects: readonly string[];
  /** The operations it runs, whose rights it takes. */
  readonly operationIds: readonly string[];
  /** Every type it writes: a limit on one of them is about the act. */
  readonly writes: readonly string[];
  readonly asks: readonly AssistantAsk[];
}
export interface ActRead {
  readonly kind: 'review';
  /** Every answer, with what stands for one that was not given. */
  readonly answers: StepAnswers;
  readonly digest: string;
  readonly sentences: readonly string[];
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly money?: { readonly currency: string; readonly total: string };
  readonly label: string;
  /** The same review in pairs, and what follows from the yes. */
  readonly facts: readonly { readonly label: string; readonly value: string }[];
  readonly follows: readonly string[];
  /** What it is to the limits of the company, and whom it tells what. */
  readonly deed?: ActDeed;
}
export type ActAnswer =
  ActRead | { readonly kind: 'refused'; readonly sentence: string };
export type ActDone =
  | { readonly kind: 'done'; readonly says: readonly string[] }
  | { readonly kind: 'refused'; readonly sentence: string };

export interface AssistantActs {
  /** Those this release has, whoever asks. */
  offered(view: RequestRuntimeView): Promise<readonly AssistantAct[]>;
  read(
    view: RequestRuntimeView,
    act: string,
    thing: StepThing,
    answers: StepAnswers,
    /** The kept chat it is planned in, if it is one. */
    chat?: string | null,
  ): Promise<ActAnswer>;
  /** What else these words may mean; empty where the act has no such question. */
  alike(
    view: RequestRuntimeView,
    act: string,
    thing: StepThing,
    /** Whether their words name this day. */
    means: (day: string) => boolean,
  ): Promise<readonly StepAlike[] | 'tooMany'>;
  /** The yes: read again, compared with `digest`, and done once for `key`. */
  run(
    view: RequestRuntimeView,
    act: string,
    thing: StepThing,
    answers: StepAnswers,
    digest: string,
    key: ActKey,
    chat?: string | null,
  ): Promise<ActDone>;
  /** Whether it was done under this key. */
  did(
    view: RequestRuntimeView,
    act: string,
    thing: StepThing,
    key: ActKey,
  ): Promise<ActDone | null>;
}
/** `receipt`: the key its operation leaves a receipt under. `own`: the number
 * made with the plan, for an engine that keeps what it set up by one. */
export interface ActKey {
  readonly receipt: string;
  readonly own: string;
}

interface Stands {
  readonly entry: StepButtonEntry;
  readonly offer: StepOffer & { readonly entityId: string };
  readonly writes: readonly string[];
}
interface Found {
  readonly entry: StepButtonEntry;
  readonly offer: Pick<StepOffer, 'operationIds' | 'needs'>;
  readonly engine: StepEngine;
}
/** What is asked whether an act was done. No operations: the design does not
 * offer the act any more, so its receipt is found by the key alone. */
interface Asked {
  readonly entry: StepButtonEntry;
  readonly offer: { readonly operationIds: readonly string[] | null };
  readonly engine: StepEngine;
}
/** Asks that are answered by the name of one of what the engine offers. */
const NAMED: ReadonlySet<StepAskType> = new Set([
  'choice',
  'record',
  'company',
]);
const same = (text: string) => text.trim().toLocaleLowerCase('en');
/** One of what the engine offers, by its ID or by exactly its name. */
function chosen(
  label: string,
  value: string,
  offered: readonly StepChoice[],
): { readonly id: string } | { readonly says: string } {
  const by = offered.find(({ id }) => id === value);
  if (by) return by;
  const named = offered.filter((one) => same(one.label) === same(value));
  if (named.length === 1) return named[0]!;
  return {
    says:
      named.length > 1
        ? `more than one is called ${JSON.stringify(value)} under “${label}”: ask the person you work for which one`
        : `there is nobody and nothing called ${JSON.stringify(value)} under “${label}”. ${offered.length > 0 ? `There is: ${offered.map((one) => one.label).join(', ')}` : 'There is nothing to choose there'}`,
  };
}
/** Asks of a kind that a plan can answer in words: no list, no group of lines. */
const SAID: ReadonlySet<StepAskType> = new Set([
  'day',
  'amount',
  'quantity',
  'yesNo',
  'text',
]);
const asksOf = ({ button }: StepButtonEntry) =>
  button.asks as readonly StepAsk[];

/** The acts a design has for the assistant, by its own record types. */
export function assistantStands(definition: unknown): readonly Stands[] {
  return [...buttonOffers(definition).values()].flatMap((all) =>
    all.flatMap(({ entry, offer }) =>
      entry.byAssistant === 'withYes' &&
      !entry.button.ownerOnly &&
      offer.entityId
        ? [
            {
              entry,
              offer: offer as Stands['offer'],
              writes: writtenBy(definition, offer as Stands['offer']),
            },
          ]
        : [],
    ),
  );
}
type Row = Readonly<Record<string, unknown>>;
/** The types that the operations of an act write, by the design: its own, those
 * they create, and the lines of a paper that one of them posts. */
function writtenBy(
  definition: unknown,
  { entityId, operationIds }: Stands['offer'],
): readonly string[] {
  const part = (name: string) =>
    ((definition as Row | null)?.[name] ?? []) as readonly Row[];
  const idOf = (reference: unknown) =>
    (reference as Row | undefined)?.targetId as string | undefined;
  const found = part('operations')
    .filter(({ operationId }) => operationIds.includes(String(operationId)))
    .flatMap(({ effect, documentPosting }) => {
      const lines = (documentPosting as Row | undefined)?.lines as
        Row | undefined;
      return [
        idOf((effect as Row | undefined)?.entity),
        idOf(
          part('relations').find(
            ({ relationId }) => relationId === lines?.relation,
          )?.sourceEntity,
        ),
      ];
    });
  return [...new Set([entityId, ...found.flatMap((one) => one ?? [])])];
}

export function assistantActs(options: {
  /** By release: worked out once for it. */
  readonly stands: (releaseId: string) => Promise<readonly Stands[]>;
  readonly engines: StepEngines;
  readonly receipts: FormReceipts;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
}): AssistantActs {
  const find = async (
    view: RequestRuntimeView,
    act: string,
    thing: StepThing,
  ): Promise<Found | null> => {
    const alone = buttonEntry(act);
    if (alone?.byAssistant === 'alone') {
      const engine = options.engines.of(act);
      return engine
        ? { entry: alone, offer: { operationIds: [], needs: 'any' }, engine }
        : null;
    }
    const stands = (await options.stands(view.release.releaseId)).find(
      ({ entry, offer }) =>
        entry.kind === act && offer.entityId === thing.entityId,
    );
    const engine = stands && options.engines.of(act);
    return engine ? { ...stands, engine } : null;
  };
  const may = async (
    view: RequestRuntimeView,
    { offer, engine }: Found,
    thing: StepThing,
    answers: StepAnswers,
  ) =>
    (offer.needs === 'any' ||
      (await options.operationGateway.previewTaskEligibility(
        view as never,
        offer.operationIds,
        thing.company,
      )) === 'eligible') &&
    engine.may(view, thing, answers);
  const no = (sentence: string) => ({ kind: 'refused' as const, sentence });
  const why = (
    { entry }: Found,
    { reason, sentence }: Omit<StepRefused, 'kind'>,
  ) =>
    no(
      sentence ??
        entry.button.refusals[reason] ??
        entry.button.refusals.unavailable!,
    );
  const NOT_HERE = no(
    'This company does not have that act on this record. In Customize a person can see which acts its records have.',
  );

  /** The engine's own reading, with what was left unsaid. */
  const reading = async (
    view: RequestRuntimeView,
    found: Found,
    thing: StepThing,
    given: StepAnswers,
    byAi: StepByAi,
  ) => {
    const { entry, engine } = found;
    const asks = asksOf(entry);
    const idle = Object.keys(given).filter(
      (id) => !asks.some((ask) => ask.id === id),
    );
    if (idle.length)
      return no(
        `“${entry.button.label}” does not ask for ${idle.join(', ')}. It asks for ${asks.map(({ id }) => id).join(', ')}.`,
      );
    if (!(await may(view, found, thing, given)))
      return why(found, { reason: 'notAllowed' });
    const at = { search: {}, byButton: [], byAi };
    const open = await engine.read(view, thing, {}, { ...at, filled: false });
    if (open.kind === 'refused') return why(found, open);
    const answers: Record<string, string> = {};
    const wrong: string[] = [];
    for (const ask of asks) {
      const said = given[ask.id]?.trim();
      const stands =
        open.kind === 'ask' && ask.starts === 'now'
          ? (open.unsaid?.[ask.id] ?? open.starts[ask.id])
          : undefined;
      let value = said ? said : (stands ?? '');
      if (value && NAMED.has(ask.type)) {
        const offers = async (search: string) => {
          const seen = await engine.read(view, thing, answers, {
            ...at,
            search: { [ask.id]: search },
            filled: false,
          });
          return seen.kind === 'ask' ? (seen.choices?.[ask.id] ?? []) : seen;
        };
        let offered = await offers(value);
        // Nothing like it: the assistant is told what there is.
        if (Array.isArray(offered) && !offered.length)
          offered = await offers('');
        if ('kind' in offered)
          return offered.kind === 'refused'
            ? why(found, offered)
            : no(entry.button.refusals.unavailable!);
        const one = chosen(ask.label, value, offered);
        if ('says' in one) return no(one.says);
        value = one.id;
      }
      const problem =
        SAID.has(ask.type) || NAMED.has(ask.type)
          ? wrongAnswer(ask, ask.label, value)
          : `“${ask.label}” is chosen on the page.`;
      if (problem) wrong.push(problem);
      else if (value) answers[ask.id] = value;
    }
    if (wrong.length) return no(wrong.join(' '));
    const seen = await engine.read(view, thing, answers, {
      ...at,
      filled: true,
    });
    switch (seen.kind) {
      case 'review':
        return {
          kind: 'read' as const,
          seen,
          answers,
          digest: canonicalizeAndHash({
            schema: 'northstar.assistant-act/v1',
            releaseId: view.release.releaseId,
            act: entry.kind,
            thing: {
              entityId: thing.entityId,
              company: thing.company,
              recordId: thing.recordId,
            },
            answers,
            agreed: seen.agreed,
          }).contentHash,
        };
      case 'refused':
        return why(found, seen);
      case 'nothing':
        return no(seen.says);
      case 'ask':
        return no(seen.problem ?? entry.button.refusals.unavailable!);
      default:
        return no('This act goes on at its own page. Open the record there.');
    }
  };
  const keyOf = ({ entry }: Asked, key: ActKey) =>
    // What is done alone is done under the key that was written down for it: by
    // that the database knows it for a deed of the assistant.
    entry.button.keys === 'derived' && entry.byAssistant !== 'alone'
      ? key.own
      : key.receipt;
  const did = async (
    view: RequestRuntimeView,
    found: Asked,
    thing: StepThing,
    key: ActKey,
  ): Promise<ActDone | null> => {
    const own = await found.engine.did?.(view, thing, keyOf(found, key));
    if (own) return { kind: 'done', says: own.says };
    const { operationIds } = found.offer;
    return (await options.receipts(
      view,
      operationIds,
      operationIds ? key.receipt : keyOf(found, key),
    ))
      ? { kind: 'done', says: [] }
      : null;
  };
  /** An act that was taken out of the design since may have been done before. */
  const didOnce = async (
    view: RequestRuntimeView,
    act: string,
    thing: StepThing,
    key: ActKey,
  ): Promise<ActDone | null> => {
    const entry = buttonEntry(act);
    const engine = options.engines.of(act);
    return entry?.byAssistant && engine
      ? did(view, { entry, offer: { operationIds: null }, engine }, thing, key)
      : null;
  };

  return Object.freeze({
    async offered(view: RequestRuntimeView) {
      return (await options.stands(view.release.releaseId)).flatMap(
        ({ entry, offer, writes }): AssistantAct[] =>
          options.engines.of(entry.kind)
            ? [
                {
                  act: entry.kind,
                  entityId: offer.entityId,
                  label: entry.button.label,
                  does: entry.button.does,
                  effects: stepEffects(entry),
                  operationIds: offer.operationIds,
                  writes,
                  asks: asksOf(entry).map(
                    ({ id, label, type, required, starts }) => ({
                      id,
                      label,
                      type,
                      required: required && starts !== 'now',
                    }),
                  ),
                },
              ]
            : [],
      );
    },
    async read(view, act, thing, answers, chat = null) {
      const found = await find(view, act, thing);
      if (!found) return NOT_HERE;
      const read = await reading(view, found, thing, answers, { chat });
      if (read.kind === 'refused') return read;
      const { seen } = read;
      return {
        kind: 'review',
        answers: read.answers,
        digest: read.digest,
        label: found.entry.button.label,
        ...told(seen.parts),
        ...(seen.money && { money: seen.money }),
        ...(seen.deed && { deed: seen.deed }),
      };
    },
    async alike(view, act, thing, means) {
      const found = await find(view, act, thing);
      return found?.engine.alike && (await may(view, found, thing, {}))
        ? found.engine.alike(view, thing, means)
        : [];
    },
    async run(view, act, thing, answers, digest, key, chat = null) {
      const found = await find(view, act, thing);
      if (!found) return (await didOnce(view, act, thing, key)) ?? NOT_HERE;
      const before = await did(view, found, thing, key);
      if (before) return before;
      const read = await reading(view, found, thing, answers, { chat });
      if (read.kind === 'refused') return read;
      if (read.digest !== digest)
        return no(
          found.entry.button.refusals.changed ??
            'Something changed since the person looked. Nothing was done.',
        );
      const done = await read.seen.run({
        requestKey: keyOf(found, key),
        proof: null,
        stillAgreed: () => true,
        carry: null,
        byAi: { chat },
      });
      return done.kind === 'refused'
        ? why(found, done)
        : { kind: 'done', says: done.says };
    },
    async did(view, act, thing, key) {
      const found = await find(view, act, thing);
      return found
        ? did(view, found, thing, key)
        : didOnce(view, act, thing, key);
    },
  } satisfies AssistantActs);
}

const plain = (value: StepValue) =>
  typeof value === 'string' ? value : value.label;
/** What a page shows before the yes, for a card: facts and what follows as
 * sentences, and its tables as one. */
function told(
  parts: readonly StepPart[],
): Pick<ActRead, 'sentences' | 'columns' | 'rows' | 'facts' | 'follows'> {
  const sentences: string[] = [];
  const facts: { label: string; value: string }[] = [];
  const follows: string[] = [];
  const columns: string[] = [];
  const rows: string[][] = [];
  for (const part of parts)
    switch (part.kind) {
      case 'facts':
        facts.push(
          ...part.rows.map(({ label, value }) => ({
            label,
            value: plain(value),
          })),
        );
        sentences.push(
          part.rows
            .map(({ label, value }) => `${label}: ${plain(value)}`)
            .join('; '),
        );
        break;
      case 'follows':
        follows.push(...part.sentences.map(plainSentence));
        sentences.push(...part.sentences.map(plainSentence));
        break;
      case 'withheld':
        sentences.push(part.says);
        break;
      case 'totals':
        sentences.push(
          part.rows
            .map(
              ({ label, amount, currency }) =>
                `${label}: ${currency} ${amount}`,
            )
            .join('; '),
        );
        break;
      case 'table':
        // Two tables on one card stand under each other, each with its head.
        if (columns.length) rows.push(part.columns.map(({ label }) => label));
        else columns.push(...part.columns.map(({ label }) => label));
        rows.push(...part.rows.map((row) => row.map(plain)));
        break;
      default:
        // An act that shows more than a card holds is not for the assistant.
        throw new Error(`A card of the assistant does not show “${part.kind}”`);
    }
  return { sentences, columns, rows, facts, follows };
}
