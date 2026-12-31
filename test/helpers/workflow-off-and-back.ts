/**
 * AI-JOIN-1: a company has a list "Asked of you" in its menu and a part over the
 * same source on the pages of two made-up types. With the workflow off no row can
 * be about their records: the parts are gone. The list, and a question that is
 * open in it, stay. The workflow put back fills the same parts, one on each page.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import type { PoolConfig } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { AgentRunsOfPerson } from '../../packages/postgres-provider/src/agent-run-store.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { questionList } from './question-list.js';
import type { FlowDesk } from './workflow-flow-desk.js';
import { levyOver250, trade } from './workflow-flow-levy.js';
import { pageOf } from './workflow-flow-pages.js';
import { flowRelease } from './workflow-flow-world.js';

const QUESTION = 'Which shelf do the spare straps go on?';
const PART = 'Waits for you';
const cookie = 'northstar-demo-actor=manager';

/** The desk as it stands once the owner has taken its only workflow off. */
export async function workflowOffAndBack(
  t: TestContext,
  desk: FlowDesk,
  connection: PoolConfig,
) {
  const { pool, scope } = desk;
  const at = trade(desk);
  const made = levyOver250();
  const list = questionList(
    flowRelease().authored as never,
    (patches) => flowRelease(patches).authored as never,
  );
  for (const patch of list.patches) await desk.publish(patch);
  // No worker of its own: nothing but this test ends a question.
  const app = await startComposedApplication({
    databaseUrl: `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: 'flows',
    port: 0,
    compiledApplication: flowRelease().compiled as never,
    assistantRunsAtOnce: 0,
  });
  const get = async (path: string) => {
    const answer = await fetch(new URL(path, app.baseUrl), {
      headers: { cookie },
    });
    const html = await answer.text();
    assert.equal(answer.status, 200, html.slice(0, 500));
    return html;
  };
  /** How many parts of that name the page of a record shows. */
  const parts = async (type: string, record: string) => {
    const html = await get(
      `/?${new URLSearchParams({
        surface: pageOf(type),
        record,
        [`northstar.app:parameter.custom_${type}_get_legal_entity_scope`]:
          COMPANY,
      }).toString()}`,
    );
    // The menu beside it leads to the company's list, with or without a workflow.
    assert.ok(html.includes(encodeURIComponent(list.page)), 'no list in it');
    return html
      .split('data-record-part')
      .slice(1)
      .filter((one) => one.includes(PART)).length;
  };
  const asked = async () => {
    const html = await get(list.path(COMPANY));
    return {
      question: html.includes(QUESTION),
      act: html.includes('Needs service'),
    };
  };
  const as = <T>(
    actor: 'buyer' | 'manager',
    act: (view: RequestRuntimeView) => Promise<T>,
  ) => desk.as(actor, (_, view) => act(view));
  try {
    const manager = await as('manager', (view) =>
      Promise.resolve(view.principalId),
    );
    await pool.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES ($1,$2,$3,sha256('ben'),'Ben Cole','none','active')`,
      [scope.tenant_id, scope.environment_id, manager],
    );
    const runId = randomUUID();
    await as('buyer', (view) =>
      new AgentRunsOfPerson(
        desk.runtimePool,
        trustedContextForRequestRuntimeView(view),
        COMPANY,
      ).begin({ runId, limit: null, mayWrite: true }, [
        { what: 'said', body: { text: 'hello', screen: null, company: '' } },
      ]),
    );
    await pool.query(
      `INSERT INTO platform.workflow_proposals(tenant_id,environment_id,proposal_id,company_id,asked_by,agent_run_id,asked_of,until_at,ask_body)
       VALUES ($1,$2,gen_random_uuid(),$3,'agent',$4,$5,9999999999999,$6)`,
      [
        scope.tenant_id,
        scope.environment_id,
        COMPANY,
        runId,
        manager,
        JSON.stringify({ question: QUESTION, kind: 'text' }),
      ],
    );
    let last = { outing: '', zibbet: '' };
    const back = async (name: string) => {
      last = await at.back(name, '260');
      return [
        await parts('zibbet', last.zibbet),
        await parts('outing', last.outing),
      ];
    };

    await t.test(
      'no workflow: the parts are gone, the list is not',
      async () => {
        assert.deepEqual(await back('Without one'), [0, 0]);
        assert.deepEqual(await asked(), { question: true, act: false });
      },
    );
    await t.test('put back: one part on each page, as it was', async () => {
      await desk.automate(made);
      assert.deepEqual(await back('With it again'), [1, 1]);
      assert.deepEqual(await asked(), { question: true, act: true });
    });
    await t.test('taken off beside an open question', async () => {
      await desk.publish({
        kind: 'saveWorkflow',
        workflow: { workflowId: made.workflowId, takenOff: true },
      });
      // Also on the records of which it had asked something.
      assert.deepEqual(
        [
          await parts('zibbet', last.zibbet),
          await parts('outing', last.outing),
        ],
        [0, 0],
      );
      assert.deepEqual(await asked(), { question: true, act: false });
    });
  } finally {
    await app.close();
  }
}
