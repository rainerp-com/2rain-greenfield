import { z } from 'zod';
import {
  partnerCodeLinks,
  partnerCodeRefusal,
  partnerCodesOf,
  partnerCodeTexts,
  type PartnerCodeType,
} from '../../../canonical-model/src/partner-codes.js';
import { applyPartnerCodes } from '../apply/declare-partner-codes.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly id: string;
  readonly label: string;
}
/** A record type whose rows can be codes, or are. */
export interface PartnerCodesOffer {
  readonly entityId: string;
  readonly label: string;
  readonly codes: 'on' | 'none';
  readonly links: readonly Choice[];
  readonly texts: readonly Choice[];
  /** How it stands now. */
  readonly now?: Omit<PartnerCodeType, 'entityId'>;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const PartnerCodesPatch = z.strictObject({
  kind: z.literal('declarePartnerCodes'),
  entity: draftId,
  codes: z.enum(['on', 'none']),
  partner: draftId.optional(),
  thing: draftId.optional(),
  code: draftId.optional(),
  words: draftId.optional(),
});

type Row = Record<string, unknown>;
const typeLabel = (def: Readonly<Row>, id: string) =>
  String(
    ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
      ?.label ?? id,
  );
/** A link by the type it names, with its own name where that is another. */
function linkName(def: Readonly<Row>, id: string, entityId: string): string {
  const link = ((def.relations ?? []) as readonly Row[]).find(
    (one) => one.relationId === id,
  );
  const to = typeLabel(
    def,
    String((link?.targetEntity as Row | undefined)?.targetId),
  );
  const name = (id.split(':relation.')[1] ?? id)
    .replace(`${entityId.split(':entity.')[1] ?? ''}_`, '')
    .replaceAll('_', ' ');
  return name === to.toLowerCase() ? to : `${to} (${name})`;
}

export function partnerCodesOffers(
  definition: Readonly<Record<string, unknown>>,
): PartnerCodesOffer[] {
  const now = new Map(
    partnerCodesOf(definition).map(({ entityId, ...one }) => [entityId, one]),
  );
  return ((definition.entities ?? []) as readonly Row[])
    .flatMap((entity): PartnerCodesOffer[] => {
      const entityId = String(entity.entityId);
      const links = partnerCodeLinks(definition, entityId).map((one) => {
        const id = String(one.relationId);
        return { id, label: linkName(definition, id, entityId) };
      });
      const texts = partnerCodeTexts(definition, entityId).map((one) => ({
        id: String(one.fieldId),
        label: String(one.label),
        must: one.presence === 'required',
      }));
      const code = texts.find(({ must }) => must);
      const stands = now.get(entityId);
      const own = {
        entityId,
        label: String(entity.label),
        links,
        texts: texts.map(({ id, label }) => ({ id, label })),
      };
      const can =
        links.length > 1 &&
        code !== undefined &&
        partnerCodeRefusal(definition, {
          entityId,
          partnerRelationId: links[0]!.id,
          thingRelationId: links[1]!.id,
          codeFieldId: code.id,
        }) === null;
      return [
        ...(can
          ? [{ ...own, codes: 'on' as const, ...(stands && { now: stands }) }]
          : []),
        ...(stands
          ? [{ ...own, codes: 'none' as const, links: [], texts: [] }]
          : []),
      ];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** What the approver reads for each type whose rows become codes, or cease. */
export function partnerCodesSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const field = (def: Readonly<Row>, id: string | undefined) =>
    String(
      ((def.fields ?? []) as readonly Row[]).find((f) => f.fieldId === id)
        ?.label ?? id,
    );
  const before = new Map(partnerCodesOf(from).map((o) => [o.entityId, o]));
  const after = new Map(partnerCodesOf(to).map((o) => [o.entityId, o]));
  return [
    ...[...after]
      .filter(
        ([id, one]) => JSON.stringify(before.get(id)) !== JSON.stringify(one),
      )
      .map(([id, one]) => {
        const partner = linkName(to, one.partnerRelationId, id);
        const thing = linkName(to, one.thingRelationId, id);
        return `Each record of “${typeLabel(to, id)}” is a code: “${field(to, one.codeFieldId)}” is what the record at “${partner}” calls the one at “${thing}”${one.wordsFieldId ? `, and “${field(to, one.wordsFieldId)}” its words for it` : ''}. One ${thing} may have several codes at one ${partner}: all of them find it, and a paper prints the one that was added last. Where a record already names that ${partner}, its codes find the ${thing}, exactly that code first; elsewhere a code that several have shows them all, each with its ${partner}. The search, a scan, an import of a file and the assistant find by them too. One code of one ${partner} stands for one ${thing}: a second is refused, capitals and spaces aside. Codes that stand twice already are kept, and people are asked which is meant until one is taken away. Who may not open the ${partner} or the ${thing} learns of neither by a code. Nobody gets a new right, and no record is changed.`;
      }),
    ...[...before.keys()]
      .filter((id) => !after.has(id))
      .map(
        (id) =>
          `Records of “${typeLabel(from, id)}” are ordinary records again: nothing is found by their codes, and one code may stand for two. The records stay as they are, and work again if this is turned on again.`,
      ),
  ];
}

const pick = (from: 'links' | 'texts') => (offer: unknown) =>
  (offer as PartnerCodesOffer)[from].map(({ id, label }) => ({
    value: id,
    label,
  }));
const asked = (offer: unknown) => (offer as PartnerCodesOffer).codes === 'on';
const stands =
  (key: keyof Omit<PartnerCodeType, 'entityId'>) => (offer: unknown) =>
    (offer as PartnerCodesOffer).now?.[key] ?? '';

/** PARTNER-CODES-1 descriptor: one schema for the form and the drafter. */
export const partnerCodesKind = defineChangeKind({
  kind: 'declarePartnerCodes',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  refusal: {
    code: 'CUSTOMIZE_PARTNER_CODES_INVALID',
    repairable: true,
    rules: [
      'declarePartnerCodes names a listed record type; with codes on also partner and thing, two different listed links of it, and code, a listed text every record must have; words is another listed text, or left out. codes none takes it off and names nothing else. It is refused when it changes nothing. No such type yet: first add one with a required text and two required links.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'partnerCodesOffers', offers: partnerCodesOffers },
  apply: (authored, patch) => applyPartnerCodes(authored, patch),
  drafter: {
    input: PartnerCodesPatch,
    guidance:
      'Find things by the number a partner uses for them. "The customer calls our part 4711", a supplier’s article number, another firm’s name for ours. The rows of a record type are those codes: partner is the link to whose code it is, thing the link to what it stands for, code the text that holds it, words what they call it. For a barcode on the thing itself use declareRecordCodes. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declarePartnerCodes',
        entity: 'northstar.app:entity.custom_example',
        codes: 'on',
        partner: 'northstar.app:relation.custom_example_partner',
        thing: 'northstar.app:relation.custom_example_thing',
        code: 'northstar.app:field.custom_example_code',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Codes of a partner: “${label}”` : 'Codes of a partner',
    fields: [
      {
        name: 'partner',
        label: 'Whose code it is',
        control: 'select',
        required: true,
        options: pick('links'),
        now: stands('partnerRelationId'),
        shown: asked,
      },
      {
        name: 'thing',
        label: 'What it stands for',
        control: 'select',
        required: true,
        options: pick('links'),
        now: stands('thingRelationId'),
        shown: asked,
      },
      {
        name: 'code',
        label: 'The code',
        control: 'select',
        required: true,
        options: pick('texts'),
        now: stands('codeFieldId'),
        shown: asked,
      },
      {
        name: 'words',
        label: 'Their words for it (may stay empty)',
        control: 'select',
        options: pick('texts'),
        now: stands('wordsFieldId'),
        shown: asked,
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as PartnerCodesOffer).entityId,
      codes: (offer as PartnerCodesOffer).codes,
    }),
    offerLabel: (offer) =>
      `${(offer as PartnerCodesOffer).label}: ${
        asked(offer)
          ? 'its records are the codes of a partner'
          : 'its records are no codes'
      }`,
    listed: true,
  },
});
