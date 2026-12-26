// postgres-suite: postgres-666 (estimate 240 s)
/**
 * LINK-START-1 on PostgreSQL, through the Customize service: the rule is set,
 * taken off, set again and rolled back. Saved values stay; what says where a
 * value came from stays true while the rule is off, and nobody writes it.
 *
 * Contracts and sites are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CONTRACTS,
  CUSTOMER_FIELD,
  field,
  fromSite,
  LINK_START_TYPES,
  SALESPERSON,
  salesRule,
  SITES,
} from '../helpers/link-start-fixture.js';
import { withProofWorld } from '../helpers/proof-world.js';

const step = (name: string, change: Record<string, unknown>) => ({
  name,
  draft: () => change,
});
const NOTE = fromSite('access_note');
const off = (fieldId: string) => ({
  kind: 'declareStartingValue',
  entity: NOTE.entity,
  fieldId,
  remove: 'yes',
});

test(
  'a rule set, taken off, set again and rolled back',
  { timeout: 900_000 },
  () =>
    withProofWorld(
      'link-start-off',
      [step('A field of the customers', CUSTOMER_FIELD)],
      async (w) => {
        // Customers take a link once a field of their own is live.
        await w.ship([step('Contracts and sites', LINK_START_TYPES)]);
        const site = await w.create(SITES, {
          name: 'Mill',
          access_note: 'Blue gate',
        });
        const contract = (name: string) =>
          w.create(CONTRACTS, { name }, { site });
        const shown = async (id: string) => {
          const { values } = await w.world.read(CONTRACTS, id);
          return ['access_note', 'access_note_comes_from'].map(
            (local) => values[field(`${CONTRACTS}_${local}`)] ?? null,
          );
        };
        const before = await contract('Before');
        await w.ship([
          step('The note starts as the one of the site', NOTE),
          step('And the salesperson', salesRule),
        ]);
        const looked = await contract('Looked up');
        assert.deepEqual(await shown(looked), [
          'Blue gate',
          'Access note of Site',
        ]);
        assert.equal(
          (await w.world.read(CONTRACTS, before)).values[
            field(`${CONTRACTS}_access_note`)
          ] ?? null,
          null,
        );

        await w.ship([
          step('Off', off(NOTE.fieldId)),
          step('And off', off(SALESPERSON)),
        ]);
        // The value stays, and a typed one is told as typed.
        await w.edit(CONTRACTS, looked, { name: 'Still' });
        assert.deepEqual(await shown(looked), [
          'Blue gate',
          'Access note of Site',
        ]);
        await w.edit(CONTRACTS, looked, {
          access_note: 'Mine',
          access_note_comes_from: 'The boss said so',
        });
        assert.deepEqual(await shown(looked), ['Mine', 'Chosen by a person']);
        const plain = await contract('While off');
        assert.deepEqual(await shown(plain), [null, null]);

        await w.ship([step('On again', NOTE)]);
        await w.edit(CONTRACTS, looked, { name: 'On again' });
        assert.deepEqual(await shown(looked), ['Mine', 'Chosen by a person']);
        await w.edit(CONTRACTS, plain, { name: 'Not touched' });
        assert.deepEqual(await shown(plain), [null, null]);
        assert.equal((await shown(await contract('New')))[0], 'Blue gate');

        await w.service.rollback();
        assert.deepEqual(await shown(await contract('Rolled back')), [
          null,
          null,
        ]);
        assert.deepEqual(await shown(looked), ['Mine', 'Chosen by a person']);
      },
    ),
);
