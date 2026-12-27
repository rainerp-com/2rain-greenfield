/**
 * X5-DOCGEN slice 1 (Raise) through Customize, without PostgreSQL
 * (`docs/design-notes/X5-DOCGEN.md` §2, §6, §7; acceptance D3, D11, D12):
 * what the member writes (a dedicated grant copied from the target's create
 * grant, an action reading back the source, a record Task), each refusal in
 * its plain sentence, the preview, apply-accepted implies compiled, and the
 * recorded IDs replaying verbatim. Inspections and repair orders are a test
 * case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  DOCGEN_BILL_SURFACE_READER,
  DOCGEN_BUILT_IN_SURFACE_READER,
  DOCGEN_CAPABILITY,
  DOCGEN_PER_LINE_SURFACE_READER,
} from '../../packages/canonical-model/src/document-generation.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import {
  DOCGEN,
  DOCGEN_JOB,
  DOCGEN_PO,
  DOCGEN_TICKET,
  docgenJobTypes,
  docgenPoTypes,
  docgenTicketTypes,
  docgenTypes,
  raiseJob,
  raisePurchaseOrder,
  raiseRepairOrder,
  raiseTicketPerFinding,
} from '../helpers/docgen-fixture.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const f = DOCGEN.field;
const typesApplied = customization.applyCustomizationPatches(base, [
  customization.preparePatchForRecording(
    customization.CustomizationPatchSchema.parse(docgenTypes()),
  ),
]);
assert.ok(typesApplied.status === 'applied', JSON.stringify(typesApplied));
const types = typesApplied.authored as Json;

function apply(member: Json, on: Json = types) {
  return customization.applyCustomizationPatches(on, [
    customization.preparePatchForRecording(
      customization.CustomizationPatchSchema.parse(member),
    ),
  ]);
}
function refusal(member: Json, on: Json = types) {
  const outcome = apply(member, on);
  return outcome.status === 'refused'
    ? `${outcome.code}: ${outcome.message}`
    : outcome.status;
}
const raise = (target: Json) =>
  raiseRepairOrder({
    target: {
      ...(raiseRepairOrder().target as Json),
      ...target,
    },
  });
const rows = (authored: Json, key: string) => authored[key] as Json[];

test('D3: Raise writes a dedicated grant copied from the target create grant, and an action reading back the source', () => {
  const outcome = apply(raiseRepairOrder());
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  const authored = outcome.authored as Json;
  const grant = rows(authored, 'permissions').find(
    (p) => p.permissionId === DOCGEN.permission,
  );
  const create = rows(authored, 'permissions').find(
    (p) =>
      p.permissionId === 'northstar.app:permission.custom_repair_order_create',
  );
  assert.ok(grant && create, 'the dedicated generation grant exists');
  assert.deepEqual(
    { ...grant, permissionId: create.permissionId },
    create,
    "the generation grant is a copy of the repair order's create grant",
  );
  const action = rows(authored, 'operations').find(
    (o) => o.operationId === DOCGEN.operation,
  )!;
  assert.equal(
    (action.permission as Json).targetId,
    DOCGEN.permission,
    'the action checks its own grant, never _create itself',
  );
  assert.equal(
    (action.readBack as Json).targetId,
    'northstar.app:query.custom_inspection_get',
    "the gateway checks the inspection's read grant through the read-back",
  );
  assert.deepEqual(action.effect, {
    kind: 'registeredCapabilityEffect',
    schemaVersion: 'v6',
    capability: {
      kind: 'capabilityReference',
      schemaVersion: 'v6',
      targetId: DOCGEN_CAPABILITY,
    },
  });
  assert.equal(
    action.confirmation,
    rows(authored, 'operations').find(
      (o) =>
        o.operationId === 'northstar.app:operation.custom_repair_order_create',
    )!.confirmation,
    "Raise is confirmed as the repair order's own create is (Q4)",
  );
  const detail = rows(authored, 'surfaces').find(
    (s) => s.surfaceId === 'northstar.app:surface.custom_inspection_detail',
  )!;
  const task = ((detail.composition as Json).actions as Json[]).find(
    (a) => a.actionId === DOCGEN.action,
  );
  assert.equal(
    task?.label,
    'Raise repair order',
    'the inspection page offers the button',
  );
  assert.deepEqual(
    (authored.documentGenerations as Json[]).map((g) => g.operationId),
    [DOCGEN.operation],
  );
});

test('D11: every accepted generation compiles', () => {
  for (const member of [
    raiseRepairOrder(),
    raise({ lines: undefined }),
    raise({ repeat: 'eachPress' }),
  ]) {
    const outcome = apply(member);
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const compiled = compileOpenItems(
      outcome.authored as never,
      outcome.permissionBindings,
    );
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(compiled.status === 'compiled' ? null : compiled),
    );
  }
});

test('D11: each refusal in its plain sentence', () => {
  const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
  const cases: [string, Json, string][] = [
    [
      // Re-recorded (BUILTIN-LINKS-2): the sales order is now a built-in
      // source by shape; a first-party type Customize does not extend (the
      // payment) is still refused with the same sentence.
      'a first-party source',
      raiseRepairOrder({ source: 'northstar.app:entity.customer_payment' }),
      `${code}: Choose a company-owned record type you built as the record to raise from.`,
    ],
    [
      'a built-in sales order source raising an owner record with no link back to it',
      raiseRepairOrder({ source: 'northstar.app:entity.sales_order' }),
      `${code}: Choose a link on Repair order to Sales order, so the new record points back.`,
    ],
    [
      'a source that raises itself',
      raise({ entity: DOCGEN.inspection }),
      `${code}: Raise repair order makes another Inspection from this one; limit the button to states a new Inspection does not start in, so a record just raised cannot raise again by itself.`,
    ],
    [
      'a back link that is not a link to the source',
      raise({ backLink: DOCGEN.repairLinesParent }),
      `${code}: Choose a link on Repair order to Inspection, so the new record points back.`,
    ],
    [
      'a text copied into a decimal',
      raise({
        lines: {
          from: DOCGEN.findingsParent,
          to: DOCGEN.repairLinesParent,
          map: [
            {
              from: f('inspection_lines_part'),
              to: f('repair_order_lines_hours'),
            },
          ],
        },
      }),
      `${code}: Part cannot be copied into Hours: they hold different kinds of value.`,
    ],
    [
      'a calculated target field',
      raise({
        lines: {
          from: DOCGEN.findingsParent,
          to: DOCGEN.repairLinesParent,
          map: [
            {
              from: f('inspection_lines_hours'),
              to: f('repair_order_lines_amount'),
            },
          ],
        },
      }),
      `${code}: Amount is calculated or assigned on Lines; it cannot be copied.`,
    ],
    [
      'a required target field left unmapped',
      raise({ header: [] }),
      `${code}: Copy a value into Name: it is required on Repair order.`,
    ],
    [
      'the back link mapped as well',
      raise({
        header: [
          { from: f('inspection_name'), to: f('repair_order_name') },
          { from: f('inspection_name'), to: DOCGEN.backLink },
        ],
      }),
      `${code}: Repair order: that field is filled by the button itself.`,
    ],
    [
      'lines from a table that is not the source’s',
      raise({
        lines: {
          from: DOCGEN.repairLinesParent,
          to: DOCGEN.repairLinesParent,
          map: [
            {
              from: f('repair_order_lines_part'),
              to: f('repair_order_lines_part'),
            },
          ],
        },
      }),
      `${code}: Choose a line table of Inspection to copy.`,
    ],
    [
      'a gate state the source does not have',
      raiseRepairOrder({
        gate: { states: ['northstar.app:state.custom_inspection_done'] },
      }),
      `${code}: Choose states of Inspection for when the button can be used.`,
    ],
    [
      'a bill target onto a record type that is not an invoice',
      raiseRepairOrder({
        target: {
          kind: 'bill',
          document: DOCGEN.repair,
          counterparty: DOCGEN.backLink,
          currency: { code: 'CAD' },
          lines: {
            kind: 'relation',
            relation: DOCGEN.repairLinesParent,
            amount: f('repair_order_lines_amount'),
          },
          earned: { kind: 'pressDay' },
        },
      }),
      `${code}: Choose an invoice type: a receivable with lines.`,
    ],
  ];
  for (const [name, member, expected] of cases)
    assert.equal(refusal(member), expected, name);
  // A second Raise from the same source to the same target.
  const once = apply(raiseRepairOrder());
  assert.ok(once.status === 'applied');
  assert.match(
    refusal(raiseRepairOrder(), once.authored as Json),
    /^CUSTOMIZE_DUPLICATE_LABEL: .*Inspection already has a button that creates a Repair order\.$/u,
  );
});

test('fix round 1 (P3, P6): a quantity keeps its unit and an amount keeps its currency', () => {
  const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
  const jobTypes = apply(docgenJobTypes());
  assert.ok(jobTypes.status === 'applied', JSON.stringify(jobTypes));
  const on = jobTypes.authored as Json;
  const J = DOCGEN_JOB;
  const lines = (map: Json[]) => ({
    lines: { from: J.surveyLinesParent, to: J.jobLinesParent, map },
  });
  // Accepted: Budget with its Currency, Qty in h into Qty in h, CAD into CAD,
  // and the line and header links.
  const accepted = apply(raiseJob(), on);
  assert.ok(accepted.status === 'applied', JSON.stringify(accepted));
  const compiled = compileOpenItems(
    accepted.authored as never,
    accepted.permissionBindings,
  );
  assert.equal(compiled.status, 'compiled', 'the accepted job raise compiles');
  const cases: [string, Json, string][] = [
    [
      'a quantity copied into a quantity of another unit',
      raiseJob(
        lines([{ from: f('survey_lines_qty'), to: f('job_lines_minutes') }]),
      ),
      `${code}: Qty cannot be copied into Minutes: they are counted in different units.`,
    ],
    [
      'an amount copied into an amount of another fixed currency',
      raiseJob(
        lines([{ from: f('survey_lines_fee'), to: f('job_lines_fee_usd') }]),
      ),
      `${code}: Fee cannot be copied into Fee USD: they are amounts in different currencies.`,
    ],
    [
      'an amount copied into a plain decimal',
      raiseJob(
        lines([{ from: f('survey_lines_fee'), to: f('job_lines_hours') }]),
      ),
      `${code}: Fee cannot be copied into Hours: Fee is an amount in a currency and Hours is not.`,
    ],
    [
      'a stored-currency amount copied without its currency',
      raiseJob({
        header: [
          { from: f('survey_name'), to: f('job_name') },
          { from: f('survey_budget'), to: f('job_budget') },
        ],
      }),
      `${code}: Copy Currency into Currency as well: Budget is an amount in that currency.`,
    ],
  ];
  for (const [name, member, expected] of cases)
    assert.equal(refusal(member, on), expected, name);
});

test('R16: an authored member never carries IDs', () => {
  assert.equal(
    customization.authoredGenerationIdsProblem(
      customization.recordGenerationIds(
        customization.DeclareDocumentGenerationSchema.parse(raiseRepairOrder()),
      ),
    ),
    'Button IDs are assigned when the change is saved.',
  );
  assert.equal(
    customization.authoredGenerationIdsProblem(
      customization.DeclareDocumentGenerationSchema.parse(raiseRepairOrder()),
    ),
    null,
  );
});

test('D12: the recorded IDs replay verbatim, never re-derived', () => {
  const recorded = customization.preparePatchForRecording(
    customization.CustomizationPatchSchema.parse(
      raiseRepairOrder({ label: 'Raise repair order' }),
    ),
  ) as Json;
  const moved = {
    ...recorded,
    ids: {
      stem: 'kept_stem',
      operationId: 'northstar.app:operation.custom_kept_stem_generate',
      permissionId: 'northstar.app:permission.custom_kept_stem_generate',
    },
  };
  const outcome = customization.applyCustomizationPatches(types, [
    customization.CustomizationPatchSchema.parse(moved),
  ]);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  assert.deepEqual(
    (outcome.authored.documentGenerations as Json[]).map((g) => g.operationId),
    ['northstar.app:operation.custom_kept_stem_generate'],
    'replay writes the recorded operation ID, never a re-derived one',
  );
});

test('preview: the Raise button in plain words', () => {
  const outcome = apply(raiseRepairOrder());
  assert.ok(outcome.status === 'applied');
  const text = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(types) as never,
    to: normalizeApplicationPackage(outcome.authored as Json) as never,
    storage: [],
  }).text;
  assert.ok(
    text.includes(
      '“Raise repair order” on “Inspection”: creates one “Repair order” linked back to it, copying “Name”, and up to 100 “Findings” lines into “Lines” (copying “Part”, “Hours” and “Rate”), each calculated and checked as if a person added it. Pressing it again names the “Repair order” it made; once that is archived, or cancelled for good, it makes another. Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the first one.',
    ),
    text,
  );
});

test('the owner examples are the fixture, byte for byte in meaning', () => {
  const read = (name: string) =>
    JSON.parse(
      readFileSync(`apps/api/scripts/examples/${name}.json`, 'utf8'),
    ) as unknown;
  assert.deepEqual(read('inspection-repair'), docgenTypes());
  assert.deepEqual(read('raise-repair-order'), raiseRepairOrder());
});

test('CUSTOMIZE-LINK-LATER: the back link added to a published repair order type, then Raise, compiles', () => {
  const types = docgenTypes();
  const withoutLink = {
    ...types,
    patches: types.patches.filter((p) => p.kind !== 'addLink'),
  };
  const linked = customization.applyCustomizationPatches(
    base,
    [
      customization.preparePatchForRecording(
        customization.CustomizationPatchSchema.parse(withoutLink),
      ),
      customization.CustomizationPatchSchema.parse({
        kind: 'addLink',
        entity: DOCGEN.repair,
        label: 'Inspection',
        target: DOCGEN.inspection,
      }),
    ],
    [],
    true,
  );
  assert.ok(linked.status === 'applied', JSON.stringify(linked));
  const raised = apply(raiseRepairOrder(), linked.authored as Json);
  assert.ok(raised.status === 'applied', JSON.stringify(raised));
  const compiled = compileOpenItems(
    raised.authored as never,
    raised.permissionBindings,
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
});

// X5-DOCGEN-3a (docs/design-notes/X5-DOCGEN-3-DESIGN.md §Stored shape, §Cap):
// one record per source line.
const ticketTypes = (() => {
  const outcome = apply(docgenTicketTypes());
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Json;
})();
const perLine = (target: Json) =>
  raiseTicketPerFinding({
    target: { ...(raiseTicketPerFinding().target as Json), ...target },
  });

test('X5-DOCGEN-3a: a per-line Raise applies, compiles under the per-line reader rung, and records its line table', () => {
  const outcome = apply(raiseTicketPerFinding(), ticketTypes);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  const generation = (outcome.authored.documentGenerations as Json[]).find(
    (g) => g.operationId === DOCGEN_TICKET.operation,
  )!;
  assert.deepEqual((generation.target as Json).perLine, {
    relationId: DOCGEN.findingsParent,
  });
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  ) as unknown as {
    status: string;
    bundle: {
      releaseManifest: {
        projections: {
          familyId: string;
          requiredRuntimeCapability: { minimumVersion: number };
        }[];
      };
    };
  };
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled.status));
  assert.ok(DOCGEN_PER_LINE_SURFACE_READER > DOCGEN_BILL_SURFACE_READER);
  assert.ok(
    compiled.bundle.releaseManifest.projections.some(
      (p) =>
        p.familyId ===
          'northstar.compiler:projection-family.surface-manifest' &&
        p.requiredRuntimeCapability.minimumVersion >=
          DOCGEN_PER_LINE_SURFACE_READER,
    ),
    'a runtime that cannot parse perLine refuses the release',
  );
});

test('X5-DOCGEN-3a: each per-line refusal in its plain sentence', () => {
  const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
  const cases: [string, Json, string][] = [
    [
      'perLine beside lines',
      perLine({
        lines: (raiseRepairOrder().target as Json).lines,
      }),
      `${code}: Raise work tickets raises one record per line and copies line values into it; it cannot also copy lines into a line table.`,
    ],
    [
      'perLine on every press',
      perLine({ repeat: 'eachPress' }),
      `${code}: Raise work tickets raises one record per line once; a line is never raised twice.`,
    ],
    [
      'perLine naming a line table of another record type',
      perLine({ perLine: { relation: DOCGEN.repairLinesParent } }),
      `${code}: Choose a line table of Inspection to raise one record per line from.`,
    ],
    [
      'a header map reading a line field without perLine',
      perLine({ perLine: undefined }),
      `${code}: Choose a field or link of Inspection to copy from.`,
    ],
    [
      "a header map reading another table's line field",
      perLine({
        header: [
          { from: f('repair_order_lines_part'), to: f('work_ticket_name') },
        ],
      }),
      `${code}: Choose a field or link of Inspection to copy from.`,
    ],
  ];
  for (const [name, member, expected] of cases)
    assert.equal(refusal(member, ticketTypes), expected, name);
});

test('X5-DOCGEN-3a: a per-line Raise replays verbatim (recorded IDs and perLine)', () => {
  const recorded = customization.preparePatchForRecording(
    customization.CustomizationPatchSchema.parse(raiseTicketPerFinding()),
  ) as Json;
  const first = customization.applyCustomizationPatches(ticketTypes, [
    customization.CustomizationPatchSchema.parse(recorded),
  ]);
  const replayed = customization.applyCustomizationPatches(ticketTypes, [
    customization.CustomizationPatchSchema.parse(
      JSON.parse(JSON.stringify(recorded)),
    ),
  ]);
  assert.ok(first.status === 'applied' && replayed.status === 'applied');
  assert.deepEqual(
    replayed.authored.documentGenerations,
    first.authored.documentGenerations,
  );
  assert.deepEqual((recorded.target as Json).perLine, {
    relation: DOCGEN.findingsParent,
  });
});

test('X5-DOCGEN-3a preview: one record per line, the cap, and pressing again', () => {
  const outcome = apply(raiseTicketPerFinding(), ticketTypes);
  assert.ok(outcome.status === 'applied');
  const text = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(ticketTypes) as never,
    to: normalizeApplicationPackage(outcome.authored as Json) as never,
    storage: [],
  }).text;
  assert.ok(
    text.includes(
      '“Raise work tickets” on “Inspection”: creates one “Work ticket” for each line of “Findings”, linked back to it, copying “Part”, “Hours” and “Name”. A press raises up to 25 lines in line order, all or none; pressing again raises only lines not raised yet and says how many are left. A line is raised once while its “Work ticket” is live and not cancelled for good.',
    ),
    text,
  );
});

// X5-DOCGEN-3b (docs/design-notes/X5-DOCGEN-3-DESIGN.md §3b): the built-in
// purchase order, admitted by its module's `generationTarget`.
const poTypes = (() => {
  const outcome = apply(docgenPoTypes());
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Json;
})();

test('X5-DOCGEN-3b: a Raise into the built-in purchase order applies without a back link, is confirmed by a person, stamps the order date, and compiles under the built-in rung', () => {
  const outcome = apply(raisePurchaseOrder(), poTypes);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  const generation = (outcome.authored.documentGenerations as Json[]).find(
    (g) => g.operationId === DOCGEN_PO.operation,
  )!;
  const target = generation.target as Json;
  assert.equal(target.backLinkRelationId, undefined);
  assert.deepEqual(target.stampFieldIds, [
    DOCGEN_PO.field('purchase_order_order_date'),
  ]);
  const action = rows(outcome.authored as Json, 'operations').find(
    (o) => o.operationId === DOCGEN_PO.operation,
  )!;
  assert.equal(action.confirmation, 'humanRequired');
  const grant = rows(outcome.authored as Json, 'permissions').find(
    (p) => p.permissionId === DOCGEN_PO.permission,
  )!;
  assert.equal(
    (grant.resource as Json).targetId,
    DOCGEN_PO.order,
    "the button's grant is a copy of the purchase order's create grant",
  );
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  ) as unknown as {
    status: string;
    bundle: {
      releaseManifest: {
        projections: {
          familyId: string;
          requiredRuntimeCapability: { minimumVersion: number };
        }[];
      };
    };
  };
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled.status));
  assert.ok(
    compiled.bundle.releaseManifest.projections.some(
      (p) =>
        p.familyId ===
          'northstar.compiler:projection-family.surface-manifest' &&
        p.requiredRuntimeCapability.minimumVersion >=
          DOCGEN_BUILT_IN_SURFACE_READER,
    ),
  );
});

test('X5-DOCGEN-3b: each built-in target refusal in its plain sentence', () => {
  const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
  const p = DOCGEN_PO.field;
  const f2 = DOCGEN.field;
  const withCost = raisePurchaseOrder({
    lines: {
      ...((raisePurchaseOrder().target as Json).lines as Json),
      map: [
        ...(((raisePurchaseOrder().target as Json).lines as Json)
          .map as Json[]),
        {
          from: f2('material_request_lines_cost'),
          to: p('purchase_order_line_unit_price'),
        },
      ],
    },
  });
  // A tenant type whose create carries the admission (a patch cannot write
  // it; the binder refuses it wherever it comes from).
  const forged = structuredClone(ticketTypes);
  const ticketCreate = rows(forged, 'operations').find(
    (o) =>
      o.operationId === 'northstar.app:operation.custom_work_ticket_create',
  )!;
  ticketCreate.generationTarget = {
    fields: [f2('work_ticket_name')],
  };
  const cases: [string, Json, string, Json][] = [
    [
      'a cost field outside the allow-list',
      withCost,
      `${code}: Unit price cannot be filled by a button on Purchase order.`,
      poTypes,
    ],
    [
      'a header field outside the allow-list',
      raisePurchaseOrder({
        header: [
          ...((raisePurchaseOrder().target as Json).header as Json[]),
          {
            from: f2('material_request_name'),
            to: p('purchase_order_payment_terms'),
          },
        ],
      }),
      `${code}: Payment terms cannot be filled by a button on Purchase order.`,
      poTypes,
    ],
    [
      'the stamped order date mapped',
      raisePurchaseOrder({
        header: [
          ...((raisePurchaseOrder().target as Json).header as Json[]),
          {
            from: f2('material_request_name'),
            to: p('purchase_order_order_date'),
          },
        ],
      }),
      `${code}: Purchase order: that field is filled by the button itself.`,
      poTypes,
    ],
    [
      'a built-in target on every press',
      raisePurchaseOrder({ repeat: 'eachPress' }),
      `${code}: Raise purchase order raises a Purchase order once per record; it cannot raise one on every press.`,
      poTypes,
    ],
    [
      'a built-in type its module does not admit',
      raisePurchaseOrder({
        // DOCUMENT-FROM-SOURCE-1 admits the sales order; a shipment is not.
        entity: 'northstar.app:entity.shipment',
        header: [],
        lines: undefined,
      }),
      `${code}: Choose a company-owned record type you built as the record to create.`,
      poTypes,
    ],
    [
      'a tenant type carrying the admission',
      perLine({}),
      `${code}: Only a built-in record type's own module can offer it to a button.`,
      forged,
    ],
  ];
  for (const [name, member, expected, on] of cases)
    assert.equal(refusal(member, on), expected, name);
});

test('X5-DOCGEN-3b: the compiler refuses an admission on a tenant create no button targets, and on a built-in type that is not company-owned', () => {
  const rule =
    "Only a built-in, company-owned record type's own create can be offered to a button.";
  const ruleOf = (authored: Json, bindings: readonly unknown[]) => {
    const compiled = compileOpenItems(
      authored as never,
      bindings,
    ) as unknown as {
      status: string;
      diagnostics?: { rule?: string }[];
    };
    return compiled.status === 'compiled'
      ? 'compiled'
      : (compiled.diagnostics ?? []).map((d) => d.rule).join(' | ');
  };
  // (a) generationTarget forged onto a tenant create that no button targets,
  // so the binder never runs.
  const tickets = apply(docgenTicketTypes());
  assert.ok(tickets.status === 'applied', JSON.stringify(tickets));
  const tenant = structuredClone(tickets.authored as Json);
  rows(tenant, 'operations').find(
    (o) =>
      o.operationId === 'northstar.app:operation.custom_work_ticket_create',
  )!.generationTarget = { fields: [f('work_ticket_name')] };
  // (b) generationTarget on a built-in type that is shared, not company-owned.
  const shared = structuredClone(base);
  rows(shared, 'operations').find(
    (o) => o.operationId === 'northstar.app:operation.item_create',
  )!.generationTarget = { fields: ['northstar.app:field.item_description'] };
  assert.deepEqual(
    {
      tenant: ruleOf(tenant, tickets.permissionBindings),
      shared: ruleOf(shared, []),
    },
    { tenant: rule, shared: rule },
    'the compiler refuses an admission the binder never sees',
  );
});
