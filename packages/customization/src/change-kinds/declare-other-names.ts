import { z } from 'zod';
import {
  namedByTheirList,
  namedThingRefusal,
  otherNameLinks,
  otherNameRefusal,
  otherNamesOf,
  otherNameText,
} from '../../../canonical-model/src/other-names.js';
import { rows, target } from '../../../canonical-model/src/record-fact.js';
import {
  applyOtherNames,
  namesListWords,
  namesTypeLabel,
  otherNamesFor,
  WORDS_TYPE,
} from '../apply/declare-other-names.js';
import { defineChangeKind } from './descriptor.js';
import { draftId, draftName } from './draft-ids.js';

type Row = Record<string, unknown>;
/** A record type whose records can have other names, or have them; without one,
 * the words that mean the same. */
export interface OtherNamesOffer {
  readonly entityId?: string;
  readonly label: string;
  readonly names: 'on' | 'none';
  /** Lists the company has already whose rows can be the names. */
  readonly from: readonly { readonly id: string; readonly label: string }[];
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const OtherNamesPatch = z.strictObject({
  kind: z.literal('declareOtherNames'),
  /** Whose other names; left out: words that mean the same, for every search. */
  entity: draftId.optional(),
  names: z.enum(['on', 'none']),
  /** A link of a list of names that is there; left out: a new list is made. */
  from: draftId.optional(),
  /** Written when the change is drafted, never by its author: what the list that
   * is made is called. */
  writes: z
    .strictObject({
      list: draftName,
      name: draftName,
      link: draftName.optional(),
    })
    .optional(),
});

const typeLabel = (def: Readonly<Row>, id: string) =>
  String(rows(def, 'entities').find((e) => e.entityId === id)?.label ?? id);

export function otherNamesOffers(
  definition: Readonly<Record<string, unknown>>,
): OtherNamesOffer[] {
  const names = new Set(otherNamesOf(definition).map((one) => one.entityId));
  const byList = namedByTheirList(definition);
  const lists = new Map<string, { id: string; label: string }[]>();
  for (const one of rows(definition, 'entities')) {
    const entityId = String(one.entityId);
    const text = otherNameText(definition, entityId);
    if (!text || names.has(entityId)) continue;
    for (const link of otherNameLinks(definition, entityId)) {
      const relationId = String(link.relationId);
      if (
        otherNameRefusal(definition, {
          entityId,
          thingRelationId: relationId,
          nameFieldId: String(text.fieldId),
        })
      )
        continue;
      const thing = target(link.targetEntity);
      lists.set(thing, [
        ...(lists.get(thing) ?? []),
        {
          id: relationId,
          label: `${String(one.label)}, by its ${String(text.label)}`,
        },
      ]);
    }
  }
  return [
    {
      label: WORDS_TYPE,
      names: otherNamesFor(definition, undefined) ? 'none' : 'on',
      from: [],
    },
    ...rows(definition, 'entities')
      .flatMap((entity): OtherNamesOffer[] => {
        const entityId = String(entity.entityId);
        const own = { entityId, label: String(entity.label) };
        if (otherNamesFor(definition, entityId))
          return [{ ...own, names: 'none', from: [] }];
        return byList.has(entityId) || namedThingRefusal(definition, entityId)
          ? []
          : [{ ...own, names: 'on', from: lists.get(entityId) ?? [] }];
      })
      .sort((left, right) => left.label.localeCompare(right.label)),
  ];
}

/** What the approver reads where other names, or words, come or go. */
export function otherNamesSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const of = (def: Readonly<Row>) =>
    new Map(otherNamesOf(def).map((one) => [JSON.stringify(one), one]));
  const [before, after] = [of(from), of(to)];
  const thingOf = (def: Readonly<Row>, relationId: string) =>
    typeLabel(
      def,
      target(
        rows(def, 'relations').find((one) => one.relationId === relationId)
          ?.targetEntity,
      ),
    );
  return [
    ...[...after]
      .filter(([key]) => !before.has(key))
      .map(([, one]) =>
        one.thingRelationId === undefined
          ? `Each record of “${typeLabel(to, one.entityId)}” is a row of words that mean the same, with “=” between them: skid steer = compact loader. Whoever searches for one of them, in any list, in a box to choose from, in the search over everything or by the assistant, also finds what has another of them, and reads which words were looked for. It is one list for all companies. A search by somebody who may not open the list goes without it. No record is changed.`
          : `Each record of “${typeLabel(to, one.entityId)}” is another name of one record of “${thingOf(to, one.thingRelationId)}”, as many for one as you like. Typing such a name finds that record in every list, in the boxes to choose from, in the search over everything, in a file that is read in, by a scan and by the assistant, and it is said by which name. Two records may have the same other name: then people are asked which one is meant. Who may not open the list of names, or the record, learns nothing by them: give the right to open the list to the people who search. A record that has other names can be removed or merged away only after its names are. No record is changed.`,
      ),
    ...[...before]
      .filter(([key]) => !after.has(key))
      .map(([, one]) =>
        one.thingRelationId === undefined
          ? `The words of “${typeLabel(from, one.entityId)}” no longer count in a search. They stay as they are, and count again if this is turned on again.`
          : `Records of “${thingOf(from, one.thingRelationId)}” are no longer found by the names in “${typeLabel(from, one.entityId)}”. The names stay as they are, and count again if this is turned on again.`,
      ),
  ];
}

/** OTHER-NAMES-1 descriptor: one schema for the form and the drafter. */
export const otherNamesKind = defineChangeKind({
  kind: 'declareOtherNames',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  refusal: {
    code: 'CUSTOMIZE_OTHER_NAMES_INVALID',
    repairable: true,
    rules: [
      'declareOtherNames with names on names a listed record type and makes the list its other names stand in; from is one of its listed links, only where the names stand in a list that is there. Without entity it makes the one list of words that mean the same. names none takes it off again and keeps the names. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity ?? '',
  targets: { key: 'otherNamesOffers', offers: otherNamesOffers },
  writes: ({ writes: _writes, ...patch }, before) => {
    void _writes;
    return patch.names === 'on' && patch.from === undefined
      ? { ...patch, writes: namesListWords(before, patch.entity) }
      : patch;
  },
  apply: (authored, patch, { make }) => applyOtherNames(authored, patch, make),
  drafter: {
    input: OtherNamesPatch.omit({ writes: true }),
    guidance:
      'Find by other names. "People also call this machine the digger", old names, short names, nicknames: entity is the record type, and each record can then have as many as needed. For words that mean the same everywhere ("skid steer is the same as compact loader") leave entity out: it is one list for every search. For the number a partner uses use declarePartnerCodes, for a barcode declareRecordCodes. It writes no name: people add them, or you propose them once it is live. Publishing changes no record.',
    examples: [
      {
        kind: 'declareOtherNames',
        entity: 'northstar.app:entity.custom_example',
        names: 'on',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => (label ? `Other names: “${label}”` : 'Other names'),
    fields: [
      {
        name: 'from',
        label: 'Where the names stand (empty: a new list is made)',
        control: 'select',
        options: (offer) =>
          (offer as OtherNamesOffer).from.map(({ id, label }) => ({
            value: id,
            label,
          })),
        shown: (offer) => (offer as OtherNamesOffer).from.length > 0,
      },
    ],
    offerInput: (offer) => {
      const { entityId, names } = offer as OtherNamesOffer;
      return { ...(entityId && { entity: entityId }), names };
    },
    offerLabel: (offer) => {
      const { entityId, label, names } = offer as OtherNamesOffer;
      return entityId
        ? names === 'on'
          ? `${label}: its records can have other names`
          : `${label}: no longer found by other names`
        : names === 'on'
          ? `${label}: one list, for every search`
          : `${label}: no longer count in a search`;
    },
    offerNote: (offer) => {
      const { entityId, label, names } = offer as OtherNamesOffer;
      return entityId && names === 'on'
        ? `A list “${namesTypeLabel(label)}” is made. A name is added there, or from the record it belongs to.`
        : null;
    },
    listed: true,
  },
});
