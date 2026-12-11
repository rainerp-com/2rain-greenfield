// postgres-suite: postgres-38 (estimate 155 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { WAIVER } from '../helpers/billing-drafts-fixture.js';
import {
  CODE_FIELD,
  outcome,
  previewPosting,
  withBillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
import {
  prepareTaxCatalog,
  issueDraftFixture,
} from '../helpers/issue-draft-fixture.js';
import { CARRY_IN_NOTE, NOTE } from '../helpers/open-item-fixture.js';
const GST = 'ca.gst',
  PST = 'ca-bc.pst';
const role = (name: string) => 'northstar.ledger:role.' + name;
const issue = 'custom_fee_note_action_issue';

test('G12-S2 company map and output tax', { timeout: 1_800_000 }, async (t) => {
  await withBillingDraftsWorld(
    'taxed-posting',
    {
      tax: 'receivable',
      posting: true,
      carryIn: true,
      waiver: true,
      lines: [
        {
          componentId: 'time',
          roleId: role('revenue'),
          taxCode: { code: 'TEST-GST' },
        },
        {
          componentId: WAIVER,
          roleId: role('other_income'),
          taxCode: { fieldId: CODE_FIELD },
        },
      ],
    },
    { daily: '30', waiver_rate: '10' },
    async (w) => {
      await prepareTaxCatalog(w);
      const { pool, world } = w;
      const scope = [w.tenant, w.environment];
      const second = randomUUID();
      assert.equal(
        await outcome(
          world.invoke('legal_entity_create', {
            recordId: second,
            relations: {},
            values: {
              'northstar.app:field.legal_entity_name': 'Second company',
              'northstar.app:field.legal_entity_code': 'GSTB',
              'northstar.app:field.legal_entity_is_default': false,
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
            },
          }),
        ),
        'succeeded',
      );
      const accounts = new Map<string, string>();
      for (const company of [COMPANY, second]) {
        await pool.query(
          'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES($1,$2,$3,$4)',
          [...scope, company, '2000-01-01'],
        );
        await pool.query(
          'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES($1,$2,$3)',
          [...scope, company],
        );
        for (const [code, kind] of [
          ['1100', 'receivable'],
          ['4000', 'revenue'],
          ['4500', 'other_income'],
          ['2100', 'tax_payable'],
          ['2110', 'tax_payable'],
          ['2120', 'tax_payable'],
        ] as const) {
          const account = randomUUID();
          accounts.set(company + code, account);
          await pool.query(
            'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES($1,$2,$3,$4,$5,$6,$5)',
            [...scope, company, account, code, role(kind)],
          );
        }
      }
      const manager = await world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (v) => v.principalId,
      );
      // The operator still creates tenant-shared customers. Only the Books
      // configure permission is company scoped, on its own membership.
      const booksRole = randomUUID();
      await pool.query(
        `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
        FROM platform.current_policy_memberships m WHERE (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id)
        AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND g.permission_id='northstar.ledger:permission.books_configure'`,
        [...scope, manager],
      );
      await pool.query(
        "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'scoped_books')",
        [...scope, booksRole],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
        VALUES($1,$2,$3,'northstar.ledger:permission.books_configure','northstar.ledger:capability.books')`,
        [...scope, booksRole],
      );
      await pool.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
        [...scope, manager, booksRole, COMPANY],
      );
      const map = async (
        qualifier: string | null,
        accountId: string,
        expectedVersion: number,
        currency?: string,
        company: string = COMPANY,
      ) =>
        outcome(
          world.invoke('bookkeeping_map_put', {
            recordId: company,
            expectedRevision: Number(
              (
                await pool.query(
                  `SELECT revision FROM ${w.physical('northstar.app:entity.legal_entity').table} WHERE record_id=$1`,
                  [company],
                )
              ).rows[0].revision,
            ),
            arguments: {
              roleId: role('tax_payable'),
              qualifier,
              accountId,
              expectedVersion,
              ...(currency && { currency }),
            },
          }),
        );
      const numberOfEntries = async (id: string) =>
        (
          await pool.query(
            `SELECT
      (SELECT count(*) FROM platform.ledger_entries WHERE record_id=$1)::int AS entries,
      (SELECT count(*) FROM platform.open_item_issued_numbers WHERE record_id=$1)::int AS numbers,
      (SELECT count(*) FROM platform.document_tax_assessments WHERE record_id=$1)::int AS assessments`,
            [id],
          )
        ).rows[0];
      const generated = async () => {
        const s = await w.service('Mixed service', 'TEST-GST-PST');
        assert.equal(await w.generate(s.hire.recordId), 'succeeded');
        const lines = await s.lines();
        assert.equal(lines.length, 2);
        const id = lines[0]!.note;
        const earned = await pool.query<{ day: string; correct: boolean }>(
          `SELECT s.earned_through::text AS day,
        s.earned_through=north_star_internal.business_day(s.tenant_id,s.environment_id,s.legal_entity_id,c.period_end - interval '1 microsecond') AS correct
        FROM platform.open_item_supplied_lines s JOIN platform.billing_charge_lines c USING(tenant_id,environment_id,line_id)
        WHERE s.item_id=$1 AND s.released_at IS NULL`,
          [id],
        );
        assert.ok(earned.rows.every((r) => r.correct));
        const day = earned.rows
          .map((r) => r.day)
          .sort()
          .at(-1)!;
        await w.dateNote(id, day);
        return { id, day };
      };
      const { manual, legs } = issueDraftFixture(w);
      await t.test(
        'a missing company map cannot preview or issue',
        async () => {
          // Corrupt the empty map before it acquires bindings.
          const id = await manual('TEST-ZERO');
          await pool.query(
            'DELETE FROM platform.ledger_account_maps WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
            [...scope, COMPANY],
          );
          try {
            await assert.rejects(
              previewPosting(pool, world, issue, id),
              /ledger.companyUnavailable/u,
              'preview accepted a missing map',
            );
            assert.match(
              await w.issue(id, '210.00', '0'.repeat(64)),
              /ledger.companyUnavailable/u,
              'issue resolved without a locked map',
            );
            assert.deepEqual(await numberOfEntries(id), {
              entries: 0,
              numbers: 0,
              assessments: 0,
            });
          } finally {
            await pool.query(
              'INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES($1,$2,$3)',
              [...scope, COMPANY],
            );
          }
        },
      );
      await t.test('a company can only bind its own account', async () => {
        assert.match(
          await map(GST, accounts.get(second + '2100')!, 0),
          /ledger.accountUnavailable/u,
        );
        assert.notEqual(
          await map(GST, accounts.get(second + '2100')!, 0, undefined, second),
          'succeeded',
        );
        await assert.rejects(
          pool.query(
            'INSERT INTO platform.ledger_account_bindings VALUES($1,$2,$3,$4,$5,NULL,$6)',
            [
              ...scope,
              COMPANY,
              role('tax_payable'),
              GST,
              accounts.get(second + '2100'),
            ],
          ),
          /foreign key/u,
          'a foreign account entered the company map',
        );
        assert.equal(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM platform.ledger_account_map_receipts WHERE tenant_id=$1',
              [w.tenant],
            )
          ).rows[0].n,
          0,
        );
      });
      assert.equal(
        await map(null, accounts.get(COMPANY + '2100')!, 0),
        'succeeded',
      );
      assert.equal(
        await map(GST, accounts.get(COMPANY + '2100')!, 1),
        'succeeded',
      );
      await t.test('PST requires its exact component', async () => {
        const id = await manual();
        assert.match(
          await w.issue(id, '235.20', '0'.repeat(64)),
          /ledger.unmappedRole.*ca-bc\.pst/u,
          'unbound PST resolved to the default account',
        );
        assert.deepEqual(await numberOfEntries(id), {
          entries: 0,
          numbers: 0,
          assessments: 0,
        });
      });
      assert.equal(
        await map(PST, accounts.get(COMPANY + '2110')!, 2),
        'succeeded',
      );
      await t.test('rent posts separate GST and PST liabilities', async () => {
        const id = await manual();
        const preview = await previewPosting(pool, world, issue, id);
        assert.deepEqual(
          preview.legs,
          (
            [
              ['1100', 'receivable', null, 'D', '23520'],
              ['4000', 'revenue', null, 'C', '21000'],
              ['2110', 'tax_payable', PST, 'C', '1470'],
              ['2100', 'tax_payable', GST, 'C', '1050'],
            ] as const
          ).map(([code, kind, qualifier, side, amount]) => ({
            accountId: accounts.get(COMPANY + code),
            roleId: role(kind),
            qualifier,
            side,
            amount,
          })),
        );
        assert.equal(
          await w.issue(id, '235.20', preview.postingDigest),
          'succeeded',
        );
        assert.deepEqual(await legs(id), [
          ['1100', null, 'D', '23520'],
          ['2100', GST, 'C', '1050'],
          ['2110', PST, 'C', '1470'],
          ['4000', null, 'C', '21000'],
        ]);
      });
      await t.test(
        'a stored line exemption must appear in the assessment even when totals match',
        async () => {
          const id = await manual('TEST-GST-PST', PST);
          const { postingDigest } = await previewPosting(
            pool,
            world,
            issue,
            id,
          );
          await pool.query(`
            CREATE FUNCTION public.g12_omit_exemption() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN NEW.exemption_scope := NULL; NEW.exemption_reason := NULL; RETURN NEW; END $$;
            CREATE TRIGGER g12_omit_exemption BEFORE INSERT ON platform.document_tax_line_components
              FOR EACH ROW EXECUTE FUNCTION public.g12_omit_exemption()`);
          try {
            assert.match(
              await w.issue(id, '220.50', postingDigest),
              /openItemPost.unbalanced/u,
              'issue accepted a missing assessed exemption',
            );
            assert.deepEqual(await numberOfEntries(id), {
              entries: 0,
              numbers: 0,
              assessments: 0,
            });
          } finally {
            await pool.query(
              'DROP FUNCTION public.g12_omit_exemption() CASCADE',
            );
          }
          assert.equal(await w.issue(id, '220.50', postingDigest), 'succeeded');
        },
      );
      await t.test(
        'the assessed code must equal the stored line code even at identical rates',
        async () => {
          // A second catalog code has exactly the same components and rates.
          const alias = (
            await pool.query(
              `SELECT code_id FROM platform.tax_catalog_codes WHERE (tenant_id,environment_id,code)=($1,$2,'TEST-GST-PST-ALIAS')`,
              scope,
            )
          ).rows[0].code_id;
          const id = await manual();
          await pool.query(
            `CREATE FUNCTION public.g12_replace_code() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.code_id:='${alias}'; RETURN NEW; END $$`,
          );
          await pool.query(
            'CREATE TRIGGER g12_replace_code BEFORE INSERT ON platform.document_tax_lines FOR EACH ROW EXECUTE FUNCTION public.g12_replace_code()',
          );
          try {
            assert.match(
              await w.issue(id, '235.20'),
              /openItemPost.unbalanced/u,
              'issue accepted another stored tax code',
            );
            assert.deepEqual(await numberOfEntries(id), {
              entries: 0,
              numbers: 0,
              assessments: 0,
            });
          } finally {
            await pool.query(
              'DROP TRIGGER g12_replace_code ON platform.document_tax_lines',
            );
          }
        },
      );
      await t.test(
        'Billing Generate and Issue use earned lines and void mirrors each account',
        async () => {
          const { id, day } = await generated();
          const posted = [
            ['1100', null, 'D', '24402'],
            ['2100', GST, 'C', '1155'],
            ['2110', PST, 'C', '147'],
            ['4000', null, 'C', '21000'],
            ['4500', null, 'C', '2100'],
          ];
          const preview = await previewPosting(pool, world, issue, id);
          assert.equal(preview.legs.length, 5);
          const before = (
            await pool.query('SELECT ($1::date-1)::text AS day', [day])
          ).rows[0].day;
          await w.dateNote(id, before);
          assert.match(
            await w.issue(id, '244.02'),
            /openItemPost.unearnedSuppliedLine/u,
            'advance service revenue posted before the last earned day',
          );
          assert.deepEqual(await numberOfEntries(id), {
            entries: 0,
            numbers: 0,
            assessments: 0,
          });
          await w.dateNote(id, day);
          assert.equal(await w.issue(id, '244.02'), 'succeeded');
          assert.deepEqual(await legs(id), posted);
          assert.equal(
            await map(GST, accounts.get(COMPANY + '2120')!, 3, 'CAD'),
            'succeeded',
          );
          const { table } = w.physical(NOTE);
          const revision = Number(
            (
              await pool.query(
                `SELECT revision FROM ${table} WHERE record_id=$1`,
                [id],
              )
            ).rows[0].revision,
          );
          assert.equal(
            await outcome(
              world.invoke('custom_fee_note_action_void', {
                recordId: id,
                expectedRevision: revision,
                arguments: {},
              }),
            ),
            'succeeded',
          );
          assert.deepEqual(
            await legs(id, 'openItem.void'),
            posted.map(([code, q, side, amount]) => [
              code,
              q,
              side === 'D' ? 'C' : 'D',
              amount,
            ]),
          );
        },
      );
      await t.test(
        'a supplied line without an earned date cannot post',
        async () => {
          const service = await w.service(
            'Unknown earned date',
            'TEST-GST-PST',
          );
          await pool.query(
            'CREATE FUNCTION public.g12_no_earned_date() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.earned_through:=NULL; RETURN NEW; END $$',
          );
          await pool.query(
            'CREATE TRIGGER g12_no_earned_date BEFORE INSERT ON platform.open_item_supplied_lines FOR EACH ROW EXECUTE FUNCTION public.g12_no_earned_date()',
          );
          try {
            assert.equal(await w.generate(service.hire.recordId), 'succeeded');
          } finally {
            await pool.query(
              'DROP TRIGGER g12_no_earned_date ON platform.open_item_supplied_lines',
            );
          }
          const id = (await service.lines())[0]!.note;
          await w.dateNote(id);
          assert.match(
            await w.issue(id, '244.02'),
            /openItemPost.unearnedSuppliedLine/u,
            'a missing earned date credited revenue',
          );
          assert.deepEqual(await numberOfEntries(id), {
            entries: 0,
            numbers: 0,
            assessments: 0,
          });
        },
      );
      await t.test(
        'remapping between preview and issue invalidates confirmation',
        async () => {
          const version = Number(
            (
              await pool.query(
                'SELECT version FROM platform.ledger_account_maps WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
                [...scope, COMPANY],
              )
            ).rows[0].version,
          );
          assert.equal(
            await map(GST, accounts.get(COMPANY + '2120')!, version, 'CAD'),
            'succeeded',
          );
          const id = await manual();
          const stale = await previewPosting(pool, world, issue, id);
          assert.equal(
            stale.legs.find((l) => l.qualifier === GST)?.accountId,
            accounts.get(COMPANY + '2120'),
          );
          assert.equal(
            await map(GST, accounts.get(COMPANY + '2100')!, version + 1, 'CAD'),
            'succeeded',
          );
          for (const digest of [stale.postingDigest, null]) {
            assert.match(
              await w.issue(id, '235.20', digest),
              /openItemPost.previewChanged/u,
              'a stale or absent posting digest committed',
            );
            assert.deepEqual(await numberOfEntries(id), {
              entries: 0,
              numbers: 0,
              assessments: 0,
            });
          }
        },
      );
      await t.test(
        'an adopted taxed invoice voided before the seal withdraws its tax assessment',
        async () => {
          // OO-1 design read amendment 8: issued while the company had no
          // books start, adopted for its gross at C = 2026-01-14, then voided.
          const third = randomUUID();
          assert.equal(
            await outcome(
              world.invoke('legal_entity_create', {
                recordId: third,
                relations: {},
                values: {
                  'northstar.app:field.legal_entity_name': 'Adopting company',
                  'northstar.app:field.legal_entity_code': 'GSTC',
                  'northstar.app:field.legal_entity_is_default': false,
                  'northstar.app:field.legal_entity_status':
                    'northstar.app:option.legal_entity_status_active',
                },
              }),
            ),
            'succeeded',
          );
          await pool.query(
            'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES($1,$2,$3,NULL)',
            [...scope, third],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES($1,$2,$3)',
            [...scope, third],
          );
          for (const [code, kind] of [
            ['1100', 'receivable'],
            ['4000', 'revenue'],
            ['2100', 'tax_payable'],
            ['3900', 'opening_balance'],
          ] as const)
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES($1,$2,$3,gen_random_uuid(),$4,$5,$4)',
              [...scope, third, code, role(kind)],
            );
          const registration = randomUUID();
          await pool.query(
            `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
               VALUES ($1,$2,$3,gen_random_uuid(),'putRegistration',repeat('c',64),'{}')`,
            [...scope, registration],
          );
          await pool.query(
            `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
               registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-0003','2020-01-01',$4)`,
            [...scope, third, registration],
          );
          const id = await manual('TEST-GST', undefined, third);
          const { table } = w.physical(NOTE);
          const revision = async () =>
            Number(
              (
                await pool.query(
                  `SELECT revision FROM ${table} WHERE record_id=$1`,
                  [id],
                )
              ).rows[0].revision,
            );
          const { postingDigest } = await previewPosting(
            pool,
            world,
            issue,
            id,
            third,
          );
          assert.equal(await w.issue(id, '220.50', postingDigest), 'succeeded');
          assert.deepEqual(await numberOfEntries(id), {
            entries: 0,
            numbers: 1,
            assessments: 1,
          });
          await pool.query(
            "UPDATE platform.ledger_companies SET books_start='2026-01-15' WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)",
            [...scope, third],
          );
          // The executor's adopt transaction, by hand (open-item-carry-in's
          // `carry`), with the grant's receipt check off for this write only.
          const release = (
            await pool.query(
              'SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
              scope,
            )
          ).rows[0].release_id;
          const receiptTrigger = 'TRIGGER open_item_approval_grants_receipt';
          await pool.query(
            `ALTER TABLE platform.open_item_approval_grants DISABLE ${receiptTrigger}`,
          );
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            const principal = randomUUID();
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [...scope, principal],
            );
            const before = await revision();
            await client.query(
              `UPDATE ${table} SET revision=revision+1 WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`,
              [...scope, id],
            );
            const grant = randomUUID();
            await client.query(
              `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,
                   human_id,release_id,fence,operation_id,request_key,input,channel)
                 VALUES ($1,$2,$3,'northstar.openitem:capability.open_item_carry_in',$4,$4,$5,1,$6,gen_random_uuid(),$7,'UI')`,
              [
                ...scope,
                grant,
                principal,
                release,
                CARRY_IN_NOTE,
                JSON.stringify({
                  recordId: id,
                  expectedRevision: before,
                  arguments: { mode: 'adopt', outstanding: '220.50' },
                }),
              ],
            );
            await client.query(
              'UPDATE platform.open_item_approval_grants SET consumed_at=clock_timestamp(),invocation_id=gen_random_uuid(),consumed_xact=pg_current_xact_id() WHERE grant_id=$1',
              [grant],
            );
            await client.query(
              'SELECT platform.open_item_carry_in($1,$2,$3,$4)',
              [grant, release, CARRY_IN_NOTE, id],
            );
            await client.query('COMMIT');
          } catch (error) {
            await client.query('ROLLBACK');
            throw error;
          } finally {
            client.release();
            await pool.query(
              `ALTER TABLE platform.open_item_approval_grants ENABLE ${receiptTrigger}`,
            );
          }
          assert.deepEqual(await legs(id, 'openItem.carryIn'), [
            ['1100', null, 'D', '22050'],
            ['3900', null, 'C', '22050'],
          ]);
          assert.equal(
            await outcome(
              world.invoke('custom_fee_note_action_void', {
                recordId: id,
                expectedRevision: await revision(),
                arguments: {},
              }),
            ),
            'succeeded',
          );
          assert.deepEqual(await legs(id, 'openItem.carryInVoid'), [
            ['1100', null, 'C', '22050'],
            ['3900', null, 'D', '22050'],
          ]);
          const live = await pool.query(
            `SELECT a.assessment_id FROM platform.document_tax_assessments a
              WHERE a.record_id=$1 AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals x
                WHERE (x.tenant_id,x.environment_id,x.assessment_id)=(a.tenant_id,a.environment_id,a.assessment_id))`,
            [id],
          );
          assert.equal(
            live.rowCount,
            0,
            'an adopted taxed invoice voided with its tax assessment still live',
          );
        },
      );
    },
  );
});
