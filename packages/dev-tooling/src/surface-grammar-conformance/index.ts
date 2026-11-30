import {
  STATUS_ROLES,
  SURFACE_ARCHETYPES,
  SURFACE_SLOTS,
} from '@north-star/canonical-model';

type SurfaceArchetype = (typeof SURFACE_ARCHETYPES)[number];

export const SURFACE_GRAMMAR_LIMITS = Object.freeze({
  compactNavigationItems: 5,
  desktopNavigationItems: 7,
  minimumContrastRatio: 4.5,
  minimumTargetPixels: 44,
});

export type SurfaceGrammarRuleId =
  | 'SG001_NO_SURFACES'
  | 'SG002_ARCHETYPE_COVERAGE'
  | 'SG003_REQUIRED_SLOT'
  | 'SG004_DUPLICATE_SLOT'
  | 'SG005_FOCUS_ORDER'
  | 'SG006_STATUS_ROLE'
  | 'SG007_DESKTOP_NAVIGATION_BUDGET'
  | 'SG008_COMPACT_NAVIGATION_BUDGET'
  | 'SG009_COMPACT_SLOT'
  | 'SG010_CONTRAST'
  | 'SG011_TARGET_SIZE'
  | 'SG012_NAVIGATION_REACHABILITY';

export interface SurfaceGrammarViolation {
  readonly message: string;
  readonly ruleId: SurfaceGrammarRuleId;
  readonly subjectId: string;
}

export interface ConformanceSurface {
  readonly archetype: string;
  readonly lifecycle: string;
  readonly slots: readonly {
    readonly orderKey: number;
    readonly slot: string;
    readonly slotId: string;
  }[];
  readonly statusRoles: readonly string[];
  readonly surfaceId: string;
  readonly surfaceRole?: string | null;
  readonly workspace?: {
    readonly membership: 'contextual' | 'operational' | 'setup';
  } | null;
}

export interface ConformanceNavigationSurface {
  readonly kind: 'navigationSurface';
  readonly surfaceId: string;
}

export interface ConformanceNavigationGroup {
  readonly children: readonly ConformanceNavigationEntry[];
  readonly kind: 'navigationGroup';
  readonly label: string;
  readonly navigationId: string;
}

export type ConformanceNavigationEntry =
  ConformanceNavigationGroup | ConformanceNavigationSurface;

export interface ConformanceNavigationTree {
  readonly entries: readonly ConformanceNavigationGroup[];
  readonly kind: 'navigationTree';
}

export interface CompactSurfaceProjection {
  readonly navigationEntryIds: readonly string[];
  readonly surfaces: readonly {
    readonly slots: readonly string[];
    readonly surfaceId: string;
  }[];
}

export interface SurfaceGrammarCheckResult {
  readonly compactSurfacesRead: number;
  readonly surfacesRead: number;
  readonly violations: readonly SurfaceGrammarViolation[];
}

export type ProductSurfaceGrammarRatchetRuleId =
  | 'SGR001_NO_PRODUCT_MODULES'
  | 'SGR002_PRODUCT_MODULE_SET'
  | 'SGR003_VIOLATION_INCREASE'
  | 'SGR004_UNRECORDED_DECREASE';

export interface ProductSurfaceGrammarBaselineEntry {
  readonly moduleId: string;
  readonly packageId: string;
  readonly sourceDirectory: string;
  readonly violationCount: number;
}

export interface ProductSurfaceGrammarObservation {
  readonly moduleId: string;
  readonly packageId: string;
  readonly result: SurfaceGrammarCheckResult;
  readonly sourceDirectory: string;
}

export interface ProductSurfaceGrammarRatchetViolation {
  readonly message: string;
  readonly ruleId: ProductSurfaceGrammarRatchetRuleId;
  readonly subjectId: string;
}

export interface ProductSurfaceGrammarRatchetResult {
  readonly modulesRead: number;
  readonly observations: readonly {
    readonly baselineViolationCount: number | null;
    readonly moduleId: string;
    readonly observedViolationCount: number;
    readonly packageId: string;
    readonly sourceDirectory: string;
  }[];
  readonly violations: readonly ProductSurfaceGrammarRatchetViolation[];
}

export interface ContrastPair {
  readonly background: string;
  readonly foreground: string;
  readonly subjectId: string;
}

export interface TargetMeasurement {
  readonly height: number;
  readonly subjectId: string;
  readonly width: number;
}

export interface AccessibilityCheckResult {
  readonly contrastPairsRead: number;
  readonly targetsRead: number;
  readonly violations: readonly SurfaceGrammarViolation[];
}

export function projectCompactSurfaces(
  surfaces: readonly ConformanceSurface[],
  navigation: ConformanceNavigationTree | null = null,
): CompactSurfaceProjection {
  const active = surfaces.filter((surface) => surface.lifecycle === 'active');
  return Object.freeze({
    navigationEntryIds: Object.freeze(
      topLevelNavigationEntryIds(active, navigation),
    ),
    surfaces: Object.freeze(
      active.map((surface) =>
        Object.freeze({
          slots: Object.freeze(surface.slots.map((slot) => slot.slot)),
          surfaceId: surface.surfaceId,
        }),
      ),
    ),
  });
}

export function checkSurfaceGrammarConformance(
  surfaces: readonly ConformanceSurface[],
  navigation: ConformanceNavigationTree | null = null,
  compact = projectCompactSurfaces(surfaces, navigation),
): SurfaceGrammarCheckResult {
  const active = surfaces.filter((surface) => surface.lifecycle === 'active');
  const violations: SurfaceGrammarViolation[] = [];
  if (active.length === 0) {
    add(
      violations,
      'SG001_NO_SURFACES',
      'package',
      'surface grammar read zero active surfaces',
    );
  }

  const observedArchetypes = new Set(
    active.map((surface) => surface.archetype),
  );
  for (const archetype of SURFACE_ARCHETYPES) {
    // Collections opt in to Board and Map independently of the base grammar.
    if (
      archetype !== 'board' &&
      archetype !== 'resourceTimeline' &&
      archetype !== 'calendar' &&
      archetype !== 'map' &&
      !observedArchetypes.has(archetype)
    ) {
      add(
        violations,
        'SG002_ARCHETYPE_COVERAGE',
        archetype,
        `no active ${archetype} surface was observed`,
      );
    }
  }

  for (const surface of active) {
    if (!isArchetype(surface.archetype)) {
      add(
        violations,
        'SG002_ARCHETYPE_COVERAGE',
        surface.surfaceId,
        `unknown archetype ${surface.archetype}`,
      );
      continue;
    }
    const seen = new Set<string>();
    // SURFACE_SLOTS is exact anatomy. The compiler currently enforces its
    // closed/unique ceiling; conformance owns the required floor until G2-P5d
    // can close the compile-time gap without making the debt unburnable.
    const expectedSlots = SURFACE_SLOTS[surface.archetype];
    for (const requiredSlot of expectedSlots) {
      if (!surface.slots.some((slot) => slot.slot === requiredSlot)) {
        add(
          violations,
          'SG003_REQUIRED_SLOT',
          surface.surfaceId,
          `required slot ${requiredSlot} was not observed`,
        );
      }
    }
    let previousOrderKey = -1;
    for (const slot of surface.slots) {
      if (seen.has(slot.slot)) {
        add(
          violations,
          'SG004_DUPLICATE_SLOT',
          surface.surfaceId,
          `slot ${slot.slot} was observed more than once`,
        );
      }
      seen.add(slot.slot);
      if (slot.orderKey <= previousOrderKey) {
        add(
          violations,
          'SG005_FOCUS_ORDER',
          surface.surfaceId,
          'slot order keys must be strictly increasing in rendered focus order',
        );
      }
      previousOrderKey = slot.orderKey;
    }
    for (const role of surface.statusRoles) {
      if (!STATUS_ROLES.some((candidate) => candidate === role)) {
        add(
          violations,
          'SG006_STATUS_ROLE',
          surface.surfaceId,
          `status ${role} is not a closed role token`,
        );
      }
    }

    const compactSurface = compact.surfaces.find(
      (candidate) => candidate.surfaceId === surface.surfaceId,
    );
    for (const requiredSlot of expectedSlots) {
      if (!compactSurface?.slots.includes(requiredSlot)) {
        add(
          violations,
          'SG009_COMPACT_SLOT',
          surface.surfaceId,
          `compact projection omitted required slot ${requiredSlot}`,
        );
      }
    }
  }

  const desktopNavigationEntryIds = topLevelNavigationEntryIds(
    active,
    navigation,
  );
  const expectedNavigationSurfaceIds = active
    .filter(isNavigationSurface)
    .map((surface) => surface.surfaceId)
    .sort();
  const observedNavigationSurfaceIds = navigation
    ? navigation.entries.flatMap(navigationSurfaceIds).sort()
    : [...expectedNavigationSurfaceIds];
  if (
    observedNavigationSurfaceIds.length !==
      new Set(observedNavigationSurfaceIds).size ||
    observedNavigationSurfaceIds.length !==
      expectedNavigationSurfaceIds.length ||
    observedNavigationSurfaceIds.some(
      (surfaceId, index) => surfaceId !== expectedNavigationSurfaceIds[index],
    )
  ) {
    add(
      violations,
      'SG012_NAVIGATION_REACHABILITY',
      'navigation',
      'compiled navigation must reach every active navigation surface exactly once',
    );
  }
  if (
    compact.navigationEntryIds.length !== desktopNavigationEntryIds.length ||
    compact.navigationEntryIds.some(
      (entryId, index) => entryId !== desktopNavigationEntryIds[index],
    )
  ) {
    add(
      violations,
      'SG012_NAVIGATION_REACHABILITY',
      'compact-navigation',
      'compact navigation must retain every compiled top-level entry in order',
    );
  }

  const desktopNavigationItems = desktopNavigationEntryIds.length;
  if (desktopNavigationItems > SURFACE_GRAMMAR_LIMITS.desktopNavigationItems) {
    add(
      violations,
      'SG007_DESKTOP_NAVIGATION_BUDGET',
      'navigation',
      `desktop navigation observed ${desktopNavigationItems} items; maximum is ${SURFACE_GRAMMAR_LIMITS.desktopNavigationItems}`,
    );
  }
  if (
    compact.navigationEntryIds.length >
    SURFACE_GRAMMAR_LIMITS.compactNavigationItems
  ) {
    add(
      violations,
      'SG008_COMPACT_NAVIGATION_BUDGET',
      'navigation',
      `compact navigation observed ${compact.navigationEntryIds.length} items; maximum is ${SURFACE_GRAMMAR_LIMITS.compactNavigationItems}`,
    );
  }

  return Object.freeze({
    compactSurfacesRead: compact.surfaces.length,
    surfacesRead: active.length,
    violations: Object.freeze(violations),
  });
}

function topLevelNavigationEntryIds(
  active: readonly ConformanceSurface[],
  navigation: ConformanceNavigationTree | null,
): string[] {
  return navigation
    ? navigation.entries.map((entry) => entry.navigationId)
    : active.filter(isNavigationSurface).map((surface) => surface.surfaceId);
}

function navigationSurfaceIds(entry: ConformanceNavigationEntry): string[] {
  return entry.kind === 'navigationSurface'
    ? [entry.surfaceId]
    : entry.children.flatMap(navigationSurfaceIds);
}

function isNavigationSurface(surface: ConformanceSurface): boolean {
  // Product navigation is workflow-scoped: List is an entity entry and its
  // Record and form siblings stay reachable from within it. A typed contextual
  // workspace surface is reached from its owner or a deep link and therefore
  // does not become a database-style menu entry. Home and Task are direct
  // shell entries because neither has an in-surface parent route.
  if (surface.workspace?.membership === 'contextual') return false;
  return (
    surface.surfaceRole === 'list' ||
    (surface.archetype === 'list' && surface.surfaceRole == null) ||
    (surface.archetype === 'home' && surface.surfaceRole == null) ||
    (surface.archetype === 'task' && surface.surfaceRole == null)
  );
}

export function checkProductSurfaceGrammarRatchet(
  observations: readonly ProductSurfaceGrammarObservation[],
  baseline: readonly ProductSurfaceGrammarBaselineEntry[],
): ProductSurfaceGrammarRatchetResult {
  const violations: ProductSurfaceGrammarRatchetViolation[] = [];
  if (observations.length === 0) {
    addRatchet(
      violations,
      'SGR001_NO_PRODUCT_MODULES',
      'product',
      'surface grammar ratchet read zero compiled product modules',
    );
  }
  if (observations.length !== baseline.length) {
    addRatchet(
      violations,
      'SGR002_PRODUCT_MODULE_SET',
      'product',
      `expected ${baseline.length} compiled product modules; observed ${observations.length}`,
    );
  }

  const baselineByPackageId = new Map(
    baseline.map((entry) => [entry.packageId, entry]),
  );
  const observedByPackageId = new Map(
    observations.map((entry) => [entry.packageId, entry]),
  );

  for (const expected of baseline) {
    const observed = observedByPackageId.get(expected.packageId);
    if (
      !observed ||
      observed.moduleId !== expected.moduleId ||
      observed.sourceDirectory !== expected.sourceDirectory
    ) {
      addRatchet(
        violations,
        'SGR002_PRODUCT_MODULE_SET',
        expected.packageId,
        `expected compiled product module ${expected.moduleId} from packages/domain/src/${expected.sourceDirectory}`,
      );
      continue;
    }

    const count = observed.result.violations.length;
    if (count > expected.violationCount) {
      addRatchet(
        violations,
        'SGR003_VIOLATION_INCREASE',
        expected.moduleId,
        `surface grammar violations increased from ${expected.violationCount} to ${count}`,
      );
    } else if (count < expected.violationCount) {
      addRatchet(
        violations,
        'SGR004_UNRECORDED_DECREASE',
        expected.moduleId,
        `surface grammar violations decreased from ${expected.violationCount} to ${count} without a baseline update`,
      );
    }
  }

  for (const observed of observations) {
    if (!baselineByPackageId.has(observed.packageId)) {
      addRatchet(
        violations,
        'SGR002_PRODUCT_MODULE_SET',
        observed.packageId,
        `compiled module ${observed.moduleId} from ${observed.sourceDirectory} is absent from the reviewed baseline`,
      );
    }
  }

  return Object.freeze({
    modulesRead: observations.length,
    observations: Object.freeze(
      observations.map((observation) =>
        Object.freeze({
          baselineViolationCount:
            baselineByPackageId.get(observation.packageId)?.violationCount ??
            null,
          moduleId: observation.moduleId,
          observedViolationCount: observation.result.violations.length,
          packageId: observation.packageId,
          sourceDirectory: observation.sourceDirectory,
        }),
      ),
    ),
    violations: Object.freeze(violations),
  });
}

export function formatProductSurfaceGrammarRatchet(
  result: ProductSurfaceGrammarRatchetResult,
): string {
  const counts = result.observations
    .map(
      (observation) =>
        `${observation.sourceDirectory}=${observation.observedViolationCount}/${observation.baselineViolationCount ?? 'unrecorded'}`,
    )
    .join(', ');
  const observation = `${result.modulesRead} compiled product modules read${counts.length > 0 ? `; ${counts}` : ''}`;
  return result.violations.length === 0
    ? `product surface grammar ratchet: PASS (${observation})`
    : `product surface grammar ratchet: FAIL (${observation}; ${result.violations.length} ratchet violations)`;
}

export function checkSurfaceAccessibility(
  contrastPairs: readonly ContrastPair[],
  targets: readonly TargetMeasurement[],
): AccessibilityCheckResult {
  const violations: SurfaceGrammarViolation[] = [];
  for (const pair of contrastPairs) {
    const ratio = contrastRatio(pair.foreground, pair.background);
    if (ratio < SURFACE_GRAMMAR_LIMITS.minimumContrastRatio) {
      add(
        violations,
        'SG010_CONTRAST',
        pair.subjectId,
        `contrast ratio ${ratio.toFixed(2)} is below ${SURFACE_GRAMMAR_LIMITS.minimumContrastRatio.toFixed(1)}`,
      );
    }
  }
  for (const target of targets) {
    if (
      target.width < SURFACE_GRAMMAR_LIMITS.minimumTargetPixels ||
      target.height < SURFACE_GRAMMAR_LIMITS.minimumTargetPixels
    ) {
      add(
        violations,
        'SG011_TARGET_SIZE',
        target.subjectId,
        `target measured ${target.width}x${target.height}px; minimum is ${SURFACE_GRAMMAR_LIMITS.minimumTargetPixels}x${SURFACE_GRAMMAR_LIMITS.minimumTargetPixels}px`,
      );
    }
  }
  return Object.freeze({
    contrastPairsRead: contrastPairs.length,
    targetsRead: targets.length,
    violations: Object.freeze(violations),
  });
}

export function contrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = luminance(foreground);
  const backgroundLuminance = luminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

export function formatSurfaceGrammarResult(
  label: string,
  result: SurfaceGrammarCheckResult,
): string {
  const observation = `${result.surfacesRead} active surfaces read; ${result.compactSurfacesRead} compact surfaces read`;
  return result.violations.length === 0
    ? `${label}: PASS (${observation})`
    : `${label}: FAIL (${observation}; ${result.violations.length} violations)`;
}

function luminance(color: string): number {
  const match = color.match(/^#([0-9a-f]{6})$/i);
  if (!match?.[1]) throw new Error(`unsupported conformance color ${color}`);
  const channels = [0, 2, 4].map((offset) =>
    Number.parseInt(match[1]!.slice(offset, offset + 2), 16),
  );
  const linear = channels.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
}

function isArchetype(value: string): value is SurfaceArchetype {
  return SURFACE_ARCHETYPES.some((candidate) => candidate === value);
}

function add(
  violations: SurfaceGrammarViolation[],
  ruleId: SurfaceGrammarRuleId,
  subjectId: string,
  message: string,
): void {
  violations.push(Object.freeze({ message, ruleId, subjectId }));
}

function addRatchet(
  violations: ProductSurfaceGrammarRatchetViolation[],
  ruleId: ProductSurfaceGrammarRatchetRuleId,
  subjectId: string,
  message: string,
): void {
  violations.push(Object.freeze({ message, ruleId, subjectId }));
}
