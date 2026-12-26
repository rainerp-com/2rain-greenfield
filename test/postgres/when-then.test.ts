// postgres-suite: postgres-648 (estimate 120 s)
/**
 * FACTS-OF-DATES-1 on PostgreSQL: a rule about a link. A quote for a customer
 * needs a customer, one for ourselves must have none; a workshop's visit for a
 * repair needs a job in the right stage, and leaves only for a checked one.
 * The form, an import and the assistant get the same answer, and a job a
 * person may not read is never told. Test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import { importPage } from '../helpers/own-numbering-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { field, N, relation } from '../helpers/proof-names.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';
import {
  JOB,
  QUOTE,
  VISIT,
  WHEN_THEN_STEPS,
} from '../helpers/when-then-steps.js';

const HEADERS = { cookie: 'northstar-demo-actor=manager' };
const NEEDS = 'When “For” is “Customer”, “Customer” must be filled in.';
const NONE = 'When “For” is “Ourselves”, “Customer” must be empty.';
const REASON = 'When “For” is “Ourselves”, “Reason” must be filled in.';
const STAGE =
  'When “Kind” is “Repair” or “Test”, the record behind “Work” must be in “Open”.';

test('when …, then …', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'when-then',
    async ({ connection: c, pool }) => {
      const made = composeSteps(WHEN_THEN_STEPS);
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'when-then',
        compiledApplication: initialOf(made, (authored) =>
          importPage(authored, QUOTE, ['name', 'for', 'reason']),
        ).compiled,
        port: 0,
        documentDemoScanner: true,
      });
      const world = worldOver(app.runtime, String(c.database));
      const option = (type: string, choice: string, label: string) => {
        const found = (
          made.authored.fields as {
            fieldId: string;
            fieldType: { options?: { optionId: string; label: string }[] };
          }[]
        )
          .find(({ fieldId }) => fieldId === field(`${type}_${choice}`))!
          .fieldType.options!.find((one) => one.label === label)!;
        return found.optionId;
      };
      /** One save of a new record: its ID, or the sentence it is refused with. */
      const save = async (
        type: string,
        values: Record<string, string | boolean>,
        links: Record<string, string> = {},
        channel: 'UI' | 'AGENT' = 'UI',
      ) => {
        const recordId = randomUUID();
        const said = await outcome(
          world.invoke(
            `${type}_create`,
            {
              recordId,
              ...(type !== 'party' && { legalEntityId: COMPANY }),
              values: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [
                  field(`${type}_${k}`),
                  v,
                ]),
              ),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  relation(`${type}_${k}`),
                  v,
                ]),
              ),
            },
            { channel },
          ),
        );
        return said === 'succeeded' ? { recordId } : said;
      };
      const saved = async (...args: Parameters<typeof save>) => {
        const done = await save(...args);
        assert.ok(typeof done === 'object', String(done));
        return done.recordId;
      };
      const refused = async (sentence: string, promise: Promise<unknown>) => {
        const said = await promise;
        assert.ok(
          typeof said === 'string' && said.includes(sentence),
          `${JSON.stringify(said)}\nnot: ${sentence}`,
        );
      };
      const on = async (type: string, id: string, more: object) =>
        ({
          recordId: id,
          expectedRevision: (await world.read(type, id)).revision,
          ...more,
        }) as never;
      const edit = async (type: string, id: string, patch: object) =>
        outcome(world.invoke(`${type}_update`, await on(type, id, { patch })));
      const move = async (type: string, id: string, action: string) =>
        outcome(
          world.invoke(`${type}_action_${action}`, await on(type, id, {})),
        );
      const FOR = {
        customer: option(QUOTE, 'for', 'Customer'),
        ourselves: option(QUOTE, 'for', 'Ourselves'),
      };
      try {
        const alder = await saved('party', { number: 'C-1', name: 'Alder' });

        await t.test('for a customer, for ourselves', async () => {
          for (const channel of ['UI', 'AGENT'] as const) {
            await refused(
              NEEDS,
              save(QUOTE, { name: 'A', for: FOR.customer }, {}, channel),
            );
            await refused(
              NONE,
              save(
                QUOTE,
                { name: 'B', for: FOR.ourselves, reason: 'Stock' },
                { customer: alder },
                channel,
              ),
            );
            await refused(
              REASON,
              save(QUOTE, { name: 'C', for: FOR.ourselves }, {}, channel),
            );
          }
          const theirs = await saved(
            QUOTE,
            { name: 'D', for: FOR.customer },
            { customer: alder },
          );
          const ours = await saved(QUOTE, {
            name: 'E',
            for: FOR.ourselves,
            reason: 'Stock',
          });
          // Nothing chosen: neither rule asks anything until the record moves.
          const open = await saved(QUOTE, { name: 'F' });
          await refused('“Send” waits:', move(QUOTE, open, 'send'));
          // The same on a change of the choice.
          const choice = field(`${QUOTE}_for`);
          await refused(NEEDS, edit(QUOTE, ours, { [choice]: FOR.customer }));
          await refused(
            NONE,
            edit(QUOTE, theirs, {
              [choice]: FOR.ourselves,
              [field(`${QUOTE}_reason`)]: 'Stock',
            }),
          );
          assert.equal(
            await edit(QUOTE, theirs, { [field(`${QUOTE}_name`)]: 'D2' }),
            'succeeded',
          );
          assert.equal(await move(QUOTE, theirs, 'send'), 'succeeded');
        });

        await t.test(
          'a button is there only while its facts hold, and a press asks again',
          async () => {
            const page = async (id: string) => {
              const url = new URL('/', app.baseUrl);
              url.searchParams.set('surface', `${N}surface.${QUOTE}_detail`);
              url.searchParams.set('record', id);
              url.searchParams.set(
                `${N}parameter.${QUOTE}_get_legal_entity_scope`,
                COMPANY,
              );
              return (await fetch(url, { headers: HEADERS })).text();
            };
            const press = async (id: string, channel: 'UI' | 'AGENT' = 'UI') =>
              outcome(
                world.invoke(
                  (
                    made.authored.documentGenerations as {
                      operationId: string;
                    }[]
                  )[0]!.operationId.split(':operation.')[1]!,
                  await on(QUOTE, id, {}),
                  { channel },
                ),
              );
            const theirs = await saved(
              QUOTE,
              { name: 'K', for: FOR.customer },
              { customer: alder },
            );
            const open = await saved(QUOTE, { name: 'L' });
            const named = await saved(
              QUOTE,
              { name: 'M' },
              { customer: alder },
            );
            assert.match(await page(theirs), /Make work/u);
            for (const other of [open, named]) {
              assert.doesNotMatch(await page(other), /Make work/u);
              for (const channel of ['UI', 'AGENT'] as const)
                assert.match(
                  await press(other, channel),
                  /“Make work” is there only while “For” is “Customer” and “Customer” is filled in\./u,
                );
            }
            assert.equal(await press(theirs), 'succeeded');
            const works = await world.list(`${N}query.${JOB}_list`);
            assert.deepEqual(
              works.map(({ values }) => values[field(`${JOB}_name`)]),
              ['K'],
            );
          },
        );

        await t.test(
          'the form says each rule beside its field and its link before anything is saved',
          async () => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${N}surface.${QUOTE}_form`);
            url.searchParams.set(
              `${N}parameter.${QUOTE}_get_legal_entity_scope`,
              COMPANY,
            );
            const html = await (await fetch(url, { headers: HEADERS })).text();
            const plain = html.replace(/&quot;/gu, '"');
            assert.match(
              plain,
              /When “For” is “Customer”, “Customer” must be filled in\. When “For” is “Ourselves”, “Customer” must be empty\./u,
            );
            assert.match(
              plain,
              /When “For” is “Ourselves”, “Reason” must be filled in\./u,
            );
          },
        );

        await t.test('an import gets the same answer, row by row', async () => {
          const target = `${N}surface.${QUOTE}_import`;
          type View = Parameters<
            Parameters<typeof app.runtime.entry.run>[1]
          >[0];
          const at = <T>(run: (view: View) => Promise<T>) =>
            app.runtime.entry.run({ headers: HEADERS }, run);
          const submit = (form: Record<string, string>) =>
            at((view) =>
              app.runtime.recordImports!.submit(
                view,
                target,
                COMPANY,
                form,
                app.runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
            );
          const job = await submit({
            importAction: 'upload',
            artifact: Buffer.from(
              `Name,For,Reason\r\nG,${FOR.ourselves},Stock\r\nH,${FOR.customer},\r\nI,${FOR.ourselves},\r\n`,
            ).toString('base64'),
          });
          await submit({
            importAction: 'rehearse',
            ...job,
            revision: '1',
            'column-1': field(`${QUOTE}_name`),
            'column-2': field(`${QUOTE}_for`),
            'column-3': field(`${QUOTE}_reason`),
          });
          const review = await at((view) =>
            app.runtime.recordImports!.read(view, target, COMPANY, job.jobId),
          );
          const text = JSON.stringify(review);
          assert.ok(text.includes(NEEDS), text);
          assert.ok(text.includes(REASON), text);
        });

        await t.test(
          'a repair needs a job in the right stage, and leaves for a checked one',
          async () => {
            const kind = (label: string) => option(VISIT, 'kind', label);
            const work = await saved(JOB, { name: 'Pump house' });
            await refused(
              STAGE,
              save(VISIT, { name: 'V1', kind: kind('Repair') }),
            );
            assert.ok(await saved(VISIT, { name: 'V2', kind: kind('Advice') }));
            await refused(
              STAGE,
              save(VISIT, { name: 'V3', kind: kind('Repair') }, { work }),
            );
            assert.equal(await move(JOB, work, 'agree'), 'succeeded');
            const visit = await saved(
              VISIT,
              { name: 'V3', kind: kind('Repair') },
              { work },
            );
            await refused('“Go” waits:', move(VISIT, visit, 'go'));
            assert.equal(
              await edit(JOB, work, { [field(`${JOB}_checked`)]: true }),
              'succeeded',
            );
            assert.equal(await move(VISIT, visit, 'go'), 'succeeded');
            const second = await saved(
              VISIT,
              { name: 'V4', kind: kind('Test') },
              { work },
            );
            assert.equal(await move(JOB, work, 'finish'), 'succeeded');
            await refused(
              STAGE,
              save(VISIT, { name: 'V5', kind: kind('Test') }, { work }),
            );
            // The job was finished later: the visit it had stays, and is asked
            // again when its own kind changes.
            assert.equal(
              await edit(VISIT, second, { [field(`${VISIT}_name`)]: 'V4b' }),
              'succeeded',
            );
            await refused(
              STAGE,
              edit(VISIT, second, { [field(`${VISIT}_kind`)]: kind('Repair') }),
            );
          },
        );

        await t.test(
          'a job a person may not read is never told, filled or not',
          async () => {
            const kind = (label: string) => option(VISIT, 'kind', label);
            const secret = await saved(JOB, { name: 'SECRET' });
            const visit = await saved(VISIT, { name: 'W1' }, { work: secret });
            const { rowCount } = await pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
                WHERE permission_id = $1 AND revoked_at IS NULL`,
              [`${N}permission.${JOB}_read`],
            );
            assert.ok(rowCount, 'people could read jobs');
            const linked = await save(
              VISIT,
              { name: 'W2', kind: kind('Repair') },
              { work: secret },
            );
            const bare = await save(VISIT, {
              name: 'W3',
              kind: kind('Repair'),
            });
            for (const said of [linked, bare]) {
              assert.equal(typeof said, 'string', JSON.stringify(said));
              assert.doesNotMatch(String(said), /SECRET|Asked,/u);
            }
            const go = await move(VISIT, visit, 'go');
            assert.match(go, /“Go” waits:/u);
            assert.doesNotMatch(go, /SECRET/u);
            // Filled in or empty is the record's own and answers for everybody.
            const quote = await saved(QUOTE, {
              name: 'J',
              for: FOR.ourselves,
              reason: 'Own use',
            });
            assert.ok(quote);
          },
        );
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
