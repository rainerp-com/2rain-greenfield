/**
 * BOOKS-PROOF-1: which step takes a step back. One place for whoever offers it:
 * said for every operation of a design from what the design itself declares, for
 * what posts, issues and pays too. It names no type and no page.
 *
 * - `values`: the old values are written again by the same edit.
 * - `step`: another operation of the type does the opposite (restore, move back).
 * - `entry`: an entry of the step catalogue does, with a form of its own.
 * - `onItsPage`: a step with a review of its own, which a person reads there.
 * - `nowhere`: none is declared; it says what to do instead.
 */
import { JOURNAL_ENGINE } from './journal-engine.js';
import type { OperationReversibility } from './reversibility.js';
import type { StepKind } from './step-catalog.js';

export type TakesBack =
  | { readonly by: 'values' }
  | { readonly by: 'step'; readonly operationId: string }
  | { readonly by: 'entry'; readonly entry: StepKind }
  | { readonly by: 'onItsPage'; readonly operationId: string }
  | { readonly by: 'nowhere' };

/** What this reads of an operation, however the caller holds it. */
export interface StepToTakeBack {
  readonly operationId: string;
  readonly lifecycle?: string;
  readonly documentPosting?: { readonly engine?: string };
  readonly openItem?: OpenItemStep;
}
interface OpenItemStep {
  readonly bindingVersion?: string;
  readonly item?: { readonly entityId?: string };
  readonly application?: { readonly entityId?: string };
  readonly issue?: OpenItemStep;
}

/** What puts a paper into the books is taken back by its type's Void; a payment
 * that was put on a paper by the step that takes it off. */
function openItemOpposite(
  step: OpenItemStep | undefined,
  all: readonly StepToTakeBack[],
): string | undefined {
  const { bindingVersion = '' } = step ?? {};
  const opposite = (version: string, same: (one: OpenItemStep) => boolean) =>
    all.find(
      ({ lifecycle, openItem }) =>
        lifecycle === 'active' &&
        openItem?.bindingVersion === version &&
        same(openItem),
    )?.operationId;
  if (bindingVersion.startsWith('openItem.apply/'))
    return opposite(
      'openItem.unapply/v1',
      ({ application }) =>
        application?.entityId === step?.application?.entityId,
    );
  const issued = /^openItem\.(?:issue|carryIn)\//u.test(bindingVersion)
    ? step
    : step?.issue;
  return (
    issued?.item &&
    opposite(
      'openItem.void/v1',
      ({ item }) => item?.entityId === issued.item!.entityId,
    )
  );
}

export function takesBack(
  operation: StepToTakeBack,
  /** All steps of the design: the opposite of one is another. */
  all: readonly StepToTakeBack[],
  declared: OperationReversibility | undefined,
  /** The step a posting rule names for the opposite of this one. */
  reverseOf: (operationId: string) => string | undefined = () => undefined,
): TakesBack {
  if (operation.documentPosting?.engine === JOURNAL_ENGINE)
    return { by: 'entry', entry: 'turnBack' };
  const opposite =
    openItemOpposite(operation.openItem, all) ??
    reverseOf(operation.operationId);
  if (opposite !== undefined) return { by: 'onItsPage', operationId: opposite };
  if (!declared || declared.inverse === 'none') return { by: 'nowhere' };
  return declared.inverse === 'restorePriorValues'
    ? { by: 'values' }
    : { by: 'step', operationId: declared.inverse.operationId };
}
