/**
 * PAY-ONLINE-1: the harbour with the four lists and the five buttons it needs to book what came
 * online, take it back, bring a payout to the bank and match it with a line, and what the tests
 * of payouts do on those pages. Money that waits for the bank is account 1050.
 */
import assert from 'node:assert/strict';

import {
  PAY_SOURCE,
  PAYOUT,
  PAYOUTS_SOURCE,
} from '../../packages/canonical-model/src/online-payment-types.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  BANK_LINES_SOURCE,
  BANK_MATCHES_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineForm, engineHttp } from './engine-press.js';
import { booksAuthored, type Json, NS } from './monthly-books-world.js';
import {
  type Connected,
  harbour,
  type OnlinePaymentWorld,
  withOnlinePayments,
} from './online-payment-world.js';
import type { StandInPayment } from './payment-stand-ins.js';
import { readSourceView, readyList } from './source-lists.js';
import { MOORING } from './write-off-designs.js';

const page = (name: string) => `${NS}:surface.custom_${name}_list`;
const PAYMENTS = page('payments_online');
const PAYOUTS = page('payouts');
const LINES = page('bank_lines');
const MATCHES = page('matches_with_the_bank');
export const text = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&#39;', "'")
    .replaceAll(/\s+/gu, ' ');
export const main = (html: string) =>
  text(html.slice(html.indexOf('<main'), html.indexOf('</main')));
export const today = () => new Date().toISOString().slice(0, 10);

export type PayoutWorld = Awaited<ReturnType<typeof payoutsOver>>;
type Acts = Readonly<
  Record<
    'book' | 'back' | 'bring' | 'match' | 'undo',
    { readonly actionId: string }
  >
>;

export async function withPayouts(
  slug: string,
  run: (p: PayoutWorld, w: OnlinePaymentWorld) => Promise<void>,
  /** What a company adds on top, of the design as it is then. */
  more: (chain: readonly Json[]) => readonly Json[] = () => [],
): Promise<void> {
  const lists: Json[] = [];
  for (const source of [
    PAY_SOURCE,
    PAYOUTS_SOURCE,
    BANK_LINES_SOURCE,
    BANK_MATCHES_SOURCE,
  ])
    lists.push(
      readyList(source)(
        booksAuthored([...harbour(), ...lists]) as never,
      ) as unknown as Json,
    );
  const placed = booksAuthored([...harbour(), ...lists]);
  const button = (surface: string, kind: string) => {
    const option = allPopupOptions(placed as never).find(
      (one) => one.surface === surface && one.engine?.kind === kind,
    );
    assert.ok(option, `${kind} is not offered on ${surface}`);
    return popupCommand([option], {
      option: popupOptionId(option),
      inputs: option.fields.map(({ id }) => ({
        binding: id,
        source: 'entry',
      })),
      label: 'Press',
      yes: 'Yes',
    });
  };
  const acts = {
    book: button(PAYMENTS, 'bookPayment'),
    back: button(PAYMENTS, 'takeBackPayment'),
    bring: button(PAYOUTS, 'bringPayout'),
    match: button(LINES, 'matchLine'),
    undo: button(MATCHES, 'undoMatch'),
  };
  const said = {
    kind: 'declareMatching',
    days: '5',
    most: '2.50',
    differenceAccount: '6000',
  };
  await withOnlinePayments(
    slug,
    async (w) => run(await payoutsOver(w, acts), w),
    (chain) => {
      const own = [...lists, ...Object.values(acts), said] as unknown as Json[];
      return [...own, ...more([...chain, ...own])];
    },
  );
}

async function payoutsOver(w: OnlinePaymentWorld, acts: Acts) {
  const cookie = { cookie: 'northstar-demo-actor=manager' };
  const http = engineHttp(w.app.baseUrl, cookie);
  await w.mayConnect();
  await w.mayAsk();
  for (const right of ['bank_deposit', 'bank_reconcile'])
    await w.may(
      `northstar.ledger:permission.${right}`,
      'northstar.ledger:capability.bank',
    );
  await w.named('manager', 'Robin Hale');
  const ada = await w.supplier('Ada Moss');
  const bank = w.accounts.get(`${COMPANY} 1010`)!;
  const read = <T>(work: (view: never) => Promise<T>) =>
    w.app.runtime.entry.run({ headers: cookie }, (view) => work(view as never));
  const pathOf = async (surface: string) => {
    const scope = await read((view) =>
      Promise.resolve(
        readCompiledSurfaceDataBinding(
          view,
          readCompiledSurfaceManifest(view).surfaces.find(
            ({ surfaceId }) => surfaceId === surface,
          )!,
        ).query.legalEntityScope!.operand.parameterId,
      ),
    );
    return `/?${new URLSearchParams({ surface, [scope]: COMPANY }).toString()}`;
  };
  const paths = {
    payments: await pathOf(PAYMENTS),
    payouts: await pathOf(PAYOUTS),
    lines: await pathOf(LINES),
    matches: await pathOf(MATCHES),
  };
  const look = async (
    path: string,
    act: { readonly actionId: string },
    row: string,
    answers: Readonly<Record<string, string>> = {},
  ) => {
    const { html } = await http.review(path, act.actionId, answers, row);
    return { html, says: main(html), form: engineForm(html, 'review') };
  };
  const press = async (...args: Parameters<typeof look>) => {
    const { says, form } = await look(...args);
    assert.ok(form.stepDigest, says);
    const done = main((await http.post(args[0], form)).html);
    assert.match(
      done,
      /is booked|taken back in the books|brought to the bank in the books|line is matched|match is undone/u,
      done,
    );
    return says;
  };
  const idOf = async (table: string, id: string, reference: string) =>
    (
      await w.asOwner<{ id: string }>(
        `SELECT ${id} AS id FROM platform.${table} WHERE reference=$1`,
        [reference],
      )
    )[0]!.id;
  const payment = (one: StandInPayment) =>
    idOf('pay_payments', 'payment_id', one.id);
  const onAccount = async (code: string) =>
    Number(
      (
        await w.asOwner<{ sum: string }>(
          `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS sum FROM platform.ledger_lines l
                   JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id) WHERE l.company_id=$1 AND a.account_code=$2`,
          [COMPANY, code],
        )
      )[0]!.sum,
    );
  const waiting = () => onAccount('1050');
  /** The service tells everything it has until now. */
  const hear = async (at: Connected) => {
    await w.wait(1, at);
    await w.work(at.there);
  };
  /** One invoice, asked for online, paid there and booked. */
  const paid = async (
    at: Connected,
    amount: number,
    fee: number,
    booked = true,
    on: Date = new Date(),
  ) => {
    const invoice = await w.invoice(ada, String(amount / 100));
    const link = await w.open(at, invoice, amount);
    await w.work(at.there);
    const one = at.there.pay(
      at.there.pages.get((await w.link(link)).reference!)!,
      { fee: BigInt(fee), at: on },
    );
    await hear(at);
    if (booked)
      await press(paths.payments, acts.book, await payment(one), {
        use: 'yes',
      });
    return Object.assign(one, { invoice });
  };
  const payout = async (at: Connected, made: { readonly id: string }) => {
    await hear(at);
    return idOf('pay_payouts', 'payout_id', made.id);
  };
  /** What the manager reads in one of the two lists, in one company. */
  const listed = async (
    which: 'payments' | 'payouts',
    company = COMPANY as string,
  ) =>
    (
      await read((view) =>
        readSourceView(
          w.app.runtime.queryGateway,
          view,
          which === 'payments' ? PAYMENTS : PAYOUTS,
          'All',
          company,
        ),
      )
    ).rows;
  const row = async (id: string) => {
    const one = (await listed('payouts')).find(({ rowId }) => rowId === id)!;
    return [one.text[PAYOUT.stands], one.text[PAYOUT.why] ?? null];
  };
  /** What to do with a payout that is not brought to the bank any more. */
  const way = async (id: string) =>
    (await listed('payouts')).find(({ rowId }) => rowId === id)!.text[
      PAYOUT.way
    ] ?? null;
  const line = async (
    amount: number,
    day = today(),
    words = 'NORTH PAY PAYOUT',
    account: string = bank,
    currency = 'CAD',
  ) =>
    (
      await w.asOwner<{ id: string }>(
        `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                   first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
                 SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,$7,'file','bank.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),$3,$3,false,
                   1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
               INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
                 SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,i.currency_code,i.import_id,1,$3,$5,$6 FROM i RETURNING line_id AS id`,
        [COMPANY, account, day, w.releaseId, amount, words, currency],
      )
    )[0]!.id;
  /** The entry a deposit wrote, as the match names it. */
  const entryOf = async (id: string) =>
    `${
      (
        await w.asOwner<{ entry: string }>(
          "SELECT entry_id AS entry FROM platform.bank_deposits WHERE payout_id=$1 AND state='posted'",
          [id],
        )
      )[0]!.entry
    }_1`;
  /** One step of the books, sent without any page. */
  const step = async (local: string, args: Json) => {
    const [now] = await w.asOwner<{ revision: string }>(
      'SELECT north_star_internal.ledger_company_live($1, false)::text AS revision',
      [COMPANY],
    );
    return w.world.invoke(local, {
      recordId: COMPANY,
      expectedRevision: Number(now!.revision),
      arguments: args,
    } as never);
  };
  const paper = async (record: string) =>
    (
      await w.asOwner<{ told: { left: number } }>(
        'SELECT north_star_internal.pay_paper(north_star_internal.pay_shape($1,$2),$3,$4,false) AS told',
        [w.releaseId, `${NS}:entity.${MOORING}`, COMPANY, record],
      )
    )[0]!.told.left;

  return {
    acts,
    ada,
    bank,
    http,
    read,
    paths,
    pathOf,
    look,
    press,
    payment,
    onAccount,
    waiting,
    hear,
    paid,
    payout,
    listed,
    row,
    way,
    line,
    entryOf,
    step,
    paper,
    idOf,
  };
}
