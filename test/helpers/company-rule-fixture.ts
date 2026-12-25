/**
 * COMPANY-RULES-1 slice 1: two customers that both rent loaders. Both have the
 * same record types; every word is of the tests only.
 *   A  Hire "Returned" does nothing by itself; the cleaning rule sits on it.
 *   B  Hire "Returned" makes an Extra charge by a step of its own, so that a
 *      leak of anything a rule brings would show.
 * Everything goes through the Customize kinds, except the rule's compiled
 * program, which drafting makes (`compiledRule`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';

export type Row = Record<string, unknown>;
const id = (local: string) => `northstar.app:${local}`;
export const HIRE = id('entity.custom_hire');
export const LOADER = id('entity.custom_loader');
export const CHARGE = id('entity.custom_extra_charge');
export const HOURS = id('field.custom_hire_hours_used');
export const RETURNED = id('transition.custom_hire_returned');
export const RETURNED_OP = id('operation.custom_hire_action_returned');
export const NEEDS_SERVICE = id('operation.custom_loader_action_needs_service');
export const HIRE_LOADER = id('relation.custom_hire_loader');
const field = (local: string) => id(`field.custom_${local}`);

/** The record types and the button, as an owner of either customer draws them. */
export function hireDesign(): CustomizationPatch[] {
  const type = (label: string, fields: readonly Row[]) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }, ...fields],
  });
  return [
    type('Loader', []),
    {
      kind: 'declareLifecycle',
      entity: LOADER,
      initial: 'Ready',
      states: [{ label: 'Ready' }, { label: 'In service' }],
      transitions: [
        { from: 'Ready', to: 'In service', label: 'Needs service' },
        { from: 'In service', to: 'Ready', label: 'Service done' },
      ],
    },
    type('Hire', [
      { label: 'Hours used', type: 'decimal', scale: 1 },
      { label: 'Charge quantity', type: 'decimal', scale: 2 },
      { label: 'Cleaning price', type: 'decimal', scale: 2 },
      { label: 'Returned on', type: 'date' },
    ]),
    { kind: 'addLink', entity: HIRE, label: 'Loader', target: LOADER },
    {
      kind: 'declareLifecycle',
      entity: HIRE,
      initial: 'Out',
      states: [{ label: 'Out' }, { label: 'Returned' }, { label: 'Lost' }],
      transitions: [
        { from: 'Out', to: 'Returned', label: 'Returned' },
        { from: 'Returned', to: 'Out', label: 'Reopen' },
        { from: 'Out', to: 'Lost', label: 'Report lost' },
        { from: 'Lost', to: 'Returned', label: 'Found' },
      ],
    },
    type('Extra charge', [
      { label: 'Quantity', type: 'decimal', scale: 2 },
      { label: 'Price', type: 'decimal', scale: 2 },
      { label: 'Charged on', type: 'date' },
    ]),
    { kind: 'addLink', entity: CHARGE, label: 'Hire', target: HIRE },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Raise cleaning charge',
      source: HIRE,
      target: {
        kind: 'create',
        entity: CHARGE,
        backLink: id('relation.custom_extra_charge_hire'),
        header: [
          ['hire_name', 'extra_charge_name'],
          ['hire_charge_quantity', 'extra_charge_quantity'],
          ['hire_cleaning_price', 'extra_charge_price'],
          ['hire_returned_on', 'extra_charge_charged_on'],
        ].map(([from, to]) => ({ from: field(from!), to: field(to!) })),
        repeat: 'once',
      },
    },
  ] as unknown as CustomizationPatch[];
}

export const hireBase = (): Row =>
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Row;

export function hireAuthored(
  extra: readonly unknown[] = [],
  before: readonly unknown[] = [],
): Row {
  const result = applyCustomizationPatches(hireBase(), [
    ...hireDesign(),
    ...(before as CustomizationPatch[]),
    ...(extra as CustomizationPatch[]),
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
  return result.authored;
}

/** The button's operation, as the server names it. */
export const raiseOf = (authored: Row): string =>
  (authored.documentGenerations as { operationId: string }[])[0]!.operationId;

/** Customer B: its own action makes a record by itself. */
export function customerBAuthored(): Row {
  return hireAuthored([
    {
      kind: 'addLinkedStep',
      entity: HIRE,
      action: 'Returned',
      operation: raiseOf(hireAuthored()),
    },
  ]);
}

/** The release of one design, compiled on the application this tree ships. */
export function hireRelease(authored: Row) {
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    { ...authored, package: hireBase().package },
    customPermissionBindings(authored),
  );
}

/** The content digest of a release and of every artifact it is made of. */
export function releaseDigests(release: unknown) {
  const { compiled } = parseCompiledApplication(release).application;
  return {
    releaseRoot: compiled.releaseRoot,
    definition: compiled.bundle.releaseManifest.normalizedDefinitionDigest,
    artifacts: compiled.stagedArtifacts
      .map((artifact) => artifact.contentHash)
      .sort(),
  };
}

export const CLEANING_RULE = 'cleaning-rule';
export const takeOffCleaningRule = {
  kind: 'removeCompanyRule',
  logicBlockId: CLEANING_RULE,
} as const;

/** One step as a rule stores it: `LinkedStepDefinition`, bound to an answer. */
export const proposed = (
  port: string,
  operationId: string,
  rest: Row = {},
): Row => ({
  port,
  step: {
    kind: 'linkedStep',
    operationId,
    schemaVersion: 'v6',
    stepId: id(`linkedstep.rule_${port.toLowerCase()}`),
    time: 'confirmation',
    whenLinkEmpty: 'stop',
    ...rest,
  },
});
export const serviceStep = (port = 'service'): Row =>
  proposed(port, NEEDS_SERVICE, {
    relationId: HIRE_LOADER,
    operationKind: 'move',
  });
export const chargeStep = (port = 'charge'): Row =>
  proposed(port, id('operation.custom_hire_extra_charge_generate'), {
    operationKind: 'action',
  });

/**
 * The owner's example: a loader that comes back with more than 250 hours goes
 * to service and is charged for cleaning. Hours have one decimal place, so the
 * rule reads 251 as 2510.
 */
export function cleaningRuleBlock(
  change: { steps?: readonly Row[]; use?: Row; block?: Row } = {},
): Row {
  const steps = change.steps ?? [serviceStep(), chargeStep()];
  const ports = steps.map(({ port }) => String(port));
  const answers = (yes: boolean) =>
    Object.fromEntries(ports.map((port) => [port, yes]));
  return {
    logicBlockId: CLEANING_RULE,
    label: 'Cleaning rule',
    description:
      'More than 250 hours: the loader goes to service and the cleaning is charged.',
    inputs: [{ key: 'hours', label: 'Hours used', type: 'integer' }],
    outputs: ports.map((key) => ({ key, label: key, type: 'boolean' })),
    body: `const over = input.hours > 2500; return { ${ports.map((port) => `${port}: over`).join(', ')} };`,
    examples: [
      { label: '249 hours', input: { hours: 2490 }, output: answers(false) },
      { label: '250 hours', input: { hours: 2500 }, output: answers(false) },
      { label: '251 hours', input: { hours: 2510 }, output: answers(true) },
    ],
    uses: [
      {
        entityId: HIRE,
        inputs: [{ port: 'hours', fieldId: HOURS, decimals: 1 }],
        sets: [],
        guards: [],
        proposes: { transitionId: RETURNED, position: 1, steps },
        ...change.use,
      },
    ],
    ...change.block,
  };
}

/** The change that puts it on, as our own setup sends it. */
export const cleaningRule = (
  ...change: Parameters<typeof cleaningRuleBlock>
) => ({ kind: 'saveLogicBlock', block: cleaningRuleBlock(...change) });
