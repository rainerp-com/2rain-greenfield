import { z } from 'zod';
import { guardableMachineIds } from '../../../compiler/src/workflows.js';
import {
  MAX_KEPT_WHILE,
  keptWhileLinks,
} from '../../../canonical-model/src/kept-records.js';
import { applyKeptWhile } from '../apply/declare-kept-while.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Stage {
  readonly id: string;
  readonly label: string;
}
/** A link of a record type the owner built, with the stages of both sides. */
export interface KeptWhileOffer {
  readonly entityId: string;
  readonly label: string;
  readonly link: string;
  readonly linkedLabel: string;
  /** Never the first stage of either: a new record starts there. */
  readonly states: readonly Stage[];
  readonly linkedStates: readonly Stage[];
  /** The actions that lead from one stage to another one, with where. */
  readonly actions: readonly Stage[];
}

const states = z.array(draftId).max(12);
/**
 * JOB-RIGHT-1. The persisted member (and the drafter input: the model emits it
 * as is). It states the whole rule of one link: no stages takes it off.
 */
export const KeptWhilePatch = z.strictObject({
  kind: z.literal('declareKeptWhile'),
  entity: draftId,
  link: draftId,
  /** Stages of the linked record type in which nothing may be taken away. */
  linkedStates: states,
  /** Stages of this record type whose records then stay as they are. */
  states,
  /** Its actions into, out of or between those stages that may change what is
   * agreed. */
  actions: z.array(draftId).max(24),
});

type Row = Record<string, unknown>;
export function keptWhileOffers(
  definition: Readonly<Record<string, unknown>>,
): KeptWhileOffer[] {
  const entities = (definition.entities ?? []) as readonly Row[];
  const guardable = guardableMachineIds(definition as never);
  const labels = new Map(
    ((definition.stateMachines ?? []) as readonly Row[]).flatMap((machine) =>
      (machine.states as readonly Row[]).map(
        (state) => [String(state.stateId), String(state.label)] as const,
      ),
    ),
  );
  const stages = (ids: readonly string[]) =>
    ids.map((id) => ({ id, label: labels.get(id) ?? id }));
  const nameOf = (id: string) =>
    String(entities.find((e) => e.entityId === id)?.label ?? id);
  return entities
    .filter((entity) => entity.lifecycle !== 'retired')
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      return keptWhileLinks(definition, entityId, guardable)
        .filter((link) => link.stateIds.length && link.linkedStateIds.length)
        .map((link) => ({
          entityId,
          label: String(entity.label),
          link: link.relationId,
          linkedLabel: nameOf(link.linkedEntityId),
          states: stages(link.stateIds),
          linkedStates: stages(link.linkedStateIds),
          actions: link.transitions.map((move) => ({
            id: move.id,
            label: `${move.label} (${labels.get(move.from) ?? move.from} to ${labels.get(move.to) ?? move.to})`,
          })),
        }));
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const keptWhileKind = defineChangeKind({
  kind: 'declareKeptWhile',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_KEPT_WHILE_INVALID',
    repairable: true,
    rules: [
      `declareKeptWhile names a listed record type you built, one of its listed links, and listed stages of both sides. The first stage of either is never listed. Choose at least one stage of each side, or none at all to take the rule off again. actions lists only listed actions that lead into, out of or between the chosen states. A record type has at most ${String(MAX_KEPT_WHILE)} such rules, one for each link. It is refused when it changes nothing.`,
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'keptWhileOffers', offers: keptWhileOffers },
  apply: (authored, patch) => applyKeptWhile(authored, patch),
  drafter: {
    input: KeptWhilePatch,
    guidance:
      'Use declareKeptWhile when what was agreed must stay ("an agreed section cannot be removed from the job", "nobody takes a kit off a confirmed order"). While the record a listed link names is in one of linkedStates, a record of this type in one of states cannot be edited, archived, restored or linked elsewhere, and its lines cannot be added to, changed or removed. No other record of the type can be linked there, and its actions into or out of those states are refused, except the ones listed in actions: list there the action that approves an extra and the one that withdraws it, if the person wants extras; otherwise leave actions empty. An action of a line, or one between two of states, goes on working. It is refused only when it changes a total the linked record takes from this one, or a total of this record in money; hours, counts and quantities the linked record does not take can still change. List an action between two of states in actions if it may change such a figure. A held total must add lines of the record: one that adds records which only link to it is refused beside this rule. It names stages and actions by their listed IDs. All three lists empty takes the rule of that link off again. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareKeptWhile',
        entity: 'northstar.app:entity.custom_example_parts',
        link: 'northstar.app:relation.custom_example_parts_example',
        linkedStates: ['northstar.app:state.custom_example_agreed'],
        states: ['northstar.app:state.custom_example_parts_included'],
        actions: [],
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `What was agreed stays: “${label}”`,
    fields: [
      {
        name: 'linkedStates',
        label:
          'While the linked record is in one of these stages (none ticked here and below takes the rule off)',
        control: 'checkboxes',
        options: (offer) =>
          (offer as KeptWhileOffer).linkedStates.map((state) => ({
            value: state.id,
            label: state.label,
          })),
      },
      {
        name: 'states',
        label:
          'a record in one of these stages stays as it is: not edited, archived, restored or moved to another one, and its lines neither',
        control: 'checkboxes',
        options: (offer) =>
          (offer as KeptWhileOffer).states.map((state) => ({
            value: state.id,
            label: state.label,
          })),
      },
      {
        name: 'actions',
        label:
          'Nothing joins it, leaves it or changes its figures meanwhile, but by these actions (for an extra that is approved later, for example)',
        control: 'checkboxes',
        options: (offer) =>
          (offer as KeptWhileOffer).actions.map((action) => ({
            value: action.id,
            label: action.label,
          })),
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as KeptWhileOffer).entityId,
      link: (offer as KeptWhileOffer).link,
    }),
    offerLabel: (offer) => {
      const { label, linkedLabel } = offer as KeptWhileOffer;
      return `${label}, by their ${linkedLabel}`;
    },
    listed: true,
  },
});
