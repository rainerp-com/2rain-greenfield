import { z } from 'zod';
import {
  clockInRules,
  clockWorkOwners,
  clockStageOwners,
  type ClockStage,
} from '../../../canonical-model/src/clock-stages.js';
import { applyClockStages } from '../apply/declare-clock-stages.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type people clock on, and whose stages can decide it. */
export interface ClockStagesOffer {
  readonly entityId: string;
  readonly label: string;
  /** The type itself, or the record whose line it is. */
  readonly of: string;
  readonly ofLabel: string;
  /** Never a stage in which that record is over. */
  readonly states: readonly { readonly id: string; readonly label: string }[];
  /** The labels chosen now; empty, a clock starts at every stage
   * at which the work is not over. */
  readonly now: readonly string[];
  /** OPENED-FILLS-1: `of` belongs to the record and has a clock of its own:
   * these are the stages in which one is open, and then a clock starts on it
   * and not on the record. */
  readonly openWork?: true;
}

/**
 * CLOCK-FIX-1. The persisted member (and the drafter input: the model emits it
 * as is). It states the whole rule of one type: no stages takes it off.
 */
export const ClockStagesPatch = z.strictObject({
  kind: z.literal('declareClockStages'),
  entity: draftId,
  of: draftId,
  states: z.array(draftId).max(40),
});

export function clockStagesOffers(
  definition: Readonly<Record<string, unknown>>,
): ClockStagesOffer[] {
  const entities = (definition.entities ?? []) as readonly Record<
    string,
    unknown
  >[];
  const pick = ({ id, label }: ClockStage) => ({ id, label });
  return clockInRules(definition)
    .flatMap(({ entityId, rules, openWork }) =>
      [
        ...clockStageOwners(definition, entityId).map((owner) => ({
          owner,
          chosen: rules.find((rule) => rule.entityId === owner.entityId),
          open: false,
        })),
        ...clockWorkOwners(definition, entityId).map((owner) => ({
          owner,
          chosen: openWork?.entityId === owner.entityId ? openWork : undefined,
          open: true,
        })),
      ].map(({ owner, chosen, open }) => {
        return {
          entityId,
          label: String(
            entities.find((e) => e.entityId === entityId)?.label ?? entityId,
          ),
          of: owner.entityId,
          ofLabel: owner.label,
          states: owner.stages.filter((stage) => !stage.over).map(pick),
          now: owner.stages
            .filter((stage) => chosen?.stateIds.includes(stage.id))
            .map((stage) => stage.label),
          ...(open ? { openWork: true as const } : {}),
        };
      }),
    )
    .filter((offer) => offer.states.length > 0)
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const clockStagesKind = defineChangeKind({
  kind: 'declareClockStages',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_CLOCK_STAGES_INVALID',
    repairable: true,
    rules: [
      'declareClockStages names a listed record type people clock in on, one of the listed `of` for it (the type itself, the record whose line it is, or, listed with `openWork`, what belongs to it and has a clock of its own), and listed stages of that `of`. A stage in which that record is over is not listed: it is marked as finished and no action leads on from it, or only a cancelling action leads to it. No stages at all takes the rule off again. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'clockStagesOffers', offers: clockStagesOffers },
  apply: (authored, patch) => applyClockStages(authored, patch),
  drafter: {
    input: ClockStagesPatch,
    guidance:
      'Use declareClockStages when the owner says at which stages people may clock in. For example "only clock in while the job is in progress", "nobody starts a clock on a finished job". states lists the stages in which a clock may start; at every other stage Clock in is refused. Clock out is always possible, and a clock that is already running keeps running when the record moves on. For a clock on lines, `of` may be the record the lines belong to. With an `of` listed with `openWork` ("time goes on the tasks of a job while one is open") states lists the stages in which such a task is open: while one is, Clock in on the record is refused and its page asks which one. states replaces the stages chosen before; an empty list lets a clock start again at every stage at which the work is not over. It needs time entries on the record type first (addTimeEntries). Publishing adds no permissions and changes no time entry.',
    examples: [
      {
        kind: 'declareClockStages',
        entity: 'northstar.app:entity.custom_example',
        of: 'northstar.app:entity.custom_example',
        states: ['northstar.app:state.custom_example_in_progress'],
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label
        ? `Where a clock may start on “${label}”`
        : 'Where a clock may start',
    fields: [
      {
        name: 'states',
        label:
          'People can clock in only at these stages (none ticked: at every stage at which the work is not over). Clock out is always possible. Where the choice says “time goes on its … while one is open”: the stages in which one is open (none ticked: time stays on the record).',
        control: 'checkboxes',
        options: (offer) =>
          (offer as ClockStagesOffer).states.map((state) => ({
            value: state.id,
            label: state.label,
          })),
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as ClockStagesOffer).entityId,
      of: (offer as ClockStagesOffer).of,
    }),
    offerLabel: (offer) => {
      const { label, ofLabel, of, entityId, now, openWork } =
        offer as ClockStagesOffer;
      return `${label}${of === entityId ? '' : openWork ? `: time goes on its ${ofLabel} while one is open` : `, by the stage of its ${ofLabel}`}${now.length ? ` (now: ${now.join(', ')})` : ''}`;
    },
    listed: true,
  },
});
