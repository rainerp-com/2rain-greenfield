/**
 * READ-ADOPT-2: a harbour of made-up papers for the reader's own cases. It adds to the lane's world a pass sold for
 * twelve months, papers of several lines, what a person reads of who owes what, and the pages as a browser gets them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import {
  withOlderPapersAct,
  type OlderPapersActWorld,
  type Shown,
} from './older-papers-act.js';
import { EVE, NS, OLD } from './older-papers-world.js';
import type { Json } from './monthly-books-designs.js';

export const PASS = 'custom_season_pass';
/** A pass whose income is spread over months: a type like any other, made in Customize. */
export const seasonPass = (): Json => ({
  kind: 'changeSet',
  patches: (
    openDocument(
      `${NS}:entity.${PASS}`,
      'Season pass',
      `${NS}:entity.party`,
      'SP',
    ) as unknown as Json[]
  ).map((one) =>
    one.kind === 'declareOpenItemPosting'
      ? { ...one, recognizeOverTime: 'periods' }
      : one,
  ),
});
/** What an answer may say, whichever kind it is. */
export interface Answered {
  readonly kind?: string;
  readonly reason?: string;
  readonly sentence?: string;
  readonly says?: unknown;
  readonly left?: readonly string[];
  readonly stopped?: string;
  readonly more?: string;
  readonly goesOn?: string | null;
  readonly threw?: string;
}
export type Harbour = OlderPapersActWorld & ReturnType<typeof more>;
export const withHarbour = (
  slug: string,
  run: (w: Harbour) => Promise<void>,
  /** What a company added beside the pass. */
  added: readonly Json[] = [],
) =>
  withOlderPapersAct(slug, (w) => run({ ...w, ...more(w) }), [
    seasonPass(),
    ...added,
  ]);

const ok = async (pending: Promise<{ outcome: string }>) => {
  const done = await pending;
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
};
function more(w: OlderPapersActWorld) {
  /** An issued paper of several lines. */
  const lined = async (
    at: string,
    type: string,
    party: string,
    lines: readonly (readonly [string, string])[],
    extra: Record<string, string> = {},
  ) => {
    const recordId = randomUUID();
    const f = (local: string) => `${NS}:field.${type}_${local}`;
    await ok(
      w.world.invoke(`${type}_create`, {
        recordId,
        legalEntityId: at,
        values: {
          [f('name')]: lines[0]![0],
          [f('currency')]: 'CAD',
          [f('document_date')]: OLD,
        },
        relations: { [`${NS}:relation.${type}_customer`]: party },
      } as never) as never,
    );
    for (const [n, [item, amount]] of lines.entries())
      await ok(
        w.world.invoke(`${type}_lines_create`, {
          recordId: randomUUID(),
          legalEntityId: at,
          values: {
            [f('lines_line_number')]: String(n + 1),
            [f('lines_item')]: item,
            [f('lines_amount')]: amount,
            ...Object.fromEntries(
              Object.entries(extra).map(([k, v]) => [f(k), v]),
            ),
          },
          relations: { [`${NS}:relation.${type}_lines_parent`]: recordId },
        } as never) as never,
      );
    await w.issue(type, recordId, undefined, at);
    return [type, recordId] as const;
  };
  /** "What is owed" and a statement, as the page reads them on a day. */
  const owed = (
    at: string,
    direction: 'receivable' | 'payable',
    day: string,
    partyId?: string,
  ) =>
    w.as('manager', (view) =>
      w.app.runtime.openAccounts.read(view as never, {
        direction,
        company: at,
        day,
        ...(partyId && { partyId, since: '2026-10-01' }),
      }),
    );
  const figures = async (
    at: string,
    direction: 'receivable' | 'payable',
    day: string,
    parties: Readonly<Record<string, string>>,
  ) => {
    const all = await owed(at, direction, day);
    if (all.kind !== 'accounts') return { kind: all.kind };
    const by: Record<string, unknown> = {};
    for (const [name, id] of Object.entries(parties)) {
      const one = await owed(at, direction, day, id);
      by[name] =
        one.kind === 'accounts'
          ? (one.statement?.accounts ?? []).map(
              (a) => `${a.currency} ${a.closing}`,
            )
          : one.kind;
    }
    return {
      ageing: all.ageing.map(
        (a) =>
          `${a.currency} ${a.total.net} bands ${a.total.bands.join('/')} credits ${a.total.credits}`,
      ),
      ledger:
        all.ledger?.kind === 'compared'
          ? all.ledger.rows.map(
              (r) =>
                `${r.currency} ${r.listed} - ${r.ledger} = ${r.difference}`,
            )
          : all.ledger?.kind,
      by,
    };
  };
  /** Cents open on the papers in the books, and on the account, of every kind the design has. */
  const all = async (
    at: string,
    direction: 'receivable' | 'payable',
    currency = 'CAD',
  ) => {
    const rows = await w.asOwner<{ p: string; a: string }>(
      'SELECT round(papers*100)::text AS p, round(account*100)::text AS a FROM north_star_internal.open_item_ties($1,$2) WHERE direction=$3 AND currency=$4',
      [w.releaseId, at, direction, currency],
    );
    return rows[0]
      ? { papers: Number(rows[0].p), account: Number(rows[0].a) }
      : { papers: 0, account: 0 };
  };
  /** The list as a browser asks for it: its address for one company. */
  const address = (at: string) =>
    w.as('manager', (view) => {
      const surface = readCompiledSurfaceManifest(view as never).surfaces.find(
        (one) => one.surfaceId === w.surfaceId,
      )!;
      const { query } = readCompiledSurfaceDataBinding(
        view as never,
        surface,
      ) as unknown as {
        query: {
          legalEntityScope: { operand: { parameterId: string } };
        };
      };
      return Promise.resolve(
        `${w.app.baseUrl}/?${new URLSearchParams({ surface: w.surfaceId, [query.legalEntityScope.operand.parameterId]: at }).toString()}`,
      );
    });
  /** Cents on each account of a company, by currency, debit less credit, with the home worth. */
  const held = async (at: string) =>
    Object.fromEntries(
      (
        await w.pool.query<{ k: string; n: string; h: string }>(
          `SELECT a.account_code||' '||l.currency_code AS k, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS n,
        sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END)::text AS h
      FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id) WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`,
          [at],
        )
      ).rows.map(({ k, n, h }) => [k, h === n ? n : `${n} (home ${h})`]),
    );
  const typedBalance = async (
    at: string,
    code: string,
    kind: string,
    label: string,
    cents: number,
  ) => {
    const account = randomUUID();
    await w.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [at, account, code, `northstar.ledger:role.${kind}`, label],
    );
    const line = (accountId: string, side: string) => ({
      accountId,
      roleId: null,
      side,
      amount: cents,
    });
    await w.asOwner(
      `SELECT north_star_internal.ledger_write_entry($1,$2,'opening',$3,'CAD',$4,$5,NULL)`,
      [
        w.releaseId,
        at,
        JSON.stringify({ civil: EVE }),
        JSON.stringify([
          line(account, 'D'),
          line(w.accounts.get(`${at} 3900`)!, 'C'),
        ]),
        JSON.stringify({
          sourceTypeId: `${NS}:entity.bookkeeping_draft`,
          recordId: randomUUID(),
          sourceHeaderRevision: 1,
          sourceLineSetVersion: 0,
          reasonCode: 'opening.balances',
          operationReceiptId: randomUUID(),
          entryOrdinal: 1,
        }),
      ],
    );
  };
  const number = async ([type, id]: readonly [string, string]) => {
    const t = w.table(`${NS}:entity.${type}`);
    return (
      await w.one<{ n: string }>(
        `SELECT ${t.column(`${NS}:field.${type}_number`)} AS n FROM ${t.name} WHERE record_id=$1`,
        [id],
      )
    ).n;
  };
  /** Press, and go on as the page does, `between` two presses whatever is given. */
  const goOn = async (
    at: string,
    first: Shown,
    key: string,
    answers: Readonly<Record<string, string>>,
  ) => {
    let done = first;
    const said: string[] = [];
    while (done.kind === 'done' && done.goesOn) {
      said.push(...(done.left ?? []));
      done = await w.say(at, done, { key, answers, carry: done.goesOn });
    }
    return {
      done,
      left: [...said, ...(done.kind === 'done' ? (done.left ?? []) : [])],
    };
  };
  /** The button pressed as a browser does: the list, its button, the answers, the
   * yes, and on until nothing is left. What each page said. */
  const throughPages = async (shop: string) => {
    const undo = (x: string) =>
      x
        .replaceAll('&amp;', '&')
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'");
    /** The form that says these words or has this mark, with what its controls hold. */
    const form = (html: string, mark: RegExp) => {
      const one = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
        .map(([x]) => x)
        .find((x) => mark.test(x));
      if (!one) return null;
      const action = / action="([^"]*)"/u.exec(one)?.[1];
      const method = / method="([^"]*)"/iu.exec(one)?.[1] ?? 'get';
      const fields: Record<string, string> = {};
      for (const [tag] of one.matchAll(/<input [^>]*>/gu)) {
        const name = / name="([^"]*)"/u.exec(tag)?.[1];
        if (
          name &&
          !(/type="(?:checkbox|radio)"/u.test(tag) && !/ checked/u.test(tag))
        )
          fields[undo(name)] = undo(/ value="([^"]*)"/u.exec(tag)?.[1] ?? '');
      }
      for (const [, name] of one.matchAll(/<select [^>]*name="([^"]*)"/gu))
        fields[undo(name!)] ??= '';
      for (const [tag] of one.matchAll(/<button [^>]*>/gu)) {
        const name = / name="([^"]*)"/u.exec(tag)?.[1];
        if (name)
          fields[undo(name)] = undo(/ value="([^"]*)"/u.exec(tag)?.[1] ?? '');
      }
      return {
        action: action === undefined ? null : undo(action),
        method,
        fields,
        asks: [...one.matchAll(/ name="([^"]*)"[^>]* value="(yes|no)"/gu)].map(
          (m) => [undo(m[1]!), m[2]],
        ),
        options: [...one.matchAll(/<option value="([^"]*)"/gu)].map(
          (m) => m[1],
        ),
        html: one,
      };
    };
    const first = await address(shop);
    let page = await w.visit(first);
    const link = [
      ...page.html.matchAll(
        /<a [^>]*href="([^"]*)"[^>]*>(?:(?!<\/a>)[\s\S])*Bring them into the books/gu,
      ),
    ].at(-1)?.[1];
    let here = first;
    const button = form(page.html, /Bring them into the books/u);
    if (link) {
      here = new URL(undo(link), first).toString();
      page = await w.visit(here);
    } else if (button) {
      const to = new URL(button.action ?? first, first);
      if (button.method.toLowerCase() === 'get') {
        for (const [k, v] of Object.entries(button.fields))
          to.searchParams.set(k, v);
        here = to.toString();
        page = await w.visit(here);
      } else {
        here = to.toString();
        page = await w.visit(here, button.fields);
      }
    }
    let presses = 0;
    const said: string[] = [];
    for (let n = 0; n < 12; n += 1) {
      const go =
        form(page.html, /data-step-go-on/u) ??
        form(
          page.html,
          /Was sales tax|confirm|digest|requestKey|Bring them into the books/u,
        );
      said.push(
        `${String(n)}: ${String(page.status)} ${page.text.slice(0, 420)}`,
      );
      if (!go) break;
      const fields = { ...go.fields };
      for (const [name, value] of go.asks)
        if (value === 'no') fields[name!] = 'no';
      const select = /<select [^>]*name="([^"]*)"/u.exec(go.html)?.[1];
      if (select)
        fields[undo(select)] = go.options.find((x) => /no$/u.test(x!)) ?? '';
      const to = new URL(go.action || here, first).toString();
      page = await w.visit(to, fields);
      presses += 1;
      if (
        (await w.list(shop)).rows.length === 0 &&
        !/data-step-go-on/u.test(page.html)
      ) {
        said.push(`last: ${page.text.slice(0, 700)}`);
        break;
      }
    }
    return { presses, said };
  };
  const party = async (id: string, gone: boolean) =>
    w.pool.query(
      `UPDATE ${w.table(`${NS}:entity.party`).name} SET archived_at=${gone ? 'now()' : 'NULL'} WHERE record_id=$1`,
      [id],
    );
  return {
    all,
    address,
    throughPages,
    lined,
    owed,
    figures,
    held,
    typedBalance,
    number,
    goOn,
    party,
  };
}
/** Told beside what was expected; every difference is kept, and the case fails at its end. */
export const ledgerOf = (t: { diagnostic(m: string): void }) => {
  const wrong: string[] = [];
  return {
    same(got: unknown, want: unknown, what: string) {
      const [g, x] = [JSON.stringify(got), JSON.stringify(want)];
      if (g === x) t.diagnostic(`RIGHT ${what}: ${g}`);
      else {
        wrong.push(what);
        t.diagnostic(`WRONG ${what}: got ${g}, expected ${x}`);
      }
    },
    told(what: string, got: unknown) {
      t.diagnostic(
        `TOLD ${what}: ${typeof got === 'string' ? got : JSON.stringify(got)}`,
      );
    },
    done() {
      assert.deepEqual(wrong, [], 'not as expected');
    },
  };
};
