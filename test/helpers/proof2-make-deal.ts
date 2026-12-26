/**
 * PROOF-2, SCENARIOS-MAKE.md: what an office does with the projects of
 * `proof2-make-contract.ts`, each step by the operation or the form its page
 * sends.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  DEAL,
  HELD,
  PAYMENT,
  PRICE,
  SECTION,
  SECTION_TASK,
  WORK,
} from './proof2-make-contract.js';
import { N, ZONE, field, relation, words, type Json } from './proof-world.js';
import type { MakeWorld } from './proof2-make-open.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** An amount as a form stores it: 500, not 500.00. */
const plain = (amount: string) => String(Number(amount));
const cents = (minor: unknown) => (Number(minor ?? 0) / 100).toFixed(2);
export const day = (back = 0) =>
  new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: ZONE,
  });
/** What a press is refused with, or 'done'. */
export const refused = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { code?: string; lineRefusal?: { text: string } }) =>
      error.lineRefusal?.text ?? `${String(error.code ?? '')} ${error.message}`,
  );
export interface Task {
  readonly task: string;
  readonly planned: string;
  readonly person?: string;
  readonly note?: string;
}
export interface Priced {
  readonly name: string;
  readonly agreed: string;
  readonly deposit?: string;
  readonly tasks?: readonly Task[];
}

export function office(w: MakeWorld, customer: string) {
  const { app, world, pool } = w;
  const review = (operation: string, id: string, more?: Json) =>
    app.runtime.entry.run(manager, (view) =>
      app.runtime.operationGateway.prepareIssueConfirmation(
        view,
        `${N}operation.${operation}`,
        id,
        COMPANY,
        more as never,
      ),
    );
  /** Reviewed, and yes to the figures shown. */
  const posted = async (operation: string, id: string, more?: Json) => {
    const reviewed = await review(operation, id, more);
    const done = await app.runtime.entry.run(manager, (view) =>
      app.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: `${N}operation.${operation}`,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: randomUUID(),
        },
        app.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return reviewed.review;
  };
  const shown = async (type: string, id: string, name: string) => {
    const { values } = await world.read(type, id);
    const key = Object.keys(values).find(
      (one) => one.endsWith(`.${type}_${name}`) || one.endsWith(`.${name}`),
    );
    const value = key === undefined ? undefined : values[key];
    return value === null || value === undefined ? undefined : String(value);
  };
  const money = async (type: string, id: string, name: string) =>
    Number((await shown(type, id, name)) ?? 0).toFixed(2);
  const linesOf = (type: string, parent: string, table = 'lines') =>
    world.list(`${N}query.${type}_${table}_list`, {
      parentScope: {
        recordId: parent,
        relationId: relation(`${type}_${table}_parent`),
      },
    });

  /** One section with its price and tasks, still outside the project's sum. */
  const section = async (project: string, one: Priced) => {
    const id = await w.create(
      SECTION,
      { name: one.name, currency: 'CAD', price: one.agreed },
      { project, customer },
    );
    const line = await w.create(
      PRICE,
      {
        line_number: '1',
        work: one.name,
        agreed: one.agreed,
        ...(one.deposit !== undefined && { deposit: one.deposit }),
      },
      { parent: id },
    );
    for (const [k, task] of (one.tasks ?? []).entries())
      await w.create(
        SECTION_TASK,
        { line_number: String(k + 1), ...task },
        { parent: id },
      );
    return { id, line };
  };
  /** A project agreed with its sections. */
  const deal = async (name: string, sections: readonly Priced[]) => {
    const id = await w.create(DEAL, { name, currency: 'CAD' }, { customer });
    const made = [];
    for (const one of sections) {
      const added = await section(id, { ...one, name: `${name} ${one.name}` });
      await w.move(SECTION, added.id, 'include');
      made.push(added);
    }
    return { id, sections: made };
  };
  const all = (type: string) => world.list(`${N}query.${type}_list`);
  /** The work orders whose name begins so: they take their section's. */
  const worksOf = async (name: string) =>
    (await all(WORK)).filter((row) =>
      String(row.values[field(`${WORK}_name`)]).startsWith(name),
    );
  const stateOf = (row: { readonly values: Json }) =>
    String(row.values[`${N}derived_state_field.machine.${WORK}`]).split(
      `state.${WORK}_`,
    )[1];
  const makeWorks = async (project: string) =>
    w.press(`${DEAL}_work_orders_generate`, await w.onRecord(DEAL, project));
  const makeWork = async (id: string) =>
    w.press(`${SECTION}_work_orders_generate`, await w.onRecord(SECTION, id));
  /** A work order of the section by hand, and the section is in work. */
  const startByHand = async (project: string, id: string) => {
    const work = await w.create(
      WORK,
      { name: 'By hand' },
      { section: id, project },
    );
    await w.move(SECTION, id, 'start_work');
    return work;
  };

  /** "Bill up to" so many percent; the draft it stands on. */
  const billUpTo = async (
    { id, line }: { readonly id: string; readonly line: string },
    upTo: string,
  ) => {
    const done = await w.press(`${SECTION}_bill_generate`, {
      ...(await w.onRecord(SECTION, id)),
      shares: [{ lineId: line, upTo }],
    });
    return done.capabilityResult as {
      documentId: string;
      notes?: readonly string[];
    };
  };
  const issue = async (bill: string) => {
    await w.edit(BILL, bill, { document_date: day() });
    await posted(`${BILL}_action_issue`, bill);
    return bill;
  };
  const voided = async (type: string, id: string) =>
    w.tried(`${type}_action_void`, await w.onRecord(type, id, {}));

  /** Money received from the customer. */
  const receive = async (amount: string) => {
    const id = await w.create(
      PAYMENT,
      {
        name: 'Deposit',
        currency: 'CAD',
        document_date: day(),
        amount: plain(amount),
      },
      { customer },
    );
    await posted(`${PAYMENT}_action_issue`, id);
    return id;
  };
  /** So much of it held for a project. */
  const hold = async (payment: string, project: string, amount: string) => {
    const id = await w.create(
      HELD,
      {
        name: 'Held',
        currency: 'CAD',
        document_date: day(),
        amount: plain(amount),
      },
      { customer, held_for: project },
    );
    await posted(`${HELD}_action_issue`, id, {
      source: payment,
      applicationId: randomUUID(),
    });
    return id;
  };
  const visit = async (url: URL, body?: Record<string, string>) => {
    const answer = await fetch(
      url,
      body
        ? {
            method: 'POST',
            headers: { ...manager.headers, origin: url.origin },
            body: new URLSearchParams(body),
            redirect: 'manual',
          }
        : manager,
    );
    return { status: answer.status, html: await answer.text() };
  };
  const forms = (html: string) =>
    html
      .split('<form')
      .slice(1)
      .map((one) =>
        Object.fromEntries(
          [
            ...one
              .split('</form>')[0]!
              .matchAll(/name="([^"]+)"[^>]*?value="([^"]*)"/gu),
          ].map(([, name, value]) => [
            name!,
            value!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
          ]),
        ),
      );
  /** "Review held money", then "Confirm use of held money", on the payment's
   * page; what the refusal says when it does not go through. */
  const useHeld = async (payment: string, bill: string, amount: string) => {
    const page = w.urlOf(PAYMENT, payment);
    page.searchParams.set('openBalances', 'held');
    const held = (await visit(page)).html;
    const offered = forms(held).find(
      (one) => one.paymentAction === 'heldUseReview',
    );
    assert.ok(offered, `no held amount is offered: ${words(held).slice(-900)}`);
    const reviewed = await visit(page, {
      ...offered,
      balanceTarget: bill,
      balanceAmount: amount,
    });
    const confirm = forms(reviewed.html).find(
      (one) => one.paymentAction === 'heldUse',
    );
    if (!confirm) return words(reviewed.html).slice(-900);
    const done = await visit(page, confirm);
    return done.status === 303 ? 'done' : words(done.html).slice(-900);
  };
  /** A use of money on a bill, or on a hold, taken back. */
  const release = async (
    payment: string,
    uses: string,
    which: 'applied' | 'held',
    /** Words beside the button, where several uses stand there. */
    beside = '',
  ) => {
    const page = w.urlOf(PAYMENT, payment);
    page.searchParams.set('openBalances', which);
    const shownUses = (await visit(page)).html;
    const offered = forms(shownUses).find(
      (one, k) =>
        shownUses.split('<form')[k]!.slice(-500).includes(beside) &&
        one.paymentAction === 'unapplyReview' &&
        one.operationId === `${N}operation.${uses}_create`,
    );
    assert.ok(offered, 'no release is offered');
    const confirm = forms((await visit(page, offered)).html).find(
      (one) => one.paymentAction === 'unapply',
    );
    assert.ok(confirm, 'the release is not confirmed');
    return (await visit(page, confirm)).status;
  };

  /** The list of a record type: does its page lead to "Ready to bill", and
   * what does that page answer when it is asked for by its address. */
  const readyToBill = async (type: string) => {
    const list = new URL('/', app.baseUrl);
    list.searchParams.set('surface', `${N}surface.${type}_list`);
    list.searchParams.set(
      `${N}parameter.${type}_list_legal_entity_scope`,
      COMPANY,
    );
    const page = await visit(list);
    assert.match(words(page.html), /Sections/u, 'the list was not shown');
    list.searchParams.set('ready', '1');
    const ready = await visit(list);
    return {
      offered: /Ready to bill/u.test(page.html),
      asked: ready.status,
      page: words(ready.html),
    };
  };

  /** What the books hold by role, debit less credit, in dollars. */
  const books = async () => {
    const { rows } = await pool.query<{ role: string; net: string }>(
      `SELECT replace(a.kind_role_id,'northstar.ledger:role.','') AS role,
              sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        GROUP BY 1`,
    );
    return Object.fromEntries(rows.map((r) => [r.role, Number(r.net)]));
  };
  const since = async () => {
    const before = await books();
    return async () =>
      Object.fromEntries(
        Object.entries(await books())
          .map(([role, net]) => [role, net - (before[role] ?? 0)] as const)
          .filter(([, net]) => net !== 0)
          .map(([role, net]) => [role, cents(net)]),
      );
  };
  /** What a draft comes to: its total stands on it once it is issued. */
  const draftTotal = async (bill: string) =>
    (await linesOf(BILL, bill))
      .reduce(
        (sum, { values }) =>
          sum + Number(values[field(`${BILL}_lines_amount`)]),
        0,
      )
      .toFixed(2);
  return {
    ...w,
    review,
    posted,
    shown,
    money,
    linesOf,
    section,
    deal,
    all,
    worksOf,
    stateOf,
    makeWorks,
    makeWork,
    startByHand,
    billUpTo,
    issue,
    voided,
    receive,
    hold,
    useHeld,
    release,
    readyToBill,
    since,
    balance: (bill: string) => money(BILL, bill, 'balance'),
    total: (bill: string) => money(BILL, bill, 'total'),
    drafted: draftTotal,
    draftTotal,
    price: (project: string) => money(DEAL, project, 'agreed_price'),
  };
}
