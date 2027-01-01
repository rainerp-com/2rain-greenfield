/** READ-CHANGE-ACT on PostgreSQL, money: an action that posts asks for the amount
 * it posts, and one on a posted record asks for it. Books and record agree? */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { openCustomizeService, startComposedApplication } from '../../apps/api/src/composition-root.js';
import { submitSurfaceRuntimeIntent } from '../../apps/web/src/surface-runtime.js';
import { MOVE_ASKED } from '../../apps/web/src/move-questions.js';
import { COMPANY, worldOver } from '../../test/agent/agent-world.js';
import { basePatches, DEPOSIT, deposit, forfeitMember } from '../../test/helpers/posting-rule-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from '../../test/helpers/postgres.js';
const ns = 'northstar.app:', role = (n: string) => `northstar.ledger:role.${n}`;
const asking = (action: string, asks: string[], mustFill?: string[]) => ({ kind: 'extendLifecycle', entity: DEPOSIT, states: [], transitions: [], asking: [{ action, asks, ...(mustFill && { mustFill }) }] });
test('books', { timeout: 900_000 }, () => withEphemeralPostgres('read-act-books', async ({ connection: c, pool }) => {
  const o = { databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`, tenantSlug: 'read-act-books' };
  const app = await startComposedApplication({ ...o, port: 0 }), opened = await openCustomizeService(o), { service } = opened;
  const world = worldOver(app.runtime, String(c.database));
  const ship = async (change: unknown) => { const d = await service.draft(change as never, 'declarativeEditor'); if (d.status !== 'drafted') return JSON.stringify(d).slice(0, 500); await service.approve(d.patchId); return (await service.activate(d.patchId)).status; };
  const said = (e: unknown) => { const out: string[] = []; for (let x = e as { code?: string; message?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x) out.push(`${String(x.code ?? '')} ${String(x.message)}`); return out.join(' < ').slice(0, 330); };
  try {
    assert.equal(await ship({ kind: 'changeSet', patches: [...basePatches, forfeitMember] }), 'activated');
    console.log('# one more stage:', await ship({ kind: 'extendLifecycle', entity: DEPOSIT, states: [{ label: 'Filed' }], transitions: [{ label: 'File', from: 'Forfeited', to: 'Filed' }] }));
    const { tenant, environment } = (await pool.query<{ tenant: string; environment: string }>('SELECT p.tenant_id AS tenant,p.environment_id AS environment FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [o.tenantSlug])).rows[0]!;
    const trusted = async (sql: string, params: unknown[]) => { const db = await pool.connect(); try { await db.query('BEGIN'); await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [tenant, environment]); await db.query(sql, params); await db.query('COMMIT'); } finally { db.release(); } };
    await trusted('SELECT north_star_internal.ledger_provision_company($1)', [COMPANY]);
    await trusted('SELECT north_star_internal.ledger_set_books_start($1,$2)', [COMPANY, '2026-01-01']);
    for (const [code, kind] of [['2300', 'other_current_liability'], ['4900', 'other_income']] as const) { const id = randomUUID(); await trusted('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [COMPANY, id, code, role(kind), code]); await pool.query('INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)', [tenant, environment, COMPANY, role(kind), id]); }
    const client = randomUUID(); await world.invoke('custom_client_create', { recordId: client, values: { [`${ns}field.custom_client_name`]: 'C' }, relations: {} });
    const make = async () => (await world.create('custom_deposit', { name: 'D', currency: 'CAD', received_on: '2026-12-12', amount: '100', kept: '30' }, { client })).recordId;
    const press = async (r: string, action: string, args?: object) => world.invoke(`custom_deposit_action_${action}`, { recordId: r, expectedRevision: (await world.read('custom_deposit', r)).revision, ...(args && { arguments: args }) } as never).then((d) => String(d.outcome), said);
    const books = async (r: string) => `${JSON.stringify((await pool.query<{ r: string; a: string }>(`SELECT x.reason_code r,(SELECT sum(l.amount)::text FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id) AND l.side='D') a FROM platform.ledger_entries x WHERE x.record_id=$1 ORDER BY x.entry_number`, [r])).rows.map((x) => `${x.r} ${x.a}`))} record ${String((await world.read('custom_deposit', r)).values[deposit('kept')])}`;
    const KEPT = deposit('kept');
    const plain = await make(); console.log('# nothing asked:', await press(plain, 'forfeit'), await books(plain));
    console.log('# a filed one is asked for the amount:', await ship(asking('File', [KEPT])));
    console.log('# File with another amount:', await press(plain, 'file', { [KEPT]: '99' }), await books(plain));
    console.log('# the posting action asks for its amount:', await ship(asking('Forfeit', [KEPT], [KEPT])));
    const one = await make(); console.log('# Forfeit with 35:', await press(one, 'forfeit', { [KEPT]: '35' }), await books(one));
    console.log('# turned back:', await press(one, 'restore'), await books(one));
    console.log('# the reverse action asks for it:', await ship(asking('Restore', [KEPT])));
    const two = await make(); console.log('#', await press(two, 'forfeit', { [KEPT]: '40' }), await press(two, 'restore', { [KEPT]: '77' }), await books(two));
    // What the page says before the yes.
    const three = await make(), url = `/?surface=${ns}surface.custom_deposit_detail&record=${three}&${ns}parameter.custom_deposit_get_legal_entity_scope=${COMPANY}`;
    const page = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => submitSurfaceRuntimeIntent(view, url, { operationId: `${ns}operation.custom_deposit_action_forfeit`, recordId: three, expectedRevision: '1', idempotencyKey: randomUUID(), [MOVE_ASKED]: 'yes', [`value:${KEPT}`]: '35' } as never, app.runtime as never)).catch((e: unknown) => ({ statusCode: 0, html: said(e) }));
    console.log('# page before the yes:', page.statusCode, page.html.replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ').replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ').slice(0, 900));
  } finally { await opened.close(); await app.close(); }
}, LINEAGE_INSTALL_VOLUME));
