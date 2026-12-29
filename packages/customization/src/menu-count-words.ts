import {
  countChoices,
  menuCountKey,
  menuCountsOf,
  type MenuCount,
} from '../../canonical-model/src/menu-count.js';

/** MENU-COUNT-1: what the author and the approver read. */
type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] =>
  ((def as Row)[key] ?? []) as readonly Row[];
const pageOf = (def: unknown, id: string) =>
  rows(def, 'surfaces').find((one) => one.surfaceId === id);
const nameOf = (def: unknown, id: string) =>
  String(pageOf(def, id)?.label ?? id);
/** Which rows a counted view keeps; not how it looks. */
const keeps = (def: unknown, { surface, view }: MenuCount): string => {
  const list = pageOf(def, surface)?.list as Row | undefined;
  const found =
    view && rows(list ?? {}, 'views').find((v) => v.viewId === view);
  if (!found) return '';
  const { label, layout, orderKey, ...rest } = found;
  void [label, layout, orderKey];
  return JSON.stringify(rest);
};
/** The roles whose people can see a number, as far as the design says it. An
 * engine's rows ask for rights of their own, which no role names here. */
function seenBy(def: unknown, one: MenuCount): ReadonlyMap<unknown, string> {
  const right = countChoices(def).find(
    (choice) => choice.value === menuCountKey(one),
  )?.permissionId;
  if (!right) return new Map();
  const kept = keeps(def, one);
  return new Map(
    rows(def, 'staffRoles')
      .filter(
        ({ roleKey, applicationPermissions: may }) =>
          (may === 'all' || (may as readonly string[]).includes(right)) &&
          !rows(def, 'roleReads').some(
            (read) =>
              read.roleKey === roleKey &&
              ((read.hiddenFieldIds ?? []) as readonly string[]).some((field) =>
                kept.includes(`"${field}"`),
              ),
          ),
      )
      .map((role) => [role.roleKey, String(role.label)]),
  );
}

export function menuCountSentences(from: unknown, to: unknown): string[] {
  const out: string[] = [];
  const was = new Map(menuCountsOf(from).map((one) => [one.entry, one]));
  const now = menuCountsOf(to);
  if (!was.size && !now.length) return out;
  const names = new Map(
    (now.length ? countChoices(to) : []).map((one) => [one.value, one.label]),
  );
  for (const one of now) {
    const old = was.get(one.entry);
    was.delete(one.entry);
    const beside = `beside “${nameOf(to, one.entry)}”`;
    const key = menuCountKey(one);
    if (!old || menuCountKey(old) !== key || old.zero !== one.zero) {
      out.push(
        `The menu shows ${beside} how many are in ${names.get(key) ?? key}${one.zero ? ', also when there are none (0)' : '; when there are none it shows nothing'}. Each person sees the number of what they may open themselves, and none where they may not open it; this gives nobody a right.`,
      );
      continue;
    }
    if (keeps(from, old) !== keeps(to, one))
      out.push(
        `The number ${beside} in the menu counts ${names.get(key) ?? key}, so it changes with that view.`,
      );
    const still = seenBy(to, one);
    for (const [role, label] of seenBy(from, old))
      if (
        !still.has(role) &&
        rows(to, 'staffRoles').some(({ roleKey }) => roleKey === role)
      )
        out.push(
          `Who has the role “${label}” no longer sees the number ${beside} in the menu: what it counts is not open to them any more.`,
        );
  }
  for (const [entry] of was)
    out.push(
      `The menu no longer shows a number beside “${nameOf(from, entry)}”.`,
    );
  return out;
}
