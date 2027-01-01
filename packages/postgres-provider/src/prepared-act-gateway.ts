/**
 * STANDING-YES-1, slice 1: an act of an engine that a workflow prepared, read and
 * done by the engine behind its button and nothing beside it: the same right, the
 * same reading, the same writes. It knows no act, engine or record type by name.
 *
 * What the program stated stands on the form that a person gets, who may change
 * it; whatever else the act asks is theirs alone to fill in.
 */
import {
  askedOfCode,
  preparedEntry,
  type PreparedOffer,
} from '../../canonical-model/src/prepared-acts.js';
import type {
  StepAsk,
  StepButtonEntry,
} from '../../canonical-model/src/step-catalog.js';
import { holdingBack } from '../../runtime/src/ready-before-press.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../runtime/src/semantic-operation-gateway.js';
import {
  type StepAnswers,
  type StepAsking,
  type StepEngine,
  type StepEngines,
  type StepNothing,
  type StepReading,
  type StepRefused,
  type StepThing,
  warnedInside,
} from './step-engines.js';

/** Kinds whose answer is an ID: a person reads its name. */
const NAMED: ReadonlySet<string> = new Set(['choice', 'record', 'company']);

/** A browser sends the end of a line its own way. */
const line = (value: string) => value.replace(/\r\n?/gu, '\n').trim();
const sameText = (one: string, other: string) => line(one) === line(other);

interface Found {
  readonly entry: StepButtonEntry;
  readonly engine: StepEngine;
  readonly offer: PreparedOffer['offer'];
}
/** What a program stated and what became of it, for whoever says yes. */
export interface PreparedStated {
  /** The asks that still hold it, as a person reads them. */
  readonly stated: readonly {
    readonly label: string;
    readonly value: string;
  }[];
  /** It had stated another value for these, which are not this person's to fill
   * in: that value is dropped. */
  readonly dropped: readonly string[];
}
export type PreparedRead =
  | (StepReading & PreparedStated & { readonly answers: StepAnswers })
  | (StepAsking & PreparedStated)
  | StepRefused
  | StepNothing;

export function preparedActGateway(options: {
  /** By release: worked out once for it. */
  readonly offers: (
    releaseId: string,
  ) => Promise<ReadonlyMap<string, readonly PreparedOffer[]>>;
  readonly engines: () => StepEngines;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
}) {
  const find = async (
    view: RequestRuntimeView,
    actId: string,
    thing: StepThing,
  ): Promise<Found | null> => {
    const offer = (await options.offers(view.release.releaseId))
      .get(actId)
      ?.find(({ offer }) => offer.entityId === thing.entityId)?.offer;
    const entry = preparedEntry(actId);
    const engine = entry && options.engines().of(entry.kind);
    return offer && engine ? { entry, engine, offer } : null;
  };
  /** Always the company of the proposal, whatever anybody sent. */
  const inCompany = (
    { button }: StepButtonEntry,
    thing: StepThing,
    answers: StepAnswers,
  ): StepAnswers => ({
    ...answers,
    ...(button.company && { [button.company.ask]: thing.company! }),
  });
  const maySay = async (
    view: RequestRuntimeView,
    { engine, offer }: Found,
    thing: StepThing,
    answers: StepAnswers,
  ): Promise<boolean> =>
    (offer.needs === 'any' ||
      (await options.operationGateway.previewTaskEligibility(
        view as never,
        offer.operationIds,
        thing.company,
      )) === 'eligible') &&
    engine.may(view, thing, answers);
  /** All of the act's own questions, but for the company. */
  const askedHere = ({ button }: StepButtonEntry): readonly StepAsk[] =>
    (button.asks as readonly StepAsk[]).filter(
      ({ id }) => id !== button.company?.ask,
    );
  /** What the program stated, of what it may state. */
  const statedOf = (entry: StepButtonEntry, given: StepAnswers): StepAnswers =>
    Object.fromEntries(
      askedOfCode(entry).flatMap(({ id }) => {
        const said = given[id]?.trim();
        return said ? [[id, said]] : [];
      }),
    );

  return Object.freeze({
    async may(
      view: RequestRuntimeView,
      actId: string,
      thing: StepThing,
      given: StepAnswers,
    ): Promise<boolean> {
      const found = await find(view, actId, thing);
      return (
        found !== null &&
        maySay(
          view,
          found,
          thing,
          inCompany(found.entry, thing, statedOf(found.entry, given)),
        )
      );
    },
    asks: (actId: string, given: StepAnswers): readonly StepAsk[] => {
      const entry = preparedEntry(actId);
      if (!entry) return [];
      const stated = statedOf(entry, given);
      return askedHere(entry).map((ask) =>
        stated[ask.id] ? { ...ask, starts: 'now' as const } : ask,
      );
    },
    async read(
      view: RequestRuntimeView,
      actId: string,
      thing: StepThing,
      given: StepAnswers,
      typed: StepAnswers,
      at: Parameters<StepEngine['read']>[3],
    ): Promise<PreparedRead> {
      const found = await find(view, actId, thing);
      if (!found) return { kind: 'refused', reason: 'notFound' };
      const { entry, engine } = found;
      const own = askedHere(entry);
      const stated = statedOf(entry, given);
      // What a person sends counts, also where they emptied a box.
      const typedHere = Object.fromEntries(
        own.flatMap(({ id }) =>
          typed[id] === undefined ? [] : [[id, typed[id]]],
        ),
      );
      let kept: StepAnswers = stated;
      let answers = inCompany(entry, thing, { ...kept, ...typedHere });
      if (!(await maySay(view, found, thing, answers)))
        return { kind: 'refused', reason: 'notAllowed' };
      const stillStated = () =>
        Object.keys(kept).filter((id) =>
          sameText(answers[id] ?? '', kept[id] ?? ''),
        );
      const look = () =>
        engine.read(view, thing, answers, { ...at, stated: stillStated() });
      let seen = await look();
      const form = async (given: StepAnswers = {}) =>
        engine.read(view, thing, inCompany(entry, thing, given), {
          filled: false,
          search: {},
        });
      // Closed to this person: what stands there is not a program's to say.
      const dropped: string[] = [];
      if (Object.keys(kept).length && seen.kind !== 'review') {
        const open = seen.kind === 'ask' ? seen : await form();
        const shut = Object.keys(
          (open.kind === 'ask' && open.closed) || {},
        ).filter((id) => id in kept);
        if (shut.length) {
          dropped.push(
            ...own.flatMap((ask) => (shut.includes(ask.id) ? [ask.label] : [])),
          );
          kept = Object.fromEntries(
            Object.entries(kept).filter(([id]) => !shut.includes(id)),
          );
          answers = inCompany(entry, thing, {
            ...kept,
            ...Object.fromEntries(
              Object.entries(typedHere).filter(([id]) => !shut.includes(id)),
            ),
          });
          seen = await look();
        }
      }
      /** A choice by what the form calls it. */
      const told = async (): Promise<PreparedStated> => {
        const ids = stillStated();
        const asks = own.filter(({ id }) => ids.includes(id));
        const named = asks.some(({ type }) => NAMED.has(type))
          ? seen.kind === 'ask'
            ? seen
            : // With what is answered: some choices hang on another answer.
              await form(answers)
          : null;
        return {
          dropped,
          stated: asks.map((ask) => ({
            label: ask.label,
            value: !NAMED.has(ask.type)
              ? answers[ask.id]!
              : ((named?.kind === 'ask'
                  ? named.choices?.[ask.id]?.find(
                      ({ id }) => id === answers[ask.id],
                    )?.label
                  : undefined) ?? 'One that is not on your list'),
          })),
        };
      };
      switch (seen.kind) {
        case 'review': {
          // A list that has to be ready first is gone past on the record's page.
          const holding = seen.waits ? holdingBack(seen.waits.ready, []) : [];
          return holding.length
            ? {
                kind: 'refused',
                reason: 'refused',
                sentence:
                  'Something has to be ready before this. Do it on the page of its record. Nothing was done.',
              }
            : { ...warnedInside(seen), ...(await told()), answers };
        }
        case 'ask':
          return own.length || !at.filled
            ? {
                ...seen,
                ...(await told()),
                starts: { ...seen.starts, ...kept },
              }
            : {
                kind: 'refused',
                reason: 'refused',
                sentence: `What was prepared cannot be done.${seen.problem ? ` ${seen.problem}` : ''}`,
              };
        case 'refused':
          return {
            ...seen,
            reason: 'refused',
            sentence:
              seen.sentence ??
              entry.button.refusals[seen.reason] ??
              entry.button.refusals.unavailable!,
          };
        case 'nothing':
          return seen;
        default:
          return {
            kind: 'refused',
            reason: 'refused',
            sentence:
              'This act goes on at its own page. Open the record there.',
          };
      }
    },
  });
}
export type PreparedActGateway = ReturnType<typeof preparedActGateway>;
