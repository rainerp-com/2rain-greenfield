/**
 * UNIT-DOWN-1 (docs/design-notes/UNIT-DOWN.md §5.1, slice 1 "Down blocks"):
 * a unit's own status, or its lifecycle state, blocks booking; a class member
 * is blocked through its class; the block's anchor cannot be removed under it.
 * Runtime proof is test/postgres/unit-down.test.ts and unit-down-members.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  BOOKING_RESOURCE_BLOCK_OPERATION_READER,
  bookingDeclarationProblem,
  bookingReaderFloor,
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  bookingRuleTargets,
  draftResourceBlock,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  compileInSandbox,
  customizationTargets,
  draftBookableResource,
  draftBookingClass,
  draftBookingSlot,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const ent = (local: string) => `${NS}:entity.custom_${local}`;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
const equipment = ent('equipment'),
  equipmentType = ent('equipment_type'),
  order = ent('rental_order');
const statusField = `${NS}:field.custom_equipment_status`;
const status = (name: string) => `${NS}:option.custom_equipment_status_${name}`;
const stateField = lifecycleStateField(`${NS}:machine.custom_equipment`);
const state = (name: string) => `${NS}:state.custom_equipment_${name}`;

const named = (label: string, fields: unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const types = [
  named('Equipment type'),
  named('Equipment', [
    {
      label: 'Status',
      type: 'choice',
      required: true,
      options: ['Ready', 'Down'],
    },
    { label: 'Condition', type: 'choice', options: ['Good', 'Worn'] },
  ]),
  named('Rental order'),
] as unknown as CustomizationPatch[];
const repairLifecycle = {
  kind: 'declareLifecycle',
  entity: equipment,
  initial: 'Ready',
  states: [{ label: 'Ready' }, { label: 'In repair' }],
  transitions: [
    { from: 'Ready', label: 'Send to repair', to: 'In repair' },
    { from: 'In repair', label: 'Repair done', to: 'Ready' },
  ],
} as unknown as CustomizationPatch;

function authored(chain: readonly CustomizationPatch[]) {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
  return (result as { authored: Row }).authored;
}
function refusal(chain: readonly CustomizationPatch[]) {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 400));
  return result as unknown as { code: string; message: string };
}
const compile = (chain: readonly CustomizationPatch[]) =>
  compileInSandbox({
    acknowledgement,
    base,
    chain,
    tip: serializeRelease(tip),
  });
function rules(chain: readonly CustomizationPatch[]) {
  return bookingRuleTargets(authored(chain) as never);
}
function block(
  chain: readonly CustomizationPatch[],
  resourceEntity: string,
  fieldId: string,
  values: string[],
  action: 'declare' | 'retire' = 'declare',
) {
  return draftResourceBlock(rules(chain), {
    kind: 'declareResourceBlock',
    resourceBlock:
      action === 'declare'
        ? { action, resourceEntity, fieldId, values }
        : { action, resourceEntity },
  }) as unknown as CustomizationPatch;
}

// The rental order books one named unit (BOOKING-SLOT-1).
const resource = draftBookableResource(
  bookableResourceTargets(authored(types) as never),
  {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: equipment },
  },
);
const withResource = [...types, resource];
const slot = (() => {
  const a = authored(withResource) as never;
  return draftBookingSlot(
    bookableResourceTargets(a),
    bookingOwnerTargets(a),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: order,
        resourceEntityId: equipment,
        role: 'unit',
        roleLabel: 'Unit',
      },
    },
    [resource],
  );
})();
const named_ = [...withResource, slot] as CustomizationPatch[];

// The rental order reserves an Equipment type; units are its members (S11).
const declareClass = (chain: readonly CustomizationPatch[]) =>
  draftBookingClass(
    customizationTargets(authored(chain) as never).bookingClasses!,
    {
      kind: 'declareBookingClass',
      bookingClass: {
        action: 'declare',
        resource: { entityId: equipmentType },
        member: { entityId: equipment },
        owner: { entityId: order },
      },
    },
  ) as unknown as CustomizationPatch;
const classChain = [
  ...types,
  repairLifecycle,
  declareClass([...types, repairLifecycle]),
];

const availabilityOf = (d: Row) =>
  (d.queries as Row[]).filter(
    (q) =>
      (q.sourceEntity as Row).targetId === equipment &&
      ((q.readModel as Row | undefined)?.capability as Row | undefined)
        ?.targetId === 'northstar.booking:capability.availability',
  );
const selectsField = (q: Row, fieldId: string) =>
  (q.selections as Row[]).some((s) => (s.field as Row).targetId === fieldId);

test('a lifecycle state declared after the role is offered as the status, grows the availability read and compiles (G1, G2)', async () => {
  const chain = [...named_, repairLifecycle];
  // Lifecycle never adds its state to a read-model query (apply/lifecycle.ts).
  assert.equal(
    availabilityOf(authored(chain)).some((q) => selectsField(q, stateField)),
    false,
  );
  const offer = rules(chain).blocks.find(
    (t) => t.resourceEntity === equipment,
  )!;
  assert.equal(offer.carrier, 'resourceBlocks');
  assert.deepEqual(
    offer.fields.find((f) => f.fieldId === stateField),
    {
      fieldId: stateField,
      label: 'State',
      values: [
        { valueId: state('ready'), label: 'Ready' },
        { valueId: state('in_repair'), label: 'In repair' },
      ],
    },
  );
  const down = block(chain, equipment, stateField, [state('in_repair')]);
  const full = [...chain, down];
  const d = authored(full);
  const queries = availabilityOf(d);
  assert.ok(queries.length > 0);
  for (const q of queries)
    assert.ok(
      selectsField(q, stateField),
      'availability does not read the state',
    );
  const hold = (d.operations as Row[]).find(
    (op) => (op.booking as Row | undefined)?.resourceBlocks,
  )!;
  assert.deepEqual((hold.booking as Row).resourceBlocks, {
    fieldId: stateField,
    values: [state('in_repair')],
  });
  // Replay reproduces the same package byte for byte.
  assert.equal(canonicalize(authored(full)), canonicalize(d));
  const compiled = await compile(full);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
  const lines = (
    compiled as unknown as {
      steps: readonly { rendered: { lines: readonly string[] } }[];
    }
  ).steps.at(-1)!.rendered.lines;
  assert.ok(
    lines.includes(
      'Blocks new bookings of “Equipment” while it is “In repair”. Each move is confirmed by a person; moving it on makes it bookable again.',
    ),
    lines.join('\n'),
  );
});

test('the lifecycle moves that put a unit in repair and take it out are confirmed by a person', () => {
  const d = authored([...named_, repairLifecycle]);
  for (const local of ['send_to_repair', 'repair_done']) {
    const op = (d.operations as Row[]).find(
      (o) =>
        o.operationId === `${NS}:operation.custom_equipment_action_${local}`,
    )!;
    assert.equal(op.confirmation, 'humanRequired', local);
  }
});

test('an optional choice field is refused with its cause (G3)', () => {
  assert.throws(
    () =>
      block(named_, equipment, `${NS}:field.custom_equipment_condition`, [
        `${NS}:option.custom_equipment_condition_worn`,
      ]),
    {
      message:
        "Condition can be left empty, so it cannot decide whether Equipment is down. Make it required, or use Equipment's status.",
    },
  );
});

test('a class member is blocked through its class with no availability query (G4, OR-1)', async () => {
  const offers = rules(classChain);
  const member = offers.blocks.find((t) => t.resourceEntity === equipment)!;
  assert.equal(member.carrier, 'memberBlocks');
  assert.ok(member.fields.some((f) => f.fieldId === statusField));
  assert.ok(member.fields.some((f) => f.fieldId === stateField));
  const down = block(classChain, equipment, stateField, [state('in_repair')]);
  const full = [...classChain, down];
  const d = authored(full);
  assert.equal(availabilityOf(d).length, 0, 'an availability read was minted');
  const carriers = (d.operations as Row[]).filter(
    (op) => (op.booking as Row | undefined)?.memberBlocks,
  );
  assert.equal(carriers.length, 1, 'the member block was copied');
  const b = carriers[0]!.booking as Row;
  assert.equal(b.bindingVersion, 'booking.class/v1');
  assert.equal(b.memberEntity, equipment);
  assert.equal(b.resourceBlocks, undefined, 'the class itself was blocked');
  const pkg = structuredClone(d);
  pkg.package = base.package;
  assert.equal(
    bookingReaderFloor(normalizeApplicationPackage(pkg)),
    BOOKING_RESOURCE_BLOCK_OPERATION_READER,
  );
  // Declaring again is refused: there is one rule, never a second mark.
  assert.throws(
    () => block(full, equipment, stateField, [state('in_repair')]),
    /requested rule state/u,
  );
  assert.match(
    refusal([...full, down]).code,
    /CUSTOMIZE_BOOKING_RULE_CONFLICT/u,
  );
  assert.equal(canonicalize(authored(full)), canonicalize(d));
  const compiled = await compile(full);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
  // Retiring the rule restores the class binding exactly.
  const retired = [...full, block(full, equipment, '', [], 'retire')];
  assert.equal(
    (authored(retired).operations as Row[]).some(
      (op) => (op.booking as Row | undefined)?.memberBlocks,
    ),
    false,
  );
});

test('removing the class that carries a member block is refused in plain words (W3, C11)', () => {
  const down = block(classChain, equipment, statusField, [status('down')]);
  const full = [...classChain, down];
  const retireClass = draftBookingClass(
    customizationTargets(authored(full) as never).bookingClasses!,
    {
      kind: 'declareBookingClass',
      bookingClass: { action: 'retire', classEntity: equipmentType },
    },
  ) as unknown as CustomizationPatch;
  const refused = refusal([...full, retireClass]);
  assert.equal(refused.code, 'CUSTOMIZE_BOOKING_RULE_CONFLICT');
  assert.equal(
    refused.message,
    'The booking of Equipment type carries the rule that blocks Equipment. Remove that rule first, then remove the booking.',
  );
  // Rule first, then the class: accepted.
  const retireRule = block(full, equipment, '', [], 'retire');
  authored([...full, retireRule, retireClass]);
});

test('the compiler refuses a member block its member read cannot see, two class carriers for one entity that disagree, and a field with no column (C13, W2)', () => {
  const down = block(classChain, equipment, statusField, [status('down')]);
  const d = authored([...classChain, down]);
  d.package = base.package;
  const ok = normalizeApplicationPackage(d);
  assert.equal(bookingDeclarationProblem(ok), undefined);
  const carrier = (pkg: Row) =>
    (pkg.operations as Row[]).find(
      (op) => (op.booking as Row | undefined)?.memberBlocks,
    )!;
  const mutate = (edit: (pkg: Row) => void) => {
    const copy = structuredClone(d);
    edit(copy);
    try {
      return bookingDeclarationProblem(normalizeApplicationPackage(copy));
    } catch (error) {
      throw new Error(
        JSON.stringify((error as { diagnostics?: unknown }).diagnostics).slice(
          0,
          600,
        ),
      );
    }
  };
  // A required choice field the member's Q0 get does not select.
  assert.equal(
    mutate((pkg) => {
      const fields = pkg.fields as Row[];
      const hidden = structuredClone(
        fields.find((f) => f.fieldId === statusField)!,
      );
      hidden.fieldId = `${NS}:field.custom_equipment_hidden`;
      hidden.label = 'Hidden';
      hidden.orderKey = 9990;
      for (const o of (hidden.fieldType as { options: Row[] }).options)
        o.optionId = String(o.optionId).replace('_status_', '_hidden_');
      fields.push(hidden);
      ((carrier(pkg).booking as Row).memberBlocks as Row).values = [
        `${NS}:option.custom_equipment_hidden_down`,
      ];
      ((carrier(pkg).booking as Row).memberBlocks as Row).fieldId =
        hidden.fieldId;
    }),
    String(carrier(d).operationId),
    'a member block its member read cannot see was compiled',
  );
  // A field that is not a stored column of the member (no domain).
  assert.equal(
    mutate((pkg) => {
      ((carrier(pkg).booking as Row).memberBlocks as Row).fieldId =
        `${NS}:field.custom_equipment_nothing`;
    }),
    String(carrier(d).operationId),
  );
  // Two class carriers for one entity must agree (the unit block and the member
  // block are separate paths; this pins carrier agreement only).
  const other = (d.operations as Row[]).find(
    (op) =>
      (op.booking as Row | undefined)?.bindingVersion === 'booking.class/v1' &&
      op !== carrier(d),
  )!;
  assert.ok(
    mutate((pkg) => {
      const twin = (pkg.operations as Row[]).find(
        (op) => op.operationId === other.operationId,
      )!;
      (twin.booking as Row).memberBlocks = {
        fieldId: statusField,
        values: [status('ready')],
      };
    }),
  );
});
