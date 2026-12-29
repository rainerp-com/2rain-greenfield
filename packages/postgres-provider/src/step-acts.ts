/**
 * AI-SEND-1: the engines of the step catalogue, for the AI of a person: the
 * same `may`, `read`, `run` and `did` that a button uses, and no other way. An
 * entry has to say `aiMay`; its engine alone says who may (a test holds that),
 * and says what the act is to the limits of the company. It knows no engine and
 * no record type by name.
 */
import { canonicalizeAndHash } from '@north-star/canonical-model';

import {
  BUTTON_REFUSALS,
  type StepButtonEntry,
} from '../../canonical-model/src/step-catalog.js';
import {
  actEntry,
  type ActAsked,
  type ActRead,
  type StepActs,
} from '../../operations-agent/src/step-acts.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  plainSentence,
  wrongAnswer,
  type StepChoice,
  type StepEngine,
  type StepEngines,
  type StepReading,
  type StepRefused,
  type StepThing,
} from './step-engines.js';

const NAMED: ReadonlySet<string> = new Set(['choice', 'record', 'company']);
const plain = (text: string) => text.trim().toLocaleLowerCase('en');

export function stepActs(engines: StepEngines): StepActs {
  const of = (company: string, { act, on }: ActAsked) => {
    const entry = actEntry(act);
    const engine = entry && engines.of(entry.kind);
    const thing: StepThing = {
      entityId: on?.entityId ?? null,
      company,
      recordId: on?.recordId ?? null,
      rowId: null,
    };
    return entry && engine ? { entry, engine, thing } : null;
  };
  const why = (
    { button }: StepButtonEntry,
    { reason, sentence }: Omit<StepRefused, 'kind'>,
  ) => sentence ?? button.refusals[reason] ?? BUTTON_REFUSALS.unavailable;

  /** One of what the engine offers, by its ID or by exactly its name. */
  const chosen = (
    label: string,
    value: string,
    offered: readonly StepChoice[],
  ): { readonly id: string } | { readonly says: string } => {
    const by = offered.find(({ id }) => id === value);
    if (by) return by;
    const named = offered.filter((one) => plain(one.label) === plain(value));
    if (named.length === 1) return named[0]!;
    return {
      says:
        named.length > 1
          ? `more than one is called ${JSON.stringify(value)} under “${label}”: ask the person you work for which one`
          : `there is nobody and nothing called ${JSON.stringify(value)} under “${label}”. ${offered.length > 0 ? `There is: ${offered.map((one) => one.label).join(', ')}` : 'There is nothing to choose there'}`,
    };
  };

  async function read(
    view: RequestRuntimeView,
    company: string,
    asked: ActAsked,
    chat: string,
  ): Promise<
    | { readonly refused: string }
    | {
        readonly entry: StepButtonEntry;
        readonly engine: StepEngine;
        readonly asked: ActAsked;
        readonly seen: StepReading;
        readonly agreed: string;
      }
  > {
    const found = of(company, asked);
    if (!found) return { refused: BUTTON_REFUSALS.unavailable };
    const { entry, engine, thing } = found;
    if (!(await engine.may(view, thing, asked.answers)))
      return { refused: why(entry, { reason: 'notAllowed' }) };
    const answers: Record<string, string> = { ...asked.answers };
    const byAi = { chat };
    for (const ask of entry.button.asks) {
      // The lines of a group are not written by the AI yet; none that it may
      // do has any.
      if (ask.type === 'lines') continue;
      const value = answers[ask.id] ?? '';
      if (value && NAMED.has(ask.type)) {
        const offers = await engine.read(
          view,
          thing,
          { ...answers, [ask.id]: '' },
          { filled: false, search: { [ask.id]: value }, byAi },
        );
        if (offers.kind === 'refused') return { refused: why(entry, offers) };
        let offered = offers.kind === 'ask' ? offers.choices?.[ask.id] : [];
        if (offers.kind === 'ask' && !offered?.length) {
          // Nothing like it: the AI is told what there is.
          const all = await engine.read(
            view,
            thing,
            { ...answers, [ask.id]: '' },
            { filled: false, search: {}, byAi },
          );
          offered = all.kind === 'ask' ? all.choices?.[ask.id] : [];
        }
        const one = chosen(ask.label, value, offered ?? []);
        if ('says' in one) return { refused: one.says };
        answers[ask.id] = one.id;
      }
      const wrong = wrongAnswer(ask, ask.label, answers[ask.id] ?? '');
      if (wrong) return { refused: wrong };
    }
    const seen = await engine.read(view, thing, answers, {
      filled: true,
      search: {},
      byAi,
    });
    switch (seen.kind) {
      case 'review': {
        const named: ActAsked = { ...asked, answers };
        return {
          entry,
          engine,
          asked: named,
          seen,
          agreed: canonicalizeAndHash({
            schema: 'northstar.step-act/v1',
            releaseId: view.release.releaseId,
            asked: {
              act: named.act,
              on: named.on ? { ...named.on } : null,
              answers: { ...answers },
            },
            agreed: seen.agreed,
          }).contentHash,
        };
      }
      case 'refused':
        return { refused: why(entry, seen) };
      case 'nothing':
        return { refused: seen.says };
      case 'ask':
        return { refused: seen.problem ?? 'Something is missing.' };
      // It goes on at a page of its own, which only a person can do.
      default:
        return { refused: BUTTON_REFUSALS.unavailable };
    }
  }

  return Object.freeze({
    async read(
      view: RequestRuntimeView,
      company: string,
      asked: ActAsked,
      chat: string,
    ): Promise<ActRead> {
      const found = await read(view, company, asked, chat);
      if ('refused' in found) return { kind: 'refused', says: found.refused };
      const { entry, seen, agreed, asked: named } = found;
      if (!seen.deed)
        throw new Error(`${entry.kind} does not say what it is to a limit`);
      return {
        kind: 'review',
        asked: named,
        label: entry.button.label,
        facts: seen.parts.flatMap((part) =>
          part.kind === 'facts'
            ? part.rows.map(({ label, value }) => ({
                label,
                value: plainSentence([value]),
              }))
            : [],
        ),
        follows: seen.parts.flatMap((part) =>
          part.kind === 'follows' ? part.sentences.map(plainSentence) : [],
        ),
        agreed,
        deed: seen.deed,
      };
    },
    async run(
      view: RequestRuntimeView,
      company: string,
      asked: ActAsked,
      { key, agreed, chat }: Parameters<StepActs['run']>[3],
    ) {
      const found = await read(view, company, asked, chat);
      if ('refused' in found) return { done: false, says: [found.refused] };
      const { entry, seen } = found;
      if (found.agreed !== agreed)
        return { done: false, says: [why(entry, { reason: 'changed' })] };
      const done = await seen.run({
        requestKey: key,
        proof: null,
        // Nothing of it is read again under a lock of its engine.
        stillAgreed: () => false,
        carry: null,
        byAi: { chat },
      });
      return done.kind === 'done'
        ? { done: true, says: done.says }
        : { done: false, says: [why(entry, done)] };
    },
    async did(
      view: RequestRuntimeView,
      company: string,
      asked: ActAsked,
      key: string,
    ) {
      const found = of(company, asked);
      const did = await found?.engine.did?.(view, found.thing, key);
      return did ? did.says : null;
    },
  });
}
