import {
  fieldLabels,
  hiddenWith,
  ownTreeOf,
  printedOwn,
  restrictableRoles,
  roleReadsOf,
  roleSees,
  startsOf,
} from '../../canonical-model/src/role-reads.js';
import {
  RECORD_TREE_LEVELS,
  recordTreesOf,
} from '../../canonical-model/src/record-tree.js';
import { startingValueFields } from '../../canonical-model/src/starting-value-schema.js';
import { relationLabels } from './relation-labels.js';

type Row = Readonly<Record<string, unknown>>;
const labelOf = (definition: unknown, section: string, key: string) => {
  const rows = ((definition as Row)[section] ?? []) as readonly Row[];
  const names = new Map(
    rows.map((row) => [String(row[key]), String(row.label ?? row[key])]),
  );
  return (id: string) => names.get(id) ?? id;
};
const namesOf = (definition: unknown) => {
  const names = fieldLabels(definition);
  return (id: string) => names.get(id) ?? id;
};
const treeName = (definition: unknown, treeId: string) =>
  recordTreesOf(definition).find((one) => one.treeId === treeId)?.label ??
  treeId;
const quoted = (names: readonly string[]) =>
  names.map((name) => `“${name}”`).join(', ');

/** The notes of where a value came from, of every value that has them. */
const evidence = (definition: unknown): ReadonlySet<string> =>
  new Set(
    startsOf(definition).flatMap((rule) => startingValueFields(rule).slice(1)),
  );

/**
 * READ-SCOPE-1: what the approver reads when a change keeps something from a
 * role, gives it back, or adds a value worked out from a hidden field.
 */
export function roleReadLines(from: unknown, to: unknown): string[] {
  const pairs = new Map(
    [...roleReadsOf(from), ...roleReadsOf(to)].map(
      (one) => [`${one.roleKey} ${one.entityId}`, one] as const,
    ),
  );
  return [...pairs.values()].flatMap(({ roleKey, entityId }) => {
    const at = (definition: unknown) => {
      const entry = roleReadsOf(definition).find(
        (one) => one.roleKey === roleKey && one.entityId === entityId,
      );
      const chosen = entry?.hiddenFieldIds ?? [];
      const all = roleSees(definition, roleKey, chosen).hidden;
      const shown = entry?.shownFieldIds ?? [];
      return {
        chosen: new Set(chosen),
        follows: new Set([...all].filter((id) => !chosen.includes(id))),
        own: entry?.ownRelationId,
        treeId: entry?.ownTreeId,
        tree: entry ? ownTreeOf(definition, entry) : null,
        shown: new Set(shown),
        with: new Set(
          [...hiddenWith(definition, shown)].filter((id) => !all.has(id)),
        ),
      };
    };
    const was = at(from);
    const now = at(to);
    const known = restrictableRoles(to).find((one) => one.roleKey === roleKey);
    const role = `“${known?.label ?? roleKey}”`;
    const type = labelOf(to, 'entities', 'entityId')(entityId);
    const field = namesOf(to);
    const fieldBefore = namesOf(from);
    const newly = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
      [...a].filter((id) => !b.has(id));
    const everyone = `This holds in the companies where somebody has this role, as soon as it goes live. Nobody has to be given the role again. Rights add up: somebody who has a second role there that reads ${type} without this restriction goes on seeing it (a foreman who is also a technician sees everything the foreman sees).`;
    const lines: string[] = [];
    const hidden = newly(now.chosen, was.chosen);
    const follows = newly(now.follows, was.follows).filter(
      (id) => !hidden.includes(id),
    );
    const printed = printedOwn(to, [...hidden, ...follows]);
    if (hidden.length)
      lines.push(
        `Access change: ${role} no longer sees ${quoted(hidden.map(field))} of ${type}${
          follows.length
            ? `, nor what is worked out from it: ${quoted(follows.map(field))}`
            : ''
        }. It is gone from pages, lists, search, reports, exports and the assistant, and people with this role cannot fill it in or change it. ${everyone} Papers and files made earlier stay as they are.${
          printed.length
            ? ` A paper that prints ${quoted(printed.map(field))} is neither made nor opened by this role, the earlier ones included.`
            : ''
        }`,
      );
    else if (follows.length)
      lines.push(
        `${role} does not see ${quoted(follows.map(field))}: worked out from what is hidden from it on ${type}.`,
      );
    const back = [
      ...newly(was.chosen, now.chosen),
      ...newly(was.follows, now.follows),
    ].filter((id) => !now.chosen.has(id) && !now.follows.has(id));
    if (back.length)
      lines.push(
        `Access change: ${role} sees ${quoted([...new Set(back)].map(fieldBefore))} of ${type} again, as far as its permissions let it read ${type}.${
          // A value keeps what a rule once worked out after the rule is gone.
          [...was.follows].some((id) => back.includes(id)) && now.chosen.size
            ? ` ${quoted(back.filter((id) => was.follows.has(id)).map(fieldBefore))} keeps the values that were worked out from ${quoted([...now.chosen].map(field))}, which stays hidden: hide it as well if they are not to be seen.`
            : ''
        }`,
      );
    const prices = newly(now.shown, was.shown);
    if (prices.length) {
      const made = newly(now.with, was.with).filter(
        (id) => !prices.includes(id) && !evidence(to).has(id),
      );
      lines.push(
        `Access change: ${role} sees ${quoted(prices.map(field))} of ${type}${
          made.length
            ? ` and what is worked out from it (${quoted(made.map(field))})`
            : ''
        }, also without the right to see what it is made of. The cost, the mark-up and the note of where the price came from stay hidden from this role. It stays so when the price later starts from nothing. Who sees the mark-up, through another role or once it is given back, does not see the price this way: with both the cost could be worked out. Somebody who only hears the mark-up can still do so. If the price ever started from the cost itself, with no mark-up between, it stays hidden. If it was once made with another mark-up table that this role reads, hide the fields of that table from the role too: until then the price stays hidden. This holds in the companies where somebody has this role, as soon as it goes live.`,
      );
    }
    const taken = newly(was.shown, now.shown);
    if (taken.length)
      lines.push(
        `Access change: ${role} sees ${quoted(taken.map(fieldBefore))} of ${type} only with the right to see what it is made of again.`,
      );
    // RECORD-TREE-6: what stands under an own record, and by which links the
    // records above are the role's own.
    const passed = now.tree
      ? `stand, up to ${String(RECORD_TREE_LEVELS)} levels down, under a record that is its own in the tree “${treeName(to, now.tree.treeId)}” (${now.tree.own
          .map(
            (one) =>
              `${labelOf(to, 'entities', 'entityId')(one.entityId)} by “${relationLabels(to as Record<string, unknown>)(one.relationId)}”`,
          )
          .join(', ')})`
      : '';
    const acts = `It passes down only: never up, sideways or to another company, and what stands on the way without being its own stays unseen. What this role may do with its own records of ${type}, it may then do with all of these too: change them, archive them and whatever else its permissions let it do. What is hidden from it stays hidden. Whoever moves a record in the tree can change who sees it and all that stands under it.`;
    const changed = now.own !== was.own || now.treeId !== was.treeId;
    if (!changed && JSON.stringify(now.tree) !== JSON.stringify(was.tree))
      lines.push(
        `Access change: ${role} sees other records of ${type} than before, because the tree or a link above it changes: now those that ${passed}${now.own === undefined ? '' : ', and as before those that name the person'}. ${acts}`,
      );
    if (changed)
      lines.push(
        now.own === undefined && now.treeId === undefined
          ? `Access change: ${role} sees all records of ${type} again that its permissions let it read, not only its own.`
          : `Access change: ${role} sees only those records of ${type}, with their lines, that ${[
              ...(now.own === undefined
                ? []
                : [
                    `name the signed-in person as “${relationLabels(to as Record<string, unknown>)(now.own)}”`,
                  ]),
              ...(passed ? [passed] : []),
            ].join(
              ', or that ',
            )}.${passed ? ` ${acts}` : ''} Lists, counts and sums cover only these; a total that another record adds up over them is not shown at all; a link to another one says that it is not visible, without its name; and nothing can be done with another one. Requests for approval on the records of others do not reach this role either: somebody else must be able to decide them. A person whose sign-in is linked to nobody sees none. ${everyone}`,
      );
    return lines;
  });
}
