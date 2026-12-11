/**
 * X5-DOCGEN slice 1 (Raise) through Customize, without PostgreSQL
 * (`docs/design-notes/X5-DOCGEN.md` §2, §6, §7; acceptance D3, D11, D12):
 * what the member writes (a dedicated grant copied from the target's create
 * grant, an action reading back the source, a record Task), each refusal in
 * its plain sentence, the preview, apply-accepted implies compiled, and the
 * recorded IDs replaying verbatim. Inspections and repair orders are a test
 * case only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { DOCGEN_CAPABILITY } from '../../packages/canonical-model/src/document-generation.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import {
  DOCGEN,
  DOCGEN_JOB,
  docgenJobTypes,
  docgenTypes,
  raiseJob,
  raiseRepairOrder,
  raiseReturnVisit,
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
      'a first-party source',
      raiseRepairOrder({ source: 'northstar.app:entity.sales_order' }),
      `${code}: Choose a company-owned record type you built as the record to raise from.`,
    ],
    [
      'a source that raises itself without an optional link to itself (SDG-S13c)',
      raise({ entity: DOCGEN.inspection }),
      `${code}: Choose an optional link on Inspection to Inspection, so the new Inspection points back to the one it came from.`,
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
      'the bill target (S36b, slice 2)',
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
      `${code}: Billing lines onto an invoice is not available yet; a later version adds it.`,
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

test('SDG-S13c: a job raises its return visit once, through its optional link to itself, under a copy of the job create grant', () => {
  const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
  const J = DOCGEN_JOB;
  const jobTypes = apply(docgenJobTypes());
  assert.ok(jobTypes.status === 'applied', JSON.stringify(jobTypes));
  const on = jobTypes.authored as Json;
  const accepted = apply(raiseReturnVisit(), on);
  assert.ok(accepted.status === 'applied', JSON.stringify(accepted));
  const authored = accepted.authored as Json;
  const compiled = compileOpenItems(
    authored as never,
    accepted.permissionBindings,
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
  assert.deepEqual(
    (authored.documentGenerations as Json[]).map((g) => [
      g.operationId,
      g.sourceEntityId,
      (g.target as Json).entityId,
      (g.target as Json).backLinkRelationId,
      (g.target as Json).repeat,
    ]),
    [[J.returnOperation, J.job, J.job, J.returnOf, 'once']],
  );
  const grant = rows(authored, 'permissions').find(
    (p) => p.permissionId === J.returnPermission,
  );
  const create = rows(authored, 'permissions').find(
    (p) => p.permissionId === 'northstar.app:permission.custom_job_create',
  );
  assert.ok(grant && create, 'the dedicated generation grant exists');
  assert.deepEqual(
    { ...grant, permissionId: create.permissionId },
    create,
    "the return visit's generation grant is a copy of the job create grant",
  );
  const cases: [string, Json, Json, string][] = [
    [
      'a same-type raise on every press',
      raiseReturnVisit({ repeat: 'eachPress' }),
      on,
      `${code}: A Job that raises another Job raises it once; choose Once.`,
    ],
    [
      'a same-type raise through a link to another type',
      raiseReturnVisit({ backLink: J.jobBackLink }),
      on,
      `${code}: Choose an optional link on Job to Job, so the new Job points back to the one it came from.`,
    ],
    [
      'a same-type raise through a required link to itself',
      raiseReturnVisit(),
      {
        ...on,
        relations: rows(on, 'relations').map((r) =>
          r.relationId === J.returnOf ? { ...r, required: true } : r,
        ),
      },
      `${code}: Choose an optional link on Job to Job, so the new Job points back to the one it came from.`,
    ],
  ];
  for (const [name, member, base, expected] of cases)
    assert.equal(refusal(member, base), expected, name);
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
      '“Raise repair order” on “Inspection”: creates one “Repair order” linked back to it, copying “Name”, and up to 100 “Findings” lines into “Lines” (copying “Part”, “Hours” and “Rate”), each calculated and checked as if a person added it. Pressing it again names the “Repair order” it made. Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the first one.',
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
