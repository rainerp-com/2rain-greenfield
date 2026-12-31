// postgres-suite: postgres-410 (estimate 66 s)
/**
 * OUTSIDE-1-A4 on PostgreSQL: words an action asks a person to agree to. The
 * very words that were shown are kept, with who and when, in the change document
 * of that action; other words, another record, another company and whoever is no
 * person on a page agree to nothing; a new text asks anew and an old yes keeps
 * its own. Made-up types only; no code names them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  WORDS_READ,
  type WordsAsked,
} from '../../packages/canonical-model/src/words-agreed.js';
import { consentDigest } from '../../packages/postgres-provider/src/signature-receipt.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type TrustedInvocationChannel,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { inOrder, KILN, THREE } from '../helpers/approval-steps-design.js';
import { withKilns, type Run } from '../helpers/approval-steps-world.js';
import {
  asks,
  compares,
  field,
  money,
  operation,
  own,
  relation,
  ZIBBET,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';

const TERMS =
  'You bring the Zibbet back clean, dry and on the day agreed.\nDamage is yours.';
const LATER = 'You bring the Zibbet back clean, dry and before noon.';
const words = (title: string, text: string) => ({
  kind: 'wordsAgreed',
  title,
  text,
});
const SEND = operation('custom_zibbet_action_send');
const FINISH = operation('custom_zibbet_action_finish');
const HAND_IN = operation('custom_zibbet_action_hand_in');
const AGREE = operation('custom_kiln_order_action_agree');
const FEE_ABOVE = (value: string) =>
  compares(own('custom_zibbet_fee'), 'greaterThan', money(value));
const DESIGN = [
  inOrder(THREE),
  ...ZIBBET_DESIGN,
  {
    kind: 'extendLifecycle',
    entity: ZIBBET,
    states: [{ label: 'Handed in' }],
    transitions: [
      {
        label: 'Hand in',
        from: 'Draft',
        to: 'Handed in',
        asks: [field('custom_zibbet_fee')],
      },
    ],
  },
  {
    kind: 'extendLifecycle',
    entity: ZIBBET,
    states: [],
    transitions: [{ label: 'Take back', from: 'Sent', to: 'Draft' }],
  },
  asks(words('Terms', TERMS)),
  // Its page shows its changes: there an old yes is read.
  { kind: 'declareChangeHistory', entity: ZIBBET, show: true },
  asks(
    words('Deposit', 'The deposit comes back after a check.'),
    FEE_ABOVE('1000'),
  ),
  // An action that writes what its condition goes by.
  asks(
    words('Fee', 'The fee is not paid back in any case.'),
    FEE_ABOVE('100'),
    {
      action: 'Hand in',
    },
  ),
  // One with a step of its own.
  {
    kind: 'addLinkedStep',
    entity: ZIBBET,
    action: 'Finish',
    link: relation('custom_zibbet_plonk'),
    operation: operation('custom_plonk_action_agree'),
  },
  asks(words('End', 'With this the hire has ended for both.'), undefined, {
    action: 'Finish',
  }),
  // And one that waits for an approval.
  {
    kind: 'guardMove',
    entity: KILN,
    action: 'Agree',
    requires: words('Firing', 'What cracks in the kiln is nobody’s fault.'),
  },
];
interface Kept {
  readonly fieldId: string;
  readonly who: string;
  readonly words: Parameters<typeof consentDigest>[0];
}

test('words agreed to', { timeout: 900_000 }, async (t) => {
  await withKilns(
    'words-agreed',
    async (w) => {
      const { runtime } = w.app;
      const world = worldOver(runtime, String(w.connection.database));
      const manager: Run = (run) =>
        runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          run,
        );
      const made = async (
        values: Readonly<Record<string, string>> = {},
        links: Readonly<Record<string, string>> = {},
      ) =>
        (
          await world.create(
            'custom_zibbet',
            { name: 'Z', fee: '1', ...values },
            links,
          )
        ).recordId;
      const asked = (
        operationId: string,
        recordId: string,
        who: Run = manager,
        company: string = COMPANY,
      ): Promise<readonly WordsAsked[]> =>
        who((view) =>
          runtime.operationGateway.previewWords(
            view as never,
            operationId,
            recordId,
            company,
          ),
        );
      const local = (operationId: string) =>
        operationId === AGREE ? 'custom_kiln_order' : 'custom_zibbet';
      /** The press as the page sends it: what was ticked, by its digest. */
      const press = async (
        operationId: string,
        recordId: string,
        ticked: readonly string[],
        {
          who = manager,
          channel = 'UI',
          args,
          company = COMPANY,
          revision,
        }: {
          readonly who?: Run;
          readonly channel?: TrustedInvocationChannel;
          readonly args?: Readonly<Record<string, string>>;
          readonly company?: string;
          /** Given where the ID alone does not say which record. */
          readonly revision?: number;
        } = {},
      ): Promise<string> => {
        const input = {
          recordId,
          expectedRevision:
            revision ??
            (await world.read(local(operationId), recordId)).revision,
          ...(args && { arguments: args }),
          ...(ticked.length && { [WORDS_READ]: [...ticked] }),
        };
        return who((view: RequestRuntimeView) => {
          const definition = parsePinnedOperationCatalog(
            view.projections.operation.payload,
          ).find((one) => one.operationId === operationId)!;
          return runtime.operationGateway.invoke(
            view as never,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: randomUUID(),
              confirmationGrant:
                definition.confirmation === 'humanRequired'
                  ? runtime.operationMediation.issueConfirmationGrant(
                      view as never,
                      operationId,
                      input,
                    )
                  : null,
            },
            runtime.operationMediation.issueInvocation(
              view as never,
              channel,
              company,
            ),
          );
        }).then(
          (result) => String(result.outcome),
          (error: unknown) => (error as Error).message,
        );
      };
      const kept = async (recordId: string): Promise<readonly Kept[]> =>
        (
          await w.pool.query<{ field: string; who: string; words: string }>(
            `SELECT c->>'fieldId' AS field, d.execution_principal_id::text AS who, c#>>'{newState,value}' AS words
               FROM platform.trust_business_change_documents d, jsonb_array_elements(d.changes) c
              WHERE d.record_id = $1 AND c->>'fieldId' LIKE 'wordsAgreed.%' ORDER BY d.stored_order, 1`,
            [recordId],
          )
        ).rows.map(({ field: fieldId, who, words: said }) => ({
          fieldId,
          who,
          words: JSON.parse(said) as Kept['words'],
        }));
      let other: ReturnType<typeof w.elsewhere> | undefined;
      const far = () => (other ??= w.elsewhere());
      const NOBODY = /Nobody has agreed to “Terms” for Z yet/u;
      const CHANGED =
        /“Terms” is not the text you were shown any more.*Nothing was agreed to/u;

      await t.test('without a yes nothing goes on', async () => {
        const one = await made();
        assert.match(
          await press(SEND, one, []),
          NOBODY,
          'OUTSIDE-1-A4 it went on although nobody agreed',
        );
        assert.deepEqual(await kept(one), []);
      });

      await t.test('the very words that were shown are kept', async () => {
        const one = await made();
        const shown = await asked(SEND, one);
        assert.deepEqual(
          shown.map(({ title, text }) => [title, text]),
          [['Terms', TERMS]],
        );
        assert.equal(await press(SEND, one, [shown[0]!.digest]), 'succeeded');
        const [yes, ...more] = await kept(one);
        assert.equal(more.length, 0);
        assert.equal(yes!.words.text, TERMS);
        assert.equal(
          yes!.fieldId,
          `wordsAgreed.${shown[0]!.digest}.${COMPANY}`,
        );
        assert.equal(
          consentDigest(yes!.words),
          shown[0]!.digest,
          'OUTSIDE-1-A4 other words are kept than were shown',
        );
        assert.equal(
          yes!.who,
          await manager((view) => Promise.resolve(view.principalId)),
        );
        // It stands: the same action asks nobody again for the same words.
        const { revision } = await world.read('custom_zibbet', one);
        await world.invoke('custom_zibbet_action_take_back', {
          recordId: one,
          expectedRevision: revision,
        });
        assert.deepEqual(await asked(SEND, one), []);
        assert.equal(await press(SEND, one, []), 'succeeded');
        assert.equal((await kept(one)).length, 1);
        // For that record alone.
        const other = await made();
        assert.equal((await asked(SEND, other)).length, 1);
        assert.match(
          await press(SEND, other, []),
          NOBODY,
          'OUTSIDE-1-A4 a yes for one record counts for another',
        );
      });

      await t.test('nobody can change or take away a yes', async () => {
        for (const write of [
          `UPDATE platform.trust_business_change_documents SET changes = '[]' WHERE changes::text LIKE '%wordsAgreed%'`,
          `DELETE FROM platform.trust_business_change_documents WHERE changes::text LIKE '%wordsAgreed%'`,
        ]) {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL ROLE north_star_runtime');
            await assert.rejects(client.query(write), /permission denied/u);
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        }
      });

      await t.test('only of the records it is asked of', async () => {
        const large = await made({ fee: '1000.01' });
        const shown = await asked(SEND, large);
        assert.deepEqual(
          shown.map(({ title }) => title),
          ['Terms', 'Deposit'],
        );
        assert.match(
          await press(SEND, large, [shown[0]!.digest]),
          /Nobody has agreed to “Deposit”/u,
          'OUTSIDE-1-A4 one yes of two let the record through',
        );
        assert.deepEqual(await kept(large), [], 'one yes of two is none');
        assert.equal(
          await press(
            SEND,
            large,
            shown.map(({ digest }) => digest),
          ),
          'succeeded',
        );
        assert.equal((await kept(large)).length, 2);
        assert.equal(
          (await asked(SEND, await made({ fee: '1000' }))).length,
          1,
        );
      });

      await t.test(
        'where the action writes what the condition goes by, the page shows the words',
        async () => {
          const one = await made({ fee: '5' });
          const [shown] = await asked(HAND_IN, one);
          assert.equal(shown!.title, 'Fee');
          const args = { [field('custom_zibbet_fee')]: '100.01' };
          assert.match(
            await press(HAND_IN, one, [], { args }),
            /Nobody has agreed to “Fee”/u,
          );
          assert.equal(
            await press(HAND_IN, one, [shown!.digest], { args }),
            'succeeded',
          );
          const two = await made({ fee: '500' });
          assert.equal(
            await press(HAND_IN, two, [], {
              args: { [field('custom_zibbet_fee')]: '100' },
            }),
            'succeeded',
          );
        },
      );

      await t.test('nobody agrees for a person', async () => {
        const one = await made();
        const [shown] = await asked(SEND, one);
        for (const channel of ['AGENT', 'SYSTEM', 'IMPORT', 'API'] as const)
          assert.match(
            await press(SEND, one, [shown!.digest], { channel }),
            NOBODY,
            `OUTSIDE-1-A4 ${channel} agreed for a person`,
          );
        assert.deepEqual(await kept(one), []);
      });

      await t.test('with a step of its own', async () => {
        const plonk = (await world.create('custom_plonk', { name: 'P' }))
          .recordId;
        const one = await made({}, { plonk });
        const [terms] = await asked(SEND, one);
        await press(SEND, one, [terms!.digest]);
        const [end] = await asked(FINISH, one);
        assert.equal(end!.title, 'End');
        const finish = (read: readonly string[]) =>
          manager(async (view) => {
            const { operationGateway, operationMediation } = runtime;
            const by = operationMediation.issueInvocation(view as never, 'UI');
            const reviewed = await operationGateway.prepareMoveReview(
              view as never,
              by,
              FINISH,
              one,
              COMPANY,
              undefined,
              undefined,
              undefined,
              undefined,
              read,
            );
            assert.ok(reviewed.input, JSON.stringify(reviewed));
            return operationGateway.invoke(
              view as never,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: FINISH,
                input: reviewed.input,
                idempotencyKey: randomUUID(),
                confirmationGrant: reviewed.grant ?? null,
              },
              operationMediation.issueInvocation(view as never, 'UI'),
            );
          }).then(
            (result) => String(result.outcome),
            (error: unknown) => (error as Error).message,
          );
        assert.match(await finish([]), /Nobody has agreed to “End”/u);
        assert.equal(await finish([end!.digest]), 'succeeded');
        assert.equal((await kept(one)).length, 2);
      });

      await t.test(
        'with an approval, and never for a record of another company',
        async () => {
          const order = await w.order(await w.grower('here'), ['10']);
          const { fay, company } = await far();
          const [shown] = await asked(AGREE, order, w.people.buyer);
          assert.equal(shown!.title, 'Firing');
          for (const at of [COMPANY, company]) {
            assert.deepEqual(
              await asked(AGREE, order, fay, at),
              [],
              'OUTSIDE-1-A4 the words of a record of another company are told',
            );
            assert.notEqual(
              await press(AGREE, order, [shown!.digest], {
                who: fay,
                company: at,
              }),
              'succeeded',
            );
          }
          assert.deepEqual(await kept(order), []);
          await w.ask(order);
          const [last] = await w.waiting(order);
          assert.equal(await w.decide(w.people.owner, last!.id), 'decided');
          const { buyer } = w.people;
          assert.match(
            await press(AGREE, order, [], { who: buyer }),
            /Nobody has agreed to “Firing”/u,
          );
          assert.equal(
            await press(AGREE, order, [shown!.digest], { who: buyer }),
            'succeeded',
          );
          assert.equal((await kept(order)).length, 1);
        },
      );

      await t.test('one ID in two companies is two records', async () => {
        const { buyer, owner } = w.people;
        const mine = await w.order(await w.grower('here'), ['10']);
        const [shown] = await asked(AGREE, mine, buyer);
        await w.ask(mine);
        const [first] = await w.waiting(mine);
        assert.equal(await w.decide(owner, first!.id), 'decided');
        assert.equal(
          await press(AGREE, mine, [shown!.digest], { who: buyer }),
          'succeeded',
        );
        // The second company keeps an order of its own under the same ID.
        const { fay, company } = await far();
        const theirs = async (
          type: string,
          recordId: string,
          values: Readonly<Record<string, string>>,
          relations: Readonly<Record<string, string>> = {},
        ) => {
          const result = await world.invoke(`${type}_create`, {
            recordId,
            legalEntityId: company,
            values,
            relations,
          } as never);
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        const grower = randomUUID();
        await theirs('custom_grower', grower, {
          [field('custom_grower_name')]: 'G',
          [field('custom_grower_country')]:
            'northstar.app:option.custom_grower_country_here',
        });
        await theirs(
          'custom_kiln_order',
          mine,
          { [field('custom_kiln_order_name')]: 'Theirs' },
          { [relation('custom_kiln_order_grower')]: grower },
        );
        await theirs(
          'custom_kiln_order_lines',
          randomUUID(),
          {
            [field('custom_kiln_order_lines_line_number')]: '1',
            [field('custom_kiln_order_lines_amount')]: '10',
          },
          { [relation('custom_kiln_order_lines_parent')]: mine },
        );
        const { rows } = await w.pool.query<{ revision: string }>(
          `SELECT max(revision)::text AS revision FROM platform.trust_business_change_documents
            WHERE record_id = $1 AND changes::text LIKE '%Theirs%'`,
          [mine],
        );
        const revision = Number(rows[0]!.revision);
        await fay((view) =>
          runtime.recordApprovals.submit(
            view,
            AGREE,
            { recordId: mine, expectedRevision: revision },
            company,
          ),
        );
        const [second] = await w.waiting(mine);
        assert.equal(await w.decide(owner, second!.id), 'decided');
        const at = (ticked: readonly string[]) =>
          press(AGREE, mine, ticked, { who: fay, company, revision });
        assert.match(
          await at([]),
          /Nobody has agreed to “Firing” for Theirs yet/u,
          'OUTSIDE-1-A4 a yes in one company counts in another',
        );
        assert.deepEqual(
          (await asked(AGREE, mine, fay, company)).map(({ title }) => title),
          ['Firing'],
        );
        assert.equal(await at([shown!.digest]), 'succeeded');
        assert.deepEqual(
          (await kept(mine)).map(({ fieldId }) => fieldId),
          [COMPANY, company].map(
            (one) => `wordsAgreed.${shown!.digest}.${one}`,
          ),
        );
      });

      await t.test(
        'the page of a record says it by the company of the record',
        async () => {
          const one = await made();
          const [shown] = await asked(SEND, one);
          assert.equal(await press(SEND, one, [shown!.digest]), 'succeeded');
          const { revision } = await world.read('custom_zibbet', one);
          await world.invoke('custom_zibbet_action_take_back', {
            recordId: one,
            expectedRevision: revision,
          });
          // The demo manager works in both; the staff of the kilns reads no Zibbet.
          const { company } = await far();
          const theirs = await world.invoke('custom_zibbet_create', {
            recordId: one,
            legalEntityId: company,
            values: {
              [field('custom_zibbet_name')]: 'Theirs',
              [field('custom_zibbet_fee')]: '1',
            },
            relations: {},
          } as never);
          assert.equal(theirs.outcome, 'succeeded', JSON.stringify(theirs));
          const page = async (of: string) => {
            const all = await manager((view) =>
              runtime.operationGateway.whatIsNeeded(
                view as never,
                { entityId: ZIBBET, recordId: one },
                [SEND],
                of,
              ),
            );
            return all![0]!.needs.map(({ what, state }) => [what, state]);
          };
          const said = 'Somebody agreed to “Terms”';
          assert.deepEqual(await page(COMPANY), [[said, 'met']]);
          assert.deepEqual(
            await page(company),
            [[said, 'missing']],
            'OUTSIDE-1-A4 the page counts a yes of another company',
          );
        },
      );

      await t.test(
        'a new text asks anew, an old yes keeps its own',
        async () => {
          const before = await made();
          const [older] = await asked(SEND, before);
          assert.equal(await press(SEND, before, [older!.digest]), 'succeeded');
          const between = await made();
          await w.publish([asks(words('Terms', LATER))]);
          // The page of before, the press of after.
          assert.match(
            await press(SEND, between, [older!.digest]),
            CHANGED,
            'OUTSIDE-1-A4 a yes to the older words let the record through',
          );
          assert.deepEqual(
            await kept(between),
            [],
            'OUTSIDE-1-A4 a yes to the older words was kept',
          );
          const [newer] = await asked(SEND, between);
          assert.equal(newer!.text, LATER);
          assert.equal(
            await press(SEND, between, [newer!.digest]),
            'succeeded',
          );
          assert.equal((await kept(between))[0]!.words.text, LATER);
          // Who agreed before is asked again, and reads both in the history.
          await world.invoke('custom_zibbet_action_take_back', {
            recordId: before,
            expectedRevision: (await world.read('custom_zibbet', before))
              .revision,
          });
          assert.match(await press(SEND, before, []), NOBODY);
          const [again] = await asked(SEND, before);
          assert.equal(await press(SEND, before, [again!.digest]), 'succeeded');
          const history = JSON.stringify(
            await manager((view) =>
              runtime.recordChanges(
                view as never,
                COMPANY,
                { entityId: ZIBBET, recordId: before },
                true,
              ),
            ),
          );
          for (const text of [
            `Agreed to “Terms” (version 2, en-CA): ${LATER} (check number ${again!.digest})`,
            `Agreed to “Terms” (version 1, en-CA): ${TERMS} (check number ${older!.digest})`,
          ])
            assert.ok(
              history.includes(JSON.stringify(text).slice(1, -1)),
              history.slice(0, 2_000),
            );
        },
      );
    },
    DESIGN,
  );
});
