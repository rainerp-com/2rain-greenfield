/**
 * MONEY-ASKS-1: a company that agrees work with a customer, bills it line by
 * line, takes deposits for it and voids invoices. Set up by the drafts of
 * Customize's own forms and compiled as the installed application; every
 * record and press goes through the operation or the form its page sends.
 * Jobs and extras are words of this test only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  draftLineBilling,
  draftSettlement,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome } from './billing-drafts-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { N, ZONE, entity, field, relation, type Json } from './proof-names.js';
import {
  composeSteps,
  initialOf,
  link,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';
import { visibleText } from './visible-text.js';

export const JOB = 'custom_jobs';
export const EXTRA = 'custom_extras';
export const BILL = 'custom_bill';
export const PAYMENT = 'custom_payments';
export const HELD = 'custom_deposits_held';
export const MANAGER = {
  headers: { cookie: 'northstar-demo-actor=manager' },
} as const;

const named = { label: 'Name', type: 'text', required: true };
const currency = { label: 'Currency', type: 'currency', required: true };
const work = (type: string) => ({
  kind: 'addLineTable',
  entity: entity(type),
  label: 'Work',
  fields: [
    { label: 'Work', type: 'text', required: true },
    {
      label: 'Agreed',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  ],
});
const billed = (type: string, label: string): Step => ({
  name: `${type} is billed line by line`,
  draft: (authored) => {
    const offers = lineBillingTargets(authored).filter(
      (one) =>
        one.source === entity(type) &&
        one.document === entity(BILL) &&
        one.amount === field(`${type}_lines_agreed`),
    );
    assert.ok(offers.length, `${type} can be billed`);
    return draftLineBilling(offers, lineBillingKey(offers[0]!), label).member;
  },
});
const held = (label: string, prefix: string, heldFor: string): Step => ({
  name: label,
  draft: (authored) => {
    const made = draftCustomerCreditRefund(authored, label, {
      credit: entity(PAYMENT),
      applicationLabel: `${label} uses`,
      prefix,
      heldFor: entity(heldFor),
    });
    assert.equal(made.status, 'drafted', JSON.stringify(made));
    return (made as { change: unknown }).change;
  },
});

export const MONEY_STEPS: readonly Step[] = [
  {
    name: 'Jobs, and the extras of a job',
    draft: () =>
      set([
        recordType('Jobs', [named, currency]),
        link(entity(JOB), 'Customer', entity('party')),
        work(JOB),
        recordType('Extras', [named, currency]),
        link(entity(EXTRA), 'Job', entity(JOB)),
        link(entity(EXTRA), 'Customer', entity('party')),
        work(EXTRA),
      ]),
  },
  {
    name: 'Bills',
    draft: () =>
      set(
        openDocument(
          entity(BILL),
          'Bill',
          entity('party'),
          'B',
        ) as unknown as unknown[],
      ),
  },
  billed(JOB, 'Bill the job'),
  billed(EXTRA, 'Bill the extra'),
  {
    name: 'Payments',
    draft: (authored) =>
      draftSettlement(authored, 'Payments', {
        target: entity(BILL),
        applicationLabel: 'Payment uses',
        prefix: 'P',
      }),
  },
  held('Deposits held', 'D', JOB),
];

/** The same, and the company says that a deposit is a part of the price. */
export const PRICE_STEPS: readonly Step[] = [
  ...MONEY_STEPS,
  {
    name: 'A deposit is a part of the price',
    draft: () => ({
      kind: 'declareHeldMoney',
      entity: entity(HELD),
      partOfPrice: true,
    }),
  },
];

/** The first, where a job also hands over a unit that comes back. */
export const HIRE_STEPS: readonly Step[] = [
  ...MONEY_STEPS,
  {
    name: 'Tents that a job books',
    draft: () => recordType('Tents', [named]),
  },
  {
    name: 'A job books a tent, hands it over and takes it back',
    draft: (authored) => {
      const resources = bookableResourceTargets(authored as never);
      const resource = draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: {
          action: 'declare',
          entityId: entity('custom_tents'),
        },
      });
      return set([
        resource,
        draftBookingSlot(
          resources,
          bookingOwnerTargets(authored as never),
          {
            kind: 'declareBookingSlot',
            bookingSlot: {
              action: 'declare',
              ownerEntityId: entity(JOB),
              resourceEntityId: entity('custom_tents'),
              role: 'unit',
              roleLabel: 'Tent',
              fulfilment: 'tracked',
              maxBackdateDays: 31,
            },
          },
          [resource],
        ),
      ]);
    },
  },
];

const words = visibleText;
const plain = (amount: string) => String(Number(amount));
export const said = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { sentence?: string }) => error.sentence ?? error.message,
  );
/** Every form of a page: the values it would post. */
export const formsOf = (html: string) =>
  html
    .split('<form')
    .slice(1)
    .map((one) =>
      Object.fromEntries(
        [
          ...one
            .split('</form>')[0]!
            .matchAll(
              /<input(?! type="radio")[^>]*?name="([^"]+)"[^>]*?value="([^"]*)"/gu,
            ),
        ].map(([, name, value]) => [
          name!,
          value!
            .replaceAll('&quot;', '"')
            .replaceAll('&#39;', "'")
            .replaceAll('&amp;', '&'),
        ]),
      ),
    );

async function office(
  app: Awaited<ReturnType<typeof startComposedApplication>>,
  pool: Pool,
  database: string,
) {
  const { runtime } = app;
  const world = worldOver(runtime, database);
  const press = async (operation: string, input: Json) => {
    const done = await world.invoke(operation, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const tried = (operation: string, input: Json) =>
    outcome(world.invoke(operation, input as never));
  const create = async (
    type: string,
    values: Json,
    links: Record<string, string> = {},
  ) => {
    const recordId = randomUUID();
    await press(`${type}_create`, {
      recordId,
      ...(type !== 'party' && { legalEntityId: COMPANY }),
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
      ),
      relations: Object.fromEntries(
        Object.entries(links).map(([k, v]) => [relation(`${type}_${k}`), v]),
      ),
    });
    return recordId;
  };
  const read = (type: string, id: string) => world.read(type, id);
  const onRecord = async (type: string, recordId: string, args?: Json) => ({
    recordId,
    expectedRevision: (await read(type, recordId)).revision,
    ...(args && { arguments: args }),
  });
  const edit = async (type: string, id: string, values: Json) =>
    press(`${type}_update`, {
      ...(await onRecord(type, id)),
      patch: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
      ),
    });
  const company = async (args: Json) => ({
    recordId: COMPANY,
    expectedRevision: (await read('legal_entity', COMPANY)).revision,
    arguments: args,
  });
  await press(
    'bookkeeping_books_start_set',
    await company({ date: '2020-01-01', expectedPrior: '' }),
  );
  await press(
    'bookkeeping_chart_setup',
    await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }),
  );
  const customer = await create('party', { number: 'C-1', name: 'Customer A' });
  // What a button bills is earned on the day it is pressed.
  const day = new Date().toLocaleDateString('en-CA', {
    timeZone: ZONE,
  });

  const priced = async (
    type: string,
    name: string,
    lines: readonly (readonly [work: string, agreed: string | null])[],
    links: Record<string, string> = {},
    currencyCode = 'CAD',
  ) => {
    const id = await create(
      type,
      { name, currency: currencyCode },
      { customer, ...links },
    );
    const made: string[] = [];
    for (const [k, [text, agreed]] of lines.entries())
      made.push(
        await create(
          `${type}_lines`,
          {
            line_number: String(k + 1),
            work: text,
            ...(agreed !== null && { agreed: plain(agreed) }),
          },
          { parent: id },
        ),
      );
    return { id, lines: made };
  };
  const review = (operation: string, id: string, more?: Json) =>
    runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        `${N}operation.${operation}`,
        id,
        COMPANY,
        more as never,
      ),
    );
  type Reviewed = Awaited<ReturnType<typeof review>>;
  const confirm = async (operation: string, reviewed: Reviewed) => {
    const done = await runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: `${N}operation.${operation}`,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: randomUUID(),
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const posted = async (operation: string, id: string, more?: Json) => {
    const reviewed = await review(operation, id, more);
    await confirm(operation, reviewed);
    return reviewed.review.summary;
  };

  /** What a button drafts from a record; null when there is nothing. */
  const bill = async (type: string, id: string) => {
    const done = await press(`${type}_bill_generate`, await onRecord(type, id));
    return (done.capabilityResult as { documentId: string | null }).documentId;
  };
  const linesOf = (id: string) =>
    world.list(`${N}query.${BILL}_lines_list`, {
      parentScope: {
        recordId: id,
        relationId: relation(`${BILL}_lines_parent`),
      },
    });
  const amounts = async (id: string) =>
    (await linesOf(id))
      .map(({ values }) =>
        Number(values[field(`${BILL}_lines_amount`)]).toFixed(2),
      )
      .sort();
  const issue = async (id: string) => {
    await edit(BILL, id, { document_date: day });
    await posted(`${BILL}_action_issue`, id);
    return id;
  };
  /** An issued invoice of all that a record has to bill. */
  const billAndIssue = async (type: string, id: string) =>
    issue((await bill(type, id))!);

  const receive = async (amount: string, from = customer) => {
    const id = await create(
      PAYMENT,
      {
        name: 'Deposit',
        currency: 'CAD',
        document_date: day,
        amount: plain(amount),
      },
      { customer: from },
    );
    await posted(`${PAYMENT}_action_issue`, id);
    return id;
  };
  const draftHold = (
    type: string,
    record: string,
    amount: string,
    from = customer,
  ) =>
    create(
      type,
      {
        name: 'Held',
        currency: 'CAD',
        document_date: day,
        amount: plain(amount),
      },
      { customer: from, held_for: record },
    );
  /** So much of a payment held for a record: the review's words, or why not. */
  const hold = async (
    payment: string,
    record: string,
    amount: string,
    type = HELD,
  ) => {
    const id = await draftHold(type, record, amount);
    const summary = await posted(`${type}_action_issue`, id, {
      source: payment,
      applicationId: randomUUID(),
    });
    return { id, summary };
  };
  const urlOf = (type: string, recordId: string) => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${N}surface.${type}_detail`);
    url.searchParams.set('record', recordId);
    url.searchParams.set(
      `${N}parameter.${type}_get_legal_entity_scope`,
      COMPANY,
    );
    return url;
  };
  const visit = async (
    url: URL,
    body?: Readonly<Record<string, string>>,
    actor: { readonly headers: { readonly cookie: string } } = MANAGER,
  ) => {
    const answer = await fetch(
      url,
      body
        ? {
            method: 'POST',
            headers: { ...actor.headers, origin: url.origin },
            body: new URLSearchParams(body),
            redirect: 'manual',
          }
        : actor,
    );
    const html = await answer.text();
    return { status: answer.status, html, text: words(html) };
  };
  /** Pressing Void on a document's own page: the first answer. */
  const pressVoid = async (
    id: string,
    answers: Readonly<Record<string, string>> = {},
    type = BILL,
  ) => {
    const page = await visit(urlOf(type, id));
    const form = formsOf(page.html).find((one) =>
      one.operationId?.endsWith(`${type}_action_void`),
    );
    assert.ok(form, 'no Void on the page');
    return visit(urlOf(type, id), { ...form, ...answers });
  };
  /** The next form of a page, with what a person fills in. */
  const goOn = (
    type: string,
    id: string,
    html: string,
    answers: Readonly<Record<string, string>> = {},
  ) =>
    visit(urlOf(type, id), {
      ...formsOf(html).find((one) => one.operationId ?? one.voidAction)!,
      ...answers,
    });
  /** "Review held money", then "Confirm use of held money", on the payment's
   * own page. */
  const useHeld = async (payment: string, bill: string, amount: string) => {
    const page = urlOf(PAYMENT, payment);
    page.searchParams.set('openBalances', 'held');
    const offered = formsOf((await visit(page)).html).find(
      (one) => one.paymentAction === 'heldUseReview',
    );
    assert.ok(offered, 'no held amount is offered');
    const reviewed = await visit(page, {
      ...offered,
      balanceTarget: bill,
      balanceAmount: amount,
    });
    const confirm = formsOf(reviewed.html).find(
      (one) => one.paymentAction === 'heldUse',
    );
    assert.ok(confirm, reviewed.text.slice(-900));
    assert.equal((await visit(page, confirm)).status, 303);
  };
  /** Nobody holds this right while it runs. */
  const without = async (permission: string, run: () => Promise<void>) => {
    const set = (at: string) =>
      pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`,
        [permission],
      );
    assert.ok((await set('now()')).rowCount, permission);
    try {
      await run();
    } finally {
      await set('NULL');
    }
  };
  /** Debit less credit of one role, in dollars. */
  const booked = async (role: string) =>
    Number(
      (
        await pool.query<{ net: string }>(
          `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS net
             FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE a.kind_role_id=$1`,
          [`northstar.ledger:role.${role}`],
        )
      ).rows[0]!.net,
    ) / 100;
  return {
    app,
    runtime,
    pool,
    world,
    customer,
    create,
    edit,
    press,
    tried,
    read,
    onRecord,
    priced,
    review,
    confirm,
    bill,
    linesOf,
    amounts,
    issue,
    billAndIssue,
    receive,
    draftHold,
    hold,
    urlOf,
    visit,
    pressVoid,
    goOn,
    booked,
    without,
    useHeld,
    page: async (type: string, id: string) =>
      (await visit(urlOf(type, id))).text,
  };
}
export type MoneyWorld = Awaited<ReturnType<typeof office>>;

export const withMoneyWorld = (
  slug: string,
  run: (world: MoneyWorld) => Promise<void>,
  steps: readonly Step[] = MONEY_STEPS,
) =>
  withEphemeralPostgres(
    slug,
    async ({ connection: c, pool }) => {
      const app = await startComposedApplication({
        compiledApplication: initialOf(composeSteps(steps)).compiled,
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: slug,
      });
      try {
        await run(await office(app, pool, String(c.database)));
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
