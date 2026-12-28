/** CODE-SCREEN-1: two trades that invented their own record types this
 * morning: a hire yard's machines, and a garden's plots with stages. */
import { randomUUID } from 'node:crypto';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import type { LogicBlockDefinition } from '../../packages/canonical-model/src/index.js';
import {
  customizationTargets,
  customPermissionBindings,
  draftedDrawing,
  drawingStart,
  logicBlockFromForm,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  checkLogicBlock,
  logicBlockCheckIssues,
} from '../../packages/postgres-provider/src/logic-block.js';
import { withCompiledLogicBlock } from '../../packages/postgres-provider/src/logic-block-verification.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { applied, patch } from './line-host-fixture.js';
import { readApp } from './time-totals-fixture.js';
import type { TimeWorld } from './time-clock-world.js';

type Row = Record<string, unknown>;
export const MACHINE = 'custom_machine';
export const PLOT = 'custom_plot';
export const listOf = (type: string) => `${NS}:surface.${type}_list`;

const types: readonly CustomizationPatch[] = [
  patch({
    kind: 'addRecordType',
    label: 'Machine',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      {
        label: 'Where it is',
        type: 'choice',
        options: ['Free', 'On hire', 'In repair'],
      },
      { label: 'Day price', type: 'decimal', scale: 2 },
      { label: 'Back on', type: 'date' },
    ],
  }),
  patch({
    kind: 'addRecordType',
    label: 'Plot',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  }),
  patch({
    kind: 'declareLifecycle',
    entity: `${NS}:entity.${PLOT}`,
    initial: 'Bare',
    states: [{ label: 'Bare' }, { label: 'Planted' }],
    transitions: [{ label: 'Plant', from: 'Bare', to: 'Planted' }],
  }),
];

export function drawingRelease(more: readonly CustomizationPatch[] = []) {
  const base = readApp() as Row;
  const authored = applied(base, [...types, ...more]) as Row;
  authored.package = base.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as Row,
    authored,
    customPermissionBindings(authored),
  );
}

export async function addRecord(
  w: TimeWorld,
  type: string,
  values: Record<string, unknown>,
  company: string = COMPANY,
): Promise<string> {
  const recordId = randomUUID();
  const made = await w.world.invoke(`${type}_create`, {
    recordId,
    legalEntityId: company,
    values: Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        `${NS}:field.${type}_${key}`,
        value,
      ]),
    ),
    relations: {},
  } as never);
  if (made.outcome !== 'succeeded') throw new Error(JSON.stringify(made));
  return recordId;
}

export const pageOf = (
  baseUrl: string,
  type: string,
  more: Record<string, string> = {},
  company: string = COMPANY,
) =>
  `${baseUrl}/?${new URLSearchParams({
    surface: listOf(type),
    [`${NS}:parameter.${type}_list_legal_entity_scope`]: company,
    ...more,
  }).toString()}`;

/** A drawing begun from a list as Customize begins it, with its program made
 * from its code as drafting makes it. */
export async function startedDrawing(
  authored: unknown,
  surfaceId: string,
  viewLabel: string | null,
  change: (block: LogicBlockDefinition) => LogicBlockDefinition = (block) =>
    block,
): Promise<CustomizationPatch> {
  const { lists } = customizationTargets(authored as never);
  const list = lists.find((one) => one.surfaceId === surfaceId)!;
  const surface = (
    authored as {
      surfaces: {
        surfaceId: string;
        list?: { views: { viewId: string; label: string }[] };
      }[];
    }
  ).surfaces.find((one) => one.surfaceId === surfaceId)!;
  const view =
    surface.list?.views.find(({ label }) => label === viewLabel) ?? null;
  const member = logicBlockFromForm(
    drawingStart(
      { surfaceId, label: list.label, columns: list.savedView!.columns },
      view,
    ),
  );
  if (typeof member === 'string') throw new Error(member);
  const block = change(member.block);
  const check = await checkLogicBlock(block);
  if (check.status !== 'passed')
    throw new Error(logicBlockCheckIssues(check).join(' '));
  const drafted = draftedDrawing(authored as Row, {
    kind: 'saveLogicBlock',
    block: withCompiledLogicBlock(block, check),
  });
  if (drafted.status !== 'drafted') throw new Error(drafted.message);
  return drafted.change;
}
