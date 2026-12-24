// postgres-suite: postgres-355 (estimate 123 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import pg from 'pg';

import { ledgerRefusalSentence } from '../../apps/web/src/ledger-refusals.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import {
  PostgresTaxCatalog,
  TAX_CATALOG_BINDINGS,
  TaxCatalogRefusal,
  type TaxAction,
  type TaxReview,
} from '../../packages/postgres-provider/src/tax-catalog.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// SALES-TAX-T1 on the shipped application: rates, places, tax numbers and the
// account of each tax, entered by a person whose rights are exactly those that
// come with "Put account" (staff_selected_grants, the seat's own function).
// Every rate, name and number is invented: tax A 10 %, tax B 4 %. A bill is an
// assessment written by the owner through the engine's own function.

const NS = 'northstar.app:';
const PUT_ACCOUNT = `${NS}permission.bookkeeping_account_put`;
type Actor = 'manager' | 'buyer';

test(
  'tax settings: rates, numbers and accounts, their history and their rights',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'tax-settings',
      async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const slug = 'tax-settings';
        const app = await startComposedApplication({
          databaseUrl,
          port: 0,
          tenantSlug: slug,
        });
        const runtimePool = new pg.Pool({
          ...c,
          user: 'north_star_runtime',
          max: 6,
        });
        try {
          const world = worldOver(app.runtime, slug, databaseUrl, slug);
          const pin = (
            await pool.query<{
              tenant: string;
              environment: string;
              release: string;
            }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS environment, p.release_id AS release
                 FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id WHERE tn.slug = $1`,
              [slug],
            )
          ).rows[0]!;
          const { tenant, environment } = pin;
          const catalog = new PostgresTaxCatalog(
            runtimePool,
            new PostgresCurrentPolicyGateway(runtimePool, TAX_CATALOG_BINDINGS),
          );
          const as = <T>(
            actor: Actor,
            work: (view: RequestRuntimeView) => Promise<T>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              work,
            );
          const principalOf = (actor: Actor) =>
            as(
              actor,
              async (view) =>
                trustedContextForRequestRuntimeView(view).principalId,
            );
          /** The grants a role gets that holds exactly these permissions. */
          const grantsOf = async (permissions: string[]) =>
            (
              await pool.query<{ g: [string, string][] }>(
                `SELECT north_star_internal.staff_selected_grants(platform.document_app($1,$2,$3),$4,false) AS g`,
                [tenant, environment, pin.release, JSON.stringify(permissions)],
              )
            ).rows[0]!.g;
          const member = async (
            principal: string,
            grants: readonly (readonly [string, string])[],
            company: string | null,
            during?: TestContext,
          ) => {
            const role = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [tenant, environment, role, `tax-${role.slice(0, 8)}`],
            );
            for (const [permission, resource] of grants)
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [tenant, environment, role, permission, resource],
              );
            const membership = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)',
              [tenant, environment, membership, principal, role, company],
            );
            const end = async () => {
              await pool.query(
                'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE (tenant_id,environment_id,membership_id) = ($1,$2,$3)',
                [tenant, environment, membership],
              );
            };
            // Also when the case fails, so that the next one starts without it.
            during?.after(end);
            return end;
          };
          const review = (
            actor: Actor,
            action: TaxAction,
            proposal: Record<string, unknown>,
            company: string | null = null,
          ) =>
            as(actor, (view) =>
              catalog.review(view, action, proposal, company),
            );
          const confirm = (
            actor: Actor,
            reviewed: TaxReview,
            company: string | null = null,
          ) => as(actor, (view) => catalog.confirm(view, reviewed, company));
          const enter = async (
            action: TaxAction,
            proposal: Record<string, unknown>,
            company: string | null = null,
            actor: Actor = 'manager',
          ) =>
            confirm(
              actor,
              await review(actor, action, proposal, company),
              company,
            );
          const settings = (company: string, actor: Actor = 'manager') =>
            as(actor, (view) => catalog.readSettings(view, company));
          /** The sentence a person reads, or 'done'. */
          const said = (work: Promise<unknown>) =>
            work.then(
              () => 'done',
              (error: unknown) => {
                if (error instanceof TaxCatalogRefusal) return error.sentence;
                throw error;
              },
            );

          const company = async (code: string) => {
            const id = randomUUID();
            const made = await world.invoke('legal_entity_create', {
              recordId: id,
              relations: {},
              values: {
                [NS + 'field.legal_entity_name']: `Company ${code}`,
                [NS + 'field.legal_entity_code']: code,
                [NS + 'field.legal_entity_is_default']: false,
                [NS + 'field.legal_entity_status']:
                  NS + 'option.legal_entity_status_active',
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return id;
          };
          /** One company Task, confirmed: 'succeeded' or the refusal. */
          const task = (
            local: string,
            id: string,
            args: Record<string, string>,
            actor: Actor = 'manager',
          ) =>
            world
              .invoke(
                local,
                { recordId: id, expectedRevision: 1, arguments: args },
                { actor },
              )
              .then(
                (result) =>
                  result.outcome === 'succeeded'
                    ? 'succeeded'
                    : JSON.stringify(result),
                (error: unknown) =>
                  ledgerRefusalSentence(error) ??
                  String((error as Error).message),
              );
          const one = await company('TAXONE');
          const two = await company('TAXTWO');
          for (const id of [one, two])
            assert.equal(
              await task('bookkeeping_books_start_set', id, {
                date: '2026-01-01',
                expectedPrior: '',
              }),
              'succeeded',
            );

          /** A bill the engine assesses, in a transaction the caller ends. */
          const billIn = async (
            client: pg.PoolClient,
            bill: {
              company: string;
              code: string;
              day: string;
              base?: string;
              record?: string;
            },
          ) => {
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [tenant, environment],
            );
            return (
              await client.query<{
                r: {
                  taxTotal: string;
                  components: { componentId: string; tax: string }[];
                };
              }>(
                `SELECT north_star_internal.tax_assess_document($1,'example.bill:entity.bill',$2,gen_random_uuid(),
                   'output','charge','CAD',NULL,$3::date,2,$4,'[]') AS r`,
                [
                  bill.company,
                  bill.record ?? randomUUID(),
                  bill.day,
                  JSON.stringify([
                    {
                      lineId: randomUUID(),
                      code: bill.code,
                      base: bill.base ?? '100.00',
                    },
                  ]),
                ],
              )
            ).rows[0]!.r;
          };
          const inOwner = async <T>(
            work: (client: pg.PoolClient) => Promise<T>,
            end: 'COMMIT' | 'ROLLBACK' = 'COMMIT',
          ) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              const result = await work(client);
              await client.query(end);
              return result;
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          };
          const bill = (facts: Parameters<typeof billIn>[1]) =>
            inOwner((client) => billIn(client, facts));
          const wouldBe = async (facts: Parameters<typeof billIn>[1]) =>
            (await inOwner((client) => billIn(client, facts), 'ROLLBACK'))
              .taxTotal;
          const voidBill = (record: string) =>
            inOwner(async (client) => {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [tenant, environment],
              );
              await client.query(
                "SELECT north_star_internal.tax_withdraw_document('example.bill:entity.bill',$1,gen_random_uuid())",
                [record],
              );
            });
          const rate = (
            componentId: string,
            label: string,
            placeId: string,
            ratePercent: string,
            recoverablePercent = '0',
          ) => ({
            componentId,
            jurisdictionId: placeId,
            label,
            ratePercent,
            recoverablePercent,
          });
          const code = (
            name: string,
            effectiveFrom: string,
            components: object[],
          ) => ({
            code: name,
            label: `Code ${name}`,
            active: true,
            version: { effectiveFrom, components },
          });

          // ------------------------------------------------------- the rights
          const rights = (grants: readonly (readonly [string, string])[]) =>
            grants
              .map(([permission]) => permission)
              .filter((permission) => permission.startsWith('northstar.tax:'))
              .map((permission) => permission.split('permission.')[1]);
          await t.test(
            'the tax rights come with Put account and with nothing else',
            async () => {
              assert.deepEqual(rights(await grantsOf([PUT_ACCOUNT])), [
                'registration_read',
                'registration_write',
                'tax_catalog_read',
                'tax_catalog_write',
              ]);
              const permissions = (
                await pool.query<{ id: string }>(
                  `SELECT p->>'permissionId' AS id FROM jsonb_array_elements(platform.document_app($1,$2,$3)->'permissions') p
                    WHERE p->>'lifecycle' = 'active' AND p->>'permissionId' <> $4`,
                  [tenant, environment, pin.release, PUT_ACCOUNT],
                )
              ).rows.map((row) => row.id);
              assert.ok(permissions.length > 50);
              assert.deepEqual(
                rights(await grantsOf(permissions)),
                [],
                'a role without Put account was given a tax right',
              );
            },
          );

          // -------------------------------------------------------- the rates
          await t.test('the list starts empty', async () => {
            const read = await settings(one);
            assert.deepEqual(
              [
                read.places,
                read.taxes,
                read.codes,
                read.numbers,
                read.accounts,
              ],
              [[], [], [], [], []],
            );
          });
          const placeId = String(
            (await enter('putPlace', { label: 'Place 1' })).placeId,
          );
          const taxA = (percent = '10', label = 'Tax A') =>
            rate('tax-a', label, placeId, percent, '100');
          const taxB = (percent = '4') =>
            rate('tax-b', 'Tax B', placeId, percent);
          await enter('putCode', code('X', '2026-01-01', [taxA()]));
          const number = async (
            id: string,
            text: string,
            place = placeId,
          ): Promise<string> =>
            String(
              (
                await enter(
                  'putRegistration',
                  {
                    companyId: id,
                    jurisdictionId: place,
                    registrationNumber: text,
                    effectiveFrom: '2026-01-01',
                  },
                  id,
                )
              ).registrationId,
            );
          const numberOne = await number(one, 'ONE-111');
          const numberTwo = await number(two, 'TWO-222');
          const numbersOfTwo = [numberTwo];

          await t.test('100.00 on 31 January at 10 % is 10.00', async () => {
            assert.equal(
              await wouldBe({ company: one, code: 'X', day: '2026-01-31' }),
              '10.00',
            );
            const both = await enter(
              'putCode',
              code('X-B', '2026-01-01', [taxA(), taxB()]),
            );
            assert.equal(both.version, 1);
            assert.equal(
              await wouldBe({ company: one, code: 'X-B', day: '2026-01-31' }),
              '14.00',
            );
          });

          const issued = randomUUID();
          await t.test(
            'a rate entered again for the same day counts, the history keeps both, and an issued bill keeps its own',
            async () => {
              await bill({
                company: one,
                code: 'X',
                day: '2026-02-10',
                record: issued,
              });
              await enter('putCode', code('X', '2026-03-01', [taxA('40')]));
              const again = await review(
                'manager',
                'putCode',
                code('X', '2026-03-01', [taxA('4')]),
              );
              assert.deepEqual(
                again.replaces,
                [{ version: 2, effectiveFrom: '2026-03-01' }],
                'the review does not say which version goes out of use',
              );
              await confirm('manager', again);
              assert.equal(
                await wouldBe({ company: one, code: 'X', day: '2026-03-01' }),
                '4.00',
                'the rate entered first counted',
              );
              assert.equal(
                await wouldBe({ company: one, code: 'X', day: '2026-02-28' }),
                '10.00',
              );
              const versions = (await settings(one)).codes.find(
                (row) => row.code === 'X',
              )!.versions;
              assert.deepEqual(
                versions.map((v) => [
                  v.version,
                  v.effectiveFrom,
                  v.until,
                  v.counts,
                  v.components[0]!.ratePercent,
                ]),
                [
                  [3, '2026-03-01', null, true, '4.000000'],
                  [2, '2026-03-01', '2026-03-01', false, '40.000000'],
                  [1, '2026-01-01', '2026-03-01', true, '10.000000'],
                ],
                'the history does not show both',
              );
              const who = await principalOf('manager');
              assert.ok(versions.every((v) => v.enteredBy === who));
              const kept = await pool.query<{ tax: string; rate: string }>(
                `SELECT a.tax_total::text AS tax, p.rate_percent::text AS rate FROM platform.document_tax_assessments a
                   JOIN platform.document_tax_line_components p USING (tenant_id,environment_id,assessment_id) WHERE a.record_id = $1`,
                [issued],
              );
              assert.deepEqual(kept.rows, [
                { tax: '10.00', rate: '10.000000' },
              ]);
            },
          );
          await t.test(
            'a rate from a day a live bill already used is refused in words',
            async () => {
              assert.equal(
                await said(
                  enter('putCode', code('X', '2026-02-10', [taxA('5')])),
                ),
                'A bill dated 2026-02-10 already uses this tax code. Choose a later day.',
              );
            },
          );
          await t.test(
            'a second name for the same tax is refused in words',
            async () => {
              assert.equal(
                await said(
                  enter(
                    'putCode',
                    code('Y', '2026-01-01', [taxA('10', 'Tax Alpha')]),
                  ),
                ),
                'This tax is already named "Tax A". Use that name, or correct it first.',
                'a second name was accepted',
              );
              assert.equal(
                await said(
                  enter('putCode', code('Y', '2026-01-01', [taxA(), taxA()])),
                ),
                'The same tax is in this code twice. Take one out.',
              );
            },
          );
          await t.test(
            'one place has a tax name once, so one tax is never charged twice',
            async () => {
              const taken =
                'This place already has a tax with this name. Use that tax, or give this one another name.';
              const again = (label: string, place = placeId) =>
                rate('tax-a2', label, place, '10');
              assert.equal(
                await said(
                  enter(
                    'putCode',
                    code('Y', '2026-01-01', [taxA(), again(' tax a')]),
                  ),
                ),
                taken,
                'a second tax of one name was entered in one place',
              );
              assert.equal(
                await said(
                  enter('nameTax', { componentId: 'tax-b', label: 'TAX A' }),
                ),
                taken,
                'a second tax of one name was entered in one place',
              );
              const other = String(
                (await enter('putPlace', { label: 'Place 7' })).placeId,
              );
              assert.equal(
                await said(
                  enter(
                    'putCode',
                    code('A7', '2026-01-01', [again('Tax A', other)]),
                  ),
                ),
                'done',
              );
            },
          );
          await t.test(
            'a value only the table refuses is refused in words too',
            async () => {
              const checkCode =
                'Check the tax code: a short code in capital letters and digits, a name, and a start day.';
              const checkTaxes =
                'Check the taxes: each needs a name, a place, a rate and the share claimed back, both from 0 to 100.';
              const checkNumber =
                'Check the tax number: a number, a place and a first day, and a last day after it if there is one.';
              const day = '2026-01-01';
              for (const [proposal, sentence] of [
                [code('Y', day, [taxA('110')]), checkTaxes],
                [
                  code('Y', day, [rate('tax-y', 'Y', placeId, '1', '101')]),
                  checkTaxes,
                ],
                [
                  code('Y', day, [
                    rate('tax-y', 'Y'.repeat(121), placeId, '1'),
                  ]),
                  checkTaxes,
                ],
                [code('gst', day, [taxA()]), checkCode],
                [{ ...code('Y', day, [taxA()]), label: ' ' }, checkCode],
              ] as const)
                assert.equal(
                  await said(enter('putCode', proposal)),
                  sentence,
                  'a tax refusal came out without words',
                );
              const place = String(
                (await enter('putPlace', { label: 'Place 8' })).placeId,
              );
              const facts = {
                companyId: one,
                jurisdictionId: place,
                registrationNumber: 'ONE-8',
                effectiveFrom: day,
              };
              for (const proposal of [
                { ...facts, effectiveTo: day },
                { ...facts, effectiveTo: '2025-12-31' },
                { ...facts, registrationNumber: '8'.repeat(65) },
                { registrationId: numberOne, effectiveTo: day },
              ])
                assert.equal(
                  await said(enter('putRegistration', proposal, one)),
                  checkNumber,
                  'a tax refusal came out without words',
                );
              assert.equal(
                await said(
                  enter(
                    'correctNumber',
                    {
                      registrationId: numberOne,
                      registrationNumber: '8'.repeat(65),
                    },
                    one,
                  ),
                ),
                checkNumber,
              );
            },
          );
          await t.test(
            'an unknown place and a second place of one name are refused in words',
            async () => {
              assert.equal(
                await said(
                  enter(
                    'putCode',
                    code('Y', '2026-01-01', [
                      rate('tax-y', 'Tax Y', 'place-none', '1'),
                    ]),
                  ),
                ),
                'This place is not in the list. Enter it first.',
              );
              assert.equal(
                await said(enter('putPlace', { label: ' place 1' })),
                'There is already a place with this name. Use that one.',
                'a second place of one name was entered',
              );
            },
          );

          await t.test(
            'a number for days that already have one is refused in words',
            async () => {
              assert.equal(
                await said(number(two, 'TWO-9')),
                'This company already has a tax number for this place on some of these days. End that one first.',
              );
            },
          );

          // -------------------------------------------------- the corrections
          await t.test(
            'a mistyped name, number or place is corrected until a live bill carries it',
            async () => {
              const place = String(
                (await enter('putPlace', { label: 'Plaec 2' })).placeId,
              );
              const own = await number(one, 'ONE-31', place);
              await enter(
                'putCode',
                code('C', '2026-01-01', [rate('tax-c', 'Tax Cc', place, '10')]),
              );
              const fix = (suffix: string) =>
                [
                  [
                    'nameTax',
                    { componentId: 'tax-c', label: `Tax C${suffix}` },
                  ],
                  [
                    'correctNumber',
                    {
                      registrationId: own,
                      registrationNumber: `ONE-13${suffix}`,
                    },
                  ],
                  ['putPlace', { placeId: place, label: `Place 2${suffix}` }],
                ] as const;
              const all = async (suffix: string) => {
                const answers: string[] = [];
                for (const [action, proposal] of fix(suffix))
                  answers.push(
                    await said(
                      enter(
                        action,
                        proposal,
                        action === 'correctNumber' ? one : null,
                      ),
                    ),
                  );
                return answers;
              };
              assert.deepEqual(await all(''), ['done', 'done', 'done']);
              const read = await settings(one);
              assert.deepEqual(
                [
                  read.taxes.find((row) => row.componentId === 'tax-c')?.label,
                  read.numbers.find((row) => row.registrationId === own)
                    ?.registrationNumber,
                  read.places.find((row) => row.placeId === place)?.label,
                ],
                ['Tax C', 'ONE-13', 'Place 2'],
              );
              assert.deepEqual(
                read.history
                  .slice(0, 3)
                  .map((row) => [row.action, row.details.prior]),
                [
                  ['putPlace', { label: 'Plaec 2' }],
                  [
                    'correctNumber',
                    { registrationNumber: 'ONE-31', effectiveTo: null },
                  ],
                  ['nameTax', { label: 'Tax Cc' }],
                ],
                'the history does not keep what was corrected',
              );
              const record = randomUUID();
              await bill({
                company: one,
                code: 'C',
                day: '2026-01-31',
                record,
              });
              assert.deepEqual(
                await all('x'),
                [
                  'A bill dated 2026-01-31 carries this tax name, so it can no longer be corrected. Enter a new tax instead.',
                  'A bill dated 2026-01-31 carries this tax number, so it can no longer be corrected. End it on a day, and enter the right number from that day.',
                  'A bill dated 2026-01-31 carries this place, so its name can no longer be corrected. Enter a new place, and its taxes with it, instead.',
                ],
                'a fact on a live bill was changed',
              );
              await voidBill(record);
              assert.deepEqual(
                await all('y'),
                ['done', 'done', 'done'],
                'a voided bill still blocks a correction',
              );
            },
          );
          await t.test(
            'an ID in another spelling is the same number: a change in between is told, and the history keeps it',
            async () => {
              const bare = numberTwo.replaceAll('-', '').toUpperCase();
              const correct = (registrationId: string, text: string) =>
                [
                  'correctNumber',
                  { registrationId, registrationNumber: text },
                ] as const;
              const looked = await review(
                'manager',
                ...correct(bare, 'TWO-5'),
                two,
              );
              await enter(...correct(numberTwo, 'TWO-6'), two);
              assert.equal(
                await said(confirm('manager', looked, two)),
                'Somebody else changed this after you looked at it. Look at it again, then confirm.',
                'a change in between was overwritten unseen',
              );
              await enter(...correct(`{${bare}}`, 'TWO-7'), two);
              const place = String(
                (await enter('putPlace', { label: 'Place 6' })).placeId,
              );
              const entered = {
                jurisdictionId: place,
                registrationNumber: 'TWO-66',
                effectiveFrom: '2026-01-01',
              };
              const made = await enter(
                'putRegistration',
                { ...entered, companyId: `{${two.toUpperCase()}}` },
                two,
              );
              numbersOfTwo.push(String(made.registrationId));
              const kept = (await settings(two)).history;
              assert.deepEqual(
                [kept[0]!.details, kept[2]!.details],
                [
                  { ...entered, companyId: two },
                  {
                    registrationId: numberTwo,
                    registrationNumber: 'TWO-7',
                    prior: { registrationNumber: 'TWO-6', effectiveTo: null },
                  },
                ],
                'an ID was kept in the spelling it was typed in',
              );
              // What was kept before this rule is compared as an ID as well.
              const older = {
                registrationId: bare,
                registrationNumber: 'TWO-0',
              };
              await pool.query(
                `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
                   VALUES ($1,$2,gen_random_uuid(),gen_random_uuid(),'correctNumber','older',$3),
                          ($1,$2,gen_random_uuid(),gen_random_uuid(),'putRegistration','older',$4)`,
                [
                  tenant,
                  environment,
                  JSON.stringify(older),
                  JSON.stringify({ companyId: two.replaceAll('-', '') }),
                ],
              );
              const olderShown = (id: string) =>
                settings(id).then(
                  (read) =>
                    read.history.filter(
                      (row) =>
                        row.details.registrationId === bare ||
                        row.details.companyId === two.replaceAll('-', ''),
                    ).length,
                );
              assert.deepEqual(
                [await olderShown(two), await olderShown(one)],
                [2, 0],
                'the history compares the spelling of an ID',
              );
              const state = await pool.query<{ s: object }>(
                "SELECT north_star_internal.tax_subject_state($1,$2,'correctNumber',$3) AS s",
                [tenant, environment, JSON.stringify(older)],
              );
              assert.deepEqual(
                state.rows[0]!.s,
                { registrationNumber: 'TWO-7', effectiveTo: null },
                'the stored number is looked up by the spelling of its ID',
              );
            },
          );
          await t.test(
            'a correction waits for a bill being issued, and then finds it',
            async () => {
              // One kind at a time, each with a bill of its own: only one catalog
              // change runs at once, so together one would wait for another.
              for (const kind of ['name', 'number', 'place'] as const) {
                const place = String(
                  (await enter('putPlace', { label: `Waits for ${kind}` }))
                    .placeId,
                );
                const own = await number(one, `ONE-3 ${kind}`, place);
                const tax = `tax-w-${kind}`;
                await enter(
                  'putCode',
                  code(`W-${kind.toUpperCase()}`, '2026-01-01', [
                    rate(tax, 'Tax W', place, '10'),
                  ]),
                );
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await billIn(client, {
                    company: one,
                    code: `W-${kind.toUpperCase()}`,
                    day: '2026-01-31',
                  });
                  const id = kind === 'number' ? one : null;
                  const reviewed =
                    kind === 'name'
                      ? await review('manager', 'nameTax', {
                          componentId: tax,
                          label: 'Tax V',
                        })
                      : kind === 'number'
                        ? await review(
                            'manager',
                            'correctNumber',
                            {
                              registrationId: own,
                              registrationNumber: 'ONE-4',
                            },
                            id,
                          )
                        : await review('manager', 'putPlace', {
                            placeId: place,
                            label: 'Place 3',
                          });
                  const answer = said(confirm('manager', reviewed, id));
                  assert.equal(
                    await Promise.race([
                      answer,
                      new Promise((resolve) =>
                        setTimeout(resolve, 500, 'waiting'),
                      ),
                    ]),
                    'waiting',
                    `a correction slipped past a bill being issued (${kind})`,
                  );
                  await client.query('COMMIT');
                  assert.match(
                    await answer,
                    /^A bill dated 2026-01-31 carries/u,
                    `a correction slipped past a bill being issued (${kind})`,
                  );
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              }
            },
          );

          // ----------------------------------------------- who may do what
          const buyer = await principalOf('buyer');
          // The local demo gives every actor its full role, Put account included.
          // From here on the buyer is the buyer, and holds only what a case gives.
          await pool.query(
            'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE (tenant_id,environment_id) = ($1,$2) AND principal_id = ANY($3)',
            [tenant, environment, [buyer]],
          );
          const signedInOnly = await grantsOf([]);
          assert.deepEqual(rights(signedInOnly), []);
          await member(buyer, signedInOnly, null);
          const refusedWrites = async (actor: Actor) => {
            const answers: string[] = [];
            for (const [action, proposal] of [
              ['putCode', code('Z', '2026-01-01', [taxA()])],
              ['putPlace', { label: 'Place 9' }],
              ['nameTax', { componentId: 'tax-b', label: 'Tax Bb' }],
              [
                'putRegistration',
                {
                  companyId: one,
                  jurisdictionId: placeId,
                  registrationNumber: 'ONE-9',
                  effectiveFrom: '2025-01-01',
                  effectiveTo: '2025-06-01',
                },
              ],
              [
                'correctNumber',
                { registrationId: numberOne, registrationNumber: 'ONE-9' },
              ],
            ] as const)
              answers.push(await said(enter(action, proposal, one, actor)));
            return answers;
          };
          const mayNot = Array<string>(5).fill(
            "You may not change this tax setting. A tax number needs the right to set up that company's accounts. Rates, taxes and places are shared by all your companies, so they need that right for all of them at once. Ask the person who sets up your accounts.",
          );
          await t.test(
            'a clerk without the right reads a sentence, on every write and on the page',
            async () => {
              assert.deepEqual(await refusedWrites('buyer'), mayNot);
              assert.equal(
                await said(settings(one, 'buyer')),
                'You may not see the tax settings of this company. Ask the person who sets up your accounts.',
              );
            },
          );
          await t.test(
            'a person who may only read sees the settings, not the accounts, and writes nothing',
            async (within) => {
              await member(
                buyer,
                ['tax_catalog_read', 'registration_read'].map((name) => [
                  `northstar.tax:permission.${name}`,
                  'northstar.tax:capability.tax_catalog',
                ]),
                null,
                within,
              );
              const read = await settings(one, 'buyer');
              assert.ok(read.codes.length > 0);
              assert.equal(
                read.accounts,
                null,
                'the accounts show to a person without the right',
              );
              assert.deepEqual(await refusedWrites('buyer'), mayNot);
            },
          );
          await t.test(
            'whoever may put accounts in one company enters its numbers, and no shared rate',
            async (within) => {
              await member(buyer, await grantsOf([PUT_ACCOUNT]), one, within);
              const place = String(
                (await enter('putPlace', { label: 'Place 4' })).placeId,
              );
              const proposal = (id: string) => ({
                companyId: id,
                jurisdictionId: place,
                registrationNumber: 'N-4',
                effectiveFrom: '2026-01-01',
              });
              assert.equal(
                await said(
                  enter('putRegistration', proposal(one), one, 'buyer'),
                ),
                'done',
              );
              assert.equal(
                await said(
                  enter('putRegistration', proposal(two), two, 'buyer'),
                ),
                mayNot[0],
                'a number was entered for another company',
              );
              assert.equal(
                await said(
                  enter(
                    'correctNumber',
                    { registrationId: numberTwo, registrationNumber: 'T-1' },
                    one,
                    'buyer',
                  ),
                ),
                mayNot[0],
                "another company's number was corrected",
              );
              assert.equal(
                await said(
                  enter(
                    'putCode',
                    code('Z', '2026-01-01', [taxA()]),
                    null,
                    'buyer',
                  ),
                ),
                mayNot[0],
              );
              assert.notEqual(
                await said(settings(two, 'buyer')),
                'done',
                "another company's settings were read",
              );
              // The database itself, without the gateway in front of it.
              const client = await runtimePool.connect();
              try {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                  [tenant, environment, buyer],
                );
                await assert.rejects(
                  client.query('SELECT platform.tax_settings_read($1)', [two]),
                  /tax\.readUnavailable/u,
                  "another company's settings were read",
                );
                const accounts = async (id: string) =>
                  (
                    await client.query<{ a: unknown }>(
                      'SELECT platform.ledger_tax_accounts($1) AS a',
                      [id],
                    )
                  ).rows[0]!.a;
                assert.deepEqual(await accounts(one), []);
                assert.equal(
                  await accounts(two),
                  null,
                  "another company's accounts were read",
                );
              } finally {
                client.release(true);
              }
            },
          );
          const endBookkeeper = await member(
            buyer,
            await grantsOf([PUT_ACCOUNT, `${NS}permission.legal_entity_read`]),
            null,
          );
          await t.test(
            'two people at once: one wins, the other is told',
            async () => {
              const changed =
                'Somebody else changed this after you looked at it. Look at it again, then confirm.';
              const race = async (
                action: TaxAction,
                proposals: readonly [
                  Record<string, unknown>,
                  Record<string, unknown>,
                ],
                id: string | null = null,
              ) => {
                const reviewed = [
                  await review('manager', action, proposals[0], id),
                  await review('buyer', action, proposals[1], id),
                ] as const;
                const answers = await Promise.all([
                  said(confirm('manager', reviewed[0], id)),
                  said(confirm('buyer', reviewed[1], id)),
                ]);
                assert.deepEqual(
                  answers.sort(),
                  [changed, 'done'],
                  `the second person was not told (${action})`,
                );
              };
              await race('putCode', [
                code('X-B', '2026-05-01', [taxA('11')]),
                code('X-B', '2026-05-01', [taxA('12')]),
              ]);
              await race('putCode', [
                code('NEW', '2026-05-01', [taxA()]),
                code('NEW', '2026-05-01', [taxB()]),
              ]);
              await enter(
                'putCode',
                code('N', '2026-01-01', [rate('tax-n', 'Tax N', placeId, '1')]),
              );
              await race('nameTax', [
                { componentId: 'tax-n', label: 'Tax M' },
                { componentId: 'tax-n', label: 'Tax O' },
              ]);
              await race(
                'correctNumber',
                [
                  { registrationId: numberTwo, registrationNumber: 'TWO-3' },
                  { registrationId: numberTwo, registrationNumber: 'TWO-4' },
                ],
                two,
              );
            },
          );

          // ------------------------------------------------- the tax accounts
          const put = (
            id: string,
            args: Record<string, string>,
            actor: Actor = 'manager',
          ) =>
            task(
              'bookkeeping_account_put',
              id,
              {
                code: '2200',
                kind: 'tax_payable',
                label: 'Tax collected',
                active: 'yes',
                expectedLabel: '',
                expectedActive: '',
                ...args,
              },
              actor,
            );
          await t.test(
            'Put account chooses the account of one tax, in one company only',
            async () => {
              const collected = {
                taxId: 'tax-a',
                taxUse: 'collected',
                expectedTaxAccount: '',
              };
              assert.equal(await put(one, collected, 'buyer'), 'succeeded');
              assert.equal(
                await put(one, {
                  code: '1300',
                  kind: 'tax_recoverable',
                  label: 'Tax paid',
                  ...collected,
                  taxUse: 'paid',
                }),
                'succeeded',
              );
              assert.deepEqual((await settings(one)).accounts, [
                {
                  taxId: 'tax-a',
                  taxUse: 'collected',
                  currency: null,
                  code: '2200',
                  label: 'Tax collected',
                  active: true,
                },
                {
                  taxId: 'tax-a',
                  taxUse: 'paid',
                  currency: null,
                  code: '1300',
                  label: 'Tax paid',
                  active: true,
                },
              ]);
              assert.deepEqual(
                (await settings(two)).accounts,
                [],
                "another company's tax account shows",
              );
              const bound = await pool.query(
                `SELECT b.company_id AS company, b.role_id AS role, b.qualifier FROM platform.ledger_account_bindings b
                  WHERE b.tenant_id = $1 AND b.qualifier IS NOT NULL ORDER BY role_id`,
                [tenant],
              );
              assert.deepEqual(bound.rows, [
                {
                  company: one,
                  role: 'northstar.ledger:role.tax_payable',
                  qualifier: 'tax-a',
                },
                {
                  company: one,
                  role: 'northstar.ledger:role.tax_recoverable',
                  qualifier: 'tax-a',
                },
              ]);
              // A second person who still sees "none chosen" is told.
              assert.match(
                await put(one, { ...collected, code: '2201', label: 'Other' }),
                /^Somebody else chose the account for this tax/u,
                'a changed account was replaced unseen',
              );
              assert.equal(
                await put(one, {
                  ...collected,
                  code: '2201',
                  label: 'Other',
                  expectedTaxAccount: '2200',
                }),
                'succeeded',
              );
            },
          );
          await t.test(
            'only the two tax roles, a known tax and an active account are accepted',
            async () => {
              const args = {
                code: '2300',
                label: 'New',
                taxId: 'tax-b',
                taxUse: 'collected',
                expectedTaxAccount: '',
              };
              assert.match(
                await put(one, { ...args, kind: 'revenue' }),
                /^Tax you collect needs an account of the kind/u,
                'an account of another kind was chosen for a tax',
              );
              assert.match(
                await put(one, { ...args, taxUse: 'paid' }),
                /^Tax you collect needs an account of the kind/u,
              );
              assert.match(
                await put(one, { ...args, taxId: 'tax-none' }),
                /^This tax is not in the list/u,
                'an unknown tax was given an account',
              );
              assert.match(
                await put(one, { ...args, active: 'no' }),
                /^The account for a tax must be active/u,
                'a switched-off account was chosen for a tax',
              );
              assert.match(
                await put(one, { ...args, taxUse: 'revenue' }),
                /ledger\.invalidOperation/u,
              );
              await endBookkeeper();
              assert.match(
                await put(one, args, 'buyer'),
                /current policy denied/u,
                'a clerk chose a tax account',
              );
            },
          );

          // ----------------------------------------- what never shows elsewhere
          await t.test(
            'the number, accounts and history of one company never show for the other',
            async () => {
              const [first, second] = [
                await settings(one),
                await settings(two),
              ];
              const text = JSON.stringify(second);
              assert.deepEqual(
                second.numbers.map((row) => row.registrationId).sort(),
                numbersOfTwo.sort(),
                "another company's number shows",
              );
              assert.ok(
                first.numbers.every(
                  (r) => !numbersOfTwo.includes(r.registrationId),
                ),
              );
              assert.ok(
                !/ONE-|N-4/u.test(text),
                "company one's number shows for company two",
              );
              assert.ok(
                !/TWO-/u.test(JSON.stringify(first)),
                "company two's number shows for company one",
              );
              // The shared rates are the same for both.
              assert.deepEqual(first.codes, second.codes);
            },
          );
          await t.test(
            'another customer reads and writes none of it',
            async () => {
              const other = {
                tenant: randomUUID(),
                environment: randomUUID(),
                principal: randomUUID(),
                role: randomUUID(),
              };
              await pool.query(
                'INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)',
                [other.tenant, `other-${other.tenant}`],
              );
              await pool.query(
                "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'other')",
                [other.tenant, other.environment],
              );
              await pool.query(
                "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'books')",
                [other.tenant, other.environment, other.role],
              );
              for (const [permission, resource] of await grantsOf([
                PUT_ACCOUNT,
              ]))
                await pool.query(
                  'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                  [
                    other.tenant,
                    other.environment,
                    other.role,
                    permission,
                    resource,
                  ],
                );
              await pool.query(
                'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
                [other.tenant, other.environment, other.principal, other.role],
              );
              const pending = await review('manager', 'putPlace', {
                label: 'Place 5',
              });
              const client = await runtimePool.connect();
              try {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                  [other.tenant, other.environment, other.principal],
                );
                const read = (
                  await client.query<{
                    s: Record<string, unknown>;
                    a: unknown;
                  }>(
                    'SELECT platform.tax_settings_read($1) AS s, platform.ledger_tax_accounts($1) AS a',
                    [one],
                  )
                ).rows[0]!;
                assert.deepEqual(
                  read,
                  {
                    s: {
                      companyId: one,
                      places: [],
                      taxes: [],
                      codes: [],
                      numbers: [],
                      history: [],
                    },
                    a: [],
                  },
                  "another customer read this one's tax settings",
                );
                await assert.rejects(
                  client.query('SELECT platform.tax_confirm($1,$2)', [
                    pending.reviewId,
                    pending.digest,
                  ]),
                  /tax\.reviewUnavailable/u,
                );
              } finally {
                await client.query('RESET ALL');
                client.release(true);
              }
              const may = await inOwner(async (owner) => {
                await owner.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [other.tenant, other.environment, other.principal],
                );
                return (
                  await owner.query<{ may: boolean }>(
                    "SELECT north_star_internal.tax_may_write('correctNumber',$1) AS may",
                    [JSON.stringify({ registrationId: numberOne })],
                  )
                ).rows[0]!.may;
              }, 'ROLLBACK');
              assert.equal(
                may,
                false,
                "another customer may change this one's number",
              );
            },
          );
        } finally {
          await runtimePool.end();
          await app.close();
        }
      },
    );
  },
);
