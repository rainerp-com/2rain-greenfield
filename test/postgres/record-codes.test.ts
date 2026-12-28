// postgres-suite: postgres-833 (estimate 120 s)
/**
 * SCAN-1: codes on records, on PostgreSQL and over the page's own search. The
 * types are made up here (a kettle of one company, a shelf all companies
 * share, a broom without codes): the engine knows no type by name.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { CodedRecord } from '../../packages/runtime/src/record-codes.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  authoredWith,
  baseAuthored,
  NS,
} from '../helpers/change-history-fixture.js';
import {
  withHistoryWorld,
  type Actor,
} from '../helpers/change-history-world.js';
import { said } from '../helpers/file-import-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';

const KETTLE = `${NS}:entity.custom_kettle`;
const SHELF = `${NS}:entity.custom_shelf`;
const BROOM = `${NS}:entity.custom_broom`;
const type = (label: string, companyOwnership: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }],
});
function release() {
  const authored = authoredWith([
    type('Kettle', 'entityOwned'),
    type('Shelf', 'tenantShared'),
    type('Broom', 'entityOwned'),
    { kind: 'declareRecordCodes', entity: KETTLE, codes: 'addAndMake' },
    { kind: 'declareRecordCodes', entity: SHELF, codes: 'add' },
  ]);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

test('a code names one record, for whoever may open it', async (t) => {
  await withHistoryWorld(async (w) => {
    const { app, pool, invoke } = w.f;
    const scope: string = w.f.scope;
    const codes = app.runtime.recordCodes;
    const refused = (reason: string) => (error: unknown) =>
      (error as { reason?: string }).reason === reason;
    const make = async (kind: string, name: string, company = scope) => {
      const recordId = randomUUID();
      const done = await invoke(`custom_${kind}_create`, {
        recordId,
        ...(kind === 'shelf' ? {} : { legalEntityId: company }),
        values: { [`${NS}:field.custom_${kind}_name`]: name },
        relations: {},
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return { entityId: `${NS}:entity.custom_${kind}`, recordId };
    };
    const second = randomUUID();
    const made = await invoke('legal_entity_create', {
      recordId: second,
      relations: {},
      values: {
        [`${NS}:field.legal_entity_name`]: 'Second company',
        [`${NS}:field.legal_entity_code`]: 'SECOND',
        [`${NS}:field.legal_entity_is_default`]: false,
        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      },
    });
    assert.equal(made.outcome, 'succeeded');

    const red = await make('kettle', 'Red kettle');
    const blue = await make('kettle', 'Blue kettle');
    const shelf = await make('shelf', 'Top shelf');
    const add = (
      record: CodedRecord,
      code: string,
      actor: Actor = 'manager',
      company = scope,
    ) => w.as(actor, (view) => codes.add(view, company, record, code));
    const find = async (
      code: string,
      actor: Actor = 'manager',
      company = scope,
    ) =>
      w.as(actor, async (view) => {
        const [one, ...more] = await codes.find(view, company, code);
        assert.deepEqual(more, []);
        return one?.recordId ?? null;
      });
    const listed = (record: CodedRecord, actor: Actor = 'manager') =>
      w.as(
        actor,
        async (view) =>
          (await codes.codesOf(view, scope, record))?.codes ?? null,
      );

    let scan: (code: string) => Promise<Response>;

    await t.test('put on, found in any spelling, and on once', async () => {
      await add(red, ' kt-100 ');
      await add(red, 'KT-100');
      assert.equal((await listed(red))?.length, 1);
      assert.equal(await find('Kt-100'), red.recordId);
      assert.equal(await find('KT100'), null);
      // The bars of a UPC, as two scanners read them.
      await add(shelf, '012345678905');
      assert.equal(await find('0012345678905'), shelf.recordId);
      await assert.rejects(add(blue, 'kt-100'), refused('taken'));
      await assert.rejects(add(blue, 'a b'), refused('tooShort'));
      // The number another record already has: a scan would have to ask.
      await assert.rejects(add(blue, 'second'), refused('numberOf'));
      await assert.rejects(add(blue, 'x'.repeat(121)), refused('tooLong'));
    });

    await t.test('scanned on any page, it opens the record', async () => {
      const get = (path: string) =>
        fetch(app.baseUrl + path, {
          headers: {
            cookie: 'northstar-demo-actor=manager',
            'sec-fetch-site': 'same-origin',
          },
          redirect: 'manual',
        });
      const page = await get(
        `/?${new URLSearchParams({
          surface: `${NS}:surface.custom_broom_list`,
          [`${NS}:parameter.custom_broom_list_legal_entity_scope`]: scope,
        }).toString()}`,
      );
      const start = await page.text();
      assert.equal(page.status, 200, said(start).slice(0, 2_000));
      const form = /<form class="shell-search"[\s\S]*?<\/form>/u.exec(
        start,
      )?.[0];
      assert.ok(form, 'the page has no search');
      const inputs = [
        ...form.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/gu),
      ].map(([, name, value]) => [name!, value!]);
      scan = (code) =>
        get(`/?${new URLSearchParams([...inputs, ['scan', code]]).toString()}`);
      const opened = await scan('kt-100');
      assert.equal(opened.status, 303);
      const at = opened.headers.get('location')!;
      assert.equal(
        new URL(at, app.baseUrl).searchParams.get('record'),
        red.recordId,
      );
      assert.match(said(await (await get(at)).text()), /Red kettle/u);
      const unknown = await scan('NOBODY-HAS-THIS');
      assert.equal(unknown.status, 422);
      assert.match(await unknown.text(), /data-message="SCAN_NO_MATCH"/u);
    });

    await t.test('made here only where the design says so', async () => {
      const code = await w.as('manager', (view) =>
        codes.make(view, scope, blue),
      );
      assert.match(code, /^[0-9A-HJKMNP-TV-Z]{10}$/u);
      assert.equal(await find(code), blue.recordId);
      await assert.rejects(
        w.as('manager', (view) => codes.make(view, scope, shelf)),
        refused('notMadeHere'),
      );
      const broom = await make('broom', 'Old broom');
      assert.equal(broom.entityId, BROOM);
      await assert.rejects(add(broom, 'BR-1'), refused('notFound'));
      assert.equal(await listed(broom), null);
    });

    await t.test('taken off, it is free, and its history stays', async () => {
      const [on] = (await listed(red))!;
      const off = () =>
        w.as('manager', (view) => codes.takeOff(view, scope, red, on!.codeId));
      assert.equal(await off(), true);
      assert.equal(await off(), false);
      assert.equal(await find('KT-100'), null);
      await add(blue, 'KT-100');
      assert.equal(await find('KT-100'), blue.recordId);
      const history = (await listed(red))!;
      assert.equal(history.length, 1);
      assert.ok(history[0]!.removedAt);
    });

    await t.test('each company has codes of its own', async () => {
      const theirs = await make('kettle', 'Their kettle', second);
      await add(theirs, 'KT-100', 'manager', second);
      assert.equal(await find('KT-100', 'manager', second), theirs.recordId);
      assert.equal(await find('KT-100'), blue.recordId);
      // A shared record is compared with shared records only: the answer never
      // tells that some company has the code. There a scan then asks which.
      await add(shelf, 'KT-100');
      const both = await w.as('manager', (view) =>
        codes.find(view, second, 'KT-100'),
      );
      assert.deepEqual(
        both.map((one) => one.recordId).toSorted(),
        [theirs.recordId, shelf.recordId].toSorted(),
      );
      const asked = await scan('KT-100');
      assert.equal(asked.status, 422);
      const which = await asked.text();
      assert.match(which, /data-message="SCAN_SEVERAL"/u);
      assert.match(which, /Blue kettle<\/a>/u);
      assert.match(which, /Top shelf<\/a>/u);
      assert.doesNotMatch(which, /Their kettle/u);
      const [, forAll] = (await listed(shelf))!;
      await w.as('manager', (view) =>
        codes.takeOff(view, scope, shelf, forAll!.codeId),
      );
      assert.equal(
        await find('012345678905', 'manager', second),
        shelf.recordId,
      );
      // Named with the other company, a record is not there.
      await assert.rejects(
        add(theirs, 'KT-200', 'manager', scope),
        refused('notFound'),
      );
    });

    await t.test('a code gives nobody a right', async () => {
      const buyer = await w.rolesFor('buyer');
      await buyer({ company: scope, without: ['custom_kettle_update'] });
      assert.equal(await find('KT-100', 'buyer'), blue.recordId);
      await assert.rejects(add(blue, 'KT-300', 'buyer'), refused('notAllowed'));
      // The database asks for itself, whatever the application says.
      await assert.rejects(
        w.as('buyer', async (view) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            for (const [name, value] of [
              ['north_star.tenant_id', app.runtime.identity.tenantId],
              ['north_star.environment_id', app.runtime.identity.environmentId],
              ['north_star.principal_id', view.principalId],
            ])
              await client.query('SELECT set_config($1,$2,true)', [
                name,
                value,
              ]);
            await client.query(
              'SELECT platform.record_code_add($1,$2,$3,$4,NULL,$5,NULL)',
              [
                `${NS}:permission.custom_kettle_update`,
                KETTLE,
                scope,
                blue.recordId,
                'KT-300',
              ],
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        }),
        /recordCode\.notAllowed/u,
      );
      await buyer({
        company: scope,
        without: ['custom_kettle_update', 'custom_kettle_read'],
      });
      // Hidden and unknown are one answer.
      assert.equal(await find('KT-100', 'buyer'), null);
      assert.equal(await find('NOBODY-HAS-THIS', 'buyer'), null);
      await assert.rejects(listed(blue, 'buyer'), refused('notFound'));
    });
  }, release());
});
