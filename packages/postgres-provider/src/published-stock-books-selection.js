import { previewStockBooksChoices, } from './published-stock-books-choices.js';
/** Reviews explicit selections against the real preview. Never writes. */
export async function reviewStockBooksSelection(client, ask, source) {
    const { selections, ...choicesAsk } = ask;
    const preview = await previewStockBooksChoices(client, choicesAsk, source);
    if (preview.kind !== 'preview')
        return preview;
    const problems = [];
    const bySlot = new Map();
    const repeated = new Set();
    const slotsOfAccount = new Map();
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
        bySlot.set(slot, (bySlot.get(slot) ?? new Set()).add(accountId));
        slotsOfAccount.set(accountId, (slotsOfAccount.get(accountId) ?? new Set()).add(slot));
    }
    for (const [accountId, named] of slotsOfAccount)
        if (named.size > 1)
            problems.push({
                kind: 'accountSelectedTwice',
                accountId,
                slots: [...named].sort(),
            });
    const slots = preview.slots.map((choice) => {
        const { eligible, blocked, ...kept } = choice;
        const slot = choice.slot;
        const accounts = [...(bySlot.get(slot) ?? [])].sort();
        const selected = accounts.length === 1 ? accounts[0] : null;
        const conflict = repeated.has(slot) ||
            accounts.some((id) => slotsOfAccount.get(id).size > 1);
        const before = problems.length;
        if (choice.state === 'fixedIncompatible' || choice.state === 'stale') {
            problems.push({ kind: 'invalidAssignment', slot, state: choice.state });
        }
        else if (choice.state === 'fixed') {
            if (accounts.length)
                problems.push({ kind: 'slotNotOpen', slot, state: choice.state });
        }
        else if (!accounts.length) {
            problems.push({ kind: 'missingSelection', slot });
        }
        else {
            for (const accountId of accounts) {
                const stopped = blocked.find((b) => b.candidate.accountId === accountId);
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
            verdict: conflict || problems.length !== before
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
