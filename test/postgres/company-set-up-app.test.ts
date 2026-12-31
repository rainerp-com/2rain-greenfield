// postgres-suite: postgres-939 (estimate 240 s)
/**
 * COMPANY-2, part 1: a program of the company may ask a person for a new
 * company. The yes is that person's own press, and the company has its stock.
 * By itself a program never makes one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { WORKFLOW_OPEN_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { worldOver } from '../agent/agent-world.js';
import { ids, onHand, openingStock } from '../agent/arrange.js';
import {
  pressedList,
  seatTheOwner,
  takeReadyList,
} from '../helpers/app-lists.js';
import { NS } from '../helpers/program-door-world.js';
import { appRole, withSignedApp } from '../helpers/signed-app-world.js';

const HOUSE = `${NS}entity.legal_entity`;
const right = (name: string) => `${NS}permission.legal_entity_${name}`;
const field = (name: string) => `${NS}field.legal_entity_${name}`;
const LIST = `${NS}surface.custom_asked_by_a_workflow_or_an_app_list`;

test('a program asks a person for a company, and it takes goods in', async () => {
  await withSignedApp([appRole(['zibbet'])], async (signed) => {
    const { app, pool } = signed;
    await signed.member(
      signed.owner,
      await signed.role([
        [right('create'), HOUSE],
        [right('read'), HOUSE],
      ]),
      null,
    );
    await signed.goLive({
      kind: 'saveStaffRole',
      role: {
        roleKey: 'yard-app',
        label: 'Yard app',
        applicationPermissions: [right('create'), right('read')],
        choices: ['app', 'appShared'],
      },
    });
    await takeReadyList(signed, WORKFLOW_OPEN_SOURCE);
    assert.equal(await signed.choose(), 'needsPasskey');
    await signed.sign();
    await seatTheOwner(signed);
    const asked = {
      act: `${NS}operation.legal_entity_create`,
      values: {
        [field('name')]: 'Harbour',
        [field('code')]: 'HARBOUR',
        [field('is_default')]: false,
        [field('status')]: `${NS}option.legal_entity_status_active`,
      },
    };
    const send = async (path: 'do' | 'ask') => {
      await signed.forgetCalls();
      return signed.call(
        signed.connection,
        signed.key,
        { ...asked, key: randomUUID() },
        { path },
      );
    };
    const companies = async () =>
      (
        await pool.query<{ id: string }>(
          'SELECT legal_entity_id::text AS id FROM platform.inventory_posting_configurations',
        )
      ).rows.map(({ id }) => id);
    const before = await companies();
    assert.equal((await send('do')).status, 409);
    const said = await send('ask');
    assert.equal(said.status, 200, JSON.stringify(said.body));
    const review = await pressedList(signed, LIST).review(
      'sayYes',
      (said.body as unknown as { ask: string }).ask,
    );
    assert.match(await review.yes(), /Done: /u, review.says);
    const made = (await companies()).filter((id) => !before.includes(id));
    assert.equal(made.length, 1);
    const there = worldOver(app.runtime, '', '', '', made[0]!);
    const { notebook, calgary } = ids();
    await openingStock(there, notebook, calgary, '10');
    assert.equal(await onHand(there, notebook, calgary), 10);
  });
});
