/** WIRE-1. Only the new-account path. Each press reaches the real gateway. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { assertActPress } from '../../packages/canonical-model/src/act-behavior.js';
import { BOOKS_START } from '../../packages/canonical-model/src/config-blocks-books.js';
import { BOOKS_BEGUN } from '../../packages/canonical-model/src/config-blocks-papers.js';
import { together } from '../../packages/canonical-model/src/config-check.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireBase, hireRelease } from '../helpers/company-rule-fixture.js';
import { id } from '../helpers/config-made-up.js';
import { withConfigWorld, type ConfigWorld } from '../helpers/config-world.js';

const put = id('operation.bookkeeping_account_put');
type Answers = Readonly<Record<string, string>>;

/** Return the exact database refusal or null for success. Nothing else
 * (including an unrelated error or missing operation) counts as a refusal. */
async function press(
  { runtime, world, people }: ConfigWorld,
  operationId: string,
  answers: Answers,
) {
  const { revision } = await world.read('legal_entity', COMPANY);
  const input = {
    recordId: COMPANY,
    expectedRevision: revision,
    arguments: answers,
  };
  return people.get('the owner')!(async (view) => {
    const op = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find((one) => one.operationId === operationId);
    assert.ok(op);
    const confirmationGrant =
      op.confirmation === 'humanRequired'
        ? runtime.operationMediation.issueConfirmationGrant(
            view,
            operationId,
            input,
          )
        : null;
    try {
      const result = await runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant,
        },
        runtime.operationMediation.issueInvocation(view, 'UI', COMPANY),
      );
      assert.equal(result.outcome, 'succeeded');
      return null;
    } catch (error) {
      for (const fault of [error, error instanceof Error && error.cause])
        if (fault instanceof Error && 'code' in fault && fault.code === 'P0001')
          return fault.message;
      throw error;
    }
  });
}

test(
  'the gateway asks for setup and each missing answer on the selected action',
  { timeout: 300_000 },
  async () => {
    const design = hireBase();
    const contract = together(design).acts.get(put)?.inside?.contract;
    assert.ok(contract);
    await withConfigWorld(
      'wire-act',
      design,
      hireRelease(design),
      async (at) => {
        const given = {
          code: '9901',
          kind: 'expense',
          label: 'Kite cloth',
          active: 'yes',
        };
        const value = (key: string) => `${contract.act} ${key}`;
        const compare = async (
          books: string,
          answers: Answers,
          leftOut?: string,
        ) => {
          const refused = await press(at, put, answers);
          if (leftOut === undefined) assert.equal(refused, null);
          else
            assert.equal(
              refused,
              leftOut === BOOKS_START
                ? 'ledger.booksNotStarted'
                : 'ledger.invalidOperation',
            );
          await assertActPress(
            contract,
            { books },
            Object.fromEntries(
              Object.entries(answers).map(([key, text]) => [value(key), text]),
            ),
            refused === null ? null : { value: leftOut!, code: refused },
          );
        };
        await compare('notBegun', given, BOOKS_START);
        assert.equal(
          await press(at, id('operation.bookkeeping_books_start_set'), {
            date: '2026-01-01',
            expectedPrior: '',
          }),
          null,
        );
        for (const key of Object.keys(given)) {
          const answers: Record<string, string> = { ...given };
          delete answers[key];
          await compare(BOOKS_BEGUN, answers, value(key));
          await compare(BOOKS_BEGUN, { ...answers, [key]: '' }, value(key));
        }
        const accounts = async () =>
          (
            await at.pool.query(
              'SELECT label FROM platform.ledger_accounts WHERE company_id = $1 AND account_code = $2',
              [COMPANY, given.code],
            )
          ).rows;
        assert.deepEqual(await accounts(), []);
        await compare(BOOKS_BEGUN, given);
        assert.deepEqual(await accounts(), [{ label: given.label }]);
      },
    );
  },
);
