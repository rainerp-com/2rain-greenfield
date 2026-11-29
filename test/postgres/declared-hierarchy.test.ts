// postgres-suite: postgres-38 (estimate 15 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { lowerStorageTargetV1 } from '../../packages/compiler/src/index.js';
import {
  completeAncestorChain,
  graphColumns,
  lockRelationGraphs,
  subtreeMembershipSql,
  writeEdge,
} from '../../packages/postgres-provider/src/acyclic-relation.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  movableRecordModel,
  movableRecordTypes,
} from '../helpers/movable-record-types.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('assemblies and departments execute the same declared move and subtree walk', async () => {
  await withEphemeralPostgres('declared-hierarchies', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      await client.query('BEGIN');
      const scope = { tenantId: randomUUID(), environmentId: randomUUID() };
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [scope.tenantId, scope.environmentId],
      );
      for (const [type, edge, display] of movableRecordTypes) {
        const model = movableRecordModel(type, edge, display);
        const effect = model.operations.find(
          (op) => op.effect.kind === 'moveRelationEffect',
        )!.effect;
        assert.ok(effect.kind === 'moveRelationEffect');
        const storage = lowerStorageTargetV1(model);
        const entity = storage.entities.find(
          (e) => e.entityId === effect.entity.targetId,
        )!;
        const c = graphColumns(storage, entity, effect.relationId);
        const caption = entity.columns.find(
          (f) => f.canonicalFieldId === 'tenant.demo:field.' + display,
        )!.physicalName;
        await client.query(
          `CREATE TABLE ${c.table} (tenant_id uuid,environment_id uuid,${c.id} uuid PRIMARY KEY,${c.edge} uuid,${c.revision} integer,${c.archived} timestamptz,"${caption}" text)`,
        );
        const parent = randomUUID(),
          child = randomUUID();
        await client.query(
          `INSERT INTO ${c.table} (tenant_id,environment_id,${c.id},${c.revision},"${caption}") VALUES ($1,$2,$3,1,'one'),($1,$2,$4,1,'two')`,
          [scope.tenantId, scope.environmentId, parent, child],
        );
        await lockRelationGraphs(client, scope, [effect.relationId]);
        assert.equal(
          await completeAncestorChain(client, c, child, parent),
          true,
        );
        assert.equal(await writeEdge(client, c, child, 1, parent), 1);
        assert.equal(await writeEdge(client, c, child, 1, null), 0);
        assert.equal(
          await completeAncestorChain(client, c, parent, child),
          false,
        );
        const walk = subtreeMembershipSql(c, '$1');
        const result = await client.query<{ total: string }>(
          walk +
            ' SELECT sum(f.amount)::text AS total FROM members JOIN (VALUES ($1::uuid,2),($2::uuid,7)) AS f(node,amount) ON f.node=members.id WHERE (SELECT valid FROM complete)',
          [parent, child],
        );
        assert.equal(result.rows[0]?.total, '9', type + ' subtree total');
      }
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
