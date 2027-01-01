/**
 * STANDING-YES-1, slice 1: the acts of engines (`STEP_CATALOG`) that a company's
 * own workflow may prepare for a person, on a record of a design. The closed list
 * is the mark `workflowMayPrepare`; which records have them the entry says itself.
 * It knows no act, engine or record type by name.
 */
import {
  buttonOffers,
  catalogueActId,
  entryOfActId,
  type StepAsk,
  type StepButtonEntry,
  type StepOffer,
} from './step-catalog.js';

export interface PreparedOffer {
  readonly entry: StepButtonEntry;
  readonly offer: StepOffer & { readonly entityId: string };
}
/** Whether a name in a plan stands for an act of an engine at all. */
export const isEngineAct = (actId: string): boolean =>
  actId.startsWith('northstar.steps:act.');

/** Where this design has each of them, by the name of the act. */
export function preparedOffers(
  design: unknown,
): ReadonlyMap<string, readonly PreparedOffer[]> {
  const found = new Map<string, PreparedOffer[]>();
  const may = ({ workflowMayPrepare }: StepButtonEntry) =>
    workflowMayPrepare === true;
  for (const all of buttonOffers(design, may).values())
    for (const { entry, offer } of all)
      if (offer.entityId && entry.button.on === 'record') {
        const actId = catalogueActId(entry.kind);
        found.set(actId, [
          ...(found.get(actId) ?? []),
          { entry, offer: offer as PreparedOffer['offer'] },
        ]);
      }
  return found;
}

/** The entry a workflow names, if it may prepare it. */
export const preparedEntry = (actId: string): StepButtonEntry | null => {
  const entry = isEngineAct(actId) ? entryOfActId(actId) : null;
  return entry?.workflowMayPrepare ? entry : null;
};

/** What a program may state. Anything without that mark is the person's own, and
 * the company is that of the proposal. */
export const askedOfCode = ({ button }: StepButtonEntry): readonly StepAsk[] =>
  (button.asks as readonly StepAsk[]).filter(
    ({ id, said }) => said === 'states' && id !== button.company?.ask,
  );
