/**
 * RECORD-TREE-1: how the assistant is told of the trees. The map says which there
 * are only where the design has one, so a company without a tree pays no word for
 * it. What it then asks for is read by `tree-asked.ts`, with the rights of a page.
 */
import type { BoundRecordTree } from '../../canonical-model/src/record-tree.js';
import { openLinks } from '../../runtime/src/tree-asked.js';

const localName = (id: string) => id.slice(id.lastIndexOf('.') + 1);

/** The trees of the design, by the types this person may list; '' for none. */
export function treeMap(
  trees: readonly BoundRecordTree[],
  listOf: (entityId: string) => string | undefined,
): string {
  const lines = trees.flatMap((tree) => {
    const links = openLinks(tree, listOf);
    return links.length
      ? [
          `- ${localName(tree.treeId)} "${tree.label}": ${links
            .map(({ from, to }) => `${localName(from)} in ${localName(to)}`)
            .join(', ')}`,
        ]
      : [];
  });
  return lines.length
    ? [
        '## trees: what stands in what. For everything under one record, at any depth, a list, a report over a source and a source take "under": {"type": record type of that record, "recordId"}; also where the rows link to such a record or name it (the jobs, or the hours, of every part of one machine). "tree" and "link" (relation id or column of the rows) only where it answers that it needs them. A change to many records does not take it: list them first and give their ids',
        ...lines,
      ].join('\n')
    : '';
}
