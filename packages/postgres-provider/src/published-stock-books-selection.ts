import type { PoolClient } from 'pg';
import type { Slot } from '../../customization/src/published-posting-requirements.js';
import {
  previewStockBooksChoices,
  type CandidateBlock,
  type SlotChoice,
  type StockBooksChoices,
  type StockBooksChoicesAsk,
} from './published-stock-books-choices.js';

/**
 * BUILDER-STOCK-SELECTION-1: a review of the accounts an owner explicitly
 * selects for a verified, published stock operation. Internal, read-only,
 * unmounted. It is only a review: it approves, assigns, enrols, designates
 * and enables nothing, and a clean review is not readiness.
 *
 * Every judgement is against `previewStockBooksChoices` for the same
 * company, release and operation, read in the caller's transaction; the
 * caller supplies only slot names and account IDs, never candidate facts.
 * Selected IDs are compared with that preview and never sent to the
 * database.
 * - An open slot ('choose' or 'noEligibleAccount') needs exactly one
 *   selection of one of its eligible accounts. Nothing is ever defaulted,
 *   not even a slot's only candidate.
 * - A slot the mapping already fills ('fixed', 'fixedIncompatible',
 *   'stale') is immutable: any selection for it is refused.
 * - An unknown slot, a slot selected twice, one account selected for two
 *   slots, an account that is not a candidate of the slot's role in this
 *   company, and a candidate the preview blocks are each refused.
 * The preview's findings and each slot's state, mapped account, problems,
 * waitsFor and notChecked pass through unchanged.
 */

export interface SlotSelection {
  readonly slot: string;
  readonly accountId: string;
}

export interface StockBooksSelectionAsk extends StockBooksChoicesAsk {
  readonly selections: readonly SlotSelection[];
}

export type SelectionProblem =
  | { readonly kind: 'unknownSlot'; readonly slot: string }
  | { readonly kind: 'slotSelectedTwice'; readonly slot: Slot }
  | {
      readonly kind: 'accountSelectedTwice';
      readonly accountId: string;
      readonly slots: readonly Slot[];
    }
  | {
      readonly kind: 'invalidAssignment';
      readonly slot: Slot;
      readonly state: 'fixedIncompatible' | 'stale';
    }
  | { readonly kind: 'missingSelection'; readonly slot: Slot }
  | {
      readonly kind: 'slotNotOpen';
      readonly slot: Slot;
      readonly state: SlotChoice['state'];
    }
  | {
      readonly kind: 'notCandidate';
      readonly slot: Slot;
      readonly accountId: string;
    }
  | {
      readonly kind: 'blockedCandidate';
      readonly slot: Slot;
      readonly accountId: string;
      readonly reasons: readonly CandidateBlock[];
    };

export interface SlotReview extends Omit<SlotChoice, 'eligible' | 'blocked'> {
  /** The account the caller selected for this slot, as given, or null. */
  readonly selected: string | null;
  readonly verdict: 'fixed' | 'selected' | 'refused';
}

export type StockBooksSelectionReview =
  | Exclude<StockBooksChoices, { kind: 'preview' }>
  | {
      readonly kind: 'selectionReview';
      /** Only a review; nothing was approved, assigned or executed. */
      readonly reviewOnly: true;
      readonly operationId: string;
      readonly releaseId: string;
      readonly companyId: string;
      /** True only when every selection is valid and every open slot has
       * one and all fixed assignments are compatible. This does not resolve
       * the preview's findings, waitsFor or notChecked conditions. */
      readonly selectionsValid: boolean;
      readonly findings: Extract<
        StockBooksChoices,
        { kind: 'preview' }
      >['findings'];
      readonly slots: readonly SlotReview[];
      readonly problems: readonly SelectionProblem[];
    };

/** Reviews explicit selections against the real preview. Never writes. */
export async function reviewStockBooksSelection(
  client: PoolClient,
  ask: StockBooksSelectionAsk,
): Promise<StockBooksSelectionReview> {
  const { selections, ...choicesAsk } = ask;
  const preview = await previewStockBooksChoices(client, choicesAsk);
  if (preview.kind !== 'preview') return preview;
  const problems: SelectionProblem[] = [];
  const bySlot = new Map<Slot, string>();
  const repeated = new Set<Slot>();
  const slotsOfAccount = new Map<string, Slot[]>();
  for (const { slot: name, accountId } of selections) {
    const choice = preview.slots.find((s) => s.slot === name);
    if (!choice) {
      problems.push({ kind: 'unknownSlot', slot: name });
      continue;
    }
    const slot = choice.slot;
    if (bySlot.has(slot)) {
      repeated.add(slot);
      problems.push({ kind: 'slotSelectedTwice', slot });
      continue;
    }
    bySlot.set(slot, accountId);
    slotsOfAccount.set(accountId, [
      ...(slotsOfAccount.get(accountId) ?? []),
      slot,
    ]);
  }
  for (const [accountId, named] of slotsOfAccount)
    if (named.length > 1)
      problems.push({ kind: 'accountSelectedTwice', accountId, slots: named });
  const slots = preview.slots.map((choice): SlotReview => {
    const { eligible, blocked, ...kept } = choice;
    const selected = bySlot.get(choice.slot) ?? null;
    const refuse = (problem: SelectionProblem): SlotReview => {
      problems.push(problem);
      return { ...kept, selected, verdict: 'refused' };
    };
    if (choice.state === 'fixedIncompatible' || choice.state === 'stale')
      return refuse({
        kind: 'invalidAssignment',
        slot: choice.slot,
        state: choice.state,
      });
    if (choice.state === 'fixed')
      return selected === null
        ? { ...kept, selected, verdict: 'fixed' }
        : refuse({
            kind: 'slotNotOpen',
            slot: choice.slot,
            state: choice.state,
          });
    if (selected === null)
      return refuse({ kind: 'missingSelection', slot: choice.slot });
    const stopped = blocked.find((b) => b.candidate.accountId === selected);
    if (stopped)
      return refuse({
        kind: 'blockedCandidate',
        slot: choice.slot,
        accountId: selected,
        reasons: stopped.reasons,
      });
    if (!eligible.some((c) => c.accountId === selected))
      return refuse({
        kind: 'notCandidate',
        slot: choice.slot,
        accountId: selected,
      });
    return {
      ...kept,
      selected,
      verdict:
        repeated.has(choice.slot) ||
        (slotsOfAccount.get(selected)?.length ?? 0) > 1
          ? 'refused'
          : 'selected',
    };
  });
  return {
    kind: 'selectionReview',
    reviewOnly: true,
    operationId: preview.operationId,
    releaseId: preview.releaseId,
    companyId: preview.companyId,
    selectionsValid: problems.length === 0,
    findings: preview.findings,
    slots,
    problems,
  };
}
