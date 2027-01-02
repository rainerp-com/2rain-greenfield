import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

export interface SurfaceContractViolation {
  file: string;
  message: string;
  ruleId:
    | 'SURF001_RUNTIME_BYPASS'
    | 'SURF002_COMPONENT_VOCABULARY'
    | 'SURF003_RUNTIME_AUTHORITY'
    | 'UX001_SKILL_SHAPE'
    | 'UX002_PLAN_PIN'
    | 'UX003_VOCABULARY_DRIFT'
    | 'UX004_RUNTIME_PIN';
}

export interface SurfaceContractCheckResult {
  violations: SurfaceContractViolation[];
}

interface UxGrammarPin {
  archetypes: string[];
  componentPolicy: string;
  components: string[];
  definitionSource: string;
  planSections: string[];
  runtimeEntrypoint: string;
  schemaVersion: string;
  slots: Record<string, string[]>;
  statusRoles: string[];
}

const paths = Object.freeze({
  appServer: 'apps/web/src/app-server.ts',
  canonicalConstants: 'packages/canonical-model/src/constants.ts',
  componentRegistry: 'apps/web/src/component-registry.ts',
  board: 'apps/web/src/board.ts',
  calendar: 'apps/web/src/calendar.ts',
  workPlan: 'apps/web/src/work-plan.ts',
  mapView: 'apps/web/src/map-view.ts',
  controlSemantics: 'apps/web/src/control-semantics.ts',
  documentEditor: 'apps/web/src/document-editor.ts',
  editorControls: 'apps/web/src/editor-controls.ts',
  plan: 'docs/greenfield-north-star-erp-platform-plan.md',
  skill: '.agents/skills/ux-grammar/SKILL.md',
  surfaceContract: 'apps/web/src/surface-contract.ts',
  surfaceComposition: 'apps/web/src/surface-composition.ts',
  surfaceLauncher: 'apps/web/src/surface-launcher.ts',
  surfaceRuntime: 'apps/web/src/surface-runtime.ts',
  workspaceEntry: 'apps/web/src/workspace-entry.ts',
});

const expectedPinIdentity = Object.freeze({
  componentPolicy: 'closed-own-entry-only',
  definitionSource: 'RequestRuntimeView.projections.surface',
  planSections: Object.freeze(['8.5', '8.6']),
  runtimeEntrypoint: 'apps/web/src/surface-runtime.ts#renderSurfaceRuntime',
  schemaVersion: 'northstar.ux-grammar-pin/v1',
});

const planSlotAnchors = Object.freeze({
  activity: 'activity rail',
  breadcrumb: 'breadcrumb',
  bulkActions: 'bulk bar',
  calendarEntries: 'dated entries and continuation links',
  dateNavigator: 'date navigator',
  stageSelector: 'stage selector',
  mapCanvas: 'map canvas',
  stopList: 'stop list',
  columns: 'stage columns',
  childTables: 'child tables',
  commandBar: 'command bar',
  dataGrid: 'spreadsheet-grade grid',
  decision: 'one decision per screen',
  draftBanner: 'visible draft banner',
  exceptions: 'exception cards',
  keyFacts: 'key facts',
  modeSwitch: 'operate/customize mode switch',
  primaryAction: 'large touch targets',
  properties: 'right properties drawer',
  publishDiff: 'publish diff',
  savedViews: 'saved-view tabs',
  scanInput: 'scan-first input',
  sections: 'sections',
  selection: 'edit-in-place selection',
  setupChecklist: 'setup checklist',
  title: 'title',
  titleStatus: 'title + status chip',
} satisfies Record<string, string>);

export function checkUxGrammarPin(
  rootDirectory: string,
): SurfaceContractCheckResult {
  const root = resolve(rootDirectory);
  const violations: SurfaceContractViolation[] = [];
  const skill = readRequired(
    root,
    paths.skill,
    'UX001_SKILL_SHAPE',
    violations,
  );
  const plan = readRequired(root, paths.plan, 'UX002_PLAN_PIN', violations);
  const canonical = readRequired(
    root,
    paths.canonicalConstants,
    'UX003_VOCABULARY_DRIFT',
    violations,
  );
  const surfaceContract = readRequired(
    root,
    paths.surfaceContract,
    'UX004_RUNTIME_PIN',
    violations,
  );
  const surfaceRuntime = readRequired(
    root,
    paths.surfaceRuntime,
    'UX004_RUNTIME_PIN',
    violations,
  );
  const appServer = readRequired(
    root,
    paths.appServer,
    'UX004_RUNTIME_PIN',
    violations,
  );
  const componentRegistry = readRequired(
    root,
    paths.componentRegistry,
    'UX004_RUNTIME_PIN',
    violations,
  );

  if (
    skill === undefined ||
    plan === undefined ||
    canonical === undefined ||
    surfaceContract === undefined ||
    surfaceRuntime === undefined ||
    appServer === undefined ||
    componentRegistry === undefined
  ) {
    return result(violations);
  }

  checkSkillShape(skill, violations);
  const pin = parseSkillPin(skill, violations);
  if (!pin) return result(violations);

  checkPlanPin(plan, pin, violations);
  checkVocabularyPin(
    canonical,
    surfaceContract,
    componentRegistry,
    pin,
    violations,
  );
  checkRuntimePin(
    surfaceContract,
    surfaceRuntime,
    appServer,
    componentRegistry,
    pin,
    violations,
  );
  return result(violations);
}

export function checkSurfaceRuntimeSeam(
  rootDirectory: string,
): SurfaceContractCheckResult {
  const root = resolve(rootDirectory);
  const violations: SurfaceContractViolation[] = [];
  const skill = readRequired(
    root,
    paths.skill,
    'SURF003_RUNTIME_AUTHORITY',
    violations,
  );
  const surfaceRuntime = readRequired(
    root,
    paths.surfaceRuntime,
    'SURF003_RUNTIME_AUTHORITY',
    violations,
  );
  const appServer = readRequired(
    root,
    paths.appServer,
    'SURF003_RUNTIME_AUTHORITY',
    violations,
  );
  const componentRegistry = readRequired(
    root,
    paths.componentRegistry,
    'SURF003_RUNTIME_AUTHORITY',
    violations,
  );

  if (
    skill === undefined ||
    surfaceRuntime === undefined ||
    appServer === undefined ||
    componentRegistry === undefined
  ) {
    return result(violations);
  }

  const pin = parseSkillPin(skill, violations);
  if (!pin) return result(violations);

  checkRuntimeAuthority(
    surfaceRuntime,
    appServer,
    componentRegistry,
    violations,
  );
  checkRegisteredComponents(componentRegistry, pin, violations);
  scanForBypass(root, violations);
  return result(violations);
}

export function formatSurfaceContractViolations(
  label: string,
  check: SurfaceContractCheckResult,
): string {
  if (check.violations.length === 0) return `${label}: PASS`;
  return [
    `${label}: FAIL (${check.violations.length} violations)`,
    ...check.violations.map(
      (violation) =>
        `${violation.file} [${violation.ruleId}] ${violation.message}`,
    ),
  ].join('\n');
}

function checkSkillShape(
  skill: string,
  violations: SurfaceContractViolation[],
): void {
  if (!skill.startsWith('---\n')) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'skill frontmatter must be the first bytes in the file',
    );
    return;
  }
  const end = skill.indexOf('\n---\n', 4);
  if (end < 0) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'skill frontmatter must have a closing delimiter',
    );
    return;
  }
  const frontmatter = skill.slice(4, end);
  if (!/^name:\s*ux-grammar\s*$/m.test(frontmatter)) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'skill frontmatter must name ux-grammar',
    );
  }
  if (!/^description:\s*\S/m.test(frontmatter)) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'skill frontmatter must contain a non-empty description',
    );
  }
  const compactSkill = skill.replaceAll('`', '').replace(/\s+/g, ' ');
  const requiredGuidance = [
    'Users customize content, never grammar',
    'Every screen renders through SurfaceRuntime from a compiled SurfaceDefinition',
    'No bespoke route or React screen for ordinary reads/writes',
    'Status colors resolve only from role tokens',
    'Weight matches consequence',
  ];
  if (requiredGuidance.some((fragment) => !compactSkill.includes(fragment))) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'skill must retain the binding G1 guidance anchors',
    );
  }
}

function parseSkillPin(
  skill: string,
  violations: SurfaceContractViolation[],
): UxGrammarPin | undefined {
  const match = skill.match(
    /<!-- ux-grammar-contract:start -->\s*```json\s*([\s\S]*?)\s*```\s*<!-- ux-grammar-contract:end -->/,
  );
  if (!match?.[1]) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'skill must contain one machine-readable ux-grammar contract block',
    );
    return undefined;
  }

  let value: unknown;
  try {
    value = JSON.parse(match[1]);
  } catch {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'ux-grammar contract block must be valid JSON',
    );
    return undefined;
  }
  if (!isRecord(value)) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'ux-grammar contract block must be a JSON object',
    );
    return undefined;
  }

  const requiredKeys = [
    'archetypes',
    'componentPolicy',
    'components',
    'definitionSource',
    'planSections',
    'runtimeEntrypoint',
    'schemaVersion',
    'slots',
    'statusRoles',
  ];
  if (!sameStrings(Object.keys(value).sort(), requiredKeys)) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'ux-grammar contract keys must match the versioned G1 shape exactly',
    );
    return undefined;
  }
  if (
    !isStringArray(value.archetypes) ||
    typeof value.componentPolicy !== 'string' ||
    !isStringArray(value.components) ||
    typeof value.definitionSource !== 'string' ||
    !isStringArray(value.planSections) ||
    typeof value.runtimeEntrypoint !== 'string' ||
    typeof value.schemaVersion !== 'string' ||
    !isStringArrayRecord(value.slots) ||
    !isStringArray(value.statusRoles)
  ) {
    add(
      violations,
      paths.skill,
      'UX001_SKILL_SHAPE',
      'ux-grammar contract values must match the versioned G1 types',
    );
    return undefined;
  }

  return {
    archetypes: value.archetypes,
    componentPolicy: value.componentPolicy,
    components: value.components,
    definitionSource: value.definitionSource,
    planSections: value.planSections,
    runtimeEntrypoint: value.runtimeEntrypoint,
    schemaVersion: value.schemaVersion,
    slots: value.slots,
    statusRoles: value.statusRoles,
  };
}

function checkPlanPin(
  plan: string,
  pin: UxGrammarPin,
  violations: SurfaceContractViolation[],
): void {
  const section85 = section(plan, '### 8.5 Binding UX grammar', '### 8.6');
  const section86 = section(
    plan,
    '### 8.6 Grammar encoding and enforcement',
    '## 9.',
  );
  if (
    !sameStrings(pin.planSections, expectedPinIdentity.planSections) ||
    section85 === undefined ||
    section86 === undefined
  ) {
    add(
      violations,
      paths.plan,
      'UX002_PLAN_PIN',
      'skill must pin existing plan sections 8.5 and 8.6',
    );
    return;
  }

  const compact85 = section85.replace(/\s+/g, ' ');
  const compact86 = section86.replace(/\s+/g, ' ');

  const required85 = [
    'users customize content, never grammar',
    'one three-part shell',
    'one global status-color grammar',
    'weight matches consequence',
  ];
  const required86 = [
    'every screen renders through SurfaceRuntime from a compiled definition',
    'Unknown archetypes, slots, or status roles fail compilation',
    'drift between document, skill, and code fails CI',
  ];
  const planStatusRoles = statusRolesFromPlan(compact85);
  const planSlotsMatch = pin.archetypes.every((archetype) => {
    const row = fixedAnatomyRow(section85, archetype);
    const slots = pin.slots[archetype];
    return (
      row !== undefined &&
      slots !== undefined &&
      slots.every((slot) => {
        const anchor = planSlotAnchors[slot as keyof typeof planSlotAnchors];
        return anchor !== undefined && row.includes(anchor);
      })
    );
  });
  if (
    required85.some((fragment) => !compact85.includes(fragment)) ||
    required86.some((fragment) => !compact86.includes(fragment)) ||
    !planStatusRoles ||
    !sameSet(planStatusRoles, pin.statusRoles) ||
    !planSlotsMatch ||
    pin.archetypes.some(
      (archetype) => !section85.includes(`| ${capitalize(archetype)} |`),
    )
  ) {
    add(
      violations,
      paths.plan,
      'UX002_PLAN_PIN',
      'plan 8.5-8.6 no longer contains the pinned grammar anchors',
    );
  }
}

function checkVocabularyPin(
  canonical: string,
  surfaceContract: string,
  componentRegistry: string,
  pin: UxGrammarPin,
  violations: SurfaceContractViolation[],
): void {
  const canonicalArchetypes = stringArray(
    canonical,
    /export const SURFACE_ARCHETYPES = \[([\s\S]*?)\] as const;/,
  );
  const canonicalStatusRoles = stringArray(
    canonical,
    /export const STATUS_ROLES = \[([\s\S]*?)\] as const;/,
  );
  const runtimeArchetypes = stringArray(
    surfaceContract,
    /const archetypes = \[([\s\S]*?)\] as const;/,
  );
  const runtimeStatusRoles = stringArray(
    surfaceContract,
    /const statusRoles = \[([\s\S]*?)\] as const;/,
  );
  const canonicalSlots = slotVocabulary(canonical, pin.archetypes, false);
  const runtimeSlots = slotVocabulary(surfaceContract, pin.archetypes, true);
  const components = registeredComponentIds(componentRegistry);

  if (
    !canonicalArchetypes ||
    !runtimeArchetypes ||
    !sameSet(pin.archetypes, canonicalArchetypes) ||
    !sameSet(pin.archetypes, runtimeArchetypes)
  ) {
    add(
      violations,
      paths.skill,
      'UX003_VOCABULARY_DRIFT',
      'skill, canonical model, and SurfaceRuntime archetypes must match',
    );
  }
  if (
    !canonicalStatusRoles ||
    !runtimeStatusRoles ||
    !sameSet(pin.statusRoles, canonicalStatusRoles) ||
    !sameSet(pin.statusRoles, runtimeStatusRoles)
  ) {
    add(
      violations,
      paths.skill,
      'UX003_VOCABULARY_DRIFT',
      'skill, canonical model, and SurfaceRuntime status roles must match',
    );
  }
  if (
    !canonicalSlots ||
    !runtimeSlots ||
    !sameSlotVocabulary(pin.slots, canonicalSlots) ||
    !sameSlotVocabulary(pin.slots, runtimeSlots)
  ) {
    add(
      violations,
      paths.skill,
      'UX003_VOCABULARY_DRIFT',
      'skill, canonical model, and SurfaceRuntime slots must match',
    );
  }
  if (!components || !sameStrings([...pin.components].sort(), components)) {
    add(
      violations,
      paths.skill,
      'UX003_VOCABULARY_DRIFT',
      'skill component vocabulary must match the closed G1 registry',
    );
  }
}

function checkRuntimePin(
  surfaceContract: string,
  surfaceRuntime: string,
  appServer: string,
  componentRegistry: string,
  pin: UxGrammarPin,
  violations: SurfaceContractViolation[],
): void {
  const identityMatches =
    pin.schemaVersion === expectedPinIdentity.schemaVersion &&
    pin.runtimeEntrypoint === expectedPinIdentity.runtimeEntrypoint &&
    pin.definitionSource === expectedPinIdentity.definitionSource &&
    pin.componentPolicy === expectedPinIdentity.componentPolicy;
  const codeMatches =
    surfaceContract.includes('const projection = view.projections.surface;') &&
    surfaceRuntime.includes('export function renderSurfaceRuntime(') &&
    surfaceRuntime.includes('assertRequestRuntimeView(view);') &&
    surfaceRuntime.includes('readCompiledSurfaceManifest(view)') &&
    surfaceRuntime.includes('renderRegisteredSurfaceComponent({') &&
    appServer.includes('entry.run({ headers: request.headers }, (view) =>') &&
    appServer.includes('renderSurfaceRuntime(view, url.href)') &&
    componentRegistry.includes('Object.hasOwn(');
  if (!identityMatches || !codeMatches) {
    add(
      violations,
      paths.skill,
      'UX004_RUNTIME_PIN',
      'skill runtime authority pin must match the issued-view SurfaceRuntime seam',
    );
  }
}

function checkRuntimeAuthority(
  surfaceRuntime: string,
  appServer: string,
  componentRegistry: string,
  violations: SurfaceContractViolation[],
): void {
  const runtimeRequired = [
    'assertRequestRuntimeView(view);',
    'readCompiledSurfaceManifest(view)',
    'renderRegisteredSurfaceComponent({',
  ];
  const runtimeForbidden = [
    /ActiveReleasePointer/,
    /TenantRelease/,
    /readFileSync/,
    /process\.env/,
  ];
  if (
    runtimeRequired.some((fragment) => !surfaceRuntime.includes(fragment)) ||
    runtimeForbidden.some((pattern) => pattern.test(surfaceRuntime)) ||
    !appServer.includes('entry.run({ headers: request.headers }, (view) =>') ||
    !appServer.includes('renderSurfaceRuntime(view, url.href)') ||
    !componentRegistry.includes('Object.hasOwn(') ||
    /registerSurfaceComponent|new Map\s*</.test(componentRegistry)
  ) {
    add(
      violations,
      paths.surfaceRuntime,
      'SURF003_RUNTIME_AUTHORITY',
      'browser surfaces must use one issued view and the closed SurfaceRuntime registry',
    );
  }
}

function checkRegisteredComponents(
  componentRegistry: string,
  pin: UxGrammarPin,
  violations: SurfaceContractViolation[],
): void {
  const actual = registeredComponentIds(componentRegistry);
  if (!actual || !sameStrings(actual, [...pin.components].sort())) {
    add(
      violations,
      paths.componentRegistry,
      'SURF002_COMPONENT_VOCABULARY',
      'registered components must match the closed ux-grammar G1 vocabulary',
    );
  }
}

function scanForBypass(
  root: string,
  violations: SurfaceContractViolation[],
): void {
  const sourceRoot = join(root, 'apps/web');
  if (!existsSync(sourceRoot)) {
    add(
      violations,
      'apps/web',
      'SURF003_RUNTIME_AUTHORITY',
      'web production source directory is missing',
    );
    return;
  }
  const allowedMarkup = new Set<string>([
    // Generic v6 interpreters delegated only by SurfaceRuntime and its
    // registry: compositions, and a launcher Task's tiles and scan box.
    paths.surfaceComposition,
    paths.surfaceLauncher,
    // ADR-0036 permits this static provider document on the dedicated map host.
    // Its frame receives a public camera and has no SurfaceRuntime authority.
    'apps/web/src/google-basemap.ts',
    // CODE-SCREEN-1: a saved view drawn by a company's own program: the frame
    // on the list page, called by surface-runtime.ts, and the sandboxed page in
    // it, which app-server.ts answers with rows surface-runtime.ts has read. It
    // is handed values; it has no view, no gateway and no surface authority.
    'apps/web/src/drawings.ts',
    paths.mapView,
    paths.board,
    paths.calendar,
    // SHOP-PLAN-1: the calendar's own part for a planned-work source, called
    // by calendar.ts alone; no surface authority of its own.
    paths.workPlan,
    paths.componentRegistry,
    paths.documentEditor,
    // The editor's own typed controls, consumed only by the generic editor.
    paths.editorControls,
    // Choice, default and decimal semantics shared by the editor's controls
    // and the composition interpreter's Task inputs, so neither re-implements them.
    paths.controlSemantics,
    paths.surfaceRuntime,
    // FILES-DROPZONE-1: the generic files-field block, rendered only through
    // the component registry's record page and form; no surface authority.
    'apps/web/src/files-fields.ts',
    // CONTRACT-DRAFT-1: the "Document to sign" controls of the signed-in
    // Builder form, rendered only through the component registry (by
    // BOOKED-STAGES-1); no surface authority.
    'apps/web/src/staff-contract-fields.ts',
    // MOVE-IN-BOOKS-1: the "Change Kept at" panel of a record's page, imported
    // only by surface-runtime.ts; no surface authority of its own.
    'apps/web/src/place-change.ts',
    // LINK-SET-LATER-S3: the "Change customer" page of a record's link, imported
    // by surface-runtime.ts (app-server.ts takes only its parameter's name); no
    // surface authority of its own.
    // BUTTON-ACTS-1: the one form and review of every act behind a company's own
    // button, drawn by the kind of part.
    'apps/web/src/step-button.ts',
    // OUTSIDE-1-B1: one question of the catalogue on a company's own page, drawn
    // by the kind of each ask with the boxes of the file above.
    'apps/web/src/try-it.ts',
    // OUTSIDE-1: any page made of parts for people outside, its words, and the
    // preview of it for staff.
    'apps/web/src/outside-parts.ts',
    'apps/web/src/outside-words.ts',
    'apps/web/src/outside-page.ts',
    // The attributes by which a page answers to the company's look.
    'apps/web/src/look-attributes.ts',
    // OUTSIDE-1-C6: any form on such a page, by the kind of each box.
    'apps/web/src/outside-form-parts.ts',
    // OUTSIDE-1, E: the page of any rule on how long something is kept and of one
    // record it holds, rendered only by surface-runtime.ts; it reads nothing.
    'apps/web/src/erasing-page.ts',
    // BOOKS-START-1: the one form, proposal and progress of every ready-made
    // set, a company's own too; imported only by surface-runtime.ts.
    'apps/web/src/ready-set-screen.ts',
    // TICK-ACT-1: the one review of every action on ticked rows, imported only
    // by surface-runtime.ts; it writes values with the interpreter's own words.
    'apps/web/src/tick-actions.ts',
    // NEW-BESIDE-1: the "+ New" button of a link and the words around a small
    // form, drawn for the runtime, its registry, the composition, the editor and
    // the one form of a button; the small form itself is the registry's own.
    'apps/web/src/new-beside.ts',
    // Its window, a part of the page script (surface-client.ts): a frame with
    // that form and a way out. It holds no field and reads no record.
    'apps/web/src/new-beside-client.ts',
    // PAY-FILE-1: the presses beside a saved view that keeps its files, imported
    // only by surface-runtime.ts, which hands in the kind of every value; no
    // surface authority of its own.
    'apps/web/src/list-file-pages.ts',
    // SCAN-1: the window that reads a code with the camera, sent by the app server
    // alone. It shows no record and has no way to ask for one.
    'apps/web/src/scan-camera.ts',
    // BULK-1: the same button done to all records that match, imported only by
    // surface-runtime.ts and component-registry.ts; no surface authority.
    'apps/web/src/bulk-pages.ts',
    'apps/web/src/link-change.ts',
    // IMPORT-FILE-1: the page that brings a file into a list and the line that
    // names the file on a record's page, imported only by surface-runtime.ts and
    // component-registry.ts; no surface authority of its own.
    'apps/web/src/file-import-page.ts',
    // EXCEL-IN-1: the steps of the same page where a file is a job of many
    // rows, imported only by file-import-page.ts and surface-runtime.ts.
    'apps/web/src/file-job-page.ts',
    // Ratified 2026-11-17 (CUSTOMIZE slice 3; orchestrator under the owner's
    // standing rule, owner may veto): the local-demo-only Customize screen,
    // served by the app server at /?customize. Not an alternate surface
    // authority; the §8.5 builder replaces it.
    'apps/web/src/customize-screen.ts',
    // ARRANGE-MENU-1's control of a declarative form (things in named groups)
    // and its script, imported only by customize-screen.ts; same exception.
    'apps/web/src/places-form.ts',
    'apps/web/src/places-client.ts',
    // The Customize screen's formula editor (UNIVERSAL-CALCULATIONS-1) and
    // collect form (BILLABLE-SOURCES-1), split out of customize-screen.ts and
    // imported only by it; same local-demo exception (batch 245).
    'apps/web/src/customize-formula.ts',
    // INVOICE-WORDS-1: the one words control those forms and Customize share.
    'apps/web/src/customize-line-words.ts',
    'apps/web/src/customize-collect-form.ts',
    // SCREENS-UPGRADE-1: the marks, buttons and drop-downs of a record page's
    // own look, called by the registry and the composition alone.
    'apps/web/src/page-look.ts',
    // SCREENS-UPGRADE-1's “Looks and rules” form, imported only by
    // customize-screen.ts; same exception.
    'apps/web/src/customize-page-look.ts',
    // SMART-LIST-1's rows of a condition, moved out of customize-screen.ts so
    // that this form asks in the same ones; imported by those two alone.
    'apps/web/src/customize-condition.ts',
    // OUTSIDE-1-A3's questions on a rule form, imported only by
    // customize-screen.ts and its rule forms (record-fact-forms.ts); the same.
    'apps/web/src/linked-has-forms.ts',
    // UPGRADE-REPAIR-1's notice of a new version, imported only by
    // customize-screen.ts; the same.
    'apps/web/src/customize-upgrade-answers.ts',
    // CHANGE-JOIN-1's page of one live change, imported only by
    // customize-screen.ts; the same.
    'apps/web/src/customize-live-change.ts',
    // START-UNDO-1's form, imported only by customize-screen.ts; the same.
    'apps/web/src/customize-press-undo-form.ts',
    // STARTER-2's panel of the starter app, imported only by
    // customize-screen.ts; the same.
    'apps/web/src/customize-starter.ts',
    // BOOKS-REPORT-1's report form and its conditions, imported only by
    // customize-screen.ts; the same.
    'apps/web/src/customize-source-report.ts',
    'apps/web/src/customize-source-condition.ts',
    // BOOKS-REPORT-1: the tables of a report over a source, for the one report
    // page of SurfaceRuntime (and its address, by grouped-report.ts); no
    // surface authority of its own.
    'apps/web/src/source-report.ts',
    // REPORT-TWO-1: the same page where the report has two sides, how a figure
    // is written, and the part of the form for the second side; the same.
    'apps/web/src/source-beside.ts',
    'apps/web/src/figure-text.ts',
    'apps/web/src/customize-source-beside.ts',
    'apps/web/src/customize-source-inputs.ts',
    // EXPLAIN-1: what changed, on that same page, and its part of the form; the
    // same.
    'apps/web/src/source-explain.ts',
    'apps/web/src/customize-source-explain.ts',
    // CLOSE-LIST-1: what a press waits for and the reason to go past it, inside
    // the yes of SurfaceRuntime and of the composition; imported by those two
    // alone, no form or page of its own.
    'apps/web/src/ready-before-page.ts',
    // YEAR-SLIPS-1: the look at the papers such a report makes and the links to
    // their files, for that same page of SurfaceRuntime; the same.
    'apps/web/src/row-papers.ts',
    // LINES-MOVE-1's form, the same.
    'apps/web/src/customize-line-move-form.ts',
    // OUTSIDE-1-A5: the parts of the button forms for lists and answers.
    'apps/web/src/customize-button-lists-form.ts',
    // OUTSIDE-1-A6: which files such a button takes along.
    'apps/web/src/customize-button-files-form.ts',
    // SALES-TAX-T3A's sales tax form, imported only by customize-screen.ts;
    // same local-demo exception.
    'apps/web/src/customize-sales-tax-form.ts',
    // SALES-TAX-T4A's tax rules form, the same.
    'apps/web/src/customize-tax-rules-form.ts',
    // SHOP-PLAN-1's work plan form, imported only by customize-screen.ts;
    // same local-demo exception.
    'apps/web/src/work-plan-form.ts',
    // POSTING-RULES-3's posting rule form, imported only by
    // customize-screen.ts; same local-demo exception (BATCH-249C).
    'apps/web/src/customize-posting-rule.ts',
    // CHAT-BLOCK-1: the parts that show rows of a source by their form, drawn
    // by the registry for a record page and a role's page, and the place at the
    // side that holds such parts. No surface authority of their own, and no
    // business data: the script asks the door of the source as the person.
    'apps/web/src/live-parts.ts',
    'apps/web/src/side-place.ts',
    // PAGES-1: any page of the company's own around its parts, and an answer
    // to a frame of ours. The parts are drawn by SurfaceRuntime and its
    // registry; this file reads nothing.
    'apps/web/src/own-page.ts',
    // PAGES-1: the scripts of a company's own page. They ask one yes-or-no in a
    // dialog of two buttons and place what the server drew; no form, no press
    // and no business data is theirs.
    'apps/web/src/own-page-client.ts',
  ]);
  const allowedSurfaceConsumers = new Set<string>([
    paths.controlSemantics,
    // Shared field formatting reads compiled metadata without rendering a slot.
    'apps/web/src/field-value-format.ts',
    // ROLE-SHARED-2: takes out of a form's or a Task's definition what a role's
    // tick may not write, for SurfaceRuntime and its registry alone; it draws
    // no form, control or button (their markup is the registry's).
    'apps/web/src/tick-press.ts',
    // NEW-BESIDE-1: makes the small form out of the compiled form of its type
    // (fewer fields, never more), for SurfaceRuntime alone.
    'apps/web/src/new-beside.ts',
    // STAR-1: what each box of a compiled form is called and holds, for the
    // registry alone, which draws the form and its controls; no surface.
    'apps/web/src/form-boxes.ts',
    // PARTS-2: a compiled manifest or page without what a company does not have
    // (fewer parts, never more), for its reader and SurfaceRuntime alone.
    'apps/web/src/part-pages.ts',
    // SCREENS-UPGRADE-1: how a record page's parts look, for the registry,
    // the composition and the entry form that draw them; no surface of its own.
    'apps/web/src/page-look.ts',
    paths.surfaceComposition,
    paths.surfaceLauncher,
    paths.mapView,
    paths.board,
    paths.calendar,
    // SHOP-PLAN-1: the calendar's own part for a planned-work source, called
    // by calendar.ts alone; no surface authority of its own.
    paths.workPlan,
    paths.componentRegistry,
    paths.documentEditor,
    paths.editorControls,
    paths.surfaceRuntime,
    paths.workspaceEntry,
  ]);
  const allowedRuntimeTypeImports = new Set<string>([
    // The generic editor imports only SurfaceRuntime's gateway/submission
    // types; SurfaceRuntime remains its sole production caller.
    paths.documentEditor,
    paths.mapView,
    paths.board,
    paths.calendar,
    // SHOP-PLAN-1: the calendar's own part for a planned-work source, called
    // by calendar.ts alone; no surface authority of its own.
    paths.workPlan,
  ]);
  const structuralMarkup =
    /<\s*(?:html|body|head|header|footer|main|nav|aside|section|article|form|fieldset|legend|input|select|textarea|button|table|h[1-6])(?:\s|>)|createElement\(\s*['"](?:html|body|head|header|footer|main|nav|aside|section|article|form|fieldset|legend|input|select|textarea|button|table|h[1-6])['"]|(?:jsx|jsxs|jsxDEV)\(\s*['"](?:html|body|head|header|footer|main|nav|aside|section|article|form|fieldset|legend|input|select|textarea|button|table|h[1-6])['"]|data-surface-archetype\s*=|data-component\s*=/i;

  const genericRuntime = readFileSync(join(root, paths.surfaceRuntime), 'utf8');
  if (/goods_receipt|purchase_order|receiving-section/u.test(genericRuntime)) {
    add(
      violations,
      paths.surfaceRuntime,
      'SURF001_RUNTIME_BYPASS',
      'generic SurfaceRuntime contains application-domain selection or loading',
    );
  }

  for (const file of sourceFiles(sourceRoot)) {
    const repoPath = normalize(relative(root, file));
    const source = readFileSync(file, 'utf8');
    if (
      repoPath !== paths.surfaceRuntime &&
      repoPath !== paths.componentRegistry &&
      /from ['"][^'"]*surface-composition\.js['"]/.test(source)
    )
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'only SurfaceRuntime and its closed registry may delegate to the composition interpreter',
      );
    if (
      repoPath !== paths.surfaceRuntime &&
      repoPath !== paths.componentRegistry &&
      /from ['"][^'"]*surface-launcher\.js['"]/.test(source)
    )
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'only SurfaceRuntime and its closed registry may delegate to the launcher interpreter',
      );
    if (
      repoPath !== paths.surfaceRuntime &&
      /from ['"][^'"]*\/(?:board|calendar|map-view)\.js['"]/u.test(source)
    )
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'only SurfaceRuntime may delegate to the Board or Map interpreter',
      );
    // The editor's controls are part of the generic editor delegate, not a
    // second surface authority: nothing but that editor may render them.
    if (
      repoPath !== paths.documentEditor &&
      /from ['"][^'"]*editor-controls\.js['"]/.test(source)
    )
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'only the generic document editor may delegate to its controls',
      );
    if (
      repoPath !== paths.editorControls &&
      repoPath !== paths.documentEditor &&
      repoPath !== paths.surfaceComposition &&
      /from ['"][^'"]*control-semantics\.js['"]/.test(source)
    )
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'only the generic editor and the composition interpreter share control semantics',
      );
    if (
      repoPath !== paths.board &&
      repoPath !== paths.mapView &&
      repoPath !== paths.surfaceComposition &&
      /from ['"][^'"]*field-value-format\.js['"]/.test(source)
    )
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'only the composition interpreter, the board and the map read compiled fields through the shared value formatter',
      );
    if (!allowedMarkup.has(repoPath) && structuralMarkup.test(source)) {
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'surface markup exists outside SurfaceRuntime or its closed component registry',
      );
    }
    if (
      !allowedSurfaceConsumers.has(repoPath) &&
      /from ['"][^'"]*(?:component-registry|surface-contract)\.js['"]/.test(
        source,
      )
    ) {
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'only SurfaceRuntime may consume the surface contract or component registry',
      );
    }
    const runtimeImports = [
      ...source.matchAll(
        /import\s+(type\s+)?[^;]*?from\s+['"][^'"]*surface-runtime\.js['"]/gu,
      ),
    ];
    if (
      repoPath !== paths.appServer &&
      runtimeImports.length > 0 &&
      !(
        allowedRuntimeTypeImports.has(repoPath) &&
        runtimeImports.every((entry) => entry[1] === 'type ')
      )
    ) {
      add(
        violations,
        repoPath,
        'SURF001_RUNTIME_BYPASS',
        'only the issued-view app server may invoke SurfaceRuntime',
      );
    }
  }
}

function registeredComponentIds(source: string): string[] | undefined {
  const match = source.match(
    /const componentRegistry:[\s\S]*?Object\.freeze\(\{([\s\S]*?)\}\);/,
  );
  if (!match?.[1]) return undefined;
  const lines = match[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const property = /^['"]([^'"]+)['"]\s*:\s*[A-Za-z_$][\w$]*,$/;
  if (lines.some((line) => !property.test(line))) return undefined;
  return lines
    .map((line) => line.match(property)?.[1])
    .filter((entry): entry is string => entry !== undefined)
    .sort();
}

function statusRolesFromPlan(section85: string): string[] | undefined {
  const match = section85.match(/one global status-color grammar \(([^)]+)\)/);
  if (!match?.[1]) return undefined;
  return match[1].split(',').map((role) => {
    const normalized = role.trim();
    return normalized === 'in progress' ? 'inProgress' : normalized;
  });
}

function fixedAnatomyRow(
  section85: string,
  archetype: string,
): string | undefined {
  const prefix = `| ${capitalize(archetype)} |`;
  const rows = section85.split('\n').filter((line) => line.startsWith(prefix));
  if (rows.length !== 1) return undefined;
  return rows[0]?.slice(prefix.length, rows[0].lastIndexOf('|')).trim();
}

function slotVocabulary(
  source: string,
  archetypes: string[],
  runtime: boolean,
): Record<string, string[]> | undefined {
  const slots: Record<string, string[]> = {};
  for (const archetype of archetypes) {
    const expression = runtime
      ? new RegExp(`${archetype}:\\s*Object\\.freeze\\(\\[([\\s\\S]*?)\\]\\)`)
      : new RegExp(`${archetype}:\\s*\\[([\\s\\S]*?)\\]`);
    const values = stringArray(source, expression);
    if (!values) return undefined;
    slots[archetype] = values;
  }
  return slots;
}

function stringArray(source: string, expression: RegExp): string[] | undefined {
  const match = source.match(expression);
  if (!match?.[1]) return undefined;
  return [...match[1].matchAll(/['"]([^'"]+)['"]/g)]
    .map((entry) => entry[1])
    .filter((entry): entry is string => entry !== undefined);
}

function section(
  document: string,
  startHeading: string,
  nextHeadingPrefix: string,
): string | undefined {
  const start = document.indexOf(startHeading);
  if (start < 0) return undefined;
  const next = document.indexOf(nextHeadingPrefix, start + startHeading.length);
  return document.slice(start, next < 0 ? undefined : next);
}

function readRequired(
  root: string,
  repoPath: string,
  ruleId: SurfaceContractViolation['ruleId'],
  violations: SurfaceContractViolation[],
): string | undefined {
  const path = join(root, repoPath);
  if (!existsSync(path)) {
    add(violations, repoPath, ruleId, 'required contract file is missing');
    return undefined;
  }
  return readFileSync(path, 'utf8');
}

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (
        [
          'node_modules',
          'playwright-report',
          'release',
          'test',
          'test-results',
        ].includes(entry.name)
      ) {
        continue;
      }
      files.push(...sourceFiles(path));
    } else if (
      ['.html', '.js', '.jsx', '.ts', '.tsx'].includes(extname(entry.name))
    ) {
      files.push(path);
    }
  }
  return files.sort();
}

function sameSlotVocabulary(
  left: Record<string, string[]>,
  right: Record<string, string[]>,
): boolean {
  const keys = Object.keys(left).sort();
  if (!sameStrings(keys, Object.keys(right).sort())) return false;
  return keys.every((key) => sameStrings(left[key] ?? [], right[key] ?? []));
}

function sameSet(left: string[], right: string[]): boolean {
  return sameStrings([...left].sort(), [...right].sort());
}

function sameStrings(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === 'string')
  );
}

function isStringArrayRecord(
  value: unknown,
): value is Record<string, string[]> {
  return isRecord(value) && Object.values(value).every(isStringArray);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function capitalize(value: string): string {
  return value.length === 0
    ? value
    : `${value[0]?.toUpperCase()}${value.slice(1)}`;
}

function add(
  violations: SurfaceContractViolation[],
  file: string,
  ruleId: SurfaceContractViolation['ruleId'],
  message: string,
): void {
  violations.push({ file, message, ruleId });
}

function result(
  violations: SurfaceContractViolation[],
): SurfaceContractCheckResult {
  return {
    violations: violations.sort((left, right) =>
      `${left.file}:${left.ruleId}:${left.message}`.localeCompare(
        `${right.file}:${right.ruleId}:${right.message}`,
      ),
    ),
  };
}

function normalize(path: string): string {
  return path.replaceAll('\\', '/');
}
