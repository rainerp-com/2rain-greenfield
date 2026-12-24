import {
  hiddenWith,
  restrictableRoles,
  roleReadsOf,
} from '../../canonical-model/src/role-reads.js';
import { relationLabels } from './relation-labels.js';

type Row = Readonly<Record<string, unknown>>;
const labelOf = (definition: unknown, section: string, key: string) => {
  const rows = ((definition as Row)[section] ?? []) as readonly Row[];
  const names = new Map(
    rows.map((row) => [String(row[key]), String(row.label ?? row[key])]),
  );
  return (id: string) => names.get(id) ?? id;
};
const quoted = (names: readonly string[]) =>
  names.map((name) => `“${name}”`).join(', ');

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
      const all = hiddenWith(definition, chosen);
      return {
        chosen: new Set(chosen),
        follows: new Set([...all].filter((id) => !chosen.includes(id))),
        own: entry?.ownRelationId,
      };
    };
    const was = at(from);
    const now = at(to);
    const known = restrictableRoles(to).find((one) => one.roleKey === roleKey);
    const role = `“${known?.label ?? roleKey}”`;
    const type = labelOf(to, 'entities', 'entityId')(entityId);
    const field = labelOf(to, 'fields', 'fieldId');
    const fieldBefore = labelOf(from, 'fields', 'fieldId');
    const newly = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
      [...a].filter((id) => !b.has(id));
    const everyone = `This holds in the companies where somebody has this role, as soon as it goes live. Nobody has to be given the role again. Rights add up: somebody who has a second role there that reads ${type} without this restriction goes on seeing it (a foreman who is also a technician sees everything the foreman sees).`;
    const lines: string[] = [];
    const hidden = newly(now.chosen, was.chosen);
    const follows = newly(now.follows, was.follows).filter(
      (id) => !hidden.includes(id),
    );
    if (hidden.length)
      lines.push(
        `Access change: ${role} no longer sees ${quoted(hidden.map(field))} of ${type}${
          follows.length
            ? `, nor what is worked out from it: ${quoted(follows.map(field))}`
            : ''
        }. It is gone from pages, lists, search, reports, exports and the assistant, and people with this role cannot fill it in or change it. ${everyone} Papers and files made earlier stay as they are.`,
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
    if (now.own !== was.own)
      lines.push(
        now.own === undefined
          ? `Access change: ${role} sees all records of ${type} again that its permissions let it read, not only its own.`
          : `Access change: ${role} sees only those records of ${type}, with their lines, that name the signed-in person as “${relationLabels(to as Record<string, unknown>)(now.own)}”. Lists, counts and sums cover only these; a total that another record adds up over them is not shown at all; a link to another one says that it is not visible, without its name; and nothing can be done with another one. A person whose sign-in is linked to nobody sees none. ${everyone}`,
      );
    return lines;
  });
}
