import {
  arrangedMenu,
  ownMenuOf,
  type ArrangedMenu,
} from '../../canonical-model/src/own-menu.js';

import { rows } from '../../canonical-model/src/record-fact.js';

/** ARRANGE-MENU-1: what the author and the approver read of the menu. */
const quoted = (names: readonly string[]) =>
  names.map((name) => `“${name}”`).join(', ');
const TOP = '';

const standsIn = ({ top, groups }: ArrangedMenu): Map<string, string> =>
  new Map([
    ...top.map((id) => [id, TOP] as const),
    ...groups.flatMap(({ groupId, entries }) =>
      entries.map((id) => [id, groupId] as const),
    ),
  ]);

export function menuSentences(from: unknown, to: unknown): string[] {
  const [was, is] = [ownMenuOf(from), ownMenuOf(to)];
  // Nobody arranged it, or this change leaves the arrangement alone: a list that
  // comes or goes is said by the change that brings it.
  if (JSON.stringify(was) === JSON.stringify(is)) return [];
  const [before, now] = [arrangedMenu(from), arrangedMenu(to)];
  const out: string[] = [];
  const name = (id: string) =>
    (now.entries.get(id) ?? before.entries.get(id))!.label;
  const names = new Map(now.groups.map((one) => [one.groupId, one.label]));
  const place = (group: string) =>
    group === TOP ? 'above the groups' : `under “${names.get(group)!}”`;
  if (!is)
    out.push(
      'The menu is again as it comes: the groups, names and order of the application.',
    );
  if (now.groups.length)
    out.push(
      `The groups of the menu, in this order: ${quoted(now.groups.map(({ label }) => label))}.`,
    );
  for (const group of now.groups) {
    const old = before.groups.find((one) => one.groupId === group.groupId);
    if (old && old.label !== group.label)
      out.push(`The group “${old.label}” is now called “${group.label}”.`);
  }
  const [stood, stands] = [standsIn(before), standsIn(now)];
  const gone = now.noLink.filter((id) => stood.has(id));
  if (gone.length)
    out.push(
      `No link in the menu any more, for everybody: ${quoted(gone.map(name))}. This is no right: whoever may open it still finds it in the search, by its address and from the records it belongs to.`,
    );
  // A shortcut beside the start page is a link to a list, and goes with it.
  const shortcuts = rows(to, 'surfaces')
    .filter(({ surfaceId }) => surfaceId === now.head)
    .flatMap(({ launcher }) => rows(launcher, 'tiles'))
    .filter(({ surface }) => gone.includes(String(surface)))
    .map(({ label }) => String(label));
  if (shortcuts.length)
    out.push(`With them goes, beside the start page: ${quoted(shortcuts)}.`);
  const back = [...stands.keys()].filter((id) => before.noLink.includes(id));
  for (const id of back)
    out.push(
      `“${name(id)}” has a link in the menu, ${place(stands.get(id)!)}.`,
    );
  const moved = Map.groupBy(
    [...stands].filter(([id, group]) => {
      const old = stood.get(id);
      return old !== undefined && old !== group;
    }),
    ([, group]) => group,
  );
  for (const [group, all] of moved)
    out.push(`Now ${place(group)}: ${quoted(all.map(([id]) => name(id)))}.`);
  // What stayed where it was, in another order.
  const order = (
    ids: readonly string[],
    group: string,
    other: Map<string, string>,
  ) => ids.filter((id) => other.get(id) === group).join();
  const inOrder = (
    group: string,
    ids: readonly string[],
    old: readonly string[],
  ) => {
    if (order(ids, group, stood) !== order(old, group, stands))
      out.push(`The order ${place(group)} is now: ${quoted(ids.map(name))}.`);
  };
  inOrder(TOP, now.top, before.top);
  for (const { groupId, entries } of now.groups) {
    const old = before.groups.find((one) => one.groupId === groupId);
    if (old) inOrder(groupId, entries, old.entries);
  }
  return out;
}
