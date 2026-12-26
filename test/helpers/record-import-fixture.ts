import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { RECORD_IMPORT_COMPONENT } from '../../packages/canonical-model/src/schemas.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
} from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { acknowledgementForBase } from './reports-preceding-release.js';
import { withoutCommerceReaders } from './without-stated-total.js';
import { withoutDocumentPosting } from './without-document-posting.js';
import { withoutCapabilityMoves } from './without-capability-moves.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
const ns = 'northstar.app:';
export const customer = 'custom_customer_import';
export const keyless = 'custom_delivery_note';
export const shared = 'custom_shared_note';
export const taskId = (local: string) => ns + 'surface.' + local + '_import';
export const field = (local: string, key: string) =>
  ns + 'field.' + local + '_' + key;

export function importApplication({
  isolateReader = false,
  /** More changes of the design, and more columns for the customers. */
  also = [],
  columns = [],
}: {
  isolateReader?: boolean;
  also?: readonly unknown[];
  columns?: readonly string[];
} = {}) {
  const composed = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  );
  const base = withoutCapabilityMoves(
    withoutDocumentPosting(
      isolateReader ? withoutCommerceReaders(composed) : composed,
    ),
  );
  const applied = applyCustomizationPatches(
    base,
    [
      {
        kind: 'addRecordType',
        label: 'Customer import',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Customer Code', type: 'text', unique: 'company' },
          { label: 'Trading Name', type: 'text', required: true },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Delivery note',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Description', type: 'text', required: true },
          { label: 'Destination', type: 'text', required: true },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Shared note',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Description', type: 'text', required: true }],
      },
      {
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: {
          kind: 'tenantRecordType',
          recordTypeId: ns + 'entity.' + keyless,
        },
        fieldId: field(keyless, 'arrival'),
        label: 'Arrival',
        required: false,
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
      },
      ...also,
    ].map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied),
  );
  if (applied.status !== 'applied') throw new Error('invalid import fixture');
  const authored = applied.authored;
  const code = field(keyless, 'description');
  const name = field(keyless, 'destination');
  const operand = (fieldId: string) => ({
    kind: 'field',
    schemaVersion: 'v6',
    fieldId,
    select: 'value',
  });
  authored.formulaRules = [
    ...((authored.formulaRules as unknown[] | undefined) ?? []),
    {
      kind: 'validationRule',
      schemaVersion: 'v6',
      ruleId: ns + 'validation.destination_differs_from_description',
      targetId: ns + 'entity.' + keyless,
      boundOperationIds: [ns + 'operation.' + keyless + '_create'],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
      absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'Enter a destination different from the description.',
      fieldAnchors: [name],
      predicate: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'notEqual',
        left: operand(name),
        right: operand(code),
      },
    },
  ];
  const surfaces = authored.surfaces as {
    surfaceId: string;
    slots: { content: unknown }[];
    module: unknown;
    dataSource: unknown;
  }[];
  for (const [local, fields] of [
    [customer, ['customer_code', 'trading_name', ...columns]],
    [shared, ['description']],
    [keyless, ['description', 'destination', 'arrival']],
  ] as const) {
    const list = surfaces.find(
      (s) => s.surfaceId === ns + 'surface.' + local + '_list',
    )!;
    surfaces.push({
      ...list,
      archetype: 'task',
      list: undefined,
      surfaceRole: undefined,
      workspace: { membership: 'contextual' },
      label: 'Import ' + local,
      surfaceId: taskId(local),
      slots: ['decision', 'scanInput', 'primaryAction'].map((slot, i) => ({
        kind: 'surfaceSlot',
        schemaVersion: 'v6',
        orderKey: i + 1,
        slot,
        slotId: ns + 'slot.' + local + '_import_' + i,
        content: list.slots[0]!.content,
      })),
      recordImport: {
        component: RECORD_IMPORT_COMPONENT,
        mode: 'create',
        entityId: ns + 'entity.' + local,
        operationId: ns + 'operation.' + local + '_create',
        fields: fields.map((f) => ({ fieldId: field(local, f) })),
      },
    } as typeof list);
  }
  const definition = normalizeApplicationPackage(
    JSON.parse(
      JSON.stringify({
        ...authored,
        package: { ...(authored.package as object), provenance: 'firstParty' },
      }),
    ),
  );
  const normalizedDefinitionBytes = Buffer.from(canonicalize(definition));
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const approval = acknowledgementForBase(base);
  const compiled = compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(bootstrap.compiled),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: definition.languageVersion,
        normalizationProfileVersion: definition.normalizationProfileVersion,
      },
    },
    {
      ...approval,
      evaluatorBindings: [
        ...(approval.evaluatorBindings ?? []),
        ...applied.permissionBindings,
      ],
    },
  );
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(
      compiled.status === 'compiled' ? null : compiled.diagnostics,
    ),
  );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v1',
    application: serializeRelease({ compiled, normalizedDefinitionBytes }),
    bootstrap: serializeRelease(bootstrap),
  };
}
