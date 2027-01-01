/** The two types of line credit and a separate credit all have the same
 * record ID. Read through the runtime login. The synthetic rows never commit. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { OpenItemIssueBinding } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import type { CreditReads } from '../../packages/postgres-provider/src/billing-credited.js';

interface Review {
  tenant: string;
  environment: string;
  owner: string;
  other: string;
  release: string;
  operation: string;
  bill: string;
  credit: string;
  line: string;
}

export async function probeCreditReview(client: PoolClient, p: Review) {
  const {
    creditLinesOn,
    creditsBeforeBooks,
    looseCreditsOn,
    creditsFromButton,
  } = await import('../../packages/postgres-provider/src/billing-credited.js');
  const { standingOf } =
    await import('../../packages/postgres-provider/src/billing-corrected.js');
  const { withModuleRuntimeRole } =
    await import('../../packages/postgres-provider/src/module-runtime-interpreter.js');
  const {
    tenant,
    environment,
    owner,
    other,
    release,
    operation,
    bill,
    credit,
    line,
  } = p;
  const scope = {
    tenantId: tenant,
    environmentId: environment,
    company: owner,
  };
  await client.query('SAVEPOINT credit_words');
  const { note, storage, invoice } = (
    await client.query<{
      note: OpenItemIssueBinding['item'];
      storage: CreditReads['storage'];
      invoice: OpenItemIssueBinding;
    }>(
      `SELECT n.note,n.storage,jsonb_build_object('bindingVersion','openItem.issue/v2','item',n.note#>'{credits,invoice}') AS invoice
 FROM north_star_internal.open_item_note_of($1,$2) n`,
      [release, operation],
    )
  ).rows[0]!;
  const terms = note.credits!;
  const reads = {
    scope,
    storage,
    operations: [
      { openItem: invoice },
      { openItem: { bindingVersion: 'openItem.issue/v2', item: note } },
      {
        openItem: {
          bindingVersion: 'openItem.issue/v2',
          item: terms.creditors[1],
        },
      },
    ],
  };
  const party = randomUUID();
  await client.query(`ALTER TABLE north_star_module.probe_bill ADD COLUMN number text DEFAULT 'B';
 ALTER TABLE north_star_module.probe_credit ADD COLUMN number text DEFAULT 'CN';
 ALTER TABLE north_star_module.probe_alt_credit ADD COLUMN number text DEFAULT 'CN';
 ALTER TABLE north_star_module.probe_plain_credit ADD COLUMN number text DEFAULT 'GC';
 GRANT SELECT ON north_star_module.probe_bill,north_star_module.probe_bill_line,north_star_module.probe_credit,
  north_star_module.probe_credit_line,north_star_module.probe_alt_credit,north_star_module.probe_alt_credit_line,
  north_star_module.probe_plain_credit,north_star_module.probe_first_use,north_star_module.probe_second_use,
  north_star_module.probe_alt_use,north_star_module.probe_credit_use TO north_star_module_runtime`);
  await client.query(
    'UPDATE north_star_module.probe_bill SET party_id=$2 WHERE record_id=$1',
    [bill, party],
  );
  // A line elsewhere names the same credit and bill line. A second local
  // line has a parent that differs from the invoice on the credit.
  const mismatch = randomUUID();
  await client.query(
    'INSERT INTO north_star_module.probe_bill_line VALUES ($1,$2,$3,$4,NULL,gen_random_uuid(),50)',
    [tenant, environment, owner, mismatch],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_alt_credit_line VALUES
 ($1,$2,$3,gen_random_uuid(),NULL,$4,$5,77,0),($1,$2,$6,gen_random_uuid(),NULL,$4,$7,45,0)`,
    [tenant, environment, other, credit, line, owner, mismatch],
  );
  const local = (
    await client.query<{ record_id: string }>(
      'SELECT record_id FROM north_star_module.probe_credit_line WHERE credit_id=$1 AND legal_entity_id=$2',
      [credit, owner],
    )
  ).rows[0]!.record_id;
  // A line of another type has the supplied line ID but another parent.
  const second = randomUUID();
  await client.query(
    "INSERT INTO north_star_module.probe_alt_credit VALUES ($1,$2,$3,$4,NULL,$5,'issued')",
    [tenant, environment, owner, second, bill],
  );
  await client.query(
    'INSERT INTO north_star_module.probe_alt_credit_line VALUES ($1,$2,$3,$4,NULL,$5,$6,2,0)',
    [tenant, environment, owner, local, second, line],
  );
  await client.query(
    `INSERT INTO platform.open_item_supplied_lines(tenant_id,environment_id,legal_entity_id,item_id,line_id,
   line_revision,counterparty_id,currency,supplier,supply_key,sources,invocation_id,consume_once)
   VALUES ($1,$2,$3,$4,$5,1,$6,'CAD','northstar.docgen:capability.generate',$7,$8,gen_random_uuid(),true)`,
    [
      tenant,
      environment,
      owner,
      credit,
      local,
      party,
      local,
      JSON.stringify([{ entityId: 'probe', recordId: bill, revision: 1 }]),
    ],
  );
  const archived = randomUUID();
  await client.query(
    'INSERT INTO north_star_module.probe_plain_credit VALUES ($1,$2,$3,$4,now())',
    [tenant, environment, owner, archived],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_first_use VALUES
       ($1,$2,$3,gen_random_uuid(),NULL,$4,$5,27),
       ($1,$2,$3,gen_random_uuid(),now(),$6,$5,13)`,
    [tenant, environment, owner, archived, bill, credit],
  );
  const { probeOpenDraftRead } = await import('./open-draft-read.js');
  await probeOpenDraftRead(client, scope, other, storage, invoice, note);
  await client.query('SET LOCAL SESSION AUTHORIZATION north_star_runtime');
  const onClient = <T>(run: (c: PoolClient) => Promise<T>) => run(client);
  const before = (record: string) =>
    withModuleRuntimeRole(client, () =>
      creditsBeforeBooks(client, storage, scope, terms, bill, {
        entity: 'credit',
        record,
      }),
    );
  const all = await before(randomUUID());
  const amount = (entity: string, record: string) =>
    all.find((r) => r.entity === entity && r.record === record)?.amount;
  assert.equal(
    amount('credit', credit),
    '60',
    'a namesake replaced the earlier credit',
  );
  assert.equal(
    amount('alt_credit', credit),
    '40',
    'a line of another company or invoice changed the review',
  );
  assert.equal(
    amount('plain_credit', credit),
    '25',
    'two applications did not add up in the review',
  );
  assert.equal(
    all.length,
    4,
    'the review counted a source from another company',
  );
  assert.deepEqual(
    await before(credit),
    all.filter((r) => r.entity !== 'credit'),
    'the review excluded another type with the same ID',
  );
  const notes = await creditLinesOn(client, reads, 'bill', [line, mismatch]);
  assert.deepEqual(
    notes.map((n) => String(n.cents)).sort(),
    ['200', '4000', '6000'],
    'a line with another parent counted towards the bill',
  );
  const parent = storage.relations.find(
    (r) =>
      r.sourceEntityId === note.lines!.entityId &&
      r.relationId === note.lines!.relationId,
  )!;
  const withParent = async (competing: typeof parent) => {
    const found = await creditsFromButton(
      onClient,
      {
        ...reads,
        operations: [reads.operations[1]],
        storage: { ...storage, relations: [competing, parent] },
      },
      notes,
      [{ creditLineId: local, invoiceLineId: line, count: 1, issued: true }],
    );
    return [...found].map((n) => n.entityId);
  };
  const wrongColumn = {
    ...parent,
    relationColumn: { ...parent.relationColumn, physicalName: 'record_id' },
  };
  // First that nothing hides the supplied credit, then that nothing joins
  // it, so that each fault is told by its own sentence.
  const lineLink = { ...wrongColumn, sourceEntityId: 'alt_credit_line' };
  assert.ok(
    (await withParent(lineLink).catch(() => null))?.includes('credit'),
    'a link from another line type hid the supplied credit',
  );
  const mine = await creditsFromButton(onClient, reads, notes, [
    { creditLineId: local, invoiceLineId: line, count: 1, issued: true },
  ]);
  assert.deepEqual(
    [...mine].map((n) => n.entityId),
    ['credit'],
    'a second type borrowed the supplied credit line',
  );
  assert.deepEqual(
    await withParent(lineLink).catch(() => null),
    ['credit'],
    'a link from another line type hid the supplied credit',
  );
  assert.deepEqual(
    await withParent({ ...wrongColumn, targetEntityId: 'alt_credit' }).catch(
      () => null,
    ),
    ['credit'],
    'a link to another header type hid the supplied credit',
  );
  await client.query('SAVEPOINT duplicate_parent');
  await assert.rejects(
    withParent(parent),
    /one matching parent link/u,
    'the supply accepted two identical parent links',
  );
  await client.query('ROLLBACK TO SAVEPOINT duplicate_parent');
  assert.deepEqual(
    await looseCreditsOn(onClient, reads, 'bill', [bill]),
    [{ number: 'GC', cents: '2500' }],
    'the applied credits crossed company or type',
  );
  const standing = await standingOf(
    onClient,
    reads,
    invoice,
    [{ lineId: line }],
    [],
    [party],
    { entityId: 'probe', recordId: bill },
  );
  assert.equal(
    standing.issued,
    '10000',
    'a foreign bill line changed the amount standing',
  );
  assert.equal(
    standing.taxed,
    undefined,
    'a foreign bill line made the local invoice look taxed',
  );
  assert.deepEqual(
    standing.credits.map((c) => c.cents).sort(),
    ['200', '4000', '6000'],
    'equal credit numbers hid separate records',
  );
  // If both typed pairs match the supplied IDs, neither belongs to the
  // button with enough certainty to offer an automatic correction.
  await client.query('RESET SESSION AUTHORIZATION');
  await client.query(
    'UPDATE north_star_module.probe_alt_credit_line SET credit_id=$1 WHERE legal_entity_id=$2 AND record_id=$3',
    [credit, owner, local],
  );
  await client.query('SET LOCAL SESSION AUTHORIZATION north_star_runtime');
  await assert.rejects(
    creditsFromButton(onClient, reads, notes, [
      { creditLineId: local, invoiceLineId: line, count: 1, issued: true },
    ]),
    /Two papers match a supplied line/u,
    'the review used an ambiguous pair of supplied IDs',
  );
  await client.query('ROLLBACK TO SAVEPOINT credit_words');
}
