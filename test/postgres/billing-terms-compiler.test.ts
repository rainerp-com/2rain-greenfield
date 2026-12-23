// postgres-suite: postgres-98 (estimate 357 s)
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import {
  CanonicalIdSchema,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import { billingBindingProblem } from '../../packages/compiler/src/billing.js';
import {
  BillingPlanSchema,
  BILLING_ALLOCATION_READER,
  BILLING_ARREARS_READER,
  BILLING_CALCULATION_VERSION,
  BILLING_CYCLE_CALCULATION,
  BILLING_RULES_CALCULATION,
  BILLING_RULES_READER,
  BILLING_TIMING_CALCULATION,
  BILLING_TIMING_READER,
} from '../../packages/canonical-model/src/billing.js';
import { withArchivedCustomizationRuntime } from '../helpers/archived-runtime-process.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { projectionPayload } from '../compiler/helpers.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { archivedBillingMigration } from '../helpers/archived-billing-probes.js';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import type { FixtureMode } from '../helpers/billing-terms-suite.js';
import {
  archivedBase,
  archivedBillingRelease,
  billingFixture,
  compileBillingFixture,
  currentBase,
  id,
  notesField,
  plan,
  precedingAllocationReader,
  precedingDeclarationReader,
  precedingPublicationWriter,
  probeArchivedBilling,
  proposalField,
  publishPermission,
  quoteId,
  readPermission,
  release,
  sourceId,
  trackedSlot,
  usageQuery,
} from '../helpers/billing-terms-suite.js';
import { SERVICE_USE_PROTOCOL } from '../../packages/canonical-model/src/service-evidence.js';

test('period meter bindings require distinct selected boundaries, canonical units and a single stream', () => {
  const { bytes } = billingFixture('arrears');
  const pkg = parseNormalizedApplicationPackageJson(bytes);
  assert.ok(pkg.languageVersion === 'v6');
  const rate = pkg.billingPlans![0]!;
  const bindings = rate.bindings!;
  const meter = bindings.arrearsSource;
  assert.ok(meter?.kind === 'periodMeter');
  assert.equal(billingBindingProblem(pkg), undefined);
  const selected = pkg.fields.find(
    (f) => f.fieldId === meter.closingReadingFieldId,
  )!;
  const quantity = selected.fieldType;
  assert.ok(quantity.kind === 'quantityFieldType');
  for (const fieldType of [
    {
      ...quantity,
      baseUnit: {
        ...quantity.baseUnit,
        targetId: CanonicalIdSchema.parse(id('capability.other_unit')),
      },
    },
    { ...quantity, scale: 10 },
    { ...quantity, precision: 21 },
  ]) {
    assert.equal(
      billingBindingProblem({
        ...pkg,
        fields: pkg.fields.map((f) =>
          f.fieldId === selected.fieldId ? { ...f, fieldType } : f,
        ),
      }),
      'BILLING_METER_SOURCE_REQUIRED',
    );
  }
  // A meter source rates usage only: no time component, and its allowance is
  // granted per invoice cycle (BILLING-1.md finding 3).
  const [overage] = rate.components;
  assert.ok(overage?.kind === 'meter');
  for (const [reason, components] of [
    [
      'a meter source has no time component',
      [
        overage,
        {
          id: 'time',
          kind: 'time',
          stage: 'beforeMinimum',
          taxClassification: 'untaxed',
          base: 'serviceInterval',
          rates: { day: 'rate' },
          minimumScope: 'perEnrollment',
          partialTime: 'wholeStarted',
        },
      ],
    ],
    [
      'a meter source has no per-quantity fee',
      [
        overage,
        {
          id: 'seat_fee',
          kind: 'fixed',
          base: 'enrollment',
          stage: 'afterCapBeforeTax',
          taxClassification: 'untaxed',
          amount: 'included',
          perQuantity: true,
          occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
      ],
    ],
    [
      'a meter source uses a per-cycle allowance',
      [
        {
          ...overage,
          allowanceBasis: { kind: 'perPricingWindow', quantity: 'included' },
        },
      ],
    ],
  ] as const)
    assert.equal(
      billingBindingProblem({
        ...pkg,
        billingPlans: [
          {
            ...rate,
            components: components as unknown as typeof rate.components,
          },
        ],
      }),
      'BILLING_METER_SOURCE_REQUIRED',
      reason,
    );
  for (const wrong of [
    { openingReadingFieldId: meter.closingReadingFieldId },
    { closingReadingFieldId: notesField },
    { closingInstantFieldId: proposalField },
    { unit: 'other' },
    { streamId: 'other' },
  ]) {
    const declared: typeof rate = {
      ...rate,
      bindings: { ...bindings, arrearsSource: { ...meter, ...wrong } },
    };
    assert.equal(
      billingBindingProblem({ ...pkg, billingPlans: [declared] }),
      'BILLING_METER_SOURCE_REQUIRED',
    );
  }
});

test('BILLING-G8: meter readings beside an interval bind selected quantity and instant pairs on the billed record', () => {
  const { bytes } = billingFixture('arrears');
  const pkg = parseNormalizedApplicationPackageJson(bytes);
  assert.ok(pkg.languageVersion === 'v6');
  const rate = pkg.billingPlans![0]!;
  const meter = rate.bindings!.arrearsSource;
  assert.ok(meter?.kind === 'periodMeter');
  const readings = (
    pairs: [string, string][],
    unit = meter.unit,
  ): typeof rate => ({
    ...rate,
    bindings: {
      ...rate.bindings!,
      arrearsSource: { kind: 'agreedInterval' },
      meterReadings: [
        {
          streamId: meter.streamId,
          unit,
          readings: pairs.map(([readingFieldId, instantFieldId]) => ({
            readingFieldId,
            instantFieldId,
          })),
        },
      ],
    },
  });
  const problem = (plan: typeof rate) =>
    billingBindingProblem({ ...pkg, billingPlans: [plan] });
  const out: [string, string] = [
    meter.openingReadingFieldId,
    meter.openingInstantFieldId,
  ];
  const back: [string, string] = [
    meter.closingReadingFieldId,
    meter.closingInstantFieldId,
  ];
  // A meter beside an agreed interval is admitted with its readings...
  assert.equal(problem(readings([out, back])), undefined);
  assert.equal(problem(readings([out])), undefined);
  // ...and refused without them, as before.
  assert.equal(
    problem({
      ...rate,
      bindings: {
        ...rate.bindings!,
        arrearsSource: { kind: 'agreedInterval' },
      },
    }),
    'BILLING_SOURCE_FIELDS_REQUIRED',
  );
  for (const [reason, plan] of [
    ['a reused field', readings([out, [back[0], out[1]]])],
    ['an instant as the reading', readings([[out[1], out[1]]])],
    ['a reading as the instant', readings([[out[0], back[0]]])],
    ['an unselected text field', readings([[notesField, out[1]]])],
    ['another unit', readings([out], 'other')],
    [
      'beside a period meter',
      {
        ...readings([out]),
        bindings: { ...readings([out]).bindings!, arrearsSource: meter },
      },
    ],
  ] as const)
    assert.equal(problem(plan), 'BILLING_METER_SOURCE_REQUIRED', reason);
  // Under service use the return moves and the agreed end does not: a
  // reading stamped with the agreed end field refuses (build review
  // finding 4). The start field passes on to the evidence checks.
  const used = (pairs: [string, string][]): typeof rate => {
    const plan = readings(pairs);
    return {
      ...plan,
      bindings: {
        ...plan.bindings!,
        arrearsSource: {
          kind: 'evidenceQuery',
          queryId: usageQuery,
          protocol: SERVICE_USE_PROTOCOL,
          subjectId: trackedSlot,
          earlyReturn: { bill: 'actualEnd' },
        },
      },
    };
  };
  assert.equal(back[1], rate.bindings!.agreedInterval!.endFieldId);
  assert.equal(problem(used([out, back])), 'BILLING_METER_SOURCE_REQUIRED');
  assert.equal(problem(used([out])), 'BILLING_EVIDENCE_SOURCE_REQUIRED');
});

const withoutStockNumbers = <T>(value: T): T =>
  JSON.parse(
    JSON.stringify(value, (_key, part: unknown) => {
      const input = part as { presentation?: { kind?: string } } | null;
      if (input?.presentation?.kind !== 'stockNumbers') return part;
      return { ...input, presentation: undefined };
    }),
  ) as T;

test('each arrears source kind compiles at the arrears reader with the cycle calculation, and absence keeps the allocation reader', () => {
  const family = PROJECTION_FAMILY_IDS.surfaceManifest;
  // LOT-SERIAL-2's number inputs raise the shipped pages past every billing
  // reader: measured on the same pages without them.
  const authored = withoutNumberInputs({ ...firstPartyAuthored });
  delete authored.staffRoles;
  // LOT-SERIAL-2: the shipped stock screens take lot and serial numbers, which
  // has a newer reader than any billing one. Without that input the base says
  // again what each billing source asks for by itself.
  authored.surfaces = withoutStockNumbers(authored.surfaces);
  const billingBase = { ...currentBase, authored };
  const surface = (mode: FixtureMode) => {
    const { compiled } = compileBillingFixture(mode, billingBase);
    assert.ok(
      compiled.status === 'compiled',
      JSON.stringify(compiled.diagnostics),
    );
    return {
      reader: compiled.bundle.releaseManifest.projections.find(
        (p) => p.familyId === family,
      )!.requiredRuntimeCapability.minimumVersion,
      calculation: projectionPayload<{ billingCalculationVersion?: string }>(
        compiled,
        family,
      ).billingCalculationVersion,
    };
  };
  // The first-party base carries its own surface floor (main's company access
  // and report readers). An unsourced plan raises it to no more than the
  // allocation reader; every arrears source raises it to the arrears reader.
  const baseFloor = surface('declaration').reader;
  assert.ok(baseFloor < BILLING_ARREARS_READER);
  assert.deepEqual(surface('bound'), {
    reader: Math.max(BILLING_ALLOCATION_READER, baseFloor),
    calculation: BILLING_CALCULATION_VERSION,
  });
  // The reader-45 Booking declaration keeps its reader and calculation
  // through the replay rule; the protocol form takes the rules reader.
  for (const mode of ['interval', 'arrears', 'booking'] as const) {
    assert.deepEqual(
      surface(mode),
      {
        reader: BILLING_ARREARS_READER,
        calculation: BILLING_CYCLE_CALCULATION,
      },
      mode,
    );
  }
  assert.deepEqual(surface('evidence'), {
    reader: BILLING_RULES_READER,
    calculation: BILLING_RULES_CALCULATION,
  });
  // Per-component timing takes the timing reader and calculation v5.
  assert.deepEqual(surface('advance'), {
    reader: BILLING_TIMING_READER,
    calculation: BILLING_TIMING_CALCULATION,
  });
  const pkg = parseNormalizedApplicationPackageJson(
    billingFixture('interval').bytes,
  );
  assert.ok(pkg.languageVersion === 'v6');
  const rate = pkg.billingPlans![0]!;
  assert.deepEqual(rate.bindings!.arrearsSource, { kind: 'agreedInterval' });
  assert.equal(billingBindingProblem(pkg), undefined);
  const metered: typeof rate = {
    ...rate,
    components: [
      ...rate.components,
      {
        id: 'overage',
        kind: 'meter',
        stage: 'afterCapBeforeTax',
        taxClassification: 'untaxed',
        streamId: 'copies',
        unit: 'copy',
        overageRate: 'daily',
        allowanceProration: 'none',
        allowanceBasis: { kind: 'perCycle', quantity: 'daily' },
      },
    ],
  };
  assert.equal(
    billingBindingProblem({ ...pkg, billingPlans: [metered] }),
    'BILLING_SOURCE_FIELDS_REQUIRED',
  );
  assert.ok(BillingPlanSchema.safeParse(plan).success);
  for (const arrearsSource of [
    { kind: 'advance' },
    { kind: 'agreedInterval', queryId: usageQuery },
  ]) {
    assert.equal(
      BillingPlanSchema.safeParse({
        ...plan,
        bindings: { ...plan.bindings, arrearsSource },
      }).success,
      false,
      JSON.stringify(arrearsSource),
    );
  }
});

test('the plan binds its customer and currency by declared role, not by field name', () => {
  const pkg = parseNormalizedApplicationPackageJson(
    billingFixture('bound').bytes,
  );
  assert.ok(pkg.languageVersion === 'v6');
  assert.equal(billingBindingProblem(pkg), undefined);
  // A second business names the same roles differently.
  const holder = id('field.sales_order_account_holder');
  const billed = id('field.sales_order_billing_currency');
  const renamed = JSON.parse(
    JSON.stringify(pkg)
      .replaceAll(
        `"${id('field.sales_order_customer_party_id')}"`,
        `"${holder}"`,
      )
      .replaceAll(`"${id('field.sales_order_currency')}"`, `"${billed}"`),
  ) as typeof pkg;
  const rate = renamed.billingPlans![0]!;
  assert.equal(rate.bindings!.agreedInterval!.customerFieldId, holder);
  assert.equal(rate.bindings!.agreedInterval!.currencyFieldId, billed);
  assert.equal(billingBindingProblem(renamed), undefined);
  const bind = (roles: {
    customerFieldId?: string;
    currencyFieldId?: string;
  }) =>
    billingBindingProblem({
      ...renamed,
      billingPlans: [
        {
          ...rate,
          bindings: {
            ...rate.bindings!,
            agreedInterval: { ...rate.bindings!.agreedInterval!, ...roles },
          },
        },
      ],
    });
  // Optional free text cannot carry either role, a currency holds one ISO
  // code, and one field cannot carry both roles.
  for (const [reason, roles] of [
    ['optional notes cannot be the customer', { customerFieldId: notesField }],
    ['optional notes cannot be the currency', { currencyFieldId: notesField }],
    [
      'a currency holds one three-letter code',
      { customerFieldId: billed, currencyFieldId: holder },
    ],
    [
      'one field cannot carry both roles',
      { customerFieldId: billed, currencyFieldId: billed },
    ],
  ] as const)
    assert.equal(bind(roles), 'BILLING_SOURCE_FIELDS_REQUIRED', reason);
  // The refusal of notes is its optional declaration: the same selected field
  // declared required would carry the customer role.
  const declaredRequired = {
    ...renamed,
    fields: renamed.fields.map((f) =>
      f.fieldId === notesField ? { ...f, presence: 'required' as const } : f,
    ),
    billingPlans: [
      {
        ...rate,
        bindings: {
          ...rate.bindings!,
          agreedInterval: {
            ...rate.bindings!.agreedInterval!,
            customerFieldId: notesField,
          },
        },
      },
    ],
  };
  assert.equal(billingBindingProblem(declaredRequired), undefined);
});

test('a released tracked slot and its scoped usage query must agree with the billing plan', () => {
  assert.ok(release('booking'));
  release('wrongSlot');
});

test('any read model implementing the service-use protocol is an evidence source, and its provider checks the subject', () => {
  for (const mode of ['evidence', 'booking'] as const) {
    const pkg = parseNormalizedApplicationPackageJson(
      billingFixture(mode).bytes,
    );
    assert.ok(pkg.languageVersion === 'v6');
    assert.equal(billingBindingProblem(pkg), undefined, mode);
    const usage = pkg.queries.find((q) => q.queryId === usageQuery)!;
    assert.ok(usage.queryType === 'get' && usage.readModel);
    const model = usage.readModel;
    const withQuery = (change: Partial<typeof usage>) =>
      billingBindingProblem({
        ...pkg,
        queries: pkg.queries.map((q) =>
          q.queryId === usageQuery ? ({ ...usage, ...change } as typeof q) : q,
        ),
      });
    const withSlot = (change: Record<string, unknown>) =>
      billingBindingProblem({
        ...pkg,
        operations: pkg.operations.map((o) =>
          'booking' in o && o.booking
            ? ({ ...o, booking: { ...o.booking, ...change } } as typeof o)
            : o,
        ),
      });
    const refusals: [string, string | undefined][] = [
      // The declared protocol: a binding no provider implements is refused.
      [
        'the query implements the service-use protocol',
        withQuery({
          readModel: {
            ...model,
            binding: CanonicalIdSchema.parse(id('protocol.unregistered')),
          },
        }),
      ],
      [
        'the usage query is scoped to one company',
        withQuery({ legalEntityScope: undefined }),
      ],
      [
        'the usage query reads the billing owner query',
        withQuery({
          readModel: {
            ...model,
            queries: {
              owner: {
                ...model.queries.owner!,
                targetId: CanonicalIdSchema.parse(quoteId),
              },
            },
          },
        }),
      ],
      [
        'the slot owner is the billing entity',
        withSlot({ ownerEntity: id('entity.other') }),
      ],
      ['the slot is tracked', withSlot({ fulfilmentMode: 'scheduled' })],
    ];
    for (const [reason, problem] of refusals)
      assert.equal(
        problem,
        'BILLING_EVIDENCE_SOURCE_REQUIRED',
        `${mode}: ${reason}`,
      );
  }
});

test('a bound record quantity is a required exact number on the billed record', () => {
  const load = (mode: FixtureMode) => {
    const loaded = parseNormalizedApplicationPackageJson(
      billingFixture(mode).bytes,
    );
    assert.ok(loaded.languageVersion === 'v6');
    return loaded;
  };
  const pkg = load('bound');
  const source = pkg.queries.find((q) => q.queryId === sourceId)!;
  assert.ok(source.queryType === 'get');
  const notes = pkg.fields.find((f) => f.fieldId === notesField)!;
  const seats = CanonicalIdSchema.parse(id('field.sales_order_seats'));
  const withSeats = (
    fieldType: (typeof notes)['fieldType'],
    presence: 'required' | 'optional' = 'required',
    base: typeof pkg = pkg,
  ) => {
    const rate = base.billingPlans![0]!;
    return billingBindingProblem({
      ...base,
      fields: [
        ...base.fields,
        { ...notes, fieldId: seats, presence, fieldType },
      ],
      queries: base.queries.map((q) =>
        q.queryId === sourceId && q.queryType === 'get'
          ? {
              ...q,
              selections: [
                ...q.selections,
                {
                  ...q.selections[0]!,
                  field: { ...q.selections[0]!.field, targetId: seats },
                  selectionId: CanonicalIdSchema.parse(
                    id('selection.sales_order_seats'),
                  ),
                },
              ],
            }
          : q,
      ),
      billingPlans: [
        {
          ...rate,
          bindings: {
            ...rate.bindings!,
            agreedInterval: {
              ...rate.bindings!.agreedInterval!,
              quantityFieldId: seats,
            },
          },
        },
      ],
    });
  };
  const integer = {
    kind: 'integerFieldType',
    representation: 'canonicalString',
    schemaVersion: 'v6',
  } as (typeof notes)['fieldType'];
  assert.equal(withSeats(integer), undefined);
  assert.equal(
    withSeats(integer, 'optional'),
    'BILLING_SOURCE_FIELDS_REQUIRED',
    'an optional quantity cannot bind',
  );
  assert.equal(
    withSeats(notes.fieldType),
    'BILLING_SOURCE_FIELDS_REQUIRED',
    'free text cannot be a quantity',
  );
  // Only the agreed band reads the record quantity. Beside an evidence source
  // (its legs carry the quantity) or a meter (readings) it is refused.
  assert.equal(
    withSeats(integer, 'required', load('interval')),
    undefined,
    'an agreed-interval source reads the record quantity',
  );
  for (const [mode, reason] of [
    ['evidence', 'an evidence source rates its legs, not a record quantity'],
    ['arrears', 'a meter source rates readings, not a record quantity'],
  ] as const) {
    assert.equal(billingBindingProblem(load(mode)), undefined, mode);
    assert.equal(
      withSeats(integer, 'required', load(mode)),
      'BILLING_SOURCE_FIELDS_REQUIRED',
      reason,
    );
  }
});

test('the quote and terms permissions are bound by their declared role, not by name', () => {
  const pkg = parseNormalizedApplicationPackageJson(
    billingFixture('bound').bytes,
  );
  assert.ok(pkg.languageVersion === 'v6');
  assert.equal(billingBindingProblem(pkg), undefined);
  const refused =
    'Billing requires distinct registered operations and exact scoped source, terms and explanation queries under the Billing grants.';
  // Another business names both grants differently.
  const renamed = JSON.parse(
    JSON.stringify(pkg)
      .replaceAll(`"${readPermission}"`, `"${id('permission.see_charges')}"`)
      .replaceAll(`"${publishPermission}"`, `"${id('permission.set_prices')}"`),
  ) as typeof pkg;
  assert.equal(billingBindingProblem(renamed), undefined);
  const withPermission = (permissionId: string, change: object) =>
    billingBindingProblem({
      ...pkg,
      permissions: pkg.permissions.map((a) =>
        a.permissionId === permissionId ? { ...a, ...change } : a,
      ),
    });
  const source = pkg.queries.find((q) => q.queryId === sourceId)!;
  for (const [reason, problem] of [
    [
      'the quote grant is a read',
      withPermission(readPermission, { action: 'update' }),
    ],
    [
      'the quote grant reads the billed record type',
      withPermission(readPermission, {
        resource: { ...source.sourceEntity, targetId: id('entity.other') },
      }),
    ],
    [
      'the terms grant is a write',
      withPermission(publishPermission, { action: 'read' }),
    ],
    [
      'no other query reads under the quote grant',
      billingBindingProblem({
        ...pkg,
        queries: [
          ...pkg.queries,
          {
            ...source,
            queryId: CanonicalIdSchema.parse(id('query.other_reader')),
            permission: {
              ...source.permission,
              targetId: CanonicalIdSchema.parse(readPermission),
            },
          },
        ],
      }),
    ],
    [
      'no operation outside the terms writes holds the terms grant',
      billingBindingProblem({
        ...pkg,
        operations: pkg.operations.map((o) =>
          o.operationId === id('operation.sales_order_release')
            ? {
                ...o,
                permission: {
                  ...o.permission,
                  targetId: CanonicalIdSchema.parse(publishPermission),
                },
              }
            : o,
        ),
      }),
    ],
    [
      'the quote has its own grant, not the source query grant',
      billingBindingProblem({
        ...pkg,
        queries: pkg.queries.map((q) =>
          q.queryId === quoteId ? { ...q, permission: source.permission } : q,
        ),
      }),
    ],
  ] as const)
    assert.equal(problem, refused, reason);
  // Two bound plans on one record type share the grant pair: each plan's
  // quote and terms writes are inside the grants, not "another" reader.
  const rate = pkg.billingPlans![0]!;
  const bound = rate.bindings!;
  const second = (local: string) => CanonicalIdSchema.parse(id(local));
  const copied = {
    [bound.publishOperationId]: second('operation.second_publish_terms'),
    [bound.overrideOperationId]: second('operation.second_override_terms'),
    [bound.assignmentOperationId]: second('operation.second_assign_list'),
  };
  const quote = pkg.queries.find((q) => q.queryId === quoteId)!;
  assert.equal(
    billingBindingProblem({
      ...pkg,
      queries: [
        ...pkg.queries,
        { ...quote, queryId: second('query.second_billable_quote') },
      ],
      operations: [
        ...pkg.operations,
        ...pkg.operations.flatMap((o) =>
          copied[o.operationId]
            ? [{ ...o, operationId: copied[o.operationId]! }]
            : [],
        ),
      ],
      billingPlans: [
        rate,
        {
          ...rate,
          id: 'second_plan',
          bindings: {
            ...bound,
            quoteQueryId: second('query.second_billable_quote'),
            publishOperationId: copied[bound.publishOperationId]!,
            overrideOperationId: copied[bound.overrideOperationId]!,
            assignmentOperationId: copied[bound.assignmentOperationId]!,
          },
        },
      ],
    }),
    undefined,
    'two bound plans share the quote and terms grants',
  );
});

test('the serving role has no direct billing table privileges', async () => {
  await withEphemeralPostgres('billing-privileges', async ({ pool }) => {
    const admin = await pool.connect();
    try {
      await runMigrations(admin, await loadMigrations('db/migrations'));
      for (const table of ['billing_rate_tables', 'billing_list_assignments']) {
        const grants = await admin.query(
          "SELECT has_table_privilege('north_star_runtime',$1,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS direct",
          ['platform.' + table],
        );
        assert.equal(
          grants.rows[0].direct,
          false,
          'direct billing privilege on ' + table,
        );
      }
    } finally {
      admin.release();
    }
  });
});

test('billing publication compares receipt xmin after the transaction ID wraps', async () => {
  await withEphemeralPostgres('billing-publication-xid', async ({ pool }) => {
    const admin = await pool.connect();
    try {
      await runMigrations(admin, await loadMigrations('db/migrations'));
      const functionDefinition = await admin.query<{ definition: string }>(
        "SELECT pg_get_functiondef('platform.billing_publish(text,uuid,text,text)'::regprocedure) AS definition",
      );
      const cast = /r\.xmin=pg_current_xact_id\(\)((?:::[a-z0-9]+)+)/u.exec(
        functionDefinition.rows[0]!.definition,
      );
      assert.ok(
        cast,
        'publication must compare the active transaction ID to receipt xmin',
      );
      // Exercise the installed conversion with an xid8 past the first wrap.
      const converted = await admin.query(
        'SELECT ($1::xid8)' + cast[1] + '::text AS xid',
        ['4294967338'],
      );
      assert.deepEqual(converted.rows, [{ xid: '42' }]);
    } finally {
      admin.release();
    }
  });
});

test('the compiler refuses an editable notes source', () => {
  release('legacy');
});

test('the archived serving reader refuses the declaring capacity release', async () => {
  await withArchivedCustomizationRuntime(
    precedingDeclarationReader,
    async (run) => {
      const base = await archivedBase(run);
      await withOrderEntryFixture(
        async (f) => {
          assert.deepEqual(await probeArchivedBilling(run, f), {
            outcome: 'exact',
            recordIds: [f.item],
          });
        },
        'demo',
        0,
        0,
        base.release,
      );
      await withOrderEntryFixture(
        async (f) => {
          assert.deepEqual(await probeArchivedBilling(run, f), {
            outcome: 'refused',
            code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
            message:
              'runtime capability northstar.runtime:capability.surface-manifest requires version 30 and this runtime supports 29',
          });
        },
        'demo',
        0,
        0,
        await archivedBillingRelease('declaration', base),
      );
    },
  );
});

test('the preceding serving reader answers a stored query and refuses first-allocation billing by name', async () => {
  await withArchivedCustomizationRuntime(
    precedingAllocationReader,
    async (run) => {
      const base = await archivedBase(run);
      await withOrderEntryFixture(
        async (f) => {
          assert.deepEqual(await probeArchivedBilling(run, f), {
            outcome: 'exact',
            recordIds: [f.item],
          });
        },
        'demo',
        0,
        0,
        base.release,
      );
      await withOrderEntryFixture(
        async (f) => {
          assert.deepEqual(await probeArchivedBilling(run, f), {
            outcome: 'refused',
            code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
            message: `runtime capability northstar.runtime:capability.surface-manifest requires version ${BILLING_ALLOCATION_READER} and this runtime supports 40`,
          });
        },
        'demo',
        0,
        0,
        await archivedBillingRelease('bound', base),
      );
    },
  );
});

test('the billing migrations preserve rates and assignments published by the preceding runtime', async () => {
  await withArchivedCustomizationRuntime(
    precedingPublicationWriter,
    async (run) => {
      const { bytes, permissions } = billingFixture(
        'legacy',
        await archivedBase(run),
      );
      assert.deepEqual(
        await run(archivedBillingMigration, {
          definition: Buffer.from(bytes).toString('utf8'),
          permissions: permissions.map((p) => ({
            permissionId: p.permissionId,
            resource: p.resource.targetId,
            action: p.action,
          })),
          migrationDirectory: resolve('db/migrations'),
        }),
        { outcome: 'upgraded' },
      );
    },
  );
});
