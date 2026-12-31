import { z } from 'zod';
import type { DocumentGenerationDeclaration } from '../../../canonical-model/src/document-generation-schema.js';
import {
  calledOffStages,
  followerActions,
  followerButton,
  followerDates,
  ownedByCompany,
  stoppingRoles,
} from '../../../canonical-model/src/record-follower.js';
import { applyFollower } from '../apply/declare-follower.js';
import { relationLabels } from '../relation-labels.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** A button that makes one record from another, once, linked back to it. */
export interface FollowerOffer {
  readonly entityId: string;
  readonly label: string;
  readonly button: string;
  readonly buttonLabel: string;
  readonly followerLabel: string;
  /** The dates the button copies, both of them in one value and one name. */
  readonly datesFrom: readonly Choice[];
  readonly datesTo: readonly Choice[];
  /** RENT-STOPS-1: what the first record books whose charge can stop. */
  readonly stopsOf: readonly Choice[];
  readonly stages: readonly Choice[];
  readonly aboves: readonly Choice[];
  readonly aboveStages: readonly Choice[];
  readonly follows: readonly Choice[];
  readonly callOffs: readonly Choice[];
  readonly takeUps: readonly Choice[];
  /** Whether a record follows by this button now. */
  readonly now: boolean;
}

const stages = z.array(draftId).max(12);
/**
 * The persisted member, and the drafter input. An entry is known by its
 * button: naming one again changes it, `remove` takes it off.
 */
export const FollowerPatch = z.strictObject({
  kind: z.literal('declareFollower'),
  /** The first record's type, and the button on it that makes the follower. */
  entity: draftId,
  madeBy: draftId,
  remove: z.literal('yes').optional(),
  dateFrom: draftId.optional(),
  dateTo: draftId.optional(),
  /** RENT-STOPS-1: the booking role whose stop gives the day. */
  stopOf: draftId.optional(),
  stages: stages.optional(),
  above: draftId.optional(),
  aboveStages: stages.optional(),
  follows: stages.optional(),
  callOff: stages.optional(),
  takeUp: draftId.optional(),
  withoutRight: z.enum(['stop', 'goOn']).optional(),
});
export type FollowerPatch = z.infer<typeof FollowerPatch>;

type Row = Readonly<Record<string, unknown>>;
const rows = (def: Row, key: string) =>
  (Array.isArray(def[key]) ? def[key] : []) as readonly Row[];
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const choice = ({
  id,
  label,
}: {
  readonly id: string;
  readonly label: string;
}): Choice => ({ value: id, label });

export function followerOffers(
  definition: Readonly<Record<string, unknown>>,
): FollowerOffer[] {
  const typeLabel = (id: string) =>
    String(
      rows(definition, 'entities').find((e) => e.entityId === id)?.label ?? id,
    );
  const links = relationLabels(definition);
  const there = new Set(
    rows(definition, 'recordFollowers').map((one) => String(one.operationId)),
  );
  return (
    rows(
      definition,
      'documentGenerations',
    ) as unknown as readonly DocumentGenerationDeclaration[]
  )
    .filter(followerButton)
    .map((generation) => {
      const { sourceEntityId: from, target, operationId, label } = generation;
      const copied = (key: 'from' | 'to') =>
        new Set(target.header.map((pair) => pair[key]));
      const [sources, targets] = [copied('from'), copied('to')];
      const theirs = followerActions(definition, target.entityId);
      const over = calledOffStages(definition, target.entityId);
      const plain = theirs.actions.filter((one) => one.plain);
      const stopsOf = stoppingRoles(definition, from).map(choice);
      const aboves = rows(definition, 'relations').filter(
        (r) =>
          r.lifecycle !== 'retired' &&
          r.cardinality === 'manyToOne' &&
          ref(r.sourceEntity) === from &&
          ownedByCompany(definition, ref(r.targetEntity)) &&
          followerActions(definition, ref(r.targetEntity)).stages.length > 0,
      );
      return {
        entityId: from,
        label: typeLabel(from),
        button: operationId,
        buttonLabel: label,
        followerLabel: typeLabel(target.entityId),
        datesFrom: followerDates(definition, from, false)
          .filter(({ id }) => sources.has(id) || stopsOf.length > 0)
          .map(choice),
        datesTo: followerDates(definition, target.entityId, true)
          // A stop is copied by no button, so any date a person may change.
          .filter(({ id }) => targets.has(id) || stopsOf.length > 0)
          .map(choice),
        stopsOf,
        stages: followerActions(definition, from).stages.map(choice),
        aboves: aboves.map((r) => ({
          value: String(r.relationId),
          label: links(String(r.relationId)),
        })),
        aboveStages: [
          ...new Map(
            aboves
              .flatMap((r) => {
                const type = ref(r.targetEntity);
                return followerActions(definition, type).stages.map(
                  (stage) => ({
                    value: stage.id,
                    label: `${typeLabel(type)}: ${stage.label}`,
                  }),
                );
              })
              .map((one) => [one.value, one] as const),
          ).values(),
        ],
        follows: theirs.stages
          .filter(({ id }) => !over.has(id))
          .map(({ id, label: stage }) => ({
            value: id,
            label: id === theirs.first ? `${stage} (always)` : stage,
          })),
        callOffs: plain
          .filter((one) => !over.has(one.from) && over.has(one.to))
          .map((one) => ({
            value: one.operationId,
            label: `${one.label}, from ${theirs.stages.find(({ id }) => id === one.from)?.label ?? ''}`,
          })),
        takeUps: plain
          .filter((one) => over.has(one.from) && !over.has(one.to))
          .map((one) => ({ value: one.operationId, label: one.label })),
        now: there.has(operationId),
      };
    })
    .filter(
      (offer) =>
        offer.datesFrom.length || offer.stages.length || offer.stopsOf.length,
    )
    .sort((a, b) =>
      `${a.label} ${a.buttonLabel}`.localeCompare(
        `${b.label} ${b.buttonLabel}`,
      ),
    );
}

const pick =
  (
    key:
      | 'datesFrom'
      | 'datesTo'
      | 'stopsOf'
      | 'stages'
      | 'aboves'
      | 'aboveStages'
      | 'follows'
      | 'callOffs'
      | 'takeUps',
  ) =>
  (offer: unknown) =>
    (offer as FollowerOffer)[key];

/** RECORD-FOLLOWS-1 descriptor: one schema for the form and the drafter. */
export const followerKind = defineChangeKind({
  kind: 'declareFollower',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_FOLLOWER_INVALID',
    repairable: false,
    rules: [
      'A record that follows is made by a button you have: one that makes one record of a type you built from a record of another, once, with a link back. Say when it is needed: a date the button copies, stages of the first record, or both. Stages of a record the first one links to may be needed as well. The owner ticks the stages in which the follower still follows; the first one is always among them. An action that calls it off starts in one of those and leads to a stage marked as called off; the action that takes it up again leads back. Neither may ask for a value, wait for an approval or do other steps. Where changes of either type wait for an approval, nothing can follow. The record above belongs to one company. No named stage is one that a customer’s answer by a link, money recorded on another record or a button of another record enters or leaves; a document that a button drafts is followed from a later stage on. Records may not follow each other in a circle, and at most three follow one another.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'followerOffers', offers: followerOffers },
  apply: applyFollower,
  drafter: {
    input: FollowerPatch,
    guidance:
      'Use declareFollower when a record must always have one of another type that goes with it. For example a job on the day a line ends, a test at the end of a repair, an assembly order once a part reaches a stage. `madeBy` is the declareDocumentGeneration action (repeat once, with a link back) on `entity` that makes it; add that button first when there is none, and let it copy the date. `dateFrom` is the date of `entity` that makes it needed and `dateTo` the date of the follower that moves with it; `stages` are the stages of `entity` in which it is needed; give one of the two or both. `above` is a link of `entity` to a record that must be in one of `aboveStages` as well (the order a line belongs to). `follows` are the stages of the follower in which it still follows (its first one when left out); in any other it is started and left alone. `callOff` are its actions from those stages to a called off stage, one for each, `takeUp` the one back. A date with a time may be followed, also the start or end a booking takes from the record: into a date its day counts, into a date with a time the hour goes along. `stopOf` is a booking role of `entity` whose charge can stop before the return: the follower is needed on the day of that stop, moves when the stop is moved or put right, and is called off when it is taken back; with `dateFrom` as well, that date counts until there is a stop. For two jobs of one type on one record (a delivery on the first day, a collection on the last) add two declareDocumentGeneration buttons that each write their own choice (writesChoice), and one declareFollower for each. `withoutRight: "goOn"` lets the first record be saved by somebody who may not make the follower, and says what was not made; otherwise that press is refused. Naming the same `madeBy` again changes the entry; `remove: "yes"` takes it off. It adds no permission. Nothing runs by itself: the follower is made, moved or called off inside the press of a person who reads it first, and one that was started, billed or planned on another day by hand is left alone.',
    examples: [
      {
        kind: 'declareFollower',
        entity: 'northstar.app:entity.custom_example_line',
        madeBy: 'northstar.app:operation.custom_example_line_visit_generate',
        dateFrom: 'northstar.app:field.custom_example_line_ends_on',
        dateTo: 'northstar.app:field.custom_example_visit_day',
        callOff: [
          'northstar.app:operation.custom_example_visit_action_call_off',
        ],
      },
    ],
  },
  builder: {
    listed: true,
    reviewLabel: () => 'A record that follows',
    fields: [
      {
        name: 'dateFrom',
        label:
          'One is made when this date is given (of a date with a time, the day counts)',
        control: 'select',
        options: pick('datesFrom'),
      },
      {
        name: 'dateTo',
        label: 'and this date of it follows',
        control: 'select',
        options: pick('datesTo'),
      },
      {
        name: 'stopOf',
        label:
          'It is needed on the day the charge stops for (with a date above as well, that day counts until the charge stops)',
        control: 'select',
        options: pick('stopsOf'),
      },
      {
        name: 'stages',
        label: 'It is needed only while the first record is',
        control: 'checkboxes',
        options: pick('stages'),
      },
      {
        name: 'above',
        label: 'and while the record it belongs to by this link',
        control: 'select',
        options: pick('aboves'),
      },
      {
        name: 'aboveStages',
        label: 'is',
        control: 'checkboxes',
        options: pick('aboveStages'),
      },
      {
        name: 'follows',
        label:
          'It still follows while it is (without a tick: only in its first stage). In any other stage it is started, and left alone',
        control: 'checkboxes',
        options: pick('follows'),
      },
      {
        name: 'callOff',
        label:
          'When it is no longer needed it is called off by (one for each stage above)',
        control: 'checkboxes',
        options: pick('callOffs'),
      },
      {
        name: 'takeUp',
        label: 'and taken up again by',
        control: 'select',
        options: pick('takeUps'),
      },
      {
        name: 'withoutRight',
        label: 'When the person may not do this',
        control: 'select',
        options: () => [
          { value: 'stop', label: 'Refuse the press' },
          { value: 'goOn', label: 'Go on, and say what was not done' },
        ],
      },
      {
        name: 'remove',
        label: 'Take this off instead',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, take it off' }],
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as FollowerOffer).entityId,
      madeBy: (offer as FollowerOffer).button,
    }),
    offerLabel: (offer) => {
      const { label, followerLabel, buttonLabel, now } = offer as FollowerOffer;
      return `${label}, followed by a ${followerLabel} (“${buttonLabel}”${now ? ', in use now' : ''})`;
    },
  },
});
