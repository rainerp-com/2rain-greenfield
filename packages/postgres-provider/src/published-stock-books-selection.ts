import type { PoolClient } from 'pg';
import type { Slot } from '../../customization/src/published-posting-requirements.js';
import {
  previewStockBooksChoices,
  type CandidateBlock,
  type SlotChoice,
  type StockBooksChoices,
  type StockBooksChoicesAsk,
  type StockBooksSource,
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
  /** The unique account named for this slot, or null if absent or ambiguous. */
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
  source?: StockBooksSource,
): Promise<StockBooksSelectionReview> {
  const { selections, ...choicesAsk } = ask;
  const preview = await previewStockBooksChoices(client, choicesAsk, source);
  if (preview.kind !== 'preview') return preview;
  const problems: SelectionProblem[] = [];
  const bySlot = new Map<Slot, Set<string>>();
  const repeated = new Set<Slot>();
  const slotsOfAccount = new Map<string, Set<Slot>>();
  for (const { slot: name, accountId } of selections) {
    const choice = preview.slots.find((s) => s.slot === name);
    if (!choice) {
      problems.push({ kind: 'unknownSlot', slot: name });
      continue;
    }
    const slot = choice.slot;
    if (bySlot.has(slot) && !repeated.has(slot)) {
      repeated.add(slot);
      problems.push({ kind: 'slotSelectedTwice', slot });
    }
    // Keep every distinct pair. A second answer for a slot might
    // also be the only use of another slot's account in this slot.
    bySlot.set(slot, (bySlot.get(slot) ?? new Set<string>()).add(accountId));
    slotsOfAccount.set(
      accountId,
      (slotsOfAccount.get(accountId) ?? new Set<Slot>()).add(slot),
    );
  }
  for (const [accountId, named] of slotsOfAccount)
    if (named.size > 1)
      problems.push({
        kind: 'accountSelectedTwice',
        accountId,
        slots: [...named].sort(),
      });
  const slots = preview.slots.map((choice): SlotReview => {
    const { eligible, blocked, ...kept } = choice;
    const slot = choice.slot;
    const accounts = [...(bySlot.get(slot) ?? [])].sort();
    const selected = accounts.length === 1 ? accounts[0]! : null;
    const conflict =
      repeated.has(slot) ||
      accounts.some((id) => slotsOfAccount.get(id)!.size > 1);
    const before = problems.length;
    if (choice.state === 'fixedIncompatible' || choice.state === 'stale') {
      problems.push({ kind: 'invalidAssignment', slot, state: choice.state });
    } else if (choice.state === 'fixed') {
      if (accounts.length)
        problems.push({ kind: 'slotNotOpen', slot, state: choice.state });
    } else if (!accounts.length) {
      problems.push({ kind: 'missingSelection', slot });
    } else {
      for (const accountId of accounts) {
        const stopped = blocked.find(
          (b) => b.candidate.accountId === accountId,
        );
        if (stopped)
          problems.push({
            kind: 'blockedCandidate',
            slot,
            accountId,
            reasons: stopped.reasons,
          });
        else if (!eligible.some((c) => c.accountId === accountId))
          problems.push({ kind: 'notCandidate', slot, accountId });
      }
    }
    return {
      ...kept,
      selected,
      verdict:
        conflict || problems.length !== before
          ? 'refused'
          : choice.state === 'fixed'
            ? 'fixed'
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
