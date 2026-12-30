"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SURFACE_GRAMMAR_LIMITS = void 0;
exports.projectCompactSurfaces = projectCompactSurfaces;
exports.checkSurfaceGrammarConformance = checkSurfaceGrammarConformance;
exports.checkProductSurfaceGrammarRatchet = checkProductSurfaceGrammarRatchet;
exports.formatProductSurfaceGrammarRatchet = formatProductSurfaceGrammarRatchet;
exports.checkSurfaceAccessibility = checkSurfaceAccessibility;
exports.contrastRatio = contrastRatio;
exports.formatSurfaceGrammarResult = formatSurfaceGrammarResult;
const canonical_model_1 = require("@north-star/canonical-model");
exports.SURFACE_GRAMMAR_LIMITS = Object.freeze({
    compactNavigationItems: 5,
    desktopNavigationItems: 7,
    minimumContrastRatio: 4.5,
    minimumTargetPixels: 44,
});
function projectCompactSurfaces(surfaces, navigation = null) {
    const active = surfaces.filter((surface) => surface.lifecycle === 'active');
    return Object.freeze({
        navigationEntryIds: Object.freeze(topLevelNavigationEntryIds(active, navigation)),
        surfaces: Object.freeze(active.map((surface) => Object.freeze({
            slots: Object.freeze(surface.slots.map((slot) => slot.slot)),
            surfaceId: surface.surfaceId,
        }))),
    });
}
function checkSurfaceGrammarConformance(surfaces, navigation = null, compact = projectCompactSurfaces(surfaces, navigation)) {
    const active = surfaces.filter((surface) => surface.lifecycle === 'active');
    const violations = [];
    if (active.length === 0) {
        add(violations, 'SG001_NO_SURFACES', 'package', 'surface grammar read zero active surfaces');
    }
    const observedArchetypes = new Set(active.map((surface) => surface.archetype));
    for (const archetype of canonical_model_1.SURFACE_ARCHETYPES) {
        // Collections opt in to Board and Map independently of the base grammar.
        if (archetype !== 'board' &&
            archetype !== 'calendar' &&
            archetype !== 'map' &&
            !observedArchetypes.has(archetype)) {
            add(violations, 'SG002_ARCHETYPE_COVERAGE', archetype, `no active ${archetype} surface was observed`);
        }
    }
    for (const surface of active) {
        if (!isArchetype(surface.archetype)) {
            add(violations, 'SG002_ARCHETYPE_COVERAGE', surface.surfaceId, `unknown archetype ${surface.archetype}`);
            continue;
        }
        const seen = new Set();
        // SURFACE_SLOTS is exact anatomy. The compiler currently enforces its
        // closed/unique ceiling; conformance owns the required floor until G2-P5d
        // can close the compile-time gap without making the debt unburnable.
        const expectedSlots = canonical_model_1.SURFACE_SLOTS[surface.archetype];
        for (const requiredSlot of expectedSlots) {
            if (!surface.slots.some((slot) => slot.slot === requiredSlot)) {
                add(violations, 'SG003_REQUIRED_SLOT', surface.surfaceId, `required slot ${requiredSlot} was not observed`);
            }
        }
        let previousOrderKey = -1;
        for (const slot of surface.slots) {
            if (seen.has(slot.slot)) {
                add(violations, 'SG004_DUPLICATE_SLOT', surface.surfaceId, `slot ${slot.slot} was observed more than once`);
            }
            seen.add(slot.slot);
            if (slot.orderKey <= previousOrderKey) {
                add(violations, 'SG005_FOCUS_ORDER', surface.surfaceId, 'slot order keys must be strictly increasing in rendered focus order');
            }
            previousOrderKey = slot.orderKey;
        }
        for (const role of surface.statusRoles) {
            if (!canonical_model_1.STATUS_ROLES.some((candidate) => candidate === role)) {
                add(violations, 'SG006_STATUS_ROLE', surface.surfaceId, `status ${role} is not a closed role token`);
            }
        }
        const compactSurface = compact.surfaces.find((candidate) => candidate.surfaceId === surface.surfaceId);
        for (const requiredSlot of expectedSlots) {
            if (!compactSurface?.slots.includes(requiredSlot)) {
                add(violations, 'SG009_COMPACT_SLOT', surface.surfaceId, `compact projection omitted required slot ${requiredSlot}`);
            }
        }
    }
    const desktopNavigationEntryIds = topLevelNavigationEntryIds(active, navigation);
    const expectedNavigationSurfaceIds = active
        .filter(isNavigationSurface)
        .map((surface) => surface.surfaceId)
        .sort();
    const observedNavigationSurfaceIds = navigation
        ? navigation.entries.flatMap(navigationSurfaceIds).sort()
        : [...expectedNavigationSurfaceIds];
    if (observedNavigationSurfaceIds.length !==
        new Set(observedNavigationSurfaceIds).size ||
        observedNavigationSurfaceIds.length !==
            expectedNavigationSurfaceIds.length ||
        observedNavigationSurfaceIds.some((surfaceId, index) => surfaceId !== expectedNavigationSurfaceIds[index])) {
        add(violations, 'SG012_NAVIGATION_REACHABILITY', 'navigation', 'compiled navigation must reach every active navigation surface exactly once');
    }
    if (compact.navigationEntryIds.length !== desktopNavigationEntryIds.length ||
        compact.navigationEntryIds.some((entryId, index) => entryId !== desktopNavigationEntryIds[index])) {
        add(violations, 'SG012_NAVIGATION_REACHABILITY', 'compact-navigation', 'compact navigation must retain every compiled top-level entry in order');
    }
    const desktopNavigationItems = desktopNavigationEntryIds.length;
    if (desktopNavigationItems > exports.SURFACE_GRAMMAR_LIMITS.desktopNavigationItems) {
        add(violations, 'SG007_DESKTOP_NAVIGATION_BUDGET', 'navigation', `desktop navigation observed ${desktopNavigationItems} items; maximum is ${exports.SURFACE_GRAMMAR_LIMITS.desktopNavigationItems}`);
    }
    if (compact.navigationEntryIds.length >
        exports.SURFACE_GRAMMAR_LIMITS.compactNavigationItems) {
        add(violations, 'SG008_COMPACT_NAVIGATION_BUDGET', 'navigation', `compact navigation observed ${compact.navigationEntryIds.length} items; maximum is ${exports.SURFACE_GRAMMAR_LIMITS.compactNavigationItems}`);
    }
    return Object.freeze({
        compactSurfacesRead: compact.surfaces.length,
        surfacesRead: active.length,
        violations: Object.freeze(violations),
    });
}
function topLevelNavigationEntryIds(active, navigation) {
    return navigation
        ? navigation.entries.map((entry) => entry.navigationId)
        : active.filter(isNavigationSurface).map((surface) => surface.surfaceId);
}
function navigationSurfaceIds(entry) {
    return entry.kind === 'navigationSurface'
        ? [entry.surfaceId]
        : entry.children.flatMap(navigationSurfaceIds);
}
function isNavigationSurface(surface) {
    // Product navigation is workflow-scoped: List is an entity entry and its
    // Record and form siblings stay reachable from within it. A typed contextual
    // workspace surface is reached from its owner or a deep link and therefore
    // does not become a database-style menu entry. Home and Task are direct
    // shell entries because neither has an in-surface parent route.
    if (surface.workspace?.membership === 'contextual')
        return false;
    return (surface.surfaceRole === 'list' ||
        (surface.archetype === 'list' && surface.surfaceRole == null) ||
        (surface.archetype === 'home' && surface.surfaceRole == null) ||
        (surface.archetype === 'task' && surface.surfaceRole == null));
}
function checkProductSurfaceGrammarRatchet(observations, baseline) {
    const violations = [];
    if (observations.length === 0) {
        addRatchet(violations, 'SGR001_NO_PRODUCT_MODULES', 'product', 'surface grammar ratchet read zero compiled product modules');
    }
    if (observations.length !== baseline.length) {
        addRatchet(violations, 'SGR002_PRODUCT_MODULE_SET', 'product', `expected ${baseline.length} compiled product modules; observed ${observations.length}`);
    }
    const baselineByPackageId = new Map(baseline.map((entry) => [entry.packageId, entry]));
    const observedByPackageId = new Map(observations.map((entry) => [entry.packageId, entry]));
    for (const expected of baseline) {
        const observed = observedByPackageId.get(expected.packageId);
        if (!observed ||
            observed.moduleId !== expected.moduleId ||
            observed.sourceDirectory !== expected.sourceDirectory) {
            addRatchet(violations, 'SGR002_PRODUCT_MODULE_SET', expected.packageId, `expected compiled product module ${expected.moduleId} from packages/domain/src/${expected.sourceDirectory}`);
            continue;
        }
        const count = observed.result.violations.length;
        if (count > expected.violationCount) {
            addRatchet(violations, 'SGR003_VIOLATION_INCREASE', expected.moduleId, `surface grammar violations increased from ${expected.violationCount} to ${count}`);
        }
        else if (count < expected.violationCount) {
            addRatchet(violations, 'SGR004_UNRECORDED_DECREASE', expected.moduleId, `surface grammar violations decreased from ${expected.violationCount} to ${count} without a baseline update`);
        }
    }
    for (const observed of observations) {
        if (!baselineByPackageId.has(observed.packageId)) {
            addRatchet(violations, 'SGR002_PRODUCT_MODULE_SET', observed.packageId, `compiled module ${observed.moduleId} from ${observed.sourceDirectory} is absent from the reviewed baseline`);
        }
    }
    return Object.freeze({
        modulesRead: observations.length,
        observations: Object.freeze(observations.map((observation) => Object.freeze({
            baselineViolationCount: baselineByPackageId.get(observation.packageId)?.violationCount ??
                null,
            moduleId: observation.moduleId,
            observedViolationCount: observation.result.violations.length,
            packageId: observation.packageId,
            sourceDirectory: observation.sourceDirectory,
        }))),
        violations: Object.freeze(violations),
    });
}
function formatProductSurfaceGrammarRatchet(result) {
    const counts = result.observations
        .map((observation) => `${observation.sourceDirectory}=${observation.observedViolationCount}/${observation.baselineViolationCount ?? 'unrecorded'}`)
        .join(', ');
    const observation = `${result.modulesRead} compiled product modules read${counts.length > 0 ? `; ${counts}` : ''}`;
    return result.violations.length === 0
        ? `product surface grammar ratchet: PASS (${observation})`
        : `product surface grammar ratchet: FAIL (${observation}; ${result.violations.length} ratchet violations)`;
}
function checkSurfaceAccessibility(contrastPairs, targets) {
    const violations = [];
    for (const pair of contrastPairs) {
        const ratio = contrastRatio(pair.foreground, pair.background);
        if (ratio < exports.SURFACE_GRAMMAR_LIMITS.minimumContrastRatio) {
            add(violations, 'SG010_CONTRAST', pair.subjectId, `contrast ratio ${ratio.toFixed(2)} is below ${exports.SURFACE_GRAMMAR_LIMITS.minimumContrastRatio.toFixed(1)}`);
        }
    }
    for (const target of targets) {
        if (target.width < exports.SURFACE_GRAMMAR_LIMITS.minimumTargetPixels ||
            target.height < exports.SURFACE_GRAMMAR_LIMITS.minimumTargetPixels) {
            add(violations, 'SG011_TARGET_SIZE', target.subjectId, `target measured ${target.width}x${target.height}px; minimum is ${exports.SURFACE_GRAMMAR_LIMITS.minimumTargetPixels}x${exports.SURFACE_GRAMMAR_LIMITS.minimumTargetPixels}px`);
        }
    }
    return Object.freeze({
        contrastPairsRead: contrastPairs.length,
        targetsRead: targets.length,
        violations: Object.freeze(violations),
    });
}
function contrastRatio(foreground, background) {
    const foregroundLuminance = luminance(foreground);
    const backgroundLuminance = luminance(background);
    const lighter = Math.max(foregroundLuminance, backgroundLuminance);
    const darker = Math.min(foregroundLuminance, backgroundLuminance);
    return (lighter + 0.05) / (darker + 0.05);
}
function formatSurfaceGrammarResult(label, result) {
    const observation = `${result.surfacesRead} active surfaces read; ${result.compactSurfacesRead} compact surfaces read`;
    return result.violations.length === 0
        ? `${label}: PASS (${observation})`
        : `${label}: FAIL (${observation}; ${result.violations.length} violations)`;
}
function luminance(color) {
    const match = color.match(/^#([0-9a-f]{6})$/i);
    if (!match?.[1])
        throw new Error(`unsupported conformance color ${color}`);
    const channels = [0, 2, 4].map((offset) => Number.parseInt(match[1].slice(offset, offset + 2), 16));
    const linear = channels.map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045
            ? normalized / 12.92
            : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}
function isArchetype(value) {
    return canonical_model_1.SURFACE_ARCHETYPES.some((candidate) => candidate === value);
}
function add(violations, ruleId, subjectId, message) {
    violations.push(Object.freeze({ message, ruleId, subjectId }));
}
function addRatchet(violations, ruleId, subjectId, message) {
    violations.push(Object.freeze({ message, ruleId, subjectId }));
}
