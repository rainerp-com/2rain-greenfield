// READ-WORDS-PLAIN, must 2. Copy to test/postgres/. Red on 8f7ef28ede.
/** Goods of a finish are taken out again while somebody is clocked in on the record
 * made of the piece: who may see its time reads who it is. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { IDS } from '../helpers/finish-world.js';
import { unitsWorld } from '../helpers/made-unit-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { changed, entity } from '../helpers/part-for-record-designs.js';
import { UNIT, unitsDesign } from '../helpers/made-unit-designs.js';
import { saidOf } from '../helpers/page-says.js';
import { timeEntriesChange } from '../../packages/customization/src/time-clock.js';

const design = () => {
  const base = unitsDesign();
  return changed(base, timeEntriesChange(base as never, { entityId: entity(UNIT) }));
};

test(
  'the undo of a finish names who is clocked in on its piece',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'made-unit-undo',
      async ({ connection, pool }) => {
        const w = await unitsWorld('made-unit-undo', connection, pool, design());
        try {
          const cart = await w.byUnit('CART');
          const order = await w.job('Order', cart, '6');
          const made = async (serial: string) => {
            const finish = await w.piece(order, cart, serial);
            await w.putIn(finish);
            const unit = (await w.units()).find(
              (u) => u.live && u.name === serial,
            )!;
            return { finish, unit: unit.id };
          };
          const undo = async (finish: string) => w.undone(finish, '1');
          const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
          const who = await w.world.runtime.entry.run(manager, async (v) => v);
          const scope = [who.tenantId, who.environmentId, who.principalId];
          await pool.query(
            "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,decode(repeat('ab',32),'hex'),'Ana Ruiz','attended','active') ON CONFLICT (tenant_id,environment_id,principal_id) DO UPDATE SET display_name='Ana Ruiz'",
            scope,
          );
          const worker = randomUUID();
          const N = 'northstar.app:';
          await w.world.invoke('party_create', {
            recordId: worker,
            values: { [`${N}field.party_name`]: 'Ana', [`${N}field.party_number`]: 'W-1' },
            relations: {},
          });
          await w.world.invoke('party_role_create', {
            recordId: randomUUID(),
            values: { [`${N}field.party_role_kind`]: `${N}option.worker`, [`${N}field.party_role_status`]: `${N}option.active` },
            relations: { [`${N}relation.party_role_party`]: worker },
          });
          await pool.query(
            'INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by) VALUES($1,$2,$3,$4,$5,$3)',
            [...scope, `${N}entity.party`, worker],
          );
          const { finish, unit } = await made('SN-R');
          const document = await undo(finish);
          const clocked = await w.world.invoke(`${UNIT}_clock_in`, { recordId: unit });
          assert.equal(clocked.outcome, 'succeeded');
          // The same person reads the name where the record itself is archived.
          const direct = await saidOf(w.world.invoke(`${UNIT}_archive`, { recordId: unit, expectedRevision: (await w.world.read(UNIT, unit)).revision }));
          t.diagnostic(direct);
          assert.match(direct, /Ana Ruiz is still clocked in/u);
          const said = await saidOf(w.takeOut(document));
          t.diagnostic(said);
          assert.match(said, /still clocked in on it/u);
          assert.match(said, /Ana Ruiz/u, 'who may see the time of it reads only that somebody is');
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
