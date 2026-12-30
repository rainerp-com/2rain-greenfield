"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const holds_js_1 = require("../../packages/domain/src/inventory/holds.js");
const without_inventory_valuation_js_1 = require("../helpers/without-inventory-valuation.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const surface_workspace_js_1 = require("../../packages/canonical-model/src/surface-workspace.js");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const drop_dangling_read_models_js_1 = require("../helpers/drop-dangling-read-models.js");
const canonical_model_1 = require("@north-star/canonical-model");
const index_js_1 = require("../../packages/dev-tooling/src/surface-grammar-conformance/index.js");
const surface_runtime_seam_js_1 = require("../../packages/dev-tooling/src/surface-runtime-seam.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/domain/src/index.js");
const index_js_4 = require("../../packages/domain/src/bookkeeping/index.js");
const index_js_5 = require("../../packages/domain/src/inventory/index.js");
const index_js_6 = require("../../packages/domain/src/integrations/index.js");
const surface_grammar_conformance_baseline_js_1 = require("./surface-grammar-conformance.baseline.js");
const compiled_js_1 = require("../fixtures/g2/surface-grammar/compiled.js");
const definitions_js_1 = require("../fixtures/g2/surface-grammar/definitions.js");
const architecture_fixture_js_1 = require("../helpers/architecture-fixture.js");
const seamPaths = [
    '.agents/skills/ux-grammar/SKILL.md',
    'apps/web/src/app-server.ts',
    'apps/web/src/component-registry.ts',
    'apps/web/src/surface-runtime.ts',
];
// Books acts on Inventory's legal-entity record, so, like Purchasing and
// Sales, it is measured in the composed release.
const bookkeepingStandaloneIdentity = () => (0, index_js_4.bookkeepingModuleDefinition)(index_js_4.BOOKKEEPING_NAMESPACE, {
    entityId: 'northstar.app:entity.legal_entity',
    getQueryId: 'northstar.app:query.legal_entity_get',
});
const productModuleDefinitions = [
    { create: index_js_3.catalogModuleDefinition, sourceDirectory: 'catalog' },
    { create: index_js_5.inventoryModuleDefinition, sourceDirectory: 'inventory' },
    { create: index_js_3.locationModuleDefinition, sourceDirectory: 'location' },
    { create: index_js_3.partyModuleDefinition, sourceDirectory: 'party' },
    { create: index_js_3.platformModuleDefinition, sourceDirectory: 'platform' },
    { create: bookkeepingStandaloneIdentity, sourceDirectory: 'bookkeeping' },
    {
        create: () => (0, index_js_6.integrationHubModuleDefinition)(index_js_6.INTEGRATION_HUB_NAMESPACE),
        sourceDirectory: 'integrations',
    },
];
(0, node_test_1.default)('compiled production modules match the reviewed surface-grammar debt baseline', () => {
    strict_1.default.deepEqual(discoveredDomainModuleDirectories(), surface_grammar_conformance_baseline_js_1.PRODUCT_SURFACE_GRAMMAR_BASELINE.map((entry) => entry.sourceDirectory).toSorted());
    const result = (0, index_js_1.checkProductSurfaceGrammarRatchet)(compileProductSurfaceGrammarObservations(), surface_grammar_conformance_baseline_js_1.PRODUCT_SURFACE_GRAMMAR_BASELINE);
    console.log((0, index_js_1.formatProductSurfaceGrammarRatchet)(result));
    strict_1.default.equal(result.modulesRead, 7);
    strict_1.default.deepEqual(result.observations.map((observation) => ({
        moduleId: observation.moduleId,
        packageId: observation.packageId,
        sourceDirectory: observation.sourceDirectory,
        violationCount: observation.observedViolationCount,
    })), surface_grammar_conformance_baseline_js_1.PRODUCT_SURFACE_GRAMMAR_BASELINE);
    strict_1.default.deepEqual(result.violations, []);
});
(0, node_test_1.default)('product ratchet red: substituting the conformant synthetic fixture cannot satisfy product identity', () => {
    const observations = compileProductSurfaceGrammarObservations();
    const authoredFixture = (0, definitions_js_1.authoredSurfaceGrammarFixture)();
    const fixtureIdentity = definitionIdentity(authoredFixture);
    const fixtureObservation = {
        ...fixtureIdentity,
        result: (0, index_js_1.checkSurfaceGrammarConformance)((0, compiled_js_1.compiledSurfaceGrammarSurfaces)((0, compiled_js_1.compileSurfaceGrammarFixture)())),
        // Even relabelling the input as Catalog cannot hide the package/module IDs.
        sourceDirectory: 'catalog',
    };
    const substituted = observations.map((observation) => observation.sourceDirectory === 'catalog'
        ? fixtureObservation
        : observation);
    const result = (0, index_js_1.checkProductSurfaceGrammarRatchet)(substituted, surface_grammar_conformance_baseline_js_1.PRODUCT_SURFACE_GRAMMAR_BASELINE);
    strict_1.default.ok(result.violations.some((violation) => violation.ruleId === 'SGR002_PRODUCT_MODULE_SET' &&
        violation.subjectId === fixtureIdentity.packageId));
});
(0, node_test_1.default)('product ratchet red: an increase in a real compiled module count fails', () => {
    const observations = compileProductSurfaceGrammarObservations();
    const catalog = observations[0];
    const baselineCount = baselineViolationCount(catalog.packageId);
    observations[0] = {
        ...catalog,
        result: {
            ...catalog.result,
            violations: violationsAtCount(catalog, baselineCount + 1),
        },
    };
    const result = (0, index_js_1.checkProductSurfaceGrammarRatchet)(observations, surface_grammar_conformance_baseline_js_1.PRODUCT_SURFACE_GRAMMAR_BASELINE);
    strict_1.default.deepEqual(ratchetRuleIds(result), ['SGR003_VIOLATION_INCREASE']);
});
(0, node_test_1.default)('product ratchet red: an unrecorded decrease in a real compiled module count fails', () => {
    const observations = compileProductSurfaceGrammarObservations();
    const catalog = observations[0];
    const baselineCount = baselineViolationCount(catalog.packageId);
    observations[0] = {
        ...catalog,
        result: {
            ...catalog.result,
            violations: violationsAtCount(catalog, baselineCount - 1),
        },
    };
    const result = (0, index_js_1.checkProductSurfaceGrammarRatchet)(observations, surface_grammar_conformance_baseline_js_1.PRODUCT_SURFACE_GRAMMAR_BASELINE);
    strict_1.default.deepEqual(ratchetRuleIds(result), ['SGR004_UNRECORDED_DECREASE']);
});
(0, node_test_1.default)('product ratchet red: zero compiled modules reports the observed zero', () => {
    const result = (0, index_js_1.checkProductSurfaceGrammarRatchet)([], surface_grammar_conformance_baseline_js_1.PRODUCT_SURFACE_GRAMMAR_BASELINE);
    strict_1.default.equal(result.modulesRead, 0);
    strict_1.default.ok(ratchetRuleIds(result).includes('SGR001_NO_PRODUCT_MODULES'));
    strict_1.default.match((0, index_js_1.formatProductSurfaceGrammarRatchet)(result), /^product surface grammar ratchet: FAIL \(0 compiled product modules read;/);
});
(0, node_test_1.default)('compiler-produced fixtures cover all five archetypes, required slots, focus order, roles, and compact projection', () => {
    const compiled = (0, compiled_js_1.compileSurfaceGrammarFixture)();
    const surfaces = (0, compiled_js_1.compiledSurfaceGrammarSurfaces)(compiled);
    const compact = (0, index_js_1.projectCompactSurfaces)(surfaces);
    const result = (0, index_js_1.checkSurfaceGrammarConformance)(surfaces, null, compact);
    strict_1.default.equal(result.surfacesRead, 5);
    strict_1.default.equal(result.compactSurfacesRead, 5);
    strict_1.default.deepEqual(result.violations, []);
    strict_1.default.equal((0, index_js_1.formatSurfaceGrammarResult)('surface grammar', result), 'surface grammar: PASS (5 active surfaces read; 5 compact surfaces read)');
    strict_1.default.deepEqual(compact, (0, index_js_1.projectCompactSurfaces)(surfaces));
    strict_1.default.ok(surfaces.every((surface) => surface.slots.every((slot) => slot.contentReferenceId === definitions_js_1.SURFACE_GRAMMAR_FIXTURE_IDS.componentId)));
});
(0, node_test_1.default)('STOCK-COUNTS: the reader floor follows the workflow without editor defaults', () => {
    const withoutLineDefaults = (0, without_line_numbers_js_1.withoutNumberInputs)(composedApplicationWithInventory());
    for (const { documentEditor } of withoutLineDefaults.surfaces) {
        if (documentEditor)
            delete documentEditor.lineCreateValues;
    }
    strict_1.default.equal(compiledSurfaceManifest(compileDefinition(withoutLineDefaults))
        .requiredRuntimeCapability.minimumVersion, surface_workspace_js_1.LINE_CREATE_VALUES_SURFACE_FLOOR, 'the stock count workflow requires the reader even without editor line defaults');
});
(0, node_test_1.default)('compiled navigation stays flat within budget and groups mounted modules beyond it', () => {
    const flatManifest = compiledSurfaceManifest(compileDefinition(composedApplicationBelowNavigationBudget()));
    const flatCompact = (0, index_js_1.projectCompactSurfaces)(flatManifest.surfaces, flatManifest.navigation);
    // Party, Catalog and Location; SALES-PARITY adds Party's ship-to address
    // book, contextual to the Party list, and Catalog's tax codes (list,
    // detail, form each); CATALOG-EXTRAS an item's aliases, contextual to the
    // Items List (list, detail, form). SALES-EXTRAS' price lists are left out
    // here (INTEGRATION, below).
    // The contextual field preview shares the Location read, with no new navigation entry.
    strict_1.default.equal(flatManifest.surfaces.length, 22);
    const preview = 'northstar.app:surface.location_detail_preview';
    strict_1.default.deepEqual(flatManifest.surfaces
        .filter((s) => s.archetype === 'builder')
        .map((s) => s.surfaceId), [preview]);
    strict_1.default.ok(!flatCompact.navigationEntryIds.includes(preview));
    strict_1.default.equal(flatManifest.navigation, null);
    strict_1.default.equal(flatManifest.payloadSchemaVersion, index_js_2.COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION);
    // 1 -> 3 BY `profile-v2-adoption`, and this is a real compatibility move
    // rather than a re-derived digest. The floor is
    // `emitsFieldKinds ? 3 : navigation ? 2 : 1` (`projections.ts`), so adopting
    // v2 raises it on EVERY manifest, flat or grouped -- 3 outranks the grouping
    // bump of 2, which is why a flat manifest now reads 3 rather than 1.
    //
    // The field-kind packet allocated 3 deliberately, in preference to arguing
    // that a reader dropping `fields` degrades safely: that argument is a claim
    // about browser submission behaviour and two attempts to gate it failed.
    //
    // WHAT THIS PACKET DID NOT DO, stated because a reader will assume otherwise:
    // nothing enforces this floor. The only comparison of `minimumVersion`
    // anywhere is `compiler.ts`'s dependency validity check (safe integer, >= 1);
    // the provider persists the value and the web reader passes it through, and
    // no consumer refuses a manifest whose floor exceeds what it supports. So the
    // number is currently a declaration, not a gate. Filed, not fixed -- see
    // `current-plan.md`, `runtime-capability-floor-unenforced`. This flat
    // fixture keeps Party, whose customer workspace (SALES-PARITY) offers a
    // salesperson Task input with declared eligibility, which requires 11,
    // Catalog, whose item form chooses the preferred location from the
    // location list (a Record form reference, REPLENISHMENT), which requires 17,
    // Location, whose form leaves the inventory status to its page's "Change
    // status" (a Record form's omitted fields, LOCATIONS), which requires 19,
    // and whose Items List also searches the items' aliases (CATALOG-EXTRAS),
    // which requires 20.
    strict_1.default.equal(flatManifest.requiredRuntimeCapability.minimumVersion, 20);
    // SALES-PARITY: Catalog's tax codes are a fifth setup List, still flat.
    strict_1.default.equal(flatCompact.navigationEntryIds.length, 5);
    strict_1.default.deepEqual(navigationRuleIds((0, index_js_1.checkSurfaceGrammarConformance)(flatManifest.surfaces, flatManifest.navigation, flatCompact)), []);
    const groupedManifest = compiledSurfaceManifest(compileDefinition(composedApplicationWithInventory()));
    const grouped = groupedManifest.navigation;
    strict_1.default.ok(grouped);
    const compact = (0, index_js_1.projectCompactSurfaces)(groupedManifest.surfaces, grouped);
    // BUILT-IN-OUT-1: the shared lists, stock and the books; 123 before.
    // The same one contextual preview is present in the full application.
    strict_1.default.equal(groupedManifest.surfaces.length, 69);
    strict_1.default.deepEqual(groupedManifest.surfaces
        .filter((s) => s.archetype === 'builder')
        .map((s) => s.surfaceId), [preview]);
    strict_1.default.ok(!compact.navigationEntryIds.includes(preview));
    strict_1.default.equal(groupedManifest.payloadSchemaVersion, index_js_2.COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION);
    // 2 -> 3 BY `profile-v2-adoption`. The grouped arm read 2 because
    // `navigation` bumped it; field kinds outrank that, so both arms now read 3
    // and the flat/grouped DISTINCTION in this floor is no longer observable.
    //
    // That loss is worth naming rather than absorbing: the pair of assertions used
    // to discriminate 1-vs-2 and now discriminates nothing, so a regression that
    // stopped bumping for `navigation` would keep both green. The grouping
    // behaviour itself is still gated -- by `payloadSchemaVersion` immediately
    // above and by `navigationSurfaceIds` immediately below -- so no property is
    // left unguarded, but this particular assertion is now weaker than it reads.
    // The newest thing a shipped page asks of the reader decides; the pages of
    // the built-in orders asked for more, and went (BUILT-IN-OUT-1).
    strict_1.default.equal(groupedManifest.requiredRuntimeCapability.minimumVersion, 35);
    // Workspace owners and setup lists are in navigation; contextual document,
    // fulfillment, line and lookup surfaces remain reachable in their documents
    // and by record/deep link.
    strict_1.default.equal(navigationSurfaceIds(grouped.entries).length, 18);
    // Few enough modules now that none needs the overflow entry.
    strict_1.default.deepEqual(grouped.entries.map((entry) => entry.label), ['Stock', 'Contacts', 'Catalog', 'Locations', 'Books']);
    strict_1.default.deepEqual(compact.navigationEntryIds, [
        'northstar.app:module.inventory',
        'northstar.app:module.party',
        'northstar.app:module.catalog',
        'northstar.app:module.location',
        'northstar.app:module.bookkeeping_books',
    ]);
    strict_1.default.deepEqual(navigationRuleIds((0, index_js_1.checkSurfaceGrammarConformance)(groupedManifest.surfaces, grouped, compact)), []);
    const inventory = grouped.entries.find((entry) => entry.navigationId === 'northstar.app:module.inventory');
    strict_1.default.ok(inventory);
    // LOOK-1 round 2: Inventory value is listed with Stock and Companies with
    // Contacts, each by its declared navigation module.
    strict_1.default.deepEqual(navigationSurfaceIds([inventory]), [
        'northstar.app:surface.inventory_movement_list',
        'northstar.app:surface.inventory_period_lock_list',
        'northstar.app:surface.inventory_today',
        'northstar.app:surface.inventory_transaction_list',
        'northstar.app:surface.inventory_value_list',
        'northstar.app:surface.inventory_warehouse',
        'northstar.app:surface.item_buying_list',
        'northstar.app:surface.item_stock_list',
        'northstar.app:surface.posted_stock_balance_list',
        'northstar.app:surface.stock_count_list',
    ]);
    const contacts = grouped.entries.find((entry) => entry.navigationId === 'northstar.app:module.party');
    strict_1.default.ok(contacts);
    strict_1.default.deepEqual(navigationSurfaceIds([contacts]), [
        'northstar.app:surface.legal_entity_list',
        'northstar.app:surface.party_list',
        'northstar.app:surface.party_role_list',
    ]);
    const overflowManifest = compiledSurfaceManifest(compileDefinition(sixModuleNavigationDefinition()));
    const overflow = overflowManifest.navigation;
    strict_1.default.ok(overflow);
    strict_1.default.equal(overflowManifest.payloadSchemaVersion, index_js_2.GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION);
    // 2 -> 3 BY `profile-v2-adoption`, the third and last site. All three arms of
    // this test -- flat, grouped, overflow -- now read 3, for the reason recorded
    // at the flat arm above.
    strict_1.default.equal(overflowManifest.requiredRuntimeCapability.minimumVersion, 3);
    strict_1.default.equal(navigationSurfaceIds(overflow.entries).length, 6);
    strict_1.default.deepEqual(overflow.entries.map((entry) => entry.label), ['Module 1', 'Module 2', 'Module 3', 'Module 4', 'More']);
    strict_1.default.deepEqual(navigationRuleIds((0, index_js_1.checkSurfaceGrammarConformance)(overflowManifest.surfaces, overflow, (0, index_js_1.projectCompactSurfaces)(overflowManifest.surfaces, overflow))), []);
});
(0, node_test_1.default)('compiled navigation reachability reds reject missing, duplicate, and compact-omitted entries', () => {
    const manifest = compiledSurfaceManifest(compileDefinition(composedApplicationWithInventory()));
    const navigation = manifest.navigation;
    strict_1.default.ok(navigation);
    strict_1.default.deepEqual(navigationRuleIds((0, index_js_1.checkSurfaceGrammarConformance)(manifest.surfaces, null)), ['SG007_DESKTOP_NAVIGATION_BUDGET', 'SG008_COMPACT_NAVIGATION_BUDGET']);
    const missingLeaf = {
        ...navigation,
        entries: navigation.entries.map((entry) => entry.navigationId === 'northstar.app:module.inventory'
            ? { ...entry, children: entry.children.slice(1) }
            : entry),
    };
    strict_1.default.deepEqual(navigationRuleIds((0, index_js_1.checkSurfaceGrammarConformance)(manifest.surfaces, missingLeaf)), ['SG012_NAVIGATION_REACHABILITY']);
    const duplicateLeaf = {
        ...navigation,
        entries: navigation.entries.map((entry) => entry.navigationId === 'northstar.app:module.inventory' &&
            entry.children[0]
            ? { ...entry, children: [...entry.children, entry.children[0]] }
            : entry),
    };
    strict_1.default.deepEqual(navigationRuleIds((0, index_js_1.checkSurfaceGrammarConformance)(manifest.surfaces, duplicateLeaf)), ['SG012_NAVIGATION_REACHABILITY']);
    const compact = (0, index_js_1.projectCompactSurfaces)(manifest.surfaces, navigation);
    strict_1.default.deepEqual(navigationRuleIds((0, index_js_1.checkSurfaceGrammarConformance)(manifest.surfaces, navigation, {
        ...compact,
        navigationEntryIds: compact.navigationEntryIds.slice(1),
    })), ['SG012_NAVIGATION_REACHABILITY']);
});
(0, node_test_1.default)('compiler vocabulary red: unknown archetype is rejected', () => {
    const codes = compilationDiagnosticCodes((surfaces) => {
        surfaces[0].archetype = 'dashboard';
    });
    strict_1.default.deepEqual(codes, ['CANON_SURFACE_ARCHETYPE_UNSUPPORTED']);
});
(0, node_test_1.default)('compiler vocabulary red: unknown slot is rejected', () => {
    const codes = compilationDiagnosticCodes((surfaces) => {
        surfaceFor(surfaces, 'home').slots[0].slot = 'hero';
    });
    strict_1.default.deepEqual(codes, ['CANON_SURFACE_SLOT_UNSUPPORTED']);
});
(0, node_test_1.default)('compiler vocabulary red: duplicate named slot is rejected', () => {
    const codes = compilationDiagnosticCodes((surfaces) => {
        const surface = surfaceFor(surfaces, 'list');
        const duplicate = structuredClone(surface.slots[0]);
        duplicate.orderKey = 999;
        duplicate.slotId = 'northstar.shell:slot.grammar_duplicate_title';
        surface.slots.push(duplicate);
    });
    strict_1.default.deepEqual(codes, ['CANON_SURFACE_SLOT_DUPLICATE']);
});
(0, node_test_1.default)('compiler vocabulary red: non-role status token is rejected', () => {
    const codes = compilationDiagnosticCodes((surfaces) => {
        surfaceFor(surfaces, 'task').statusRoles = ['warning'];
    });
    strict_1.default.deepEqual(codes, ['CANON_SURFACE_STATUS_ROLE_UNSUPPORTED']);
});
(0, node_test_1.default)('required-slot red: a compiler-valid incomplete anatomy fails conformance', () => {
    const surfaces = (0, compiled_js_1.compiledSurfaceGrammarSurfaces)((0, compiled_js_1.compileSurfaceGrammarFixture)({
        omitSlot: { archetype: 'record', slot: 'activity' },
    }));
    strict_1.default.deepEqual(ruleIds((0, index_js_1.checkSurfaceGrammarConformance)(surfaces)), [
        'SG003_REQUIRED_SLOT',
        'SG009_COMPACT_SLOT',
    ]);
});
(0, node_test_1.default)('focus-order red: equal adjacent order keys fail conformance', () => {
    const surfaces = mutableCompiledSurfaces();
    const list = surfaceFor(surfaces, 'list');
    list.slots[1].orderKey = list.slots[0].orderKey;
    strict_1.default.deepEqual(ruleIds((0, index_js_1.checkSurfaceGrammarConformance)(surfaces)), [
        'SG005_FOCUS_ORDER',
    ]);
});
(0, node_test_1.default)('compact navigation budget red: a sixth navigation item fails the five-item budget', () => {
    const surfaces = addClonedSurfaces(mutableCompiledSurfaces(), 4);
    strict_1.default.deepEqual(ruleIds((0, index_js_1.checkSurfaceGrammarConformance)(surfaces)), [
        'SG008_COMPACT_NAVIGATION_BUDGET',
    ]);
});
(0, node_test_1.default)('desktop navigation budget red: an eighth navigation item fails the seven-item budget', () => {
    const surfaces = addClonedSurfaces(mutableCompiledSurfaces(), 6);
    const projected = (0, index_js_1.projectCompactSurfaces)(surfaces);
    const compact = {
        navigationEntryIds: projected.navigationEntryIds.slice(0, 5),
        surfaces: projected.surfaces,
    };
    strict_1.default.deepEqual(ruleIds((0, index_js_1.checkSurfaceGrammarConformance)(surfaces, null, compact)), ['SG007_DESKTOP_NAVIGATION_BUDGET', 'SG012_NAVIGATION_REACHABILITY']);
});
(0, node_test_1.default)('compact projection red: omitting a required mobile slot fails the projection gate', () => {
    const surfaces = (0, compiled_js_1.compiledSurfaceGrammarSurfaces)();
    const projected = (0, index_js_1.projectCompactSurfaces)(surfaces);
    const compact = {
        navigationEntryIds: [...projected.navigationEntryIds],
        surfaces: projected.surfaces.map((surface) => ({
            slots: [...surface.slots],
            surfaceId: surface.surfaceId,
        })),
    };
    const list = compact.surfaces.find((surface) => surface.surfaceId === definitions_js_1.SURFACE_GRAMMAR_FIXTURE_IDS.surfaceIds.list);
    strict_1.default.ok(list);
    list.slots = list.slots.filter((slot) => slot !== 'bulkActions');
    strict_1.default.deepEqual(ruleIds((0, index_js_1.checkSurfaceGrammarConformance)(surfaces, null, compact)), ['SG009_COMPACT_SLOT']);
});
(0, node_test_1.default)('zero-input red reports that zero active and compact surfaces were read', () => {
    const result = (0, index_js_1.checkSurfaceGrammarConformance)([]);
    strict_1.default.equal(result.surfacesRead, 0);
    strict_1.default.equal(result.compactSurfacesRead, 0);
    strict_1.default.ok(ruleIds(result).includes('SG001_NO_SURFACES'));
    strict_1.default.match((0, index_js_1.formatSurfaceGrammarResult)('surface grammar', result), /^surface grammar: FAIL \(0 active surfaces read; 0 compact surfaces read;/);
});
(0, node_test_1.default)('closed status token contrast pairs and a 44px target pass the automated floor', () => {
    // ADR-0035 §4, both themes. These are the shipped token values, read back out
    // of `apps/web/src/design-tokens.ts` rather than copied, so a token edited
    // below its floor fails here and not only in the browser suite — which is the
    // computed-from-token-values check ADR-0035's Consequences section requires.
    const light = shippedStatusRoleColors('light');
    const dark = shippedStatusRoleColors('dark');
    strict_1.default.deepEqual(light.map((pair) => pair.subjectId), ['success', 'attention', 'blocked', 'inProgress']);
    strict_1.default.deepEqual(dark.map((pair) => pair.subjectId), ['success', 'attention', 'blocked', 'inProgress']);
    const result = (0, index_js_1.checkSurfaceAccessibility)([...light, ...dark], [{ height: 44, subjectId: 'minimum-target', width: 44 }]);
    strict_1.default.equal(result.contrastPairsRead, 8);
    strict_1.default.equal(result.targetsRead, 1);
    strict_1.default.deepEqual(result.violations, []);
});
(0, node_test_1.default)('token red: a shipped status token moved below its floor is observed', () => {
    const light = shippedStatusRoleColors('light');
    const success = light.find((pair) => pair.subjectId === 'success');
    strict_1.default.ok(success);
    // ADR-0035 §2 measured `#89CFF0` at 1.71:1 on white and forbids it carrying
    // text. Putting the brand on a status ground is that forbidden move.
    const result = (0, index_js_1.checkSurfaceAccessibility)(light.map((pair) => pair.subjectId === 'success' ? { ...pair, foreground: '#89CFF0' } : pair), [{ height: 44, subjectId: 'minimum-target', width: 44 }]);
    strict_1.default.equal(result.contrastPairsRead, 4);
    strict_1.default.deepEqual(ruleIds(result), ['SG010_CONTRAST']);
});
(0, node_test_1.default)('token red: an empty token block reports that zero status pairs were read', () => {
    const result = (0, index_js_1.checkSurfaceAccessibility)([], [{ height: 44, subjectId: 'minimum-target', width: 44 }]);
    strict_1.default.equal(result.contrastPairsRead, 0);
    strict_1.default.deepEqual(result.violations, []);
    // The count is the guard: zero pairs is a silent pass on the check above, so
    // that test asserts the exact expected count rather than only `violations`.
});
(0, node_test_1.default)('contrast red: a failing foreground/background pair is observed', () => {
    const result = (0, index_js_1.checkSurfaceAccessibility)([
        {
            background: '#ffffff',
            foreground: '#cccccc',
            subjectId: 'induced-low-contrast',
        },
    ], [{ height: 44, subjectId: 'valid-target', width: 44 }]);
    strict_1.default.deepEqual(ruleIds(result), ['SG010_CONTRAST']);
});
(0, node_test_1.default)('target-size red: a 43px target is observed below the 44px floor', () => {
    const result = (0, index_js_1.checkSurfaceAccessibility)([
        {
            background: '#ffffff',
            foreground: '#000000',
            subjectId: 'valid-contrast',
        },
    ], [{ height: 43, subjectId: 'induced-small-target', width: 44 }]);
    strict_1.default.deepEqual(ruleIds(result), ['SG011_TARGET_SIZE']);
});
(0, node_test_1.default)('SurfaceRuntime-only scan and the G1 skill-document pin remain green', () => {
    strict_1.default.deepEqual((0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(process.cwd()).violations, []);
    strict_1.default.deepEqual((0, surface_runtime_seam_js_1.checkUxGrammarPin)(process.cwd()).violations, []);
});
(0, node_test_1.default)('bespoke-screen red: a module-specific React screen outside the compiled path fails SURF001', () => {
    const files = Object.fromEntries(seamPaths.map((path) => [path, (0, node_fs_1.readFileSync)(path, 'utf8')]));
    files['apps/web/src/modules/party-screen.tsx'] =
        'export function PartyScreen() { return <main><h1>Party</h1><form><button>Save</button></form></main>; }';
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        const violations = (0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root).violations;
        strict_1.default.ok(violations.some((violation) => violation.file === 'apps/web/src/modules/party-screen.tsx' &&
            violation.ruleId === 'SURF001_RUNTIME_BYPASS'));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
const DESIGN_TOKENS_PATH = 'apps/web/src/design-tokens.ts';
const TOKEN_BLOCK_START = '/* token-definition-block:start */';
const TOKEN_BLOCK_END = '/* token-definition-block:end */';
const DARK_SCHEME_MARKER = '@media (prefers-color-scheme:dark)';
const STATUS_ROLE_TOKENS = [
    { subjectId: 'success', token: 'success' },
    { subjectId: 'attention', token: 'attention' },
    { subjectId: 'blocked', token: 'blocked' },
    { subjectId: 'inProgress', token: 'inprogress' },
];
/**
 * Reads the shipped ADR-0035 status roles back out of the token-definition
 * block, so the contrast check observes the values the browser will receive
 * rather than a number copied into a table. ADR-0035's own Consequences section
 * records why: recomputing the table by hand on 2026-07-31 found `--b700`
 * labelled AAA at a real 6.92:1.
 *
 * The two schemes resolve differently and deliberately. Light roles are
 * `var(--s-*)` references and resolve through the primitive layer; dark roles
 * carry their scheme-specific values directly, because a dark status ground is
 * not any light primitive shifted — it is a separately designed colour, which
 * is what ADR-0035 §10's "designed, never inverted" means. `resolveToken`
 * therefore follows `var()` chains when they exist and returns the literal when
 * they do not; both paths end at the value the browser receives.
 *
 * Read as text, never imported: `apps/web` is a consumer of the packages this
 * suite checks, and an import would invert that edge.
 */
function shippedStatusRoleColors(scheme) {
    const tokens = readDesignTokens(scheme);
    return STATUS_ROLE_TOKENS.map(({ subjectId, token }) => ({
        background: resolveToken(tokens, `status-${token}-ground`),
        foreground: resolveToken(tokens, `status-${token}-ink`),
        subjectId,
    }));
}
function readDesignTokens(scheme) {
    const source = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(process.cwd(), DESIGN_TOKENS_PATH), 'utf8');
    const start = source.indexOf(TOKEN_BLOCK_START);
    const end = source.indexOf(TOKEN_BLOCK_END, start + TOKEN_BLOCK_START.length);
    strict_1.default.ok(start >= 0 && end > start, 'token-definition block not found');
    const block = source.slice(start, end);
    const darkAt = block.indexOf(DARK_SCHEME_MARKER);
    strict_1.default.ok(darkAt > 0, 'designed dark-mode block not found');
    const tokens = new Map();
    for (const match of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;}]+)[;}]/gu)) {
        if (scheme === 'light' && match.index > darkAt)
            continue;
        tokens.set(match[1], match[2].trim());
    }
    strict_1.default.ok(tokens.size > 0, `no ${scheme} tokens read`);
    return tokens;
}
function resolveToken(tokens, name) {
    let value = tokens.get(name);
    for (let hops = 0; hops < 8 && value !== undefined; hops += 1) {
        const reference = /^var\(\s*--([a-z0-9-]+)\s*\)$/u.exec(value);
        if (!reference)
            return value;
        value = tokens.get(reference[1]);
    }
    throw new Error(`unresolved design token --${name}`);
}
function compileProductSurfaceGrammarObservations() {
    return productModuleDefinitions.map(({ create, sourceDirectory }) => {
        const definition = create();
        // Purchasing and Sales declare registered Inventory boundaries and cannot
        // compile as false standalone modules. Compile either in the real composed
        // dependency context, then select exactly its authored surface locals.
        // Connections (INT-1a) declares nothing yet, so it compiles only beside
        // the modules it will serve.
        const needsComposedContext = [
            'bookkeeping',
            'integrations',
            'purchasing',
            'sales',
        ].includes(sourceDirectory);
        const normalized = (0, canonical_model_1.normalizeApplicationPackage)(needsComposedContext ? (0, index_js_3.composedApplicationDefinition)() : definition);
        const compiled = (0, index_js_2.compileApplication)({
            dependencies: [],
            expectedActiveRelease: null,
            kind: 'compilerInput',
            limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
            normalizedDefinitionBytes: new TextEncoder().encode((0, canonical_model_1.canonicalize)(normalized)),
            // Version-from-artifact: each product module compiles under the profile
            // for the version it declares. Inventory is at v4 while the others remain
            // v3, so a pinned profile fails one of them whichever version it names.
            profile: {
                ...index_js_2.MODULE_COMPILER_PROFILE,
                languageVersion: normalized.languageVersion,
                normalizationProfileVersion: normalized.normalizationProfileVersion,
            },
        });
        strict_1.default.equal(compiled.status, 'compiled');
        const identity = definitionIdentity(definition);
        const manifest = compiledSurfaceManifest(compiled);
        const surfaces = needsComposedContext
            ? moduleSurfaces(definition, manifest.surfaces, sourceDirectory)
            : manifest.surfaces;
        return {
            ...identity,
            result: (0, index_js_1.checkSurfaceGrammarConformance)(surfaces, needsComposedContext ? null : manifest.navigation),
            sourceDirectory,
        };
    });
}
function moduleSurfaces(definition, surfaces, sourceDirectory) {
    strict_1.default.ok(definition && typeof definition === 'object');
    const authored = definition
        .surfaces;
    strict_1.default.ok(Array.isArray(authored));
    const locals = new Set(authored.map(({ surfaceId }) => {
        if (typeof surfaceId !== 'string') {
            throw new TypeError(`${sourceDirectory} surface identity must be a string`);
        }
        return surfaceId.slice(surfaceId.indexOf(':surface.') + 9);
    }));
    const selected = surfaces.filter((surface) => locals.has(surface.surfaceId.slice(surface.surfaceId.indexOf(':surface.') + 9)));
    strict_1.default.equal(selected.length, locals.size);
    return selected;
}
function compiledSurfaceManifest(compiled) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.ok(reference);
    const manifest = decodeArtifact(artifact(compiled, reference.artifactRoot));
    const chunkHash = manifest.chunks[0]?.contentHash;
    strict_1.default.ok(chunkHash);
    const payload = decodeArtifact(artifact(compiled, chunkHash));
    strict_1.default.equal(payload.schemaVersion, reference.payloadSchemaVersion);
    return {
        navigation: payload.navigation ?? null,
        payloadSchemaVersion: reference.payloadSchemaVersion,
        requiredRuntimeCapability: reference.requiredRuntimeCapability,
        surfaces: payload.surfaces,
    };
}
function compileDefinition(definition) {
    const normalized = (0, canonical_model_1.normalizeApplicationPackage)(definition);
    const compiled = (0, index_js_2.compileApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, canonical_model_1.canonicalize)(normalized)),
        profile: {
            ...index_js_2.DEFAULT_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    });
    if (compiled.status !== 'compiled') {
        throw new Error(JSON.stringify(compiled.diagnostics));
    }
    return compiled;
}
function composedApplicationWithInventory() {
    const composed = structuredClone((0, index_js_3.composedApplicationDefinition)());
    // Isolate the inventory and navigation floors from newer declarations.
    for (const entity of composed.entities)
        delete entity.reportSource;
    delete composed.staffRoles;
    // As the product mounts it: with stock documents (INVENTORY-PARITY)
    // and a company's reorder rule (CATALOG-EXTRAS).
    const inventory = (0, holds_js_1.withStockHolds)((0, index_js_5.inventoryModuleDefinition)('northstar.app', {
        companyReorderRule: true,
        listPricingPolicy: true,
        documentEntry: true,
    }), 'northstar.app');
    for (const collectionName of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        const target = composed[collectionName];
        const source = inventory[collectionName];
        strict_1.default.ok(Array.isArray(target));
        strict_1.default.ok(Array.isArray(source));
        for (const sourceEntry of source) {
            const matches = collectionName === 'surfaces'
                ? target.filter((candidate) => candidate.surfaceId === sourceEntry.surfaceId)
                : target.filter((candidate) => JSON.stringify(candidate) === JSON.stringify(sourceEntry));
            strict_1.default.equal(matches.length, 1, `composed application must contain each inventory ${collectionName} entry exactly once`);
        }
    }
    const modules = composed.modules;
    const inventoryModules = inventory.modules;
    strict_1.default.ok(Array.isArray(modules));
    strict_1.default.ok(Array.isArray(inventoryModules));
    const inventoryModule = inventoryModules[0];
    strict_1.default.ok(inventoryModule && typeof inventoryModule === 'object');
    strict_1.default.equal(modules.filter((candidate) => candidate !== null &&
        typeof candidate === 'object' &&
        'moduleId' in candidate &&
        'moduleId' in inventoryModule &&
        candidate.moduleId === inventoryModule.moduleId).length, 1, 'composed application must contain the inventory module exactly once');
    return composed;
}
/**
 * The composed application BELOW the flat navigation budget.
 *
 * `MAX_PRIMARY_NAVIGATION_ENTRIES` is 5 and it counts navigation SURFACES, not
 * modules. Party contributes two lists, so Party + Catalog + Location is four
 * and stays flat. `PUR-1` mounted Purchasing with two more lists, which takes
 * the without-Inventory composition to six and groups it -- so this fixture now
 * strips Purchasing as well, or the flat arm of the test below has no flat
 * manifest to observe. The GROUPED arm is unchanged and still reads the real
 * composed application.
 */
function composedApplicationBelowNavigationBudget() {
    let composed = composedApplicationWithInventory();
    // Books acts on Inventory's legal-entity record, so it goes with Inventory.
    composed = withoutModule(composed, (0, index_js_4.bookkeepingModuleDefinition)('northstar.app', {
        entityId: 'northstar.app:entity.legal_entity',
        getQueryId: 'northstar.app:query.legal_entity_get',
    }), 'bookkeeping_books');
    composed = withoutModule(composed, (0, holds_js_1.withStockHolds)((0, index_js_5.inventoryModuleDefinition)('northstar.app', {
        companyReorderRule: true,
        listPricingPolicy: true,
        documentEntry: true,
    }), 'northstar.app'), 'inventory');
    // SALES-EXTRAS' price lists are Catalog's third setup List, so Party,
    // Catalog and Location together reach six entries -- past the flat budget,
    // which then groups them (as the grouped arm below shows). SALES-EXTRAS
    // left Location out here; INTEGRATION keeps it, because REPLENISHMENT's item
    // form chooses a location and LOCATIONS' form omits its status, and leaves
    // the price lists out instead (entities and their nine surfaces). The
    // customer's credit reads Sales, which is gone, so its read model goes
    // (dropDanglingReadModels).
    return (0, drop_dangling_read_models_js_1.dropDanglingReadModels)(withoutPriceListSurfaces(withPlainItemPage(withoutItemStockLists((0, without_inventory_valuation_js_1.withoutInventoryValuation)(composed)))));
}
/**
 * INTEGRATION: the flat arm leaves SALES-EXTRAS' price lists out -- the
 * price list, its prices and its customers, each an entity with its fields,
 * relations, operations, permissions, queries, storage, walking-slice
 * assertion and its list, detail and form -- as `withoutModule` leaves a
 * module out, so every entity it keeps still has every mandatory projection.
 */
function withoutPriceListSurfaces(composed) {
    const priceList = /^northstar\.app:(?:assertion|entity|field|operation|permission|query|relation|storage|surface)\.price_list(?:_|$)/u;
    const idKey = {
        assertions: 'assertionId',
        entities: 'entityId',
        fields: 'fieldId',
        operations: 'operationId',
        permissions: 'permissionId',
        queries: 'queryId',
        relations: 'relationId',
        storageMappings: 'storageMappingId',
        surfaces: 'surfaceId',
    };
    const expected = {
        assertions: 3,
        entities: 3,
        fields: 13,
        operations: 12,
        permissions: 15,
        queries: 12,
        relations: 2,
        storageMappings: 3,
        surfaces: 9,
    };
    const kept = { ...composed };
    // The catalog's word on how it prices a line names the price lists.
    delete kept.catalogPricing;
    for (const [collection, key] of Object.entries(idKey)) {
        const values = composed[collection];
        strict_1.default.ok(Array.isArray(values));
        const left = values.filter((value) => !priceList.test(String(value[key])));
        strict_1.default.equal(values.length - left.length, expected[collection], `flat fixture must find the price lists' ${collection}`);
        kept[collection] = left;
    }
    strict_1.default.doesNotMatch(JSON.stringify(kept), /:entity\.price_list/u, 'nothing the flat fixture keeps names a price list entity');
    return kept;
}
/**
 * REPLENISHMENT: Stock by item and the Buying worklist are Catalog's Lists,
 * listed in Inventory's group, that add up Inventory, Sales and Purchasing
 * rows. Without those modules they go, with their queries, as the builder
 * cuts a List whose figures' queries are not composed. The item form keeps
 * its location choice: Location stays.
 */
function withoutItemStockLists(composed) {
    const lists = new Set([
        'northstar.app:surface.item_stock_list',
        'northstar.app:surface.item_buying_list',
    ]);
    const queries = new Set([
        'northstar.app:query.item_stock_list',
        'northstar.app:query.item_buying_list',
    ]);
    const surfaces = composed.surfaces;
    const declared = composed.queries;
    strict_1.default.ok(Array.isArray(surfaces));
    strict_1.default.ok(Array.isArray(declared));
    strict_1.default.equal(surfaces.filter((surface) => lists.has(surface.surfaceId)).length, 2, 'flat fixture must find both item Lists exactly once');
    return {
        ...composed,
        surfaces: surfaces.filter((surface) => !lists.has(surface.surfaceId)),
        queries: declared.filter((query) => !queries.has(query.queryId)),
    };
}
/**
 * INVENTORY-PARITY: the item page shows Inventory's stock and movements with
 * Sales' reservations, entered through Inventory's Posted stock List. Without
 * those modules it is the plain record page it was before: Catalog's own
 * surface in its contextual workspace.
 */
function withPlainItemPage(composed) {
    const surfaceId = 'northstar.app:surface.item_detail';
    const surfaces = composed.surfaces;
    strict_1.default.ok(Array.isArray(surfaces));
    const plain = (0, index_js_3.catalogModuleDefinition)('northstar.app', { sellingPrices: true })
        .surfaces.find((surface) => surface.surfaceId === surfaceId);
    strict_1.default.ok(plain);
    strict_1.default.equal(surfaces.filter((surface) => surface.surfaceId === surfaceId).length, 1, 'flat fixture must find the item page exactly once');
    return {
        ...composed,
        surfaces: surfaces.map((surface) => surface.surfaceId === surfaceId
            ? { ...plain, workspace: { membership: 'contextual' } }
            : surface),
    };
}
function withoutModule(composed, module, label) {
    for (const collectionName of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        const target = composed[collectionName];
        const source = module[collectionName];
        strict_1.default.ok(Array.isArray(target));
        strict_1.default.ok(Array.isArray(source));
        const idKey = {
            assertions: 'assertionId',
            entities: 'entityId',
            fields: 'fieldId',
            operations: 'operationId',
            permissions: 'permissionId',
            queries: 'queryId',
            relations: 'relationId',
            stateMachines: 'machineId',
            storageMappings: 'storageMappingId',
            surfaces: 'surfaceId',
        }[collectionName];
        const ids = new Set(source.map((entry) => entry[idKey]));
        for (const id of ids)
            strict_1.default.equal(target.filter((candidate) => candidate[idKey] === id).length, 1, `flat fixture must identify each ${label} ${collectionName} entry exactly once`);
        // Composition may change presentation/query bodies and add module-owned dependencies.
        // Remove by canonical identity and declared module ownership, never byte equality.
        composed[collectionName] = target.filter((candidate) => !ids.has(candidate[idKey]) &&
            candidate.module?.targetId !== `northstar.app:module.${label}`);
    }
    const modules = composed.modules;
    const sourceModules = module.modules;
    strict_1.default.ok(Array.isArray(modules));
    strict_1.default.ok(Array.isArray(sourceModules));
    const sourceModule = sourceModules[0];
    strict_1.default.ok(sourceModule && typeof sourceModule === 'object');
    strict_1.default.ok('moduleId' in sourceModule);
    composed.modules = modules.filter((candidate) => candidate === null ||
        typeof candidate !== 'object' ||
        !('moduleId' in candidate) ||
        candidate.moduleId !== sourceModule.moduleId);
    strict_1.default.equal(modules.length - composed.modules.length, 1, `flat fixture must remove the ${label} module exactly once`);
    return composed;
}
function sixModuleNavigationDefinition() {
    const definition = (0, definitions_js_1.authoredSurfaceGrammarFixture)();
    const modules = definition.modules;
    const entities = definition.entities;
    const fields = definition.fields;
    const permissions = definition.permissions;
    const queries = definition.queries;
    const storageMappings = definition.storageMappings;
    const surfaces = definition.surfaces;
    strict_1.default.ok(Array.isArray(modules));
    strict_1.default.ok(Array.isArray(entities));
    strict_1.default.ok(Array.isArray(fields));
    strict_1.default.ok(Array.isArray(permissions));
    strict_1.default.ok(Array.isArray(queries));
    strict_1.default.ok(Array.isArray(storageMappings));
    strict_1.default.ok(Array.isArray(surfaces));
    const module = modules[0];
    const entity = entities[0];
    const field = fields[0];
    const permission = permissions[0];
    const query = queries[0];
    const storageMapping = storageMappings[0];
    const list = surfaces.find((candidate) => candidate &&
        typeof candidate === 'object' &&
        'archetype' in candidate &&
        candidate.archetype === 'list');
    strict_1.default.ok(module && typeof module === 'object');
    strict_1.default.ok(entity && typeof entity === 'object');
    strict_1.default.ok(field && typeof field === 'object');
    strict_1.default.ok(permission && typeof permission === 'object');
    strict_1.default.ok(query && typeof query === 'object');
    strict_1.default.ok(storageMapping && typeof storageMapping === 'object');
    strict_1.default.ok(list && typeof list === 'object');
    const families = Array.from({ length: 6 }, (_, index) => {
        const suffix = String(index + 1);
        const ids = {
            entity: `northstar.shell:entity.navigation_${suffix}`,
            field: `northstar.shell:field.navigation_${suffix}_name`,
            module: `northstar.shell:module.navigation_${suffix}`,
            permission: `northstar.shell:permission.navigation_${suffix}_read`,
            query: `northstar.shell:query.navigation_${suffix}_get`,
            storage: `northstar.shell:storage.navigation_${suffix}`,
            surface: `northstar.shell:surface.navigation_${suffix}`,
        };
        const nextEntity = mutableRecord(structuredClone(entity));
        nextEntity.entityId = ids.entity;
        mutableRecord(nextEntity.module).targetId = ids.module;
        mutableRecord(nextEntity.storage).targetId = ids.storage;
        const nextField = mutableRecord(structuredClone(field));
        nextField.fieldId = ids.field;
        mutableRecord(nextField.entity).targetId = ids.entity;
        const nextPermission = mutableRecord(structuredClone(permission));
        nextPermission.permissionId = ids.permission;
        mutableRecord(nextPermission.resource).targetId = ids.entity;
        const nextQuery = mutableRecord(structuredClone(query));
        nextQuery.queryId = ids.query;
        mutableRecord(nextQuery.module).targetId = ids.module;
        mutableRecord(nextQuery.permission).targetId = ids.permission;
        mutableRecord(nextQuery.sourceEntity).targetId = ids.entity;
        const selections = nextQuery.selections;
        strict_1.default.ok(Array.isArray(selections));
        const selection = mutableRecord(selections[0]);
        selection.selectionId = `northstar.shell:selection.navigation_${suffix}_name`;
        mutableRecord(selection.field).targetId = ids.field;
        const nextStorage = mutableRecord(structuredClone(storageMapping));
        nextStorage.storageMappingId = ids.storage;
        mutableRecord(nextStorage.entity).targetId = ids.entity;
        const nextSurface = mutableRecord(structuredClone(list));
        nextSurface.label = `Navigation ${suffix}`;
        nextSurface.surfaceId = ids.surface;
        mutableRecord(nextSurface.module).targetId = ids.module;
        mutableRecord(nextSurface.dataSource).targetId = ids.query;
        const slots = nextSurface.slots;
        strict_1.default.ok(Array.isArray(slots));
        for (const slotValue of slots) {
            const slot = mutableRecord(slotValue);
            slot.slotId = `${String(slot.slotId)}_${suffix}`;
        }
        return {
            entity: nextEntity,
            field: nextField,
            module: {
                ...structuredClone(module),
                label: `Module ${suffix}`,
                moduleId: ids.module,
                orderKey: (index + 1) * 10,
            },
            permission: nextPermission,
            query: nextQuery,
            storage: nextStorage,
            surface: nextSurface,
        };
    });
    definition.modules = families.map((family) => family.module);
    definition.entities = families.map((family) => family.entity);
    definition.fields = families.map((family) => family.field);
    definition.permissions = families.map((family) => family.permission);
    definition.queries = families.map((family) => family.query);
    definition.storageMappings = families.map((family) => family.storage);
    definition.surfaces = families.map((family) => family.surface);
    return definition;
}
function mutableRecord(value) {
    strict_1.default.ok(value && typeof value === 'object' && !Array.isArray(value));
    return value;
}
function navigationSurfaceIds(entries) {
    return entries.flatMap((entry) => entry.kind === 'navigationSurface'
        ? [entry.surfaceId]
        : navigationSurfaceIds(entry.children));
}
function artifact(compiled, contentHash) {
    const value = compiled.bundle.artifacts.find((candidate) => candidate.contentHash === contentHash);
    strict_1.default.ok(value);
    return value;
}
function decodeArtifact(artifactValue) {
    return JSON.parse(new TextDecoder().decode(artifactValue.canonicalBytes));
}
function definitionIdentity(definition) {
    strict_1.default.ok(definition && typeof definition === 'object');
    const value = definition;
    const packageDefinition = value.package;
    const modules = value.modules;
    const packageId = packageDefinition?.packageId;
    if (typeof packageId !== 'string')
        throw new Error('missing packageId');
    strict_1.default.equal(modules?.length, 1);
    const moduleId = modules[0]?.moduleId;
    if (typeof moduleId !== 'string')
        throw new Error('missing moduleId');
    return { moduleId, packageId };
}
function discoveredDomainModuleDirectories() {
    const root = (0, node_path_1.resolve)(process.cwd(), 'packages/domain/src');
    return (0, node_fs_1.readdirSync)(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() &&
        (0, node_fs_1.existsSync)((0, node_path_1.resolve)(root, entry.name, 'definition.ts')))
        .map((entry) => entry.name)
        .toSorted();
}
function ratchetRuleIds(result) {
    return result.violations.map((violation) => violation.ruleId).sort();
}
function baselineViolationCount(packageId) {
    const baseline = surface_grammar_conformance_baseline_js_1.PRODUCT_SURFACE_GRAMMAR_BASELINE.find((entry) => entry.packageId === packageId);
    strict_1.default.ok(baseline);
    return baseline.violationCount;
}
function violationsAtCount(observation, count) {
    const seed = observation.result.violations[0];
    strict_1.default.ok(seed);
    return Array.from({ length: count }, (_, index) => observation.result.violations[index]
        ? observation.result.violations[index]
        : {
            ...seed,
            message: 'induced additional real-module violation',
            subjectId: `${observation.moduleId}:induced-${String(index)}`,
        });
}
function compilationDiagnosticCodes(mutate) {
    const authored = (0, definitions_js_1.authoredSurfaceGrammarFixture)();
    mutate(authored.surfaces);
    try {
        const normalizedDefinitionBytes = new TextEncoder().encode((0, canonical_model_1.canonicalize)((0, canonical_model_1.normalizeApplicationPackage)(authored)));
        const normalizedDefinition = (0, canonical_model_1.parseNormalizedApplicationPackageJson)(normalizedDefinitionBytes);
        const result = (0, index_js_2.compileApplication)({
            dependencies: [],
            expectedActiveRelease: null,
            kind: 'compilerInput',
            limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
            normalizedDefinitionBytes,
            profile: {
                ...index_js_2.DEFAULT_COMPILER_PROFILE,
                languageVersion: normalizedDefinition.languageVersion,
                normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
            },
        });
        strict_1.default.equal(result.status, 'failed');
        return result.diagnostics.map((diagnostic) => diagnostic.code).sort();
    }
    catch (error) {
        strict_1.default.ok(error instanceof canonical_model_1.CanonicalModelError);
        return error.diagnostics.map((diagnostic) => diagnostic.code).sort();
    }
}
function mutableCompiledSurfaces() {
    return structuredClone((0, compiled_js_1.compiledSurfaceGrammarSurfaces)());
}
function surfaceFor(surfaces, archetype) {
    const surface = surfaces.find((candidate) => candidate.archetype === archetype);
    strict_1.default.ok(surface);
    return surface;
}
function addClonedSurfaces(surfaces, count) {
    for (let index = 0; index < count; index += 1) {
        const clone = structuredClone(surfaceFor(surfaces, 'list'));
        clone.surfaceId = `${clone.surfaceId}_extra_${index}`;
        surfaces.push(clone);
    }
    return surfaces;
}
function ruleIds(result) {
    return result.violations.map((violation) => violation.ruleId).sort();
}
function navigationRuleIds(result) {
    return ruleIds(result).filter((ruleId) => ruleId === 'SG007_DESKTOP_NAVIGATION_BUDGET' ||
        ruleId === 'SG008_COMPACT_NAVIGATION_BUDGET' ||
        ruleId === 'SG012_NAVIGATION_REACHABILITY');
}
// UI-CUSTOM-1: a declared tone in a declared list keeps the grammar. Read as
// text, as the token block is: the rules the browser receives.
const LEDGER_STYLES_PATH = 'apps/web/src/ledger-styles.ts';
const COMPACT_BLOCK = '@container ledger (max-width:900px){';
function ledgerStyleRules() {
    const source = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(process.cwd(), LEDGER_STYLES_PATH), 'utf8');
    // The stylesheet may open the compact query more than once (the shell, then
    // Customize); a rule is compact when it sits inside any of those blocks.
    const compactRanges = [];
    for (let compactAt = source.indexOf(COMPACT_BLOCK); compactAt >= 0; compactAt = source.indexOf(COMPACT_BLOCK, compactAt + 1)) {
        let depth = 1;
        let compactEnd = compactAt + COMPACT_BLOCK.length;
        for (; compactEnd < source.length && depth > 0; compactEnd += 1) {
            if (source[compactEnd] === '{')
                depth += 1;
            if (source[compactEnd] === '}')
                depth -= 1;
        }
        compactRanges.push([compactAt, compactEnd]);
    }
    strict_1.default.ok(compactRanges.length > 0, 'the compact projection block not found');
    const rules = [];
    for (const match of source
        .replaceAll(/\/\*[\s\S]*?\*\//gu, (comment) => ' '.repeat(comment.length))
        .matchAll(/([^{}]+)\{([^{}]*)\}/gu))
        rules.push({
            selectors: match[1].split(',').map((s) => s.trim()),
            body: match[2],
            index: match.index,
            compact: compactRanges.some(([start, end]) => match.index > start && match.index < end),
        });
    return rules;
}
/** CSS specificity of a simple selector, as [ids, classes, elements]. */
function specificity(selector) {
    const bare = selector.replaceAll(/:not\(([^)]*)\)/gu, ' $1');
    const ids = (bare.match(/#[\w-]+/gu) ?? []).length;
    const classes = (bare.match(/\.[\w-]+/gu) ?? []).length +
        (bare.match(/\[[^\]]+\]/gu) ?? []).length +
        (bare.match(/(?<!:):[\w-]+/gu) ?? []).length;
    const elements = (bare.replaceAll(/\[[^\]]+\]/gu, '').match(/(?:^|[\s>+~])([a-z][\w-]*)/gu) ??
        []).length;
    return [ids, classes, elements];
}
const outranks = (a, b) => {
    const [x, y] = [specificity(a), specificity(b)];
    for (let i = 0; i < 3; i += 1)
        if (x[i] !== y[i])
            return x[i] > y[i];
    return null;
};
(0, node_test_1.default)('UI-CUSTOM-1: a clipped list column clips its text, never the cell, so a tone pill always shows', () => {
    const rules = ledgerStyleRules();
    const clipsCell = rules.filter((rule) => rule.selectors.some((s) => /td\[data-column-wrap=clip\]$/u.test(s)) &&
        /overflow:hidden|text-overflow/u.test(rule.body));
    strict_1.default.deepEqual(clipsCell.map((rule) => rule.selectors.join(',')), [], 'a rule clips the whole cell, so the pill after the text is cut off');
    const clipsText = rules.find((rule) => !rule.compact &&
        rule.selectors.some((s) => /td\[data-column-wrap=clip\] \.cell-clip$/u.test(s)));
    strict_1.default.ok(clipsText, 'no rule clips the text span');
    strict_1.default.match(clipsText.body, /overflow:hidden/u);
    strict_1.default.match(clipsText.body, /text-overflow:ellipsis/u);
    // The span clips at its padding box, so a link inside it needs room for
    // its focus ring (2px at a 2px offset): 4px of padding, taken back by a
    // negative margin so the text does not move.
    const pad = /(?:^|;)padding:(\d+)px(?:;|$)/u.exec(clipsText.body);
    const margin = /(?:^|;)margin:-(\d+)px(?:;|$)/u.exec(clipsText.body);
    strict_1.default.ok(pad && Number(pad[1]) >= 4, 'the clip span has no room for a focus ring, so it clips the ring of the link inside it');
    strict_1.default.equal(margin?.[1], pad[1], 'the clip span padding moves the text');
});
(0, node_test_1.default)('UI-CUSTOM-1: muted text on a tinted row reads at AA in both themes, and the tint survives hover and the card projection', () => {
    const rules = ledgerStyleRules();
    // Muted text on a tinted ground: the row redefines --muted through a token.
    const override = rules.find((rule) => rule.selectors.some((s) => /tr\[data-row-tone\]/u.test(s)) &&
        /--muted:var\(--[a-z0-9-]+\)/u.test(rule.body));
    strict_1.default.ok(override, 'no tinted-row rule redefines --muted');
    const token = /--muted:var\(--([a-z0-9-]+)\)/u.exec(override.body)[1];
    strict_1.default.notEqual(token, 'muted', 'a tinted row takes --muted from itself');
    for (const scheme of ['light', 'dark']) {
        const tokens = readDesignTokens(scheme);
        const muted = resolveToken(tokens, token);
        const result = (0, index_js_1.checkSurfaceAccessibility)(STATUS_ROLE_TOKENS.map(({ subjectId, token: role }) => ({
            background: resolveToken(tokens, `status-${role}-ground`),
            foreground: muted,
            subjectId: `muted-on-${subjectId}-${scheme}`,
        })), [{ height: 44, subjectId: 'minimum-target', width: 44 }]);
        strict_1.default.equal(result.contrastPairsRead, 4);
        strict_1.default.deepEqual(result.violations, [], `muted text below AA on a ${scheme} tinted row`);
    }
    const cardStyle = rules.find((rule) => rule.compact &&
        rule.selectors.includes('.data-table-wrap:not([data-compact=scrollTable]) tr[data-compact-card=true]') &&
        rule.body.includes('background:'));
    strict_1.default.match(cardStyle?.body ?? '', /background:var\(--card-ground,var\(--sheet\)\)/u);
    strict_1.default.match(cardStyle?.body ?? '', /box-shadow:var\(--card-marker,none\)/u);
    // The tint outranks the row hover and comes after it.
    const hover = rules.find((rule) => rule.selectors.includes('.data-table-wrap tbody tr:hover td'));
    strict_1.default.ok(hover, 'the row hover rule moved');
    for (const { subjectId } of STATUS_ROLE_TOKENS) {
        const tint = rules.find((rule) => !rule.compact &&
            rule.selectors.some((s) => s.includes(`tr[data-row-tone=${subjectId}] td`)) &&
            rule.body.includes('background:var(--status-'));
        strict_1.default.ok(tint, `no tint for ${subjectId}`);
        const selector = tint.selectors.find((s) => s.includes(`tr[data-row-tone=${subjectId}]`));
        const wins = outranks(selector, '.data-table-wrap tbody tr:hover td');
        strict_1.default.ok(wins === true || (wins === null && tint.index > hover.index), `the ${subjectId} tint loses to the row hover`);
        // The card projection keeps the tint on the card itself.
        const card = rules.find((rule) => rule.compact &&
            rule.selectors.some((s) => s.endsWith(`tr[data-compact-card=true][data-row-tone=${subjectId}]`)));
        strict_1.default.ok(card, `the ${subjectId} tint is lost as a card`);
        strict_1.default.match(card.body, /--card-ground:var\(--status-[a-z]+-ground\)/u);
        strict_1.default.match(card.body, /--card-marker:inset 3px 0 0 var\(--status-[a-z]+-ink\)/u);
        strict_1.default.equal(outranks(card.selectors[0], '.data-table-wrap tr[data-compact-card=true]'), true);
    }
});
