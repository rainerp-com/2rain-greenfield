/**
 * RECORD-TREE-3: the part that shows a tree on the page of a type, placed as a
 * company places it in Customize, and what a person reads of it.
 */
import {
  TREE_COLUMNS,
  treeSourceId,
} from '../../packages/canonical-model/src/record-tree-level-source.js';
import {
  customizationTargets,
  layoutCommand,
} from '../../packages/customization/src/index.js';

const N = 'northstar.app:';

type Layouts = NonNullable<ReturnType<typeof customizationTargets>['layouts']>;

/** The change that puts the tree on the page of `local`, on these layouts. */
export const treePart = (
  layouts: Layouts,
  local: string,
  treeId: string,
  label: string,
): Record<string, unknown> =>
  layoutCommand(
    layouts.find(
      ({ body }) =>
        body.surfaceId === `${N}surface.${local}_detail` &&
        body.mode === 'detail',
    )! as never,
    {
      action: 'addPart',
      part: {
        label,
        entries: [
          {
            source: treeSourceId(treeId),
            show: 'tree',
            columns: TREE_COLUMNS.map(({ columnId }) => ({ columnId })),
          },
        ],
      },
    } as never,
  ) as unknown as Record<string, unknown>;
/** The same, drafted on a design. */
export const treeOnPage =
  (local: string, treeId: string, label: string) => (authored: unknown) =>
    treePart(
      customizationTargets(authored as never).layouts!,
      local,
      treeId,
      label,
    );

/** The rows of a drawn tree, each with how deep it stands. */
export function treeRows(html: string, treeId: string): string[] {
  const from = html.indexOf(`data-known="${treeSourceId(treeId)}"`);
  if (from < 0) return [];
  const rows: string[] = [];
  let depth = 0;
  for (const [, tag, text] of html
    .slice(from, html.indexOf('</section>', from))
    .matchAll(
      /<(ul class="known-tree"|\/ul|div class="known-tree__row")>([\s\S]*?)(?=<ul class="known-tree"|<\/ul>|<div class="known-tree__row">|$)/gu,
    )) {
    if (tag!.startsWith('ul')) depth += 1;
    else if (tag === '/ul') depth -= 1;
    else {
      const words = text!
        .replace(/<details[\s\S]*?<\/details>/gu, '')
        .replaceAll(/<[^>]*>/gu, ' ')
        .replaceAll(/\s+/gu, ' ')
        .trim()
        .replace(/^[+−] /u, '');
      rows.push(`${'  '.repeat(depth - 1)}${words}`);
    }
  }
  return rows;
}
