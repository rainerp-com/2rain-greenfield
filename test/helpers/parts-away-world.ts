/**
 * PARTS-1, TRIAL: a kite shop. Two parts of ours for the tests (the unit of an
 * item, "By batch" in its list of ways to follow it) and two over a record type
 * that no line of the program names (a box and an answer of a Kite stand).
 * Invented names only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  allPopupOptions,
  type PopupOption,
} from '../../packages/canonical-model/src/popup-actions.js';
import { registerEnginePart } from '../../packages/canonical-model/src/engine-parts.js';
import { recordCopyOffers } from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { authoredWith, baseAuthored } from './change-history-fixture.js';
import { takesFile } from './file-import-world.js';
import { rentalApplication } from './line-totals-fixture.js';
import type { FlowMade } from './workflow-flow-world.js';

export const N = 'northstar.app:';
export const ITEM = `${N}entity.item`;
export const STAND = `${N}entity.custom_kite_stand`;
/** A slip of the stock engine: ours, and a workflow may make one. */
export const SLIP = `${N}entity.inventory_transaction`;
export const slip = (name: string) => `${N}field.inventory_transaction_${name}`;
const slipType = (name: string) =>
  `${N}option.inventory_transaction_type_${name}`;
export const OPENING = slipType('opening');
export const NUDGE = `${N}entity.custom_nudge`;
export const item = (name: string) => `${N}field.item_${name}`;
export const stand = (name: string) => `${N}field.custom_kite_stand_${name}`;
const nudgeName = `${N}field.custom_nudge_name`;

type Rows = readonly Record<string, unknown>[];
/** The ID of an answer by its words, wherever the design has it. */
export const optionOf = (design: unknown, fieldId: string, label: string) =>
  String(
    (
      ((design as { fields: Rows }).fields.find(
        (one) => one.fieldId === fieldId,
      )?.fieldType ?? {}) as { options?: Rows }
    ).options?.find((one) => one.label === label)?.optionId,
  );
const has = (design: unknown, fieldId: string) =>
  (design as { fields: Rows }).fields.some((one) => one.fieldId === fieldId);

const part = (name: string, label: string) => ({
  partId: `made.up:part.${name}`,
  label,
  about: `${label} of a kite shop.`,
  takenOff: ['What was typed stays.'],
  clock: 'none' as const,
});
export const PARTS = {
  units: part('units', 'Units'),
  batches: part('batches', 'Batches'),
  care: part('care', 'Care'),
  gales: part('gales', 'Gales'),
};
registerEnginePart({
  ...PARTS.units,
  boxes: () => [
    { fieldId: item('base_unit'), fill: 'piece' },
    { fieldId: slip('reason_narrative'), fill: 'No reason asked' },
  ],
});
registerEnginePart({
  ...PARTS.batches,
  choices: (design) => [
    {
      fieldId: item('tracking'),
      optionId: optionOf(design, item('tracking'), 'By batch'),
    },
    { fieldId: slip('type'), optionId: OPENING },
  ],
});
registerEnginePart({
  ...PARTS.care,
  boxes: (design) =>
    has(design, stand('care')) ? [{ fieldId: stand('care') }] : [],
});
registerEnginePart({
  ...PARTS.gales,
  choices: (design) =>
    has(design, stand('wind'))
      ? [
          {
            fieldId: stand('wind'),
            optionId: optionOf(design, stand('wind'), 'Gale'),
          },
        ]
      : [],
});
export const turn = (name: keyof typeof PARTS, show: boolean) => ({
  kind: 'declareEnginePart',
  part: PARTS[name].partId,
  show,
});
export const turnAll = (show: boolean) => ({
  kind: 'changeSet',
  patches: (Object.keys(PARTS) as (keyof typeof PARTS)[]).map((name) =>
    turn(name, show),
  ),
});

const copyButton = (design: unknown, entity: string, noun: string) => {
  const offer = recordCopyOffers(design as Record<string, unknown>).find(
    ({ entityId }) => entityId === entity,
  )!;
  const declared = applyCustomizationPatches(design as never, [
    CustomizationPatchSchema.parse({
      kind: 'declareRecordCopy',
      entity,
      name: `Another ${noun}`,
      along: offer.parts
        .map(({ value }) => value)
        .filter((value) => !value.includes('item_alias')),
      starts: 'asTheyWere',
      ...(entity === ITEM && { asksField: item('sku') }),
    }),
  ]);
  assert.ok(
    declared.status === 'applied',
    JSON.stringify(declared).slice(0, 2000),
  );
  const page = entity.replace('entity.', 'surface.') + '_detail';
  const option = allPopupOptions(
    declared.authored as unknown as LayoutDefinition,
  ).find(
    ({ engine, surface }): boolean =>
      engine?.kind === 'copyRecord' && surface === page,
  ) as PopupOption;
  assert.ok(option, `no copy on ${page}`);
  const button = applyCustomizationPatches(declared.authored, [
    CustomizationPatchSchema.parse(
      popupCommand([option], {
        option: popupOptionId(option),
        label: `Another ${noun}`,
        yes: `Yes, another ${noun}`,
        inputs: option.fields.map(({ id }) =>
          id.endsWith(':ask.copy')
            ? { binding: id, source: 'constant', value: `Another ${noun}` }
            : { binding: id, source: 'entry' },
        ),
      }),
    ),
  ]);
  assert.ok(button.status === 'applied', JSON.stringify(button).slice(0, 2000));
  return button.authored;
};

export function kiteDesign() {
  const authored = authoredWith([
    {
      kind: 'addRecordType',
      label: 'Kite stand',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Care', type: 'text' },
        {
          label: 'Wind',
          type: 'choice',
          options: ['Calm', 'Gale'],
        },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Nudge',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    takesFile(ITEM),
    takesFile(STAND),
  ]);
  const design = copyButton(
    copyButton(authored, ITEM, 'item'),
    STAND,
    'stand',
  ) as Record<string, unknown>;
  design.package = baseAuthored().package;
  return design;
}
export const kiteRelease = (design = kiteDesign()) =>
  rentalApplication(design as never, customPermissionBindings(design));

/** A workflow of the shop that makes what a nudge says: "slip adjustment -" a
 * slip of stock, the third word its reason; "stand Gale" a stand. (No workflow
 * makes or changes an item: every company shares it.) */
export function maker(design: unknown, company: string): FlowMade {
  const [get, slipMade, standMade] = [
    `${N}query.custom_nudge_get`,
    `${N}operation.inventory_transaction_create`,
    `${N}operation.custom_kite_stand_create`,
  ];
  const scope = `${N}parameter.custom_nudge_get_legal_entity_scope`;
  const J = JSON.stringify;
  const recordId = randomUUID();
  const gale = optionOf(design, stand('wind'), 'Gale');
  const calm = optionOf(design, stand('wind'), 'Calm');
  const values = { [stand('name')]: 'By nudge', [stand('wind')]: calm };
  return {
    workflowId: 'maker',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: NUDGE,
    },
    grants: { operations: [slipMade, standMade], queries: [get] },
    body: `
  const nudge = sdk.query(${J(get)}, { recordId: event.recordId, ${J(scope)}: event.legalEntityId }).records[0];
  const [what, value, why] = String(nudge?.values[${J(nudgeName)}] ?? '').split(' ');
  if (what === 'slip') sdk.operation(${J(slipMade)}, { recordId: event.recordId, legalEntityId: event.legalEntityId, relations: {}, values: { ${J(slip('actor_id'))}: 'nudge', ${J(slip('recorded_at'))}: '2026-12-30T10:00:00.000Z', ${J(slip('effective_at'))}: '2026-12-30T10:00:00.000Z', ${J(slip('source_id'))}: event.recordId, ${J(slip('source_type'))}: 'inventoryTransaction', ${J(slip('state'))}: ${J(`${N}option.inventory_transaction_state_draft`)}, ${J(slip('type'))}: ${J(slipType(''))} + value, ...(why === '-' ? {} : { ${J(slip('reason_narrative'))}: why }) } } as never);
  if (what === 'stand') sdk.operation(${J(standMade)}, { recordId: event.recordId, legalEntityId: event.legalEntityId, relations: {}, values: { ${J(stand('name'))}: 'By nudge', ${J(stand('wind'))}: value === 'Gale' ? ${J(gale)} : ${J(calm)} } });
`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: NUDGE,
          recordId,
          legalEntityId: company,
        },
        effects: [
          {
            call: {
              kind: 'query',
              id: get,
              input: { recordId, [scope]: company },
            },
            result: {
              outcome: 'exact',
              records: [
                { recordId, revision: 1, values: { [nudgeName]: 'stand Calm' } },
              ],
            },
          },
          {
            call: {
              kind: 'operation',
              id: standMade,
              input: {
                recordId,
                legalEntityId: company,
                relations: {},
                values,
              },
            },
            result: {
              outcome: 'succeeded',
              readBack: { recordId, revision: 1, values: {} },
            },
          },
        ],
      },
    ],
  };
}
