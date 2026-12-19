/**
 * G1-ENGINE-ROLE-BINDING: a tenant-built "agreement" record type, made by
 * Customize patches, billed by a rate plan. Its customer is a LINK to a
 * tenant "account" type, its start and end are Customize (ADR-0087) logical
 * date-times, and its lines are billed with every role read from the header
 * through the line's parent relation. The rate plan itself is a Customize
 * member (addRatePlanVersion); the binding is given as data, and is the
 * byte oracle of the Customize member bindRatePlan (BILLING-BINDINGS 1a:
 * the header plan; the line plan is slice 4).
 *
 * Agreements and accounts are a test case only: every block is general
 * (rule 17), and nothing here is code under packages/.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  BILLING_QUOTE_CAPABILITY,
  BILLING_TERMS_CAPABILITY,
} from '../../packages/canonical-model/src/billing.js';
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
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

export const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.custom_${local}`;
export const field = (local: string) => `${NS}:field.custom_${local}`;
export const relation = (local: string) => `${NS}:relation.custom_${local}`;
export const query = (local: string) => `${NS}:query.custom_${local}`;
export const operation = (local: string) => `${NS}:operation.custom_${local}`;
const permission = (local: string) => `${NS}:permission.custom_${local}`;

export const ACCOUNT = entity('account');
export const AGREEMENT = entity('agreement');
export const LINES = entity('agreement_lines');
export const CUSTOMER = relation('agreement_customer');
export const PARENT = relation('agreement_lines_parent');
export const STARTS = field('agreement_starts_at');
export const ENDS = field('agreement_ends_at');
export const ZONE = 'America/Edmonton';
export const READ_FROM = field('agreement_read_from');
export const READ_TO = field('agreement_read_to');

/** The two plans: one bills the agreement, one bills each of its lines. */
export const HEADER_PLAN = 'agreement-hire';
export const LINE_PLAN = 'agreement-line-hire';

const money = (id: string) => ({
  kind: 'money',
  id,
  currency: 'CAD',
  scale: 2,
});
const ratePlan = (id: string) => ({
  schemaVersion: 'v6',
  id,
  version: '1',
  currency: 'CAD',
  serviceUnit: 'agreement',
  schedule: { kind: 'onServiceEnd' },
  slots: [money('daily'), money('weekly')],
  components: [
    {
      id: 'time',
      kind: 'time',
      base: 'serviceInterval',
      stage: 'beforeMinimum',
      taxClassification: 'standard',
      rates: { day: 'daily', week: 'weekly' },
    },
  ],
});

export const patches = [
  {
    kind: 'addRecordType',
    label: 'Account',
    companyOwnership: 'tenantShared',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Agreement',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Customer code', type: 'text', required: true },
      { label: 'Opening reading', type: 'quantity', unit: 'h', scale: 1 },
      { label: 'Closing reading', type: 'quantity', unit: 'h', scale: 1 },
    ],
  },
  {
    kind: 'addLink',
    entity: AGREEMENT,
    label: 'Customer',
    target: ACCOUNT,
    required: true,
  },
  ...[
    [STARTS, 'Starts at'],
    [ENDS, 'Ends at'],
    [READ_FROM, 'Read from'],
    [READ_TO, 'Read to'],
  ].map(([fieldId, label]) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: AGREEMENT },
    fieldId,
    label,
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
  })),
  {
    kind: 'addLineTable',
    entity: AGREEMENT,
    label: 'Lines',
    fields: [{ label: 'Description', type: 'text' }],
  },
  {
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: ratePlan(HEADER_PLAN),
  },
  {
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: ratePlan(LINE_PLAN),
  },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Authored = Record<string, any>;
interface Permission {
  action: string;
  permissionId: string;
  resource: string;
}

/** The patched package before any plan is bound. */
export function patchedFixture() {
  return patched();
}

let cached: { authored: Authored; bindings: readonly Permission[] } | null =
  null;
function patched(): { authored: Authored; bindings: Permission[] } {
  if (!cached) {
    const base = JSON.parse(
      readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
    ) as Record<string, unknown>;
    delete base.staffRoles;
    const result = customization.applyCustomizationPatches(
      base,
      patches.map((patch) =>
        customization.CustomizationPatchSchema.parse(patch),
      ),
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    cached = {
      authored: result.authored as Authored,
      bindings: result.permissionBindings as Permission[],
    };
  }
  return structuredClone(cached) as {
    authored: Authored;
    bindings: Permission[];
  };
}

const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: 'v6',
  targetId,
});
const find = (a: Authored, key: string, idKey: string, id: string) => {
  const hit = (a[key] as Authored[]).find((x) => x[idKey] === id);
  assert.ok(hit, `missing ${key} ${id}`);
  return hit;
};
const capabilityRequirement = (capabilityId: string, effects: string[]) => ({
  capabilityId,
  capabilityVersion: 1,
  declaredEffects: effects,
  kind: 'capabilityRequirement',
  requiredProjections: [
    'storage',
    'policy',
    'query',
    'operation',
    'surface',
    'agent',
    'reporting',
    'verification',
  ],
  schemaVersion: 'v6',
  supportStatus: 'supported',
});

export interface Interval {
  customerFieldId: string;
  currencyFieldId: string;
  startFieldId: string;
  endFieldId: string;
}

/**
 * Binds one plan to the agreement (`agreement`) or to each line
 * (`agreement_lines`): a dedicated quote query and read grant, three terms
 * writes under one write grant, and the roles named by `interval`. `parent`
 * names the get the quote reads the billed line's parent through.
 *
 * BILLING-BINDINGS 1a edits (design §1.2): the terms field is created here as
 * a Customize text field (field, list column, get selection) widened to hold
 * a rate table, and a person confirms each price action, named as the
 * preview names it (fix round 1). `arrearsSource`
 * writes the interval source the member always names.
 */
export function bindPlan(
  a: Authored,
  bindings: Permission[],
  planId: string,
  owner: 'agreement' | 'agreement_lines',
  interval: Interval,
  parent?: string,
  arrearsSource?: 'agreedInterval',
): void {
  const local = owner === 'agreement' ? 'agreement' : 'agreement_line';
  const subject = owner === 'agreement' ? AGREEMENT : LINES;
  const termsField = field(`${owner}_billing_proposal`);
  if (!(a.fields as Authored[]).some((f) => f.fieldId === termsField)) {
    const added = customization.applyCustomizationPatches(a, [
      customization.CustomizationPatchSchema.parse({
        kind: 'addField',
        entity: subject,
        field: { label: 'Billing proposal', type: 'text' },
        screens: 'record',
      }),
    ]);
    assert.ok(added.status === 'applied', JSON.stringify(added));
    Object.assign(a, added.authored);
    // A rate table proposal is a JSON document longer than the default text.
    find(a, 'fields', 'fieldId', termsField).fieldType.maximumLength = 4000;
  }
  const plan = find(a, 'billingPlans', 'id', planId);
  const get = find(a, 'queries', 'queryId', query(`${owner}_get`));
  const update = find(
    a,
    'operations',
    'operationId',
    operation(`${owner}_update`),
  );
  const readP = permission(`${local}_billing_quote`);
  const publishP = permission(`${local}_billing_publish`);
  for (const [permissionId, from, action] of [
    [readP, permission(`${owner}_read`), 'read'],
    [publishP, permission(`${owner}_update`), 'update'],
  ] as const) {
    a.permissions.push({
      ...find(a, 'permissions', 'permissionId', from),
      permissionId,
    });
    bindings.push({ action, permissionId, resource: subject });
  }
  a.queries.push({
    ...get,
    queryId: query(`${local}_billing_quote`),
    permission: ref('permissionReference', readP),
    selections: get.selections.map((s: Authored, i: number) => ({
      ...s,
      selectionId: `${NS}:selection.custom_${local}_billing_quote_${String(i)}`,
    })),
    readModel: {
      capability: ref('capabilityReference', BILLING_QUOTE_CAPABILITY),
      binding: 'northstar.billing:read_model.quote',
      queries: {
        evidence: ref('queryReference', query(`${owner}_get`)),
        ...(parent && { parent: ref('queryReference', parent) }),
      },
      resultFields: {
        explanation: `${NS}:metric.custom_${local}_billing_explanation`,
      },
    },
  });
  for (const [verb, label] of [
    ['publish', 'Publish prices'],
    ['override', 'Override price'],
    ['assign', 'Assign price'],
  ])
    a.operations.push({
      ...update,
      operationId: operation(`${local}_billing_${verb}`),
      label,
      tier: 'o1',
      confirmation: 'humanRequired',
      permission: ref('permissionReference', publishP),
      readBack: ref('queryReference', query(`${owner}_get`)),
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', BILLING_TERMS_CAPABILITY),
      },
    });
  plan.bindings = {
    quoteQueryId: query(`${local}_billing_quote`),
    evidenceQueryId: query(`${owner}_get`),
    agreedInterval: { ...interval, zone: ZONE },
    termsQueryId: query(`${owner}_get`),
    termsFieldId: field(`${owner}_billing_proposal`),
    publishOperationId: operation(`${local}_billing_publish`),
    overrideOperationId: operation(`${local}_billing_override`),
    assignmentOperationId: operation(`${local}_billing_assign`),
    ...(arrearsSource && { arrearsSource: { kind: arrearsSource } }),
  };
  for (const [capability, effects] of [
    [BILLING_TERMS_CAPABILITY, ['recordMutation']],
    [BILLING_QUOTE_CAPABILITY, ['read']],
  ] as const)
    if (
      !(a.capabilityRequirements as Authored[]).some(
        (c) => c.capabilityId === capability,
      )
    )
      a.capabilityRequirements.push(
        capabilityRequirement(capability, [...effects]),
      );
}

/** The header's roles: the customer link, the currency, the two date-times. */
export const headerInterval: Interval = {
  customerFieldId: CUSTOMER,
  currencyFieldId: field('agreement_currency'),
  startFieldId: STARTS,
  endFieldId: ENDS,
};

/**
 * The fixture package: the agreement billed on its customer link and logical
 * date-times, and each line billed with every role read from its agreement.
 */
export function roleBindingAuthored(): {
  authored: Authored;
  bindings: Permission[];
} {
  const { authored, bindings } = patched();
  bindPlan(authored, bindings, HEADER_PLAN, 'agreement', headerInterval);
  bindPlan(
    authored,
    bindings,
    LINE_PLAN,
    'agreement_lines',
    headerInterval,
    query('agreement_get'),
  );
  return { authored, bindings };
}

/** Compile a fixture package after the retained bootstrap (first party). */
export function compileRoleBinding(
  authored: Authored,
  bindings: readonly unknown[],
): CompileResult {
  const authoredPath = resolve('apps/web/release/app.authored.json');
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const normalized = normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    authoredPath,
    normalized.package.packageId,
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

/** The installable compiled application for the fixture package. */
export function roleBindingApplication() {
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const { authored, bindings } = roleBindingAuthored();
  const compiled = compileRoleBinding(authored, bindings);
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
