"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COVERAGE_DIGESTS_VERSION = exports.COVERAGE_DIGESTS_PATH = exports.COVERAGE_DECISIONS_PACKET_DIRECTORY = exports.COVERAGE_DECISIONS_BASE_PATH = void 0;
exports.coverageDecisionPaths = coverageDecisionPaths;
exports.composeCoverageDecisions = composeCoverageDecisions;
exports.applyCoverageDigests = applyCoverageDigests;
exports.extractCoverageDigests = extractCoverageDigests;
exports.deriveCoverageDecisions = deriveCoverageDecisions;
exports.readReviewedCoverageDecisions = readReviewedCoverageDecisions;
exports.readCoverageDigests = readCoverageDigests;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const language_coverage_regenerate_js_1 = require("./language-coverage-regenerate.js");
/**
 * HOT-FILES-1: the language-coverage decision record in three parts, so two
 * packets that each touch coverage never edit the same file.
 *
 * 1. `coverage-decisions.json` -- the reviewed base: the three decisions'
 *    names, categories, rationale and revisit conditions, the
 *    accepted-but-unhonored inventory and the reviewed obligation kinds. It
 *    carries no digest.
 * 2. `decisions/<packet>.json` -- one small file per packet: the sentence it
 *    adds to a decision's rationale, the obligation kinds it reviewed, and any
 *    accepted-but-unhonored ids it adds. The loader appends them to the base
 *    in file-name order.
 * 3. `coverage-digests.json` -- the generated part (ledger digest, observation
 *    snapshot, each decision's set digests and identity). In build mode
 *    (`languageCoverageDigestRegeneration`) nothing is committed: preflight and
 *    check:language-coverage derive it from the ledger every run, exactly as
 *    BUILD-MODE-1's regeneration rewrote it before. In strict mode the file is
 *    required, and a stale digest or identity is refused as before.
 *
 * A new obligation KIND still fails in both modes until a reviewed list (the
 * base or a packet file) names it.
 */
exports.COVERAGE_DECISIONS_BASE_PATH = 'test/fixtures/g2/language-conformance/coverage-decisions.json';
exports.COVERAGE_DECISIONS_PACKET_DIRECTORY = 'test/fixtures/g2/language-conformance/decisions';
exports.COVERAGE_DIGESTS_PATH = 'test/fixtures/g2/language-conformance/coverage-digests.json';
exports.COVERAGE_DIGESTS_VERSION = 'northstar.language-coverage-digests/v1';
const CATEGORIES = [
    'observedRelationScope',
    'observedOutsideRelationScope',
    'unobserved',
];
function coverageDecisionPaths(env = process.env) {
    return {
        base: env.PREFLIGHT_DECISIONS_PATH ?? exports.COVERAGE_DECISIONS_BASE_PATH,
        digests: env.PREFLIGHT_DIGESTS_PATH ?? exports.COVERAGE_DIGESTS_PATH,
        packets: env.PREFLIGHT_DECISIONS_DIRECTORY ?? exports.COVERAGE_DECISIONS_PACKET_DIRECTORY,
    };
}
/** Pure: the base with every packet file appended, in the order given. */
function composeCoverageDecisions(base, packets) {
    const kinds = new Set(base.obligationKinds);
    const accepted = [...base.acceptedButUnhonoredObligationIds];
    const additions = new Map();
    for (const packet of packets) {
        for (const kind of packet.obligationKinds ?? [])
            kinds.add(kind);
        accepted.push(...(packet.acceptedButUnhonoredObligationIds ?? []));
        for (const category of CATEGORIES) {
            const sentence = packet.rationale?.[category];
            if (sentence !== undefined) {
                additions.set(category, [...(additions.get(category) ?? []), sentence]);
            }
        }
    }
    return {
        ...base,
        acceptedButUnhonoredObligationIds: accepted,
        decisions: base.decisions.map((decision) => ({
            ...decision,
            rationale: [
                decision.rationale,
                ...(additions.get(decision.category) ?? []),
            ].join(' '),
        })),
        obligationKinds: [...kinds].sort(),
    };
}
/** Pure: the full evaluator document, its generated part taken from `digests`. */
function applyCoverageDigests(reviewed, digests) {
    return {
        acceptedButUnhonoredObligationIds: reviewed.acceptedButUnhonoredObligationIds,
        decisions: reviewed.decisions.map((decision) => {
            const generated = digests.decisions[decision.decisionName];
            if (generated === undefined) {
                throw new Error(`LANGUAGE_COVERAGE_DIGESTS_MISSING_DECISION: ${decision.decisionName} has no entry in the digests`);
            }
            return {
                acceptedButUnhonoredSetDigest: generated.acceptedButUnhonoredSetDigest,
                category: decision.category,
                decisionId: generated.decisionId,
                ledgerDigest: generated.ledgerDigest,
                obligationSetDigest: generated.obligationSetDigest,
                rationale: decision.rationale,
                revisitCondition: decision.revisitCondition,
            };
        }),
        ledgerDigest: digests.ledgerDigest,
        obligationKinds: reviewed.obligationKinds,
        observationSnapshot: digests.observationSnapshot,
        version: reviewed.version,
    };
}
/** Pure: the generated part of a full document. */
function extractCoverageDigests(document) {
    return {
        decisions: Object.fromEntries(document.decisions.map((decision) => [
            decision.decisionId.slice(0, decision.decisionId.lastIndexOf('@')),
            {
                acceptedButUnhonoredSetDigest: decision.acceptedButUnhonoredSetDigest,
                decisionId: decision.decisionId,
                ledgerDigest: decision.ledgerDigest,
                obligationSetDigest: decision.obligationSetDigest,
            },
        ])),
        ledgerDigest: document.ledgerDigest,
        observationSnapshot: document.observationSnapshot,
        version: exports.COVERAGE_DIGESTS_VERSION,
    };
}
/**
 * Pure: the document with every digest derived from the ledger and the
 * observed set (BUILD-MODE-1's regeneration; refuses a new obligation kind).
 */
function deriveCoverageDecisions(reviewed, ledger, observed) {
    const placeholder = {
        acceptedButUnhonoredObligationIds: reviewed.acceptedButUnhonoredObligationIds,
        decisions: reviewed.decisions.map((decision) => ({
            acceptedButUnhonoredSetDigest: '',
            category: decision.category,
            decisionId: `${decision.decisionName}@pending`,
            ledgerDigest: '',
            obligationSetDigest: '',
            rationale: decision.rationale,
            revisitCondition: decision.revisitCondition,
        })),
        ledgerDigest: '',
        obligationKinds: reviewed.obligationKinds,
        observationSnapshot: {},
        version: reviewed.version,
    };
    return (0, language_coverage_regenerate_js_1.regenerateCoverageDecisions)(placeholder, ledger, observed);
}
function readReviewedCoverageDecisions(root, paths = coverageDecisionPaths()) {
    const base = validateBase(readJson((0, node_path_1.resolve)(root, paths.base)), paths.base);
    const packets = (0, node_fs_1.globSync)('*.json', { cwd: (0, node_path_1.resolve)(root, paths.packets) })
        .sort()
        .map((file) => validatePacket(readJson((0, node_path_1.resolve)(root, paths.packets, file)), `${paths.packets}/${file}`));
    return composeCoverageDecisions(base, packets);
}
function readCoverageDigests(root, paths = coverageDecisionPaths()) {
    const path = (0, node_path_1.resolve)(root, paths.digests);
    if (!(0, node_fs_1.existsSync)(path))
        return undefined;
    const value = readJson(path);
    if (value.version !== exports.COVERAGE_DIGESTS_VERSION) {
        throw new Error(`LANGUAGE_COVERAGE_DIGESTS_VERSION_INVALID: ${paths.digests} is ${String(value.version)}`);
    }
    return value;
}
function validateBase(value, source) {
    for (const generated of ['ledgerDigest', 'observationSnapshot']) {
        if (Object.hasOwn(value, generated)) {
            throw new Error(`LANGUAGE_COVERAGE_BASE_CARRIES_DIGEST: ${source} has ${generated}; digests live in ${exports.COVERAGE_DIGESTS_PATH} (strict mode) or are derived (build mode)`);
        }
    }
    const decisions = value.decisions;
    if (!Array.isArray(decisions) ||
        decisions.length !== CATEGORIES.length ||
        !decisions.every((decision) => isRecord(decision) &&
            Object.keys(decision).sort().join() ===
                'category,decisionName,rationale,revisitCondition' &&
            CATEGORIES.includes(decision.category) &&
            typeof decision.decisionName === 'string' &&
            typeof decision.rationale === 'string' &&
            typeof decision.revisitCondition === 'string') ||
        new Set(decisions.map((decision) => decision.category)).size !== CATEGORIES.length) {
        throw new Error(`LANGUAGE_COVERAGE_BASE_INVALID: ${source} must hold one decision per category, each exactly {category, decisionName, rationale, revisitCondition}`);
    }
    requireStrings(value.acceptedButUnhonoredObligationIds, `${source}#acceptedButUnhonoredObligationIds`);
    requireStrings(value.obligationKinds, `${source}#obligationKinds`);
    if (typeof value.version !== 'string') {
        throw new Error(`LANGUAGE_COVERAGE_BASE_INVALID: ${source} has no version`);
    }
    return value;
}
function validatePacket(value, source) {
    const name = (0, node_path_1.basename)(source, '.json');
    const allowed = new Set([
        'acceptedButUnhonoredObligationIds',
        'obligationKinds',
        'packet',
        'rationale',
    ]);
    const unknown = Object.keys(value).filter((key) => !allowed.has(key));
    if (unknown.length > 0 || value.packet !== name) {
        throw new Error(`LANGUAGE_COVERAGE_PACKET_DECISION_INVALID: ${source} must be {packet: "${name}", rationale?, obligationKinds?, acceptedButUnhonoredObligationIds?}${unknown.length ? `; unknown ${unknown.join(', ')}` : ''}`);
    }
    if (value.rationale !== undefined) {
        if (!isRecord(value.rationale)) {
            throw new Error(`LANGUAGE_COVERAGE_PACKET_DECISION_INVALID: ${source}#rationale is not an object`);
        }
        for (const [category, sentence] of Object.entries(value.rationale)) {
            if (!CATEGORIES.includes(category) ||
                typeof sentence !== 'string' ||
                sentence.trim() === '') {
                throw new Error(`LANGUAGE_COVERAGE_PACKET_DECISION_INVALID: ${source}#rationale.${category} must be a non-empty sentence for one of ${CATEGORIES.join(', ')}`);
            }
        }
    }
    if (value.obligationKinds !== undefined) {
        requireStrings(value.obligationKinds, `${source}#obligationKinds`);
    }
    if (value.acceptedButUnhonoredObligationIds !== undefined) {
        requireStrings(value.acceptedButUnhonoredObligationIds, `${source}#acceptedButUnhonoredObligationIds`);
    }
    return value;
}
function requireStrings(value, source) {
    if (!Array.isArray(value) ||
        !value.every((entry) => typeof entry === 'string')) {
        throw new Error(`LANGUAGE_COVERAGE_INVALID_STRING_ARRAY: ${source}`);
    }
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function readJson(path) {
    const value = JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
    if (!isRecord(value)) {
        throw new Error(`LANGUAGE_COVERAGE_INVALID_JSON_OBJECT: ${path}`);
    }
    return value;
}
