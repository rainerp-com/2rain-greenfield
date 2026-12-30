import { DOCUMENT_POSTING_BINDING_VERSION, DOCUMENT_POSTING_EXACT_NUMBER, } from './document-posting.js';
/**
 * The ledger engine's document-posting declaration (ADR-0093, DOCUMENT-POSTING
 * slice 1): a manual or opening journal staged as a header and its lines. The
 * header states the entry's kind, currency, civil date and an optional memo;
 * each line its number, the account's code within the header's company, the
 * side and the amount as an exact number, which the ledger converts to whole
 * minor units of the currency (refusing anything else). An optional header
 * `reverseOn` date (REVERSE-1) schedules the entry's exact mirror for that
 * later day. The capability is the ledger's own `general_ledger` name.
 */
export const LEDGER_GENERAL_LEDGER_CAPABILITY = 'northstar.ledger:capability.general_ledger';
export const LEDGER_DOCUMENT_POSTING_ENGINE = Object.freeze({
    bindingVersion: DOCUMENT_POSTING_BINDING_VERSION,
    capabilityId: LEDGER_GENERAL_LEDGER_CAPABILITY,
    recordsTransitions: true,
    roles: Object.freeze({
        kind: Object.freeze({
            scope: 'header',
            valueClass: 'choice',
            required: true,
            options: Object.freeze(['manual', 'opening']),
        }),
        currency: Object.freeze({
            scope: 'header',
            valueClass: 'text',
            required: true,
        }),
        date: Object.freeze({
            scope: 'header',
            valueClass: 'calendarDate',
            required: true,
        }),
        memo: Object.freeze({
            scope: 'header',
            valueClass: 'text',
            required: false,
        }),
        reverseOn: Object.freeze({
            scope: 'header',
            valueClass: 'calendarDate',
            required: false,
            omittable: true,
        }),
        number: Object.freeze({
            scope: 'line',
            valueClass: 'integer',
            required: true,
        }),
        account: Object.freeze({
            scope: 'line',
            valueClass: 'text',
            required: true,
        }),
        side: Object.freeze({
            scope: 'line',
            valueClass: 'choice',
            required: true,
            options: Object.freeze(['debit', 'credit']),
        }),
        amount: Object.freeze({
            scope: 'line',
            valueClass: 'exactNumber',
            decimal: DOCUMENT_POSTING_EXACT_NUMBER,
            required: true,
        }),
    }),
});
