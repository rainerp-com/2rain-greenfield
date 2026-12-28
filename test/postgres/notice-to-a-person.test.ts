// postgres-suite: postgres-842 (estimate 220 s)
/**
 * FIND-AND-NOTICE-1: a person is told what the company's own views say, on record
 * types nobody named: in a stage, given to them, past a day. It tells only what
 * this person may read at the moment they look, and never what is true for
 * somebody else.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { NOTICE_SOURCE } from '../../packages/canonical-model/src/notice-source.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import {
  entity,
  field,
  JOB,
  hide,
  MACHINE,
  PRICE,
  relation,
  roleReadsRelease,
  TECHNICIAN,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { readyList } from '../helpers/source-lists.js';

const LIST = `${NS}:surface.custom_notices_list`;
const SCOPE = `${NS}:parameter.`;
const READY = 'A job of yours is done. Have a look.';
const LATE = 'This machine is past its check.';
const LATE_HIDDEN = 'A costly machine of yours.';
const DEAR = 'A dear job of yours.';
const TODAY = { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 };
const mine = (type: string, link: string) => ({
  field: relation(`${type}_${link}`),
  viewer: 'linkedRecord',
});
const view = (type: string, label: string, more: object) => ({
  kind: 'saveListView',
  surface: `${NS}:surface.${type}_list`,
  label,
  columns: [`${NS}:list_column.${type}_list_name`],
  sort: [],
  ...more,
});

test('a person is told', { timeout: 900_000 }, async (t) => {
  const compiledApplication = roleReadsRelease(
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addLink',
          entity: entity(MACHINE),
          label: 'Keeper',
          target: entity('party'),
          required: false,
        },
        {
          kind: 'addField',
          entity: entity(MACHINE),
          field: { label: 'Check by', type: 'date' },
        },
      ],
    },
    view(JOB, 'Done, tell the technician', {
      filters: [
        mine(JOB, 'technician'),
        { field: `${NS}:derived_state_field.machine.${JOB}`, value: 'Done' },
      ],
      tells: READY,
    }),
    view(MACHINE, 'Past its check', {
      filters: [mine(MACHINE, 'keeper')],
      conditions: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'lessThan',
        left: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: field(`${MACHINE}_check_by`),
          select: 'value',
        },
        right: TODAY,
      },
      tells: LATE,
    }),
    view(MACHINE, 'Costly', {
      filters: [mine(MACHINE, 'keeper')],
      conditions: {
        kind: 'required',
        schemaVersion: 'v6',
        operand: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: PRICE,
          select: 'value',
        },
      },
      tells: LATE_HIDDEN,
    }),
    hide(MACHINE, PRICE),
    view(JOB, 'Dear', {
      filters: [mine(JOB, 'technician')],
      conditions: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'greaterThan',
        left: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: field(`${JOB}_value`),
          select: 'value',
        },
        right: {
          kind: 'literal',
          schemaVersion: 'v6',
          scalar: {
            kind: 'decimal',
            value: '1000',
            precision: 38,
            scale: 2,
            currency: null,
            unit: null,
          },
        },
      },
      tells: DEAR,
    }),
    readyList(NOTICE_SOURCE) as never,
  );
  const w = await roleReadsWorldOf('notice-person', compiledApplication);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: compiledApplication as never,
  });
  const get = async (
    surface: string,
    company: string,
    actor: DemoActor,
    more: Record<string, string> = {},
  ) => {
    const parameters = new URLSearchParams({
      surface: `${NS}:surface.${surface}`,
      [`${SCOPE}${surface === 'custom_notices_list' ? JOB : surface.replace(/_list$/u, '')}_list_legal_entity_scope`]:
        company,
      ...more,
    });
    const response = await fetch(`${app.baseUrl}/?${parameters.toString()}`, {
      headers: { cookie: `northstar-demo-actor=${actor}` },
      redirect: 'manual',
    });
    return { status: response.status, body: await response.text() };
  };
  const plain = (html: string) =>
    html
      .replaceAll(/<[^>]+>/gu, ' ')
      .replaceAll(/\s+/gu, ' ')
      .trim();
  /** What one person is told, and what every page says of it. */
  const told = async (
    actor: DemoActor,
    company: string = COMPANY,
    more?: Record<string, string>,
  ) => {
    const { status, body } = await get(
      'custom_notices_list',
      company,
      actor,
      more,
    );
    assert.equal(status, 200, plain(body).slice(0, 600));
    const rows = [
      ...body.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu),
    ].map(([, row]) =>
      [
        ...row!.matchAll(
          /<td data-column-label="[^"]+"[^>]*>([\s\S]*?)<\/td>/gu,
        ),
      ].map(([, cell]) => plain(cell!)),
    );
    return { rows: rows.map(([name, words]) => [name, words]), body };
  };
  const counted = async (
    actor: DemoActor,
    company: string = COMPANY,
    page = `${VISIT}_list`,
  ) => {
    const { body } = await get(page, company, actor);
    return /data-shell-calls="(\d*)"/u.exec(body)?.[1];
  };
  try {
    await w.roleKey(w.ben, TECHNICIAN);
    const ben = w.ben.actor;
    const ana = w.ana.actor;
    const job = await w.made(
      JOB,
      { name: 'Reline the kiln', value: '10' },
      { technician: w.ben.worker },
    );
    await t.test('not before it comes to the stage', async () => {
      assert.deepEqual((await told(ben)).rows, []);
      assert.equal(await counted(ben), '0');
    });
    await t.test('told in the stage, counted on another page', async () => {
      await w.act(w.ana, JOB, 'action_finish', job);
      const { rows, body } = await told(ben);
      assert.deepEqual(rows, [['Reline the kiln', READY]]);
      assert.match(body, new RegExp(`record=${job}`, 'u'));
      assert.equal(await counted(ben), '1');
      assert.deepEqual((await told(ana)).rows, [], 'and nobody else');
      assert.equal(await counted(ana), '0');
    });
    await t.test('gone when it goes back, there when it comes', async () => {
      await w.act(w.ana, JOB, 'action_reopen', job);
      assert.deepEqual((await told(ben)).rows, []);
      await w.act(w.ana, JOB, 'action_finish', job);
      assert.equal((await told(ben)).rows.length, 1);
    });
    await t.test('a day that passed, and one that has not', async () => {
      await w.made(
        MACHINE,
        { name: 'Old press', check_by: '2020-01-01' },
        { keeper: w.ben.worker },
      );
      await w.made(
        MACHINE,
        { name: 'New press', check_by: '2090-01-01' },
        { keeper: w.ben.worker },
      );
      await w.made(MACHINE, { name: 'Nobody’s', check_by: '2020-01-01' });
      const { rows } = await told(ben);
      assert.deepEqual(rows.sort(), [
        ['Old press', LATE],
        ['Reline the kiln', READY],
      ]);
    });
    await t.test('another company is told there alone', async () => {
      const there = await w.made(
        JOB,
        { name: 'Far away', value: '1' },
        { technician: w.ben.worker },
        w.ana,
        w.companyB,
      );
      const read = await w.get(w.ana, JOB, there, w.companyB);
      await w.invokeAs(w.ana, `${JOB}_action_finish`, {
        recordId: there,
        expectedRevision: read!.revision,
      });
      assert.deepEqual((await told(ben, w.companyB)).rows, [
        ['Far away', READY],
      ]);
      assert.equal(await counted(ben, w.companyB), '1');
      const here = await told(ben);
      assert.equal(here.rows.length, 2);
      assert.doesNotMatch(here.body, /Far away/u);
    });
    await t.test('an archived record is told no more', async () => {
      const old = await w.made(
        JOB,
        { name: 'Put away', value: '1' },
        { technician: w.ben.worker },
      );
      await w.act(w.ana, JOB, 'action_finish', old);
      assert.match((await told(ben)).body, /Put away/u);
      await w.act(w.ana, JOB, 'archive', old);
      assert.doesNotMatch((await told(ben)).body, /Put away/u);
    });
    await t.test(
      'the right ends between the notice and reading it',
      async () => {
        await w.made(
          JOB,
          { name: 'Gilding', value: '5000' },
          { technician: w.ben.worker },
        );
        assert.equal(await counted(ben), '3');
        await w.holdsOnly(w.ben, {
          key: TECHNICIAN,
          may: (id) => !id.includes(`permission.${JOB}`),
        });
        const { rows, body } = await told(ben);
        assert.deepEqual(rows, [['Old press', LATE]]);
        assert.doesNotMatch(body, /Gilding|Reline/u);
        assert.match(
          body,
          /data-list-partly/u,
          'only that something is left out',
        );
        assert.equal(await counted(ben), '1');
        await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
        assert.equal(await counted(ben), '3');
      },
    );
    await t.test(
      'by a field that is hidden from a role: not told',
      async () => {
        await w.made(
          MACHINE,
          { name: 'Gold lathe', purchase_price: '9' },
          { keeper: w.ben.worker },
        );
        const { rows, body } = await told(ben);
        assert.ok(!rows.some(([, words]) => words === LATE_HIDDEN));
        assert.doesNotMatch(body, new RegExp(LATE_HIDDEN, 'u'));
        assert.match(body, /data-list-partly/u);
      },
    );
    await t.test('a slip also where a type has no search key', async () => {
      const found = async (search: string) =>
        (
          await w.list(w.ana, MACHINE, { matchMode: 'nearly', search })
        ).records.map((one) => one.values[field(`${MACHINE}_name`)]);
      assert.deepEqual(await found('old prses'), ['Old press']);
      assert.deepEqual(await found('odl prses'), [], 'two slips');
      assert.deepEqual(await found('old prsse x'), []);
    });
    await t.test('500 notices: all counted, a page shown', async () => {
      for (let at = 0; at < 500; at += 10)
        await Promise.all(
          Array.from({ length: 10 }, (_, n) =>
            w.made(
              JOB,
              { name: `Dear ${String(at + n)}`, value: '2000' },
              { technician: w.ana.worker },
            ),
          ),
        );
      const from = performance.now();
      const { rows } = await told(ana);
      const took = Math.round(performance.now() - from);
      assert.equal(rows.length, 50);
      assert.ok(rows.every(([, words]) => words === DEAR));
      const page = performance.now();
      assert.equal(await counted(ana), '500');
      t.diagnostic(
        `500 notices: the list ${String(took)} ms, another page with the count ${String(Math.round(performance.now() - page))} ms`,
      );
    });
  } finally {
    await app.close();
    await w.close();
  }
});
