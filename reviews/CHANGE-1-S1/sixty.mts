/** READ-CHANGE-1-S1: sixty designs by chance with what the lane's do not draw
 * (roles, approvals, closed actions, links that may change later, sights, sets
 * of three, lines) against a second way of my own: the list of what stands is
 * worked out from the meaning alone, made once, in order, on our design, and
 * compared by the NAMES people read, never by IDs.
 * node --import tsx reviews/CHANGE-1-S1/sixty.mts <shard> <shards> */
import { applyCustomizationPatches, authoredOfStored, CustomizationPatchSchema } from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { putAway } from '../../packages/customization/src/put-away.js';
import { company, store } from '../../test/helpers/live-company.js';
import { smallDesign } from '../../test/helpers/small-design.js';
type Json = Record<string, any>;
const [shard, shards] = process.argv.slice(2).map(Number) as [number, number];
const BASE = smallDesign() as Json;
const rng = (seed: number) => { let s = (seed * 7919 + 104729) % 2147483647; const n = () => (s = (s * 48271) % 2147483647) / 2147483647; for (let i = 0; i < 9; i++) n(); return { n, of: <T,>(a: readonly T[]): T => a[Math.floor(n() * a.length)]!, may: (p: number) => n() < p }; };
const live = (r: Json) => r.lifecycle !== 'retired';
const t = (r: any) => String(r?.targetId);
const Z = 'northstar.app:entity.custom_zorble', Q = 'northstar.app:entity.custom_quint';
const perm = (e: string, w: string) => `northstar.app:permission.${e.split('entity.')[1]}_${w}`;
const WORDS = ['Note', 'Shade', 'Batch', 'Weight', 'Mark', 'Tag'];

// ---- 1. What stands, by its meaning.
interface Step { id: string; change: Json }
interface Part { at: number; said: number; form: Json | null; rec: Json }
function meaning(chain: readonly Step[]): Part[] {
  const off = new Set<string>();
  for (const { id, change } of [...chain].reverse()) if (change.kind === 'declareLiveChange' && !off.has(id) && chain.some((c) => c.id === change.of && c.change.kind === 'declareLiveChange')) off.add(change.of);
  const all: Part[] = [];
  chain.forEach(({ id, change }, at) => {
    if (change.kind !== 'declareLiveChange') return void (change.kind === 'changeSet' ? change.patches : [change]).forEach((rec: Json) => all.push({ at, said: at, form: rec, rec }));
    if (off.has(id)) return;
    const target = chain.findIndex((c) => c.id === change.of);
    if (chain[target]!.change.kind === 'declareLiveChange') return;
    all.filter((p) => p.at === target).forEach((p, member) => { if (change.member === undefined || change.member === member) { p.form = change.instead ?? null; p.said = at; } });
  });
  return all;
}
/** Made once, in order; a form that does not fit yet waits until it was said. */
function made(chain: readonly Step[]): { design: Json; skipped: string[] } {
  let design = BASE; const done: any[] = []; const skipped: string[] = [];
  const todo = meaning(chain).filter((p) => p.form);
  const make = (p: Part) => {
    const r = applyCustomizationPatches(done.length ? authoredOfStored(store(design)) : BASE, [...done, CustomizationPatchSchema.parse(p.form)], undefined, true, undefined, undefined, undefined, true, done.length);
    if (r.status !== 'applied') return false;
    design = r.authored as Json; done.push(CustomizationPatchSchema.parse(p.form)); return true;
  };
  const waits: Part[] = [];
  for (const p of todo) {
    for (const w of waits.splice(0)) if (!(w.said < p.at && make(w))) waits.push(w);
    if (!make(p)) { if (p.said > p.at) waits.push(p); else skipped.push(String(p.form!.kind)); }
  }
  for (const w of waits) if (!make(w)) skipped.push(`waits ${w.form!.kind}`);
  return { design, skipped };
}

// ---- 2. A design as facts in people's words.
function facts(stored: Json): Set<string> {
  const d = JSON.parse(new TextDecoder().decode(store(stored))) as Json;
  const out = new Set<string>();
  const rows = (k: string) => ((d[k] ?? []) as Json[]);
  const name = new Map<string, string>();
  for (const e of rows('entities')) name.set(e.entityId, e.label);
  for (const f of rows('fields')) name.set(f.fieldId, `${name.get(t(f.entity))}.${f.label}`);
  for (const r of rows('relations')) name.set(r.relationId, `${name.get(t(r.sourceEntity))}->${r.label ?? 'parent'}->${name.get(t(r.targetEntity))}`);
  for (const m of rows('stateMachines')) { const e = name.get(t(m.entity)); for (const s of m.states) name.set(s.stateId, `${e}@${s.label}`); for (const x of m.transitions) name.set(x.transitionId, `${e}!${x.label}`); name.set(m.machineId, `${e} stages`); }
  const own = (id: unknown) => /custom_/u.test(String(id));
  for (const o of rows('operations')) { const e = o.effect ?? {}; name.set(o.operationId, own(o.operationId) ? `${o.label} [${e.kind} ${name.get(t(e.entity)) ?? name.get(t(e.transition)) ?? ''} ${name.get(e.relationId) ?? ''}]` : o.operationId); }
  for (const p of rows('permissions')) name.set(p.permissionId, own(p.permissionId) ? `right:${p.label}` : p.permissionId);
  const say = (v: unknown): string => JSON.stringify(v, (_k, x) => (typeof x === 'string' && name.has(x) ? name.get(x) : x));
  const gone = new Set([...rows('entities'), ...rows('fields'), ...rows('relations')].filter((r) => !live(r)).map((r) => r.entityId ?? r.fieldId ?? r.relationId));
  for (const e of rows('entities').filter(live)) out.add(`type ${e.label} ${e.companyOwnership}`);
  const order = new Map<string, Json[]>();
  for (const f of rows('fields').filter((f) => live(f) && own(f.fieldId) && !gone.has(t(f.entity)))) {
    out.add(`box ${name.get(f.fieldId)} ${f.fieldType.kind} ${f.presence} ${say(f.constraints ?? null)}`);
    for (const o of f.fieldType.options ?? []) out.add(`choice ${name.get(f.fieldId)} ${o.label}`);
    order.set(t(f.entity), [...(order.get(t(f.entity)) ?? []), f]);
  }
  for (const [e, fs] of order) out.add(`order ${name.get(e)}: ${fs.filter((f) => !/derived_state/u.test(f.fieldId)).sort((a, b) => Number(a.orderKey) - Number(b.orderKey)).map((f) => f.label).join(', ')}`);
  for (const r of rows('relations').filter((r) => live(r) && own(r.relationId))) out.add(`link ${name.get(r.relationId)} ${r.required}`);
  for (const m of rows('stateMachines').filter((m) => own(m.machineId))) { const e = name.get(t(m.entity)); for (const s of m.states) out.add(`stage ${e}@${s.label}`); for (const x of m.transitions) out.add(`way ${e}: ${x.label} ${name.get(t(x.fromState))} -> ${name.get(t(x.toState))} ${say({ approval: x.approval ?? null, guards: x.guards ?? null, asks: x.arguments ?? null, pre: x.precondition ?? null })}`); }
  for (const o of rows('operations').filter((o) => live(o) && own(o.operationId))) out.add(`act ${name.get(o.operationId)} by ${name.get(t(o.permission))} ${say(o.precondition ?? null).length > 600 ? '' : say(o.precondition ?? null)}`);
  for (const r of rows('staffRoles')) out.add(`role ${r.roleKey} ${r.label} ${JSON.stringify(Array.isArray(r.applicationPermissions) ? r.applicationPermissions.map((p: string) => name.get(p) ?? p).sort() : r.applicationPermissions)}`);
  for (const n of rows('operationRoleNarrowings')) out.add(`closed ${n.roleKey} ${name.get(n.operationId)}`);
  for (const n of rows('roleReads')) out.add(`sight ${say(n)}`);
  for (const k of ['changeHistory', 'stepDeadlines', 'farDates', 'companyLook', 'newBeside', 'recordCopies', 'keptLinks', 'outsideViews', 'documentEmails']) for (const r of [d[k] ?? []].flat()) out.add(`${k} ${say(r).replaceAll(/[0-9a-f]{64}/gu, '*')}`);
  for (const a of rows('assertions').filter((a) => own(JSON.stringify(a)))) if (a.message) out.add(`rule ${a.message}`);
  // What stands on each page, by name.
  for (const s of rows('surfaces').filter((s) => own(s.surfaceId) && live(s))) { const seen = new Set((JSON.stringify(s).match(/[a-z][\w.-]*:(?:field|relation)\.custom_[\w./:-]+/gu) ?? []).filter((i) => name.has(i)).map((i) => name.get(i)!)); out.add(`page ${s.label} ${[...seen].sort().join(', ')}`); }
  return out;
}
/** What a record can stand at stays: a stage with its ways on, a choice. */
function unlike(a: Set<string>, b: Set<string>): string[] {
  const stays = new Set([...a].filter((x) => !b.has(x) && x.startsWith('stage ')).map((x) => x.slice(6)));
  const left = (x: string) => x.startsWith('stage ') || x.startsWith('choice ') || (x.startsWith('way ') && [...stays].some((s) => x.includes(` ${s} -> `))) || (x.startsWith('act ') && /transitionStateEffect/u.test(x));
  return [...[...a].filter((x) => !b.has(x) && !left(x)).map((x) => `LIVE ONLY ${x}`), ...[...b].filter((x) => !a.has(x)).map((x) => `SECOND WAY ONLY ${x}`)];
}

// ---- 3. What is drawn.
function draw(r: ReturnType<typeof rng>, c: ReturnType<typeof company>): Json | null {
  const d = c.design() as Json;
  const e = r.of([Z, Z, Q]); if (!(d.entities as Json[]).some((x) => x.entityId === e && live(x))) return null;
  const local = e.split('custom_')[1]!;
  const fs = (d.fields as Json[]).filter((f) => t(f.entity) === e && live(f) && !/derived_state/u.test(f.fieldId));
  const links = (d.relations as Json[]).filter((x) => t(x.sourceEntity) === e && live(x) && own2(x.relationId));
  const m = (d.stateMachines as Json[]).find((x) => t(x.entity) === e);
  const field = () => ({ kind: 'addField', entity: e, field: { label: r.of(WORDS), type: r.of(['text', 'number', 'date']) } });
  const link = () => ({ kind: 'addLink', entity: e, label: r.of(['Goes with', 'Belongs to']), target: r.of([Z, Q]), required: false });
  const role = (): Json => ({ kind: 'saveStaffRole', role: { roleKey: r.of(['desk', 'back']), label: r.of(['Desk', 'Back', 'Front']), applicationPermissions: [perm(e, 'read'), ...(r.may(0.5) ? [perm(e, 'create')] : []), ...(r.may(0.4) ? [perm(e, 'update')] : [])].filter((p) => (d.permissions as Json[]).some((x) => x.permissionId === p)) } });
  switch (r.of(['set', 'set', 'set', 'set', 'role', 'role', 'approve', 'close', 'later', 'sight', 'link', 'lines', 'field', 'field', 'act', 'beside', 'history', 'choice', 'ask'])) {
    case 'set': return { kind: 'changeSet', patches: [field(), link(), r.may(0.5) ? field() : { kind: 'declareChangeHistory', entity: e, show: true }] };
    case 'role': return role();
    case 'approve': { const way = m && r.of(m.transitions as Json[]); return way ? { kind: 'requireApproval', entity: e, action: way.label, ...(r.may(0.25) ? { required: false } : { approver: { kind: 'role', roleKey: r.of(['desk', 'back']) } }) } : null; }
    case 'close': { const op = (d.operations as Json[]).filter((o) => live(o) && own2(o.operationId) && String(o.operationId).includes(local)); return op.length ? { kind: r.may(0.3) ? 'unNarrowPermission' : 'narrowPermission', target: { kind: 'operation', id: r.of(op).operationId }, roleKey: r.of(['desk', 'back']) } : null; }
    case 'later': return links.length ? { kind: 'declareLinkLater', entity: e, links: [r.of(links).relationId], change: r.of(['yes', 'yes', 'no']) } : null;
    case 'sight': { const f = fs.filter((x) => x.label !== 'Name'); return f.length ? { kind: 'declareRoleReads', roleKey: r.of(['desk', 'back']), entity: e, hiddenFields: [r.of(f).fieldId] } : null; }
    case 'link': return link();
    case 'lines': return { kind: 'addLineTable', entity: e, label: r.of(['Part', 'Step']), fields: [{ label: 'Name', type: 'text', required: true }, { label: r.of(WORDS), type: 'number' }] };
    case 'field': return field();
    case 'act': { if (!m) return null; const s = r.of(['Ready', 'Paused', 'Checked']); return { kind: 'extendLifecycle', entity: e, states: [{ label: s }], transitions: [{ label: `To ${s}`, from: r.of(m.states as Json[]).label, to: s }, { label: `From ${s}`, from: s, to: 'Open' }] }; }
    case 'beside': return { kind: 'declareNewBeside', entity: e, where: r.of(['everywhere', 'nowhere']) };
    case 'history': return { kind: 'declareChangeHistory', entity: e, show: r.may(0.7) };
    case 'choice': return { kind: 'addField', entity: e, field: { label: r.of(WORDS), type: 'choice', options: ['Blue', 'Red'] } };
    default: { const f = fs.filter((x) => x.fieldType.kind === 'textFieldType'); const way = m && r.of(m.transitions as Json[]); return way && f.length ? { kind: 'guardMove', entity: e, action: way.label, requires: { kind: 'textGiven', field: r.of(f).fieldId } } : null; }
  }
}
const own2 = (id: unknown) => String(id).includes('custom_');
function otherForm(r: ReturnType<typeof rng>, p: Json): Json | null {
  const f = structuredClone(p);
  if (p.kind === 'addField') f.field.label = r.of(WORDS); else if (p.kind === 'addLink') f.label = r.of(['Goes with', 'Belongs to', 'Follows']);
  else if (p.kind === 'saveStaffRole') f.role.label = r.of(['Desk', 'Front', 'Inside']); else if (p.kind === 'requireApproval' && p.approver) f.approver.roleKey = r.of(['desk', 'back']);
  else if (p.kind === 'declareChangeHistory') f.show = !p.show; else return null;
  return f;
}
/** Mine: who may press what. */
function may(d: Json): Set<string> {
  const closed = new Set((d.operationRoleNarrowings ?? []).map((n: Json) => `${n.operationId}|${n.roleKey}`));
  return new Set((d.staffRoles as Json[]).filter((x) => Array.isArray(x.applicationPermissions)).flatMap((x) => (d.operations as Json[]).filter((o) => live(o) && x.applicationPermissions.includes(t(o.permission)) && !closed.has(`${o.operationId}|${x.roleKey}`)).map((o) => `${x.roleKey} ${o.operationId}`)));
}
const ours = (() => { const n = applyCustomizationPatches(BASE, [CustomizationPatchSchema.parse({ kind: 'addRecordType', label: 'Ourthing', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] })]); if (n.status !== 'applied') throw new Error('ours'); return n.authored as Json; })();

let wholeSets = 0;
const sum = { designs: 0, live: 0, ended: 0, again: 0, forms: 0, refused: 0, bad: 0, wider: 0 }; const words = new Map<string, number>();
for (let seed = 1; seed <= 60; seed++) {
  if (seed % shards !== shard) continue;
  const r = rng(seed), c = company(BASE); sum.designs++;
  const story = () => c.chain.map(({ id, change }) => { const { difference, ...x } = change as Json; return `${id.slice(0, 4)} ${JSON.stringify(x).slice(0, 330)}`; }).join('\n');
  for (const [l, e] of [['Zorble', 'zorble'], ['Quint', 'quint']] as const) c.ship({ kind: 'changeSet', patches: [{ kind: 'addRecordType', label: l, companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Size', type: 'number' }] }, { kind: 'declareLifecycle', entity: `northstar.app:entity.custom_${e}`, initial: 'Open', states: [{ label: 'Open' }, { label: 'Closed' }], transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }] }] });
  const want = 9 + Math.floor(r.n() * 7);
  const sizeBefore = c.chain.length;
  for (let tries = 0; c.chain.length < want && tries < 90; tries++) {
    let sent: Json | null, sort = 'add';
    if (c.chain.length > sizeBefore && r.may(0.55)) {
      const s = r.may(0.3) ? c.chain.at(-1)! : r.of(c.chain.slice(r.may(0.9) ? sizeBefore : 0)); const ch = s.change as Json; const ps = ch.kind === 'changeSet' ? ch.patches as Json[] : null;
      const member = ps && r.may(0.5) ? Math.floor(r.n() * ps.length) : undefined;
      sent = { kind: 'declareLiveChange', of: s.id, ...(member !== undefined && { member }) }; sort = ch.kind === 'declareLiveChange' ? 'again' : 'ended';
      const f = (member !== undefined || !ps) && sort === 'ended' && r.may(0.3) ? otherForm(r, ps ? ps[member!]! : ch) : null;
      if (f) { sent.instead = f; sort = 'forms'; }
    } else sent = draw(r, c);
    if (!sent) continue;
    const was = c.design() as Json; let said: string;
    try { said = c.save(sent); } catch (e) { said = `THROWS ${(e as Error).message}`; }
    if (said !== 'live') { if (sort !== 'add') { sum.refused++; const w = said.replaceAll(/“[^”]*”/gu, '“…”').slice(0, 150); words.set(w, (words.get(w) ?? 0) + 1); } if (/^THROWS|^stops/u.test(said) && sort !== 'add') { sum.bad++; console.log(`## ${seed} ${said.slice(0, 300)}\n${JSON.stringify(sent)}\n${story()}`); } continue; }
    if (sort === 'ended' && sent.member === undefined && (c.chain.find((x) => x.id === sent!.of)!.change as Json).kind === 'changeSet') wholeSets++;
    (sum as Json)[sort === 'add' ? 'live' : sort]++;
    if (sort !== 'add') { const before = may(was); const acts = new Set((was.operations as Json[]).filter(live).map((o) => o.operationId)); const more = [...may(c.design() as Json)].filter((x) => !before.has(x)); const old = more.filter((x) => acts.has(x.split(' ')[1]!)); if (old.length) { sum.wider++; console.log(`## ${seed} WIDER ${old.slice(0, 3).join(' | ')}\n${JSON.stringify(sent)}\n${story()}`); } else if (more.length && process.env.SHOW) console.log(`-- ${seed} an act again: ${more.slice(0, 2).join(' | ')}`); }
    const second = made(c.chain as never); const diff = unlike(facts(c.design() as Json), facts(second.design));
    if (diff.length) { sum.bad++; console.log(`## ${seed} step ${c.chain.length} ${sort}\n${diff.slice(0, 6).map((x) => x.slice(0, 420)).join('\n')}\nskipped ${second.skipped.join(',')}\nafter\n${story()}`); break; }
    const next = Buffer.from(c.upgraded()); if (!next.equals(Buffer.from(c.stored()))) { sum.bad++; console.log(`## ${seed} NOT TO THE BYTE step ${c.chain.length} ${sort}\n${story()}`); break; }
    // A version of ours that really has something more: the live design and that.
    if (r.may(0.34)) {
      const chain = c.chain.map(({ change }) => change);
      const up = replayCustomizationPatches(ours, chain, c.chain.map(({ id, before }, i) => ({ patchId: id, differentBase: true, ...((i === 0 || chain[i - 1]!.kind === 'declareLiveChange') && { parent: i === 0 ? BASE : authoredOfStored(before) }) })));
      if (up.status !== 'applied') { sum.bad++; console.log(`## ${seed} our newer version stops ${JSON.stringify(up).slice(0, 500)}\n${story()}`); break; }
      putAway(up.authored as Json, c.design() as Json, JSON.parse(new TextDecoder().decode(c.stored())));
      const more = unlike(facts(up.authored as Json), facts(c.design() as Json)).filter((x) => !x.includes('Ourthing'));
      if (more.length) { sum.bad++; console.log(`## ${seed} our newer version differs\n${more.slice(0, 5).join('\n')}\n${story()}`); break; }
    }
  }
}
console.log(JSON.stringify({ ...sum, wholeSets })); console.log([...words].sort((a, b) => b[1] - a[1]).map(([w, n]) => `${n} ${w}`).join('\n'));
