import { z } from 'zod';
import {
  canShowChanges,
  changeHistoriesOf,
} from '../../../canonical-model/src/change-history.js';
import {
  askedForLinks,
  askedShortIn,
  askedWorths,
  askingTypes,
  type AskedShortOption,
} from '../../../canonical-model/src/asked-short.js';
import { applyChangeHistory } from '../apply/declare-change-history.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type with a page of its own, and whether it lists its changes. */
export interface ChangeHistoryOffer {
  readonly entityId: string;
  readonly label: string;
  readonly shown: boolean;
  /** ASKED-SHORT-1: not its changes, but what was asked for on it and was not to
   * be had; for whom that can be, and what can say its worth. */
  readonly of?: 'askedShort';
  readonly forWhom?: readonly AskedShortOption[];
  readonly worths?: readonly (AskedShortOption & {
    /** The amount of a line that takes stock: of the whole line, not of one. */
    readonly ofLine?: true;
  })[];
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const ChangeHistoryPatch = z.strictObject({
  kind: z.literal('declareChangeHistory'),
  entity: draftId,
  show: z.boolean(),
  /** ASKED-SHORT-1: keep what was asked for on it and was not to be had. */
  of: z.literal('askedShort').optional(),
  /** Of that: the link that says for whom, and the amount that says its worth. */
  forWhom: draftId.optional(),
  worth: draftId.optional(),
});

type Row = Record<string, unknown>;
export function changeHistoryOffers(
  definition: Readonly<Record<string, unknown>>,
): ChangeHistoryOffer[] {
  const shown = changeHistoriesOf(definition);
  const kept = askedShortIn(definition).map(({ entityId }) => entityId);
  const labels = labelsOf(definition);
  const asked = askingTypes(definition).map((entityId) => ({
    entityId,
    label: labels(entityId),
    shown: kept.includes(entityId),
    of: 'askedShort' as const,
    forWhom: askedForLinks(definition, entityId).map(({ id, label }) => ({
      id,
      label,
    })),
    worths: askedWorths(definition, entityId).map(({ id, label, line }) => ({
      id,
      label,
      ...(line && { ofLine: true as const }),
    })),
  }));
  const listed = ((definition.entities ?? []) as readonly Row[])
    .filter((entity) => canShowChanges(definition, String(entity.entityId)))
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
      shown: shown.includes(String(entity.entityId)),
    }));
  return [listed, asked].flatMap((all) =>
    all.sort((left, right) => left.label.localeCompare(right.label)),
  );
}
const labelsOf = (definition: Readonly<Row>) => (id: string) =>
  String(
    ((definition.entities ?? []) as readonly Row[]).find(
      (one) => one.entityId === id,
    )?.label ?? id,
  );

/** ASKED-SHORT-1: what the approver reads for each type that begins or ends to
 * keep its asks, or keeps them otherwise. */
function askedShortSentences(from: Readonly<Row>, to: Readonly<Row>): string[] {
  const [before, after] = [askedShortIn(from), askedShortIn(to)];
  const same = (id: string) =>
    JSON.stringify(before.find((one) => one.entityId === id)) ===
    JSON.stringify(after.find((one) => one.entityId === id));
  return [
    ...after
      .filter(({ entityId }) => !same(entityId))
      .map(({ entityId, relationId, worthFieldId }) => {
        const link = askedForLinks(to, entityId).find(
          ({ id }) => id === relationId,
        );
        const worth = askedWorths(to, entityId).find(
          ({ id }) => id === worthFieldId,
        );
        return `When somebody asks on a “${labelsOf(to)(entityId)}” for a thing, a kind of thing or an amount, and there is not enough, the ask is kept: what, where, for which hours, how many short, and who asked${link ? `, for whom by “${link.label}”` : ''}${worth ? `, and what it would have been worth by “${worth.label}”, told only to who may see that amount (${worth.line ? 'the amount of the whole line that takes the thing, once for each thing on a record' : 'the amount of one record stands on one ask only, the first, whatever else is asked on it'})` : ''}. The same ask by the same person for the same customer within a day counts once. It books and changes nothing, and nobody gets a right. Whoever may see such a record sees its asks in the list “Asked for and not to be had”, which you add yourself. A set of several things that is refused as a whole is not kept.`;
      }),
    ...before
      .filter(({ entityId }) => !after.some((one) => one.entityId === entityId))
      .map(
        ({ entityId }) =>
          `What is asked for on a “${labelsOf(from)(entityId)}” and is not to be had is no longer kept. What was kept stays stored and is not shown.`,
      ),
  ];
}

/** What the approver reads for each type whose list comes or goes. */
export function changeHistorySentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const before = changeHistoriesOf(from);
  const after = changeHistoriesOf(to);
  const label = (def: Readonly<Row>, id: string) =>
    String(
      ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
        ?.label ?? id,
    );
  return [
    ...after
      .filter((id) => !before.includes(id))
      .map(
        (id) =>
          `The page of “${label(to, id)}” lists its changes: who changed what, when, from which value to which, on the record and its lines, also changes made before today. Whoever may open the record sees the list, with the names of the people; somebody the reader shares no company with is not named, only the company they work for. A field a person may not read is left out, and the page says so; every other field is listed, also a field that was taken off the page but may still be read. It only shows; nothing can be changed there.`,
      ),
    ...before
      .filter((id) => !after.includes(id))
      .map(
        (id) =>
          `The page of “${label(from, id)}” no longer lists its changes. They stay stored.`,
      ),
    ...askedShortSentences(from, to),
  ];
}

type Lists = 'forWhom' | 'worths';
const listed = (of: Lists) => (offer: unknown) =>
  ((offer as ChangeHistoryOffer)[of] ?? []).map(({ id, label }) => ({
    value: id,
    label,
  }));
/** Where there is one to choose it stands there; a person may take it off. */
const only = (of: Lists) => (offer: unknown) => {
  const all = (offer as ChangeHistoryOffer)[of] ?? [];
  return all.length === 1 ? all[0]!.id : '';
};
/** Taking it off asks nothing. */
const begins = (offer: unknown) => !(offer as ChangeHistoryOffer).shown;

/** HISTORY-1 descriptor: one schema for the form and the drafter. */
export const changeHistoryKind = defineChangeKind({
  kind: 'declareChangeHistory',
  upgrade: true,
  takenOff: {
    // It can take the list off a page; without it everybody there reads it.
    holds: ({ show }) => (show ? 'nothing' : ['right']),
  },
  refusal: {
    code: 'CUSTOMIZE_CHANGE_HISTORY_INVALID',
    repairable: true,
    rules: [
      'declareChangeHistory names a listed record type; show true puts the list of changes on its page, show false takes it off. Lines have no list of their own: their changes stand on the record they belong to. It is refused when it changes nothing. With of "askedShort", on a listed offer that says so, show true keeps what was asked for on such a record and was not to be had; forWhom and worth name ids of that offer. show true again with others changes them.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'changeHistoryOffers', offers: changeHistoryOffers },
  apply: (authored, patch) => applyChangeHistory(authored, patch),
  drafter: {
    input: ChangeHistoryPatch,
    guidance:
      'Use declareChangeHistory when people must see on a record who changed what, when, and from which value to which. Examples: "who changed this price", "history of this order". The page of the record type then lists the changes of the record and its lines, newest first, also those made before. A person sees only fields they may read. show false takes the list off. Publishing adds no permissions, stores nothing and changes no record. With of "askedShort" it is something else: what somebody asked for on such a record and was not to be had is kept from then on ("how often do we have to say no", "what did we miss for want of rooms"). forWhom names the listed link to the customer, worth the listed amount; leave out what they did not name. The list of it is made with saveListView over the source “Asked for and not to be had”.',
    examples: [
      {
        kind: 'declareChangeHistory',
        entity: 'northstar.app:entity.custom_example',
        show: true,
      },
      {
        kind: 'declareChangeHistory',
        entity: 'northstar.app:entity.custom_example',
        show: true,
        of: 'askedShort',
        forWhom: 'northstar.app:relation.custom_example_customer',
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label ? `Changes on the page: “${label}”` : 'Changes on the page',
    fields: [
      {
        name: 'forWhom',
        label: 'For whom: the link that names the customer (optional)',
        control: 'select',
        options: listed('forWhom'),
        shown: begins,
        now: only('forWhom'),
      },
      {
        name: 'worth',
        label:
          'What it would have been worth: an amount on it, or of a whole line (optional)',
        control: 'select',
        options: listed('worths'),
        shown: begins,
        // An amount of a line may be the price of one: a person says which it is.
        now: (offer) => {
          const { worths } = offer as ChangeHistoryOffer;
          return worths?.some(({ ofLine }) => ofLine)
            ? ''
            : only('worths')(offer);
        },
      },
    ],
    offerInput: (offer) => {
      const { entityId, shown, of } = offer as ChangeHistoryOffer;
      return { entity: entityId, show: !shown, ...(of && { of }) };
    },
    offerLabel: (offer) =>
      (offer as ChangeHistoryOffer).of
        ? `${(offer as ChangeHistoryOffer).label}: ${(offer as ChangeHistoryOffer).shown ? 'no longer keep' : 'keep'} what is asked for on it and not to be had`
        : (offer as ChangeHistoryOffer).shown
          ? `${(offer as ChangeHistoryOffer).label}: take the list of changes off its page`
          : `${(offer as ChangeHistoryOffer).label}: list its changes on its page`,
    listed: true,
  },
});
