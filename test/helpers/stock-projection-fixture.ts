import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customPermissionBindings,
} from '../../packages/customization/src/index.js';
import {
  canonicalize,
  normalizeApplicationPackage,
  type V6AuthoredApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
} from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';

export const ns = 'northstar.app';
export const ref = (s: string) => ns + ':' + s;
const basePath = 'apps/web/release/app.authored.json';
export const base = JSON.parse(
  readFileSync(basePath, 'utf8'),
) as V6AuthoredApplicationPackage;
export const retained = parseCompiledApplication(
  JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
);
const entity = ref('entity.custom_ticket'),
  line = ref('entity.custom_ticket_lines');
const source = {
  id: ref('declaration.parts'),
  lineRelation: ref('relation.custom_ticket_lines_parent'),
  itemLink: ref('relation.custom_ticket_lines_part'),
  locationLink: ref('relation.custom_ticket_depot'),
  unitField: ref('field.custom_ticket_lines_unit'),
  openQuantityField: ref('field.custom_ticket_lines_open'),
  neededBy: ref('field.custom_ticket_lines_due'),
  openStates: [ref('state.custom_ticket_planned')],
};
let fixture: V6AuthoredApplicationPackage | undefined;
export function stockFixture(supply = true) {
  if (!fixture) {
    const patches = [
      {
        kind: 'addRecordType',
        label: 'Ticket',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLineTable',
        entity,
        label: 'Parts',
        fields: [
          { label: 'Unit', type: 'text' },
          { label: 'Open', type: 'decimal', scale: 2 },
          { label: 'Due', type: 'date' },
        ],
      },
      {
        kind: 'addLink',
        entity: line,
        label: 'Part',
        target: ref('entity.item'),
      },
      {
        kind: 'addLink',
        entity,
        label: 'Depot',
        target: ref('entity.location'),
      },
      {
        kind: 'declareLifecycle',
        entity,
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Inbound' }],
        transitions: [{ label: 'Receive', from: 'Planned', to: 'Inbound' }],
      },
    ];
    const applied = applyCustomizationPatches(base, [
      CustomizationPatchSchema.parse({ kind: 'changeSet', patches }),
    ]);
    assert.equal(
      applied.status,
      'applied',
      applied.status === 'applied' ? '' : JSON.stringify(applied),
    );
    fixture = applied.authored as V6AuthoredApplicationPackage;
  }
  const def = structuredClone(fixture);
  def.package.provenance = 'firstParty';
  def.stockDemands = [structuredClone(source)];
  if (supply)
    def.stockSupplies = [
      {
        ...source,
        id: ref('declaration.inbound'),
        openStates: [ref('state.custom_ticket_inbound')],
      },
    ];
  return def;
}
export function compileStock(
  def: V6AuthoredApplicationPackage,
  previous = retained.bootstrap.compiled,
) {
  const normalized = normalizeApplicationPackage(def);
  const bytes = Buffer.from(canonicalize(normalized));
  const ack = readUnboundPermissionAcknowledgementFor(
    basePath,
    normalized.package.packageId,
  );
  return compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(previous),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes: bytes,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: 'v6',
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    {
      ...ack,
      evaluatorBindings: [
        ...(ack.evaluatorBindings ?? []),
        ...(customPermissionBindings(def) as NonNullable<
          typeof ack.evaluatorBindings
        >),
      ],
    },
  );
}
