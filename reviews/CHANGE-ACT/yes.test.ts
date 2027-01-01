/** READ-CHANGE-ACT on PostgreSQL, part 1: a yes from before, two at once, a step
 * back and forth, what Customize counts, how long a go-live takes for it. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { openComposedApplicationRuntime, openCustomizeService } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, worldOver } from '../../test/agent/agent-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from '../../test/helpers/postgres.js';

const T = 'custom_kite', E = `${NS}:entity.${T}`, FLY = `${NS}:operation.${T}_action_fly`;
const f = (n: string) => `${NS}:field.${T}_${n}`;
const asking = (asks: string[], mustFill?: string[]) => ({ kind: 'extendLifecycle', entity: E, states: [], transitions: [], asking: [{ action: 'Fly', asks, ...(mustFill && { mustFill }) }] });
const addText = (label: string) => ({ kind: 'addField', entity: E, field: { type: 'text', label } });

test('a yes from before', { timeout: 1_200_000 }, () => withEphemeralPostgres('read-act-yes', async ({ connection: c, pool }) => {
  const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
  const o = { databaseUrl, tenantSlug: 'read-act-yes' };
  const runtime = await openComposedApplicationRuntime(o);
  const world = worldOver(runtime, String(c.database), databaseUrl, o.tenantSlug);
  const { service, close } = await openCustomizeService(o);
  const as = <R>(actor: 'buyer' | 'manager', act: (view: never) => Promise<R>) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, act as never) as Promise<R>;
  const draft = async (change: unknown) => { const d = await service.draft(change, 'visualBuilder'); assert.ok(d.status === 'drafted', JSON.stringify(d)); return d.patchId; };
  const ready = async (change: unknown) => { const id = await draft(change); await service.approve(id); return id; };
  const publish = async (change: unknown) => { await service.activate(await ready(change)); };
  const make = async (name: string) => (await world.create(T, { name })).recordId;
  const ask = async (recordId: string, v: Record<string, string> = {}) => { const { revision } = await world.read(T, recordId); return as('buyer', (view) => runtime.recordApprovals.submit(view, FLY, { recordId, expectedRevision: revision, ...(Object.keys(v).length && { arguments: v }) }, COMPANY)); };
  const waiting = (recordId: string) => as('manager', async (view) => (await runtime.recordApprovals.worklist(view)).find((one) => one.recordId === recordId));
  const yes = async (recordId: string) => { const w = await waiting(recordId); return w ? as('manager', (view) => runtime.recordApprovals.decide(view, w.approvalId, 'APPROVED', 'ok')) : 'nothing waits'; };
  const said = (e: unknown) => { const out: string[] = []; for (let x = e as { code?: string; message?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x) out.push(`${String(x.code ?? '')} ${String(x.message)}`); return out.join(' < ').slice(0, 260); };
  const press = async (recordId: string, v: Record<string, string> = {}) => world.invoke(`${T}_action_fly`, { recordId, expectedRevision: (await world.read(T, recordId)).revision, ...(Object.keys(v).length && { arguments: v }) }, { actor: 'buyer' }).then((r) => String(r.outcome), said);
  const rows = async (recordId: string) => (await pool.query<{ s: string }>(`SELECT status||' '||CASE WHEN withdrawn_at IS NULL THEN 'open' ELSE 'back' END AS s FROM platform.record_move_approvals WHERE record_id=$1 ORDER BY requested_at`, [recordId])).rows.map((r) => r.s);
  const stage = async (id: string) => JSON.stringify((await world.read(T, id)).values).includes('_up"');
  const took = async <R>(what: string, run: () => Promise<R>) => { const t = process.hrtime.bigint(); const r = await run(); console.log(`# time ${what}: ${String((process.hrtime.bigint() - t) / 1_000_000n)} ms`); return r; };
  try {
    await publish({ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Kite', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Tag', type: 'text' }, { label: 'Hue', type: 'choice', options: ['Red', 'Blue'] }] },
      { kind: 'declareLifecycle', entity: E, initial: 'Down', states: [{ label: 'Down' }, { label: 'Up' }], transitions: [{ from: 'Down', to: 'Up', label: 'Fly' }] },
      { kind: 'requireApproval', entity: E, action: 'Fly' }] });
    const [a, b, d] = [await make('A'), await make('B'), await make('D')];
    await ask(a); await ask(b); await yes(b);
    // Only a given yes: what does Customize say beforehand?
    await ask(d); await yes(d); await pool.query('SELECT 1');
    const bumped = await draft(asking([f('tag')], [f('tag')]));
    console.log('# says (1 waits, 2 given):', JSON.stringify((await took('status with one draft', () => service.status())).patches.find((p) => p.patchId === bumped)?.underWay));
    await service.approve(bumped);
    await took('go-live that asks otherwise', () => service.activate(bumped));
    assert.deepEqual([await rows(a), await rows(b), await rows(d)], [['PENDING back'], ['APPROVED back'], ['APPROVED back']]);
    for (const v of [{}, { [f('tag')]: 'x' }]) assert.match(await press(b, v), /APPROVAL/u);
    // Back to the very design the yes was given for: it is not taken up again.
    await service.rollback();
    assert.match(await press(b), /APPROVAL/u); assert.equal(await stage(b), false);
    assert.equal(await waiting(a), undefined);
    // Asked in the design of before; the same second as a go-live.
    const race = await Promise.all(Array.from({ length: 6 }, (_, i) => make(`R${String(i)}`)));
    for (const id of race.slice(3)) await ask(id);
    const next = await ready(asking([f('tag'), f('hue')], [f('hue')]));
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const [live, ...others] = await Promise.all([service.activate(next).then((r) => r.status, said),
      ...race.slice(0, 3).map((id, i) => wait(i * 400).then(() => ask(id)).then(() => 'asked', said)),
      ...race.slice(3).map((id, i) => wait(i * 400).then(() => yes(id)).then(String, said))]);
    console.log('# race:', live, JSON.stringify(others));
    for (const id of race) {
      const state = (await rows(id)).join(',');
      const open = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM platform.record_move_approvals a JOIN platform.active_release_pointers p USING (tenant_id,environment_id) WHERE a.record_id=$1 AND a.withdrawn_at IS NULL AND a.release_id<>p.release_id`, [id]);
      console.log('# race row', state);
      assert.equal(open.rows[0]!.n, 0, 'one of the old design is still open');
      const went = await press(id, {});
      assert.notEqual(went, 'succeeded'); assert.equal(await stage(id), false);
    }
    // An unrelated go-live: asked before it, used after it.
    const u = await make('U'); await ask(u, { [f('hue')]: `${NS}:option.${T}_hue_red` }); console.log('# yes', await yes(u));
    await publish(addText('Shelf'));
    console.log('# after an unrelated go-live:', await rows(u), await press(u, { [f('hue')]: `${NS}:option.${T}_hue_red` }));
    // Pressed with another value than the one agreed to.
    const v = await make('V'); await ask(v, { [f('hue')]: `${NS}:option.${T}_hue_red` }); console.log('# yes', await yes(v));
    for (const other of [{}, { [f('hue')]: `${NS}:option.${T}_hue_blue` }, { [f('hue')]: `${NS}:option.${T}_hue_red`, [f('tag')]: 'z' }]) assert.notEqual(await press(v, other), 'succeeded');
    assert.equal(await press(v, { [f('hue')]: `${NS}:option.${T}_hue_red` }), 'succeeded');
    // Asked without the must: can somebody ask, and be given, a yes that can never be used?
    const m = await make('M'); console.log('# asked without the must:', await ask(m).then(() => 'asked', said), await yes(m).then(String, said), await press(m));
    // How long the comparison takes on this design, one draft and five.
    const ids = (await pool.query<{ id: string }>('SELECT release_id AS id FROM platform.tenant_releases ORDER BY 1 LIMIT 6')).rows.map((r) => r.id);
    const t = (await pool.query<{ t: string; e: string; r: string }>('SELECT tenant_id t, environment_id e, release_id r FROM platform.active_release_pointers LIMIT 1')).rows[0]!;
    await ask(await make('W'), { [f('hue')]: `${NS}:option.${T}_hue_red` });
    await took('one release_asks', () => pool.query('SELECT * FROM north_star_internal.release_asks($1,$2,$3)', [t.t, t.e, t.r]));
    await took(`asks_otherwise x ${String(ids.length)}`, () => pool.query('SELECT n,o.part FROM unnest($4::uuid[]) n CROSS JOIN LATERAL north_star_internal.asks_otherwise($1,$2,$3,n) o', [t.t, t.e, t.r, ids]));
    const acl = await pool.query(`SELECT p.proname, array_agg(r.rolname::text ORDER BY 1) FILTER (WHERE has_function_privilege(r.oid,p.oid,'EXECUTE')) AS may FROM pg_proc p CROSS JOIN pg_roles r WHERE p.proname IN ('without_words','release_asks','asks_otherwise','under_way_kept','under_way_before','move_approvals_taken_back') AND NOT r.rolsuper AND r.rolname !~ '^pg_' GROUP BY 1 ORDER BY 1`);
    console.log('# who may call:', JSON.stringify(acl.rows));
  } finally { await close(); await runtime.close(); }
}, LINEAGE_INSTALL_VOLUME));
