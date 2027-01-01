import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { addPartRow, partsGoLive, readPartStates, thingMade } from '../../packages/postgres-provider/src/part-rows.js';
import { BATCHES, following, HARBOUR, KITE, LENDING, lending, nameCompanies, partsWorld, TIDEWATER } from '../helpers/part-rows-world.js';
const out: string[] = []; const say = (...x: unknown[]) => { out.push(x.map((y) => typeof y === 'string' ? y : JSON.stringify(y)).join(' ')); writeFileSync(process.env.DOORS_OUT!, out.join('\n')); };
const said = (p: Promise<unknown>) => p.then((v) => `done ${JSON.stringify(v) ?? ''}`, (e) => `${e.code} ${e.message}`.slice(0, 160));
test('doors', { timeout: 600_000 }, () => partsWorld('zz-doors', async (w) => {
  const states = async () => w.as({}, async (c) => { const s = await readPartStates(c, [TIDEWATER, HARBOUR], [LENDING]); return [TIDEWATER, HARBOUR].map((x) => `${s.of(x, LENDING).state}${s.of(x, LENDING).chosen ? '(chosen)' : ''}`).join('/'); });
  const row = (becomes: 'begun' | 'chosen' | 'ending', company = TIDEWATER) => said(w.as({}, (c) => addPartRow(c, { company, part: LENDING, becomes })));
  const only = (x: Parameters<typeof nameCompanies>[1]) => ({ parts: [lending()], change: { kind: 'changeSet', patches: [nameCompanies(LENDING, x)] } });
  // an upgrade that narrows a part of all
  say('whole customer before', await states());
  say('1 UPGRADE that brings the entry, nobody named', await said(w.goLive({ parts: [lending()], upgrade: true })), await states(), await w.written());
  await said(w.goLive({}));
  say('1b forward without the entry', await states());
  say('2 chosen for Harbour, which had it until now', await said(w.goLive(only({ [TIDEWATER]: 'begun', [HARBOUR]: 'chosen' }))), await states());
  say('3 door 2: begun -> ending', await row('ending'), await states(), '-> chosen', await row('chosen'), await states(), '-> ending', await row('ending'), await states(), '-> begun', await row('begun'));
  // door 1 called twice inside one switch, and by each login
  say('4 twice in one switch', await said(w.goLive({ ...only({ [TIDEWATER]: 'begun', [HARBOUR]: 'begun' }), instead: async (c) => { await partsGoLive(c); await partsGoLive(c); } })), await states(), await w.written(LENDING));
  for (const role of ['north_star_runtime', 'north_star_module_runtime', 'north_star_activation_verifier'] as const) say('5 outside a switch', role, await said(w.as({ role }, (c) => partsGoLive(c))));
  for (const role of ['north_star_module_runtime', 'north_star_activation_verifier'] as const) { say('6 door 2 as', role, await said(w.as({ role }, (c) => addPartRow(c, { company: TIDEWATER, part: LENDING, becomes: 'ending' })))); say('6b door 3 as', 'north_star_activation_verifier', await said(w.as({ role: 'north_star_activation_verifier' }, (c) => thingMade(c, { entityId: KITE, recordId: randomUUID() }, 'stock.followed', 'batch')))); }
  // two owners' presses at once
  const before = (await w.written(LENDING)).length;
  say('7 two at once', await Promise.all([row('ending'), row('ending')]), 'rows', (await w.written(LENDING)).length - before, await states());
  // a later unrelated change after door 2 must not bring the first change back
  say('8 unrelated change after door 2', await said(w.goLive({ parts: [lending()] })), await states());
  // the yes of one change used for another release: a receipt whose approval is of another
  say('9 approved bytes differ', await said(w.goLive({ ...only({ [HARBOUR]: 'begun' }), altered: true })), await states());
  // door 3: the thing unseen, another customer's record, with no principal
  await w.goLive({ parts: [lending(), ...following], change: { kind: 'changeSet', patches: [nameCompanies(BATCHES, { [TIDEWATER]: 'begun' }), nameCompanies('made.up:part.numbers', { [TIDEWATER]: 'begun' })] } });
  const kite = w.kite(), other = w.kite();
  const made = (id: string, first?: string, principal: string | null = randomUUID(), entityId = KITE) => said(w.as({ role: 'north_star_module_runtime', principal, first: async (c) => { if (first) await c.query(first, [id]); } }, (c) => thingMade(c, { entityId, recordId: id }, 'stock.followed', 'batch')));
  say('10 locked only', await made(kite, `SELECT FROM ${w.kiteTable} WHERE record_id=$1 FOR UPDATE`));
  say('10b another record written', await made(kite, `UPDATE ${w.kiteTable} SET revision=revision WHERE record_id='${other}' AND $1::uuid IS NOT NULL`));
  say('10c nobody', await made(kite, `UPDATE ${w.kiteTable} SET revision=revision WHERE record_id=$1`, null));
  say('10d not a type', await made(kite, `UPDATE ${w.kiteTable} SET revision=revision WHERE record_id=$1`, randomUUID(), "x'; DROP"));
  // archived company, and a change that says all that keep it
  await w.goLive(only({ [TIDEWATER]: 'begun', [HARBOUR]: 'begun' })); say('11 both', await states());
  const { rows: [m] } = await w.pool.query(`SELECT 'north_star_module.'||quote_ident(x->>'physicalTableName') AS t FROM jsonb_array_elements(platform.document_storage($1,$2)->'entities') x WHERE x ? 'legalEntityMaster'`, [w.scope.tenantId, w.scope.environmentId]);
  await w.pool.query(`UPDATE ${m.t} SET archived_at=now() WHERE record_id=$1`, [HARBOUR]).catch((e) => say('arch', e.message));
  say('11b named though archived', await said(w.goLive(only({ [TIDEWATER]: 'begun', [HARBOUR]: 'begun' }))));
  say('11c not named', await said(w.goLive(only({ [TIDEWATER]: 'begun' })))); await w.pool.query(`UPDATE ${m.t} SET archived_at=NULL WHERE record_id=$1`, [HARBOUR]); say('11d brought back', await states());
  // step back then an ending by door 2 and forward
  say('12 program login without a call', await (async () => { const pg = (await import('pg')).default; const p = new pg.Pool({ ...w.connection, user: 'north_star_program', max: 1 }); try { const c = await p.connect(); await c.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [w.scope.tenantId, w.scope.environmentId, w.owner]); const r = []; for (const q of [`SELECT * FROM platform.part_state(ARRAY['${TIDEWATER}'::uuid],ARRAY['${LENDING}'],NULL)`, `SELECT * FROM platform.part_reads(ARRAY['${LENDING}'])`, 'SELECT * FROM platform.part_things_read()', `SELECT * FROM platform.parts_of(ARRAY['x'])`]) r.push((await c.query(q)).rows.length); c.release(); return r; } finally { await p.end(); } })());
}, 4));
