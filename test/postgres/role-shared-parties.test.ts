// postgres-suite: postgres-730 (estimate 95 s)
/**
 * ROLE-SHARED-1, tick A: a role of one company adds a customer or supplier and
 * corrects the plain fields of one that no other company uses. Everything else
 * on a shared record stays the owner's.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  field,
  NORA,
  NS,
  PRIYA,
  withRoleSharedWorld,
} from '../helpers/role-shared-world.js';
import { formWith } from '../helpers/page-form.js';
import { pageText } from '../helpers/visible-text.js';

const DENIED = 'SEMANTIC_OPERATION_POLICY_DENIED';
const RIGHTS = [
  'legal_entity_read',
  // Ticked by name too: such a right names no company and opens nothing.
  'party_create',
  'party_update',
  'party_archive',
  'party_role_create',
  'party_role_update',
  'party_address_create',
  'item_create',
  'location_create',
  'sales_order_create',
  'sales_order_read',
  'sales_order_update',
];

test('a role adds customers and suppliers for its own company', async (t) => {
  await withRoleSharedWorld('role-shared-parties', async (w) => {
    const north = await w.company('North Yard');
    const south = await w.company('South Yard');
    const party = (number: string, name: string) => ({
      recordId: randomUUID(),
      values: { [field('party_number')]: number, [field('party_name')]: name },
      relations: {},
    });
    const live = async (name: string) =>
      (
        await w.app.entry.run(NORA, (view) =>
          w.app.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${NS}query.party_list`,
            arguments: {
              includeArchived: false,
              list: {
                schemaVersion: 'northstar.shared-list-query/v1',
                cursor: null,
                pageSize: 50,
                search: name,
                matchMode: 'substring',
                sort: [],
                relationLabels: [],
              },
            },
          } as never),
        )
      ).records;
    const order = async (company: string, customer: string) => {
      const recordId = randomUUID();
      await w.ok('sales_order_create', {
        recordId,
        legalEntityId: company,
        values: {
          [field('sales_order_customer_party_id')]: customer,
          [field('sales_order_currency')]: 'CAD',
          [field('sales_order_order_date')]: '2026-01-15T12:00:00.000Z',
        },
        relations: {},
      });
      return recordId;
    };

    await t.test(
      'without the tick the right itself opens nothing, named company or not',
      async () => {
        await w.giveRole(north, RIGHTS, ['customers']);
        for (const options of [{}, { company: north }, { tick: north }])
          assert.equal(
            await w.said(
              w.press(PRIYA, 'party_create', party('C-0', 'Nobody'), options),
            ),
            DENIED,
          );
        const page = await w.page(PRIYA, { roleContact: 'new' });
        assert.equal(page.statusCode, 403);
        assert.equal((await live('Nobody')).length, 0);
      },
    );

    let ruben = '';
    let role = await w.giveRole(north, RIGHTS, ['addParties', 'customers']);
    await t.test('Priya adds Ruben Oak on the page', async () => {
      const blank = await w.page(PRIYA, { roleContact: 'new' });
      assert.equal(blank.statusCode, 200);
      const text = pageText(
        /<section class="panel"><header>[\s\S]*?<\/form>/u.exec(blank.html)![0],
      );
      assert.match(text, /For North Yard \(CO1\)/u);
      assert.doesNotMatch(
        text,
        /South Yard|credit|hold|tax code|payment terms/iu,
      );
      const typed = {
        ...formWith(blank.html, 'data-party-press'),
        partyNumber: 'C-101',
        partyName: 'Ruben Oak',
        partyContact: '555 0142, ask for Ruben',
        'partyKind-customer': 'yes',
        'address-label': 'Yard',
        'address-street': '4 Mill Road',
        'address-city': 'Calder',
        'address-postal_code': 'A1A 1A1',
        'address-country': 'Canada',
      };
      const done = await w.page(PRIYA, { roleContact: 'new' }, typed);
      assert.equal(done.statusCode, 303, pageText(done.html));
      const [record, ...more] = await live('Ruben Oak');
      assert.ok(record && !more.length);
      ruben = record.recordId;
      assert.equal(record.values[field('party_number')], 'C-101');
      // The same form sent again adds nobody.
      const again = await w.page(PRIYA, { roleContact: 'new' }, typed);
      assert.equal(again.statusCode, 303);
      assert.equal((await live('Ruben Oak')).length, 1);
      // The company stands with the press.
      const { rows } = await w.pool.query<{ company: string }>(
        `SELECT DISTINCT i.policy_inputs#>>'{legalEntityId,value}' AS company
           FROM platform.trust_business_change_documents d
           JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
          WHERE (d.tenant_id,d.environment_id,d.record_id)=($1,$2,$3)`,
        [...w.scope, ruben],
      );
      assert.deepEqual(rows, [{ company: north }]);
    });

    await t.test(
      'the same name is said before the yes, however it is written',
      async () => {
        const blank = await w.page(PRIYA, { roleContact: 'new' });
        const typed = {
          ...formWith(blank.html, 'data-party-press'),
          partyNumber: 'C-102',
          partyName: 'RUBEN  OAK, Inc.',
          'partyKind-customer': 'yes',
        };
        const told = await w.page(PRIYA, { roleContact: 'new' }, typed);
        assert.equal(told.statusCode, 200);
        assert.match(
          pageText(told.html),
          /A contact with this name is there already: Ruben Oak · C-101 · 555 0142, ask for Ruben .*Nothing was saved yet/u,
        );
        assert.equal((await live('RUBEN')).length, 1);
        const anyway = await w.page(
          PRIYA,
          { roleContact: 'new' },
          formWith(told.html, 'data-party-press'),
        );
        assert.equal(anyway.statusCode, 303);
        assert.equal((await live('RUBEN')).length, 2);
        // A number that is taken is said, and what was typed stays.
        const taken = await w.page(
          PRIYA,
          { roleContact: 'new' },
          {
            ...typed,
            pressKey: randomUUID(),
            partyName: 'Third Person',
            partyNumber: 'C-101',
          },
        );
        assert.equal(taken.statusCode, 422);
        assert.match(
          pageText(taken.html),
          /Another contact has this number already/u,
        );
        assert.equal((await live('Third Person')).length, 0);
      },
    );

    await t.test('the wall: only the doors of the tick', async () => {
      const revision = async (type: string, id: string) =>
        (await w.read(NORA, type, id)).records[0]!.revision;
      const patch = (values: Record<string, unknown>, revisionNow: number) => ({
        recordId: ruben,
        expectedRevision: revisionNow,
        patch: values as never,
      });
      const now = await revision('party', ruben);
      const inNorth = { tick: north };
      // No company named, or another company's: refused.
      assert.equal(
        await w.said(w.press(PRIYA, 'party_create', party('C-1', 'A'))),
        DENIED,
      );
      assert.equal(
        await w.said(
          w.press(PRIYA, 'party_create', party('C-1', 'A'), { tick: south }),
        ),
        DENIED,
      );
      // Named in what is posted, it is no company of the press.
      assert.notEqual(
        await w.said(
          w.press(
            PRIYA,
            'party_create',
            { ...party('C-1', 'A'), legalEntityId: north },
            inNorth,
          ),
        ),
        'done',
      );
      // Only a page's own press: an import, the assistant, a program and a
      // step inside another press have an invocation without the tick.
      for (const channel of ['UI', 'IMPORT', 'AGENT', 'API'] as const)
        assert.equal(
          await w.said(
            w.press(PRIYA, 'party_create', party('C-1', 'A'), {
              company: north,
              channel,
            }),
          ),
          DENIED,
          channel,
        );
      assert.equal(
        (await live('A')).filter(
          (one) => one.values[field('party_number')] === 'C-1',
        ).length,
        0,
      );
      // Never the limit, the hold, the terms, the tax code, the number.
      for (const [name, value] of [
        ['party_credit_limit', '5000'],
        ['party_credit_hold', true],
        ['party_payment_terms', `${NS}option.party_payment_terms_net_30`],
        ['party_default_tax_code_id', randomUUID()],
        ['party_number', 'C-9'],
      ] as const)
        assert.equal(
          await w.said(
            w.press(
              PRIYA,
              'party_update',
              patch({ [field(name)]: value }, now),
              inNorth,
            ),
          ),
          DENIED,
          name,
        );
      assert.equal(
        await w.said(
          w.press(
            PRIYA,
            'party_create',
            {
              ...party('C-1', 'A'),
              values: {
                [field('party_number')]: 'C-1',
                [field('party_name')]: 'A',
                [field('party_credit_limit')]: '5000',
              },
            },
            inNorth,
          ),
        ),
        DENIED,
      );
      // Never a worker: a sign-in can be linked to one.
      for (const [kind, outcome] of [
        ['worker', DENIED],
        ['salesperson', DENIED],
        ['supplier', 'done'],
      ] as const)
        assert.equal(
          await w.said(
            w.press(
              PRIYA,
              'party_role_create',
              {
                recordId: randomUUID(),
                values: {
                  [field('party_role_kind')]: `${NS}option.${kind}`,
                  [field('party_role_status')]: `${NS}option.active`,
                },
                relations: { [`${NS}relation.party_role_party`]: ruben },
              },
              inNorth,
            ),
          ),
          outcome,
          kind,
        );
      // No archive, no item, no location: a right that is ticked does nothing.
      assert.equal(
        await w.said(
          w.press(
            PRIYA,
            'party_archive',
            { recordId: ruben, expectedRevision: now },
            inNorth,
          ),
        ),
        DENIED,
      );
      assert.equal(
        await w.said(
          w.press(
            PRIYA,
            'location_create',
            {
              recordId: randomUUID(),
              values: {
                [field('location_code')]: 'X',
                [field('location_name')]: 'X',
              },
              relations: {},
            },
            inNorth,
          ),
        ),
        DENIED,
      );
      assert.deepEqual(
        (await w.read(NORA, 'party', ruben)).records[0]!.values[
          field('party_credit_limit')
        ] ?? null,
        null,
      );
    });

    const correct = async (name: string, change: Record<string, string>) => {
      const shown = await w.page(PRIYA, { roleContact: ruben });
      if (shown.statusCode !== 200) return shown;
      void name;
      return w.page(
        PRIYA,
        { roleContact: ruben },
        { ...formWith(shown.html, 'data-party-press'), ...change },
      );
    };
    await t.test(
      'a contact only its own company uses is corrected',
      async () => {
        await order(north, ruben);
        const done = await correct('phone', {
          partyName: 'Ruben Oakes',
          partyContact: '555 0199',
          'address-street': '6 Mill Road',
        });
        assert.equal(done.statusCode, 303, pageText(done.html));
        const { values } = (await w.read(NORA, 'party', ruben)).records[0]!;
        assert.equal(values[field('party_name')], 'Ruben Oakes');
        assert.equal(values[field('party_contact_summary')], '555 0199');
        assert.equal(values[field('party_number')], 'C-101');
        // An older page of the same contact writes nothing over it.
        const old = formWith(
          (await w.page(PRIYA, { roleContact: ruben })).html,
          'data-party-press',
        );
        const late = await w.page(
          PRIYA,
          { roleContact: ruben },
          { ...old, partyRevision: '1', partyName: 'Late' },
        );
        assert.equal(late.statusCode, 409);
        assert.match(pageText(late.html), /Somebody changed this contact/u);
      },
    );

    await t.test(
      'as soon as the other company uses it, it stays as it is',
      async () => {
        const open = await w.page(PRIYA, { roleContact: ruben });
        assert.equal(open.statusCode, 200);
        await order(south, ruben);
        // On the page that was open, and on a new one.
        const pressed = await w.page(
          PRIYA,
          { roleContact: ruben },
          {
            ...formWith(open.html, 'data-party-press'),
            partyName: 'Changed for both',
          },
        );
        for (const page of [
          pressed,
          await w.page(PRIYA, { roleContact: ruben }),
        ]) {
          assert.equal(page.statusCode, 409);
          assert.match(
            pageText(page.html),
            /Another company uses this contact, or may use it/u,
          );
          assert.doesNotMatch(pageText(page.html), /South Yard/u);
        }
        // Nor by the press without the page.
        const { revision } = (await w.read(NORA, 'party', ruben)).records[0]!;
        assert.equal(
          await w.said(
            w.press(
              PRIYA,
              'party_update',
              {
                recordId: ruben,
                expectedRevision: revision,
                patch: { [field('party_name')]: 'Changed for both' },
              },
              { tick: north },
            ),
          ),
          'MODULE_ROLE_PRESS_REFUSED',
        );
        assert.equal(
          (await w.read(NORA, 'party', ruben)).records[0]!.values[
            field('party_name')
          ],
          'Ruben Oakes',
        );
      },
    );

    await t.test(
      'one added for the other company is theirs to correct, not used or used',
      async () => {
        await w.giveRole(south, RIGHTS, ['addParties', 'customers']);
        const added = party('C-300', 'Southern Tile');
        await w.press(PRIYA, 'party_create', added, { tick: south });
        assert.equal(
          (await w.page(PRIYA, { roleContact: added.recordId })).statusCode,
          200,
        );
        role = await w.giveRole(north, RIGHTS, ['addParties', 'customers']);
        assert.equal(
          (await w.page(PRIYA, { roleContact: added.recordId })).statusCode,
          409,
        );
        // Nor one the owner added and nobody uses yet: it may be meant for
        // anybody. As soon as only this company's papers name it, it is theirs.
        const owners = party('C-301', 'Owner Added');
        await w.ok('party_create', owners);
        const shown = () => w.page(PRIYA, { roleContact: owners.recordId });
        assert.equal((await shown()).statusCode, 409);
        await order(north, owners.recordId);
        assert.equal((await shown()).statusCode, 200);
      },
    );

    await t.test(
      'the database holds the same list, and one lock with the other company',
      async () => {
        const ask = (
          operation: string,
          fields: readonly string[],
          options: {
            readonly record?: string;
            readonly party?: string;
            readonly kind?: string;
            readonly company?: string;
          } = {},
        ) =>
          w.trusted(
            (client) =>
              client.query(
                'SELECT platform.role_party_press($1,$2,$3,$4,$5,$6)',
                [
                  options.company ?? north,
                  `${NS}operation.${operation}`,
                  options.record ?? randomUUID(),
                  options.party ?? null,
                  fields.map(field),
                  options.kind ?? null,
                ],
              ),
            w.priyaId,
          );
        await ask('party_create', ['party_number', 'party_name']);
        await assert.rejects(
          ask('party_create', ['party_name'], { company: south }),
          /rolePress\.denied/u,
        );
        for (const operation of ['party_archive', 'item_create'])
          await assert.rejects(ask(operation, []), /rolePress\.denied/u);
        for (const [operation, name] of [
          ['party_create', 'party_credit_limit'],
          ['party_update', 'party_credit_hold'],
          ['party_update', 'party_number'],
          ['party_create', 'custom_bank_account'],
        ] as const)
          await assert.rejects(ask(operation, [name]), /rolePress\.field/u);
        await assert.rejects(
          ask('party_role_create', ['party_role_kind'], {
            party: ruben,
            kind: `${NS}option.worker`,
          }),
          /rolePress\.kind/u,
        );
        // An address on a contact the other company uses is a correction too.
        await assert.rejects(
          ask('party_address_create', ['party_address_street'], {
            party: ruben,
          }),
          /rolePress\.usedElsewhere/u,
        );
        // Two at once: the other company's first order for her contact is being
        // written while she corrects it. She waits, then sees it.
        const shared = party('C-302', 'Both At Once');
        await w.press(PRIYA, 'party_create', shared, { tick: north });
        const other = await w.pool.connect();
        try {
          await other.query('BEGIN');
          await other.query(
            `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`,
            w.scope,
          );
          await other.query(
            `SELECT pg_advisory_xact_lock_shared(hashtextextended('northstar.record.merge:'||$1::text||':'||$2::text||':'||$3::text,0))`,
            [...w.scope, shared.recordId],
          );
          const correcting = ask('party_update', ['party_name'], {
            record: shared.recordId,
          }).then(
            () => 'done',
            (error: Error) => error.message,
          );
          const first = await Promise.race([
            correcting,
            new Promise((resolve) => setTimeout(() => resolve('waits'), 1500)),
          ]);
          assert.equal(first, 'waits');
          await other.query('COMMIT');
          assert.equal(await correcting, 'done');
        } finally {
          other.release();
        }
        await order(south, shared.recordId);
        await assert.rejects(
          ask('party_update', ['party_name'], { record: shared.recordId }),
          /rolePress\.usedElsewhere/u,
        );
      },
    );

    await t.test(
      'where the design sends emails to the contact text, it is filled once',
      async () => {
        const mailed = party('C-303', 'Mailed Contact');
        await w.press(
          PRIYA,
          'party_create',
          {
            ...mailed,
            values: {
              ...mailed.values,
              [field('party_contact_summary')]: 'pat@example.test',
            },
          },
          { tick: north },
        );
        // The design of this release names no such field; one that does is
        // stood in for, in a transaction that is taken back.
        const inDesign = (fields: readonly string[]) =>
          w
            .trusted(async (client) => {
              await client.query(
                `CREATE OR REPLACE FUNCTION platform.document_app(t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS
                  $$ SELECT '{"documentEmails":[{"addressFieldId":"northstar.app:field.party_contact_summary"}]}'::jsonb $$`,
              );
              const { rows } = await client.query<{ kept: string[] }>(
                "SELECT platform.role_party_correctable($1,$2)->'kept' AS kept",
                [north, mailed.recordId],
              );
              assert.deepEqual(rows[0]!.kept, [field('party_contact_summary')]);
              await client.query(
                "SELECT platform.role_party_press($1,'northstar.app:operation.party_create',gen_random_uuid(),NULL,$2,NULL)",
                [north, [field('party_name'), field('party_contact_summary')]],
              );
              await client.query(
                "SELECT platform.role_party_press($1,'northstar.app:operation.party_update',$2,NULL,$3,NULL)",
                [north, mailed.recordId, fields.map(field)],
              );
              throw new Error('allowed');
            }, w.priyaId)
            .catch((error: Error) => error.message);
        assert.equal(await inDesign(['party_name']), 'allowed');
        assert.equal(
          await inDesign(['party_contact_summary']),
          'rolePress.email',
        );
      },
    );

    await t.test('both ticks on one role, and what neither opens', async () => {
      role = await w.giveRole(
        north,
        ['legal_entity_read'],
        ['addParties', 'customers', 'prepareMonth'],
      );
      const both = party('C-304', 'Both Ticks');
      await w.press(PRIYA, 'party_create', both, { tick: north });
      const company = await w.page(PRIYA, {
        surface: `${NS}surface.legal_entity_detail`,
        record: north,
      });
      assert.match(pageText(company.html), /Match statement lines/u);
      // The list has the way in, and nothing of the owner's.
      const eligible = (operation: string, companyId: string | null) =>
        w.app.entry.run(PRIYA, (view) =>
          w.app.operationGateway.previewTaskEligibility(
            view,
            [`${NS}operation.${operation}`],
            companyId,
          ),
        );
      // What an import page, the assistant and every other page ask before
      // they offer anything: the tick is no right to them.
      for (const companyId of [null, north])
        for (const operation of [
          'party_create',
          'party_update',
          'party_role_create',
          'bookkeeping_recognition_run',
          'bookkeeping_bank_match',
        ])
          assert.equal(
            await eligible(operation, companyId),
            'ineligible',
            operation,
          );
    });

    await t.test(
      'taken off: the next press is refused, on the open page too',
      async () => {
        const open = await w.page(PRIYA, { roleContact: 'new' });
        await w.untick(role, 'adds_parties');
        const pressed = await w.page(
          PRIYA,
          { roleContact: 'new' },
          {
            ...formWith(open.html, 'data-party-press'),
            partyNumber: 'C-400',
            partyName: 'Too Late',
            'partyKind-supplier': 'yes',
          },
        );
        assert.equal(pressed.statusCode, 403);
        assert.equal(
          await w.said(
            w.press(PRIYA, 'party_create', party('C-400', 'Too Late'), {
              tick: north,
            }),
          ),
          DENIED,
        );
        assert.equal((await live('Too Late')).length, 0);
        // The database says the same without the gateway.
        await assert.rejects(
          w.trusted(
            (client) =>
              client.query(
                'SELECT platform.role_party_press($1,$2,$3,NULL,$4,NULL)',
                [
                  north,
                  `${NS}operation.party_create`,
                  randomUUID(),
                  [field('party_name')],
                ],
              ),
            w.priyaId,
          ),
          /rolePress\.denied/u,
        );
      },
    );

    await t.test(
      'where people sign in, the database keeps each tick closed by its own name',
      async () => {
        // What was opened is stood in for, in a transaction that is taken back.
        const waits = async (
          choices: readonly string[],
          opened: readonly string[],
        ) =>
          w
            .trusted(async (client) => {
              await client.query(
                `CREATE OR REPLACE FUNCTION north_star_internal.staff_open_change_kinds(t uuid,e uuid) RETURNS text[]
                   LANGUAGE sql STABLE AS $$ SELECT ARRAY[${opened.map((one) => `'${one}'`).join(',')}]::text[] $$`,
              );
              const { rows } = await client.query<{ waits: boolean }>(
                'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits',
                [...w.scope, JSON.stringify({ role: { choices } })],
              );
              throw new Error(rows[0]!.waits ? 'waits' : 'open');
            })
            .catch((error: Error) => error.message);
        const add = ['addParties', 'customers'];
        assert.equal(await waits(add, ['roleChoices']), 'waits');
        assert.equal(
          await waits(add, ['roleChoices', 'roleMonthPrepare']),
          'waits',
        );
        assert.equal(
          await waits(add, ['roleChoices', 'rolePartiesAdd']),
          'open',
        );
        assert.equal(await waits(['prepareMonth'], ['roleChoices']), 'waits');
        assert.equal(
          await waits(['prepareMonth'], ['roleChoices', 'roleMonthPrepare']),
          'open',
        );
        assert.equal(await waits(['customers'], ['roleChoices']), 'open');
      },
    );

    await t.test(
      'the tick without seeing contacts brings nothing',
      async () => {
        const only = await w.giveRole(north, RIGHTS, ['addParties']);
        const { rows } = await w.pool.query(
          "SELECT FROM platform.current_policy_permission_grants WHERE role_id=$1 AND permission_id LIKE 'northstar.roles:%'",
          [only],
        );
        assert.equal(rows.length, 0);
      },
    );
  });
});
