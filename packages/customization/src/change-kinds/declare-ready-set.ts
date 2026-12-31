import { z } from 'zod';
import {
  actsForSets,
  asksInSet,
  readySetsOf,
  setActLabel,
  setOfActs,
  actOnList,
  type ReadySet,
} from '../../../canonical-model/src/ready-set.js';
import { readySetSchema } from '../../../canonical-model/src/ready-set-schema.js';
import { active, rows } from '../../../canonical-model/src/record-fact.js';
import { buttonEntry } from '../../../canonical-model/src/step-catalog.js';
import { applyReadySet } from '../apply/declare-ready-set.js';
import { isTenantId, slug, TENANT_LOCAL_PREFIX } from '../apply/shared.js';
import { defineChangeKind } from './descriptor.js';
import { draftId, draftName } from './draft-ids.js';

const PLACES = 8;

/** A new set, or one of the company's own that can be changed or taken off. */
export interface ReadySetOffer {
  readonly namespace: string;
  readonly show: boolean;
  readonly set?: ReadySet;
  readonly acts: readonly {
    readonly act: string;
    readonly label: string;
    /** `*` stands behind what has to be answered. */
    readonly asks: readonly string[];
    /** It is done with a list from each page of files whose rows do it. */
    readonly list?: true;
  }[];
  readonly types: readonly {
    readonly id: string;
    readonly label: string;
  }[];
}

/** The persisted member: the whole set each time (`show` true), or which one
 * goes. `apply` refuses one that says neither or both. */
export const ReadySetPatch = z.strictObject({
  kind: z.literal('declareReadySet'),
  show: z.boolean(),
  set: readySetSchema(draftId).optional(),
  setId: draftId.optional(),
});

/** What the form and the assistant say: the acts alone, and the set asks all
 * they need; or its own questions and steps. */
const whole = readySetSchema(draftId).shape;
export const ReadySetInput = z.strictObject({
  kind: z.literal('declareReadySet'),
  show: z.boolean(),
  setId: draftId.optional(),
  label: draftName.optional(),
  about: z.string().trim().min(1).max(400).optional(),
  offeredWhileNone: draftId.optional(),
  acts: z.array(z.string().min(1).max(80)).max(60).optional(),
  questions: whole.questions.optional(),
  steps: whole.steps.optional(),
});

export function readySetOffers(
  definition: Readonly<Record<string, unknown>>,
): ReadySetOffer[] {
  const acts = actsForSets().map((act) => ({
    act,
    label: setActLabel(act),
    ...(actOnList(act) && { list: true as const }),
    asks: asksInSet(act).map(
      ({ id, required }) => `${id}${required ? '*' : ''}`,
    ),
  }));
  const namespace = (definition.package as { readonly namespace?: string })
    ?.namespace;
  if (!namespace || !acts.length) return [];
  const types = rows(definition, 'entities')
    .filter(active)
    .map((one) => ({ id: String(one.entityId), label: String(one.label) }))
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  const own = readySetsOf(definition).filter(
    ({ setId, status }) => status === 'active' && isTenantId(setId),
  );
  return [
    { namespace, show: true, acts, types },
    ...own.flatMap((set) => [
      { namespace, show: true, set, acts, types },
      { namespace, show: false, set, acts, types },
    ]),
  ];
}

/** What the assistant is told of them, in its second step only. */
export function readySetLines(offers: readonly ReadySetOffer[]): string[] {
  const [first] = offers;
  return first
    ? [
        ...first.acts.map((one) => JSON.stringify(one)),
        ...offers.flatMap(({ set, show }) =>
          set && show
            ? [JSON.stringify({ setId: set.setId, label: set.label })]
            : [],
        ),
      ]
    : [];
}

/** What whoever approves it reads, told from the two designs. */
export function readySetSentences(from: unknown, to: unknown): string[] {
  const before = new Map(readySetsOf(from).map((one) => [one.setId, one]));
  return readySetsOf(to).flatMap((set) => {
    const was = before.get(set.setId);
    if (was && JSON.stringify(was) === JSON.stringify(set)) return [];
    if (set.status === 'retired')
      return was?.status === 'active'
        ? [
            `The ready-made set “${set.label}” is taken off. What it did stays, and can still be taken back by whoever may.`,
          ]
        : [];
    return [
      `The ready-made set “${set.label}” ${was?.status === 'active' ? 'is changed' : 'is new'}. ${set.about}`,
      ...set.steps.map(
        ({ label, act, each, when }) =>
          `“${set.label}” does “${label}”${each ? ', once for each row' : ''}${when ? ', only after a yes to that' : ''}: ${buttonEntry(act)?.button.does ?? `${setActLabel(act)}, for each row of a list that a person gives: one for each page of files of this app that does so. How it is taken back, that page says.`}`,
      ),
      `“${set.label}” does nothing by itself: whoever holds the right to each act reads all of it and says yes. It gives nobody a right.`,
      set.offered
        ? `It is offered on Today to who may do an act of it, with these words: “${set.offered.says}”`
        : `It is not offered on Today.`,
    ];
  });
}

export const readySetKind = defineChangeKind({
  kind: 'declareReadySet',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  refusal: {
    code: 'CUSTOMIZE_READY_SET_INVALID',
    repairable: true,
    rules: [
      'declareReadySet with show true saves one whole ready-made set: a label, what it is for, and its acts, each one listed. Give acts alone and it asks everything they need (an act marked list takes a list from its page of files, and its step has lists true and no answers); or give questions and steps, where each required answer (marked *) of an act comes from exactly one of says, answer or row, and an answered question is required too. show false with a listed setId takes it off. Refused: an act that is not listed, a second set of one name, and a change that changes nothing.',
    ],
  },
  targets: { key: 'readySetOffers', offers: readySetOffers },
  apply: applyReadySet,
  drafter: {
    input: ReadySetInput,
    toMembers: ({ input, local }) => {
      const said = ReadySetInput.parse(input);
      const offers = local().readySetOffers ?? [];
      const now = offers.find(({ set }) => set?.setId === said.setId)?.set;
      if (!said.show)
        return [{ kind: said.kind, show: false, setId: said.setId }];
      const label = said.label ?? now?.label ?? '';
      const named = {
        setId:
          said.setId ??
          `${offers[0]?.namespace ?? ''}:ready_set.${TENANT_LOCAL_PREFIX}${slug(label)}`,
        label,
        about: said.about ?? now?.about ?? '',
      };
      const type = offers[0]?.types.find(
        ({ id }) => id === said.offeredWhileNone,
      );
      const offered =
        said.offeredWhileNone === undefined
          ? {}
          : {
              offered: {
                noneIn: said.offeredWhileNone,
                says: type
                  ? `There is nothing under “${type.label}” here yet.`
                  : 'This company has not begun with it.',
              },
            };
      const acts = said.acts ?? [];
      const kept =
        now && acts.join() === now.steps.map(({ act }) => act).join()
          ? { questions: now.questions, steps: now.steps }
          : undefined;
      const set: ReadySet =
        said.steps || kept
          ? {
              ...named,
              status: 'active',
              ...offered,
              questions: said.questions ?? kept?.questions ?? [],
              steps: said.steps ?? kept!.steps,
            }
          : setOfActs({ ...named, acts, ...offered });
      return [{ kind: said.kind, show: true, set }];
    },
    guidance:
      'Use declareReadySet for one form that does several acts under one yes. Somebody fills it in step by step ("a form that sets up a new shop", "ask all this at once"). It asks questions, keeps them half filled in, and does only listed acts, each with the right of whoever presses. offeredWhileNone is a record type: the set is offered on Today while the company has none of them. For one single act use a button (addPopupActionRevision). It gives nobody a right and does nothing by itself.',
    examples: [
      {
        kind: 'declareReadySet',
        show: true,
        label: 'Open the berth yard',
        about: 'The first day and the accounts of a new yard.',
        acts: ['setBooksStart', 'putAccount'],
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Ready-made set “${label}”` : 'New ready-made set',
    listed: true,
    fields: [
      {
        name: 'label',
        label: 'Name',
        control: 'text',
        required: true,
        maxLength: 80,
        shown: (offer) => (offer as ReadySetOffer).show,
        now: (offer) => (offer as ReadySetOffer).set?.label ?? '',
      },
      {
        name: 'about',
        label: 'What it is for',
        control: 'textarea',
        required: true,
        maxLength: 400,
        shown: (offer) => (offer as ReadySetOffer).show,
        now: (offer) => (offer as ReadySetOffer).set?.about ?? '',
      },
      {
        name: 'acts',
        label: 'What it does, in this order. It asks what each of them needs.',
        control: 'ordered',
        places: PLACES,
        shown: (offer) => (offer as ReadySetOffer).show,
        options: (offer) =>
          (offer as ReadySetOffer).acts.map(({ act, label }) => ({
            value: act,
            label,
          })),
        chosen: (offer) =>
          (offer as ReadySetOffer).set?.steps.map(({ act }) => act) ?? [],
      },
      {
        name: 'offeredWhileNone',
        label:
          'Offer it on Today while the company has none of these (empty: it is only found where it is looked for)',
        control: 'select',
        shown: (offer) => (offer as ReadySetOffer).show,
        options: (offer) =>
          (offer as ReadySetOffer).types.map(({ id, label }) => ({
            value: id,
            label,
          })),
        now: (offer) => (offer as ReadySetOffer).set?.offered?.noneIn ?? '',
      },
    ],
    offerInput: (offer) => {
      const { show, set } = offer as ReadySetOffer;
      return { show, ...(set && { setId: set.setId }) };
    },
    offerLabel: (offer) => {
      const { show, set } = offer as ReadySetOffer;
      return set
        ? `${set.label} (${show ? 'change it' : 'take it off'})`
        : 'New set';
    },
  },
});
