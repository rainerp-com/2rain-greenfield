/** BOOKING-EDGES-1: the release of the three-in-one company, without a database. */
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import {
  askedByBlock,
  bookingRuleTargets,
  draftResourceStatusChange,
} from '../../packages/customization/src/booking-rules.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { composeThreeInOne, TYPES } from './three-in-one-setup.js';

const NS = 'northstar.app';
const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
const op = (local: string) => `${NS}:operation.${local}`;
const unitState = (local: string) => `${NS}:state.${TYPES.unit}_${local}`;

/** The configured company as the next release of the demo deployment; `more`
 * are changes made through Customize after the company's own. */
export function edgesRelease(
  more: readonly CustomizationPatch[] = [],
  /** Another stage list for the units that cannot be booked. */
  blocked?: readonly string[],
  /** What no Customize change makes yet, written into the design by hand. */
  revise?: (authored: Record<string, unknown>) => void,
  company = composeThreeInOne(),
) {
  const { base, authored: own, changes } = company;
  // BOOKING-EDGES-1 (round 6): the steps first, the list last, as this company
  // is set up: the steps say nothing, and the list carries the owner's answers.
  const said = new Set(
    more.flatMap((change) =>
      change.kind === 'addLinkedStep' && change.keeps
        ? [`${change.entity} ${change.action}`]
        : [],
    ),
  );
  const steps = blocked
    ? more.map((change) => {
        if (change.kind !== 'addLinkedStep') return change;
        const silent = { ...change };
        delete silent.keeps;
        return silent;
      })
    : more;
  const make = (...last: readonly CustomizationPatch[]) => {
    const applied = applyCustomizationPatches(
      base,
      [...changes.map((change) => change.patch), ...steps, ...last],
      undefined,
      last.length > 0,
    );
    if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
    return applied.authored as typeof own;
  };
  const list = (of: typeof own): CustomizationPatch => {
    const offers = bookingRuleTargets(of as never);
    const unit = `${NS}:entity.${TYPES.unit}`;
    const block = offers.blocks.find((b) => b.resourceEntity === unit)!;
    const predicate = {
      fieldId: block.current!.predicate!.fieldId,
      values: blocked!.map(unitState) as [string, ...string[]],
    };
    return {
      kind: 'changeSet',
      patches: draftResourceStatusChange(
        offers,
        unit,
        predicate,
        askedByBlock(block, predicate).map(({ entity, action, link }) => ({
          entity,
          action,
          link,
          keeps: said.has(`${entity} ${action}`),
        })),
      ),
    } as CustomizationPatch;
  };
  const made = more.length || blocked ? make() : own;
  const authored = structuredClone(blocked ? make(list(made)) : made);
  // Installed as the application's own release, as the company itself is.
  authored.package = base.package;
  // The demo deployment has no staff roles, so any holder of the right to
  // approve decides here; the journeys keep the named role.
  // The unit's page also offers its repair as a Task, as a page with a popup
  // or its own buttons does: a second route to the same move.
  const unitPage = (
    authored.surfaces as {
      surfaceId: string;
      composition?: { actions: unknown[] };
    }[]
  ).find((s) => s.surfaceId === `${NS}:surface.${TYPES.unit}_detail`);
  unitPage!.composition!.actions.push({
    actionId: `${NS}:action.${TYPES.unit}_repair_task`,
    label: 'Repair task',
    description: 'Send this unit to repair.',
    conditions: [],
    inputs: [],
    orderKey: 90,
    steps: [
      {
        stepId: `${NS}:step.${TYPES.unit}_repair_task`,
        operation: {
          kind: 'operationReference',
          schemaVersion: 'v6',
          targetId: op(`${TYPES.unit}_action_send_to_repair`),
        },
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
        ],
      },
    ],
  });
  // And a Task that makes a unit like this one and moves it: the record its
  // second step names does not exist while the Task is reviewed.
  const move = (local: string) => ({
    kind: 'operationReference',
    schemaVersion: 'v6',
    targetId: op(`${TYPES.unit}_${local}`),
  });
  const spare = `${NS}:step.${TYPES.unit}_spare_create`;
  unitPage!.composition!.actions.push({
    actionId: `${NS}:action.${TYPES.unit}_spare_task`,
    label: 'Spare task',
    description: 'Add a unit like this one and send it to repair.',
    conditions: [],
    inputs: [],
    orderKey: 91,
    steps: [
      {
        stepId: spare,
        operation: move('create'),
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'generated', value: 'uuid' },
          },
          {
            path: ['legalEntityId'],
            value: { source: 'generated', value: 'scope' },
          },
          {
            path: ['values', `${NS}:field.${TYPES.unit}_name`],
            value: { source: 'literal', value: 'Spare' },
          },
          ...['stock_item', 'kept_at', 'out_at'].map((name) => ({
            path: ['relations', `${NS}:relation.${TYPES.unit}_${name}`],
            // Only its review is asked for, so no unit is ever made from it.
            value: { source: 'literal', value: COMPANY },
          })),
        ],
      },
      {
        stepId: `${NS}:step.${TYPES.unit}_spare_repair`,
        operation: move('action_send_to_repair'),
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'step', stepId: spare, field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'step', stepId: spare, field: 'revision' },
          },
        ],
      },
    ],
  });
  for (const machine of authored.stateMachines as {
    transitions: { approval?: { approver?: unknown } }[];
  }[])
    for (const move of machine.transitions) delete move.approval?.approver;
  revise?.(authored as unknown as Record<string, unknown>);
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}
