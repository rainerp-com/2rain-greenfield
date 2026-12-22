/**
 * G13-FILTERED-AGGREGATES: a tenant "Work order" with "Visit" records that
 * link to it (a to-many reverse link), declared through Customize patches,
 * and aggregates over the visits: a count of open visits, the hours of the
 * visits in the 7 days before the order's start, and the longest visit.
 *
 * A work order is a test case only: every block here is general (rule 17).
 */
import { withoutCapabilityMoves } from './without-capability-moves.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
  type CompileResult,
} from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withoutDocumentPosting } from './without-document-posting.js';
import { withoutCommerceReaders } from './without-stated-total.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

export const NS = 'northstar.app';
export const ORDER = `${NS}:entity.custom_work_order`;
export const VISIT = `${NS}:entity.custom_visit`;
export const LINK = `${NS}:relation.custom_visit_work_order`;
export const o = (local: string) => `${NS}:field.custom_work_order_${local}`;
export const v = (local: string) => `${NS}:field.custom_visit_${local}`;
export const OPEN_VISITS = o('open_visits');
export const RECENT_HOURS = o('recent_hours');
export const LONGEST_VISIT = o('longest_visit');
export const ORDER_UPDATE = `${NS}:operation.custom_work_order_update`;
export const ORDER_CREATE = `${NS}:operation.custom_work_order_create`;
export const ORDER_GET = `${NS}:query.custom_work_order_get`;
export const VISIT_LIST = `${NS}:query.custom_visit_list`;
export const HOURS_RULE = `${NS}:rule.custom_work_order_hour_limit_covers_recent`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Authored = Record<string, any>;

export const basePatches = [
  {
    kind: 'addRecordType',
    label: 'Work order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Start', type: 'date', required: true },
      { label: 'Hour limit', type: 'decimal', scale: 2 },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Visit',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Status', type: 'text', required: true },
      { label: 'Hours', type: 'decimal', scale: 2, required: true },
      { label: 'Visit date', type: 'date', required: true },
    ],
  },
  { kind: 'addLink', entity: VISIT, label: 'Work order', target: ORDER },
];

/** The three aggregates, as the Customize member places them. */
export const aggregatePatches = [
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Open visits',
      relationId: LINK,
      operator: 'count',
      where: [{ fieldId: v('status'), operator: 'notEqual', value: 'Done' }],
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Recent hours',
      relationId: LINK,
      aggregandFieldId: v('hours'),
      window: {
        fieldId: v('visit_date'),
        from: {
          fieldId: o('start'),
          shift: { unit: 'days', amount: -7 },
          inclusive: true,
        },
        to: { fieldId: o('start'), inclusive: false },
      },
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Longest visit',
      relationId: LINK,
      operator: 'max',
      aggregandFieldId: v('hours'),
    },
  },
];

const node = { schemaVersion: 'v6' } as const;
const field = (fieldId: string) => ({
  ...node,
  kind: 'field',
  fieldId,
  select: 'value',
});

/** The hour limit (a field) covers the recent hours (a total). */
export const hoursRule = {
  kind: 'validationRule',
  schemaVersion: 'v6',
  ruleId: HOURS_RULE,
  targetId: ORDER,
  boundOperationIds: [ORDER_CREATE, ORDER_UPDATE],
  trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
  absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
  effect: 'refuse',
  existingRecords: 'grandfather',
  message: 'The hour limit is below the hours already worked this week.',
  fieldAnchors: [o('hour_limit')],
  predicate: {
    ...node,
    kind: 'comparison',
    operator: 'greaterThanOrEqual',
    left: field(o('hour_limit')),
    right: field(RECENT_HOURS),
  },
};

let bindings: readonly unknown[] = [];
// X30 (X17): without the purchase order's declared capability moves, whose
// reader tops the operation ladder, as without Books' post.
const base = () =>
  withoutCapabilityMoves(
    withoutCommerceReaders(
      withoutDocumentPosting(
        JSON.parse(
          readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
        ) as Record<string, unknown>,
      ),
    ),
  );

/** The base with the patches applied, as a tenant builds it. */
export function workOrderAuthored(
  options: {
    aggregates?: boolean;
    rule?: boolean;
    /** Fix round 2 (B5): a whole-number "Units" field on the visit. */
    units?: boolean;
    patches?: readonly unknown[];
  } = {},
): Authored {
  const declared = options.units
    ? basePatches.map((patch, index) =>
        index === 1
          ? {
              ...patch,
              fields: [
                ...(patch as { fields: unknown[] }).fields,
                { label: 'Units', type: 'number' },
              ],
            }
          : patch,
      )
    : basePatches;
  const patches = [
    ...declared,
    ...(options.aggregates === false ? [] : aggregatePatches),
    ...(options.patches ?? []),
  ];
  const result = customization.applyCustomizationPatches(
    base(),
    patches.map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  bindings = result.permissionBindings;
  const authored = result.authored as Authored;
  if (options.rule)
    authored.formulaRules = [
      ...((authored.formulaRules as unknown[] | undefined) ?? []),
      structuredClone(hoursRule),
    ];
  return authored;
}

/** Compile after the retained bootstrap, with the patches' own bindings. */
export function compileWorkOrders(authored: Authored): CompileResult {
  const authoredPath = resolve('apps/web/release/app.authored.json');
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const normalized = normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
  const acknowledgement = narrowAcknowledgementToDeclared(
    readUnboundPermissionAcknowledgementFor(
      authoredPath,
      normalized.package.packageId,
    ),
    new Set(
      normalized.permissions.map((permission) => permission.permissionId),
    ),
  );
  return compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(bootstrap.compiled),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes: new TextEncoder().encode(
        canonicalize(normalized),
      ),
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    {
      ...acknowledgement,
      evaluatorBindings: [
        ...(acknowledgement.evaluatorBindings ?? []),
        ...(bindings as NonNullable<typeof acknowledgement.evaluatorBindings>),
      ],
    },
  );
}

/** The installable compiled application for one fixture package. */
export function workOrderApplication(authored: Authored) {
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const compiled = compileWorkOrders(authored);
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v1',
    application: customization.serializeRelease({
      compiled,
      normalizedDefinitionBytes: new TextEncoder().encode(
        canonicalize(
          normalizeApplicationPackage({
            ...authored,
            package: { ...authored.package, provenance: 'firstParty' },
          }),
        ),
      ),
    }),
    bootstrap: customization.serializeRelease(bootstrap),
  };
}
