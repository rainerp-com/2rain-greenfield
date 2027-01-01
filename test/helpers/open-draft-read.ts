/** Equal paper IDs in two companies and across types in one company.
 * Check the same typed reads used by the billing button and stock account. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { OpenItemIssueBinding } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import type { CreditReads } from '../../packages/postgres-provider/src/billing-credited.js';

export async function probeOpenDraftRead(
  client: PoolClient,
  scope: CreditReads['scope'],
  other: string,
  storage: CreditReads['storage'],
  invoice: OpenItemIssueBinding,
  note: OpenItemIssueBinding['item'],
) {
  const {
    draftWords,
    suppliedBills,
    stockBillLines,
    creditedBillLines,
    suppliedNumbers,
    creditNumbers,
  } =
    await import('../../packages/postgres-provider/src/docgen-open-drafts.js');
  const { withModuleRuntimeRole } =
    await import('../../packages/postgres-provider/src/module-runtime-interpreter.js');
  const { tenantId, environmentId, company } = scope;
  const bill = randomUUID(),
    draft = randomUUID(),
    source = randomUUID();
  const own = randomUUID(),
    foreign = randomUUID(),
    elsewhere = randomUUID(),
    different = randomUUID();
  const alt = randomUUID(),
    ambiguous = randomUUID();
  const noteId = randomUUID(),
    sibling = randomUUID(),
    withheld = randomUUID();
  await client.query('SAVEPOINT words_on_paper');
  await client.query(`ALTER TABLE north_star_module.probe_alt_bill ADD COLUMN number text DEFAULT 'ALT';
    GRANT SELECT ON north_star_module.probe_alt_bill,north_star_module.probe_alt_bill_line TO north_star_module_runtime`);
  await client.query(
    `INSERT INTO north_star_module.probe_bill(tenant_id,environment_id,legal_entity_id,record_id,state,number)
     VALUES ($1,$2,$3,$4,'draft','OUR'),($1,$2,$3,$5,'issued','ISSUED')`,
    [tenantId, environmentId, company, draft, bill],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_alt_bill VALUES ($1,$2,$3,$4,NULL)`,
    [tenantId, environmentId, company, bill],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_bill_line VALUES
      ($1,$2,$3,gen_random_uuid(),NULL,$5,11),
      ($1,$2,$4,gen_random_uuid(),NULL,$5,937),
      ($1,$2,$3,gen_random_uuid(),now(),$5,111),
      ($1,$2,$3,$7,NULL,$6,10),
      ($1,$2,$3,$8,NULL,$6,20),
      ($1,$2,$3,$9,NULL,$6,30),
      ($1,$2,$3,$10,NULL,$6,40)`,
    [
      tenantId,
      environmentId,
      company,
      other,
      draft,
      bill,
      own,
      foreign,
      different,
      ambiguous,
    ],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_alt_bill_line VALUES
      ($1,$2,$3,$5,NULL,$4,65), ($1,$2,$3,$6,NULL,$4,85)`,
    [tenantId, environmentId, company, bill, alt, ambiguous],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_credit(tenant_id,environment_id,legal_entity_id,record_id,invoice_id,state,number)
     VALUES ($1,$2,$3,$4,$6,'issued','MAIN'),($1,$2,$3,$5,$7,'issued','SIBLING')`,
    [tenantId, environmentId, company, noteId, sibling, bill, draft],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_alt_credit VALUES
      ($1,$2,$3,$5,NULL,$8,'issued','TWIN'),($1,$2,$4,$6,NULL,$8,'issued','FOREIGN'),
      ($1,$2,$3,$7,NULL,$8,'issued','HIDDEN')`,
    [tenantId, environmentId, company, other, noteId, sibling, withheld, bill],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_credit_line VALUES
      ($1,$2,$3,gen_random_uuid(),NULL,$5,$7,1,0),
      ($1,$2,$4,gen_random_uuid(),NULL,$5,$8,2,0),
      ($1,$2,$3,gen_random_uuid(),NULL,$6,$9,3,0),
      ($1,$2,$3,gen_random_uuid(),NULL,$5,$10,4,0)`,
    [
      tenantId,
      environmentId,
      company,
      other,
      noteId,
      sibling,
      own,
      foreign,
      different,
      alt,
    ],
  );
  const ids = [own, foreign, different, alt, ambiguous];
  await client.query(
    `INSERT INTO platform.open_item_supplied_lines(tenant_id,environment_id,legal_entity_id,item_id,line_id,line_revision,counterparty_id,currency,supplier,supply_key,sources,invocation_id)
     SELECT $1,$2,CASE WHEN id=$3 THEN $4::uuid ELSE $5::uuid END,$6,id,1,$7,'CAD',
       'northstar.docgen:capability.generate',id::text,$8::jsonb,gen_random_uuid()
      FROM unnest($9::uuid[]) l(id)`,
    [
      tenantId,
      environmentId,
      elsewhere,
      other,
      company,
      bill,
      randomUUID(),
      JSON.stringify([{ entityId: 'stock', recordId: source, revision: 1 }]),
      [...ids, elsewhere],
    ],
  );
  await client.query('SET LOCAL SESSION AUTHORIZATION north_star_runtime');
  const alternative = {
    ...invoice,
    item: {
      ...invoice.item,
      entityId: 'alt_bill',
      lines: { ...invoice.item.lines!, entityId: 'alt_bill_line' },
    },
  };
  const invoices = [invoice, alternative];
  const credit = {
    ...invoice,
    item: { ...note, numberFieldId: 'number', states: invoice.item.states },
  };
  const otherCredit = {
    ...credit,
    item: { ...credit.item, entityId: 'alt_credit' },
  };
  const deposited = storage.relations.find(
    (r) => r.sourceEntityId === 'bill_line' && r.relationId === 'bill',
  )!;
  const wrong = {
    ...deposited,
    relationColumn: { ...deposited.relationColumn, physicalName: 'record_id' },
  };
  const namesakes = {
    ...storage,
    relations: [
      { ...wrong, targetEntityId: 'alt_bill' },
      { ...wrong, sourceEntityId: 'alt_bill_line' },
      ...storage.relations,
    ],
  };
  const { LineStockStorage } =
    await import('../../packages/postgres-provider/src/line-stock-guard.js');
  const at = new LineStockStorage(namesakes);
  assert.doesNotThrow(
    () => at.relation(at.entity('bill_line'), 'bill', 'bill'),
    'a parent with the wrong endpoints displaced the actual one',
  );
  const words = await draftWords(client, namesakes, invoice, scope, draft);
  assert.match(
    words,
    /“OUR” of CAD 11\.00$/u,
    'another company or parent link changed the draft total',
  );
  assert.equal(
    await draftWords(
      client,
      storage,
      invoice,
      { ...scope, company: other },
      draft,
    ),
    'another draft',
    'another company’s draft was named',
  );
  await assert.rejects(
    draftWords(
      client,
      { ...storage, relations: [deposited, ...storage.relations] },
      invoice,
      scope,
      draft,
    ),
    /line-stock storage is missing/u,
    'two parent links were treated as one',
  );
  const stock = await stockBillLines(
    client,
    company,
    'stock',
    [source],
    [ambiguous],
  );
  assert.deepEqual(
    stock.map((r) => r.bill).sort(),
    [own, foreign, different, alt].sort(),
    'another company’s supply or an excluded quantity appeared as a whole bill',
  );
  const papers = await withModuleRuntimeRole(client, () =>
    suppliedBills(client, storage, invoices, company, ids),
  );
  const credited = await creditedBillLines(
    client,
    storage,
    [credit],
    scope,
    company,
    papers,
  );
  assert.equal(
    credited.has(own),
    true,
    'the actual credit did not show on its bill',
  );
  assert.equal(
    credited.has(foreign),
    false,
    'a credit line from another company marked the bill',
  );
  assert.equal(
    credited.has(different),
    false,
    'a credit for another invoice marked the bill',
  );
  assert.equal(
    credited.has(alt),
    false,
    'a credit for another invoice type marked the bill',
  );
  const claims = ids.map((id) => ({ id, item: bill }));
  const printed = await suppliedNumbers(
    client,
    storage,
    invoices,
    scope,
    claims,
  );
  assert.equal(
    printed.get(own)?.number,
    'ISSUED',
    'a second bill type replaced the actual number',
  );
  assert.equal(
    printed.get(alt)?.number,
    'ALT',
    'the second invoice lost its own number',
  );
  assert.equal(printed.has(ambiguous), false, 'an ambiguous pair named a bill');
  const limited = await suppliedNumbers(
    client,
    storage,
    invoices,
    scope,
    claims,
    new Set(['bill']),
  );
  assert.equal(limited.has(alt), false, 'a hidden type supplied a number');
  const earlier = await suppliedNumbers(
    client,
    storage,
    invoices,
    scope,
    claims,
    undefined,
    new Set(['bill']),
  );
  assert.deepEqual(
    earlier.get(alt),
    { entityId: 'alt_bill', number: undefined },
    'an earlier type exposed its number or lost its quantity',
  );
  const credits = await creditNumbers(
    client,
    storage,
    [credit, otherCredit],
    scope,
    [noteId, sibling, withheld].map((credit) => ({ credit })),
    [credit],
  );
  assert.equal(
    credits.get(sibling),
    'SIBLING',
    'a note elsewhere hid the local credit',
  );
  assert.equal(
    credits.has(noteId),
    false,
    'an untyped credit ID named a namesake note',
  );
  assert.equal(credits.has(withheld), false, 'a hidden credit was named');
  await client.query('ROLLBACK TO SAVEPOINT words_on_paper');
}
