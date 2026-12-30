"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.languageCoverageObligationKinds = languageCoverageObligationKinds;
exports.regenerateCoverageDecisions = regenerateCoverageDecisions;
const language_conformance_ledger_js_1 = require("./language-conformance-ledger.js");
function languageCoverageObligationKinds(ledger) {
    return [
        ...new Set(ledger.axes.map((axis) => `${axis.specification}:${axis.axis}`)),
    ].sort();
}
function regenerateCoverageDecisions(document, ledger, observedObligationIds) {
    const current = languageCoverageObligationKinds(ledger);
    if (document.obligationKinds === undefined) {
        return {
            newKinds: current,
            ok: false,
            reason: 'coverage-decisions.json has no reviewed obligationKinds list; add it (the kinds printed below) by hand once',
        };
    }
    const reviewed = new Set(document.obligationKinds);
    const newKinds = current.filter((kind) => !reviewed.has(kind));
    if (newKinds.length > 0) {
        return {
            newKinds,
            ok: false,
            reason: 'the language gained a new obligation kind; decide how it is covered and add it to obligationKinds by hand (build mode regenerates digests for new values only)',
        };
    }
    const accepted = new Set(document.acceptedButUnhonoredObligationIds);
    const acceptedButUnhonoredSetDigest = (0, language_conformance_ledger_js_1.deriveObligationSetDigest)(accepted);
    const decisions = document.decisions.map((decision) => {
        const separator = decision.decisionId.lastIndexOf('@');
        if (separator < 1) {
            throw new Error(`LANGUAGE_COVERAGE_DECISION_ID_INVALID: ${decision.decisionId}`);
        }
        const body = {
            acceptedButUnhonoredSetDigest,
            category: decision.category,
            ledgerDigest: ledger.digest,
            obligationSetDigest: (0, language_conformance_ledger_js_1.deriveDecisionSetDigest)(ledger, observedObligationIds, decision.category),
            rationale: decision.rationale,
            revisitCondition: decision.revisitCondition,
        };
        return {
            ...decision,
            ...body,
            decisionId: (0, language_conformance_ledger_js_1.deriveLanguageCoverageDecisionId)(decision.decisionId.slice(0, separator), body),
        };
    });
    const regenerated = {
        ...document,
        decisions,
        ledgerDigest: ledger.digest,
        obligationKinds: current,
        observationSnapshot: (0, language_conformance_ledger_js_1.encodeLanguageCoverageObservationSnapshot)(ledger, observedObligationIds),
    };
    return {
        changed: JSON.stringify(regenerated) !== JSON.stringify(document),
        document: regenerated,
        ok: true,
    };
}
