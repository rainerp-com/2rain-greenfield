/**
 * CODE-FLOW-1: two trades of made-up record types that no code names. Zibbets
 * go on outings (a rental); quillons are cut, welded and probed (a workshop).
 * Everything goes through the Customize kinds an owner uses.
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type { PaperFill } from '../../packages/canonical-model/src/paper-fill.js';
import type { StandingWish } from '../../packages/canonical-model/src/standing-wish.js';
import { enginesInUse } from '../../packages/canonical-model/src/engines-in-use.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { partyRuntimeProjections } from '../fixtures/g2/party/compiler.js';
import { hireBase, hireRelease, type Row } from './company-rule-fixture.js';

const id = (local: string) => `northstar.app:${local}`;
export const entity = (type: string) => id(`entity.custom_${type}`);
export const operation = (local: string) => id(`operation.custom_${local}`);
export const query = (local: string) => id(`query.custom_${local}`);
export const field = (local: string) => id(`field.custom_${local}`);
export const relation = (local: string) => id(`relation.custom_${local}`);
export const state = (local: string) => id(`state.custom_${local}`);
/** The parameter that holds the company of a read. */
export const companyOf = (local: string) =>
  id(`parameter.custom_${local}_legal_entity_scope`);

const type = (label: string, fields: readonly Row[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }, ...fields],
});
const link = (owner: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(owner),
  label,
  target: entity(target),
});
const stages = (
  owner: string,
  moves: readonly (readonly [
    from: string,
    to: string,
    label: string,
    cancels?: 'cancels',
  ])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(owner),
  initial: moves[0]![0],
  states: [...new Set(moves.flatMap(([from, to]) => [from, to]))].map(
    (label) => ({ label }),
  ),
  transitions: moves.map(([from, to, label, cancels]) => ({
    from,
    to,
    label,
    ...(cancels && { cancels: true }),
  })),
});
const number = (label: string) => ({ label, type: 'decimal', scale: 2 });

/** The types and buttons of both trades, as their owners draw them. */
export function flowDesign(): CustomizationPatch[] {
  return [
    type('Zibbet', []),
    stages('zibbet', [
      ['Ready', 'In service', 'Needs service'],
      ['In service', 'Ready', 'Service done'],
    ]),
    type('Outing', [
      number('Hours used'),
      number('Levy quantity'),
      number('Levy price'),
      { label: 'Back on', type: 'date' },
    ]),
    link('outing', 'Zibbet', 'zibbet'),
    stages('outing', [
      ['Out', 'Back', 'Came back'],
      ['Back', 'Out', 'Reopen'],
      ['Back', 'Called off', 'Call off', 'cancels'],
    ]),
    type('Levy', [
      number('Quantity'),
      number('Price'),
      { label: 'Charged on', type: 'date' },
    ]),
    link('levy', 'Outing', 'outing'),
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Raise levy',
      source: entity('outing'),
      target: {
        kind: 'create',
        entity: entity('levy'),
        backLink: relation('levy_outing'),
        header: [
          ['outing_name', 'levy_name'],
          ['outing_levy_quantity', 'levy_quantity'],
          ['outing_levy_price', 'levy_price'],
          ['outing_back_on', 'levy_charged_on'],
        ].map(([from, to]) => ({ from: field(from!), to: field(to!) })),
        repeat: 'once',
      },
    },
    type('Quillon', [number('Weight'), { label: 'Promised', type: 'date' }]),
    stages('quillon', [
      ['Cut', 'Welded', 'Weld'],
      ['Welded', 'Probed', 'Pass'],
      ['Welded', 'Cut', 'Send back'],
    ]),
    // A quillon is promised for a day; until it is welded it can be late.
    {
      kind: 'declareStepDeadline',
      entity: entity('quillon'),
      state: state('quillon_cut'),
      dayField: field('quillon_promised'),
    },
    type('Probe', [number('Reading')]),
    link('probe', 'Quillon', 'quillon'),
  ] as unknown as CustomizationPatch[];
}

export function flowRelease(more: readonly unknown[] = []) {
  const applied = applyCustomizationPatches(hireBase(), [
    ...flowDesign(),
    ...(more as CustomizationPatch[]),
  ]);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 900),
  );
  const { authored } = applied as { authored: Row };
  return { authored, compiled: hireRelease(authored) };
}

const uuid = (last: number) =>
  `00000000-0000-4000-8000-0000000000${String(last)}`;
/** A view of the release without a database; the policy is not asked here. */
export function flowView(
  release: ReturnType<typeof flowRelease>['compiled'],
): Promise<RequestRuntimeView> {
  const { compiled, normalizedDefinitionBytes } =
    parseCompiledApplication(release).application;
  // As the service works it out whenever it loads a release.
  const engines = enginesInUse(
    JSON.parse(new TextDecoder().decode(normalizedDefinitionBytes)),
  );
  return new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => ({
      environmentId: uuid(10),
      principalId: uuid(11),
      tenantId: uuid(12),
    })),
    {
      load: async ({ environmentId, tenantId }) => ({
        environmentId,
        tenantId,
        pointer: { fence: 1, pointerId: uuid(13) },
        projections: partyRuntimeProjections(compiled),
        ...(engines && { engines }),
        release: { contentHash: compiled.releaseRoot, releaseId: uuid(14) },
      }),
    },
    {
      authorize: async () => ({
        decision: 'ALLOW',
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: 'fixture',
      }),
      readCurrentVersion: async () => ({ policyVersion: 'fixture' }),
    },
  ).run({}, async (view) => view);
}

export interface FlowMade {
  readonly workflowId: string;
  readonly trigger: unknown;
  readonly grants: {
    readonly operations: readonly string[];
    readonly queries: readonly string[];
    readonly proposes?: readonly string[];
    readonly reads?: readonly string[];
    readonly papers?: readonly PaperFill[];
  };
  readonly wishes?: readonly StandingWish[];
  readonly body: string;
  readonly fixtures: readonly unknown[];
}
