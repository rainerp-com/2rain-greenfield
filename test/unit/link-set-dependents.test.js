"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINK-SET-LATER S2 (docs/design-notes/LINK-SET-LATER.md §4, A2, W5): the
 * structural collector and the closed dependents registry. A reference under a
 * key the registry does not name means no set operation (C9, C10, C20); a link
 * custody or a conversion names is never offered (C23); a link on a type with
 * a customer link is confirmed with the open-link count (A1b).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const link_set_dependents_js_1 = require("../../packages/canonical-model/src/link-set-dependents.js");
const custody_fixture_js_1 = require("../helpers/custody-fixture.js");
const link_set_fixture_js_1 = require("../helpers/link-set-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const measured_entry_fixture_js_1 = require("../helpers/measured-entry-fixture.js");
const normalized = (authored) => JSON.parse(JSON.stringify((0, index_js_1.normalizeApplicationPackage)(authored)));
const authoredOf = (value) => value.authored ?? value;
const fixtures = {
    app: () => normalized(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'))),
    linkSet: () => normalized((0, link_set_fixture_js_1.linkSetAuthored)()),
    custody: () => normalized((0, custody_fixture_js_1.custodyFixture)().authored),
    measured: () => normalized(authoredOf((0, measured_entry_fixture_js_1.measuredFixture)())),
    lineFill: () => normalized(authoredOf((0, line_fill_fixture_js_1.fillFixture)())),
    // FACTS-OF-DATES-1: every rule inside `all`, `any` and `not`.
    nested: () => nestedRules(normalized((0, link_set_fixture_js_1.linkSetAuthored)())),
};
const nestedRules = (definition) => ({
    ...definition,
    formulaRules: definition.formulaRules.map((rule) => ({
        ...rule,
        predicate: {
            kind: 'allPredicate',
            terms: [
                { kind: 'notPredicate', term: rule.predicate },
                { kind: 'anyPredicate', terms: [rule.predicate] },
            ],
        },
    })),
});
const relationsOf = (definition) => definition.relations.map((relation) => relation.relationId);
(0, node_test_1.default)('BATCH-278: one walk finds for every link what a walk of its own finds', () => {
    for (const [name, fixture] of Object.entries(fixtures)) {
        const definition = fixture();
        const pathsOf = (0, link_set_dependents_js_1.linkReferencePaths)(definition);
        const links = relationsOf(definition);
        strict_1.default.ok(links.length > 0, name);
        for (const id of [...links, 'north-star:relation.nobody'])
            strict_1.default.deepEqual(pathsOf(id), (0, link_set_dependents_js_1.collectLinkReferencePaths)(definition, id), `${name}: ${id}`);
    }
});
(0, node_test_1.default)('a rule inside all, any and not leaves a link as free to change, asked either way', () => {
    const plain = fixtures.linkSet();
    const nested = fixtures.nested();
    strict_1.default.notDeepEqual(nested, plain);
    const pathsOf = (0, link_set_dependents_js_1.linkReferencePaths)(nested);
    for (const id of relationsOf(plain))
        strict_1.default.deepEqual((0, link_set_dependents_js_1.classifyLinkDependents)(nested, id, undefined, pathsOf), (0, link_set_dependents_js_1.classifyLinkDependents)(plain, id), id);
});
(0, node_test_1.default)('the Site links are found by value and every reference is classified', () => {
    const definition = fixtures.linkSet();
    const billing = (0, link_set_dependents_js_1.classifyLinkDependents)(definition, link_set_fixture_js_1.billingLink);
    strict_1.default.equal(billing.decision, 'emit', JSON.stringify(billing));
    strict_1.default.ok(billing.references.some((reference) => reference.path === 'formulaRules[].predicate.right.relationIds[]'), 'the validation rule over the billing link is found');
    strict_1.default.ok(billing.references.some((reference) => reference.path === 'operations[].effect.relationId'), 'the set operation itself is found');
    for (const relationId of [link_set_fixture_js_1.parentLink, link_set_fixture_js_1.ownerLink])
        strict_1.default.ok((0, link_set_dependents_js_1.linkSetMayBeEmitted)((0, link_set_dependents_js_1.classifyLinkDependents)(definition, relationId)));
});
(0, node_test_1.default)('a declaration naming the link under a new key blocks emission (C9, C20)', () => {
    const definition = fixtures.linkSet();
    // A future declaration kind the registry has never seen, under a key no
    // list names: the collector finds it by its value alone.
    definition.reminderSchedules = [
        { schemaVersion: 'v6', anchor: { watchedLink: link_set_fixture_js_1.billingLink } },
    ];
    const classification = (0, link_set_dependents_js_1.classifyLinkDependents)(definition, link_set_fixture_js_1.billingLink);
    strict_1.default.ok(classification.references.some((reference) => reference.path === 'reminderSchedules[].anchor.watchedLink' &&
        reference.class === 'unclassified'), 'C9: the reference under a new key was not found or was classified');
    strict_1.default.equal(classification.decision, 'unclassified', 'C9 unlisted dependent: a reference under a new key was classified');
    strict_1.default.equal((0, link_set_dependents_js_1.linkSetMayBeEmitted)(classification), false, 'C20 unlisted dependent: a set operation may be emitted over an unclassified reference');
});
(0, node_test_1.default)('an unclassified reference never emits, and never outranks never (C10)', () => {
    const base = {
        relationId: link_set_fixture_js_1.billingLink,
        references: [],
    };
    strict_1.default.equal((0, link_set_dependents_js_1.linkSetMayBeEmitted)({ ...base, decision: 'unclassified' }), false, 'C10 unlisted dependent: an unclassified link may be emitted');
    strict_1.default.equal((0, link_set_dependents_js_1.linkSetMayBeEmitted)({ ...base, decision: 'never' }), false);
    strict_1.default.equal((0, link_set_dependents_js_1.linkSetMayBeEmitted)({ ...base, decision: 'confirm' }), true);
    const definition = fixtures.linkSet();
    definition.quantityEntries = [{ owner: { relationId: link_set_fixture_js_1.billingLink } }];
    definition.reminderSchedules = [{ watchedLink: link_set_fixture_js_1.billingLink }];
    strict_1.default.equal((0, link_set_dependents_js_1.classifyLinkDependents)(definition, link_set_fixture_js_1.billingLink).decision, 'never');
});
(0, node_test_1.default)('custody and conversion links are never offered (C23, R3)', () => {
    const custody = fixtures.custody();
    const custodyPaths = new Set(Object.entries(link_set_dependents_js_1.LINK_DEPENDENT_REGISTRY)
        .filter(([path]) => path.startsWith('operations[].custody.'))
        .map(([path]) => path));
    let held = 0;
    for (const relationId of relationsOf(custody)) {
        const classification = (0, link_set_dependents_js_1.classifyLinkDependents)(custody, relationId);
        if (classification.references.some((r) => custodyPaths.has(r.path))) {
            held += 1;
            strict_1.default.equal(classification.decision, 'never', `C23 posted value rewritten: ${relationId} named by custody may be set`);
        }
    }
    strict_1.default.ok(held >= 2, 'the custody fixture names its holder and kind links');
    const measured = fixtures.measured();
    let converted = 0;
    for (const relationId of relationsOf(measured)) {
        const classification = (0, link_set_dependents_js_1.classifyLinkDependents)(measured, relationId);
        if (classification.references.some((r) => r.path.startsWith('quantityEntries[].'))) {
            converted += 1;
            strict_1.default.equal(classification.decision, 'never', `C23 posted value rewritten: ${relationId} named by a conversion may be set`);
        }
    }
    strict_1.default.ok(converted >= 1, 'the measured fixture names a conversion link');
});
(0, node_test_1.default)('a generated record keeps its back link system-written; gathering stays unclassified (W5)', () => {
    const definition = fixtures.linkSet();
    definition.documentGenerations = [
        {
            target: {
                kind: 'create',
                entityId: link_set_fixture_js_1.siteId,
                backLinkRelationId: link_set_fixture_js_1.parentLink,
                header: [{ from: link_set_fixture_js_1.ownerLink, to: link_set_fixture_js_1.billingLink }],
            },
        },
    ];
    strict_1.default.equal((0, link_set_dependents_js_1.classifyLinkDependents)(definition, link_set_fixture_js_1.parentLink).decision, 'never', 'W5: a back link the system writes may be set');
    strict_1.default.equal((0, link_set_dependents_js_1.classifyLinkDependents)(definition, link_set_fixture_js_1.ownerLink).decision, 'emit');
    // The gathering target (`bill`, X5) is not in the language yet; whatever key
    // it lands under is unclassified until its lander registers it.
    definition.documentGenerations = [
        { target: { kind: 'bill', gatherFrom: link_set_fixture_js_1.billingLink } },
    ];
    strict_1.default.equal((0, link_set_dependents_js_1.classifyLinkDependents)(definition, link_set_fixture_js_1.billingLink).decision, 'unclassified');
});
(0, node_test_1.default)('every link on a type with a customer link is confirmed, not only the contact (A1b)', () => {
    const definition = fixtures.linkSet();
    definition.customerLinks = [
        { entityId: link_set_fixture_js_1.siteId, contactRelationId: link_set_fixture_js_1.ownerLink },
    ];
    strict_1.default.equal((0, link_set_dependents_js_1.classifyLinkDependents)(definition, link_set_fixture_js_1.ownerLink).decision, 'confirm');
    strict_1.default.equal((0, link_set_dependents_js_1.classifyLinkDependents)(definition, link_set_fixture_js_1.parentLink).decision, 'confirm', 'A1b: an unrelated link on a type with a customer link is not confirmed');
    strict_1.default.equal((0, link_set_dependents_js_1.linkSetOpenLinksSentence)(0), null);
    strict_1.default.equal((0, link_set_dependents_js_1.linkSetOpenLinksSentence)(1), '1 open customer link for this record stops working if you change this. Continue?');
    strict_1.default.match((0, link_set_dependents_js_1.linkSetOpenLinksSentence)(3) ?? '', /^3 open customer links /u);
});
(0, node_test_1.default)('every reference in the repository fixtures is classified (A2)', () => {
    const unclassified = [];
    for (const [name, load] of Object.entries(fixtures)) {
        const definition = load();
        for (const relationId of relationsOf(definition))
            for (const reference of (0, link_set_dependents_js_1.classifyLinkDependents)(definition, relationId)
                .references)
                if (reference.class === 'unclassified')
                    unclassified.push(`${name}: ${reference.path}`);
    }
    strict_1.default.deepEqual([...new Set(unclassified)].sort(), []);
    // The walk is deterministic and ignores the declaration itself.
    const definition = fixtures.linkSet();
    strict_1.default.deepEqual((0, link_set_dependents_js_1.collectLinkReferencePaths)(definition, link_set_fixture_js_1.billingLink), (0, link_set_dependents_js_1.collectLinkReferencePaths)(JSON.parse(JSON.stringify(definition)), link_set_fixture_js_1.billingLink));
    strict_1.default.ok(!(0, link_set_dependents_js_1.collectLinkReferencePaths)(definition, link_set_fixture_js_1.billingLink).includes('relations[].relationId'));
});
/** A definition whose only reference to `relationId` sits at `path`. */
function referencedOnlyAt(path, relationId) {
    const build = (segments) => {
        if (!segments.length)
            return relationId;
        const [head, ...rest] = segments;
        const array = head.endsWith('[]');
        const key = array ? head.slice(0, -2) : head;
        if (!key)
            return [build(rest)];
        const value = build(rest);
        return { [key]: array ? [value] : value };
    };
    const root = build(path
        .replace(/\[\]/gu, '[].')
        .split('.')
        .filter(Boolean)
        .reduce((parts, part) => {
        if (part === '[]')
            parts[parts.length - 1] += '[]';
        else
            parts.push(part);
        return parts;
    }, []));
    return {
        ...root,
        relations: [
            ...(root.relations ?? []),
            { relationId, sourceEntity: { targetId: link_set_fixture_js_1.siteId } },
        ],
    };
}
(0, node_test_1.default)('each never entry alone keeps its link from being offered (S2 review G5, R3, W5)', () => {
    // Pinned here, not read from the registry: a `never` flipped there must
    // still be checked (S2 review G5).
    const nevers = [
        'operations[].custody.event.positionRelationId',
        'operations[].custody.holder.relationId',
        'operations[].custody.kind.relationId',
        'operations[].custody.lot.relationId',
        'operations[].custody.obligor.relationId',
        'operations[].custody.parent.relationId',
        'operations[].custody.position.holderRelationId',
        'operations[].custody.position.kindRelationId',
        'quantityEntries[].conversion.fromRelationId',
        'quantityEntries[].conversion.toRelationId',
        'quantityEntries[].conversion.ownerRelationId',
        'quantityEntries[].owner.relationId',
        'operations[].booking.resourceEligibility.relationId',
        'openItems[].counterpartyRelationId',
        'openItemPostings[].receiptComparison.orderAccountRelationId',
        // BILL-FIRST-1: whom an arrival without an order came from.
        'openItemPostings[].receiptComparison.arrivalAccountRelationId',
        'openItemPostings[].counterRole.recognition.creditsRelationId',
        // SHOP-RESULT-1A: what an issued line or paper is booked for.
        'openItemPostings[].counterRole.dimensionLinks[].lineRelationId',
        'openItemPostings[].counterRole.dimensionLinks[].headerRelationId',
        'openItems[].lines.relationId',
        'openItems[].credits.invoiceRelationId',
        'openItems[].credits.lineRelationId',
        'openItemApplications[].sourceRelationId',
        'openItemApplications[].targetRelationId',
        'operations[].documentPosting.lines.relation',
        'postingRules[].lineRelationId',
        'postingRules[].legs[].dimensionRelationId',
        'documentGenerations[].target.backLinkRelationId',
        'documentGenerations[].target.lines.fromRelationId',
        'documentGenerations[].target.lines.toRelationId',
        // SUPPLIER-CREDIT-1: the line a made line is of, and the goods a credit is for.
        'documentGenerations[].target.lines.backLinkRelationId',
        'openItems[].returned.lineRelationId',
        'openItems[].returned.returnRelationId',
        // MAKE-STOCK-1: the lines the one own line is made on.
        'documentGenerations[].target.ownLine.toRelationId',
        'documentGenerations[].target.perLine.relationId',
        // LINES-MOVE-1: the line tables a move takes from and gives to.
        'documentGenerations[].target.linesRelationId',
        'documentGenerations[].target.along[].relationId',
        'operations[].generationTarget.lines.relation',
        'operations[].opens.links[].relationId',
        'operations[].opens.lines.fromRelationId',
        'operations[].opens.lines.toRelationId',
        'queries[].generationSource.lines.relation',
        'progressLinks[].referenceMatch.headerRelation',
        'progressLinks[].referenceMatch.sourceReference',
        'progressLinks[].referenceMatch.targetReference',
    ].map((path) => [path]);
    strict_1.default.deepEqual(Object.entries(link_set_dependents_js_1.LINK_DEPENDENT_REGISTRY)
        .filter(([, rule]) => rule.class === 'never')
        .map(([path]) => path)
        .sort(), nevers
        .map(([path]) => path)
        .filter((path) => link_set_dependents_js_1.LINK_DEPENDENT_REGISTRY[path]?.class === 'never')
        .sort(), 'a never entry was added: pin it here');
    for (const [path] of nevers) {
        const classification = (0, link_set_dependents_js_1.classifyLinkDependents)(referencedOnlyAt(path, link_set_fixture_js_1.billingLink), link_set_fixture_js_1.billingLink);
        strict_1.default.deepEqual(classification.references.map((reference) => reference.path), [path], `the synthetic definition names the link only at ${path}`);
        strict_1.default.equal(classification.decision, 'never', `G5 posted value rewritten: a link named only at ${path} may be set`);
    }
});
