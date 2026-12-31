import { z } from 'zod';
import {
  recordCodeRefusal,
  recordCodesOf,
} from '../../../canonical-model/src/record-codes.js';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import { applyRecordCodes } from '../apply/declare-record-codes.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

const CODES = ['add', 'addAndMake', 'none'] as const;
type Codes = (typeof CODES)[number];

/** One change of a record type's codes that would change something. */
export interface RecordCodesOffer {
  readonly entityId: string;
  readonly label: string;
  readonly codes: Codes;
  readonly camera?: 'on' | 'off';
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const RecordCodesPatch = z.strictObject({
  kind: z.literal('declareRecordCodes'),
  entity: draftId,
  codes: z.enum(CODES),
  /** Whether the camera of a phone may read codes; not said, it stays. */
  camera: z.enum(['on', 'off']).optional(),
  /** Written when the change is drafted, never by its author: the buttons it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});

type Row = Record<string, unknown>;
const waysOf = (makes: boolean): Codes => (makes ? 'addAndMake' : 'add');

export function recordCodesOffers(
  definition: Readonly<Record<string, unknown>>,
): RecordCodesOffer[] {
  const all = recordCodesOf(definition);
  const now = new Map(all.map((one) => [one.entityId, waysOf(one.makes)]));
  const cameras = new Set(
    all.flatMap(({ entityId, camera }) => (camera ? [entityId] : [])),
  );
  return ((definition.entities ?? []) as readonly Row[])
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      const has = now.get(entityId) ?? 'none';
      if (has === 'none' && recordCodeRefusal(definition, entityId) !== null)
        return [];
      const own = { entityId, label: String(entity.label) };
      return [
        ...CODES.filter((codes) => codes !== has).map(
          (codes): RecordCodesOffer => ({ ...own, codes }),
        ),
        ...(has === 'none'
          ? []
          : [
              {
                ...own,
                codes: has,
                camera: cameras.has(entityId)
                  ? ('off' as const)
                  : ('on' as const),
              },
            ]),
      ];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

const WAYS: Readonly<Record<Codes, string>> = {
  add: 'its records can have the codes they came with',
  addAndMake: 'its records can have codes, also ones made here',
  none: 'its records have no codes',
};

const CAMERA = {
  on: 'the camera of a phone may read codes',
  off: 'the camera of a phone reads no codes',
} as const;

/** What the approver reads for each type whose codes come, change or go. */
export function recordCodesSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const before = new Map(recordCodesOf(from).map((o) => [o.entityId, o.makes]));
  const after = new Map(recordCodesOf(to).map((o) => [o.entityId, o.makes]));
  const label = (def: Readonly<Row>, id: string) =>
    String(
      ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
        ?.label ?? id,
    );
  const cameras = (def: Readonly<Row>) =>
    new Set(recordCodesOf(def).flatMap((o) => (o.camera ? [o.entityId] : [])));
  const [had, has] = [cameras(from), cameras(to)];
  return [
    ...[...has]
      .filter((id) => !had.has(id))
      .map(
        (id) =>
          `The camera of a phone may read codes, for “${label(to, id)}” and whatever else has codes here: the button “Scan with the camera” comes on every page, where you can name it, move it or take it off, and opens a small page of its own. Only that page may use the camera, and the person allows it in their browser first. The pictures stay on the phone: nothing but the code that was read goes on, to the page it was opened from. It works on phones whose browser can read codes by itself; others, iPhones among them, are told so there.`,
      ),
    ...[...had]
      .filter((id) => !has.has(id))
      .map(
        (id) =>
          `“${label(from, id)}” no longer lets the camera of a phone read codes.`,
      ),
    ...[...after]
      .filter(([id, makes]) => before.get(id) !== makes)
      .map(
        ([id, makes]) =>
          `A record of “${label(to, id)}” can have codes: a barcode, a QR code or a tag it came with${makes ? ', and codes made here' : '; no codes are made here'}. Whoever may edit the record may add a code and take it off; whoever may open it may see them. A code belongs to one record of a company at a time, and scanning or typing it opens that record. A code gives nobody a right: who may not open the record is told that nothing matches. Who adds a code that is in use already is told so, and not on which record. Nothing is changed, posted or sent by a scan.`,
      ),
    ...[...before]
      .filter(([id]) => !after.has(id))
      .map(
        ([id]) =>
          `Records of “${label(from, id)}” no longer have codes: scanning one finds nothing. The codes stay stored, and work again if this is turned on again.`,
      ),
  ];
}

/** SCAN-1 descriptor: one schema for the form and the drafter. */
export const recordCodesKind = defineChangeKind({
  kind: 'declareRecordCodes',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  refusal: {
    code: 'CUSTOMIZE_RECORD_CODES_INVALID',
    repairable: true,
    rules: [
      'declareRecordCodes names a listed record type; codes add lets its records have the codes they came with, addAndMake also codes made here, none takes codes off the type; camera on lets the camera of a phone read codes, off takes that away, and not said it stays. Lines, and types nobody can edit, are not listed. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'recordCodesOffers', offers: recordCodesOffers },
  brings: ({ entity, codes, camera }) =>
    codes === 'none'
      ? []
      : {
          entityId: entity,
          acts: [
            { action: 'addCode' },
            ...(codes === 'addAndMake'
              ? [{ action: 'makeCode' } as const]
              : []),
            { action: 'takeOffCode' },
            { action: 'moveCode' },
            ...(camera === 'on'
              ? [{ action: 'openCamera', everyPage: true } as const]
              : []),
          ],
        },
  apply: (authored, patch) => applyRecordCodes(authored, patch),
  drafter: {
    input: RecordCodesPatch.omit({ buttons: true }),
    guidance:
      'Let records be found by a scan. A barcode, a QR code, or a tag on a part, a machine, a person, a place or any other record. codes add: only codes the things already carry. codes addAndMake: also codes made here, for things without one. codes none takes them off. camera on, only when the person asks for it, lets the camera of a phone read codes. It puts no code on any record: people do that on the record. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareRecordCodes',
        entity: 'northstar.app:entity.custom_example',
        codes: 'addAndMake',
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label ? `Codes to scan: “${label}”` : 'Codes to scan',
    fields: [],
    offerInput: (offer) => ({
      entity: (offer as RecordCodesOffer).entityId,
      codes: (offer as RecordCodesOffer).codes,
      ...((offer as RecordCodesOffer).camera && {
        camera: (offer as RecordCodesOffer).camera,
      }),
    }),
    offerLabel: (offer) =>
      `${(offer as RecordCodesOffer).label}: ${
        (offer as RecordCodesOffer).camera
          ? CAMERA[(offer as RecordCodesOffer).camera!]
          : WAYS[(offer as RecordCodesOffer).codes]
      }`,
    listed: true,
  },
});
