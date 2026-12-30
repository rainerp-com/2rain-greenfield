/**
 * ACCRUE-1: a company whose bills (a type the test makes) come every month, its
 * list "Expected and not here", and the three presses on its rows as a person
 * meets them. Months are counted from today.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  EXPECTED,
  EXPECTED_SOURCE,
  EXPECTED_STATE_WORDS,
  EXPECTED_STATES,
} from '../../packages/canonical-model/src/expected-source.js';
import type { ExpectedState } from '../../packages/canonical-model/src/expected-work.js';
import type { CompiledPopup } from '../../packages/canonical-model/src/popup-actions.js';
import { applied } from './books-ask-design.js';
import { firstOf } from './monthly-books-world.js';
import type { MarksWorld } from './result-marks-world.js';
import { readSourceView, readyList } from './source-lists.js';

type Json = Record<string, unknown>;
export const BILLS = {
  kind: 'declareExpected',
  label: 'Monthly bills',
} as const;

/** The rules, then the list its engine suggests, with its three buttons. */
export const withExpected =
  (...rules: readonly Json[]) =>
  (authored: Json): Json => {
    const ruled = applied(authored as never, rules) as Json;
    return applied(ruled as never, [readyList(EXPECTED_SOURCE)(ruled)]) as Json;
  };

/** The 28th of a month so many from this one, or another day of it. */
export const dayIn = (months: number, day = '28') =>
  `${firstOf(months).slice(0, 8)}${day}`;
export const lastDayIn = (months: number) =>
  new Date(Date.parse(firstOf(months + 1)) - 86_400_000)
    .toISOString()
    .slice(0, 10);

export function expectedWorld(w: MarksWorld) {
  const as = <T>(
    actor: string,
    work: Parameters<typeof w.app.entry.run<T>>[1],
  ) =>
    w.app.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      work,
    );
  const surfaces = (view: { projections: { surface: { payload: unknown } } }) =>
    (
      view.projections.surface.payload as {
        surfaces: readonly {
          surfaceId: string;
          list?: { source?: { sourceId: string } };
          popupActions?: readonly CompiledPopup[];
        }[];
      }
    ).surfaces;
  const list = (
    company: string,
    { view: label = 'Everything', actor = 'manager' } = {},
  ) =>
    as(actor, async (view) => {
      const surface = surfaces(view as never).find(
        (one) => one.list?.source?.sourceId === EXPECTED_SOURCE,
      );
      assert.ok(surface, 'there is no such list');
      return readSourceView(
        w.app.queryGateway,
        view as never,
        surface.surfaceId,
        label,
        company,
      );
    });
  const wordOf = Object.fromEntries(
    Object.entries(EXPECTED_STATES).map(([state, id]) => [
      id,
      EXPECTED_STATE_WORDS[state as ExpectedState],
    ]),
  );
  /** Month, day it is owed at, account, state and amount of each row. */
  const told = async (company: string, view?: string) =>
    (await list(company, view === undefined ? {} : { view })).rows.map(
      ({ values }) =>
        [
          values[EXPECTED.month],
          values[EXPECTED.day],
          String(values[EXPECTED.account] ?? '-').split(' ')[0],
          wordOf[String(values[EXPECTED.state])],
          values[EXPECTED.amount] ?? '-',
        ].join(' | '),
    );
  /** One press of one person on one row. */
  const press = (
    company: string,
    rowId: string,
    action: 'draftExpected' | 'answerExpected' | 'sayExpected',
    actor = 'manager',
  ) => {
    const key = randomUUID();
    const at = as(actor, (view) => {
      const [found] = surfaces(view as never).flatMap(
        ({ surfaceId, popupActions = [] }) =>
          popupActions.flatMap(({ revision: { actionId, target } }) =>
            'action' in target && target.action === action
              ? [{ surfaceId, actionId }]
              : [],
          ),
      );
      assert.ok(found, `no button ${action}`);
      return Promise.resolve({ ...found, company, recordId: null, rowId });
    });
    const read = async (values: Readonly<Record<string, string>> | null) => {
      const seen = await as(actor, async (view) =>
        w.app.stepButtons.read(
          view,
          await at,
          values && { answers: values, search: {} },
        ),
      );
      assert.ok(seen, 'there is no such button for them');
      return seen;
    };
    const yes = async (
      seen: Awaited<ReturnType<typeof read>>,
      values: Readonly<Record<string, string>>,
    ) => {
      assert.ok(seen.kind === 'review', JSON.stringify(seen));
      const { digest, proof } = seen;
      const done = await as(actor, async (view) =>
        w.app.stepButtons.confirm(view, await at, values, {
          digest,
          proof,
          requestKey: key,
          carry: null,
        }),
      );
      assert.ok(done);
      return done;
    };
    return {
      read,
      yes,
      /** Read, said yes to and done, or what it said instead. */
      done: async (values: Readonly<Record<string, string>>) =>
        yes(await read(values), values),
    };
  };
  const rowAt = async (company: string, state: ExpectedState, nth = 0) => {
    const rows = (await list(company)).rows.filter(
      ({ values }) => values[EXPECTED.state] === EXPECTED_STATES[state],
    );
    const found = rows[nth];
    assert.ok(found, `no row ${state}: ${JSON.stringify(await told(company))}`);
    return found;
  };
  /** The drafts this engine made: day, way back and lines. */
  const post = async (recordId: string, company: string) => {
    const ready = await w.world.invoke('bookkeeping_draft_ready', {
      recordId,
      expectedRevision: 1,
    });
    if (ready.outcome !== 'succeeded') return JSON.stringify(ready);
    const operationId = 'northstar.app:operation.bookkeeping_draft_post';
    return as('manager', async (view) => {
      const { grant, review } =
        await w.app.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          recordId,
          company,
        );
      const result = await w.app.operationGateway.invoke(
        view,
        {
          schemaVersion: 'northstar.semantic-operation-request/v1' as never,
          operationId,
          input: review.input,
          idempotencyKey: randomUUID(),
          confirmationGrant: grant,
        },
        w.app.operationMediation.issueInvocation(view, 'UI'),
      );
      return result.outcome;
    }).catch((error: unknown) => (error as Error).message);
  };
  /** Net debit in cents of one account, by month. */
  const costIn = async (company: string, code: string) =>
    Object.fromEntries(
      (
        await w.pool.query<{ month: string; net: string }>(
          `SELECT to_char(x.accounting_date,'YYYY-MM') AS month,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
             JOIN platform.ledger_accounts a ON a.account_id=l.account_id
            WHERE l.company_id=$1 AND a.account_code=$2 GROUP BY 1`,
          [company, code],
        )
      ).rows.map(({ month, net }) => [month, Number(net)]),
    );
  return { as, list, told, press, rowAt, post, costIn };
}
