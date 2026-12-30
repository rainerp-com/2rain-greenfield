import { companyMomentWords } from '../../runtime/src/company-time.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { FIXED_ASSET_CAPABILITY_IDS, FIXED_ASSET_STEPS, } from '../../canonical-model/src/fixed-asset-capabilities.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { bankStepInputs } from './bank-completion-review.js';
import { withTrustedRequestTransaction } from './request-context.js';
const refused = (message) => ({
    kind: 'refused',
    message,
});
const PLAIN = Object.freeze({
    'ledger.unavailable': 'You need a fixed asset permission in this company, and the company must be active.',
    'ledger.staleRelease': 'The application changed. Open the Task again.',
    'fixedAsset.permissionDenied': 'You do not have the permission this fixed asset step needs.',
    'fixedAsset.accountsNotSet': 'Set the fixed asset accounts first.',
    'fixedAsset.invalidMonth': 'Type the month as YYYY-MM.',
    'fixedAsset.notPosted': 'That month is not posted for this asset, so there is nothing to reverse.',
    'fixedAsset.disposed': 'That asset is already disposed of.',
    'fixedAsset.costLineRefused': 'No such line: type the journal entry number and the line number of a debit on a fixed asset account. A line of the balances that were brought in when the books started cannot be taken: what is worn already would be written off again.',
    'fixedAsset.costLineRegistered': 'That purchase line is already in service as another asset.',
    'fixedAsset.inServiceBeforeCost': 'The in-service date is before the purchase. Choose a date on or after it.',
    'fixedAsset.invalidTerms': 'Fill in the description, the purchase entry and line, the in-service date (YYYY-MM-DD) and the useful life in months; or, to take an asset back, only its asset number.',
    'fixedAsset.journalReadDenied': 'You need permission to read the journal to see the purchase line.',
    'fixedAsset.withdrawn': 'That asset was taken back (withdrawn).',
    'fixedAsset.fromStock': 'This asset came out of stock. Press “Back into stock” on the unit.',
    'fixedAsset.depreciationLive': 'That asset has depreciation posted. Reverse its months first (newest first), then take it back.',
    'fixedAsset.periodSkipped': 'An earlier month of this asset is not depreciated yet. Depreciate every month before the disposal month first.',
    'fixedAsset.laterPeriodPosted': 'This asset is depreciated for the disposal month or a later one. Reverse those months first, or dispose of it on a later day.',
    'fixedAsset.invalidDisposal': 'The disposal cannot be posted as typed. Check the day, the proceeds and the proceeds account.',
    'fixedAsset.proceedsAccount': 'Type the account the proceeds were received into when there are proceeds, and leave it empty when there are none.',
    'fixedAsset.accountRefused': 'That account cannot be used here: check its kind, that it is active, and that it is not a control or stock account.',
    'fixedAsset.previewChanged': 'Something changed since the review. Review again.',
    'fixedAsset.reviewChanged': 'Something changed since the review. Review again.',
    'fixedAsset.runIncomplete': 'Some assets of the run were not posted. Review the month again: confirming it posts them.',
});
/** A ledger refusal of the review, in plain words. */
export function fixedAssetRefusal(message) {
    const named = /\b((?:ledger|fixedAsset)\.[A-Za-z]+)(?::\s*(.*))?/u.exec(message);
    if (!named)
        return 'The review could not be read. Try again.';
    const [, code, detail] = named;
    if (code === 'fixedAsset.assetUnknown')
        return `There is no asset number ${detail ?? ''} in this company.`;
    if (code === 'fixedAsset.accountUnknown')
        return `There is no account with code ${detail ?? ''} in this company.`;
    if (code === 'fixedAsset.amountInvalid')
        return `Not an amount in this currency: ${detail ?? ''}.`;
    if (code === 'fixedAsset.inServiceClosed')
        return `That in-service month is closed or before the books start, so its depreciation could never be posted. Choose an in-service date in ${detail ?? 'the first open month'} or later, or reopen the books first.`;
    // ASSET-VOID-GUARD-1: the ledger's own sentences (0344).
    if (code === 'fixedAsset.costReversalDue' && detail)
        return detail;
    if (code === 'fixedAsset.disposalDate')
        return `Type a disposal day from ${detail ?? 'the in-service date'} up to today.`;
    return PLAIN[code] ?? `This step cannot be reviewed (${code}).`;
}
const number = (row) => row.assetNumber === null ? 'unnumbered' : `#${String(row.assetNumber)}`;
/** The register as the review shows it: one line per asset. */
export function shownRegister(rows) {
    if (rows === null)
        return 'Register: not shown (no permission to read it).';
    if (rows.length === 0)
        return 'Register: no assets yet.';
    return ('Register: ' +
        rows
            .map((row) => `${number(row)} ${row.description ?? ''} (in service ${row.inService}, ${String(row.lifeMonths)} months): cost ${row.costShown} ${row.currency}, depreciation to date ${row.accumulatedShown}, net ${row.netShown}, ${row.status}`)
            .join('; '));
}
const RUN_STATUS = Object.freeze({
    due: 'posts',
    posted: 'already posted',
    behind: 'an earlier month is not posted yet',
    future: 'month not reached yet',
    notInService: 'not in service yet',
    complete: 'fully depreciated',
    disposed: 'disposed',
});
/** Every asset of a run and what the month does to it. */
export function shownRun(month, rows) {
    if (rows.length === 0)
        return `Depreciation for ${month}: no assets.`;
    return (`Depreciation for ${month}: ` +
        rows
            .map((row) => `${number(row)} ${row.description ?? ''}: ${row.status === 'due' || row.status === 'posted' ? `${row.shown ?? ''} ${row.currency} ` : ''}${RUN_STATUS[row.status] ?? row.status}${row.status === 'due' && row.expenseCode ? ` (debit ${row.expenseCode}, credit ${row.accumulatedCode ?? ''})` : ''}`)
            .join('; '));
}
/** Confirmed runs of the month that still have lines to post. */
export function shownUnfinished(month, runs, 
/** LOST-SAYS-1: the zone of the company's calendar. */
zone = null) {
    if (!runs || runs.length === 0)
        return null;
    return runs
        .map((run) => `A run of ${month} confirmed ${companyMomentWords(run.confirmedAt.replace(/^(\S+) (\S+) UTC$/u, '$1T$2Z'), zone)} by ${run.byViewer ? 'you' : 'another person'} left ${String(run.count)} asset${run.count === 1 ? '' : 's'} not posted (${run.assetNumbers.map((n) => (n === null ? 'unnumbered' : `#${String(n)}`)).join(', ')}); confirming this review posts them.`)
        .join(' ');
}
const ARGUMENTS = Object.freeze({
    accounts: [
        'accumulatedAccountCode',
        'expenseAccountCode',
        'disposalAccountCode',
    ],
    register: [
        'description',
        'entryNumber',
        'lineNumber',
        'residual',
        'inService',
        'lifeMonths',
        'withdrawAssetNumber',
    ],
    run: ['month', 'reverseAssetNumber'],
    dispose: ['assetNumber', 'date', 'proceeds', 'proceedsAccountCode'],
});
const KIND = Object.freeze({
    accounts: 'accounts',
    register: 'put',
    run: 'run',
    dispose: 'dispose',
});
export function fixedAssetTaskInputReview(pool) {
    const read = (view, company, kind, args) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.fixed_asset_review($1,$2,$3,$4,$5) AS r', [
        company.toLowerCase(),
        view.release.releaseId.toLowerCase(),
        view.pointer.fence,
        kind,
        JSON.stringify(args),
    ])).rows[0].r);
    return {
        suggestions: async () => null,
        async review(view, action, company, inputs) {
            let step;
            let inputOf = null;
            for (const candidate of FIXED_ASSET_STEPS) {
                inputOf = bankStepInputs(view, action, FIXED_ASSET_CAPABILITY_IDS[candidate]);
                if (inputOf) {
                    step = candidate;
                    break;
                }
            }
            if (!step || !inputOf)
                return null;
            const args = {};
            for (const argument of ARGUMENTS[step]) {
                const input = inputOf.get(argument);
                const value = input ? inputs[input]?.trim() : undefined;
                if (value)
                    args[argument] = value;
            }
            const at = (argument) => inputOf.get(argument);
            // The register Task's inputs are all optional on the page: a withdrawal
            // takes only the asset number, putting in service needs the description
            // and the useful life too (the apply refuses fixedAsset.invalidTerms
            // otherwise). Said here, before anything can be confirmed.
            if (step === 'register' &&
                (args.withdrawAssetNumber
                    ? Object.keys(args).some((key) => key !== 'withdrawAssetNumber')
                    : !args.description ||
                        !/^[1-9][0-9]{0,3}$/u.test(args.lifeMonths ?? '')))
                return refused(PLAIN['fixedAsset.invalidTerms']);
            try {
                const register = await read(view, company, 'register', {});
                const registerShown = shownRegister(register.register);
                const withdraw = step === 'register' ? args.withdrawAssetNumber : undefined;
                const result = await read(view, company, withdraw ? 'withdraw' : KIND[step], withdraw ? { assetNumber: withdraw } : args);
                const shown = {};
                const bound = {};
                const show = (argument, text) => {
                    const input = at(argument);
                    if (input)
                        shown[input] = text;
                };
                if (step === 'run') {
                    const digestInput = at('digest');
                    if (!digestInput)
                        return refused('This step cannot carry the review code. Update the application first.');
                    const digest = String(result.digest);
                    const typed = (inputs[digestInput] ?? '').trim();
                    if (typed !== '' && typed !== digest)
                        return refused('Something changed since you reviewed this run. Review again: leave the review code empty and the review fills it.');
                    const reverse = args.reverseAssetNumber;
                    if (Number(result.due) === 0 && !reverse)
                        return refused(`Nothing is due for ${String(result.month)}. ${shownRun(String(result.month), result.rows)}`);
                    if (result.closed === true)
                        return refused(`${String(result.month)} is closed or before the books start. Reopen the books to post it; nothing is posted into another month.`);
                    bound[digestInput] = digest;
                    const unfinished = shownUnfinished(String(result.month), result.unfinished, await withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await companyAccountHorizon(client, company)).zone));
                    show('digest', shownRun(String(result.month), result.rows) +
                        (unfinished ? ` ${unfinished}` : ''));
                    show('month', registerShown);
                    if (reverse) {
                        const undo = await read(view, company, 'reverse', { assetNumber: reverse, month: String(result.month) });
                        show('reverseAssetNumber', `Instead of the run: reverses asset #${String(undo.assetNumber)} month ${String(undo.periodIndex)} on ${String(undo.periodEnd)}: debit ${String(undo.accumulatedCode)} ${String(undo.amount)}, credit ${String(undo.expenseCode)} ${String(undo.amount)} ${String(undo.currency)}`);
                    }
                }
                else if (step === 'dispose') {
                    const gainInput = at('expectedGain');
                    if (!gainInput)
                        return refused('This step cannot carry the gain or loss. Update the application first.');
                    const gain = String(result.gain);
                    const typed = (inputs[gainInput] ?? '').trim();
                    if (typed !== '' && typed !== gain)
                        return refused(`The gain or loss is ${gain}, not ${typed}. Leave it empty: the review fills it.`);
                    bound[gainInput] = gain;
                    show('expectedGain', `Cost ${String(result.cost)}, depreciation to date ${String(result.accumulated)}, proceeds ${String(result.proceeds)} ${String(result.currency)}${typeof result.proceedsCode === 'string' ? ` into ${result.proceedsCode} · ${String(result.proceedsLabel)}` : ''}: ${gain.startsWith('-') ? `loss ${gain.slice(1)}` : `gain ${gain}`} to account ${String(result.disposalCode)}`);
                    show('assetNumber', registerShown);
                }
                else if (step === 'accounts') {
                    const slots = (result.accounts ?? []);
                    const argumentOf = {
                        accumulated: 'accumulatedAccountCode',
                        expense: 'expenseAccountCode',
                        disposal: 'disposalAccountCode',
                    };
                    for (const slot of slots)
                        show(argumentOf[slot.slot], `${slot.code} · ${slot.label} · ${slot.kind.split('.').at(-1) ?? slot.kind}`);
                }
                else if (withdraw) {
                    show('withdrawAssetNumber', `Takes back asset #${String(result.assetNumber)} ${String(result.description ?? '')} (cost ${String(result.cost)} ${String(result.currency)}, in service ${String(result.inService)}, ${String(result.lifeMonths)} months). Nothing is posted; its history is kept and its purchase line can be put in service again.`);
                    show('description', registerShown);
                }
                else {
                    show('entryNumber', `Cost line dated ${String(result.date)}: account ${String(result.accountCode)} (${String(result.accountKind).split('.').at(-1)}), ${result.side === 'D' ? 'debit' : 'credit'} ${String(result.cost)} ${String(result.currency)}; residual ${String(result.residual)}`);
                    show('description', registerShown);
                }
                return { kind: 'reviewed', inputs: bound, shown };
            }
            catch (error) {
                return refused(fixedAssetRefusal(error instanceof Error ? error.message : ''));
            }
        },
    };
}
