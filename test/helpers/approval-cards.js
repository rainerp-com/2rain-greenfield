"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.answerCards = void 0;
exports.answerCard = answerCard;
/**
 * SOURCES-MORE-1: what whoever decides reads before the yes, as the act beside a
 * row of a list draws it, and which of the two answers they are offered. The
 * tests of the page "Record approvals", which is a list now, ask it here.
 */
const step_button_js_1 = require("../../apps/web/src/step-button.js");
async function answerCard(runtime, view, approvalId, company) {
    const read = async (kind) => {
        const engine = runtime.engines.of(kind);
        const thing = {
            entityId: null,
            company,
            recordId: null,
            rowId: approvalId,
        };
        const button = {
            actionId: kind,
            label: kind,
            title: kind,
            yes: kind,
            place: 'row',
        };
        const seen = (await engine.may(view, thing, {}))
            ? await engine.read(view, thing, {}, { filled: false, search: {} })
            : { kind: 'refused', reason: 'notAllowed', sentence: '' };
        let answer;
        if (seen.kind === 'ask') {
            // The way to another act belongs to a button a company placed.
            const { instead, closed, ...shown } = seen;
            void [instead, closed];
            answer = { ...shown, button, asks: [], hints: [] };
        }
        else
            answer = {
                kind: 'refused',
                button,
                reason: seen.kind,
                sentence: seen.kind === 'refused' ? (seen.sentence ?? seen.reason) : '',
            };
        return {
            offered: seen.kind === 'ask',
            html: (0, step_button_js_1.stepPage)(answer, { rowId: approvalId, answers: {}, search: {} }, { url: '/', link: () => null, changes: () => [], requestKey: '' }).html.replaceAll('&#39;', "'"),
        };
    };
    const [yes, no] = [
        await read('approveRequest'),
        await read('sendBackRequest'),
    ];
    return {
        html: yes.html + no.html,
        approve: yes.offered,
        sendBack: no.offered,
    };
}
/** The same of everything that waits for this person. */
const answerCards = async (runtime, view) => (await Promise.all((await runtime.recordApprovals.worklist(view)).map(async ({ approvalId, companyId }) => (await answerCard(runtime, view, approvalId, companyId)).html))).join('');
exports.answerCards = answerCards;
