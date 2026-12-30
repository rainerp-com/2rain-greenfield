// `node …/act-list.mjs`: the acts of every engine of the manifest, from the code: enums, capability IDs, SQL doors. Prints acts.tsv.
import { readFileSync, readdirSync } from 'node:fs';
const read = (f) => readFileSync(f, 'utf8');
const src = (dir) => readdirSync(dir).filter((f) => /\.ts$/.test(f)).map((f) => `${dir}/${f}`);
const all = [...src('packages/postgres-provider/src'), ...src('packages/canonical-model/src')];
const out = [];
const add = (engine, act, entry, critical, ends) => out.push([engine, act, entry, critical, ends].join('\t'));
// booking: the three command enums of the binding schema
const b = read('packages/canonical-model/src/booking-binding-schema.ts');
for (const v of ['commitment', 'fulfilment', 'class']) {
  const at = v === 'commitment' ? b.indexOf("  operation: z.enum([\n    'hold'") : b.indexOf(`booking.${v}/v1`);
  const list = /operation: z\.enum\(\[([^\]]*)\]/.exec(b.slice(at))[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1));
  for (const op of list) add('booking', op, 'booking-capability-executor.ts#execute', 'bookings', 'platform.booking_apply');
}
for (const a of ['generate', 'terms (publish a price)']) add('billing', a, a === 'generate' ? 'billing-generate.ts#execute' : 'billing-terms.ts', 'money', a === 'generate' ? 'open-item draft writer + platform.billing_record_charge_set' : 'platform.billing_publish');
const inv = read('packages/postgres-provider/src/inventory-posting-service.ts');
const roles = [...new Set([...inv.slice(inv.indexOf('export type InventoryPostingRoleV1'), inv.indexOf(';', inv.indexOf('export type InventoryPostingRoleV1'))).matchAll(/'(\w+)'/g)].map((m) => m[1]))];
for (const r of roles) add('stock-posting', r, 'inventory-posting-service.ts#post', 'stock', 'inventory-posting-service.ts##post');
for (const s of ['receivables', 'payables']) for (const c of [...read('packages/postgres-provider/src/settlement-capability-executor.ts').slice(0, 1e9).matchAll(/^      case '(\w+)':/gm)].map((m) => m[1]))
  if (!(s === 'payables' && c === 'confirm')) add('settlement', `${s} ${c}`, 'settlement-capability-executor.ts#execute', 'money', `settlement-capability-executor.ts##${c === 'pay' || c === 'credit' ? 'settle' : c}`);
// capability IDs of the ledger and of open items
const ids = new Set(all.flatMap((f) => [...read(f).matchAll(/'northstar\.(ledger|openitem):capability\.([a-z_]+)'/g)].map((m) => `${m[1]} ${m[2]}`)));
const grants = new Set(['bank', 'books', 'journal', 'fixed_assets', 'own_result', 'ledger_report_read']);
const exec = read('packages/postgres-provider/src/ledger-capability-executor.ts');
for (const one of [...ids].sort()) { const [e, id] = one.split(' '); if (grants.has(id)) continue;
  if (e === 'ledger') add('ledger', id, 'ledger-capability-executor.ts#execute', /account_put|map_put|designate|setup|accounts/.test(id) ? 'money (set-up)' : 'money', exec.includes(id) ? 'its own platform.ledger_apply_*' : 'its own SQL door');
  else add('open-item', id.replace('open_item_', ''), 'open-item-capability-executor.ts#execute', /email|send/.test(id) ? 'no' : 'money', /email|send/.test(id) ? 'document-send.ts' : 'platform.open_item_post'); }
const g = read('packages/canonical-model/src/document-generation-schema.ts');
for (const k of ['create', 'bill', 'credit', 'takeBack', 'moveLines', 'collect']) if (g.includes(`kind: z.literal('${k}')`)) add('docgen', k, 'docgen-capability-executor.ts#execute', /bill|credit|takeBack|collect/.test(k) ? 'money' : 'no', { create: 'the create of the target type', bill: 'open-item draft writer', credit: 'open-item draft writer', collect: 'open-item draft writer', takeBack: 'press-taken-back.ts', moveLines: 'lines-moved.ts' }[k]);
const w = read('packages/postgres-provider/src/workflow-answers.ts');
for (const [a, door] of [['say yes to an open question', 'workflow_decide_approval'], ['say no', 'workflow_decide_approval'], ['press what it proposes', 'workflow_take_proposal'], ['decline what it proposes', 'workflow_decline_proposal'], ['stop a run', 'workflow_stop_run'], ['let it go on', 'workflow_try_again'], ['start by an event', 'workflow_consumer'], ['do a step', 'the gateway of the act it does'], ['wait and wake', 'workflow_begin_wait'], ['remedy (operator)', 'workflow_apply_remedy']]) add('workflow', a, 'workflow-answers.ts / workflow-execution.ts', /yes|press|do a step/.test(a) ? 'rights' : 'no', w.includes(door) || door.includes(' ') ? `platform.${door}`.replace('platform.the', 'the') : `platform.${door}`);
console.log(['engine', 'act', 'entry', 'critical', 'ends in'].join('\t')); console.log(out.join('\n'));
const n = {}; for (const l of out) { const [e, , , c] = l.split('\t'); (n[e] ??= [0, 0])[0]++; if (c !== 'no') n[e][1]++; }
console.error(JSON.stringify(n), 'together', out.length);
