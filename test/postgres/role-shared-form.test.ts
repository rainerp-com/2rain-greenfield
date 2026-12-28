// postgres-suite: postgres-670 (estimate 130 s)
/**
 * ROLE-SHARED-2, slice 2: the ordinary form and the Tasks of a record every
 * company shares, pressed by a role's tick for the company they name: on
 * contacts, and on shared lists a company made itself, which no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import {
  RequestWorkMeter,
  runWithRequestWorkMeter,
} from '../../packages/postgres-provider/src/request-work-meter.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { readyList } from '../helpers/source-lists.js';
import { formWith, wholeFormWith } from '../helpers/page-form.js';
import {
  HELD_BACK,
  sharedDesign,
  sharedDesignList,
} from '../helpers/role-shared-design.js';
import {
  field,
  NORA,
  NS,
  PRIYA,
  withRoleSharedWorld,
  type Who,
} from '../helpers/role-shared-world.js';
import { pageText } from '../helpers/visible-text.js';

const RIGHTS = [
  'legal_entity_read',
  'sales_order_create',
  'sales_order_read',
  'sales_order_update',
];
const TICKS = ['addParties', 'customers'] as const;
const SAVE = 'id="surface-record-form"';
const at = (surface: string, record?: string) => ({
  surface: `${NS}surface.${surface}`,
  ...(record && { record }),
});
const value = (local: string) => `value:${field(local)}`;
const SAVES = /<button [^>]*data-record-form-save/u;
const ELSEWHERE = /another company uses it or nobody uses it yet/u;

test('a tick presses the ordinary form of a shared record', async (t) => {
  await withRoleSharedWorld(
    'role-shared-form',
    async (w) => {
      const north = await w.company('North Yard');
      const south = await w.company('South Yard');
      const stored = async (type: string, id: string) =>
        (await w.read(NORA, type, id)).records[0]!;
      const pressedFor = async (id: string) =>
        (
          await w.pool.query<{ company: string | null }>(
            `SELECT DISTINCT i.policy_inputs#>>'{legalEntityId,value}' AS company
               FROM platform.trust_business_change_documents d
               JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
              WHERE (d.tenant_id,d.environment_id,d.record_id)=($1,$2,$3)`,
            [...w.scope, id],
          )
        ).rows.map(({ company }) => company);
      /** Opens a form, types into it and saves it; the answer. */
      const save = async (
        surface: string,
        typed: Readonly<Record<string, string>>,
        record?: string,
      ) => {
        const opened = await w.page(PRIYA, at(surface, record));
        const form = { ...wholeFormWith(opened.html, SAVE), ...typed };
        const done = await w.page(PRIYA, at(surface), form);
        return { ...done, text: pageText(done.html), id: form.recordId! };
      };
      /** A Task of a record's page, opened, typed and confirmed. */
      const task = async (
        surface: string,
        record: string,
        action: string,
        typed: Readonly<Record<string, string>>,
      ) => {
        const page = at(surface, record);
        const opened = await w.page(PRIYA, page, {
          compositionAction: `${NS}action.${action}`,
        });
        if (!opened.html.includes('name="taskToken"'))
          return { opened: opened.html, done: null };
        const form = {
          ...formWith(opened.html, 'name="taskToken"'),
          ...typed,
        };
        let done = await w.page(PRIYA, page, { ...form, taskStage: 'prepare' });
        if (done.html.includes('name="preparedId"'))
          done = await w.page(PRIYA, page, {
            ...formWith(done.html, 'name="preparedId"'),
            taskStage: 'confirm',
          });
        return { opened: opened.html, done: done.html };
      };
      const order = (company: string, customer: string) =>
        w.ok('sales_order_create', {
          recordId: randomUUID(),
          legalEntityId: company,
          values: {
            [field('sales_order_customer_party_id')]: customer,
            [field('sales_order_currency')]: 'CAD',
            [field('sales_order_order_date')]: '2026-01-15T12:00:00.000Z',
          },
          relations: {},
        });
      let role = await w.giveRole(north, RIGHTS, TICKS);

      let ruben = '';
      await t.test('she adds a contact with the form of the list', async () => {
        const list = await w.page(PRIYA, at('party_list'));
        assert.match(list.html, /surface\.party_form/u);
        const opened = await w.page(PRIYA, at('party_form'));
        const words = pageText(opened.html);
        assert.match(words, /For North Yard/u);
        assert.doesNotMatch(words, /South Yard/u);
        for (const absent of [
          'party_credit_limit',
          'party_credit_hold',
          'party_payment_terms',
          'party_default_currency',
          'party_default_tax_code_id',
          'party_default_salesperson_party_id',
          'custom_party_region',
          'custom_party_price_list',
        ])
          assert.ok(!opened.html.includes(absent), absent);
        const done = await save('party_form', {
          [value('party_number')]: 'C-501',
          [value('party_name')]: 'Ruben Oak',
          // Typed into the address of the form, not on it: it changes nothing.
          [value('party_credit_limit')]: '9000',
        });
        assert.equal(done.statusCode, 200, done.text.slice(-600));
        ruben = done.id;
        const { values } = await stored('party', ruben);
        assert.equal(values[field('party_name')], 'Ruben Oak');
        assert.equal(values[field('party_credit_limit')] ?? null, null);
        assert.deepEqual(await pressedFor(ruben), [north]);
        // It goes on at the page of the new contact.
        assert.match(done.html, /action\.party_add_role/u);
      });

      await t.test('of the Tasks only what the tick may write', async () => {
        const page = (await w.page(PRIYA, at('party_detail', ruben))).html;
        for (const [action, there] of [
          ['party_add_role', true],
          ['party_add_address', true],
          ['party_set_credit_limit', false],
          ['party_hold_credit', false],
          ['party_release_credit', false],
          ['party_set_salesperson', false],
          ['party_set_tax_code', false],
          ['party_set_defaults', false],
          ['party_default_address', false],
        ] as const)
          assert.equal(page.includes(`action.${action}"`), there, action);
        const input = (name: string) => `${NS}input.party_${name}`;
        const kind = (name: string) => ({
          [input('role_kind')]: `${NS}option.${name}`,
        });
        // Opened by its name all the same: refused.
        for (const action of ['party_hold_credit', 'party_set_tax_code'])
          assert.equal(
            (await task('party_detail', ruben, action, {})).done,
            null,
          );
        const roles = async () =>
          (
            await w.pool.query<{ n: string }>(
              `SELECT count(*)::text AS n FROM platform.trust_business_change_documents
                WHERE (tenant_id,environment_id)=($1,$2) AND record_type LIKE '%:entity.party_role'`,
              w.scope,
            )
          ).rows[0]!.n;
        const before = await roles();
        const worker = await task(
          'party_detail',
          ruben,
          'party_add_role',
          kind('worker'),
        );
        assert.match(pageText(worker.opened), /For North Yard/u);
        assert.match(worker.opened, /option\.customer"/u);
        assert.doesNotMatch(worker.opened, /option\.(?:worker|salesperson)"/u);
        assert.equal(await roles(), before);
        await task('party_detail', ruben, 'party_add_role', kind('customer'));
        assert.equal(Number(await roles()), Number(before) + 1);
        const address = await task(
          'party_detail',
          ruben,
          'party_add_address',
          Object.fromEntries(
            Object.entries({
              label: 'Yard',
              street: '4 Mill Road',
              city: 'Calder',
              postal_code: 'A1A 1A1',
              country: 'Canada',
            }).map(([name, given]) => [input(`address_${name}`), given]),
          ),
        );
        assert.match(pageText(address.done!), /4 Mill Road/u);
      });

      await t.test('a correction leaves what is absent as it was', async () => {
        await order(north, ruben);
        const account = randomUUID();
        await w.ok('custom_account_create', {
          recordId: account,
          values: { [field('custom_account_name')]: 'Trade prices' },
          relations: {},
        });
        await w.ok('party_update', {
          recordId: ruben,
          expectedRevision: (await stored('party', ruben)).revision,
          patch: {
            [field('custom_party_region')]: 'Coast',
            [field('party_credit_limit')]: '2500',
          },
        });
        const edit = await w.page(PRIYA, at('party_form', ruben));
        for (const hidden of ['Coast', '2500', 'Trade prices'])
          assert.ok(!pageText(edit.html).includes(hidden), hidden);
        const done = await save(
          'party_form',
          {
            [value('party_name')]: 'Ruben Oakes',
            [value('custom_party_region')]: 'Inland',
          },
          ruben,
        );
        assert.equal(done.statusCode, 200, done.text.slice(-600));
        const { values } = await stored('party', ruben);
        assert.equal(values[field('party_name')], 'Ruben Oakes');
        assert.equal(values[field('custom_party_region')], 'Coast');
        assert.match(String(values[field('party_credit_limit')]), /^2500/u);
        assert.equal(values[field('party_number')], 'C-501');
      });

      await t.test(
        'used by the other company: said before anybody types',
        async () => {
          const before = await w.page(PRIYA, at('party_form', ruben));
          const open = formWith(before.html, SAVE);
          await order(south, ruben);
          const edit = await w.page(PRIYA, at('party_form', ruben));
          assert.match(pageText(edit.html), ELSEWHERE);
          assert.doesNotMatch(edit.html, SAVES);
          // The form that was open already.
          const late = await w.page(PRIYA, at('party_form'), {
            ...open,
            [value('party_name')]: 'Changed for both',
          });
          assert.equal(late.statusCode, 422);
          assert.match(pageText(late.html), ELSEWHERE);
          assert.equal(
            (await stored('party', ruben)).values[field('party_name')],
            'Ruben Oakes',
          );
        },
      );

      await t.test('with two companies she says for which', async () => {
        await w.giveRole(south, RIGHTS, TICKS, true);
        const opened = await w.page(PRIYA, at('party_form'));
        const [part] = /<select name="pressCompany"[\s\S]*?<\/select>/u.exec(
          opened.html,
        )!;
        assert.match(
          pageText(part),
          /^\s*Choose (?:North Yard South Yard|South Yard North Yard)\s*$/u,
        );
        assert.doesNotMatch(part, / selected/u);
        const typed = {
          [value('party_number')]: 'C-502',
          [value('party_name')]: 'Southern Tile',
        };
        const unsaid = await save('party_form', { ...typed, pressCompany: '' });
        assert.equal(unsaid.statusCode, 422);
        assert.match(unsaid.text, /Choose for which company this is/u);
        assert.match(unsaid.html, /value="Southern Tile"/u);
        for (const other of [randomUUID(), 'x'])
          assert.equal(
            (await save('party_form', { ...typed, pressCompany: other }))
              .statusCode,
            422,
          );
        const said = await save('party_form', {
          ...typed,
          pressCompany: south,
        });
        assert.equal(said.statusCode, 200, said.text.slice(-600));
        assert.deepEqual(await pressedFor(said.id), [south]);
        // North did not add it: only South is left to say.
        const edit = await w.page(PRIYA, at('party_form', said.id));
        assert.match(pageText(edit.html), /For South Yard/u);
        // Who does not see what the companies are called cannot say for which:
        // the form says so, and no Task is there.
        await w.giveRole(north, ['sales_order_read'], TICKS);
        await w.giveRole(south, ['sales_order_read'], TICKS, true);
        const blind = await w.page(PRIYA, at('party_form'));
        assert.match(
          pageText(blind.html),
          /does not see what they are called/u,
        );
        assert.doesNotMatch(blind.html, SAVES);
        assert.doesNotMatch(
          (await w.page(PRIYA, at('party_detail', said.id))).html,
          /action\.party_add_role"/u,
        );
        await w.giveRole(north, RIGHTS, TICKS);
        await w.giveRole(south, RIGHTS, TICKS, true);
        // A Task asks the same, as a choice of its own.
        const kind = {
          [`${NS}input.party_role_kind`]: `${NS}option.supplier`,
        };
        const asked = await task(
          'party_detail',
          said.id,
          'party_add_role',
          kind,
        );
        assert.match(pageText(asked.opened), /For which company\?/u);
        assert.deepEqual(
          (await stored('party', said.id)).revision,
          1,
          'nothing is written yet',
        );
        const chosen = await task('party_detail', said.id, 'party_add_role', {
          ...kind,
          pressCompany: south,
        });
        assert.match(pageText(chosen.done!), /Supplier/u);
      });

      await t.test('a shared list the company made itself', async () => {
        role = await w.giveRole(north, RIGHTS, TICKS);
        await w.alsoReads([
          'custom_insurer',
          'custom_underwriter',
          'custom_underwriter_lines',
          'custom_adjuster',
        ]);
        const claim = (company: string, insurer: string) =>
          w.ok('custom_claim_create', {
            recordId: randomUUID(),
            legalEntityId: company,
            values: { [field('custom_claim_name')]: 'Broken window' },
            relations: { [`${NS}relation.custom_claim_insurer`]: insurer },
          });
        const name = value('custom_insurer_name');
        const phone = value('custom_insurer_phone');
        // Its link goes to a list she may not read: absent, not in the way.
        const opened = await w.page(PRIYA, at('custom_insurer_form'));
        assert.match(pageText(opened.html), /For North Yard/u);
        assert.doesNotMatch(pageText(opened.html), /Price list|Region/u);
        // A rule that needs what the form has not, only without a phone.
        const ruled = await save('custom_insurer_form', {
          [name]: 'Harbour Mutual',
        });
        assert.equal(ruled.statusCode, 422);
        assert.match(
          ruled.text,
          /needs a region\. It is about “Region”, which your role does not fill in/u,
        );
        assert.match(ruled.html, /value="Harbour Mutual"/u);
        const done = await save('custom_insurer_form', {
          [name]: 'Harbour Mutual',
          [phone]: '555 0100',
        });
        assert.equal(done.statusCode, 200, done.text.slice(-600));
        assert.deepEqual(await pressedFor(done.id), [north]);
        await claim(north, done.id);
        const renamed = await save(
          'custom_insurer_form',
          { [name]: 'Harbour Insurance' },
          done.id,
        );
        assert.equal(renamed.statusCode, 200, renamed.text.slice(-600));
        const { values } = await stored('custom_insurer', done.id);
        assert.equal(values[field('custom_insurer_name')], 'Harbour Insurance');
        assert.equal(values[field('custom_insurer_phone')], '555 0100');
        await claim(south, done.id);
        const shut = await w.page(PRIYA, at('custom_insurer_form', done.id));
        assert.match(pageText(shut.html), ELSEWHERE);
        // One the owner added and nobody uses may be meant for anybody.
        const owners = randomUUID();
        await w.ok('custom_insurer_create', {
          recordId: owners,
          values: {
            [field('custom_insurer_name')]: 'Not Yet Used',
            [field('custom_insurer_phone')]: '1',
          },
          relations: {},
        });
        assert.match(
          pageText(
            (await w.page(PRIYA, at('custom_insurer_form', owners))).html,
          ),
          ELSEWHERE,
        );
      });

      await t.test('what a list needs and the role may not write', async () => {
        const adjuster = await w.page(PRIYA, at('custom_adjuster_form'));
        assert.match(
          pageText(adjuster.html),
          /This form needs “Region”, which your role does not fill in/u,
        );
        assert.doesNotMatch(adjuster.html, SAVES);
        assert.doesNotMatch(adjuster.html, / name="value:/u);
        // A form with lines is none a tick presses.
        assert.doesNotMatch(
          (await w.page(PRIYA, at('custom_underwriter_list'))).html,
          /surface\.custom_underwriter_form/u,
        );
        // A part of a listed record: one more branch of an underwriter that
        // only this company uses; the design's own start for it still counts.
        const underwriter = randomUUID();
        await w.ok('custom_underwriter_create', {
          recordId: underwriter,
          values: {
            [field('custom_underwriter_name')]: 'Mutual',
            [field('custom_underwriter_region')]: 'Coast',
          },
          relations: {},
        });
        const branch = () =>
          save('custom_underwriter_lines_form', {
            [value('custom_underwriter_lines_line_number')]: '1',
            [value('custom_underwriter_lines_city')]: 'Calder',
            [`relation:${NS}relation.custom_underwriter_lines_parent`]:
              underwriter,
          });
        const early = await branch();
        assert.equal(early.statusCode, 422);
        assert.match(early.text, ELSEWHERE);
        await w.ok('custom_claim_create', {
          recordId: randomUUID(),
          legalEntityId: north,
          values: { [field('custom_claim_name')]: 'Flood' },
          relations: {
            [`${NS}relation.custom_claim_underwriter`]: underwriter,
          },
        });
        const added = await branch();
        assert.equal(added.statusCode, 200, added.text.slice(-600));
        const { values } = await stored('custom_underwriter_lines', added.id);
        assert.equal(values[field('custom_underwriter_lines_city')], 'Calder');
        assert.equal(values[field('custom_underwriter_lines_area')], 'Coast');
      });

      await t.test('nobody else pays for it', async () => {
        const gateways = {
          queryGateway: w.app.queryGateway,
          operationGateway: w.app.operationGateway,
          operationMediation: w.app.operationMediation,
          taskInputReview: w.app.taskInputReview,
        };
        const without = {
          ...gateways,
          operationGateway: new Proxy(w.app.operationGateway, {
            get: (target, key) => {
              if (key === 'previewTickPress')
                return () => Promise.resolve(null);
              const member: unknown = Reflect.get(target, key, target);
              return typeof member === 'function'
                ? (member.bind(target) as unknown)
                : member;
            },
          }),
        };
        const counted = async (
          who: Who,
          page: Record<string, string>,
          by: typeof gateways,
        ) => {
          const meter = new RequestWorkMeter();
          await w.app.entry.run(who, (view) =>
            // As the server reads a page: in one snapshot.
            w.app.readSnapshot((finishReads) =>
              runWithRequestWorkMeter(meter, () =>
                renderSurfaceRuntimeWithData(
                  view,
                  '/?' + String(new URLSearchParams(page)),
                  by,
                  null,
                  { finishReads },
                ),
              ),
            ),
          );
          return meter.counts().statements;
        };
        for (const page of [
          at('party_list'),
          at('party_form'),
          at('party_form', ruben),
          at('party_detail', ruben),
          at('custom_insurer_form'),
        ]) {
          const plain = await counted(NORA, page, without as never);
          assert.ok(plain > 0, 'the meter counts here');
          assert.equal(
            await counted(NORA, page, gateways),
            plain,
            page.surface,
          );
        }
      });

      await t.test(
        'an action that is kept from her role stays closed beside the tick',
        async () => {
          await w.giveRole(
            north,
            RIGHTS,
            [...TICKS, 'prepareMonth'],
            false,
            HELD_BACK,
          );
          // Adding is not kept from it.
          const added = await save('party_form', {
            [value('party_number')]: 'C-505',
            [value('party_name')]: 'Held Back',
          });
          assert.equal(added.statusCode, 200, added.text.slice(-600));
          // There is no form for a correction, and one sent all the same is refused.
          const edit = await w.page(PRIYA, at('party_form', added.id));
          assert.doesNotMatch(edit.html, SAVES);
          const forged = await w.page(PRIYA, at('party_form'), {
            operationId: `${NS}operation.party_update`,
            idempotencyKey: randomUUID(),
            recordId: added.id,
            expectedRevision: '1',
            [value('party_name')]: 'Changed',
            [`empty:${field('party_name')}`]: 'nothing',
            [`empty:${field('party_contact_summary')}`]: 'nothing',
            [value('party_contact_summary')]: '',
            pressCompany: north,
          });
          assert.equal(forged.statusCode, 403);
          const page = (await w.page(PRIYA, at('party_detail', added.id))).html;
          assert.ok(!page.includes('action.party_add_role"'));
          assert.ok(page.includes('action.party_add_address"'));
          assert.equal(
            (
              await task('party_detail', added.id, 'party_add_role', {
                [`${NS}input.party_role_kind`]: `${NS}option.customer`,
              })
            ).done,
            null,
          );
          // The gateway without a page, and the database without the gateway.
          assert.equal(
            await w.said(
              w.press(
                PRIYA,
                'party_update',
                {
                  recordId: added.id,
                  expectedRevision: 1,
                  patch: { [field('party_name')]: 'Changed' },
                },
                { tick: north },
              ),
            ),
            'SEMANTIC_OPERATION_POLICY_DENIED',
          );
          const { rows } = await w.trusted(
            (client) =>
              client.query<{ operation: string; held: boolean }>(
                `SELECT x.operation, north_star_internal.role_press_held(x.tick,$1,x.operation,NULL) AS held
                   FROM (VALUES ('addParties','northstar.app:operation.party_create'),('addParties','northstar.app:operation.party_update'),
                     ('prepareMonth','bookkeeping_bank_match'),('prepareMonth','bookkeeping_recognition_run')) x(tick,operation) ORDER BY 1`,
                [north],
              ),
            w.priyaId,
          );
          assert.deepEqual(
            rows.map(({ operation, held }) => [operation, held]),
            [
              ['bookkeeping_bank_match', false],
              ['bookkeeping_recognition_run', true],
              ['northstar.app:operation.party_create', true],
              ['northstar.app:operation.party_update', false],
            ],
          );
          await assert.rejects(
            w.trusted(
              (client) =>
                client.query(
                  "SELECT platform.role_shared_press($1,$2,$3,$4,'{}')",
                  [
                    north,
                    `${NS}operation.party_update`,
                    added.id,
                    JSON.stringify({ [field('party_name')]: 'Changed' }),
                  ],
                ),
              w.priyaId,
            ),
            /rolePress\.denied/u,
          );
          const monthOf = (operation: string) =>
            w.app.entry.run(PRIYA, (view) =>
              w.app.operationGateway.previewTickEligibility(
                view,
                `${NS}operation.${operation}`,
                north,
              ),
            );
          assert.equal(await monthOf('bookkeeping_bank_match'), 'ineligible');
          assert.equal(
            await monthOf('bookkeeping_recognition_run'),
            'eligible',
          );
          assert.equal(
            (await stored('party', added.id)).values[field('party_name')],
            'Held Back',
          );
        },
      );

      await t.test('taken off while the form is open', async () => {
        role = await w.giveRole(north, RIGHTS, TICKS);
        const opened = await w.page(PRIYA, at('party_form'));
        const form = {
          ...formWith(opened.html, SAVE),
          [value('party_number')]: 'C-503',
          [value('party_name')]: 'Too Late',
        };
        await w.untick(role, 'adds_parties');
        const late = await w.page(PRIYA, at('party_form'), form);
        assert.equal(late.statusCode, 403);
        assert.deepEqual(await pressedFor(form.recordId!), []);
        const again = await w.page(PRIYA, at('party_list'));
        assert.doesNotMatch(again.html, /surface\.party_form/u);
      });

      await t.test(
        'with the tick for sending papers: where they go is no field of a correction',
        async () => {
          // ROLE-SEND-1 beside this tick. The design of this release names no
          // address for its emails; one that does is stood in for.
          await w.pool.query(
            'ALTER FUNCTION platform.document_app(uuid,uuid,uuid) RENAME TO document_app_was',
          );
          await w.pool.query(
            `CREATE FUNCTION platform.document_app(t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE AS
               $$ SELECT platform.document_app_was(t,e,release_key)||'{"documentEmails":[{"addressFieldId":"northstar.app:field.party_contact_summary"}]}'::jsonb $$`,
          );
          await w.giveRole(north, RIGHTS, [
            ...TICKS,
            'makePapers',
            'sendPapers',
          ]);
          const summary = value('party_contact_summary');
          const added = await save('party_form', {
            [value('party_number')]: 'C-504',
            [value('party_name')]: 'Mailed Contact',
            [summary]: 'pat@example.test',
          });
          assert.equal(added.statusCode, 200, added.text.slice(-600));
          const edit = await w.page(PRIYA, at('party_form', added.id));
          assert.ok(edit.html.includes(`name="${value('party_name')}"`));
          assert.ok(!edit.html.includes(`name="${summary}"`));
          const done = await save(
            'party_form',
            {
              [value('party_name')]: 'Mailed Contact Two',
              [summary]: 'elsewhere@example.test',
            },
            added.id,
          );
          assert.equal(done.statusCode, 200, done.text.slice(-600));
          const { values } = await stored('party', added.id);
          assert.equal(values[field('party_name')], 'Mailed Contact Two');
          assert.equal(
            values[field('party_contact_summary')],
            'pat@example.test',
          );
        },
      );

      // FIND-AND-NOTICE-1 and SMALL-CURES-1, met in batch 286.
      await t.test(
        'the box of every page finds what a tick opens, and its page keeps Edit',
        async () => {
          await w.giveRole(north, RIGHTS, TICKS);
          const start = await w.page(PRIYA, at('party_list'));
          const box = /<form class="shell-search"[\s\S]*?<\/form>/u.exec(
            start.html,
          )?.[0];
          assert.ok(box, 'her page has no box');
          const hidden = Object.fromEntries(
            [
              ...box.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)"/gu,
              ),
            ].map(([, name, one]) => [name!, one!]),
          );
          const find = async (q: string) => {
            const parameters = { ...hidden, q };
            const { html, location } = (await w.page(PRIYA, {
              ...Object.fromEntries(
                Object.entries(parameters).map(([name, one]) => [
                  name,
                  name.includes(':parameter.') ? north : one,
                ]),
              ),
            })) as { html: string; location?: string };
            return location ?? pageText(html);
          };
          // The one record that is exactly what she typed opens at once.
          assert.match(await find('C-504'), /surface=.*party_detail.*record=/u);
          assert.match(
            await find('Mailed Contact'),
            /Mailed Contact Two|party_/u,
          );
          // What a tick does not show is not found by it either.
          await w.ok('party_update', {
            recordId: ruben,
            expectedRevision: (await stored('party', ruben)).revision,
            patch: { [field('custom_party_region')]: 'Quillfeather' },
          });
          assert.match(await find('Quillfeather'), /Nothing found/u);
          const page = await w.page(PRIYA, at('party_detail', ruben));
          assert.match(page.html, /<a [^>]*>Edit<\/a>/u);
          // Without the tick to change them there is none.
          await w.giveRole(north, RIGHTS, ['customers']);
          const only = await w.page(PRIYA, at('party_detail', ruben));
          assert.equal(only.statusCode, 200);
          assert.doesNotMatch(only.html, /<a [^>]*>Edit<\/a>/u);
        },
      );
    },
    {
      design: sharedDesign,
      then: (authored) => [readyList(FIND_SOURCE)(authored as never)],
      list: sharedDesignList,
    },
  );
});
