/**
 * ACCRUE-1: a company whose bills (a type the test makes) come every month, its
 * list "Expected and not here", and the three presses on its rows as a person
 * meets them. Months are counted from today.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  NO_BILL_YET,
  NO_BILL_YET_SOURCE,
  NO_BILL_YET_STATE_WORDS,
  NO_BILL_YET_STATES,
} from '../../packages/canonical-model/src/no-bill-yet-source.js';
import { openedRecordKey } from '../../packages/runtime/src/opened-record-run.js';
import type { NoBillYetState } from '../../packages/canonical-model/src/no-bill-yet-work.js';
import type { CompiledPopup } from '../../packages/canonical-model/src/popup-actions.js';
import { applied } from './books-ask-design.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { setClosedThroughAsOwner } from './ledger-closed-through-fixture.js';
import { firstOf } from './monthly-books-world.js';
import type { MarksWorld } from './result-marks-world.js';
import { readSourceView, readyList } from './source-lists.js';

type Json = Record<string, unknown>;
export const BILLS = {
  kind: 'declareNoBillYet',
  label: 'Monthly bills',
} as const;

/** The rules, then the list its engine suggests, with its three buttons. */
export const withNoBillYet =
  (...rules: readonly Json[]) =>
  (authored: Json): Json => {
    const ruled = applied(authored as never, rules) as Json;
    return applied(ruled as never, [
      readyList(NO_BILL_YET_SOURCE)(ruled),
    ]) as Json;
  };

/** The 28th of a month so many from this one, or another day of it. */
export const dayIn = (months: number, day = '28') =>
  `${firstOf(months).slice(0, 8)}${day}`;
export const lastDayIn = (months: number) =>
  new Date(Date.parse(firstOf(months + 1)) - 86_400_000)
    .toISOString()
    .slice(0, 10);

const SIX = ['380', '440', '400', '420', '415', '405'];
/** Bills of a company: one, and the six that come to 410.00 on average. */
export function sixBills(w: MarksWorld) {
  /** A bill in the books, to take back; `more`: its other links and fields. */
  const bill = async (
    company: string,
    day: string,
    amount: string,
    links: Readonly<Record<string, string>> = {},
    values: Readonly<Record<string, string>> = {},
  ) => {
    const paper = await w.document(
      'fee_note',
      company,
      day,
      [{ amount }],
      undefined,
      undefined,
      links,
      values,
    );
    await paper.issue(amount);
    return paper;
  };
  const one = async (company: string, day: string, amount: string) => {
    await bill(company, day, amount);
  };
  return {
    one,
    bill,
    /** Of the six months before the last; an account for costs that are owed;
     * the books closed through the month before the last. */
    six: async (
      company: string,
      before = 1,
      each?: string,
      links?: Readonly<Record<string, string>>,
    ) => {
      await w.pool.query(
        `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
         VALUES ($1,$2,$3,gen_random_uuid(),'2300','northstar.ledger:role.accrued_liability',true,'Costs owed')`,
        [...w.scope, company],
      );
      for (const [i, amount] of SIX.entries())
        await bill(company, dayIn(i - 6 - before), each ?? amount, links);
      await setClosedThroughAsOwner(
        w.pool,
        'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
        [company, lastDayIn(-1 - before)],
      );
    },
  };
}

export async function noBillYetWorld(w: MarksWorld) {
  // The days of these tests are those of UTC, so the companies' are too: a bill
  // of today would be of tomorrow for a company that is hours behind.
  await seedBusinessCalendar(w.pool, {
    tenantId: w.scope[0]!,
    timeZone: 'UTC',
    boundary: '00:00',
  });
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
        (one) => one.list?.source?.sourceId === NO_BILL_YET_SOURCE,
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
    Object.entries(NO_BILL_YET_STATES).map(([state, id]) => [
      id,
      NO_BILL_YET_STATE_WORDS[state as NoBillYetState],
    ]),
  );
  /** Month, day it is owed at, account, state and amount of each row. */
  const told = async (company: string, view?: string) =>
    (await list(company, view === undefined ? {} : { view })).rows.map(
      ({ values }) =>
        [
          values[NO_BILL_YET.month],
          values[NO_BILL_YET.day],
          String(values[NO_BILL_YET.account] ?? '-').split(' ')[0],
          wordOf[String(values[NO_BILL_YET.state])],
          values[NO_BILL_YET.amount] ?? '-',
        ].join(' | '),
    );
  /** One press of one person on one row. */
  const press = (
    company: string,
    rowId: string,
    action: 'draftNoBillYet' | 'answerNoBillYet' | 'sayNoBillYet',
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
  const rowAt = async (company: string, state: NoBillYetState, nth = 0) => {
    const rows = (await list(company)).rows.filter(
      ({ values }) => values[NO_BILL_YET.state] === NO_BILL_YET_STATES[state],
    );
    const found = rows[nth];
    assert.ok(found, `no row ${state}: ${JSON.stringify(await told(company))}`);
    return found;
  };
  /** Marks a draft ready where it is not, and posts it as a person does. What
   * was refused is told as it was said. */
  const ready = new Set<string>();
  const post = async (
    recordId: string,
    company: string,
    /** Its revision, where the draft was changed first. */
    expectedRevision = 1,
  ) => {
    if (!ready.has(recordId)) {
      const marked = await w.world.invoke('bookkeeping_draft_ready', {
        recordId,
        expectedRevision,
      });
      assert.equal(marked.outcome, 'succeeded', JSON.stringify(marked));
      ready.add(recordId);
    }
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
  /** Archived as a person does it: one marked ready is opened again first. */
  const archive = async (recordId: string) => {
    let expectedRevision = 1;
    if (ready.has(recordId)) {
      const reopened = await w.world.invoke('bookkeeping_draft_reopen', {
        recordId,
        expectedRevision: 2,
      });
      assert.equal(reopened.outcome, 'succeeded', JSON.stringify(reopened));
      expectedRevision = 3;
    }
    // Its lines go first, as with any record that has some.
    for (const line of ['line 0', 'line 1']) {
      const off = await w.world.invoke('bookkeeping_draft_line_archive', {
        recordId: openedRecordKey(recordId, `${line} record`),
        expectedRevision: 1,
      });
      assert.equal(off.outcome, 'succeeded', JSON.stringify(off));
    }
    const done = await w.world.invoke('bookkeeping_draft_archive', {
      recordId,
      expectedRevision,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  /** The worker's passes over the entries whose day to turn back has come, of
   * every company, until none is left. */
  const turnBack = async () => {
    const due = async () =>
      Number(
        (
          await w.pool.query<{ n: string }>(
            "SELECT count(*)::text AS n FROM platform.ledger_scheduled_reversals WHERE state='due' AND reverse_on<=current_date",
          )
        ).rows[0]!.n,
      );
    for (let left = await due(); left > 0; left = await due()) {
      await w.trusted([
        ['SELECT platform.ledger_post_next_reversal() AS told', []],
      ]);
      assert.ok((await due()) < left, 'a way back could not be posted');
    }
  };
  /** State and amount of each row at the end of a month. */
  const at = async (company: string, months: number) =>
    (await told(company))
      .filter((row) => row.includes(` ${lastDayIn(months)} `))
      .map((row) => row.split(' | ').slice(3).join(' '))
      .sort();
  /** Drafts what a row of this state offers. */
  const draft = async (
    company: string,
    state: NoBillYetState = 'missing',
    answers = {},
    nth = 0,
  ) => {
    const { rowId } = await rowAt(company, state, nth);
    const done = await press(company, rowId, 'draftNoBillYet').done({
      account: '2300',
      ...answers,
    });
    assert.equal(done.kind, 'done', JSON.stringify(done));
    return (done as { made: readonly { recordId: string }[] }).made[0]!
      .recordId;
  };
  /** Says what a row of this state is, by the start of the answer's words, and
   * gives back what a person reads before the yes. */
  const say = async (
    company: string,
    state: NoBillYetState,
    words: RegExp,
    reason = 'It is so',
    nth = 0,
  ) => {
    const { rowId } = await rowAt(company, state, nth);
    const form = press(company, rowId, 'answerNoBillYet');
    const asked = JSON.stringify(await form.read(null));
    const found = [
      ...asked.matchAll(/\{"id":"([^"]+)","label":"((?:[^"\\]|\\.)*)"\}/gu),
    ].find(([, , label]) => words.test(label!));
    assert.ok(found, `no answer ${String(words)}: ${asked}`);
    const answers = { answer: found[1]!, reason };
    const review = await form.read(answers);
    const done = await form.yes(review, answers);
    assert.equal(done.kind, 'done', JSON.stringify(done));
    return JSON.stringify(review);
  };
  /** Another record behind a link, past every page: a storage step. */
  const relate = async (relationId: string, record: string, to: string) => {
    const [found] = await w.trusted<{ tbl: string; col: string }>([
      [
        `SELECT s->>'physicalTableName' AS tbl,r#>>'{relationColumn,physicalName}' AS col FROM platform.active_release_pointers p
           CROSS JOIN LATERAL north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') plan
           CROSS JOIN LATERAL jsonb_array_elements(plan->'relations') r
           JOIN LATERAL jsonb_array_elements(plan->'entities') s ON s->>'entityId'=r->>'sourceEntityId'
          WHERE (p.tenant_id,p.environment_id)=($1,$2) AND r->>'relationId'=$3`,
        [...w.scope, relationId],
      ],
    ]);
    const { rowCount } = await w.pool.query(
      `UPDATE north_star_module."${found!.tbl}" SET "${found!.col}"=$2 WHERE record_id=$1`,
      [record, to],
    );
    assert.equal(rowCount, 1);
  };
  /** Archived, past every page: a storage step. A page refuses it as long as a
   * paper names the record. */
  const putAway = async (typeId: string, record: string) => {
    const [found] = await w.trusted<{ tbl: string; col: string }>([
      [
        `SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col FROM platform.active_release_pointers p
           CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target')->'entities') s
          WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`,
        [...w.scope, typeId],
      ],
    ]);
    const { rowCount } = await w.pool.query(
      `UPDATE north_star_module."${found!.tbl}" SET "${found!.col}"=now() WHERE record_id=$1`,
      [record],
    );
    assert.equal(rowCount, 1);
  };
  const noteAt = async (company: string, state: NoBillYetState) =>
    String((await rowAt(company, state)).values[NO_BILL_YET.note]);
  return {
    as,
    list,
    told,
    press,
    rowAt,
    post,
    archive,
    turnBack,
    costIn,
    at,
    draft,
    say,
    noteAt,
    relate,
    putAway,
  };
}
