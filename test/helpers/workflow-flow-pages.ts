/**
 * CODE-FLOW-1: what an owner puts on the pages of the made-up trades with the
 * blocks Customize has: the parts "Proposed by a workflow" and "What your
 * workflows did", and the buttons beside their rows. No page of its own.
 */
import assert from 'node:assert/strict';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  WORKFLOW_COLUMN,
  WORKFLOW_OPEN_SOURCE,
  WORKFLOW_RUNS_SOURCE,
} from '../../packages/canonical-model/src/workflow-sources.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import {
  currentLayout,
  layoutCommand,
} from '../../packages/customization/src/layout-revision.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import type { Row } from './company-rule-fixture.js';
import { flowRelease } from './workflow-flow-world.js';

export const pageOf = (type: string) =>
  `northstar.app:surface.custom_${type}_detail`;
const after = (authored: Row, patch: unknown): Row => {
  const outcome = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse(patch),
  ]);
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 900),
  );
  return (outcome as { authored: Row }).authored;
};

const { act, says, since, what, who, stands } = WORKFLOW_COLUMN;
const PARTS = {
  open: {
    source: WORKFLOW_OPEN_SOURCE,
    label: 'Waits for you',
    columns: [act, says, since],
  },
  runs: {
    source: WORKFLOW_RUNS_SOURCE,
    label: 'What our workflows did',
    columns: [what, who, stands],
  },
} as const;

/** The changes that put these parts and buttons on the page of a type. */
export function flowPage(
  saved: unknown,
  type: string,
  parts: readonly (keyof typeof PARTS)[],
  buttons: Readonly<Record<string, string>>,
  /** What this company has besides. */
  more: readonly unknown[] = [],
  /** The design of a company that has another trade. */
  release: (more: readonly unknown[]) => { authored: Row } = flowRelease,
): readonly unknown[] {
  let authored = release([...more, saved]).authored;
  const changes: unknown[] = [];
  const add = (change: unknown) => {
    changes.push(change);
    authored = after(authored, change);
  };
  for (const one of parts) {
    const definition = authored as unknown as LayoutDefinition;
    const surface = definition.surfaces.find(
      ({ surfaceId }) => surfaceId === pageOf(type),
    )!;
    const { source, label, columns } = PARTS[one];
    const target = {
      ...currentLayout(definition, surface, 'detail')!,
      known: knownForPages(definition)(surface as never),
    } as Parameters<typeof layoutCommand>[0];
    add(
      layoutCommand(target, {
        action: 'addPart',
        part: {
          label,
          entries: [
            {
              source,
              show: 'table',
              columns: columns.map((columnId) => ({ columnId })),
            },
          ],
        },
      }),
    );
  }
  for (const [kind, label] of Object.entries(buttons)) {
    const option = allPopupOptions(
      authored as unknown as LayoutDefinition,
    ).find(
      ({ surface, engine }) =>
        surface === pageOf(type) && engine?.kind === kind,
    );
    assert.ok(option, `${kind} is not offered on the page of ${type}`);
    add(
      popupCommand([option], {
        option: popupOptionId(option),
        label,
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry',
        })),
      }),
    );
  }
  return changes;
}
