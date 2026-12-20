// postgres-suite: postgres-161 (estimate 200 s)
/**
 * POSTING-RULES-3 on PostgreSQL: an owner builds a posting rule with the
 * Customize form "When <record> posts to the books", publishes it, and the
 * record's steps post and reverse it; the journal is asserted line by line.
 *
 * The record type is set up through the Customize service (as the owner's
 * earlier changes would be). The rule is then chosen on the rendered
 * Customize screen: its own form's hidden inputs and offered options, the
 * values picked by their labels, submitted through the screen. Approval and
 * activation are the service's. Books, accounts and designations are rows
 * written here (the designation step is another lane's).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const DEPOSIT = `${ns}entity.custom_deposit`;
const field = (local: string) => `${ns}field.custom_deposit_${local}`;
const role = (name: string) => `northstar.ledger:role.${name}`;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const SENTENCE =
  'On Forfeit: debit Other current liability, credit Other income, both the Kept amount. Restore writes the exact opposite.';

/** The form's hidden inputs and, for each select, its options by label. */
function formOf(html: string, entityId: string) {
  const form = Array.from(
    html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu),
    (m) => m[1]!,
  ).find((candidate) =>
    candidate.includes(`data-posting-rule-form="${entityId}"`),
  );
  assert.ok(form, 'the Customize screen offers the posting rule form');
  const unescape = (value: string) =>
    value
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .replaceAll('&amp;', '&');
  const hidden = Object.fromEntries(
    Array.from(
      form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
      (m) => [m[1]!, unescape(m[2]!)],
    ),
  );
  const selects = new Map(
    Array.from(
      form.matchAll(/<select name="([^"]+)">([\s\S]*?)<\/select>/gu),
      (m) => [
        m[1]!,
        new Map(
          Array.from(
            m[2]!.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/gu),
            (o) => [unescape(o[2]!), unescape(o[1]!)],
          ),
        ),
      ],
    ),
  );
  /** The value the person picks by its label (refused if not offered). */
  const pick = (name: string, label: string) => {
    const value = selects.get(name)?.get(label);
    assert.ok(value !== undefined, `${name} does not offer “${label}”`);
    return value;
  };
  return { hidden, pick, selects };
}

test(
  'POSTING-RULES-3: an owner builds a posting rule with the Customize form, publishes it, posts and reverses',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'posting-rule-form',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'posting-rule-form',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const setUp = await service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Deposit',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                    { label: 'Received on', type: 'date', required: true },
                    { label: 'Amount', ...money, required: true },
                    { label: 'Kept', ...money, required: true },
                    { label: 'Returned', ...money },
                  ],
                },
                // A stored formula the rule does not read (review M-3).
                {
                  kind: 'addDerivedValue',
                  schemaVersion: 'v6',
                  entity: DEPOSIT,
                  value: {
                    kind: 'derived',
                    fieldId: field('returned'),
                    expression: {
                      kind: 'arithmetic',
                      operator: 'subtract',
                      left: { kind: 'field', fieldId: field('amount') },
                      right: { kind: 'field', fieldId: field('kept') },
                    },
                  },
                },
                {
                  kind: 'declareLifecycle',
                  entity: DEPOSIT,
                  initial: 'Held',
                  states: [
                    { label: 'Held' },
                    { label: 'Forfeited' },
                    { label: 'Returned' },
                  ],
                  transitions: [
                    { label: 'Forfeit', from: 'Held', to: 'Forfeited' },
                    { label: 'Return', from: 'Held', to: 'Returned' },
                    { label: 'Restore', from: 'Forfeited', to: 'Held' },
                  ],
                },
              ],
            } as never,
            'declarativeEditor',
          );
          assert.ok(setUp.status === 'drafted', JSON.stringify(setUp));
          await service.approve(setUp.patchId);
          await service.activate(setUp.patchId);

          // Books, accounts and the two roles' designations.
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              'SELECT p.tenant_id AS tenant,p.environment_id AS environment FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
              [options.tenantSlug],
            )
          ).rows[0]!;
          const trusted = async (sql: string, params: readonly unknown[]) => {
            const db = await pool.connect();
            try {
              await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [tenant, environment],
              );
              await db.query(sql, [...params]);
              await db.query('COMMIT');
            } catch (error) {
              await db.query('ROLLBACK');
              throw error;
            } finally {
              db.release();
            }
          };
          await trusted(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [COMPANY],
          );
          await trusted(
            'SELECT north_star_internal.ledger_set_books_start($1,$2)',
            [COMPANY, '2026-01-01'],
          );
          for (const [code, kind] of [
            ['2300', 'other_current_liability'],
            ['4900', 'other_income'],
          ] as const) {
            const id = randomUUID();
            await trusted(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [COMPANY, id, code, role(kind), `Account ${code}`],
            );
            await pool.query(
              'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)',
              [tenant, environment, COMPANY, role(kind), id],
            );
          }

          // The owner opens Customize and fills the form.
          const screen = await renderCustomizeScreen(
            service,
            '/?customize',
            null,
          );
          assert.equal(screen.statusCode, 200);
          assert.match(screen.html, /When Deposit posts to the books/u);
          const { hidden, pick } = formOf(screen.html, DEPOSIT);
          const choices = {
            ...hidden,
            postStep: pick('postStep', 'Forfeit'),
            reverseStep: pick('reverseStep', 'Restore'),
            dateField: pick('dateField', 'Received on'),
            currencyField: pick('currencyField', 'Currency'),
            side1: pick('side1', 'Debit'),
            role1: pick('role1', 'Other current liability'),
            amount1: pick('amount1', 'Kept'),
            side2: pick('side2', 'Credit'),
            role2: pick('role2', 'Other income'),
            amount2: pick('amount2', 'Kept'),
            side3: pick('side3', 'Not used'),
            side4: pick('side4', 'Not used'),
          };
          // A refusal names the field; nothing is recorded.
          const refused = await renderCustomizeScreen(service, '/?customize', {
            ...choices,
            postStep: '',
          });
          assert.equal(refused.statusCode, 422);
          assert.match(
            refused.html,
            /data-posting-rule-field="postStep">Choose the step that posts\.</u,
          );
          // Drafted: the preview in words, and the same sentence on the card.
          const draftedPage = await renderCustomizeScreen(
            service,
            '/?customize',
            choices,
          );
          assert.match(
            draftedPage.html,
            /data-customize-result="drafted"/u,
            draftedPage.html,
          );
          assert.ok(
            draftedPage.html.includes(
              `<p data-posting-rule-preview>${SENTENCE}</p>`,
            ),
            draftedPage.html,
          );
          assert.equal(
            draftedPage.html.split(SENTENCE).length - 1,
            2,
            'the review card does not read the same sentence',
          );
          const patchId = /data-patch-id="([^"]+)"/u.exec(
            draftedPage.html,
          )![1]!;
          await service.approve(patchId);
          assert.equal((await service.activate(patchId)).status, 'activated');
          // Published: the same place now offers to end the rule.
          assert.match(
            (await renderCustomizeScreen(service, '/?customize', null)).html,
            /End the posting rule of Deposit/u,
          );

          // The record's steps post and reverse, through the press.
          const recordId = randomUUID();
          const created = await world.invoke('custom_deposit_create', {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [field('name')]: 'Deposit',
              [field('currency')]: 'CAD',
              [field('received_on')]: '2026-12-10',
              [field('amount')]: '400',
              [field('kept')]: '150',
            },
            relations: {},
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          let revision = 1;
          const take = async (action: string) => {
            const result = await world.invoke(
              `custom_deposit_action_${action}`,
              {
                recordId,
                expectedRevision: revision,
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            revision += 1;
          };
          const journal = async () =>
            (
              await pool.query<{
                reason: string;
                lines: [string, string, string][];
              }>(
                `SELECT x.reason_code AS reason,
                      (SELECT json_agg(json_build_array(a.account_code, l.side, l.amount::text) ORDER BY l.line_number)
                         FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                        WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id)) AS lines
                 FROM platform.ledger_entries x
                WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)
                ORDER BY x.entry_number`,
                [tenant, environment, recordId],
              )
            ).rows.map((row) => [row.reason, row.lines]);
          // BATCH-249C: more deposits of the same type, each with its own
          // revision, steps, edits and journal.
          const another = async (kept: string) => {
            const id = randomUUID();
            const made = await world.invoke('custom_deposit_create', {
              recordId: id,
              legalEntityId: COMPANY,
              values: {
                [field('name')]: `Deposit ${kept}`,
                [field('currency')]: 'CAD',
                [field('received_on')]: '2026-12-11',
                [field('amount')]: '400',
                [field('kept')]: kept,
              },
              relations: {},
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            let own = 1;
            const result = async (operation: string, body: object) => {
              const answer = await world
                .invoke(operation, {
                  recordId: id,
                  expectedRevision: own,
                  ...body,
                })
                .then(
                  (r) =>
                    r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r),
                  (error: unknown) =>
                    `${String((error as { code?: string }).code ?? '')} ${String((error as Error).message)}`,
                );
              if (answer === 'succeeded') own += 1;
              return answer;
            };
            return {
              id,
              step: (action: string) =>
                result(`custom_deposit_action_${action}`, {}),
              edit: (patch: Record<string, string>) =>
                result('custom_deposit_update', { patch }),
              journal: async () =>
                (
                  await pool.query<{ reason: string }>(
                    `SELECT reason_code AS reason FROM platform.ledger_entries
                      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) ORDER BY entry_number`,
                    [tenant, environment, id],
                  )
                ).rows.map((row) => row.reason),
              returned: async () =>
                String(
                  (await world.read('custom_deposit', id)).values[
                    field('returned')
                  ],
                ),
            };
          };
          const posted = [
            [
              'postingRule.post',
              [
                ['2300', 'D', '15000'],
                ['4900', 'C', '15000'],
              ],
            ],
          ];
          await take('forfeit');
          assert.deepEqual(await journal(), posted);
          const edit = async (patch: Record<string, string>) => {
            const result = await world
              .invoke('custom_deposit_update', {
                recordId,
                expectedRevision: revision,
                patch,
              })
              .then(
                (r) =>
                  r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r),
                (error: unknown) =>
                  `${String((error as { code?: string }).code ?? '')} ${String((error as Error).message)}`,
              );
            if (result === 'succeeded') revision += 1;
            return result;
          };
          // Review M-3 ruling: a stored formula of a posted record stays as
          // it posted, and the refusal speaks of the posting rule.
          assert.match(
            await edit({ [field('amount')]: '500' }),
            /MODULE_POSTING_RULE_REFUSED This record is posted\. Take its reverse step before changing it\. \(Its posting rule keeps its stored formulas as they were when it posted\.\)/u,
            'a stored formula of a posted record was recalculated',
          );

          // BATCH-249C: under the active rule, B posts and is reversed; Z
          // takes the step with nothing to post and is held by the active
          // rule all the same.
          const reversedFirst = await another('150');
          assert.equal(await reversedFirst.step('forfeit'), 'succeeded');
          assert.equal(await reversedFirst.step('restore'), 'succeeded');
          assert.deepEqual(await reversedFirst.journal(), [
            'postingRule.post',
            'postingRule.reverse',
          ]);
          const zero = await another('0');
          assert.equal(await zero.step('forfeit'), 'succeeded');
          assert.deepEqual(await zero.journal(), [], 'a zero amount posted');
          assert.match(
            await zero.edit({ [field('kept')]: '5' }),
            /MODULE_POSTING_RULE_REFUSED This record is posted\. Take its reverse step before changing it\./u,
            'an active rule did not hold a record that posted nothing',
          );

          // The owner ends the rule from the same place; the record that
          // really posted under it stays held until its reverse step.
          const endScreen = await renderCustomizeScreen(
            service,
            '/?customize',
            null,
          );
          const end = Array.from(
            endScreen.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu),
            (m) => m[1]!,
          ).find((form) => form.includes(`data-posting-rule-end="${DEPOSIT}"`));
          assert.ok(end, 'the End form is offered');
          const ended = await renderCustomizeScreen(
            service,
            '/?customize',
            Object.fromEntries(
              Array.from(
                end.matchAll(
                  /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                ),
                (m) => [m[1]!, m[2]!],
              ),
            ),
          );
          assert.match(ended.html, /Deposit stops posting to the books\./u);
          assert.match(
            ended.html,
            /Ends the posting rule of Deposit: “Forfeit” no longer posts\. “Restore” still reverses what it posted\./u,
          );
          const endId = /data-patch-id="([^"]+)"/u.exec(ended.html)![1]!;
          await service.approve(endId);
          assert.equal((await service.activate(endId)).status, 'activated');
          assert.match(
            await edit({ [field('kept')]: '90' }),
            /MODULE_POSTING_RULE_REFUSED This record is posted\. Take its reverse step before changing it\./u,
            'a record that really posted under an ended rule was edited',
          );
          // Only the platform's freeze answers this one: the kernel compares
          // what the rule posted, and Amount is not read by it.
          assert.match(
            await edit({ [field('amount')]: '500' }),
            /MODULE_POSTING_RULE_REFUSED This record is posted\. Take its reverse step before changing it\. \(Its posting rule keeps its stored formulas as they were when it posted\.\)/u,
            'a stored formula of a record that really posted under an ended rule was recalculated',
          );
          assert.deepEqual(await journal(), posted);

          // BATCH-249C (M-3 ruling, narrowed): an ended rule holds only a
          // record whose posting is not reversed. B posted and was reversed
          // before the rule ended; its post step now posts nothing.
          assert.equal(await reversedFirst.step('forfeit'), 'succeeded');
          assert.deepEqual(await reversedFirst.journal(), [
            'postingRule.post',
            'postingRule.reverse',
          ]);
          assert.equal(
            await reversedFirst.edit({ [field('kept')]: '90' }),
            'succeeded',
            'a record whose posting was reversed before its rule ended stayed held',
          );
          assert.equal(
            await reversedFirst.edit({ [field('amount')]: '500' }),
            'succeeded',
          );
          assert.equal(await reversedFirst.returned(), '410.00');
          // Z posted nothing: no longer held once the rule ended.
          assert.equal(
            await zero.edit({ [field('kept')]: '5' }),
            'succeeded',
            'a record that posted nothing stayed held after its rule ended',
          );
          // D takes the step after the rule ended: nothing posts, nothing holds.
          const afterEnd = await another('150');
          assert.equal(await afterEnd.step('forfeit'), 'succeeded');
          assert.deepEqual(await afterEnd.journal(), []);
          assert.equal(
            await afterEnd.edit({ [field('amount')]: '450' }),
            'succeeded',
            'a record that took the step after its rule ended was held',
          );
          assert.equal(await afterEnd.returned(), '300.00');

          // The module role's one window: a boolean, scoped by the trusted
          // tenant and environment and the named company.
          const ruleId = (
            await pool.query<{ rule: string }>(
              'SELECT DISTINCT rule_id AS rule FROM platform.ledger_entries WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',
              [tenant, environment, recordId],
            )
          ).rows[0]!.rule;
          const holds = async (
            company: string,
            record: string,
            scope: readonly [string, string] = [tenant, environment],
          ) => {
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [...scope],
              );
              await db.query('SET LOCAL ROLE north_star_module_runtime');
              const answer = await db.query<{ holds: boolean | null }>(
                'SELECT north_star_internal.posting_rule_holds($1,$2,$3,$4) AS holds',
                [company, DEPOSIT, record, ruleId],
              );
              return answer.rows[0]!.holds;
            } finally {
              await db.query('ROLLBACK');
              db.release();
            }
          };
          assert.equal(await holds(COMPANY, recordId), true);
          assert.equal(await holds(COMPANY, reversedFirst.id), false);
          assert.equal(await holds(COMPANY, zero.id), false);
          assert.equal(
            await holds(randomUUID(), recordId),
            false,
            "another company's record answered that its rule holds it",
          );
          assert.equal(
            await holds(COMPANY, recordId, [randomUUID(), environment]),
            false,
            "another tenant's record answered that its rule holds it",
          );
          const privileges = (
            await pool.query<{ role: string; may: boolean }>(
              `SELECT r AS role, has_function_privilege(r, $1, 'EXECUTE') AS may
                 FROM unnest(ARRAY['north_star_module_runtime','north_star_runtime','public']) r`,
              ['north_star_internal.posting_rule_holds(uuid,text,uuid,text)'],
            )
          ).rows.map((row) => [row.role, row.may]);
          assert.deepEqual(privileges, [
            ['north_star_module_runtime', true],
            ['north_star_runtime', false],
            ['public', false],
          ]);
          assert.equal(
            (
              await pool.query<{ may: boolean }>(
                `SELECT has_function_privilege('north_star_module_runtime', $1, 'EXECUTE') AS may`,
                [
                  'north_star_internal.posting_rule_last_entry(uuid,text,uuid,text)',
                ],
              )
            ).rows[0]!.may,
            false,
            'the module role may read what a rule holds, not only whether',
          );
          await take('restore');
          assert.deepEqual(await journal(), [
            [
              'postingRule.post',
              [
                ['2300', 'D', '15000'],
                ['4900', 'C', '15000'],
              ],
            ],
            [
              'postingRule.reverse',
              [
                ['2300', 'C', '15000'],
                ['4900', 'D', '15000'],
              ],
            ],
          ]);
          // Reversed, it is free again.
          assert.equal(await edit({ [field('kept')]: '90' }), 'succeeded');
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
