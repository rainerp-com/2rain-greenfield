/**
 * BOOKS-PROOF-1: an act of the assistant in the words of the design it is read
 * in today, and what takes it back there. It names no type and no step.
 */
import { catalogPostingRules } from '../../canonical-model/src/posted-amounts.js';
import { entryOfActId } from '../../canonical-model/src/step-catalog.js';
import {
  takesBack,
  type StepToTakeBack,
  type TakesBack,
} from '../../canonical-model/src/takes-back.js';
import {
  localName,
  pinnedCatalog,
} from '../../operations-agent/src/catalog.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { typeWords } from './workflow-acts.js';
import type { TrailRow } from './agent-trail.js';

const stepOf = (view: RequestRuntimeView, operationId: string) =>
  pinnedCatalog(view).operations.find((one) => one.operationId === operationId);
const words = (id: string) =>
  localName(id)
    .replace(/^custom_/u, '')
    .replaceAll('_', ' ');

const DONE: Readonly<Record<string, string>> = {
  create: 'New',
  update: 'Change',
  archive: 'Archive',
  restore: 'Restore',
};
/** What its button says, an entry of the step catalogue by its own; one without
 * words of its own by what it does. */
export function actOf(view: RequestRuntimeView, operationId: string): string {
  const label =
    stepOf(view, operationId)?.label ?? entryOfActId(operationId)?.button.label;
  if (label) return label;
  const typeId = typeOfAct(view, operationId);
  const verb = DONE[/_([a-z]+)$/u.exec(operationId)?.[1] ?? ''];
  return typeId && verb
    ? `${verb}: ${typeWords(view, typeId)}`
    : words(operationId);
}
export function typeOfAct(
  view: RequestRuntimeView,
  operationId: string,
): string | null {
  const step = stepOf(view, operationId);
  return (step && pinnedCatalog(view).operationEntity(step)) || null;
}
/** What takes it back in the design of today; null: that step is gone. */
export function takenBackBy(
  view: RequestRuntimeView,
  operationId: string,
): TakesBack | null {
  const step = stepOf(view, operationId);
  if (!step) return null;
  const rules = catalogPostingRules(
    view.projections.query.payload,
  ) as unknown as readonly {
    readonly post?: { readonly operationId?: string };
    readonly reverse?: { readonly operationId?: string } | null;
  }[];
  return takesBack(
    step as unknown as StepToTakeBack,
    pinnedCatalog(view).operations as unknown as readonly StepToTakeBack[],
    pinnedCatalog(view).reversibility.get(operationId),
    (id) =>
      rules.find(({ post }) => post?.operationId === id)?.reverse?.operationId,
  );
}
/** The same as a sentence beside the row. */
export function backWords(view: RequestRuntimeView, row: TrailRow): string {
  if (row.many)
    return 'In the chat that did it: say “undo that”. It puts all of them back together';
  const by = takenBackBy(view, row.operationId!);
  switch (by?.by) {
    case 'values':
      return 'The old values are written again';
    case 'step':
      return `By “${actOf(view, by.operationId)}”`;
    case 'entry':
      return 'Turned back in the books, on a day you name';
    case 'onItsPage':
      return `On the page of the record, by “${actOf(view, by.operationId)}”`;
    default:
      // An act that is no change of a record has none to correct.
      if (entryOfActId(row.operationId!)) return 'No press takes this back';
      return 'No one press takes this back: open the record and correct it there';
  }
}
