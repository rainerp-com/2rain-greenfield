import { z } from 'zod';

import {
  MAX_RECORD_TREE_LINKS,
  RECORD_TREE_LEVELS,
  recordTreeLinks,
  recordTreesOf,
} from '../../../canonical-model/src/record-tree.js';
import { applyRecordTree } from '../apply/declare-record-tree.js';
import { relationLabels } from '../relation-labels.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A tree that is there, to change or take off, or the place for a new one. */
export interface RecordTreeOffer {
  /** Null: a new one. */
  readonly tree: string | null;
  readonly name: string;
  readonly stands: 'yes' | 'no';
  readonly links: readonly { readonly id: string; readonly label: string }[];
  readonly now: readonly string[];
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const RecordTreePatch = z.strictObject({
  kind: z.literal('declareRecordTree'),
  /** None: a new tree. */
  tree: draftId.optional(),
  stands: z.enum(['yes', 'no']),
  name: z.string().trim().min(1).max(60).optional(),
  links: z.array(draftId).min(1).max(MAX_RECORD_TREE_LINKS).optional(),
});

type Row = Record<string, unknown>;
const targetOf = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
/** "Engine stands in Machine", with the link's own name where it has another. */
function linkNames(def: Readonly<Row>): (id: string) => string {
  const words = relationLabels(def);
  const types = new Map(
    ((def.entities ?? []) as readonly Row[]).map((one) => [
      String(one.entityId),
      String(one.label),
    ]),
  );
  const links = new Map(
    ((def.relations ?? []) as readonly Row[]).map((one) => [
      String(one.relationId),
      one,
    ]),
  );
  return (id) => {
    const link = links.get(id);
    if (!link) return id;
    const from = types.get(targetOf(link.sourceEntity)) ?? '';
    const to = types.get(targetOf(link.targetEntity)) ?? '';
    const name = words(id);
    return `${from} stands in ${to}${name === to ? '' : ` (${name})`}`;
  };
}

export function recordTreeOffers(
  definition: Readonly<Record<string, unknown>>,
): RecordTreeOffer[] {
  const trees = recordTreesOf(definition);
  const can = recordTreeLinks(definition);
  if (!trees.length && !can.length) return [];
  const name = linkNames(definition);
  const links = can
    .map((one) => {
      const id = String(one.relationId);
      return { id, label: name(id) };
    })
    .sort((a, b) => a.label.localeCompare(b.label) || (a.id < b.id ? -1 : 1));
  return [
    ...(links.length
      ? [{ tree: null, name: '', stands: 'yes' as const, links, now: [] }]
      : []),
    ...trees.flatMap((one) => [
      {
        tree: one.treeId,
        name: one.label,
        stands: 'yes' as const,
        links,
        now: one.links,
      },
      {
        tree: one.treeId,
        name: one.label,
        stands: 'no' as const,
        links: [],
        now: [],
      },
    ]),
  ];
}

/** What the approver reads for each tree that comes, changes or goes. */
export function recordTreeSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const before = new Map(recordTreesOf(from).map((one) => [one.treeId, one]));
  const after = new Map(recordTreesOf(to).map((one) => [one.treeId, one]));
  if (!before.size && !after.size) return [];
  const name = linkNames(to);
  const sorted = (one: { links: readonly string[]; label: string }) =>
    JSON.stringify([one.label, [...one.links].sort()]);
  return [
    ...[...after.values()]
      .filter((one) => {
        const was = before.get(one.treeId);
        return !was || sorted(was) !== sorted(one);
      })
      .map(
        (one) =>
          `Records stand in a tree “${one.label}”: ${[...one.links].map(name).sort().join('; ')}. A record stands in one place of it at a time, never inside itself, and at most ${String(RECORD_TREE_LEVELS)} levels deep, whoever writes. If records that are there already do not fit, this change cannot be switched on and says why. A record moves with everything under it when its link is changed; where a link may not be changed later, it stays. Nobody gets a new right, and no record is changed.`,
      ),
    ...[...before.values()]
      .filter((one) => !after.has(one.treeId))
      .map(
        (one) =>
          `The tree “${one.label}” is taken off. The records keep their links and stay as they are; nothing stops a record from standing inside itself by those links any more.`,
      ),
  ];
}

const offered = (offer: unknown) => offer as RecordTreeOffer;
const asked = (offer: unknown) => offered(offer).stands === 'yes';

export const recordTreeKind = defineChangeKind({
  kind: 'declareRecordTree',
  upgrade: true,
  // A record stands in one place, and never inside itself.
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_RECORD_TREE_INVALID',
    repairable: true,
    rules: [
      'declareRecordTree with stands yes makes a tree from a name and listed links; with tree, a listed tree, it changes that one and keeps what is left out. stands no takes a listed tree off and names nothing else. A record that all companies share cannot stand in one of a single company. It is refused when it changes nothing. A missing link is added first with addLink; one that people move records by also needs declareLinkLater.',
    ],
  },
  targets: { key: 'recordTreeOffers', offers: recordTreeOffers },
  apply: applyRecordTree,
  drafter: {
    input: RecordTreePatch,
    guidance:
      'Records inside records, as a tree. "This part is in that engine, the engine in that machine", or a shelf in a room in a building. links are the listed links that lead up, from what stands inside to what it stands in, of one record type or of several. A record stands in one place at a time and never inside itself. For a list of parts with quantities use declareStructure. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareRecordTree',
        stands: 'yes',
        name: 'Where it is',
        links: ['northstar.app:relation.custom_example_inside'],
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Tree of records: “${label}”` : 'Tree of records',
    fields: [
      {
        name: 'name',
        label: 'What the tree is called',
        control: 'text',
        required: true,
        maxLength: 60,
        now: (offer) => offered(offer).name,
        shown: asked,
      },
      {
        name: 'links',
        label: 'What stands in what',
        control: 'checkboxes',
        options: (offer) =>
          offered(offer).links.map(({ id, label }) => ({ value: id, label })),
        chosen: (offer) => offered(offer).now,
        shown: asked,
      },
    ],
    offerInput: (offer) => {
      const { tree, stands } = offered(offer);
      return { ...(tree && { tree }), stands };
    },
    offerLabel: (offer) => {
      const { tree, name, stands } = offered(offer);
      return tree === null
        ? 'A new tree'
        : stands === 'yes'
          ? `Change “${name}”`
          : `Take “${name}” off`;
    },
    listed: true,
  },
});
