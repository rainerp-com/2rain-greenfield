# ADOPT-1: the trial behind the design

CI tier: pull request

By hand, on PostgreSQL 16 in the sandbox (`scripts/dev/fake-docker.sh`), Node 22.22.2, on b058cad449, 31 December 2026. All names and amounts are invented. Nothing here is product code or a test of the suite: it is what was pressed, so that a reader can press it again.
**To run it:** the first block is `test/postgres/older-papers.repl.local.ts` (do not commit it), the others go into one folder, named as told. `Q=<that folder> node --import tsx --test test/postgres/older-papers.repl.local.ts` starts the company; `touch 1.go`, `2.go`, ... runs each step and writes `1.out`, `2.out`, ...; `touch stop` ends it. `PATH=/tmp/fakebin:$PATH` and `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu` as in FIELD-MEANING-1.
**What `adopt.mts` changes:** a copy of `platform.open_item_carry_in` (0155) under another name, with two things different: it takes the total and not what is left, and it lets a paid paper in. Between two papers it clears the mark that holds one entry to a transaction, which the product must do with a plan. The receipt check of grants is off, as in `open-item-carry-in.test.ts`.
**Left out:** step 8 looked at pages for the words of books (none on the list and the page of an invoice and a payment); two tries that failed for reasons of the script (1 and 6: a credit without its lines; copying a generated column) are kept as they ran, with their cures in 2 and 7.

## The company
```ts
import { existsSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { booksAuthored, supplierTypes, withMonthlyBooks, NS, type Json } from '../helpers/monthly-books-world.js';
import { mooringInvoice, mooringPayment, takenBack } from '../helpers/write-off-designs.js';
const q = process.env.Q!;
test('repl', { timeout: 6_000_000 }, async () => {
  const chain: Json[] = [supplierTypes(), mooringInvoice()];
  chain.push(mooringPayment(chain), takenBack(chain));
  for (const local of ['custom_office_bill','custom_office_payment','custom_mooring_invoice','custom_mooring_payment','custom_berth_credit'])
    chain.push({ kind: 'declareOpenItemCarryIn', entity: `${NS}:entity.${local}` } as Json);
  booksAuthored(chain);
  await withMonthlyBooks(`older-${process.env.N ?? '1'}`, chain, async (w) => {
    writeFileSync(`${q}/up`, w.databaseUrl);
    for (let n = 1; !existsSync(`${q}/stop`); ) {
      const f = `${q}/${n}.mts`;
      if (!existsSync(`${q}/${n}.go`)) { await sleep(200); continue; }
      let out = '';
      const say = (...a: unknown[]) => { out += a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n'; };
      try { await (await import(pathToFileURL(f).href)).default(w, say, NS); } catch (e) { out += `\nTHROWN ${(e as Error).stack}`; }
      writeFileSync(`${q}/${n}.out`, out); n += 1;
    }
  });
});
```
## `lib2.mts`
```ts
import { randomUUID } from 'node:crypto';
export const mk = (w: any, NS: string, say: any) => {
  const inv = async (op: string, input: any, actor = 'manager') => {
    try { const r = await w.world.invoke(op, input, actor); return r.outcome === 'succeeded' ? 'ok' : 'REFUSED ' + JSON.stringify(r).slice(0, 400); }
    catch (e: any) { let c = e, s = ''; while (c) { s += ' <- ' + (c.code ?? '') + ' ' + c.message + ' ' + JSON.stringify(c.details ?? '')?.slice(0,200); c = c.cause; } return 'THROWN' + s.slice(0, 700); }
  };
  const company = async (code: string) => { const id = randomUUID();
    say(code, await inv('legal_entity_create', { recordId: id, relations: {}, values: { [`${NS}:field.legal_entity_code`]: code, [`${NS}:field.legal_entity_name`]: code, [`${NS}:field.legal_entity_is_default`]: false, [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active` } })); return id; };
  const rev = async (type: string, id: string) => { const t = w.table(`${NS}:entity.${type}`); return Number((await w.pool.query(`SELECT revision FROM ${t.name} WHERE record_id=$1`, [id])).rows[0].revision); };
  const state = async (type: string, id: string) => { const d = (await w.documents(`${NS}:entity.${type}`)).find((x: any) => x.id === id); return `${d.total}/${d.balance}/${d.state}`; };
  const paper = async (co: string, type: string, party: string, name: string, amount: string, day: string, cur = 'CAD') => {
    const id = randomUUID(); const own = (l: string) => `${NS}:field.${type}_${l}`; const line = !/payment/.test(type);
    const p = type.includes('office') ? 'supplier' : 'customer';
    let r = await inv(`${type}_create`, { recordId: id, legalEntityId: co, values: { [own('name')]: name, [own('currency')]: cur, [own('document_date')]: day, ...(line ? {} : { [own('amount')]: amount }) }, relations: { [`${NS}:relation.${type}_${p}`]: party } });
    if (r !== 'ok') say(name, r);
    if (line) { r = await inv(`${type}_lines_create`, { recordId: randomUUID(), legalEntityId: co, values: { [own('lines_line_number')]: '1', [own('lines_item')]: name, [own('lines_amount')]: amount }, relations: { [`${NS}:relation.${type}_lines_parent`]: id } }); if (r !== 'ok') say(name, r); }
    let said = 'ok'; try { said = JSON.stringify(await w.issue(type, id, /payment/.test(type) ? w.accounts.get(`${co} 1010`) : undefined, co)); } catch (e: any) { let c = e; said = 'ISSUE '; while (c) { said += ' <- ' + c.message?.slice(0, 260); c = c.cause; } }
    return { id, said }; };
  const use = async (op: string, source: string, stype: string, on: [string, string][]) => { const lines = on.map(([target, amount]) => ({ applicationId: randomUUID(), target, amount }));
    const r = await inv(`${op}_create`, { recordId: source, expectedRevision: await rev(stype, source), arguments: { lines } }); return { r, ids: lines.map((l) => l.applicationId) }; };
  const unuse = async (op: string, source: string, stype: string, ids: string[]) => inv(`${op}_archive`, { recordId: source, expectedRevision: await rev(stype, source), arguments: { applicationIds: ids } });
  const voidIt = async (type: string, id: string) => inv(`${type}_action_void`, { recordId: id, expectedRevision: await rev(type, id), arguments: {} });
  return { inv, company, rev, state, paper, use, unuse, voidIt };
};
```
## `adopt.mts`
```ts
import { randomUUID } from 'node:crypto';
export const carryLib = (w: any, NS: string) => {
  const prep = async () => {
    await w.pool.query('ALTER TABLE platform.open_item_approval_grants DISABLE TRIGGER open_item_approval_grants_receipt');
    let src = (await w.pool.query("select pg_get_functiondef('platform.open_item_carry_in(uuid,uuid,text,uuid)'::regprocedure) d")).rows[0].d as string;
    const swap = (a: string, b: string) => { if (src.split(a).length !== 2) throw new Error('swap ' + a); src = src.replace(a, () => b); };
    swap('platform.open_item_carry_in(', 'platform.trial_carry_whole(');
    swap("outstanding := (cells->>(col->>(item->>'balanceFieldId')))::numeric;", "outstanding := (cells->>(col->>(item->>'totalFieldId')))::numeric;");
    swap("OR cells->>(col->>(item->>'stateFieldId')) IS DISTINCT FROM item#>>'{states,partiallySettled}'", "OR NOT coalesce(cells->>(col->>(item->>'stateFieldId')) IN (item#>>'{states,partiallySettled}', item#>>'{states,settled}'), false)");
    await w.pool.query(src);
  };
  /** One transaction, any number of papers. fn: the kernel's, or the trial's. */
  const carry = async (papers: [string, string][], fn: 'open_item_carry_in' | 'trial_carry_whole', opt: { mid?: (c: any) => Promise<void> } = {}) => {
    const c = await w.pool.connect(); const principal = randomUUID();
    try { await c.query('BEGIN');
      await c.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [w.tenantId, w.environmentId, principal]);
      for (const [type, id] of papers) {
        const t = w.table(`${NS}:entity.${type}`); const col = t.column(`${NS}:field.${type}_${fn === 'open_item_carry_in' ? 'balance' : 'total'}`);
        const r = (await c.query(`UPDATE ${t.name} SET revision=revision+1 WHERE record_id=$1 RETURNING revision::int r, ${col}::text a`, [id])).rows[0];
        const g = randomUUID(); const op = `${NS}:operation.${type}_action_carry_in`;
        await c.query(`INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,human_id,release_id,fence,operation_id,request_key,input,channel) VALUES ($1,$2,$3,'northstar.openitem:capability.open_item_carry_in',$4,$4,$5,1,$6,gen_random_uuid(),$7,'UI')`,
          [w.tenantId, w.environmentId, g, principal, w.releaseId, op, JSON.stringify({ recordId: id, expectedRevision: r.r - 1, arguments: { mode: 'adopt', outstanding: r.a } })]);
        await c.query('UPDATE platform.open_item_approval_grants SET consumed_at=clock_timestamp(),invocation_id=gen_random_uuid(),consumed_xact=pg_current_xact_id() WHERE grant_id=$1', [g]);
        await c.query("SELECT set_config('north_star.ledger_entry_written','',true)");
        await c.query(`SELECT platform.${fn}($1,$2,$3,$4)`, [g, w.releaseId, op, id]);
        await opt.mid?.(c);
      }
      await c.query('COMMIT'); return 'ok';
    } catch (e: any) { await c.query('ROLLBACK').catch(() => {}); return 'REFUSED ' + e.message; } finally { c.release(); }
  };
  /** Open papers against the account, in cents. */
  const tie = async (co: string, dir: 'customer' | 'supplier' = 'customer') => {
    let sum = 0; const types: [string, number][] = dir === 'customer' ? [['custom_mooring_invoice', 1], ['custom_mooring_payment', -1], ['custom_berth_credit', -1]] : [['custom_office_bill', -1], ['custom_office_payment', 1]];
    for (const [type, s] of types) { const t = w.table(`${NS}:entity.${type}`); const f = (l: string) => t.column(`${NS}:field.${type}_${l}`);
      sum += s * Number((await w.pool.query(`SELECT coalesce(sum(${f('balance')}),0)*100 n FROM ${t.name} WHERE legal_entity_id=$1 AND archived_at IS NULL AND ${f('number')} IS NOT NULL AND ${f('currency')}='CAD'`, [co])).rows[0].n); }
    const code = dir === 'customer' ? '1100' : '2000';
    const b = Number((await w.pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0) n FROM platform.ledger_lines l JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id) WHERE l.company_id=$1 AND a.account_code=$2 AND l.currency_code='CAD'`, [co, code])).rows[0].n);
    return `papers ${sum} account ${b} ${sum === b ? 'EQUAL' : 'DIFFER BY ' + (sum - b)}`; };
  return { prep, carry, tie };
};
```
## `1.mts`
```ts
import { mk } from './lib2.mts';
const I='custom_mooring_invoice',P='custom_mooring_payment',C='custom_berth_credit',B='custom_office_bill',O='custom_office_payment';
export default async (w: any, say: any, NS: string) => {
  const k = mk(w, NS, say); const nb = await k.company('NB1'); const who = await w.supplier('Party A');
  const d='2026-10-05'; const st: any = (globalThis as any).st = { nb, who, k };
  for (const [key, type, amt] of [['open',I,'100'],['part',I,'100'],['paid',I,'100'],['open2',I,'50'],['open3',I,'60'],['credit',C,'30'],['money',P,'200'],['full',P,'100'],['loose',P,'70'],['bill',B,'80'],['opay',O,'90']] as const) {
    const r = await k.paper(nb, type, who, key, amt, d); st[key] = r.id; say(key, r.said.slice(0, key==='open'?1200:160)); }
  say('use money 40 on part', (await k.use('custom_payment_use', st.money, P, [[st.part,'40']])).r);
  const u = await k.use('custom_payment_use', st.full, P, [[st.paid,'100']]); st.fullUse = u.ids; say('use full on paid', u.r);
  for (const [n,t] of [['open',I],['part',I],['paid',I],['credit',C],['money',P],['full',P],['bill',B],['opay',O]] as const) say(n, await k.state(t, st[n]));
  say(await w.asOwner('select entity_id,reason_code,not_posted,count(*)::int n from platform.open_item_post_dispositions where company_id=$1 group by 1,2,3', [nb]));
};
```
What it wrote:
```text
NB1 ok
open "Total CAD 100.00. Account map 0. Books have not started. No journal entry."
part "Total CAD 100.00. Account map 0. Books have not started. No journal entry."
paid "Total CAD 100.00. Account map 0. Books have not started. No journal entry."
open2 "Total CAD 50.00. Account map 0. Books have not started. No journal entry."
open3 "Total CAD 60.00. Account map 0. Books have not started. No journal entry."
credit THROWN <- MODULE_FIELD_UNSUPPORTED operation input contains a field outside its writable set {}
credit ISSUE  <- openItem.unavailable
money "Total CAD 200.00. Account map 0. Books have not started. No journal entry."
full "Total CAD 100.00. Account map 0. Books have not started. No journal entry."
loose "Total CAD 70.00. Account map 0. Books have not started. No journal entry."
bill "Total CAD 80.00. Account map 0. Books have not started. No journal entry."
opay "Total CAD 90.00. Account map 0. Books have not started. No journal entry."
use money 40 on part ok
use full on paid ok
open 100/100/open
part 100/60/partially_settled
paid 100/0/settled

THROWN TypeError: Cannot read properties of undefined (reading 'total')
```
## `2.mts`
```ts
import { randomUUID } from 'node:crypto';
import { mk } from './lib2.mts';
const I='custom_mooring_invoice',P='custom_mooring_payment',C='custom_berth_credit',B='custom_office_bill',O='custom_office_payment';
export default async (w: any, say: any, NS: string) => {
  const st = (globalThis as any).st; const k = st.k = mk(w, NS, say); const { nb, who } = st; const d='2026-10-05';
  const cr = await k.paper(nb, C, who, 'credit', '30', d); st.credit = cr.id; say('credit', cr.said);
  const f = await k.paper(nb, I, who, 'usd', '500', d, 'USD'); st.usd = f.id; say('usd', f.said);
  const v = await k.paper(nb, I, who, 'voided', '11', d); st.voided = v.id; say('void without books', await k.voidIt(I, v.id));
  const all = async (when: string) => { const o: string[] = []; for (const [n,t] of [['open',I],['part',I],['paid',I],['open2',I],['open3',I],['usd',I],['credit',C],['money',P],['full',P],['loose',P],['bill',B],['opay',O]] as const) o.push(n + ' ' + await k.state(t, st[n])); say(when, o.join('; ')); };
  st.all = all; await all('BEFORE');
  // the books begin on 1 November
  await w.openBooks(nb, '2026-11-01'); const eq = randomUUID(); w.accounts.set(`${nb} 3900`, eq);
  await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [nb, eq, '3900', 'northstar.ledger:role.opening_balance', 'Opening balances']);
  const np = await k.paper(nb, P, who, 'new money', '100', '2026-12-10'); st.newp = np.id; say('new payment', np.said);
  const ni = await k.paper(nb, I, who, 'new invoice', '100', '2026-12-10'); st.newi = ni.id; say('new invoice', ni.said);
  const nc = await k.paper(nb, C, who, 'new credit', '20', '2026-12-10'); st.newc = nc.id; say('new credit', nc.said);
  say('a new money on old open:', (await k.use('custom_payment_use', st.newp, P, [[st.open,'10']])).r);
  say('b new money on old part paid:', (await k.use('custom_payment_use', st.newp, P, [[st.part,'10']])).r);
  say('c old money left on new invoice:', (await k.use('custom_payment_use', st.loose, P, [[st.newi,'10']])).r);
  const oo = await k.use('custom_payment_use', st.money, P, [[st.open2,'20']]); say('d old money on old open:', oo.r);
  say('e new credit on old open:', (await k.use('custom_berth_credit_use', st.newc, C, [[st.open,'10']])).r);
  const oc = await k.use('custom_berth_credit_use', st.credit, C, [[st.open3,'30']]); say('f old credit on old open:', oc.r);
  for (const [n,t] of [['open',I],['credit',C],['loose',P],['bill',B],['opay',O],['usd',I]] as const) say('void', n, await k.voidIt(t, st[n]));
  say('g take the old use off (paid by full):', await k.unuse('custom_payment_use', st.full, P, st.fullUse));
  say('g2 void paid after:', await k.voidIt(I, st.paid)); say('g3 void full after:', await k.voidIt(P, st.full));
  const again = await k.use('custom_payment_use', st.full, P, [[st.paid,'100']]); say('g4 put it on again', again.r); st.fullUse = again.ids;
  for (const mode of ['adopt','create']) say('h carry_in', mode, await k.inv(`${I}_action_carry_in`, { recordId: st.open, expectedRevision: await k.rev(I, st.open), arguments: { mode, number: 'X1', outstanding: '100.00' } }));
  const od = await k.paper(nb, I, who, 'old date after start', '10', d); say('i issue dated before the start:', od.said);
  await all('AFTER'); say(await w.books(nb));
};
```
What it wrote:
```text
credit "Total CAD 30.00. Account map 0. Books have not started. No journal entry."
usd "Total USD 500.00. Account map 0. Books have not started. No journal entry."
void without books ok
BEFORE open 100/100/open; part 100/60/partially_settled; paid 100/0/settled; open2 50/50/open; open3 60/60/open; usd 500/500/open; credit 30/30/open; money 200/160/partially_settled; full 100/0/settled; loose 70/70/open; bill 80/80/open; opay 90/90/open
new payment "Total CAD 100.00. Account map 0."
new invoice "Total CAD 100.00. Account map 0."
new credit "Total CAD 20.00. Account map 0."
a new money on old open: THROWN <- P0001 openItemPost.carryInRequired ""
b new money on old part paid: THROWN <- P0001 openItemPost.carryInRequired ""
c old money left on new invoice: THROWN <- P0001 openItemPost.carryInRequired ""
d old money on old open: ok
e new credit on old open: THROWN <- P0001 openItemPost.carryInRequired ""
f old credit on old open: ok
void open THROWN <- P0001 openItemPost.voidBeforeBooks ""
void credit THROWN <- SEMANTIC_OPERATION_INPUT_INVALID openItem.notOpen ""
void loose THROWN <- P0001 openItemPost.voidBeforeBooks ""
void bill THROWN <- P0001 openItemPost.voidBeforeBooks ""
void opay THROWN <- P0001 openItemPost.voidBeforeBooks ""
void usd THROWN <- P0001 openItemPost.voidBeforeBooks ""
g take the old use off (paid by full): ok
g2 void paid after: THROWN <- P0001 openItemPost.voidBeforeBooks ""
g3 void full after: THROWN <- P0001 openItemPost.voidBeforeBooks ""
g4 put it on again ok
h carry_in adopt THROWN <- SEMANTIC_OPERATION_INPUT_INVALID openItem.invalidOperation ""
h carry_in create THROWN <- SEMANTIC_OPERATION_INPUT_INVALID openItem.notDraft ""
i issue dated before the start: ISSUE  <- ledger.beforeBooksStart
AFTER open 100/100/open; part 100/60/partially_settled; paid 100/0/settled; open2 50/30/partially_settled; open3 60/30/partially_settled; usd 500/500/open; credit 30/0/settled; money 200/140/partially_settled; full 100/0/settled; loose 70/70/open; bill 80/80/open; opay 90/90/open
{"1010":"10000","1100":"-2000","4000":"-8000"}
```
## `3.mts`
```ts
import { randomUUID } from 'node:crypto';
import { mk } from './lib2.mts'; import { carryLib } from './adopt.mts';
const I='custom_mooring_invoice',P='custom_mooring_payment';
export default async (w: any, say: any, NS: string) => {
  const st = (globalThis as any).st; const k = mk(w, NS, say); const a = carryLib(w, NS); await a.prep();
  const open = async (co: string) => { await w.openBooks(co, '2026-11-01'); const eq = randomUUID(); w.accounts.set(`${co} 3900`, eq); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [co, eq, '3900', 'northstar.ledger:role.opening_balance', 'Opening balances']); };
  for (const [name, fn] of [['LEFT (kernel as it is)', 'open_item_carry_in'], ['WHOLE (trial)', 'trial_carry_whole']] as const) {
    say('=====', name); const co = await k.company('T' + fn.length);
    const inv = (await k.paper(co, I, st.who, 'i', '100', '2026-10-05')).id; const pay = (await k.paper(co, P, st.who, 'p', '40', '2026-10-06')).id;
    const spare = (await k.paper(co, P, st.who, 's', '25', '2026-10-07')).id;
    const u = await k.use('custom_payment_use', pay, P, [[inv, '40']]); await open(co);
    say('enter', await a.carry(fn === 'open_item_carry_in' ? [[I, inv], [P, spare]] : [[I, inv], [P, spare], [P, pay]], fn), await a.tie(co));
    say('money left enters:', JSON.stringify(await w.asOwner('select x.accounting_date::text d,l.side,l.role_id,l.amount::int from platform.ledger_entries x join platform.ledger_lines l using(tenant_id,environment_id,entry_id) where x.record_id=$1 order by 2', [spare])));
    const np = (await k.paper(co, P, st.who, 'n', '10', '2026-12-10')).id; const nu = await k.use('custom_payment_use', np, P, [[inv, '10']]);
    say('new money on it', nu.r, await a.tie(co));
    say('spare old money on it', (await k.use('custom_payment_use', spare, P, [[inv, '5']])).r, await a.tie(co));
    try { say('cash sound', await w.asOwner('select * from north_star_internal.ledger_cash_papers($1,$2)', [co, w.releaseId])); } catch (e: any) { say(e.message); }
    const uses = await w.pool.query(`SELECT record_id FROM ${w.table(`${NS}:entity.custom_payment_use`).name} WHERE archived_at IS NULL AND record_id <> ALL($1)`, [[u.ids[0], nu.ids[0]]]);
    say('take new use off', await k.unuse('custom_payment_use', np, P, nu.ids), await a.tie(co));
    say('take OLD use off', await k.unuse('custom_payment_use', pay, P, u.ids), await a.tie(co));
    const last = (await w.pool.query(`SELECT record_id FROM ${w.table(`${NS}:entity.custom_payment_use`).name} WHERE archived_at IS NULL AND legal_entity_id=$1`, [co])).rows.map((r: any) => r.record_id);
    say('take spare use off', await k.unuse('custom_payment_use', spare, P, last), await a.tie(co));
    say('VOID the invoice', await k.voidIt(I, inv), await a.tie(co));
    say('VOID the old payment', await k.voidIt(P, pay), await a.tie(co));
    say(await w.books(co));
  }
};
```
What it wrote:
```text
===== LEFT (kernel as it is)
T18 ok
enter ok papers 3500 account 3500 EQUAL
money left enters: [{"d":"2026-10-31","side":"C","role_id":"northstar.ledger:role.receivable","amount":2500},{"d":"2026-10-31","side":"D","role_id":"northstar.ledger:role.opening_balance","amount":2500}]
new money on it ok papers 2500 account 2500 EQUAL
spare old money on it ok papers 2500 account 2500 EQUAL
cash sound [{"type":"northstar.app:entity.custom_mooring_invoice","record":"1b8c861d-9571-4c06-9fa8-665c3f5016dd","side":"receivable","currency":"CAD","owed":"6000","applied":"5500.0000000000000000","day":"2026-10-31T00:00:00.000Z"},{"type":"northstar.app:entity.custom_mooring_payment","record":"b855dc48-ce04-4fa5-9523-d1c4707b300f","side":"receivable","currency":"CAD","owed":"-1000","applied":"1000.0000000000000000"
take new use off ok papers 2500 account 2500 EQUAL
take OLD use off ok papers 2500 account 2500 EQUAL
take spare use off ok papers 2500 account 2500 EQUAL
VOID the invoice ok papers -7500 account -3500 DIFFER BY -4000
VOID the old payment THROWN <- P0001 openItemPost.voidBeforeBooks "" papers -7500 account -3500 DIFFER BY -4000
{"1010":"1000","1100":"-3500","3900":"2500"}
===== WHOLE (trial)
T17 ok
enter ok papers 3500 account 3500 EQUAL
money left enters: [{"d":"2026-10-31","side":"C","role_id":"northstar.ledger:role.receivable","amount":2500},{"d":"2026-10-31","side":"D","role_id":"northstar.ledger:role.opening_balance","amount":2500}]
new money on it ok papers 2500 account 2500 EQUAL
spare old money on it ok papers 2500 account 2500 EQUAL
cash sound [{"type":"northstar.app:entity.custom_mooring_invoice","record":"165c22c4-39a5-41be-a118-1d628e7cb193","side":"receivable","currency":"CAD","owed":"10000","applied":"5500.0000000000000000","day":"2026-10-31T00:00:00.000Z"},{"type":"northstar.app:entity.custom_mooring_payment","record":"3c361974-c829-450c-9b0b-df6955709c9b","side":"receivable","currency":"CAD","owed":"-1000","applied":"1000.0000000000000000
take new use off ok papers 2500 account 2500 EQUAL
take OLD use off ok papers 2500 account 2500 EQUAL
take spare use off ok papers 2500 account 2500 EQUAL
VOID the invoice ok papers -7500 account -7500 EQUAL
VOID the old payment ok papers -3500 account -3500 EQUAL
{"1010":"1000","1100":"-3500","3900":"2500"}
```
## `4.mts`
```ts
import { randomUUID } from 'node:crypto';
import { mk } from './lib2.mts'; import { carryLib } from './adopt.mts';
const I='custom_mooring_invoice',P='custom_mooring_payment',C='custom_berth_credit',B='custom_office_bill',O='custom_office_payment';
export default async (w: any, say: any, NS: string) => {
  const st = (globalThis as any).st; const k = mk(w, NS, say); const a = carryLib(w, NS); st.k = k; st.a = a; const W = 'trial_carry_whole';
  const nb = st.nb;
  say('NB before', await a.tie(nb), '|', await a.tie(nb, 'supplier'));
  const G1: any = [[I, st.part],[P, st.money],[I, st.open2]], G2: any = [[I, st.paid],[P, st.full]], G3: any = [[I, st.open3],[C, st.credit]];
  // a closed month
  await w.closeThrough('2026-10-31', nb); say('closed through 31 Oct: enter', await a.carry([[I, st.open]], W));
  await w.closeThrough('2026-11-30', nb); say('closed through 30 Nov: enter', await a.carry([[I, st.open]], W)); await w.closeThrough(null, nb);
  // a stop in the middle
  let n = 0; say('stopped after two of three:', await a.carry(G1, W, { mid: async () => { if (++n === 2) throw new Error('cut'); } }), await a.tie(nb));
  // two presses at once
  say('two at once:', (await Promise.all([a.carry(G1, W), a.carry(G1, W)])).join(' / '), await a.tie(nb));
  say('two at once, other order:', (await Promise.all([a.carry(G2, W), a.carry([G2[1], G2[0]], W)])).join(' / '));
  say('credit group', await a.carry(G3, W)); say('rest', await a.carry([[I, st.open],[P, st.loose],[I, st.paid]], W)); say('rest', await a.carry([[I, st.open],[P, st.loose],[B, st.bill],[O, st.opay]], W));
  say('usd without rates', await a.carry([[I, st.usd]], W)); say('voided', await a.carry([[I, st.voided]], W));
  say('NB', await a.tie(nb), '|', await a.tie(nb, 'supplier'), await w.books(nb));
  say('new credit on old', (await k.use('custom_berth_credit_use', st.newc, C, [[st.open, '20']])).r, 'old money on new invoice', (await k.use('custom_payment_use', st.loose, P, [[st.newi, '70']])).r, await a.tie(nb));
  // void after its day was closed
  await w.closeThrough('2026-11-30', nb); say('void of an entered bill, October closed:', await k.voidIt(B, st.bill)); await w.closeThrough(null, nb); say('and open:', await k.voidIt(B, st.bill), await a.tie(nb, 'supplier'));
  // dated inside the books
  const c2 = await k.company('IN1'); const late = (await k.paper(c2, I, st.who, 'late', '10', '2026-11-20')).id; await w.openBooks(c2, '2026-11-01'); const eq = randomUUID(); w.accounts.set(`${c2} 3900`, eq); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [c2, eq, '3900', 'northstar.ledger:role.opening_balance', 'Opening balances']);
  say('dated inside the books:', await a.carry([[I, late]], W));
  // half a group
  const c3 = await k.company('HALF'); const i3 = (await k.paper(c3, I, st.who, 'i', '100', '2026-10-05')).id, p3 = (await k.paper(c3, P, st.who, 'p', '40', '2026-10-05')).id; await k.use('custom_payment_use', p3, P, [[i3, '40']]);
  await w.openBooks(c3, '2026-11-01'); const e3 = randomUUID(); w.accounts.set(`${c3} 3900`, e3); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [c3, e3, '3900', 'northstar.ledger:role.opening_balance', 'Opening balances']);
  say('half a group, no check yet:', await a.carry([[I, i3]], W), await a.tie(c3)); say('the other half later', await a.carry([[P, p3]], W), await a.tie(c3));
  // a future first day
  const c4 = await k.company('FUT'); const i4 = (await k.paper(c4, I, st.who, 'i', '100', '2026-10-05')).id; await w.openBooks(c4, '2027-02-01'); say('first day still to come: enter', await a.carry([[I, i4]], W)); say('issue today', (await k.paper(c4, I, st.who, 'x', '5', '2026-12-10')).said);
};
```
What it wrote:
```text
NB before papers -1000 account -2000 DIFFER BY 1000 | papers 1000 account 0 DIFFER BY 1000
closed through 31 Oct: enter REFUSED ledger.closedBooks: 2026-10-31
closed through 30 Nov: enter REFUSED ledger.closedBooks: 2026-11-30
stopped after two of three: REFUSED cut papers -1000 account -2000 DIFFER BY 1000
two at once: ok / REFUSED openItemCarryIn.alreadyCarried papers -1000 account -7000 DIFFER BY 6000
two at once, other order: ok / REFUSED deadlock detected
credit group ok
rest REFUSED openItemCarryIn.alreadyCarried
rest ok
usd without rates REFUSED ledger.currencyNotSetUp: CAD, USD
voided REFUSED openItemPost.recordChanged
NB papers -1000 account -1000 EQUAL | papers 1000 account 1000 EQUAL {"1010":"10000","1100":"-1000","2000":"1000","3900":"-2000","4000":"-8000"}
new credit on old ok old money on new invoice ok papers -1000 account -1000 EQUAL
void of an entered bill, October closed: THROWN <- P0001 ledger.closedBooks: 2026-11-30 ""
and open: ok papers 9000 account 9000 EQUAL
IN1 ok
dated inside the books: REFUSED openItemCarryIn.dateNotBeforeStart
HALF ok
half a group, no check yet: ok papers 6000 account 10000 DIFFER BY -4000
the other half later ok papers 6000 account 6000 EQUAL
FUT ok
first day still to come: enter REFUSED openItemCarryIn.cutoverNotReached: 2027-01-31
issue today ISSUE  <- ledger.beforeBooksStart
```
## `5.mts`
```ts
import { randomUUID } from 'node:crypto';
import { mk } from './lib2.mts'; import { carryLib } from './adopt.mts';
const I='custom_mooring_invoice',P='custom_mooring_payment',C='custom_berth_credit';
export default async (w: any, say: any, NS: string) => {
  const st = (globalThis as any).st; const k = mk(w, NS, say); const a = carryLib(w, NS); const W = 'trial_carry_whole';
  const start = async (co: string, day = '2026-11-01') => { await w.openBooks(co, day); const eq = randomUUID(); w.accounts.set(`${co} 3900`, eq); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [co, eq, '3900', 'northstar.ledger:role.opening_balance', 'Opening balances']); };
  // cash basis after a full payment
  for (const fn of ['open_item_carry_in', W] as const) { const co = await k.company('C' + fn.length); const i = (await k.paper(co, I, st.who, 'i', '100', '2026-10-05')).id, p = (await k.paper(co, P, st.who, 'p', '40', '2026-10-06')).id; await k.use('custom_payment_use', p, P, [[i, '40']]); await start(co);
    await a.carry(fn === W ? [[I, i],[P, p]] : [[I, i]], fn); const n = (await k.paper(co, P, st.who, 'n', '60', '2026-12-10')).id; say((await k.use('custom_payment_use', n, P, [[i, '60']])).r);
    try { say(fn, 'cash basis:', (await w.asOwner("select count(*)::int n from north_star_internal.ledger_cash_steps($1,$2,NULL,'paid','months','2026-11-01','2026-12-31')", [co, w.releaseId]))); } catch (e: any) { say(fn, 'cash basis REFUSED', e.message); }
    try { say(fn, 'settled:', (await w.asOwner('select * from north_star_internal.ledger_cash_settled($1,$2)', [co, w.releaseId])).length); } catch (e: any) { say(fn, 'settled REFUSED', e.message); } }
  // another currency
  const { useOtherCurrencies } = await import('<repository>/test/helpers/other-currency.ts');
  const fx = await k.company('FXC'); const mkp = async (t: string, n: string, x: string) => (await k.paper(fx, t, st.who, n, x, '2026-10-05', 'USD')).id;
  const i1 = await mkp(I, 'i1', '333.33'), i2 = await mkp(I, 'i2', '100'), p1 = await mkp(P, 'p1', '150'); const u = await k.use('custom_payment_use', p1, P, [[i1, '111.11']]); say('fx use', u.r);
  await start(fx); await useOtherCurrencies(w.pool, fx, { USD: [['2026-10-31', '1.3527'], ['2026-12-10', '1.40']] });
  const fxBooks = () => w.asOwner(`select a.account_code c, l.currency_code u, sum(case l.side when 'D' then l.amount else -l.amount end)::int n, sum(case l.side when 'D' then l.home_amount else -l.home_amount end)::int h from platform.ledger_lines l join platform.ledger_accounts a on (a.company_id,a.account_id)=(l.company_id,l.account_id) where l.company_id=$1 group by 1,2 order by 1`, [fx]);
  say('fx enter whole, old use standing:', await a.carry([[I, i1],[P, p1]], W), await fxBooks());
  const np = (await k.paper(fx, P, st.who, 'np', '50', '2026-12-10', 'USD')).id; say('new usd money on it:', (await k.use('custom_payment_use', np, P, [[i1, '10']])).r); say('take the old use off:', await k.unuse('custom_payment_use', p1, P, u.ids));
  const p2 = await mkp(P, 'x', '1'); // refused: dated before the start
  const fx2 = await k.company('FXD'); const mk2 = async (t: string, n: string, x: string) => (await k.paper(fx2, t, st.who, n, x, '2026-10-05', 'USD')).id; const j = await mk2(I, 'j', '333.33'), q = await mk2(P, 'q', '150'); const v = await k.use('custom_payment_use', q, P, [[j, '111.11']]); await start(fx2); await useOtherCurrencies(w.pool, fx2, { USD: [['2026-10-31', '1.3527'], ['2026-12-10', '1.40']] });
  say('fx: off, enter, on again:', await k.unuse('custom_payment_use', q, P, v.ids), await a.carry([[I, j],[P, q]], W), (await k.use('custom_payment_use', q, P, [[j, '111.11']])).r);
  say(await w.asOwner('select amount::int,source_home::int,target_home::int,result_account_id is not null r from platform.open_item_settlements where company_id=$1', [fx2]));
};
```
What it wrote:
```text
C18 ok
ok
open_item_carry_in cash basis REFUSED ledger.unavailable
open_item_carry_in settled: 2
C17 ok
ok
trial_carry_whole cash basis REFUSED ledger.unavailable
trial_carry_whole settled: 2
FXC ok
fx use ok
fx enter whole, old use standing: ok [{"c":"1100","u":"USD","n":18333,"h":24800},{"c":"3900","u":"USD","n":-18333,"h":-24800}]
new usd money on it: THROWN <- SEMANTIC_OPERATION_INPUT_INVALID openItem.sourceNotOpen ""
take the old use off: THROWN <- P0001 ledger.settlementMissing ""
FXD ok
fx: off, enter, on again: ok ok ok
[{"amount":11111,"source_home":15029,"target_home":15030,"r":true}]
```
## `6.mts`
```ts
import { randomUUID } from 'node:crypto';
import { mk } from './lib2.mts'; import { carryLib } from './adopt.mts';
const I='custom_mooring_invoice',P='custom_mooring_payment';
export default async (w: any, say: any, NS: string) => {
  const st = (globalThis as any).st; const k = mk(w, NS, say); const a = carryLib(w, NS); const W = 'trial_carry_whole';
  const start = async (co: string, day = '2026-11-01') => { await w.openBooks(co, day); const eq = randomUUID(); w.accounts.set(`${co} 3900`, eq); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [co, eq, '3900', 'northstar.ledger:role.opening_balance', 'Opening balances']); };
  // a typed opening journal, the real plan
  const D = `${NS}:field.bookkeeping_draft_`;
  const plan = async (co: string, lines: [string, string, string][]) => { const id = await w.journal('2026-10-31', 'Opening ' + randomUUID().slice(0, 4), lines, co);
    const t = w.table(`${NS}:entity.bookkeeping_draft`); await w.pool.query(`UPDATE ${t.name} SET ${t.column(D + 'kind')}='${NS}:option.bookkeeping_draft_kind_opening' WHERE record_id=$1`, [id]);
    say('ready', await k.inv('bookkeeping_draft_ready', { recordId: id, expectedRevision: await k.rev('bookkeeping_draft', id) }));
    const p = (await w.asOwner(`SELECT north_star_internal.ledger_opening_plan($1,'${NS}:operation.bookkeeping_draft_post',$2,$3) p`, [w.releaseId, co, id]))[0].p; return { id, p }; };
  const book = async (co: string, x: any) => w.asOwner("SELECT north_star_internal.ledger_write_entry($1,$2,'opening',$3,'CAD',$4,$5,NULL)", [w.releaseId, co, JSON.stringify({ civil: '2026-10-31' }), JSON.stringify(x.p.legs), { operationReceiptId: randomUUID(), entryOrdinal: 1, sourceTypeId: `${NS}:entity.bookkeeping_draft`, recordId: x.id, sourceHeaderRevision: 1, reasonCode: 'opening.balances' }]);
  for (const first of ['papers', 'journal']) { const co = await k.company('J' + first[0]); const i = (await k.paper(co, I, st.who, 'i', '100', '2026-10-05')).id; await start(co);
    const enter = async () => say('papers enter:', await a.carry([[I, i]], W), await a.tie(co));
    if (first === 'papers') { await enter(); const wrong = await plan(co, [['1010','D','500'],['1100','D','120'],['3000','C','620']]); say('journal that says 120 owed:', wrong.p.refusal, wrong.p.compared);
      const x = await plan(co, [['1010','D','500'],['1100','D','100'],['3000','C','600']]); say('journal that says 100:', x.p.refusal, x.p.rest); await book(co, x); say(await w.books(co)); }
    else { const y = await plan(co, [['1010','D','500'],['1100','D','100'],['3000','C','600']]); say('journal with 100 owed, no papers in:', y.p.refusal, y.p.compared);
      const x = await plan(co, [['1010','D','500'],['3000','C','500']]); say('journal without it:', x.p.refusal); await book(co, x); await enter(); say(await w.books(co));
      // the same debt typed under another account
      const c2 = await k.company('Jx'); const i2 = (await k.paper(c2, I, st.who, 'i', '100', '2026-10-05')).id; await start(c2); const other = randomUUID(); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [c2, other, '1300', 'northstar.ledger:role.other_receivable', 'Owed by customers']).catch((e: any) => say(e.message));
      const z = await plan(c2, [['3900','D','100'],['3000','C','100']]); say('typed on a plain account:', z.p.refusal); await book(c2, z); say(await a.carry([[I, i2]], W), await w.books(c2)); } }
  // a thousand papers
  const co = await k.company('MANY'); const one = (await k.paper(co, I, st.who, 'one', '12.34', '2026-10-05')).id;
  const t = w.table(`${NS}:entity.${I}`); const num = t.column(`${NS}:field.${I}_number`).replaceAll('"', '');
  const c = await w.pool.connect(); await c.query('BEGIN'); await c.query("SET LOCAL session_replication_role='replica'");
  await c.query(`INSERT INTO ${t.name} SELECT (jsonb_populate_record(h, jsonb_build_object('record_id', gen_random_uuid(), '${num}', 'ZZ-' || n))).* FROM ${t.name} h, generate_series(1, 999) n WHERE h.record_id=$1`.replace('INSERT INTO', 'INSERT INTO'), [one]).catch((e: any) => say('clone', e.message));
  await c.query('CREATE TEMP TABLE m ON COMMIT DROP AS SELECT record_id, gen_random_uuid() g FROM ' + t.name + ' WHERE legal_entity_id=$1 AND record_id<>$2', [co, one]);
  await c.query(`INSERT INTO platform.open_item_approval_grants SELECT (jsonb_populate_record(gr, jsonb_build_object('grant_id', m.g, 'request_key', gen_random_uuid(), 'invocation_id', gen_random_uuid()))).* FROM platform.open_item_approval_grants gr JOIN platform.open_item_post_dispositions d ON d.grant_id=gr.grant_id AND d.record_id=$1, m`, [one]);
  await c.query(`INSERT INTO platform.open_item_post_dispositions SELECT (jsonb_populate_record(d, jsonb_build_object('grant_id', m.g, 'record_id', m.record_id))).* FROM platform.open_item_post_dispositions d, m WHERE d.record_id=$1`, [one]);
  await c.query('COMMIT').catch((e: any) => say('commit', e.message)); c.release();
  await start(co); const ids = (await w.pool.query(`SELECT record_id FROM ${t.name} WHERE legal_entity_id=$1 ORDER BY 1`, [co])).rows.map((r: any) => [I, r.record_id]);
  say('papers', ids.length, await a.tie(co));
  await w.pool.query(`UPDATE ${t.name} SET ${t.column(`${NS}:field.${I}_document_date`)}='2026-11-09' WHERE record_id=$1`, [ids[700][1]]).catch((e: any) => say('bad', e.message));
  let s = Date.now(); say('one bad among them:', await a.carry(ids, W), Date.now() - s, 'ms', await a.tie(co));
  await w.pool.query(`UPDATE ${t.name} SET ${t.column(`${NS}:field.${I}_document_date`)}='2026-10-05' WHERE record_id=$1`, [ids[700][1]]);
  s = Date.now(); say('a hundred:', await a.carry(ids.slice(0, 100), W), Date.now() - s, 'ms'); s = Date.now(); say('nine hundred:', await a.carry(ids.slice(100), W), Date.now() - s, 'ms', await a.tie(co));
};
```
What it wrote:
```text
Jp ok
papers enter: ok papers 10000 account 10000 EQUAL
ready ok
journal that says 120 owed: differs [{"here":"100.00","given":true,"label":"Accounts receivable","holder":"papers","listed":"120.00","account":"1100","differs":"20.00"}]
ready ok
journal that says 100: null {"amount":"100.00","account":"3900 Opening balances"}
{"1010":"50000","1100":"10000","3000":"-60000","3900":"0"}
Jj ok
ready ok
journal with 100 owed, no papers in: differs [{"here":"0.00","given":true,"label":"Accounts receivable","holder":"papers","listed":"100.00","account":"1100","differs":"100.00"}]
ready ok
journal without it: null
papers enter: ok papers 10000 account 10000 EQUAL
{"1010":"50000","1100":"10000","3000":"-50000","3900":"-10000"}
Jx ok
insert or update on table "ledger_accounts" violates foreign key constraint "ledger_accounts_kind_role_id_fkey"
ready ok
typed on a plain account: null
ok {"1100":"10000","3000":"-10000","3900":"0"}
MANY ok
clone cannot insert a non-DEFAULT value into column "nsm_c_7vxdzuzfj5daysx4etz3esnikcjdw64vzhvouodw2x2fuzx6vglq"

THROWN error: current transaction is aborted, commands ignored until end of transaction block
```
## `7.mts`
```ts
import { randomUUID } from 'node:crypto';
import { mk } from './lib2.mts'; import { carryLib } from './adopt.mts';
const I='custom_mooring_invoice',P='custom_mooring_payment';
export default async (w: any, say: any, NS: string) => {
  const st = (globalThis as any).st; const k = mk(w, NS, say); const a = carryLib(w, NS); const W = 'trial_carry_whole';
  const start = async (co: string, day = '2026-11-01') => { await w.openBooks(co, day); const eq = randomUUID(); w.accounts.set(`${co} 3900`, eq); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [co, eq, '3900', 'northstar.ledger:role.opening_balance', 'Opening balances']); };
  for (const fn of ['open_item_carry_in', W] as const) { const co = await k.company('E' + fn.length); const i = (await k.paper(co, I, st.who, 'i', '100', '2026-10-05')).id, p = (await k.paper(co, P, st.who, 'p', '40', '2026-10-06')).id; await k.use('custom_payment_use', p, P, [[i, '40']]); await start(co);
    await a.carry(fn === W ? [[I, i],[P, p]] : [[I, i]], fn); const n = (await k.paper(co, P, st.who, 'n', '60', '2026-12-10')).id; await k.use('custom_payment_use', n, P, [[i, '60']]);
    const rows = await w.asOwner('select p.record=$3 inv, p.owed::int, p.applied::int, (select sum(s.amount)::int from north_star_internal.ledger_cash_settled($1,$2) s where p.record in (s.source,s.target)) uses, (select sum(s.amount) filter (where s.counts)::int from north_star_internal.ledger_cash_settled($1,$2) s where p.record in (s.source,s.target)) counted from north_star_internal.ledger_cash_papers($1,$2) p', [co, w.releaseId, i]); say(fn, rows); }
  const co = await k.company('MANY2'); const one = (await k.paper(co, I, st.who, 'one', '12.34', '2026-10-05')).id;
  const t = w.table(`${NS}:entity.${I}`); const num = t.column(`${NS}:field.${I}_number`).replaceAll('"', '');
  const cols = async (schema: string, name: string) => (await w.pool.query("SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) c FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' AND attidentity<>'a'", [`${schema}.${name}`])).rows[0].c;
  const mt = await cols('north_star_module', t.name.split('.')[1]), gt = await cols('platform', 'open_item_approval_grants');
  const c = await w.pool.connect(); try { await c.query('BEGIN'); await c.query("SET LOCAL session_replication_role='replica'");
  await c.query('CREATE TEMP TABLE m ON COMMIT DROP AS SELECT gen_random_uuid() record_id, gen_random_uuid() g, n FROM generate_series(1,999) n');
  await c.query(`INSERT INTO ${t.name}(${mt}) SELECT ${mt.split(',').map((x: string) => '(r).' + x).join(',')} FROM (SELECT jsonb_populate_record(h, jsonb_build_object('record_id', m.record_id, '${num}', 'ZZ-' || n)) r FROM ${t.name} h, m WHERE h.record_id=$1) q`, [one]);
  await c.query(`INSERT INTO platform.open_item_approval_grants(${gt}) SELECT ${gt.split(',').map((x: string) => '(r).' + x).join(',')} FROM (SELECT jsonb_populate_record(gr, jsonb_build_object('grant_id', m.g, 'request_key', gen_random_uuid(), 'invocation_id', gen_random_uuid())) r FROM platform.open_item_approval_grants gr JOIN platform.open_item_post_dispositions d ON d.grant_id=gr.grant_id AND d.record_id=$1, m) q`, [one]);
  await c.query(`INSERT INTO platform.open_item_post_dispositions SELECT (jsonb_populate_record(d, jsonb_build_object('grant_id', m.g, 'record_id', m.record_id))).* FROM platform.open_item_post_dispositions d, m WHERE d.record_id=$1`, [one]);
  await c.query('COMMIT'); } catch (e: any) { await c.query('ROLLBACK'); say('clone', e.message); return; } finally { c.release(); }
  await start(co); const ids = (await w.pool.query(`SELECT record_id FROM ${t.name} WHERE legal_entity_id=$1 ORDER BY 1`, [co])).rows.map((r: any) => [I, r.record_id]);
  say('papers', ids.length, await a.tie(co));
  const day = t.column(`${NS}:field.${I}_document_date`); const setDay = (d: string) => w.pool.query(`UPDATE ${t.name} SET ${day}='${d}' WHERE record_id=$1`, [ids[700][1]]).catch((e: any) => say('bad', e.message)); await setDay('2026-11-09');
  let s = Date.now(); say('one bad among them:', await a.carry(ids, W), Date.now() - s, 'ms', await a.tie(co)); await setDay('2026-10-05');
  s = Date.now(); say('a hundred:', await a.carry(ids.slice(0, 100), W), Date.now() - s, 'ms'); s = Date.now(); say('nine hundred:', await a.carry(ids.slice(100), W), Date.now() - s, 'ms', await a.tie(co));
};
```
What it wrote:
```text
E18 ok
open_item_carry_in [{"inv":true,"owed":6000,"applied":10000,"uses":10000,"counted":6000},{"inv":false,"owed":-6000,"applied":6000,"uses":6000,"counted":6000}]
E17 ok
trial_carry_whole [{"inv":true,"owed":10000,"applied":10000,"uses":10000,"counted":6000},{"inv":false,"owed":-4000,"applied":4000,"uses":4000,"counted":null},{"inv":false,"owed":-6000,"applied":6000,"uses":6000,"counted":6000}]
MANY2 ok
papers 1000 papers 1234000 account 0 DIFFER BY 1234000
one bad among them: REFUSED openItemCarryIn.dateNotBeforeStart 62334 ms papers 1234000 account 0 DIFFER BY 1234000
a hundred: ok 1979 ms
nine hundred: ok 62778 ms papers 1234000 account 1234000 EQUAL
```
## `9.mts`
```ts
import { randomUUID } from 'node:crypto';
import { mk } from './lib2.mts'; import { carryLib } from './adopt.mts';
const I='custom_mooring_invoice',P='custom_mooring_payment';
export default async (w: any, say: any, NS: string) => {
  const st = (globalThis as any).st; const k = mk(w, NS, say); const a = carryLib(w, NS); const W = 'trial_carry_whole';
  const start = async (co: string, day = '2026-11-01') => { await w.openBooks(co, day); const eq = randomUUID(); w.accounts.set(`${co} 3900`, eq); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [co, eq, '3900', 'northstar.ledger:role.opening_balance', 'Opening balances']); };
  // the same debt typed on another account beside the papers
  const c2 = await k.company('DBL'); const i2 = (await k.paper(c2, I, st.who, 'i', '100', '2026-10-05')).id; await start(c2); const other = randomUUID(); w.accounts.set(`${c2} 1300`, other); await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [c2, other, '1300', 'northstar.ledger:role.other_current_asset', 'Still to come from customers']);
  await w.asOwner("SELECT north_star_internal.ledger_write_entry($1,$2,'opening',$3,'CAD',$4,$5,NULL)", [w.releaseId, c2, JSON.stringify({ civil: '2026-10-31' }), JSON.stringify([['1300','D'],['3000','C']].map(([x, side]) => ({ accountId: w.accounts.get(`${c2} ${x}`), side, amount: 10000 }))), { operationReceiptId: randomUUID(), entryOrdinal: 1, sourceTypeId: `${NS}:entity.bookkeeping_draft`, recordId: randomUUID(), sourceHeaderRevision: 1, reasonCode: 'opening.balances' }]);
  say('beside a typed 1300 of 100.00:', await a.carry([[I, i2]], W), await a.tie(c2), await w.books(c2));
  // the rule of the group, asked at the commit
  await w.pool.query(`CREATE OR REPLACE FUNCTION platform.trial_group_whole() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $f$
    DECLARE op jsonb; b jsonb; storage jsonb; ent jsonb; src text; tgt text; bad boolean; BEGIN
    IF NEW.reason_code<>'openItem.carryIn' THEN RETURN NULL; END IF;
    storage := north_star_internal.ledger_release_projection((SELECT release_id FROM platform.open_item_approval_grants WHERE grant_id=NEW.grant_id),'northstar.compiler:projection-family.storage-target');
    FOR op IN SELECT o FROM jsonb_array_elements(north_star_internal.ledger_release_projection((SELECT release_id FROM platform.open_item_approval_grants WHERE grant_id=NEW.grant_id),'northstar.compiler:projection-family.operation-catalog')->'operations') o
      WHERE o#>>'{openItem,bindingVersion}' LIKE 'openItem.apply/%' LOOP b := op->'openItem';
      SELECT h INTO ent FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=b#>>'{application,entityId}';
      SELECT r#>>'{relationColumn,physicalName}' INTO src FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=b#>>'{application,sourceRelationId}';
      SELECT r#>>'{relationColumn,physicalName}' INTO tgt FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=b#>>'{application,targetRelationId}';
      IF src IS NULL OR tgt IS NULL THEN RAISE EXCEPTION 'trial.binding %', b->'application'; END IF;
      EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I u WHERE u.tenant_id=$1 AND u.environment_id=$2 AND u.archived_at IS NULL AND $3 IN (u.%I,u.%I) AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_id=CASE WHEN u.%I=$3 THEN u.%I ELSE u.%I END AND d.reason_code IN (''openItem.issue'',''openItem.carryIn'') AND d.entry_id IS NOT NULL))', ent->>'physicalTableName', src, tgt, src, tgt, src) INTO bad USING NEW.tenant_id, NEW.environment_id, NEW.record_id;
      IF bad THEN RAISE EXCEPTION 'openItemCarryIn.usedByOneOutside'; END IF; END LOOP; RETURN NULL; END $f$`);
  await w.pool.query('CREATE CONSTRAINT TRIGGER trial_group AFTER INSERT ON platform.open_item_post_dispositions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION platform.trial_group_whole()');
  const pair = async (code: string) => { const co = await k.company(code); const i = (await k.paper(co, I, st.who, 'i', '100', '2026-10-05')).id, p = (await k.paper(co, P, st.who, 'p', '40', '2026-10-05')).id; await k.use('custom_payment_use', p, P, [[i, '40']]); await start(co); return { co, i, p }; };
  const h = await pair('HA2'); say('half a group:', await a.carry([[I, h.i]], W), '| the other half:', await a.carry([[P, h.p]], W), await a.tie(h.co)); say('whole group:', await a.carry([[I, h.i],[P, h.p]], W), await a.tie(h.co));
  // two presses, both in the order of the ids; and an old use in between
  for (const code of ['TW1','TW2','TW3']) { const x = await pair(code); const g = [[I, x.i],[P, x.p]].sort((l, r) => l[1]! < r[1]! ? -1 : 1) as any; say('two presses in one order:', (await Promise.all([a.carry(g, W), a.carry(g, W)])).join(' / '), await a.tie(x.co)); }
  for (const code of ['RC1','RC2','RC3']) { const x = await pair(code); const p2 = await k.paper(x.co, P, st.who, 'z', '5', '2026-10-05');
    say('second old payment', p2.said.slice(0, 60)); }
  const rc = await k.company('RC4'); const i = (await k.paper(rc, I, st.who, 'i', '100', '2026-10-05')).id, p = (await k.paper(rc, P, st.who, 'p', '40', '2026-10-05')).id; await start(rc);
  say('an old use against the entering of one end, at once:', (await Promise.all([a.carry([[I, i]], W), k.use('custom_payment_use', p, P, [[i, '40']]).then((r: any) => r.r)])).join(' / '), await a.tie(rc));
};
```
What it wrote:
```text
DBL ok
beside a typed 1300 of 100.00: ok papers 10000 account 10000 EQUAL {"1100":"10000","1300":"10000","3000":"-10000","3900":"-10000"}
HA2 ok
half a group: REFUSED openItemCarryIn.usedByOneOutside | the other half: REFUSED openItemCarryIn.usedByOneOutside papers 6000 account 0 DIFFER BY 6000
whole group: ok papers 6000 account 6000 EQUAL
TW1 ok
two presses in one order: ok / REFUSED openItemCarryIn.alreadyCarried papers 6000 account 6000 EQUAL
TW2 ok
two presses in one order: ok / REFUSED openItemCarryIn.alreadyCarried papers 6000 account 6000 EQUAL
TW3 ok
two presses in one order: ok / REFUSED openItemCarryIn.alreadyCarried papers 6000 account 6000 EQUAL
RC1 ok
second old payment ISSUE  <- ledger.beforeBooksStart
RC2 ok
second old payment ISSUE  <- ledger.beforeBooksStart
RC3 ok
second old payment ISSUE  <- ledger.beforeBooksStart
RC4 ok
an old use against the entering of one end, at once: ok / THROWN <- P0001 openItemPost.carryInRequired "" papers 6000 account 10000 DIFFER BY -4000
```
