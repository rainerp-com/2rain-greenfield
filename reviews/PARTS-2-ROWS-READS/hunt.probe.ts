import test from 'node:test';
import { writeFileSync } from 'node:fs';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { COMPANY as A, NS } from '../agent/agent-world.js';
import { allOf } from '../helpers/part-reads-world.js';
import { entity, field, relation, keyedRoleReadsRelease, TECHNICIAN } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { page } from '../helpers/first-page-fixture.js';
import { readyList } from '../helpers/source-lists.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';

const TRIP = 'custom_raft_trip', RAFT = 'custom_raft', LOG = 'custom_yard_log';
const SAIL = field(`${RAFT}_sail_word`), PUMP = field(`${LOG}_pump_word`);
const sf = (x: string) => `${NS}:surface.${x}`;
const type = (label: string, own: string, ...fields: unknown[]) => ({ kind: 'addRecordType', label, companyOwnership: own,
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields] });
const link = (from: string, label: string, to: string) => ({ kind: 'addLink', entity: entity(from), label, target: entity(to), required: false });
const WORDS = /raft[_ ]trips?|sail[_ ]word|pump[_ ]word|ferry|Lending rafts/giu;
const text = (h: string) => h.replace(/<(style|script)[\s\S]*?<\/\1>/gu, ' ').replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');
test('hunt', { timeout: 900_000 }, async () => {
  const release = keyedRoleReadsRelease(
    { kind: 'changeSet', patches: [type('Raft', 'tenantShared', { label: 'Sail word', type: 'text' }), type('Yard log', 'entityOwned', { label: 'Pump word', type: 'text' }), type('Raft trip', 'entityOwned', { label: 'Fee', type: 'decimal', scale: 2 }),
      link(TRIP, 'Raft', RAFT), link(TRIP, 'Log', LOG), link(LOG, 'Ferry', TRIP), link(LOG, 'Raft used', RAFT)] },
    { kind: 'addDerivedValue', schemaVersion: 'v6', entity: entity(LOG), value: { kind: 'total', label: 'Raft trips here', relationId: relation(`${TRIP}_log`), operator: 'count' } },
    { kind: 'declareChangeHistory', entity: entity(LOG), show: true },
    { kind: 'declareMenuCount', entry: sf(`${LOG}_list`), counts: `card ${sf(`${TRIP}_list`)}`, zero: 'yes' },
    page(TECHNICIAN, `card ${sf(`${TRIP}_list`)}`, `list ${sf(`${TRIP}_list`)}`, `create ${sf(`${TRIP}_form`)}`, `card ${sf(`${LOG}_list`)}`),
    readyList(FIND_SOURCE) as never,
  );
  const w = await roleReadsWorldOf('hunt', release);
  const B = w.companyB;
  const open = () => startComposedApplication({ databaseUrl: w.world.databaseUrl, port: 0, tenantSlug: w.world.tenantSlug, compiledApplication: release as never });
  let app = await open();
  const out: string[] = []; const say = (...x: unknown[]) => { out.push(x.map((y) => typeof y === 'string' ? y : JSON.stringify(y)).join(' ')); writeFileSync(process.env.HUNT_OUT!, out.join('\n')); };
  const get = async (actor: string, path: string) => { const r = await fetch(app.baseUrl + path, { headers: { cookie: `northstar-demo-actor=${actor}` } }); return { status: r.status, url: r.url, body: await r.text() }; };
  const raft = await w.invoke(w.ana.actor, `${RAFT}_create`, { recordId: crypto.randomUUID(), values: { [field(`${RAFT}_name`)]: 'Otter', [SAIL]: 'zanzi' }, relations: {} });
  say('raft', raft.outcome, JSON.stringify(raft).slice(0, 300));
  const raftId = (raft as any).readBack?.recordId ?? (raft as any).record?.recordId;
  const linked: Record<string, string> = {}; const trip: Record<string, string> = {}, log: Record<string, string> = {};
  for (const c of [A, B]) {
    log[c] = await w.made(LOG, { name: 'Day one', pump_word: 'zanzi' }, {}, w.ana, c);
    trip[c] = await w.made(TRIP, { name: `Quillfeather ${c === A ? 'A' : 'B'}`, fee: '12.5' }, { log: log[c]! }, w.ana, c);
    linked[c] = await w.made(LOG, { name: 'Day three', pump_word: 'quonk' }, { ferry: trip[c]! }, w.ana, c);
  }
  const crawl = async (tag: string, actor: string, seeds: string[], max = 45) => {
    const seen = new Set<string>(), todo = [...seeds]; const hits: Record<string, number> = {}; let n = 0;
    while (todo.length && n < max) {
      const batch = todo.splice(0, 6).filter((p) => !seen.has(p)); batch.forEach((p) => seen.add(p)); n += batch.length;
      for (const [p, r] of await Promise.all(batch.map(async (p) => [p, await get(actor, p)] as const))) {
        const found = [...new Set([...r.body.matchAll(WORDS)].map((m) => m[0]))];
        const shown = [...new Set([...text(r.body).matchAll(/.{0,50}(raft trips?|sail word|pump word|ferry|Lending rafts|Quillfeather|quonk|zanzi).{0,40}/giu)].map((m) => m[0]))];
        if (found.length || shown.length || r.status >= 500) say(tag, r.status, p.slice(0, 260), 'HTML', found, 'TEXT', shown.slice(0, 6));
        for (const f of found) hits[f] = (hits[f] ?? 0) + 1;
        for (const m of r.body.matchAll(/href="(\/?\?[^"]+|\/[a-z][^"]*)"/gu)) { const h = m[1]!.replaceAll('&amp;', '&'); if (/signout|\.(css|js|svg|png)|export=/u.test(h)) continue; const q = h.startsWith('?') ? `/${h}` : h; if (/custom_(raft|yard|find)|^\/\?[a-zA-Z]+=|today/u.test(q) && !seen.has(q)) todo.push(q); }
      }
    }
    say(`== ${tag}: ${n} pages`, hits);
  };
  const S = (x: string) => `${NS}:parameter.${x}_legal_entity_scope`;
  const at = (surface: string, more: Record<string, string>) => `/?${new URLSearchParams({ surface: sf(surface), ...more })}`;
  const seeds = [`/`, at(`${LOG}_list`, { [S(`${LOG}_list`)]: B }), at(`${LOG}_detail`, { record: log[B]!, [S(`${LOG}_get`)]: B }), at(`${LOG}_detail`, { record: log[B]!, changes: 'all', [S(`${LOG}_get`)]: B }), at(`${LOG}_form`, { [S(`${LOG}_get`)]: B }), at(`${LOG}_detail`, { record: linked[B]!, [S(`${LOG}_get`)]: B }), at(`${LOG}_detail`, { record: linked[B]!, changes: 'all', [S(`${LOG}_get`)]: B }), at(`${LOG}_form`, { record: linked[B]!, [S(`${LOG}_get`)]: B }),
    at(`${RAFT}_list`, {}), at(`${RAFT}_form`, {}), ...(raftId ? [at(`${RAFT}_detail`, { record: raftId })] : []), '/?menuCounts=1', `/?menuCounts=${B}&company=${B}`,
    at('custom_find_anything_list', { company: B, q: 'Quillfeather' })];
  const direct = [at(`${TRIP}_list`, {}), at(`${TRIP}_list`, { [S(`${TRIP}_list`)]: B }), at(`${TRIP}_detail`, { record: trip[B]! }), at(`${TRIP}_detail`, { record: trip[B]!, [S(`${TRIP}_get`)]: B }), at(`${TRIP}_detail`, { record: trip[B]!, [S(`${TRIP}_get`)]: B, company: A }), at(`${TRIP}_form`, {}), at(`${TRIP}_form`, { [S(`${TRIP}_get`)]: B.toUpperCase() }), at(`${TRIP}_list`, { [S(`${TRIP}_list`)]: B, company: A }), at('never_was', {})];
  say('--- before: control'); await crawl('before ben', w.ben.actor, [seeds[2]!], 1);
  const { reads, pages } = await w.run(w.ana.actor, async (view) => allOf(view, entity(TRIP)));
  await w.admin.query(`INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id)
     SELECT tenant_id,environment_id,'made.up:part.rafts','company','Lending rafts','{}','{}',$3,$4,'{}',$5,release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`,
    [w.tenant, w.environment, reads, pages, JSON.stringify([SAIL, PUMP].map((fieldId) => ({ fieldId })))]);
  await w.admin.query(`INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at) VALUES($1,$2,$3,'made.up:part.rafts','begun',current_date,'owner',$4,clock_timestamp())`, [w.tenant, w.environment, A, w.ana.principal]);
  await app.close(); app = await open(); Object.assign(w.world, { runtime: app.runtime }); await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true, in: B });
  say('mine', await w.run(w.ben.actor, async (view) => (await import('../../packages/runtime/src/part-reads.js')).companiesWith(view, 'reads', reads[0]!, [])));
  say('--- ben, only Harbour'); await crawl('ben', w.ben.actor, seeds);
  say('--- direct addresses');
  for (const who of [w.ben, w.ana]) for (const p of direct) { const r = await get(who.actor, p); const main = text(r.body); say(who.name, r.status, p.slice(1, 230), 'LEAK', /Quillfeather B|12\.50/u.test(r.body), main.slice(0, 20), '…', /(unknown|not exist|no such|not found|cannot)[^.]{0,80}/iu.exec(main)?.[0] ?? main.slice(-160)); }
  say('--- ana at Harbour'); await crawl('ana', w.ana.actor, seeds.slice(1), 11);
  say('--- ana at Tidewater: what she has');
  for (const p of [at(`${TRIP}_list`, { [S(`${TRIP}_list`)]: A }), at(`${TRIP}_list`, { [S(`${TRIP}_list`)]: A.toUpperCase() }), at(`${TRIP}_detail`, { record: trip[A]!, [S(`${TRIP}_get`)]: A }), at(`${TRIP}_list`, {}), at(`${LOG}_detail`, { record: log[A]!, [S(`${LOG}_get`)]: A }), at(`${RAFT}_list`, {}), at('custom_find_anything_list', { company: A, q: 'Quillfeather' })]) { const r = await get(w.ana.actor, p); say(r.status, p.slice(1, 200), 'name', /Quillfeather A/u.test(r.body), 'pump', /Pump word/u.test(r.body), 'sail', /Sail word/u.test(r.body), 'here', /Raft trips here/u.test(r.body)); }
  for (const [n, f] of [['caps', () => w.list(w.ana, TRIP, {}, A.toUpperCase())], ['caps B', () => w.list(w.ana, TRIP, {}, B.toUpperCase())], ['caps before: log', () => w.list(w.ana, LOG, {}, A.toUpperCase())], ['get no company', () => w.ask(w.ana, `${TRIP}_get`, { recordId: trip[B] })], ['get no company, log', () => w.ask(w.ana, `${LOG}_get`, { recordId: log[B] })]] as const) say(n, await f().then((r) => `ok ${r.records.length}`, (e) => `${e.name}: ${e.message}`.slice(0, 200)));
  say('--- assistant in Harbour');
  for (const [who, c] of [[w.ben, B], [w.ana, B]] as const) {
    const s = new OperationsAgentSession({ immediateEdits: [], runtime: app.runtime, personHeaders: { cookie: `northstar-demo-actor=${who.actor}` }, companyId: c, approve: () => Promise.resolve(false) });
    const asks: [string, unknown][] = [['map', () => s.businessMap()], ['find type', () => s.call('erp_discover', { mode: 'search', search: 'raft trip' })], ['find log', () => s.call('erp_discover', { mode: 'search', search: 'yard log' })],
      ['contracts', () => s.call('erp_discover', { mode: 'contracts', canonicalIds: [`${NS}:operation.${LOG}_create`, `${NS}:operation.${LOG}_update`, `${NS}:query.${LOG}_list`, `${NS}:operation.${RAFT}_create`, `${NS}:query.${TRIP}_list`] })], ['query log', () => s.call('erp_query', { queryId: `${NS}:query.${LOG}_list`, arguments: {} })]];
    for (const [n, f] of asks) { const t = JSON.stringify(await (f as any)().catch((e: Error) => e.message)); const m = [...t.matchAll(/.{0,70}(raft[_ ]trip|sail[_ ]word|pump[_ ]word|ferry|Quillfeather|quonk).{0,60}/giu)].map((x) => x[0]); say(who.name, n, t.length, m.length, m.slice(0, 5)); }
  }
  say('--- with the link as a box of the part');
  await w.admin.query(`INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id)
     SELECT tenant_id,environment_id,'made.up:part.rafts','company','Lending rafts','{}','{}',$3,$4,'{}',$5,release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`,
    [w.tenant, w.environment, reads, pages, JSON.stringify([{ fieldId: SAIL }, { fieldId: PUMP }, { relationId: relation(`${LOG}_ferry`) }])]);
  await app.close(); app = await open(); Object.assign(w.world, { runtime: app.runtime }); await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true, in: B });
  await crawl('ben2', w.ben.actor, seeds.slice(1, 9), 8);
  { const s = new OperationsAgentSession({ immediateEdits: [], runtime: app.runtime, personHeaders: { cookie: `northstar-demo-actor=${w.ben.actor}` }, companyId: B, approve: () => Promise.resolve(false) });
    for (const id of [`${NS}:operation.${LOG}_create`, `${NS}:query.${LOG}_list`]) say('box contracts', id, JSON.stringify(await s.call('erp_discover', { mode: 'contracts', canonicalIds: [id] })).slice(0, 2600)); }
  await app.close();
});
