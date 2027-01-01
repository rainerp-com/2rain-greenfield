// postgres-suite: postgres-895 (estimate 90 s)
/**
 * WORDS-PLAIN-CURE, must 2: goods of a finish are taken out again while somebody
 * is clocked in on the record made of the piece. Who may see the time of that
 * record reads who it is, as where it is archived itself; anybody else reads
 * that somebody is.
 */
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
import { rolesOf } from '../helpers/item-cost-people.js';
import { saidOf } from '../helpers/page-says.js';
import { timeEntriesChange } from '../../packages/customization/src/time-clock.js';

const design = () => {
  const base = unitsDesign();
  return changed(
    base,
    timeEntriesChange(base as never, { entityId: entity(UNIT) }),
  );
};

test(
  'the undo of a finish names who is clocked in on its piece',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'made-unit-clocked',
      async ({ connection, pool }) => {
        const w = await unitsWorld(
          'made-unit-clocked',
          connection,
          pool,
          design(),
        );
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
          const manager = {
            headers: { cookie: 'northstar-demo-actor=manager' },
          };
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
            values: {
              [`${N}field.party_name`]: 'Ana',
              [`${N}field.party_number`]: 'W-1',
            },
            relations: {},
          });
          await w.world.invoke('party_role_create', {
            recordId: randomUUID(),
            values: {
              [`${N}field.party_role_kind`]: `${N}option.worker`,
              [`${N}field.party_role_status`]: `${N}option.active`,
            },
            relations: { [`${N}relation.party_role_party`]: worker },
          });
          await pool.query(
            'INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by) VALUES($1,$2,$3,$4,$5,$3)',
            [...scope, `${N}entity.party`, worker],
          );
          const { finish, unit } = await made('SN-R');
          const document = await undo(finish);
          const clocked = await w.world.invoke(`${UNIT}_clock_in`, {
            recordId: unit,
          });
          assert.equal(clocked.outcome, 'succeeded');
          // The same person reads the name where the record itself is archived.
          const direct = await saidOf(
            w.world.invoke(`${UNIT}_archive`, {
              recordId: unit,
              expectedRevision: (await w.world.read(UNIT, unit)).revision,
            }),
          );
          assert.match(direct, /^Ana Ruiz is still clocked in/u);
          const wayOut =
            'That person clocks out first. If they no longer can, whoever may change the application adds “Correct time” for these records in Customize, and whoever is then named for it ends that clock. Nothing was changed.';
          const said = (who: string) =>
            new RegExp(
              `Equipment “SN-R” was made of this piece, and ${who} is still clocked in on it\\. ${wayOut.replaceAll('.', '\\.')}$`,
              'u',
            );
          assert.match(await saidOf(w.takeOut(document)), said('Ana Ruiz'));
          // The same person without the right to see the time of these records.
          const roles = await rolesOf(pool, w.tenantScope, who.principalId);
          await roles({
            company: null,
            without: [`${UNIT}_time_entries`],
          });
          const unnamed = await saidOf(w.takeOut(document));
          assert.match(unnamed, said('somebody'));
          assert.doesNotMatch(unnamed, /Ana/u);
          await roles({ company: null });
          assert.deepEqual(await w.names(), ['SN-R'], 'a refused undo went');
          // And once the clock has ended the goods go, and the record with them.
          const [running] = (
            await pool.query<{ id: string }>(
              "SELECT entry_id::text AS id FROM platform.time_entry_heads WHERE record_id=$1 AND state='open'",
              [unit],
            )
          ).rows;
          const out = await w.world.invoke(`${UNIT}_clock_out`, {
            recordId: unit,
            arguments: { entryId: running!.id, entryRevision: 1 },
          });
          assert.equal(out.outcome, 'succeeded');
          await w.takeOut(document);
          assert.deepEqual(await w.names(), []);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
