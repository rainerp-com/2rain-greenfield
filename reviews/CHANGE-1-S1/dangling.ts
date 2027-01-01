/** READ-CHANGE-1-S1: each earlier change of every kind's worked case is ended
 * while the later ones stand. Is anything, also a stage or an action inside a
 * machine, still named that is not there? Then the compiler is asked.
 * node --import tsx reviews/CHANGE-1-S1/dangling.ts <shard> <shards> */
import { company } from '../../test/helpers/live-company.js';
import { alone, type Case } from '../../test/helpers/live-table.js';
import { changeKindBase, changeKindCases } from '../../test/helpers/change-kind-cases.js';
type Json = Record<string, any>;
const [shard, shards] = process.argv.slice(2).map(Number) as [number, number];
const ID = /[a-z][\w.-]*:[\w-]+\.[\w./:-]+/gu;
/** Each thing that is declared somewhere, at any depth, by a key of its own. */
const declared = (d: unknown, out = new Set<string>()): Set<string> => {
  if (Array.isArray(d)) d.forEach((x) => declared(x, out));
  else if (d && typeof d === 'object')
    for (const [k, v] of Object.entries(d)) {
      if (/^(stateId|transitionId|optionId|operationId|fieldId|relationId|entityId|machineId|permissionId|queryId|surfaceId|columnId)$/u.test(k) && typeof v === 'string') out.add(v);
      else declared(v, out);
    }
  return out;
};
const seen = new Set<string>();
for (const [index, [kind, one]] of Object.entries(changeKindCases as Record<string, Partial<Case>>).entries()) {
  if (index % shards !== shard || kind === 'changeSet' || kind === 'declareLiveChange') continue;
  const ex = alone(kind, { source: one.source ?? (changeKindBase as Json), prefix: one.prefix ?? [], change: one.change });
  const c = company(ex.source);
  try { for (const p of [...ex.prefix, ex.change]) c.ship(p); } catch { console.log(kind, 'case not made'); continue; }
  for (const { id, change } of [...c.chain]) {
    const parts = change.kind === 'changeSet' ? change.patches.map((p, member) => ({ p, member })) : [{ p: change, member: undefined }];
    for (const { p, member } of parts) {
      if (!/Lifecycle|addField|addLink|addRecordType|addLineTable|addDocument|addUpload|addDerived/u.test(p.kind)) continue;
      const before = c.design();
      const was = declared(before);
      let said: string;
      try { said = c.ends(id, member === undefined ? {} : { member }); } catch (e) { said = `THROWS ${String((e as Error).message).slice(0, 160)}`; }
      if (said !== 'live') { if (said.startsWith('THROWS') || said.startsWith('stops')) console.log(kind, '<-', p.kind, said.slice(0, 260)); continue; }
      const after = c.design();
      const is = declared(after);
      const text = new Set(JSON.stringify(after).match(ID) ?? []);
      const lost = [...was].filter((x) => !is.has(x) && text.has(x));
      if (lost.length) console.log(kind, '<-', p.kind, 'STILL NAMED', lost.slice(0, 3).join(' '), 'in', Object.keys(after).filter((k) => lost.some((l) => JSON.stringify(after[k]).includes(`"${l}"`))).join(','));
      c.undo();
    }
  }
}
console.log('DONE', shard);
