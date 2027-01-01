/** Directly inspect the same private figures used on issue and by the
 * deferred application check. All changes roll back before the stock proof. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { probeCreditReview } from './credit-review.js';

const use = (entityId: string, source: string) => ({
  application: {
    entityId,
    sourceRelationId: 'credit',
    targetRelationId: 'invoice',
    amountFieldId: 'amount',
  },
  credit: { entityId: source, numberFieldId: 'number' },
});

export const amountUses = [
  use('credit_use', 'credit'),
  use('alt_use', 'alt_credit'),
  use('first_use', 'plain_credit'),
  use('second_use', 'plain_credit'),
];

interface Papers {
  tenant: string;
  environment: string;
  release: string;
  owner: string;
  other: string;
  bill: string;
  credit: string;
  line: string;
  operation: string;
}

type Credit = { entity: string; record: string; amount: string };

export async function probeCreditAmounts(client: PoolClient, p: Papers) {
  const {
    tenant,
    environment,
    release,
    owner,
    other,
    bill,
    credit,
    line,
    operation,
  } = p;
  const args = [release, operation, credit, owner];
  const input = `SELECT jsonb_build_object('item',n.note) AS binding,
    north_star_internal.open_item_post_base_facts(jsonb_build_object('item',n.note),n.storage,$3,$4) AS facts
    FROM north_star_internal.open_item_note_of($1,$2) n`;
  const issue = async () =>
    (
      await client.query<{ prior: Record<string, string>; others: Credit[] }>(
        `SELECT facts#>'{creditedInvoice,prior}' AS prior,
      facts#>'{creditedInvoice,otherCredits}' AS others FROM (${input}) p`,
        args,
      )
    ).rows[0]!;
  const verify = async () =>
    (
      await client.query<{ all_credits: Credit[] }>(
        `SELECT north_star_internal.open_item_invoice_credits(n.note#>'{credits,creditors}',
      n.note#>'{credits,uses}',n.storage,$4,$3,NULL) AS all_credits
     FROM north_star_internal.open_item_note_of($1,$2) n`,
        [release, operation, bill, owner],
      )
    ).rows[0]!.all_credits;
  const refuses = async (reason: RegExp) => {
    await client.query('SAVEPOINT checking_limit');
    await assert.rejects(
      client.query(
        `SELECT north_star_internal.open_item_post_base_plan(binding,$4,$3,facts,'[]') FROM (${input}) p`,
        args,
      ),
      reason,
    );
    await client.query('ROLLBACK TO SAVEPOINT checking_limit');
  };
  const current = { entity: 'credit', record: credit, amount: '60' };
  const sibling = { entity: 'alt_credit', record: credit, amount: '40' };
  const plain = { entity: 'plain_credit', record: credit, amount: '17' };
  await client.query('SAVEPOINT amounts');
  // Both line credits appear live during final verification. Only the
  // actual paper being posted may be excluded from the earlier figures.
  await client.query(
    "UPDATE north_star_module.probe_credit SET state='issued' WHERE record_id=$1 AND legal_entity_id=$2",
    [credit, owner],
  );
  assert.deepEqual(
    (await issue()).prior,
    { [line]: '40' },
    'the other type lost its earlier line amount',
  );
  assert.deepEqual(
    (await issue()).others,
    [sibling],
    'the other type lost its earlier invoice amount',
  );
  await client.query(
    'UPDATE north_star_module.probe_credit_line SET amount=61 WHERE credit_id=$1 AND legal_entity_id=$2',
    [credit, owner],
  );
  await refuses(/openItemPost\.creditOverLine: CAD 60 61/u);
  await client.query(
    'UPDATE north_star_module.probe_credit_line SET amount=60 WHERE credit_id=$1 AND legal_entity_id=$2',
    [credit, owner],
  );

  // The tax key permits one assessment for this type and ID. It may belong
  // to another company. Keep the tax only when it is this issuer's.
  const assess = async (company: string) =>
    client.query(
      `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,
      invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
      VALUES ($1,$2,gen_random_uuid(),$3,'alt_credit',$4,gen_random_uuid(),'output','credit','CAD','2026-01-05','documentDate',2,40,3,43)`,
      [tenant, environment, company, credit],
    );
  await client.query('SAVEPOINT assessment');
  await assess(other);
  assert.deepEqual(
    (await issue()).others,
    [sibling],
    'another company’s tax was counted',
  );
  await client.query('ROLLBACK TO SAVEPOINT assessment');
  await assess(owner);
  assert.deepEqual(
    (await issue()).others,
    [{ ...sibling, amount: '43' }],
    'the issuer’s tax was missing',
  );
  await client.query('ROLLBACK TO SAVEPOINT assessment');

  const row = [tenant, environment, owner, credit, bill];
  await client.query(
    'INSERT INTO north_star_module.probe_credit_use VALUES ($1,$2,$3,gen_random_uuid(),NULL,$4,$5,12)',
    row,
  );
  await client.query(
    'INSERT INTO north_star_module.probe_alt_use VALUES ($1,$2,$3,gen_random_uuid(),NULL,$4,$5,15)',
    row,
  );
  assert.deepEqual(
    (await issue()).others,
    [sibling],
    'an issued credit was counted again as an application',
  );
  assert.deepEqual(
    await verify(),
    [current, sibling],
    'the deferred check repeated an issued credit',
  );

  const foreign = randomUUID();
  await client.query(
    `INSERT INTO north_star_module.probe_plain_credit VALUES
    ($1,$2,$3,$4,NULL),($1,$2,$5,$4,NULL),($1,$2,$5,$6,NULL)`,
    [tenant, environment, owner, credit, other, foreign],
  );
  await client.query(
    `INSERT INTO north_star_module.probe_first_use VALUES
    ($1,$2,$3,gen_random_uuid(),NULL,$4,$5,17),($1,$2,$6,gen_random_uuid(),NULL,$4,$5,99)`,
    [...row, other],
  );
  assert.deepEqual(
    await verify(),
    [current, sibling, plain],
    'the deferred check missed an unrelated credit with the same ID',
  );
  assert.deepEqual(
    (await issue()).others,
    [sibling, plain],
    'the issue missed an unrelated credit with the same ID',
  );
  await refuses(/openItemPost\.creditOverInvoice: CAD 43 60/u);
  await client.query(
    'INSERT INTO north_star_module.probe_first_use VALUES ($1,$2,$3,gen_random_uuid(),NULL,$4,$5,16)',
    [tenant, environment, owner, foreign, bill],
  );
  assert.deepEqual(
    await verify(),
    [current, sibling, plain],
    'a foreign source contributed to the application',
  );

  await client.query(
    'INSERT INTO north_star_module.probe_second_use VALUES ($1,$2,$3,gen_random_uuid(),NULL,$4,$5,8)',
    row,
  );
  assert.deepEqual(
    await verify(),
    [current, sibling, { ...plain, amount: '25' }],
    'the second application of a single source was lost',
  );
  await refuses(/openItemPost\.creditOverInvoice: CAD 35 60/u);
  await probeCreditReview(client, p);
  await client.query(
    'UPDATE north_star_module.probe_first_use SET archived_at=now() WHERE legal_entity_id=$1 AND credit_id=$2',
    [owner, credit],
  );
  assert.deepEqual(
    await verify(),
    [current, sibling, { ...plain, amount: '8' }],
    'undoing the first application changed the wrong amount',
  );
  await client.query(
    'UPDATE north_star_module.probe_second_use SET archived_at=now() WHERE legal_entity_id=$1 AND credit_id=$2',
    [owner, credit],
  );
  assert.deepEqual(
    await verify(),
    [current, sibling],
    'undoing both applications left applied money',
  );
  await client.query(
    "UPDATE north_star_module.probe_alt_credit SET state='void' WHERE record_id=$1 AND legal_entity_id=$2",
    [credit, owner],
  );
  await client.query(
    'UPDATE north_star_module.probe_alt_use SET archived_at=now() WHERE legal_entity_id=$1 AND credit_id=$2',
    [owner, credit],
  );
  assert.deepEqual(
    await verify(),
    [current],
    'voiding one credit changed its namesake',
  );
  assert.deepEqual(
    await issue(),
    { prior: {}, others: [] },
    'a voided credit was still counted',
  );
  await client.query('ROLLBACK TO SAVEPOINT amounts');
}
