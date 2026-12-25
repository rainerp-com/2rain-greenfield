/**
 * G1-ENGINE-ROLE-BINDING, compile side: billing binds to a tenant-built
 * record type whose customer is a link, whose start and end are Customize
 * logical date-times, and whose lines read every role from their header
 * through the parent relation. Each refusal that guards a silent harm (the
 * wrong customer, a shifted instant, a read that leaves the record) stays.
 */
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLING_CALCULATION_VERSION,
  BILLING_ROLE_SOURCE_READER,
  billingReleaseMismatch,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import {
  billingRoleBindings,
  runtimeBillingRoles,
} from '../../packages/canonical-model/src/billing-role-sources.js';
import {
  parentRelationOf,
  resolveEngineRoleSource,
} from '../../packages/canonical-model/src/engine-role-source.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  PROJECTION_FAMILY_IDS,
  type CompileResult,
} from '../../packages/compiler/src/index.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { engineRoleValue } from '../../packages/postgres-provider/src/engine-role-reader.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  ACCOUNT,
  AGREEMENT,
  CUSTOMER,
  ENDS,
  HEADER_PLAN,
  LINE_PLAN,
  LINES,
  PARENT,
  STARTS,
  READ_FROM,
  READ_TO,
  bindPlan,
  compileRoleBinding,
  patchedFixture,
  field,
  headerInterval,
  query,
  roleBindingAuthored,
  type Authored,
  type Interval,
} from '../helpers/role-binding-fixture.js';

const firstParty = (authored: Authored) =>
  normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  } as never);
const surfaceOf = (compiled: CompileResult) => {
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  if (compiled.status !== 'compiled') throw new Error('unreachable');
  const reference = compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  return {
    payload: projectionPayload<Record<string, unknown>>(
      compiled,
      PROJECTION_FAMILY_IDS.surfaceManifest,
    ),
    floor: reference.requiredRuntimeCapability.minimumVersion,
  };
};
/** The refusal a compile (or its normalization) gives, by code and rule. */
const refusal = (authored: Authored, bindings: readonly unknown[]) => {
  try {
    const compiled = compileRoleBinding(authored, bindings);
    return compiled.status === 'compiled'
      ? 'compiled'
      : compiled.diagnostics
          .map((d) => `${d.code} ${'rule' in d ? String(d.rule) : ''}`)
          .join('; ');
  } catch (error) {
    return String(
      (error as { diagnostics?: { code: string }[] }).diagnostics?.[0]?.code ??
        error,
    );
  }
};
/** The fixture without the LINE plan and its queries, writes and grants. */
const withoutLinePlan = () => {
  const { authored, bindings } = roleBindingAuthored();
  const ours = (id: unknown) => String(id).includes('agreement_line_billing_');
  authored.billingPlans = authored.billingPlans.filter(
    (p: Authored) => p.id !== LINE_PLAN,
  );
  authored.queries = authored.queries.filter((q: Authored) => !ours(q.queryId));
  authored.operations = authored.operations.filter(
    (o: Authored) => !ours(o.operationId),
  );
  authored.permissions = authored.permissions.filter(
    (p: Authored) => !ours(p.permissionId),
  );
  return {
    authored,
    bindings: bindings.filter((b) => !ours(b.permissionId)),
  };
};
/** The fixture with the LINE plan bound to `roles` through `parent`. */
const withLineRoles = (
  roles: Partial<Interval>,
  parent: string | null = query('agreement_get'),
) => {
  const { authored, bindings } = withoutLinePlan();
  const fresh = roleBindingAuthored().authored.billingPlans.find(
    (p: Authored) => p.id === LINE_PLAN,
  );
  delete fresh.bindings;
  authored.billingPlans.push(fresh);
  bindPlan(
    authored,
    bindings,
    LINE_PLAN,
    'agreement_lines',
    { ...headerInterval, ...roles },
    parent ?? undefined,
  );
  return { authored, bindings };
};

test('G1: a tenant-built agreement bills on its customer link and logical date-times, and its lines read them from the header', () => {
  const { authored, bindings } = roleBindingAuthored();
  const { payload, floor } = surfaceOf(
    compileRoleBinding(withoutNumberInputs(authored), bindings),
  );
  const parent = { relationId: PARENT, queryId: query('agreement_get') };
  assert.deepEqual(payload.billingRoleSources, [
    {
      planId: HEADER_PLAN,
      version: '1',
      roles: {
        customer: { sourceId: CUSTOMER, read: 'linkTarget' },
        currency: { sourceId: field('agreement_currency'), read: 'value' },
        start: { sourceId: STARTS, read: 'instant' },
        end: { sourceId: ENDS, read: 'instant' },
      },
    },
    {
      planId: LINE_PLAN,
      version: '1',
      roles: {
        customer: { sourceId: CUSTOMER, read: 'linkTarget', parent },
        currency: {
          sourceId: field('agreement_currency'),
          read: 'value',
          parent,
        },
        start: { sourceId: STARTS, read: 'instant', parent },
        end: { sourceId: ENDS, read: 'instant', parent },
      },
    },
  ]);
  // Only the read is new: the calculation is unchanged, the floor rises.
  assert.equal(payload.billingCalculationVersion, BILLING_CALCULATION_VERSION);
  assert.equal(floor, BILLING_ROLE_SOURCE_READER);
  // The release loader admits exactly these reads at that floor.
  const def = firstParty(authored);
  const reads = billingRoleBindings(def);
  assert.ok(reads);
  assert.equal(
    billingReleaseMismatch(payload.billingPlans, payload, floor, reads),
    false,
  );
  assert.equal(
    billingReleaseMismatch(payload.billingPlans, payload, floor - 1, reads),
    true,
    'a release reading roles beyond the record below the role-source reader',
  );
  assert.equal(
    billingReleaseMismatch(payload.billingPlans, payload, floor, []),
    true,
    'a manifest carrying reads the definition does not resolve',
  );
  const stripped = { ...payload };
  delete stripped.billingRoleSources;
  assert.equal(
    billingReleaseMismatch(payload.billingPlans, stripped, floor, reads),
    true,
    'a manifest missing the reads the definition resolves',
  );
  assert.equal(
    billingReleaseMismatch(payload.billingPlans, payload, floor, null),
    true,
    'roles that no longer bind',
  );
});

test('G1: a plan reading every role as a stored value of its record keeps its bytes, floor and runtime reads', () => {
  // B4r's shape: a required text customer code and raw instants.
  const { authored, bindings } = withoutLinePlan();
  const plan = authored.billingPlans.find(
    (p: Authored) => p.id === HEADER_PLAN,
  );
  plan.bindings.agreedInterval.customerFieldId = field(
    'agreement_customer_code',
  );
  authored.dateTimeFields = undefined;
  delete authored.dateTimeFields;
  const before = compileRatePlan(plan).digest;
  const { payload, floor } = surfaceOf(
    compileRoleBinding(withoutNumberInputs(authored), bindings),
  );
  assert.equal('billingRoleSources' in payload, false);
  assert.ok(floor < BILLING_ROLE_SOURCE_READER, String(floor));
  assert.ok(
    billingReleaseTerms(payload.billingPlans, []).floor <=
      Math.min(floor, BILLING_ROLE_SOURCE_READER - 1),
  );
  assert.equal(compileRatePlan(plan).digest, before);
  assert.deepEqual(runtimeBillingRoles(plan, []), {
    customer: { sourceId: field('agreement_customer_code'), read: 'value' },
    currency: { sourceId: field('agreement_currency'), read: 'value' },
    start: { sourceId: STARTS, read: 'value' },
    end: { sourceId: ENDS, read: 'value' },
  });
});

test('G1: the resolver finds a role on the record, on its link, and on its parent, and nowhere else', () => {
  const def = firstParty(roleBindingAuthored().authored);
  assert.equal(parentRelationOf(def, LINES, AGREEMENT)?.relationId, PARENT);
  assert.equal(parentRelationOf(def, AGREEMENT, LINES), undefined);
  const on = (subject: string, id: string) => {
    const r = resolveEngineRoleSource(def, subject, id);
    return r && [r.kind, r.holderEntityId, r.parentRelation?.relationId];
  };
  assert.deepEqual(on(AGREEMENT, CUSTOMER), ['link', AGREEMENT, undefined]);
  assert.deepEqual(on(AGREEMENT, STARTS), ['field', AGREEMENT, undefined]);
  assert.deepEqual(on(LINES, STARTS), ['field', AGREEMENT, PARENT]);
  assert.deepEqual(on(LINES, CUSTOMER), ['link', AGREEMENT, PARENT]);
  // A field of a record the subject only links to is not reached.
  assert.equal(on(AGREEMENT, field('account_name')), undefined);
  assert.equal(on(LINES, field('account_name')), undefined);
  // A header does not read its lines.
  assert.equal(on(AGREEMENT, field('agreement_lines_description')), undefined);
  assert.equal(resolveEngineRoleSource(def, ACCOUNT, CUSTOMER), undefined);
});

test('G1: the roles that would bill the wrong customer, at the wrong time or from outside the record are still refused', () => {
  const required = 'COMPILER_TYPE_INVALID BILLING_SOURCE_FIELDS_REQUIRED';
  const cases: [string, ReturnType<typeof withoutLinePlan>, string][] = [
    [
      'a header role with no declared parent get',
      withLineRoles({}, null),
      required,
    ],
    [
      'a parent get no role reads',
      (() => {
        const fixture = withoutLinePlan();
        fixture.authored.queries.find(
          (q: Authored) => q.queryId === query('agreement_billing_quote'),
        ).readModel.queries.parent = {
          kind: 'queryReference',
          schemaVersion: 'v6',
          targetId: query('agreement_get'),
        };
        return fixture;
      })(),
      required,
    ],
    [
      'a parent read through a get of another record type',
      withLineRoles({}, query('account_get')),
      required,
    ],
    [
      'a field of a record the line only reaches through two links',
      withLineRoles({ customerFieldId: field('account_name') }),
      required,
    ],
    [
      'a link as the currency',
      withLineRoles({ currencyFieldId: CUSTOMER }),
      required,
    ],
    [
      'the same date-time as start and end',
      withLineRoles({ endFieldId: STARTS }),
      required,
    ],
    [
      'an optional text field as the customer',
      withLineRoles({ customerFieldId: field('agreement_billing_proposal') }),
      required,
    ],
    [
      "a line's link to its own header as the customer",
      withLineRoles({ customerFieldId: PARENT }),
      required,
    ],
    [
      'a logical date-time billed in a zone spelled other than its canonical name',
      (() => {
        const fixture = withoutLinePlan();
        fixture.authored.billingPlans.find(
          (p: Authored) => p.id === HEADER_PLAN,
        ).bindings.agreedInterval.zone = 'US/Mountain';
        return fixture;
      })(),
      required,
    ],
    [
      'a logical date-time as the customer',
      withLineRoles({ customerFieldId: STARTS }),
      'CANON_DATE_TIME_CONSUMER_UNSUPPORTED',
    ],
  ];
  for (const [name, { authored, bindings }, expected] of cases)
    assert.equal(refusal(authored, bindings), expected, name);
  // An optional link cannot name the billed customer.
  const optional = roleBindingAuthored();
  optional.authored.relations.find(
    (r: Authored) => r.relationId === CUSTOMER,
  ).required = false;
  assert.equal(refusal(optional.authored, optional.bindings), required);
});

test('G1: a period meter reads its reading instants as logical date-times, as stored UTC instants', () => {
  const { authored, bindings } = patchedFixture();
  const unit = 'northstar.app:capability.unit_h';
  authored.billingPlans = [
    {
      schemaVersion: 'v6',
      id: 'agreement-meter',
      version: '1',
      currency: 'CAD',
      serviceUnit: 'agreement',
      schedule: { kind: 'anniversary', months: 1 },
      slots: [
        { kind: 'money', id: 'rate', currency: 'CAD', scale: 2 },
        { kind: 'quantity', id: 'included', unit, scale: 1 },
      ],
      components: [
        {
          id: 'overage',
          kind: 'meter',
          stage: 'afterCapBeforeTax',
          taxClassification: 'standard',
          streamId: 'hours',
          unit,
          overageRate: 'rate',
          allowanceProration: 'none',
          allowanceBasis: { kind: 'perCycle', quantity: 'included' },
        },
      ],
    },
  ];
  bindPlan(authored, bindings, 'agreement-meter', 'agreement', headerInterval);
  const plan = authored.billingPlans[0];
  plan.bindings.arrearsSource = {
    kind: 'periodMeter',
    streamId: 'hours',
    unit,
    openingReadingFieldId: field('agreement_opening_reading'),
    closingReadingFieldId: field('agreement_closing_reading'),
    openingInstantFieldId: READ_FROM,
    closingInstantFieldId: READ_TO,
  };
  const { payload } = surfaceOf(
    compileRoleBinding(withoutNumberInputs(authored), bindings),
  );
  const roles = (
    payload.billingRoleSources as { roles: Record<string, unknown> }[]
  )[0]!.roles;
  assert.deepEqual(roles.openingInstant, {
    sourceId: READ_FROM,
    read: 'instant',
  });
  assert.deepEqual(roles.closingInstant, {
    sourceId: READ_TO,
    read: 'instant',
  });
  // A reading itself is never a date-time position.
  plan.bindings.arrearsSource.openingReadingFieldId = READ_FROM;
  assert.equal(
    refusal(authored, bindings),
    'CANON_DATE_TIME_CONSUMER_UNSUPPORTED',
  );
});

test('G1: a role field the read did not return is refused, never read as no end', () => {
  // To an arrears plan a null end means "no end": a field the read omitted
  // (or withheld) must not arrive as one.
  const row = {
    archived: false,
    entityId: AGREEMENT,
    recordId: 'agreement-1',
    revision: 1,
    values: { [STARTS]: null },
  };
  for (const read of ['value', 'instant'] as const) {
    assert.deepEqual(engineRoleValue(row, { sourceId: STARTS, read }), {
      value: null,
    });
    assert.throws(
      () => engineRoleValue(row, { sourceId: ENDS, read }),
      { code: 'ENGINE_ROLE_SOURCE_INCOMPLETE' },
      'an absent end was read as no end',
    );
  }
});
