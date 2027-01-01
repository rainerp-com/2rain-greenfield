// postgres-suite: postgres-0 (estimate 90 s)
/**
 * READ-CHANGE-1-S1: a calculation of the company's own sets the amount that a
 * posting rule books. It "holds nothing but a check", so the general change
 * ends it. What is booked afterwards?
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { openCustomizeService, startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../../test/agent/agent-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from '../../test/helpers/postgres.js';

const ns = 'northstar.app:';
const Z = `${ns}entity.custom_zorble`;
const f = (n: string) => `${ns}field.custom_zorble_${n}`;
const role = (n: string) => `northstar.ledger:role.${n}`;
const block = (uses: boolean) => ({
  kind: 'saveLogicBlock',
  block: {
    logicBlockId: 'zorble-amount', label: 'Zorble amount', description: 'Pieces at their price.',
    inputs: [{ key: 'pieces', label: 'Pieces', type: 'integer' }, { key: 'price', label: 'Price (cents)', type: 'integer' }],
    outputs: [{ key: 'amount', label: 'Amount (cents)', type: 'integer' }],
    body: 'return { amount: input.pieces * input.price };',
    examples: [{ label: 'Two at 10.00', input: { pieces: 2, price: 1000 }, output: { amount: 2000 } }],
    ...(uses && { uses: [{ entityId: Z, inputs: [{ port: 'pieces', fieldId: f('pieces'), decimals: 0 }, { port: 'price', fieldId: f('price'), decimals: 2 }],
      sets: [{ port: 'amount', fieldId: f('amount'), when: 'always', decimals: 2 }], guards: [] }] }),
  },
});
test('an amount that a calculation of the company sets, after the calculation ended', { timeout: 900_000 }, async () => {
  await withEphemeralPostgres('s1-block', async ({ connection, pool }) => {
    const options = { databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`, tenantSlug: 's1-block' };
    const app = await startComposedApplication({ ...options, port: 0 });
    const opened = await openCustomizeService(options);
    try {
      const { service } = opened;
      const world = worldOver(app.runtime, String(connection.database));
      const draft = async (c: unknown) => { const d = await service.draft(c as never, 'visualBuilder'); return d.status === 'drafted' ? d.patchId : 'message' in d ? `NO ${d.message} ${JSON.stringify(d).slice(0, 600)}` : JSON.stringify(d); };
      const ship = async (c: unknown, what: string) => { const id = await draft(c); assert.match(id, /^[0-9a-f-]{36}$/u, `${what}: ${id}`); await service.approve(id); await service.activate(id); return id; };
      await ship({ kind: 'changeSet', patches: [
        { kind: 'addRecordType', label: 'Zorble', companyOwnership: 'entityOwned', fields: [
          { label: 'Name', type: 'text', required: true }, { label: 'Currency', type: 'currency', required: true }, { label: 'Day', type: 'date', required: true },
          { label: 'Pieces', type: 'decimal', scale: 0 }, { label: 'Price', type: 'decimal', scale: 2 }, { label: 'Amount', type: 'decimal', scale: 2 }] },
        { kind: 'declareLifecycle', entity: Z, initial: 'Open', states: [{ label: 'Open' }, { label: 'Booked' }], transitions: [{ label: 'Book', from: 'Open', to: 'Booked' }, { label: 'Back', from: 'Booked', to: 'Open' }] },
      ] }, 'type');
      const b = await ship(block(true), 'calculation');
      await ship({ kind: 'addPostingRule', schemaVersion: 'v6', entity: Z, postStep: `${ns}transition.custom_zorble_book`, reverseStep: `${ns}transition.custom_zorble_back`, dateField: f('day'), currencyField: f('currency'), legs: [
        { legId: 'cost', side: 'debit', roleId: role('expense'), scope: 'header', amount: { kind: 'field', fieldId: f('amount') } },
        { legId: 'owed', side: 'credit', roleId: role('accrued_liability'), scope: 'header', amount: { kind: 'field', fieldId: f('amount') } }] }, 'rule');
      const { tenant, environment } = (await pool.query<{ tenant: string; environment: string }>('SELECT p.tenant_id AS tenant,p.environment_id AS environment FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [options.tenantSlug])).rows[0]!;
      const trusted = async (sql: string, params: readonly unknown[]) => { const db = await pool.connect(); try { await db.query('BEGIN'); await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [tenant, environment]); await db.query(sql, [...params]); await db.query('COMMIT'); } finally { db.release(); } };
      await trusted('SELECT north_star_internal.ledger_provision_company($1)', [COMPANY]);
      await trusted('SELECT north_star_internal.ledger_set_books_start($1,$2)', [COMPANY, '2026-01-01']);
      for (const [code, kind] of [['2100', 'accrued_liability'], ['6100', 'expense']] as const) {
        const id = randomUUID();
        await trusted('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [COMPANY, id, code, role(kind), `Account ${code}`]);
        await pool.query('INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)', [tenant, environment, COMPANY, role(kind), id]);
      }
      const tried = (op: string, body: object) => world.invoke(op, body as never).then((r) => (r.outcome === 'succeeded' ? 'saved' : JSON.stringify(r)), (e: unknown) => `${String((e as { code?: string }).code ?? '')} ${String((e as Error).message)}`);
      const add = async (name: string) => { const recordId = randomUUID(); assert.equal(await tried('custom_zorble_create', { recordId, legalEntityId: COMPANY, values: { [f('name')]: name, [f('currency')]: 'CAD', [f('day')]: '2026-12-12', [f('pieces')]: '2', [f('price')]: '10' }, relations: {} }), 'saved'); return recordId; };
      const amount = async (id: string) => String((await world.read('custom_zorble', id)).values[f('amount')]);
      const edit = async (id: string, v: Record<string, string>) => tried('custom_zorble_update', { recordId: id, expectedRevision: (await world.read('custom_zorble', id)).revision, patch: Object.fromEntries(Object.entries(v).map(([k, x]) => [f(k), x])) });
      const book = async (id: string) => tried('custom_zorble_action_book', { recordId: id, expectedRevision: (await world.read('custom_zorble', id)).revision });
      const booked = async (id: string) => (await pool.query<{ a: string }>(`SELECT (SELECT sum(l.amount)::text FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id) AND l.side='D') AS a FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)`, [tenant, environment, id])).rows.map(({ a }) => a);
      const [with_, without] = [await add('with'), await add('without')];
      assert.equal(await edit(with_, { pieces: '3' }), 'saved');
      console.log('# with the calculation: 3 x 10.00 =', await amount(with_), await book(with_), await booked(with_));
      const plain = await draft(block(false));
      console.log('# the plain way, the next version of it that is used nowhere:', plain.slice(0, 300));
      const said = await draft({ kind: 'declareLiveChange', of: b });
      console.log('# ending it:', said);
      if (/^[0-9a-f-]{36}$/u.test(said)) {
        console.log('# what the approver reads:', JSON.stringify(await service.reviewChange(said)).slice(0, 900));
        await service.approve(said); await service.activate(said);
        assert.equal(await edit(without, { pieces: '3' }), 'saved');
        console.log('# without it: 3 x 10.00 =', await amount(without), await book(without), await booked(without));
        const late = await add('late');
        console.log('# a new one: 2 x 10.00 =', await amount(late), await book(late), await booked(late));
        assert.notDeepEqual(await booked(without), ['2000'], 'MUST 1: 3 pieces at 10.00 are booked as 20.00');
      }
    } finally { await opened.close(); await app.close(); }
  }, LINEAGE_INSTALL_VOLUME);
});
