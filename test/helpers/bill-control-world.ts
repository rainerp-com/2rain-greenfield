/**
 * BILL-CONTROL-1: the company of `bill-control-designs.ts` with its books, its
 * pages as the manager meets them, and staff who hold the roles that approve.
 *
 * Disclosed fixture setup: staff accounts and sessions are rows; people get
 * their roles by the owner's signed decision (as approve-by-amount-world.ts).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { BILL, billControl, field, relation } from './bill-control-designs.js';
import {
  ticksToPay,
  today,
  withMonthlyBooks,
  type Json,
  type MonthlyBooksWorld,
  type Page,
} from './monthly-books-world.js';
import { withStaffOwner } from './staff-role-assignment.js';

export type Run = <T>(
  work: (view: RequestRuntimeView) => Promise<T>,
) => Promise<T>;
export interface BillOf {
  readonly name: string;
  readonly supplier: string;
  readonly company?: string;
  readonly currency?: string;
  readonly lines: readonly {
    readonly item?: string;
    readonly quantity?: string;
    readonly price?: string;
    readonly amount: string;
    readonly agreement?: string;
    readonly unit?: string;
  }[];
}

/** The fields of the page's form that has this text in it. */
export function formWith(html: string, marker: string): Record<string, string> {
  const form = [...html.matchAll(/<form[^>]*>[\s\S]*?<\/form>/gu)]
    .map(([text]) => text)
    .find((text) => text.includes(marker));
  assert.ok(form, `no form with ${marker}`);
  return Object.fromEntries(
    [...form.matchAll(/<input[^>]*>/gu)].flatMap(([tag]) => {
      const name = / name="([^"]*)"/u.exec(tag)?.[1];
      return name && !/type="checkbox"/u.test(tag)
        ? [[name, / value="([^"]*)"/u.exec(tag)?.[1] ?? '']]
        : [];
    }),
  );
}

export async function withBillControl(
  slug: string,
  run: (w: Awaited<ReturnType<typeof worldOf>>) => Promise<void>,
  chain: readonly Json[] = [...billControl(), ticksToPay()],
  /** One more person, with a role of the company's own. */
  also?: { readonly name: string; readonly role: string },
  /** And others, in this order. */
  others: readonly { readonly name: string; readonly role: string }[] = [],
) {
  await withMonthlyBooks(slug, chain, async (books) => {
    const url = new URL(books.world.databaseUrl);
    const connection = {
      host: url.hostname,
      port: Number(url.port),
      user: decodeURIComponent(url.username),
      database: url.pathname.slice(1),
    };
    const runtimePool = new pg.Pool({
      ...connection,
      max: 6,
      user: 'north_star_runtime',
    });
    try {
      const scope = {
        tenantId: books.tenantId,
        environmentId: books.environmentId,
      };
      await withStaffOwner(
        books.pool,
        connection,
        scope,
        async ({ erpHandle, account, give }) => {
          const views = new PostgresRequestRuntimeViewService(runtimePool);
          const policy = new PostgresCurrentPolicyGateway(runtimePool, []);
          const ownerEntry = new AuthenticatedRequestRuntimeEntryAdapter(
            staffRequestEntry(runtimePool, () => ({
              ...scope,
              digest: digest(erpHandle),
              foreground: true,
            })),
            views,
            policy,
          );
          const person = async (name: string, role: string): Promise<Run> => {
            const principalId = await account(name);
            await give(principalId, role);
            const entry = new AuthenticatedRequestRuntimeEntryAdapter(
              new AuthenticatedRequestEntryAdapter(async () => ({
                ...scope,
                principalId,
              })),
              views,
              policy,
            );
            return (work) => entry.run({}, work);
          };
          const more: Run[] = [];
          for (const one of others) more.push(await person(one.name, one.role));
          await run(
            await worldOf(books, {
              more,
              owner: (work) => ownerEntry.run({}, work),
              cho: await person('Cho Checker', 'Checker'),
              hana: await person('Hana Head', 'Head'),
              ...(also && { also: await person(also.name, also.role) }),
            }),
          );
        },
      );
    } finally {
      await runtimePool.end();
    }
  });
}

async function worldOf(
  w: MonthlyBooksWorld,
  people: Readonly<Record<'owner' | 'cho' | 'hana', Run>> & {
    readonly also?: Run;
    readonly more: readonly Run[];
  },
) {
  const made = async (local: string, input: Json) => {
    const done = await w.world.invoke(local, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const own = (local: string) => field(`custom_office_bill_${local}`);
  const agreement = async (
    name: string,
    price: string | null,
    came: string,
    company: string = COMPANY,
    currency = 'CAD',
    unit?: string,
  ) => {
    const recordId = randomUUID();
    await made('custom_loom_agreement_create', {
      recordId,
      legalEntityId: company,
      relations: {},
      values: {
        [field('custom_loom_agreement_name')]: name,
        [field('custom_loom_agreement_currency')]: currency,
        [field('custom_loom_agreement_agreed_price')]: price,
        [field('custom_loom_agreement_came')]: came,
        ...(unit !== undefined && {
          [field('custom_loom_agreement_counted_in')]: unit,
        }),
      },
    });
    return recordId;
  };
  const addLine = (
    bill: string,
    at: number,
    line: BillOf['lines'][number],
    company: string = COMPANY,
  ) =>
    made('custom_office_bill_lines_create', {
      recordId: randomUUID(),
      legalEntityId: company,
      values: {
        [own('lines_line_number')]: String(at),
        [own('lines_item')]: line.item ?? 'Thread',
        [own('lines_amount')]: line.amount,
        [own('lines_unit_price')]: line.price ?? null,
        [own('lines_quantity')]: line.quantity ?? null,
        ...(line.unit !== undefined && {
          [own('lines_counted_in')]: line.unit,
        }),
      },
      relations: {
        [relation('custom_office_bill_lines_parent')]: bill,
        ...(line.agreement && {
          [relation('custom_office_bill_lines_agreement')]: line.agreement,
        }),
      },
    });
  const draft = async ({
    name,
    supplier,
    company,
    currency,
    lines,
  }: BillOf) => {
    const recordId = randomUUID();
    await made('custom_office_bill_create', {
      recordId,
      legalEntityId: company ?? COMPANY,
      values: {
        [own('name')]: name,
        [own('currency')]: currency ?? 'CAD',
        [own('document_date')]: today(),
      },
      relations: { [relation('custom_office_bill_supplier')]: supplier },
    });
    for (const [at, line] of lines.entries())
      await addLine(recordId, at + 1, line, company);
    return recordId;
  };
  const page = (bill: string, company: string = COMPANY) =>
    w.recordUrl('custom_office_bill', bill, {}, company);
  /** Issue, pressed on the bill's own page. */
  const pressIssue = async (bill: string, company?: string): Promise<Page> => {
    const at = page(bill, company);
    const open = await w.visit(at);
    return w.visit(at, formWith(open.html, 'custom_office_bill_action_issue'));
  };
  /** The yes on the page that shows what Issue does, or asks. */
  const go = (bill: string, on: Page, marker: string, company?: string) =>
    w.visit(page(bill, company), formWith(on.html, marker));
  const askFor = async (bill: string, company?: string) =>
    go(bill, await pressIssue(bill, company), 'askApproval', company);
  const confirm = (bill: string, on: Page, company?: string) =>
    go(bill, on, 'confirmationGrant', company);
  const list = (who: Run) =>
    who((view) => w.app.runtime.recordApprovals.worklist(view));
  const waiting = async (who: Run, bill: string) =>
    (await list(who)).filter(
      (one) => one.recordId === bill && one.status === 'PENDING',
    );
  const decide = async (
    who: Run,
    bill: string,
    reason = 'Agreed by phone with the supplier',
    decision: 'APPROVED' | 'DECLINED' = 'APPROVED',
  ) => {
    const [request] = await waiting(who, bill);
    assert.ok(request, 'nothing waits for this person');
    return who((view) =>
      w.app.runtime.recordApprovals.decide(
        view,
        request.approvalId,
        decision,
        reason,
      ),
    );
  };
  const stateOf = async (bill: string) => {
    const found = (await w.documents(BILL)).find((one) => one.id === bill);
    return `${found?.balance ?? 'none'} ${found?.state ?? 'gone'}`;
  };
  /** A page, or a press of its form, as this person meets it. */
  const visitAs = async (
    who: Run,
    at: string,
    body?: Readonly<Record<string, string>>,
  ) => {
    const url = at.slice(at.indexOf('/?'));
    const gateways = w.app.runtime as never;
    const answer = await who((view) =>
      body
        ? submitSurfaceRuntimeIntent(view, url, body, gateways)
        : renderSurfaceRuntimeWithData(view, url, gateways),
    );
    return {
      status: answer.statusCode,
      to: 'location' in answer ? answer.location : undefined,
      html: /<main[\s\S]*<\/main>/u.exec(answer.html)?.[0] ?? answer.html,
      file: 'download' in answer ? String(answer.download?.body) : undefined,
    };
  };
  return {
    ...w,
    visitAs,
    people,
    agreement,
    addLine,
    draft,
    page,
    pressIssue,
    askFor,
    go,
    confirm,
    list,
    waiting,
    decide,
    stateOf,
  };
}
export type BillControlWorld = Awaited<ReturnType<typeof worldOf>>;
