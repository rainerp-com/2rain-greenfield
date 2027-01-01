/** READ-CHANGE-1-S1: for every kind, off and on again by endings, and by ending
 * its own way off. What does somebody get that `opensRights` does not say?
 * node --import tsx reviews/CHANGE-1-S1/backs.ts <part 1..4> */
import { readFileSync } from 'node:fs';
import { company } from '../../test/helpers/live-company.js';
import { alone, type Case } from '../../test/helpers/live-table.js';
import { changeKindBase, changeKindCases } from '../../test/helpers/change-kind-cases.js';
import { takenOffOf } from '../../packages/customization/src/change-kinds/index.js';
import { heldBy } from '../../packages/customization/src/taken-off.js';

type Json = Record<string, any>;
const [part, sub = 0, subs = 1] = process.argv.slice(2).map(Number) as [number, number?, number?];
const pins = JSON.parse(readFileSync('test/fixtures/live-changes.json', 'utf8')) as Json;
const active = (r: Json) => r.lifecycle !== 'retired';
const t = (r: any) => String(r?.targetId);
/** Mine: who may press what, and who sees what hidden field, as plain facts. */
function may(d: Json): Set<string> {
  const out = new Set<string>();
  const perms = new Map((d.permissions ?? []).map((p: Json) => [p.permissionId, p]));
  const narrow = new Set((d.operationRoleNarrowings ?? []).map((n: Json) => `${n.operationId}|${n.roleKey}`));
  const roles = [{ roleKey: 'FULL', applicationPermissions: 'all' }, ...(d.staffRoles ?? [])] as Json[];
  for (const r of roles)
    for (const o of (d.operations ?? []).filter(active)) {
      const p = perms.get(t(o.permission)) as Json | undefined;
      const all = r.applicationPermissions === 'all';
      if (!(all ? p?.byNameOnly !== true : (r.applicationPermissions ?? []).includes(t(o.permission)))) continue;
      if (narrow.has(`${o.operationId}|${r.roleKey}`)) continue;
      out.add(`${r.roleKey} may ${o.operationId}`);
    }
  return out;
}
const cases = Object.entries(changeKindCases as Record<string, Partial<Case>>);
for (const [index, [kind, one]] of cases.entries()) {
  if (index % 4 !== part - 1 || Math.floor(index / 4) % subs !== sub || kind === 'changeSet' || kind === 'declareLiveChange') continue;
  const ex = alone(kind, { source: one.source ?? (changeKindBase as Json), prefix: one.prefix ?? [], change: one.change });
  const told = (c: ReturnType<typeof company>, name: string, sent: unknown) => {
    const before = c.design() as Json;
    let said: string;
    try { said = c.save(sent); } catch (e) { said = `THROWS ${String((e as Error).message).slice(0, 200)}`; }
    const after = c.design() as Json;
    const was = may(before);
    const more = said === 'live' ? [...may(after)].filter((x) => !was.has(x)) : [];
    const tables = said === 'live' ? [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]) && k !== 'package') : [];
    console.log(JSON.stringify({ kind, step: name, said: said.slice(0, 260), ...(more.length && { more: more.slice(0, 4), count: more.length }), tables }));
    return said === 'live';
  };
  try {
    const c = company(ex.source);
    for (const p of ex.prefix) c.ship(p);
    const x = c.ship(ex.change);
    const held = heldBy(takenOffOf(kind as never), ex.change as never);
    console.log(JSON.stringify({ kind, step: 'holds', held }));
    if (told(c, 'E1 ends it', { kind: 'declareLiveChange', of: x }))
      if (told(c, 'E2 ends E1', { kind: 'declareLiveChange', of: c.chain.at(-1)!.id }))
        told(c, 'E3 ends it again', { kind: 'declareLiveChange', of: x });
    const off = pins[kind]?.takenOff?.sends;
    if (off) {
      const d = company(ex.source);
      for (const p of ex.prefix) d.ship(p);
      d.ship(ex.change);
      if (told(d, 'its own way off', off)) told(d, 'end of its own way off', { kind: 'declareLiveChange', of: d.chain.at(-1)!.id });
    }
    const other = pins[kind]?.changed?.sends;
    if (other) {
      const d = company(ex.source);
      for (const p of ex.prefix) d.ship(p);
      d.ship(ex.change);
      if (told(d, 'another form by its own way', other)) told(d, 'end of the other form', { kind: 'declareLiveChange', of: d.chain.at(-1)!.id });
    }
  } catch (e) {
    console.log(JSON.stringify({ kind, step: 'case', said: String((e as Error).message).slice(0, 200) }));
  }
}
console.log('DONE', part);
