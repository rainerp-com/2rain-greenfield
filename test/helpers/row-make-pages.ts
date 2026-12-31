/**
 * BANK-RULES-1: the pages of a company with rules for its rows, for every test that
 * books, reads and undoes: lines of its bank as they came in, the buttons as a person
 * presses them, and what the books say after it. Every name and amount is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { ROW_MAKES } from '../../packages/canonical-model/src/row-make-source.js';
import { BANK_LINES } from '../../packages/canonical-model/src/standing-open-sources.js';
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineForm, engineHttp } from './engine-press.js';
import { firstOf, NS, type MonthlyBooksWorld } from './monthly-books-world.js';
import { LINES, MADE } from './row-rule-designs.js';
import { readSourceView } from './source-lists.js';

/** The second of a month, so many months from this one. */
export const second = (months: number) => firstOf(months).replace(/01$/u, '02');

export async function rowMakePages(
  w: MonthlyBooksWorld,
  buttons: { readonly book: PopupRevision; readonly undo: PopupRevision },
) {
  const { book, undo } = buttons;
  const line = async (
    day: string,
    amount: number,
    words: string,
    company: string = COMPANY,
    account = '1010',
    { currency = 'CAD', number = null as string | null } = {},
  ) => {
    const [coming] = await w.asOwner<{ id: string }>(
      `INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
         first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
       SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,$5,'file',$3,repeat(replace(gen_random_uuid()::text,'-',''),2),$4,$4,false,
           1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p RETURNING import_id AS id`,
      [
        company,
        w.accounts.get(`${company} ${account}`),
        `${randomUUID()}.csv`,
        day,
        currency,
      ],
    );
    const [made] = await w.asOwner<{ id: string }>(
      `INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words,bank_number)
       SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,i.currency_code,i.import_id,1,$2,$3,$4,$5
         FROM platform.bank_imports i WHERE i.import_id=$1 RETURNING line_id AS id`,
      [coming!.id, day, amount, words, number],
    );
    return made!.id;
  };
  const pathOf = async (
    surface: string,
    more = {},
    company: string = COMPANY,
  ) =>
    `/?${new URLSearchParams({
      surface,
      [await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          Promise.resolve(
            readCompiledSurfaceDataBinding(
              view as never,
              readCompiledSurfaceManifest(view as never).surfaces.find(
                ({ surfaceId }) => surfaceId === surface,
              )!,
            ).query.legalEntityScope!.operand.parameterId,
          ),
      )]: company,
      ...more,
    }).toString()}`;
  const lines = await pathOf(LINES);
  const made = await pathOf(MADE);
  const http = (actor = 'manager') =>
    engineHttp(w.app.baseUrl, {
      cookie: `northstar-demo-actor=${actor}`,
    });
  const text = (html: string) =>
    (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
      .replaceAll(/<[^>]*>/gu, ' ')
      .replaceAll('&quot;', '"')
      .replaceAll(/\s+/gu, ' ');
  const ruleId = (name: string) => `${NS}:rowrule.custom_${name}`;
  const review = async (
    row: string,
    typed: Readonly<Record<string, string>>,
    at = lines,
    actor = 'manager',
  ) => {
    const answer = await http(actor).review(at, book.actionId, typed, row);
    return { ...answer, text: text(answer.html) };
  };
  const yes = async (
    at: string,
    html: string,
    stepKey?: string,
    actor = 'manager',
  ) =>
    text(
      (
        await http(actor).post(at, {
          ...engineForm(html, 'review'),
          ...(stepKey && { stepKey }),
        })
      ).html,
    );
  const bookAs = async (row: string, rule: string, day: string, more = {}) => {
    const seen = await review(row, { rule: ruleId(rule), day, ...more });
    assert.equal(seen.status, 200, seen.text.slice(-1500));
    assert.match(seen.html, /data-step-review/u, seen.text.slice(-1500));
    return { seen, said: await yes(lines, seen.html) };
  };
  const read = (surface: string, company: string = COMPANY) =>
    w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        readSourceView(
          w.app.runtime.queryGateway,
          view as never,
          surface,
          'All',
          company,
        ),
    );
  const matched = async (row: string) =>
    (await read(LINES)).rows.find(({ rowId }) => rowId === row)!.text[
      BANK_LINES.matched
    ];
  /** Every entry since the last look, with its accounts and cents. */
  let seenEntries = 0;
  const entries = async () => {
    const all = await w.asOwner<{ said: string }>(
      `SELECT x.accounting_date || ' ' || x.entry_kind || ' ' || string_agg(a.account_code || l.side || l.amount, ' ' ORDER BY l.line_number) AS said
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
         JOIN platform.ledger_accounts a USING (tenant_id, environment_id, account_id)
        GROUP BY x.entry_id, x.accounting_date, x.entry_kind, x.recorded_at ORDER BY x.recorded_at, x.entry_id`,
    );
    const fresh = all.slice(seenEntries).map(({ said }) => said);
    seenEntries = all.length;
    return fresh;
  };
  const undoOf = async (row: { readonly rowId: string }, actor = 'manager') => {
    const asked = await http(actor).review(made, undo.actionId, {}, row.rowId);
    return { ...asked, text: text(asked.html) };
  };
  const newest = async () =>
    (await read(MADE)).rows.filter(
      ({ text: one }) => one[ROW_MAKES.stands] === 'Stands',
    );

  return {
    line,
    pathOf,
    lines,
    made,
    http,
    text,
    ruleId,
    review,
    yes,
    bookAs,
    read,
    matched,
    entries,
    undoOf,
    newest,
  };
}
