import { canShowChanges } from '../../../canonical-model/src/change-history.js';
import {
  askedShortIn,
  askedShortProblem,
} from '../../../canonical-model/src/asked-short.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** HISTORY-1: one name in `changeHistories`, added or taken off. No
 * permission, action, field or stored value is written. */
export function applyChangeHistory(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareChangeHistory' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_CHANGE_HISTORY_INVALID', sentence);
  if (patch.of === 'askedShort')
    return applyAskedShort(authored, patch, refuse);
  if (patch.forWhom !== undefined || patch.worth !== undefined)
    return refuse(
      'For whom and how much it was worth are said only of what was asked for and not to be had.',
    );
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity || !canShowChanges(authored, patch.entity))
    return refuse(
      `Choose a record type that is in use and has a page of its own (${patch.entity}). The changes of lines stand on the record they belong to.`,
    );
  const type = String(entity.label);
  const all = (authored.changeHistories ?? []) as Json[];
  const has = all.some((row) => row.entityId === patch.entity);
  if (patch.show === has)
    return refuse(
      has
        ? `The page of “${type}” already lists its changes.`
        : `The page of “${type}” does not list its changes.`,
    );
  const next = patch.show
    ? [...all, { entityId: patch.entity }]
    : all.filter((row) => row.entityId !== patch.entity);
  if (next.length) authored.changeHistories = next;
  else delete authored.changeHistories;
  return null;
}

/** ASKED-SHORT-1: one entry in `askedShort`, added, changed or taken off. No
 * permission, action, field or stored value is written. */
function applyAskedShort(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareChangeHistory' }>,
  refuse: (sentence: string) => Outcome,
): Outcome | null {
  const all = askedShortIn(authored);
  const was = all.find((one) => one.entityId === patch.entity);
  const others = all.filter((one) => one !== was);
  if (!patch.show) {
    if (!was)
      return refuse(
        'What is asked for on this record type and not to be had is not kept, so there is nothing to take off.',
      );
    if (patch.forWhom !== undefined || patch.worth !== undefined)
      return refuse('Taking it off takes neither a customer nor an amount.');
    if (others.length) authored.askedShort = others;
    else delete authored.askedShort;
    return null;
  }
  const entry = {
    entityId: patch.entity,
    ...(patch.forWhom !== undefined && { relationId: patch.forWhom }),
    ...(patch.worth !== undefined && { worthFieldId: patch.worth }),
  };
  if (was && JSON.stringify(was) === JSON.stringify(entry))
    return refuse(
      'What is asked for on this record type and not to be had is kept like this already.',
    );
  const problem = askedShortProblem({ ...authored, askedShort: [entry] });
  if (problem) return refuse(problem.message);
  authored.askedShort = [...others, entry];
  return null;
}
