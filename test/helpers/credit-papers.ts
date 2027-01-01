/** A small released catalog for the direct SQL boundary in taken-claims.
 * Only setup writes past deferred receipt links. All public operations use the
 * application's runtime grants. Admin reads check internal figures. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { amountUses, probeCreditAmounts } from './credit-amounts.js';

export const BILL = 'northstar.app:operation.issue_bill';
const CASH = 'northstar.app:operation.payment';
const CREDIT = 'northstar.app:operation.issue_credit';
const VOID = 'northstar.app:operation.void_credit';

interface Scope {
  tenant: string;
  environment: string;
  principal: string;
  release: string;
}

export async function paperRelease(client: PoolClient, scope: Scope) {
  const bill = {
    entityId: 'bill',
    numberFieldId: 'number',
    states: { open: 'issued', partiallySettled: 'partial', settled: 'settled' },
    stateFieldId: 'state',
    live: ['issued'],
    currencyFieldId: 'currency',
    totalFieldId: 'total',
    documentDateFieldId: 'day',
    counterpartyRelationId: 'party',
    lines: {
      entityId: 'bill_line',
      relationId: 'bill',
      amountFieldId: 'amount',
    },
  };
  const credit = {
    entityId: 'credit',
    lines: {
      entityId: 'credit_line',
      relationId: 'credit',
      amountFieldId: 'amount',
    },
  };
  const creditor = {
    ...credit,
    invoiceRelationId: 'invoice',
    lineRelationId: 'line',
    stateFieldId: 'state',
    numberFieldId: 'number',
    live: ['issued'],
  };
  const otherBill = {
    ...bill,
    entityId: 'alt_bill',
    lines: { ...bill.lines, entityId: 'alt_bill_line' },
  };
  const otherCredit = {
    ...creditor,
    entityId: 'alt_credit',
    lines: { ...credit.lines, entityId: 'alt_credit_line' },
  };
  const item = {
    ...credit,
    states: { draft: 'draft' },
    posting: { documentDateFieldId: 'day' },
    currencyFieldId: 'currency',
    stateFieldId: 'state',
    counterpartyRelationId: 'party',
    credits: {
      ...creditor,
      invoice: bill,
      creditors: [creditor, otherCredit],
      uses: amountUses,
      quantityFieldId: 'quantity',
    },
  };
  const catalog = {
    operations: [
      { operationId: BILL, openItem: { item: bill } },
      { operationId: CASH, openItem: { item: { entityId: 'cash' } } },
      { operationId: CREDIT, openItem: { issue: { item } } },
      { operationId: VOID, openItem: { item } },
      {
        operationId: 'northstar.app:operation.issue_alt_bill',
        openItem: { item: otherBill },
      },
      {
        operationId: 'northstar.app:operation.issue_alt_credit',
        openItem: { item: otherCredit },
      },
    ],
  };
  const storage = {
    entities: [
      'cash',
      'bill',
      'bill_line',
      'credit',
      'credit_line',
      'alt_bill',
      'alt_bill_line',
      'alt_credit',
      'alt_credit_line',
      'plain_credit',
      ...amountUses.map((use) => use.application.entityId),
    ].map((entityId) => ({
      entityId,
      recordIdentity: { column: 'record_id' },
      archive: { archivedAtColumn: 'archived_at' },
      legalEntity: { column: 'legal_entity_id' },
      physicalTableName: 'probe_' + entityId,
      columns: [
        'amount',
        'state',
        'quantity',
        'currency',
        'total',
        'day',
        'number',
      ].map((name) => ({
        canonicalFieldId: name,
        physicalName: name,
      })),
    })),
    relations: [
      ['bill_line', 'bill', 'bill'],
      ['credit', 'invoice', 'bill'],
      ['credit_line', 'credit', 'credit'],
      ['credit_line', 'line', 'bill_line'],
      ['alt_bill_line', 'bill', 'alt_bill'],
      ['alt_credit', 'invoice', 'bill'],
      ['alt_credit_line', 'credit', 'alt_credit'],
      ['alt_credit_line', 'line', 'bill_line'],
      ['bill', 'party', 'party'],
      ['credit', 'party', 'party'],
      ...amountUses.flatMap(({ application, credit }) => [
        [application.entityId, 'credit', credit.entityId],
        [application.entityId, 'invoice', 'bill'],
      ]),
    ].map(([sourceEntityId, relationId, targetEntityId]) => ({
      sourceEntityId,
      relationId,
      targetEntityId,
      ...(sourceEntityId === 'credit_line' &&
        relationId === 'credit' && {
          ownership: 'parentScopedChild',
        }),
      relationColumn: { physicalName: relationId + '_id' },
    })),
  };
  await client.query(`CREATE TABLE north_star_module.probe_bill (
    tenant_id uuid,environment_id uuid,legal_entity_id uuid,record_id uuid,archived_at timestamptz,
    PRIMARY KEY(tenant_id,environment_id,legal_entity_id,record_id));
    CREATE TABLE north_star_module.probe_cash (LIKE north_star_module.probe_bill INCLUDING INDEXES);
    CREATE TABLE north_star_module.probe_bill_line (LIKE north_star_module.probe_bill INCLUDING INDEXES,bill_id uuid,amount numeric);
    CREATE TABLE north_star_module.probe_credit (LIKE north_star_module.probe_bill INCLUDING INDEXES,invoice_id uuid,state text);
    CREATE TABLE north_star_module.probe_credit_line (LIKE north_star_module.probe_bill INCLUDING INDEXES,credit_id uuid,line_id uuid,amount numeric,quantity numeric);
    CREATE TABLE north_star_module.probe_alt_bill (LIKE north_star_module.probe_bill INCLUDING INDEXES);
    CREATE TABLE north_star_module.probe_alt_bill_line (LIKE north_star_module.probe_bill_line INCLUDING INDEXES);
    CREATE TABLE north_star_module.probe_alt_credit (LIKE north_star_module.probe_credit INCLUDING INDEXES);
    CREATE TABLE north_star_module.probe_alt_credit_line (LIKE north_star_module.probe_credit_line INCLUDING INDEXES);
    CREATE TABLE north_star_module.probe_plain_credit (LIKE north_star_module.probe_bill INCLUDING INDEXES);
    CREATE TABLE north_star_module.probe_first_use (LIKE north_star_module.probe_bill INCLUDING INDEXES,credit_id uuid,invoice_id uuid,amount numeric);
    CREATE TABLE north_star_module.probe_second_use (LIKE north_star_module.probe_first_use INCLUDING INDEXES);
    CREATE TABLE north_star_module.probe_credit_use (LIKE north_star_module.probe_first_use INCLUDING INDEXES);
    CREATE TABLE north_star_module.probe_alt_use (LIKE north_star_module.probe_first_use INCLUDING INDEXES);
    ALTER TABLE north_star_module.probe_bill ADD COLUMN state text DEFAULT 'issued', ADD COLUMN total numeric DEFAULT 100,
      ADD COLUMN currency text DEFAULT 'CAD', ADD COLUMN day date DEFAULT '2026-01-05', ADD COLUMN party_id uuid;
    ALTER TABLE north_star_module.probe_credit ADD COLUMN currency text DEFAULT 'CAD',
      ADD COLUMN day date DEFAULT '2026-01-05', ADD COLUMN party_id uuid`);
  for (const [family, document] of [
    ['operation-catalog', catalog],
    ['storage-target', storage],
  ] as const) {
    const { tenant, environment, release } = scope;
    const bound = [
      tenant,
      environment,
      release,
      'northstar.compiler:projection-family.' + family,
      JSON.stringify(document),
    ];
    await client.query(
      `WITH bytes AS (SELECT convert_to($5,'UTF8') AS body), blob AS (
     INSERT INTO platform.release_artifact_blobs(content_hash,artifact_kind,domain_tag,media_type,canonical_bytes,byte_length)
       SELECT encode(sha256(body),'hex'),'projectionChunk',$4,'application/vnd.northstar.canonical+json',body,octet_length(body) FROM bytes
       RETURNING content_hash), link AS (
     INSERT INTO platform.tenant_release_projection_links(tenant_id,environment_id,release_id,projection_instance_id,projection_family_id,projection_manifest_hash)
       SELECT $1,$2,$3,$4,$4,content_hash FROM blob)
     INSERT INTO platform.tenant_release_chunk_links(tenant_id,environment_id,release_id,projection_instance_id,chunk_id,chunk_hash)
       SELECT $1,$2,$3,$4,'one',content_hash FROM blob`,
      bound,
    );
  }
}

export async function paperGrant(
  client: PoolClient,
  scope: Scope,
  operation: string,
  item: string,
  issue: boolean,
  due?: string,
) {
  const grant = randomUUID();
  const { tenant, environment, principal, release } = scope;
  await client.query(
    `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,
       human_id,release_id,fence,operation_id,request_key,input,channel,consumed_at,invocation_id,consumed_xact)
     VALUES ($1,$2,$3,$4,$5,$5,$6,1,$7,$8,$9,'UI',now(),$8,pg_current_xact_id())`,
    [
      tenant,
      environment,
      grant,
      'northstar.openitem:capability.open_item_' + (issue ? 'issue' : 'void'),
      principal,
      release,
      operation,
      randomUUID(),
      JSON.stringify({
        recordId: item,
        ...(due && { arguments: { again: 'bill', dueLines: [due] } }),
      }),
    ],
  );
  return grant;
}

export async function probeCreditCompany(
  client: PoolClient,
  scope: Scope,
  owner: string,
  other: string,
  slip: string,
  returnHalf: () => Promise<unknown>,
) {
  const { tenant, environment, release, principal } = scope;
  const bill = randomUUID(),
    credit = randomUUID(),
    line = randomUUID(),
    foreignLine = randomUUID(),
    origin = randomUUID();
  const later = randomUUID(),
    replacement = randomUUID(),
    foreignReplacement = randomUUID();
  const ownCreditLine = randomUUID(),
    otherCreditLine = randomUUID();
  const asRuntime = async <T>(run: () => Promise<T>) => {
    await client.query('SET LOCAL ROLE north_star_runtime');
    const result = await run();
    await client.query('RESET ROLE');
    return result;
  };
  // A twin credit from another company also names this line ID. Its earlier
  // amount would complete this credit too soon. Its own line names another bill line.
  await client.query(
    `INSERT INTO north_star_module.probe_bill VALUES
    ($1,$2,$3,$5,NULL),($1,$2,$4,$5,now())`,
    [tenant, environment, owner, other, bill],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_bill_line VALUES
    ($1,$2,$3,$6,NULL,$5,100),($1,$2,$4,$7,NULL,$5,100),($1,$2,$4,$6,NULL,$5,5)`,
    [tenant, environment, owner, other, bill, line, foreignLine],
  );
  const earlier = randomUUID();
  await client.query(
    `INSERT INTO north_star_module.probe_credit VALUES
    ($1,$2,$3,$5,NULL,$6,'draft'),($1,$2,$4,$5,now(),$6,'issued'),($1,$2,$4,$7,NULL,$6,'issued')`,
    [tenant, environment, owner, other, credit, bill, earlier],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_credit_line VALUES
    ($1,$2,$3,$8,NULL,$5,$6,60,1),($1,$2,$4,$9,NULL,$5,$7,100,1),($1,$2,$4,gen_random_uuid(),NULL,$10,$6,40,1)`,
    [
      tenant,
      environment,
      owner,
      other,
      credit,
      line,
      foreignLine,
      ownCreditLine,
      otherCreditLine,
      earlier,
    ],
  );
  const supply = (
    held: string,
    id: string,
    paper: string,
    claim: boolean,
    slipId = slip,
  ) =>
    client.query(
      `INSERT INTO platform.open_item_supplied_lines(tenant_id,environment_id,legal_entity_id,item_id,
      line_id,line_revision,counterparty_id,currency,supplier,supply_key,sources,invocation_id,consume_once,
      quantity_line_id,origin_line_id,quantity,amount_minor)
      VALUES ($1,$2,$3,$4,$5,1,$6,'CAD','northstar.docgen:capability.generate',$7,$8,gen_random_uuid(),true,$9,$10,$11,$12)`,
      [
        tenant,
        environment,
        held,
        paper,
        id,
        principal,
        id,
        JSON.stringify([{ entityId: 'probe', recordId: origin, revision: 1 }]),
        ...(claim ? [slipId, origin, 1, 10000] : [null, null, null, null]),
      ],
    );
  await supply(owner, line, bill, true);
  await supply(other, foreignLine, bill, true);
  const issue = await paperGrant(client, scope, BILL, bill, true);
  const mark = (grant: string, paper: string, lines: string[] | null) =>
    asRuntime(() =>
      client.query(
        'SELECT platform.open_item_mark_supplied($1,$2,$3::uuid[])',
        [grant, paper, lines],
      ),
    );
  await client.query('SAVEPOINT same_pair');
  await client.query(
    "INSERT INTO north_star_module.probe_credit VALUES ($1,$2,$3,$4,NULL,$4,'draft')",
    [tenant, environment, owner, bill],
  );
  await client.query(
    'INSERT INTO north_star_module.probe_credit_line VALUES ($1,$2,$3,$4,NULL,$5,$4,100,1)',
    [tenant, environment, owner, line, bill],
  );
  await assert.rejects(
    mark(issue, bill, [line]),
    /openItem.lineSourceChanged/u,
    'an ambiguous paper and line were accepted',
  );
  await client.query('ROLLBACK TO SAVEPOINT same_pair');
  await mark(issue, bill, [line]);
  const state = async (id: string) =>
    (
      await client.query<{ issued: boolean; released: boolean }>(
        'SELECT issued_at IS NOT NULL AS issued,released_at IS NOT NULL AS released FROM platform.open_item_supplied_lines WHERE line_id=$1',
        [id],
      )
    ).rows[0];
  assert.deepEqual(
    await state(foreignLine),
    { issued: false, released: false },
    'issuing a bill issued another company’s line',
  );
  await client.query(
    'UPDATE platform.open_item_supplied_lines SET issued_at=clock_timestamp() WHERE line_id=$1',
    [foreignLine],
  );
  // A payment owns no lines, even with this exact company and ID.
  await client.query(
    'INSERT INTO north_star_module.probe_cash VALUES ($1,$2,$3,$4,NULL)',
    [tenant, environment, owner, bill],
  );
  await mark(await paperGrant(client, scope, CASH, bill, true), bill, []);
  await mark(await paperGrant(client, scope, CASH, bill, false), bill, null);
  assert.deepEqual(
    await state(line),
    { issued: true, released: false },
    'a payment void released the namesake invoice',
  );
  const due = () =>
    asRuntime(
      async () =>
        (
          await client.query<{ line_id: string; earlier: string }>(
            'SELECT line_id,earlier::text FROM platform.open_item_credit_due($1,$2,$3,$4)',
            [release, CREDIT, credit, owner],
          )
        ).rows,
    );
  assert.deepEqual(await due(), [], 'another company’s amount freed the bill');

  // Another credit type in this company has the same header ID and a
  // different line ID. It already took back half of the one billed unit.
  const siblingLine = randomUUID();
  await client.query('SAVEPOINT sibling');
  await client.query(
    "INSERT INTO north_star_module.probe_alt_credit VALUES ($1,$2,$3,$4,NULL,$5,'issued')",
    [tenant, environment, owner, credit, bill],
  );
  await client.query(
    'INSERT INTO north_star_module.probe_alt_credit_line VALUES ($1,$2,$3,$4,NULL,$5,$6,40,0.5)',
    [tenant, environment, owner, siblingLine, credit, line],
  );
  await probeCreditAmounts(client, {
    tenant,
    environment,
    release,
    owner,
    other,
    bill,
    credit,
    line,
    operation: CREDIT,
  });
  await client.query(
    `INSERT INTO platform.open_item_credited_claims(tenant_id,environment_id,legal_entity_id,credit_id,
    credit_line_id,line_id,quantity,amount_minor,beside) VALUES ($1,$2,$3,$4,$5,$6,0.5,4000,ARRAY[$6::uuid])`,
    [tenant, environment, owner, credit, siblingLine, line],
  );
  assert.deepEqual(
    await due(),
    [{ line_id: line, earlier: '40' }],
    'the other credit type lost its 40',
  );
  const typedIssue = await paperGrant(
    client,
    scope,
    CREDIT,
    credit,
    true,
    line,
  );
  await client.query('SAVEPOINT too_much');
  await assert.rejects(
    mark(typedIssue, credit, []),
    /openItemPost.creditOverQuantity: 0\.5 1/u,
    'the same unit was credited by two types',
  );
  await client.query('ROLLBACK TO SAVEPOINT too_much');
  await client.query(
    'UPDATE north_star_module.probe_credit_line SET quantity=0.5 WHERE record_id=$1',
    [ownCreditLine],
  );
  await mark(typedIssue, credit, []);
  const otherClaim = await client.query(
    'SELECT 1 FROM platform.open_item_credited_claims WHERE credit_line_id=$1',
    [otherCreditLine],
  );
  assert.equal(
    otherClaim.rowCount,
    0,
    'an issue claimed the other company’s quantity',
  );
  // Verify both prior figures used to rebuild the posting plan after the
  // current claim was inserted. This read is private to the database owner.
  const figures = await client.query<{ qty: string; minor: string }>(
    `SELECT trim_scale(c.earlier)::text AS qty,c.earlier_minor::text AS minor
      FROM north_star_internal.open_item_note_of($1,$2) n
      CROSS JOIN LATERAL north_star_internal.open_item_credit_claims(n.note,n.storage,$3,$4) c`,
    [release, CREDIT, credit, owner],
  );
  assert.deepEqual(
    figures.rows,
    [{ qty: '0.5', minor: '4000' }],
    'posting lost the other type or counted itself',
  );
  await returnHalf();
  await supply(owner, randomUUID(), randomUUID(), true, randomUUID());
  const typedVoid = await paperGrant(client, scope, VOID, credit, false);
  await assert.doesNotReject(
    mark(typedVoid, credit, null),
    'void forgot a half unit already credited by the other type',
  );
  const stillClaimed = await client.query<{ credit_line_id: string }>(
    'SELECT credit_line_id FROM platform.open_item_credited_claims WHERE line_id=$1 AND released_at IS NULL',
    [line],
  );
  assert.deepEqual(
    stillClaimed.rows,
    [{ credit_line_id: siblingLine }],
    'void took away a different credit type',
  );
  await client.query('ROLLBACK TO SAVEPOINT sibling');

  const twinBill = async (paper: string, child: string) => {
    await client.query(
      'INSERT INTO north_star_module.probe_alt_bill VALUES ($1,$2,$3,$4,NULL)',
      [tenant, environment, owner, paper],
    );
    await client.query(
      'INSERT INTO north_star_module.probe_alt_bill_line VALUES ($1,$2,$3,$4,NULL,$5,100)',
      [tenant, environment, owner, child, paper],
    );
  };
  await client.query('SAVEPOINT ambiguous_billed_pair');
  await twinBill(bill, line);
  const ambiguous = await paperGrant(client, scope, CREDIT, credit, true, line);
  await assert.rejects(
    mark(ambiguous, credit, []),
    /openItem.lineSourceChanged/u,
    'a credit claimed an ambiguous bill line',
  );
  await client.query('ROLLBACK TO SAVEPOINT ambiguous_billed_pair');
  await client.query(
    'UPDATE north_star_module.probe_credit_line SET amount=100 WHERE record_id=$1',
    [ownCreditLine],
  );
  assert.deepEqual(
    await due(),
    [{ line_id: line, earlier: '0' }],
    'the question included a different bill',
  );
  const issued = await paperGrant(client, scope, CREDIT, credit, true, line);
  await asRuntime(async () => {
    await client.query(
      'SELECT platform.open_item_credit_coverage($1,$2,$3,$4)',
      [release, CREDIT, credit, owner],
    );
    await client.query('SELECT platform.open_item_credit_origins($1,$2,$3)', [
      release,
      CREDIT,
      credit,
    ]);
  });
  await mark(issued, credit, []);
  const claims = async () =>
    (
      await client.query<{ credit_line_id: string }>(
        'SELECT credit_line_id FROM platform.open_item_credited_claims WHERE credit_id=$1 AND released_at IS NULL',
        [credit],
      )
    ).rows;
  assert.deepEqual(
    await claims(),
    [{ credit_line_id: ownCreditLine }],
    'an issue claimed the other company’s quantity',
  );
  await client.query(
    "UPDATE north_star_module.probe_credit SET state='issued' WHERE record_id=$1",
    [credit],
  );
  await asRuntime(() =>
    client.query('SELECT platform.open_item_credit_free($1,$2)', [
      issued,
      credit,
    ]),
  );
  assert.deepEqual(await state(line), { issued: true, released: true });
  assert.deepEqual(
    await state(foreignLine),
    { issued: true, released: false },
    'a credit released the other company’s bill',
  );

  // The other company has now also finished its credit. Both companies
  // have drafted a replacement on their own work.
  await client.query(
    `UPDATE platform.open_item_supplied_lines SET released_at=clock_timestamp() WHERE line_id=$1`,
    [foreignLine],
  );
  await client.query(
    `INSERT INTO platform.open_item_credited_claims(tenant_id,environment_id,legal_entity_id,credit_id,
    credit_line_id,line_id,quantity,amount_minor,beside) VALUES($1,$2,$3,$4,$5,$6,1,10000,'{}')`,
    [tenant, environment, other, credit, otherCreditLine, foreignLine],
  );
  await client.query(
    `INSERT INTO platform.open_item_freed_lines(tenant_id,environment_id,company_id,credit_id,line_id,item_id,
    credits,beside,recorded_by,recorded_on,own_day,invocation_id)
    VALUES($1,$2,$3,$4,$5,$6,ARRAY[$4::uuid],'{}',$7,current_date,false,gen_random_uuid())`,
    [tenant, environment, other, credit, foreignLine, bill, principal],
  );
  await supply(owner, replacement, later, false);
  await supply(other, foreignReplacement, later, false);
  await client.query(
    `INSERT INTO north_star_module.probe_bill VALUES ($1,$2,$3,$5,NULL),($1,$2,$4,$5,NULL)`,
    [tenant, environment, owner, other, later],
  );
  // A different type still has the owner's draft. An archived twin in
  // this invoice type in the other company cannot make that draft gone.
  await client.query(
    `INSERT INTO north_star_module.probe_bill_line VALUES
    ($1,$2,$3,$4,now(),$5,100),($1,$2,$3,$6,NULL,$5,100)`,
    [tenant, environment, other, replacement, later, foreignReplacement],
  );
  const since = (held: string) =>
    asRuntime(
      async () =>
        (
          await client.query<{ line_id: string; gone: boolean }>(
            'SELECT line_id,gone FROM platform.open_item_credit_billed_since($1,$2,$3,$4)',
            [release, VOID, credit, held],
          )
        ).rows,
    );
  await client.query(
    'UPDATE north_star_module.probe_credit SET archived_at=NULL WHERE record_id=$1',
    [credit],
  );
  await client.query('SAVEPOINT same_owner');
  await assert.rejects(
    asRuntime(() =>
      client.query('SELECT platform.open_item_credit_origins($1,$2,$3)', [
        release,
        VOID,
        credit,
      ]),
    ),
    /openItem.supplyUnbound/u,
    'a lock operation guessed between two live source owners',
  );
  await client.query('ROLLBACK TO SAVEPOINT same_owner');
  assert.deepEqual(
    await since(owner),
    [{ line_id: replacement, gone: false }],
    'a twin draft changed the owner’s answer',
  );
  assert.deepEqual(
    await since(other),
    [{ line_id: foreignReplacement, gone: false }],
    'the other company saw the first company’s draft',
  );
  assert.deepEqual(await since(randomUUID()), []);
  await client.query(
    'UPDATE north_star_module.probe_credit SET archived_at=now() WHERE record_id=$1 AND legal_entity_id=$2',
    [credit, other],
  );
  await client.query(
    'INSERT INTO north_star_module.probe_bill_line VALUES ($1,$2,$3,$4,now(),$5,100)',
    [tenant, environment, owner, replacement, later],
  );
  assert.deepEqual(await since(owner), [{ line_id: replacement, gone: true }]);
  const voided = await paperGrant(client, scope, VOID, credit, false);
  await mark(voided, credit, null);
  assert.deepEqual(
    await claims(),
    [{ credit_line_id: otherCreditLine }],
    'void released the other quantity claim',
  );
  await client.query(
    "UPDATE north_star_module.probe_credit SET state='void' WHERE record_id=$1 AND legal_entity_id=$2",
    [credit, owner],
  );
  const restore = () =>
    asRuntime(
      async () =>
        (
          await client.query<{ n: number }>(
            'SELECT platform.open_item_credit_take_back($1,$2) AS n',
            [voided, credit],
          )
        ).rows,
    );
  // The old type is archived, but the exact same pair is live on a
  // second type. The preview and the write must both leave it alone.
  await client.query('SAVEPOINT live_replacement');
  await twinBill(later, replacement);
  assert.deepEqual(
    await since(owner),
    [{ line_id: replacement, gone: false }],
    'a live replacement of another type disappeared',
  );
  await assert.rejects(
    restore(),
    /openItem.creditVoidBilledAgain/u,
    'a void released a live replacement of another type',
  );
  await client.query('ROLLBACK TO SAVEPOINT live_replacement');
  const restoring = restore();
  await assert.doesNotReject(
    restoring,
    'a foreign free mark stopped the approved restoration',
  );
  assert.deepEqual(
    await restoring,
    [{ n: 1 }],
    'void took back another company’s line',
  );
  assert.deepEqual(await state(replacement), { issued: false, released: true });
  assert.deepEqual(await state(foreignReplacement), {
    issued: false,
    released: false,
  });
  assert.deepEqual(await state(line), { issued: true, released: false });
  assert.deepEqual(await state(foreignLine), { issued: true, released: true });
  const open = (
    await client.query<{ line_id: string }>(
      'SELECT line_id FROM platform.open_item_freed_lines WHERE credit_id=$1 AND taken_back_at IS NULL',
      [credit],
    )
  ).rows;
  assert.deepEqual(open, [{ line_id: foreignLine }]);
  const billVoid = await paperGrant(client, scope, BILL, bill, false);
  // An issued namesake that still stands must also survive the bill void.
  const sibling = randomUUID();
  await supply(other, sibling, bill, false);
  await client.query(
    'UPDATE platform.open_item_supplied_lines SET issued_at=clock_timestamp() WHERE line_id=$1',
    [sibling],
  );
  await mark(billVoid, bill, null);
  assert.deepEqual(await state(line), { issued: true, released: true });
  assert.deepEqual(
    await state(sibling),
    { issued: true, released: false },
    'void released another company’s bill',
  );
}
