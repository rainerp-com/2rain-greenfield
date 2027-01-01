import test from 'node:test';
import { writeFileSync } from 'node:fs';
import { allOf, statementsOf } from '../helpers/part-reads-world.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { NS } from '../agent/agent-world.js';
import { entity, roleReadsRelease, JOB, VISIT } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
const out: string[] = []; const say = (...x: unknown[]) => { out.push(x.map((y) => typeof y === 'string' ? y : JSON.stringify(y)).join(' ')); writeFileSync(process.env.COST_OUT!, out.join('\n')); };
test('cost', { timeout: 300_000 }, async () => {
  const release = roleReadsRelease(); const w = await roleReadsWorldOf('zz-cost', release);
  for (let i = 0; i < 20; i += 1) await w.made(JOB, { name: `J${i}`, value: '3' });
  const open = () => startComposedApplication({ databaseUrl: w.world.databaseUrl, port: 0, tenantSlug: w.world.tenantSlug, compiledApplication: release as never });
  let app = await open();
  const url = () => `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.${JOB}_list`, [`${NS}:parameter.${JOB}_list_legal_entity_scope`]: '74000000-0000-4000-8000-000000000001' })}`;
  const pageOnce = async () => { const r = await fetch(url(), { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } }); await r.text(); if (r.status !== 200) throw new Error(String(r.status)); };
  const press = () => w.made(JOB, { name: 'P', value: '1' });
  const list = () => w.list(w.ana, JOB);
  const BG = /bulk_jobs_due|north_star_workflow_worker/u;
  const measure = async (tag: string) => { for (const [n, f] of [['page', pageOnce], ['list', list], ['press', press]] as const) { for (let i = 0; i < 15; i += 1) await f(); const t: number[] = []; for (let i = 0; i < 80; i += 1) { const s = performance.now(); await f(); t.push(performance.now() - s); } t.sort((a, b) => a - b); const counts = []; for (let i = 0; i < 5; i += 1) { const sent = await statementsOf(f); counts.push([sent.filter((x) => !BG.test(x)).length, sent.filter((x) => /part_/u.test(x)).length]); } say(tag, n, 'median', t[40]!.toFixed(1), 'p90', t[72]!.toFixed(1), 'statements [all, part_]', counts); } };
  await measure('no part');
  if (process.env.WITH_PART) {
    const { reads, pages } = await w.run(w.ana.actor, async (view) => allOf(view, entity(VISIT)));
    await w.admin.query(`INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id) SELECT tenant_id,environment_id,'made.up:part.visits','company','Visits','{}','{}',$3,$4,'{}','[]',release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`, [w.tenant, w.environment, reads, pages]);
    await app.close(); app = await open(); Object.assign(w.world, { runtime: app.runtime });
    await measure('one part');
    const t: number[] = []; const c = await w.admin.connect(); await c.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [w.tenant, w.environment, w.ana.principal]);
    for (const many of [0, 200, 20000]) { if (many) await c.query(`INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at) SELECT $1,$2,gen_random_uuid(),'made.up:part.visits','begun',current_date,'owner',$3,clock_timestamp() FROM generate_series(1,$4::int)`, [w.tenant, w.environment, w.ana.principal, many]); t.length = 0; for (let i = 0; i < 20; i += 1) { const s = performance.now(); await c.query("SELECT * FROM platform.part_reads(ARRAY['made.up:part.visits'])"); t.push(performance.now() - s); } t.sort((a, b) => a - b); say('part_reads with', String(many), 'more companies, ms', t[10]!.toFixed(2)); } c.release();
  }
  await app.close();
});
