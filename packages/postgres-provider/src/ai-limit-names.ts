/**
 * AI-BASE-1: what a limit of the AI may name of a record type, as its release
 * declares it: the steps the AI can take there, and the amounts of money. The
 * form offers these, and every page says a limit in these words. No step and no
 * type is named here.
 */
import {
  pinnedCatalog,
  effectKind,
} from '../../operations-agent/src/catalog.js';
import type { LimitNames } from '../../operations-agent/src/limit-words.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { typeLabel } from './pick-list-read.js';
import type { NamedOwnMoney } from './serving-gateways.js';

export type OwnMoneyOf = (
  view: RequestRuntimeView,
) => Promise<(entityId: string) => readonly NamedOwnMoney[]>;

/** Two moves that a person knows by one name are one step. */
export interface LimitStep {
  readonly label: string;
  readonly operationIds: readonly string[];
}

/** What no operation has a word for. */
const PLAIN: Readonly<Record<string, string>> = {
  createRecordEffect: 'Add one',
  updateRecordEffect: 'Change one',
  archiveRecordEffect: 'Archive one',
  restoreRecordEffect: 'Bring one back',
};

export function limitSteps(
  view: RequestRuntimeView,
  entityId: string,
): readonly LimitStep[] {
  const catalog = pinnedCatalog(view);
  const steps = new Map<string, string[]>();
  for (const operation of catalog.operations) {
    if (catalog.operationEntity(operation) !== entityId) continue;
    const words = operation.operationId.split('.').at(-1)!.replaceAll('_', ' ');
    const label =
      operation.label ??
      PLAIN[effectKind(operation)] ??
      `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
    steps.set(label, [...(steps.get(label) ?? []), operation.operationId]);
  }
  return [...steps]
    .map(([label, operationIds]) => ({ label, operationIds }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
}

export async function limitNames(
  view: RequestRuntimeView,
  ownMoney: OwnMoneyOf,
): Promise<LimitNames> {
  const money = await ownMoney(view);
  return {
    type: (entityId) => typeLabel(view, entityId),
    steps: (entityId, operationIds) => {
      const known = limitSteps(view, entityId).filter((step) =>
        step.operationIds.some((id) => operationIds.includes(id)),
      );
      const gone = operationIds.some(
        (id) => !known.some((step) => step.operationIds.includes(id)),
      );
      return [
        ...known.map(({ label }) => label),
        ...(gone ? ['a step that is not there any more'] : []),
      ];
    },
    otherSteps: (entityId, named, then) =>
      limitSteps(view, entityId)
        .filter(
          ({ operationIds }) =>
            !operationIds.some((id) => named.includes(id)) &&
            operationIds.some((id) => !then.includes(id)),
        )
        .map(({ label }) => label),
    amount: (entityId, id) =>
      money(entityId).find((one) => one.id === id)?.label ??
      'an amount that is not there any more',
  };
}
