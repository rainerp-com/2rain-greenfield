import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  manualRepairDefinition,
  UNIT,
  UNIT_LINK,
} from './ledger-cost-object-fixture.js';
import { applicationFromFixture } from './open-item-fixture.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffDocumentGateway } from './staff-document-stock.js';
import { staffStartBooks } from './staff-books-start.js';

const NS = 'northstar.app:';
export const JOURNAL_POST = NS + 'operation.bookkeeping_draft_post';
export const RULED = 'reversals@2026-12-23/9';
/** The journal's own page, as its link names it. */
export const journalPage = (company: string, recordId: string) =>
  '/?' +
  new URLSearchParams({
    surface: NS + 'surface.bookkeeping_draft_detail',
    record: recordId,
    [NS + 'parameter.bookkeeping_draft_get_legal_entity_scope']: company,
  }).toString();
/** The words of one panel of a page, without its tags; null when absent. */
/** The part of a journal's page that speaks of its reversal. */
export const REVERSAL_PART =
  'data-record-part="default/northstar.journals:source.reversal"';
export const panelText = (html: string, attribute: string) =>
  new RegExp(`<section[^>]*${attribute}[^>]*>([\\s\\S]*?)</section>`, 'u')
    .exec(html)?.[1]
    ?.replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ') ?? null;
export const CLOSE_BOOKS = NS + 'action.bookkeeping_books_close';

/** SIGNIN-CARE-1: a company whose manual journal carries a cost column, as
 * the first record type that collects costs gives it. */
export function reversingJournalInitial() {
  const definition = manualRepairDefinition();
  return {
    authored: definition.authored,
    compiled: applicationFromFixture(definition as never),
  };
}

/** The signed-in person's own commands: every one goes through the staff
 * entry and gateways of the deployed ERP, with the grant a page would carry. */
export async function reversingJournals(
  f: BrowserStaffFixture,
  handle: string,
  principal: string,
) {
  const { entry, operationGateway, operationMediation } =
    await staffDocumentGateway(f, handle);
  const invoke = (name: string, input: Record<string, unknown>) =>
    entry.run({}, async (view) => {
      const operationId = NS + 'operation.' + name;
      const definition = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((op) => op.operationId === operationId);
      assert.ok(definition, 'not published: ' + operationId);
      const result = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as ImmutableJsonValue,
          idempotencyKey: randomUUID(),
          confirmationGrant: null,
        },
        operationMediation.issueInvocation(view, 'UI'),
      );
      assert.equal(result.outcome, 'succeeded', name);
      return result.readBack;
    });
  const books = (date: string) =>
    staffStartBooks(f, handle, principal, f.company, date, [
      { code: '1000', kind: 'cash', label: 'Bank' },
      { code: '6000', kind: 'expense', label: 'Repairs' },
    ]);
  const unit = async (name: string) => {
    const recordId = randomUUID();
    await invoke('custom_unit_create', {
      recordId,
      legalEntityId: f.company,
      relations: {},
      values: { [NS + 'field.custom_unit_name']: name },
    });
    return recordId;
  };
  /** The review of the journal's Post, and the confirmed press of it. */
  const review = (recordId: string) =>
    entry.run({}, async (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        JOURNAL_POST,
        recordId,
        f.company,
      ),
    );
  const press = (
    prepared: Awaited<ReturnType<typeof review>>,
    idempotencyKey = randomUUID(),
  ) =>
    entry
      .run({}, async (view) =>
        operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: JOURNAL_POST,
            input: prepared.review.input,
            idempotencyKey,
            confirmationGrant: prepared.grant,
          },
          operationMediation.issueInvocation(view, 'UI'),
        ),
      )
      .then(
        (result) => result.outcome as string,
        (error: unknown) => (error as Error).message,
      );
  /** What each journal's posting review said, in the order of posting. */
  const cards: string[] = [];
  /** A posted journal dated `date` that is to be reversed on `reverseOn`. */
  const post = async (
    date: string,
    reverseOn: string,
    costTo: string,
    amount = '350',
  ) => {
    const draft = randomUUID();
    await invoke('bookkeeping_draft_create', {
      recordId: draft,
      legalEntityId: f.company,
      relations: {},
      values: {
        [NS + 'field.bookkeeping_draft_kind']:
          NS + 'option.bookkeeping_draft_kind_manual',
        [NS + 'field.bookkeeping_draft_currency']: 'CAD',
        [NS + 'field.bookkeeping_draft_date']: date,
        [NS + 'field.bookkeeping_draft_reverse_on']: reverseOn,
        [NS + 'field.bookkeeping_draft_memo']: 'Repairs not billed yet',
      },
    });
    for (const [i, account, side] of [
      [1, '6000', 'debit'],
      [2, '1000', 'credit'],
    ] as const)
      await invoke('bookkeeping_draft_line_create', {
        recordId: randomUUID(),
        legalEntityId: f.company,
        relations: {
          [NS + 'relation.bookkeeping_draft_line_draft']: draft,
          ...(i === 1 ? { [UNIT_LINK]: costTo } : {}),
        },
        values: {
          [NS + 'field.bookkeeping_draft_line_number']: String(i),
          [NS + 'field.bookkeeping_draft_line_account_code']: account,
          [NS + 'field.bookkeeping_draft_line_side']:
            NS + 'option.bookkeeping_draft_line_side_' + side,
          [NS + 'field.bookkeeping_draft_line_amount']: amount,
        },
      });
    await invoke('bookkeeping_draft_ready', {
      recordId: draft,
      expectedRevision: 1,
    });
    const card = await review(draft);
    cards.push(card.review.summary);
    assert.equal(await press(card), 'succeeded');
    return draft;
  };
  /** What the books hold for one journal: its lines, and its reversal's. */
  const stored = async (draft: string) =>
    (
      await f.pool.query<{
        kind: string;
        day: string;
        lines: readonly string[];
      }>(
        `SELECT x.entry_kind AS kind, to_char(x.accounting_date,'YYYY-MM-DD') AS day,
                (SELECT jsonb_agg(a.account_code || ' ' || l.side || ' ' || l.amount || ' ' ||
                          coalesce(l.dimension_set_id::text,'-') ORDER BY l.line_number)
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                  WHERE l.entry_id = x.entry_id) AS lines
           FROM platform.ledger_entries x
          WHERE x.entry_id IN (SELECT o.entry_id FROM platform.ledger_entries o WHERE o.record_id = $1)
             OR x.reverses_entry_id IN (SELECT o.entry_id FROM platform.ledger_entries o WHERE o.record_id = $1)
          ORDER BY x.entry_number`,
        [draft],
      )
    ).rows;
  const closedThrough = async () =>
    (
      await f.pool.query<{ day: string | null }>(
        `SELECT to_char(closed_through,'YYYY-MM-DD') AS day FROM platform.ledger_companies WHERE company_id=$1`,
        [f.company],
      )
    ).rows[0]!.day;
  return {
    cards,
    books,
    unit,
    review,
    press,
    post,
    stored,
    closedThrough,
    UNIT,
  };
}
