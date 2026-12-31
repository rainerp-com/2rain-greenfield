import {
  MAX_RECORD_TREES,
  recordTreeRefusal,
  recordTreesOf,
  type RecordTree,
} from '../../../canonical-model/src/record-tree.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  TENANT_LOCAL_PREFIX,
  refusal,
  slug,
} from './shared.js';

const same = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** `northstar.app:record_tree.custom_<name>`; a second of one name is numbered. */
function newTreeId(name: string, taken: ReadonlySet<string>): string {
  const first = `northstar.app:record_tree.${TENANT_LOCAL_PREFIX}${slug(name)}`;
  for (let at = 2, id = first; ; at += 1) {
    if (!taken.has(id)) return id;
    id = `${first}_${String(at)}`;
  }
}

/** RECORD-TREE-1: one entry in `recordTrees`, written, changed or taken off. No
 * link, field, action, permission or stored value is written. */
export function applyRecordTree(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareRecordTree' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_RECORD_TREE_INVALID', sentence);
  const all = recordTreesOf(authored);
  const now = all.find((one) => one.treeId === patch.tree);
  if (patch.tree && !now)
    return refuse(`There is no such tree of records (${patch.tree}).`);
  const rest = all.filter((one) => one !== now);
  const write = (trees: readonly RecordTree[]) => {
    if (trees.length) authored.recordTrees = trees as unknown as Json[];
    else delete authored.recordTrees;
    return null;
  };
  if (patch.stands === 'no') {
    if (!now) return refuse('Say which tree is taken off.');
    if (patch.name || patch.links)
      return refuse('A tree that is taken off needs no name and no links.');
    return write(rest);
  }
  const label = patch.name?.trim() ?? now?.label;
  const links = [...new Set(patch.links ?? now?.links ?? [])];
  if (!label) return refuse('Give the tree a name.');
  if (!links.length)
    return refuse('Choose at least one link that leads up in the tree.');
  if (rest.some((one) => one.label.toLowerCase() === label.toLowerCase()))
    return refuse(`There is a tree “${label}” already. Choose another name.`);
  if (now && now.label === label && same(now.links, links))
    return refuse(`The tree “${label}” is exactly this already.`);
  if (!now && all.length >= MAX_RECORD_TREES)
    return refuse(
      `There are ${String(MAX_RECORD_TREES)} trees already. Take one off first.`,
    );
  const why = recordTreeRefusal(authored, { links });
  if (why) return refuse(why);
  return write([
    ...rest,
    {
      treeId:
        now?.treeId ?? newTreeId(label, new Set(all.map((one) => one.treeId))),
      label,
      links,
    },
  ]);
}
