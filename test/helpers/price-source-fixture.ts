import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { bindCatalogPricing } from '../../packages/canonical-model/src/catalog-prices.js';
import { NS, type Authored } from './line-totals-fixture.js';

export function pricedVisitPatch(label = 'Site visit') {
  return CustomizationPatchSchema.parse(
    patchFromForm({
      action: 'draft',
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      field_1_label: 'Name',
      lines_label: 'Jobs',
      priced_quantity: 'Hours',
      line_1_label: 'Notes',
    }),
  );
}

const local = 'custom_service_visit';
const id = (kind: string, suffix = '') => `${NS}:${kind}.${local}${suffix}`;
const header = (name: string) => id('field', '_' + name);
export const serviceField = (name: string) => id('field', '_lines_' + name);

function servicePrices() {
  return bindCatalogPricing(NS, {
    header: {
      party: header('client'),
      currency: header('denomination'),
      date: header('visit_day'),
      frozenDate: header('rate_day'),
    },
    line: {
      entityId: id('entity', '_lines'),
      parentRelationId: id('relation', '_lines_parent'),
      item: serviceField('service'),
      quantity: serviceField('hours'),
      unitPrice: serviceField('rate'),
      listPrice: serviceField('quoted'),
      priceBasis: serviceField('origin'),
      priceSourceRowId: serviceField('entry'),
      priceSourceRevision: serviceField('version'),
      priceOverrideActor: serviceField('approved_by'),
      priceListId: serviceField('schedule'),
    },
    overridePermissionId: id('permission', '_override'),
  });
}

// Execution fixture only. The scalar client/service IDs are internal catalog
// references, not tenant link fields. There is no Customize price binding.
export function servicePricingFixture() {
  const patches = [
    {
      kind: 'addRecordType',
      label: 'Service visit',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Client', type: 'text', required: true },
        { label: 'Denomination', type: 'currency', required: true },
        { label: 'Visit day', type: 'date', required: true },
        { label: 'Rate day', type: 'date' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: id('entity'),
      label: 'Jobs',
      fields: [
        { label: 'Service', type: 'text', required: true },
        { label: 'Hours', type: 'decimal', scale: 2, required: true },
        { label: 'Rate', type: 'decimal', scale: 2 },
        { label: 'Quoted', type: 'decimal', scale: 2 },
        { label: 'Origin', type: 'text' },
        { label: 'Entry', type: 'text' },
        { label: 'Version', type: 'number' },
        { label: 'Approved by', type: 'text' },
        { label: 'Schedule', type: 'text' },
      ],
    },
  ];
  const result = applyCustomizationPatches(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    patches.map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'refused' && result),
  );
  const authored: Authored = result.authored;
  // The two price slots need the full catalog precision. Supply platform
  // fields here, beyond the scale available to custom decimal fields.
  const amounts = new Set([serviceField('rate'), serviceField('quoted')]);
  for (const field of authored.fields)
    if (amounts.has(field.fieldId))
      Object.assign(field.fieldType, { precision: 38, scale: 18 });
  authored.logicalFields = authored.logicalFields.filter(
    (field: { fieldId: string }) => !amounts.has(field.fieldId),
  );
  const {
    resolvedValue,
    overridePermission,
    priceDefault,
    listPrice,
    pickedList,
  } = servicePrices();
  // Compose a draft editor as trusted package code. Select scalar IDs via
  // lookups, keep evidence off the form, and display the two derived values.
  const editor = authored.surfaces.find(
    (s: { surfaceId: string }) => s.surfaceId === id('surface', '_form'),
  ).documentEditor;
  const lookup = (source: string) => ({
    queryId: NS + ':query.' + source + '_list',
    getQueryId: NS + ':query.' + source + '_get',
    labelFieldIds: [NS + ':field.' + source + '_name'],
  });
  editor.headerFields = [
    { fieldId: header('name'), label: 'Name' },
    { fieldId: header('client'), label: 'Client', reference: lookup('party') },
    { fieldId: header('denomination'), label: 'Denomination' },
    { fieldId: header('visit_day'), label: 'Visit day' },
  ];
  editor.lineFields = [
    {
      fieldId: serviceField('service'),
      label: 'Service',
      reference: lookup('item'),
    },
    { fieldId: serviceField('hours'), label: 'Hours' },
    { fieldId: serviceField('rate'), label: 'Rate', defaultFrom: priceDefault },
    {
      fieldId: serviceField('quoted'),
      label: 'Quoted',
      presentation: listPrice,
    },
    {
      fieldId: serviceField('schedule'),
      label: 'Schedule',
      presentation: pickedList,
    },
  ];
  const rule = resolvedValue({
    entityId: NS + ':entity.legal_entity',
    restrictFallbackFieldId: NS + ':field.legal_entity_lists_only',
  });
  authored.resolvedValues.push(rule);
  authored.permissions.push(overridePermission);
  const permissionBindings = customPermissionBindings(authored);
  return { authored, permissionBindings, rule };
}
