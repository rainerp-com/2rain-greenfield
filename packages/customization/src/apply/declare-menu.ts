import {
  arrangedMenu,
  ownMenuOf,
  groupNameKey,
  type ArrangedMenu,
  type MenuGroup,
  type MenuPlaces,
  type OwnMenu,
} from '../../../canonical-model/src/own-menu.js';
import { ownPagesOf } from '../../../canonical-model/src/own-page.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  free,
  list,
  refusal,
  slug,
  TENANT_LOCAL_PREFIX,
  version,
} from './shared.js';

type MenuChange = Extract<SingleCustomizationPatch, { kind: 'declareMenu' }>;

/**
 * ARRANGE-MENU-1: the whole menu, or none of the company's own. Nothing but
 * where links stand is written: no page, list, permission or address.
 *
 * It refuses nothing. What a change asks is asked once, while it is drafted
 * (`menuAsks`); recorded, it is made again on a newer version of ours too,
 * where an entry it names may be gone.
 */
export function applyMenu(authored: Json, patch: MenuChange): Outcome | null {
  const menu = patch.asItComes ? null : statedMenu(authored, patch);
  if (menu) authored.ownMenu = menu;
  else delete authored.ownMenu;
  return null;
}

function statedMenu(authored: Json, patch: MenuChange): OwnMenu | null {
  const before = arrangedMenu(authored).groups;
  const given = (patch.groups ?? []).filter(({ entries }) => entries.length);
  const taken = new Set(given.flatMap(({ group }) => group ?? []));
  const namespace = String(list(authored, 'modules')[0]!.moduleId).split(
    ':',
  )[0]!;
  const idOf = (name: string): string => {
    const stood = before.find(
      ({ label, groupId }) =>
        groupNameKey(label) === groupNameKey(name) && !taken.has(groupId),
    )?.groupId;
    const id =
      stood ??
      free(
        `${namespace}:menu.${TENANT_LOCAL_PREFIX}${(slug(name) || 'group').slice(0, 60)}`,
        '_',
        (one) => taken.has(one),
      );
    taken.add(id);
    return id;
  };
  const groups = given.map(({ group, name, icon, entries }): MenuGroup => ({
    groupId: group ?? idOf(name),
    label: name,
    ...(icon && { icon }),
    entries,
  }));
  const [top, noLink] = [patch.top ?? [], patch.noLink ?? []];
  return top.length || groups.length || noLink.length
    ? { schemaVersion: version, top, groups, noLink }
    : null;
}

const said = ({ top, groups, noLink }: MenuPlaces) =>
  JSON.stringify([
    top,
    groups.map(({ groupId, label, icon, entries }) => [
      groupId,
      label,
      icon ?? '',
      entries,
    ]),
    [...noLink].sort(),
  ]);

/** What is asked of the change while it is drafted, never of a recorded one. */
export function menuAsks(authored: Json, patch: MenuChange): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_MENU_INVALID', sentence);
  const before = arrangedMenu(authored);
  const next = structuredClone(authored);
  if (patch.asItComes) {
    if (patch.top || patch.groups || patch.noLink)
      return refuse(
        'State the menu, or take the menu as it comes. Not both in one change.',
      );
    if (!ownMenuOf(authored))
      return refuse('The menu is as it comes already. Nobody arranged it.');
  } else {
    const all = [
      ...(patch.top ?? []),
      ...(patch.groups ?? []).flatMap(({ entries }) => entries),
      ...(patch.noLink ?? []),
    ];
    const stranger = all.find((entry) => !before.entries.has(entry));
    if (stranger !== undefined)
      return refuse(
        stranger === before.head
          ? 'The page the application opens on heads the menu. Leave it out of the groups.'
          : `Choose a listed entry of the menu (${stranger}).`,
      );
    const twice = all.find((entry, at) => all.indexOf(entry) !== at);
    if (twice !== undefined)
      return refuse(
        `“${before.entries.get(twice)!.label}” stands in two places. Give it one.`,
      );
    const named = (patch.groups ?? []).map(({ name }) => groupNameKey(name));
    const again = named.findIndex((name, at) => named.indexOf(name) !== at);
    if (again >= 0)
      return refuse(
        `Two groups are called “${patch.groups![again]!.name}”. Give each a name of its own.`,
      );
    const known = new Set([
      ...before.groups.map(({ groupId }) => groupId),
      ...list(authored, 'modules').map(({ moduleId }) => String(moduleId)),
    ]);
    const ids = (patch.groups ?? []).flatMap(({ group }) => group ?? []);
    const unknown = ids.find(
      (id, at) => !known.has(id) || ids.indexOf(id) !== at,
    );
    if (unknown !== undefined)
      return refuse(
        `Choose each listed group once, or leave its ID out for a new one (${unknown}).`,
      );
    const kept = waysKept(authored, before, new Set(patch.noLink ?? []));
    if (kept) return refuse(kept);
  }
  applyMenu(next, patch);
  if (said(arrangedMenu(next)) === said(before))
    return refuse('The menu is exactly this already.');
  return null;
}

/** Why the links that lead back cannot all go. They are found by what they
 * lead to, never by a name. */
function waysKept(
  authored: Json,
  before: ArrangedMenu,
  off: ReadonlySet<string>,
): string | null {
  const name = (id: string) => `“${before.entries.get(id)!.label}”`;
  for (const [id, why] of before.stays)
    if (why === 'opens' && off.has(id))
      return `${name(id)} is what the application opens on, so it keeps its link.`;
  const ways = before.toCustomize;
  if (ways.length && ways.every((id) => off.has(id)))
    return `${ways.map(name).join(' and ')} ${ways.length === 1 ? 'is' : 'are'} how you open Customize. ${ways.length === 1 ? 'It keeps its link' : 'One of them keeps its link'}, or nobody could change the menu back.`;
  const first = ownPagesOf(authored).find(
    ({ pageId, opensFirstFor }) =>
      opensFirstFor?.length &&
      off.has(pageId) &&
      !before.noLink.includes(pageId),
  );
  return first
    ? `“${first.title}” is the page some people begin with, so it keeps its link. Let them begin with another page first.`
    : null;
}
