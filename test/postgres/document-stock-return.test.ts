// postgres-suite: postgres-146 (estimate 70 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier } from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';

test(
  'a confirmed full return mirrors the posted issue',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      true,
      async ({
        f,
        runtime,
        manager,
        createReturn,
        ns,
        scope,
        pool,
        location,
        item,
        cost,
        effective,
        createHeader,
        draft,
        review,
        post,
        table,
        lineTable,
        link,
      }) => {
        type Review = Awaited<ReturnType<typeof review>>;
        const returned = f.fullReturn!;
        const returnOp: string = returned.operation.operationId;
        const refused = {
          code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
          message: 'Unavailable',
          details: {},
        };
        const unposted = await createReturn((await draft('1')).id);
        await t.test('a ready issue cannot supply a full return', async () => {
          await assert.rejects(review(unposted, returnOp), refused);
        });
        const source = await draft('1.25', {
          quantity: '2',
          cost: await createHeader(),
        });
        const issueConfirmation = await review(source.id);
        await post(issueConfirmation);
        await t.test(
          'a return cannot precede the movements it restores',
          async () => {
            const earlier = await createReturn(source.id, effective);
            const signed = await review(earlier, returnOp);
            await assert.rejects(
              post(signed, randomUUID(), signed.grant, returnOp),
              { code: 'INVENTORY_POSTING_STORAGE_REJECTED' },
            );
            const facts = await pool.query(
              'SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
              [earlier],
            );
            assert.equal(facts.rowCount, 0);
          },
        );
        const r1 = await createReturn(source.id),
          r2 = await createReturn(source.id);
        const column = (entity: string, id: string) =>
          escapeIdentifier(
            f.storage.entities
              .find((e) => e.entityId === entity)!
              .columns.find((c) => c.canonicalFieldId === id)!.physicalName,
          );
        await t.test(
          'the issue must still be posted in the stored company',
          async () => {
            const state = column(f.block.header.entity, f.block.state.field);
            const setState = (value: string) =>
              pool.query(
                `UPDATE ${table(f.block.header.entity)} SET ${state}=$1 WHERE record_id=$2`,
                [value, source.id],
              );
            await setState(f.block.state.from);
            try {
              await assert.rejects(
                review(r1, returnOp),
                refused,
                'a non-posted original was returned',
              );
            } finally {
              await setState(f.block.state.to);
            }
          },
        );
        await t.test(
          'the full return reviews stored quantity and attribution after an edit',
          async () => {
            const entity = f.storage.relations.find(
              (r) => r.relationId === f.block.lines.relation,
            )!.sourceEntityId;
            await pool.query(
              `UPDATE ${lineTable} SET ${column(entity, f.block.roles.quantity)}=$1,${link(f.block.roles.costObject)}=$2,revision=revision+1 WHERE record_id=$3`,
              ['9', source.id, source.line],
            );
            // UI-GAPS-1: the review names each cost record by its title
            // (this type's memo), so give each a distinct one to tell them apart.
            const memo = column(
              f.block.header.entity,
              ns + 'field.' + f.name + '_memo',
            );
            for (const id of new Set([
              source.id,
              ...source.rows.map((r) => r.cost),
            ]))
              await pool.query(
                `UPDATE ${table(f.block.header.entity)} SET ${memo}=$1 WHERE record_id=$2`,
                ['Slip ' + id, id],
              );
            const reviewed = await review(r1, returnOp);
            assert.deepEqual(
              reviewed.review.rows.map((r) => [r[2], r[4]]).sort(),
              source.rows.map((r) => [r.quantity, 'Slip ' + r.cost]).sort(),
              'return used edited source operands',
            );
            assert.match(
              reviewed.review.summary,
              new RegExp(
                `^Return all stock from issue Slip ${source.id} effective `,
                'u',
              ),
              'the return names its issue by title, not by id',
            );
          },
        );
        const first = await review(r1, returnOp),
          second = await review(r2, returnOp);
        const executeReturn = (approval: Review, key = randomUUID()) =>
          post(approval, key, approval.grant, returnOp);
        await t.test(
          'a full return requires a separate reviewed grant',
          async () => {
            await assert.rejects(
              post(first, randomUUID(), null, returnOp),
              /confirmation grant/i,
            );
            await assert.rejects(
              post(first, randomUUID(), issueConfirmation.grant, returnOp),
            );
            await runtime.entry.run(manager, async (view) => {
              assert.throws(
                () =>
                  runtime.operationMediation.issueConfirmationGrant(
                    view,
                    returnOp,
                    first.review.input,
                  ),
                { code: 'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED' },
                'unreviewed return grant was minted',
              );
            });
          },
        );
        await t.test(
          'an inaccessible original location withholds the entire return',
          async () => {
            const principal = (
              await pool.query(
                'SELECT principal_id FROM platform.inventory_document_grants WHERE source_record_id=$1 LIMIT 1',
                [source.id],
              )
            ).rows[0].principal_id;
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [scope.t, scope.e, principal],
              );
              const basis = async (company: string) =>
                (
                  await client.query(
                    'SELECT north_star_internal.inventory_return_basis($1,$2,$3,$4) AS basis',
                    [returnOp, company, source.id, r1],
                  )
                ).rows[0].basis;
              assert.equal((await basis(COMPANY)).length, 2);
              assert.equal(
                await basis(randomUUID()),
                null,
                'foreign company saw original movements',
              );
              await client.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3',
                [scope.t, scope.e, ns + 'permission.location_read'],
              );
              assert.equal(
                await basis(COMPANY),
                null,
                'unreadable location exposed the return basis',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
        await t.test(
          'a full return restores the stored quantity with archived masters',
          async () => {
            for (const kind of ['item', 'location', 'line', 'cost'] as const) {
              const archivedSource = await draft('0.75');
              await post(await review(archivedSource.id));
              const returned = await createReturn(archivedSource.id);
              const [masterTable, id] =
                kind === 'line'
                  ? [lineTable, archivedSource.line]
                  : kind === 'cost'
                    ? [table(f.block.header.entity), cost]
                    : [
                        table(ns + 'entity.' + kind),
                        kind === 'item' ? item : location,
                      ];
              await pool.query(
                `UPDATE ${masterTable} SET archived_at=clock_timestamp() WHERE record_id=$1`,
                [id],
              );
              try {
                const result = await review(returned, returnOp)
                  .then((r) => executeReturn(r))
                  .catch(() => null);
                assert.equal(
                  result?.outcome,
                  'succeeded',
                  'archived master prevented the stored return',
                );
                assert.deepEqual(
                  (
                    await pool.query(
                      'SELECT trim_scale(quantity_delta)::text AS quantity,location_id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                      [returned],
                    )
                  ).rows,
                  [{ quantity: '0.75', location_id: location }],
                );
              } finally {
                await pool.query(
                  `UPDATE ${masterTable} SET archived_at=NULL WHERE record_id=$1`,
                  [id],
                );
              }
            }
          },
        );
        await t.test(
          'a whole return is the whole slip: the database refuses a shorter one',
          async () => {
            const whole = await draft('0.75');
            await post(await review(whole.id));
            const back = await createReturn(whole.id);
            await executeReturn(await review(back, returnOp));
            const deps = f.storage.documentStock;
            assert.ok(deps && 'members' in deps);
            const movement = f.storage.entities.find(
              (e) => e.entityId === deps.members.movementEntity,
            )!;
            const quantity = escapeIdentifier(
              movement.factStorage!.fieldColumns.quantityDelta!,
            );
            const client = await pool.connect();
            // Review, movement and fact all say `restored`; only the comparison
            // with the issue can tell that the rest of it is missing.
            const admitted = async (restored: string) => {
              await client.query(
                `UPDATE ${table(movement.entityId)} m SET ${quantity}=$2::numeric FROM platform.inventory_movement_facts x
                  WHERE x.source_record_id=$1 AND m.record_id=x.movement_id`,
                [back, restored],
              );
              return (
                await client.query<{ admitted: boolean }>(
                  `SELECT north_star_internal.inventory_reviewed_movements(
                     jsonb_populate_record(g,jsonb_build_object('reviewed',jsonb_set(g.reviewed,'{lines,0,quantity}',to_jsonb($2::text)))),
                     g.transaction_id,(SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object('quantity_delta',$2::numeric))
                       FROM platform.inventory_movement_facts x WHERE x.transaction_id=g.transaction_id)) AS admitted
                   FROM platform.inventory_document_grants g WHERE g.source_record_id=$1 AND g.consumed_at IS NOT NULL`,
                  [back, restored],
                )
              ).rows[0]!.admitted;
            };
            try {
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role='replica'",
              );
              assert.equal(await admitted('0.75'), true);
              assert.equal(
                await admitted('0.5'),
                false,
                'a whole return of less than the slip was admitted',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
        await t.test(
          'competing full returns and retries restore every movement exactly once',
          async () => {
            const requests = [first, second],
              keys = [randomUUID(), randomUUID()];
            const race = await Promise.allSettled(
              requests.map((r, i) => executeReturn(r, keys[i])),
            );
            const wins = race.flatMap((r, i) =>
              r.status === 'fulfilled' ? [i] : [],
            );
            assert.equal(
              wins.length,
              1,
              'exactly one return document must commit',
            );
            const i = wins[0]!,
              originalResult = race[i]!;
            assert.ok(originalResult.status === 'fulfilled');
            for (const key of [keys[i], randomUUID()])
              assert.deepEqual(
                (await executeReturn(requests[i]!, key)).trust,
                originalResult.value.trust,
              );
            const deps = f.storage.documentStock;
            assert.ok(deps && 'members' in deps);
            const movement = f.storage.entities.find(
              (e) => e.entityId === deps.members.movementEntity,
            )!;
            const movementId = escapeIdentifier(
              movement.factStorage!.fieldColumns.sourceId,
            );
            const quantity = escapeIdentifier(
              movement.factStorage!.fieldColumns.quantityDelta!,
            );
            const physical = await pool.query(
              `SELECT count(*)::int AS n, trim_scale(sum(${quantity}))::text AS net,
                trim_scale(sum(${quantity}) FILTER(WHERE ${quantity}>0))::text AS restored
                FROM ${table(movement.entityId)} WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
                AND ${movementId}::uuid IN (SELECT transaction_id FROM platform.inventory_document_grants
                  WHERE source_record_id=ANY($4::uuid[]) AND consumed_at IS NOT NULL)`,
              [scope.t, scope.e, COMPANY, [source.id, r1, r2]],
            );
            assert.deepEqual(physical.rows, [
              { n: 4, net: '0', restored: '3.25' },
            ]);
            const facts = await pool.query(
              `SELECT r.source_line_id AS line,trim_scale(r.quantity_delta)::text AS qty,r.cost_object_record_id AS cost,
              i.movement_id=r.reversal_of_movement_id AND i.quantity_delta=-r.quantity_delta AND (i.item_id,i.location_id,i.base_unit_id,i.cost_object_entity_id,i.cost_object_record_id)=
                (r.item_id,r.location_id,r.base_unit_id,r.cost_object_entity_id,r.cost_object_record_id) AS mirrored
              FROM platform.inventory_movement_facts r JOIN platform.inventory_movement_facts i ON i.movement_id=r.reversal_of_movement_id
              WHERE r.effect='return' AND i.source_record_id=$1 ORDER BY line`,
              [source.id],
            );
            assert.deepEqual(
              facts.rows,
              source.rows
                .map((r) => ({
                  line: r.id,
                  qty: r.quantity,
                  cost: r.cost,
                  mirrored: true,
                }))
                .sort((a, b) => a.line.localeCompare(b.line)),
            );
            assert.equal(
              (
                await pool.query(
                  "SELECT count(*)::int AS n FROM platform.record_creation_occurrences WHERE action_id=$1 AND kind='transitioned' AND record_id=ANY($2::uuid[])",
                  [returnOp, [r1, r2]],
                )
              ).rows[0].n,
              1,
            );
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await assert.rejects(
                client.query(
                  `INSERT INTO platform.inventory_document_grants
                SELECT (jsonb_populate_record(NULL::platform.inventory_document_grants,to_jsonb(a)||jsonb_build_object(
                'grant_id',gen_random_uuid(),'invocation_id',gen_random_uuid(),'transaction_id',gen_random_uuid(),'source_record_id',gen_random_uuid()))).*
                FROM platform.inventory_document_grants a WHERE operation_id=$1 AND consumed_at IS NOT NULL`,
                  [returnOp],
                ),
                { code: '23505', constraint: 'inventory_full_return_source' },
                'full-return source uniqueness was lost',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
            // A damaged attribution cannot be hidden by a previously successful receipt.
            const damaged = await pool.connect();
            try {
              await damaged.query('BEGIN');
              await damaged.query(
                "SET LOCAL session_replication_role='replica'",
              );
              await damaged.query(
                "UPDATE platform.inventory_movement_facts SET cost_object_record_id=$1 WHERE effect='return' AND source_line_id=$2",
                [source.id, source.line],
              );
              await damaged.query('COMMIT');
            } finally {
              damaged.release();
            }
            for (const key of [keys[i], randomUUID()])
              await assert.rejects(
                executeReturn(requests[i]!, key),
                { code: 'INVENTORY_DOCUMENT_FACT_INCOMPLETE' },
                'a return replay lost its frozen attribution',
              );
          },
        );
        await t.test(
          'the fact table independently refuses a second mirror',
          async () => {
            const {
              rows: [{ columns }],
            } = await pool.query(
              `SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS columns FROM pg_attribute
                WHERE attrelid='platform.inventory_movement_facts'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
            );
            await assert.rejects(
              pool.query(`INSERT INTO platform.inventory_movement_facts (${columns})
                SELECT ${columns} FROM (SELECT (jsonb_populate_record(NULL::platform.inventory_movement_facts,to_jsonb(m)||jsonb_build_object(
                  'movement_id',gen_random_uuid(),'transaction_id',gen_random_uuid()))).*
                FROM platform.inventory_movement_facts m WHERE effect='return' LIMIT 1) another_mirror`),
              { code: 'P0001', message: 'inventory.returnExceedsIssue' },
              'duplicate movement mirror was accepted',
            );
          },
        );
      },
    ),
);
