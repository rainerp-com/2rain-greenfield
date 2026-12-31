/**
 * CARD-1: a harbour that has a card and a tab at a quarry. "Keys and cards" says who
 * holds what, "Slips" are the papers of purchases; no line of the program knows either.
 * Names and amounts are invented.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import {
  BANK_LINES_SOURCE,
  BANK_PAPERS,
  BANK_PAPERS_SOURCE,
  BANK_STATEMENTS,
  BANK_STATEMENTS_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import { bookButton, booksGaps } from './books-gaps-world.js';
import { engineForm, engineHttp } from './engine-press.js';
import { ledgerFileWorld } from './ledger-file-world.js';
import {
  booksAuthored,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';
import { readSourceView, readyList } from './source-lists.js';
import { visibleText } from './visible-text.js';

export const HELD = 'custom_keys_and_cards';
export const KEPT_BY = `${NS}:relation.custom_keys_and_cards_kept_by`;
export const SLIP = 'custom_slips';
export const BILL = 'custom_office_bill';
export const PARTY = `${NS}:entity.party`;
export const RECONCILE = 'northstar.ledger:permission.bank_reconcile';
export const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const type = (label: string, fields: readonly Json[] = []): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const types: readonly Json[] = [
  type('Keys and cards'),
  {
    kind: 'addLink',
    entity: `${NS}:entity.${HELD}`,
    label: 'Kept by',
    target: PARTY,
    required: false,
  },
  type('Slips', [
    { label: 'Bought on', type: 'date' },
    {
      label: 'Total',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
  ]),
  supplierTypes(),
];
const BUTTONS = [
  [HELD, 'nameStatementAccount'],
  [HELD, 'bringInStatement'],
  [HELD, 'moveMoney'],
  [HELD, 'sayHolder'],
  [HELD, 'unsayHolder'],
  [SLIP, 'tieToLine'],
  [SLIP, 'takeOffLine'],
  [BILL, 'tieToLine'],
] as const;

export const cardDesign = (more: readonly Json[] = []) => {
  const buttons = Object.fromEntries(
    BUTTONS.map(([on, kind]) => [
      `${on} ${kind}`,
      bookButton(types, on, kind, 'Press', 'Yes'),
    ]),
  );
  const lists = [
    BANK_PAPERS_SOURCE,
    BANK_STATEMENTS_SOURCE,
    BANK_LINES_SOURCE,
  ].map((source) => readyList(source)(booksAuthored(types) as never));
  const options = allPopupOptions(booksAuthored([...types, ...lists]) as never);
  /** A button on the rows of a list. */
  const onRow = (surface: string, kind: string) => {
    const option = options.find(
      (one) => one.surface === surface && one.engine?.kind === kind,
    );
    assert.ok(option, `${kind} is not offered on ${surface}`);
    return popupCommand([option], {
      option: popupOptionId(option),
      inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
      label: 'Press',
      yes: 'Yes',
    });
  };
  const rows = {
    match: onRow(LINES, 'matchLine'),
    back: onRow(STATEMENTS, 'takeStatementBack'),
  };
  return { types: [...types, ...more], buttons, lists, rows };
};
export const LINES = `${NS}:surface.custom_bank_lines_list`;
const STATEMENTS = `${NS}:surface.custom_statements_and_balances_list`;
export const PAPERS = `${NS}:surface.custom_lines_and_their_papers_list`;

export async function withCards(
  slug: string,
  run: (w: Awaited<ReturnType<typeof cards>>) => Promise<void>,
  more: Parameters<typeof withMonthlyBooks>[3] = {},
  /** Record types that a test adds to those here. */
  added: readonly Json[] = [],
  /** Parts of the design that stand on all of it: a list, a button on it. */
  last: (chain: readonly Json[]) => readonly Json[] = () => [],
) {
  const { types: all, buttons, lists, rows } = cardDesign(added);
  const chain = [
    ...all,
    ...Object.values(buttons).map(({ button }) => button),
    ...lists,
    ...(Object.values(rows) as unknown as Json[]),
  ];
  await withMonthlyBooks(
    slug,
    [...chain, ...last(chain)],
    async (w) => run(await cards(w, buttons, rows)),
    { documentDemoScanner: true, ...more },
  );
}

async function cards(
  w: MonthlyBooksWorld,
  buttons: ReturnType<typeof cardDesign>['buttons'],
  rows: ReturnType<typeof cardDesign>['rows'],
) {
  const g = booksGaps(w);
  const f = await ledgerFileWorld(w);
  const press = (on: string, kind: string, recordId: string, more = {}) =>
    g.at(on, recordId, buttons[`${on} ${kind}`]!.actionId, more);
  const principalOf = (actor: string) =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) => Promise.resolve(view.principalId),
    );
  /** A person of the company, and with `actor` the one who signs in as that. */
  const person = async (name: string, actor?: string) => {
    const recordId = await w.supplier(name);
    // Only who works here can sign in as a person of the company.
    await g.done('party_role_create', {
      recordId: randomUUID(),
      values: {
        [`${NS}:field.party_role_kind`]: `${NS}:option.worker`,
        [`${NS}:field.party_role_status`]: `${NS}:option.active`,
      },
      relations: { [`${NS}:relation.party_role_party`]: recordId },
    });
    if (actor) {
      const scope = [w.tenantId, w.environmentId, await principalOf(actor)];
      await w.pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`,
        [...scope, randomBytes(32), name],
      );
      await w.pool.query(
        `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
           VALUES($1,$2,$3,$4,$5,$3)`,
        [...scope, PARTY, recordId],
      );
    }
    return recordId;
  };
  const held = async (
    name: string,
    by: string | null,
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    await g.done(`${HELD}_create`, {
      recordId,
      legalEntityId: company,
      relations: by ? { [`${NS}:relation.${HELD}_kept_by`]: by } : {},
      values: { [`${NS}:field.${HELD}_name`]: name },
    });
    return recordId;
  };
  /** Somebody who may edit the record names another person on it. */
  const names = (recordId: string, person: string) => {
    const { name, column } = w.table(`${NS}:entity.${HELD}`);
    return w.pool.query(
      `UPDATE ${name} SET ${column(KEPT_BY)} = $2 WHERE record_id = $1`,
      [recordId, person],
    );
  };
  const slip = async (
    name: string,
    day: string | null,
    total: string | null,
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    await g.done(`${SLIP}_create`, {
      recordId,
      legalEntityId: company,
      relations: {},
      values: {
        [`${NS}:field.${SLIP}_name`]: name,
        ...(day && { [`${NS}:field.${SLIP}_bought_on`]: day }),
        ...(total && { [`${NS}:field.${SLIP}_total`]: total }),
      },
    });
    return recordId;
  };
  /** Puts a picture on a record, through the ordinary door. */
  const photo = (type: string, recordId: string, actor = 'manager') => {
    const limit = documentDeadline();
    return w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) =>
        w.app.runtime.documents!.upload(
          view,
          {
            surfaceId: `${NS}:surface.${type}_detail`,
            recordId,
            companyId: COMPANY,
          },
          {
            retryKey: randomUUID(),
            fieldId: null,
            categoryId: null,
            fileName: 'slip.png',
            contentType: 'image/png',
          },
          () => Promise.resolve(PIXEL),
          limit.signal,
          limit,
        ),
    );
  };
  const account = async (
    code: string,
    kind: string,
    label: string,
    company: string = COMPANY,
  ) => {
    const id = randomUUID();
    w.accounts.set(`${company} ${code}`, id);
    await w.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [company, id, code, `northstar.ledger:role.${kind}`, label],
    );
    return id;
  };
  /** Says yes to a review, and what the page says then. */
  const agreed = async (
    at: ReturnType<typeof press>,
    typed: Readonly<Record<string, string>>,
    key?: string,
  ) => {
    const review = await at.review(typed);
    assert.ok(
      engineForm(review.html, 'review').stepDigest,
      review.text.slice(-1200),
    );
    return { review, done: await at.yes(review, key) };
  };
  const takesLines = (on: string, code: string) =>
    agreed(press(HELD, 'nameStatementAccount', on), {
      company: COMPANY,
      account: code,
      takes: 'yes',
    });
  /** Brings a file in: "Date,What,Out,In", what is bought under Out. */
  const bringIn = async (
    on: string,
    code: string,
    rows: readonly string[],
    balances: Readonly<Record<string, string>> = {},
  ) => {
    const at = press(HELD, 'bringInStatement', on);
    const form = new FormData();
    for (const [name, value] of Object.entries({
      stepButton: buttons[`${HELD} bringInStatement`]!.actionId,
      stepStage: 'review',
      ...Object.fromEntries(
        Object.entries({
          company: COMPANY,
          account: code,
          currency: 'CAD',
          day: 'Date',
          days: 'yearFirst',
          words: 'What',
          out: 'Out',
          in: 'In',
          numbers: 'dot',
          ...balances,
        }).map(([id, value]) => [`ask:${id}`, value]),
      ),
    }))
      form.set(name, value);
    form.set(
      'file:file',
      new Blob([`Date,What,Out,In\r\n${rows.join('\r\n')}\r\n`]),
      `${randomUUID()}.csv`,
    );
    const answer = await fetch(new URL(at.path, w.app.baseUrl), {
      method: 'POST',
      redirect: 'manual',
      headers: {
        cookie: 'northstar-demo-actor=manager',
        origin: new URL(w.app.baseUrl).origin,
      },
      body: form,
    });
    const html = await answer.text();
    const review = {
      status: answer.status,
      html,
      text: html.replaceAll(/<[^>]*>/gu, ' ').replaceAll(/\s+/gu, ' '),
    };
    return {
      review,
      done: engineForm(html, 'review').stepDigest ? await at.yes(review) : null,
    };
  };
  /** "Lines and their papers", as a person reads it. */
  const papers = async (
    actor = 'manager',
    company: string = COMPANY,
    view = 'All',
  ) =>
    (
      await w.app.runtime.entry.run(
        { headers: { cookie: `northstar-demo-actor=${actor}` } },
        (now) =>
          readSourceView(
            w.app.runtime.queryGateway,
            now as never,
            PAPERS,
            view,
            company,
          ),
      )
    ).rows;
  /** The same in short: what, how much, whose, and its paper. */
  const said = async (actor = 'manager', company: string = COMPANY) =>
    (await papers(actor, company))
      .map(({ text }) =>
        [
          BANK_PAPERS.words,
          BANK_PAPERS.amount,
          BANK_PAPERS.holder,
          BANK_PAPERS.paper,
        ]
          .map((id) => text[id] || '-')
          .join(' | '),
      )
      .sort();
  const http = engineHttp(w.app.baseUrl, {
    cookie: 'northstar-demo-actor=manager',
  });
  const pathOf = async (surface: string) => {
    const scope = await w.app.runtime.entry.run(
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
    );
    return `/?${new URLSearchParams({ surface, [scope]: COMPANY }).toString()}`;
  };
  const mainOf = (html: string) =>
    visibleText(/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html);
  /** Reads the match of a line with the entries of these amounts, or numbers. */
  const toMatch = async (
    line: string,
    wanted: readonly string[],
    by: 'amount' | 'number' = 'amount',
  ) => {
    const [at, { actionId }] = [await pathOf(LINES), rows.match];
    const open = await http.open(at, actionId, line);
    const boxes = [
      ...open.html.matchAll(
        /<input type="checkbox" name="(ask:entries@[^"]+)"[^>]* aria-label="([^"]*)"/gu,
      ),
    ];
    const ticks = wanted.map((one) => {
      const box = boxes.find(([, , label]) =>
        by === 'amount'
          ? visibleText(label!).trim().endsWith(` ${one}`)
          : visibleText(label!).includes(` Entry ${one},`),
      );
      assert.ok(
        box,
        `${one} is not offered: ${mainOf(open.html).slice(0, 900)}`,
      );
      return [box[1]!, 'yes'];
    });
    const review = await http.post(at, {
      stepButton: actionId,
      stepRow: line,
      stepStage: 'review',
      'ask:entries': '',
      ...Object.fromEntries(ticks),
    });
    const form = engineForm(review.html, 'review');
    return {
      text: mainOf(review.html),
      yes: async () =>
        mainOf((form.stepDigest ? await http.post(at, form) : review).html),
    };
  };
  const match = async (line: string, amounts: readonly string[]) =>
    (await toMatch(line, amounts)).yes();
  const matchEntries = async (line: string, numbers: readonly string[]) =>
    (await toMatch(line, numbers, 'number')).yes();
  /** The form of a match as it opens: its words, and the entries ticked beforehand. */
  const openMatch = async (line: string) => {
    const { html } = await http.open(
      await pathOf(LINES),
      rows.match.actionId,
      line,
    );
    return {
      text: mainOf(html),
      chosen: [
        ...html.matchAll(
          /<input type="checkbox" name="ask:entries@[^"]+"([^>]*) aria-label="([^"]*)"/gu,
        ),
      ].flatMap(([, marks, label]) =>
        /\bchecked\b/u.test(marks!) ? [/Entry (\d+)/u.exec(label!)![1]!] : [],
      ),
    };
  };
  /** Undoes the match of a line at the ledger. */
  const unmatch = async (line: string) => {
    await w.asOwner(
      `SELECT north_star_internal.bank_match_undo($1, s, s.invocation_id)
         FROM (SELECT set_config('north_star.principal_id',$3,true) OFFSET 0) who, platform.bank_match_sets s
        WHERE s.undone_at IS NULL AND s.match_set IN (SELECT m.match_set FROM platform.bank_reconciliation_matches m WHERE m.line_id=$2 AND m.live)`,
      [w.releaseId, line, await principalOf('manager')],
    );
  };
  /** How long one match of each line with the entry of its record takes, in ms, and
   * how many lines of the books were looked at for it; nothing of it is kept. */
  const timedMatch = async (
    code: string,
    lines: readonly string[],
    records: readonly string[],
    wall: boolean,
  ) => {
    const principal = await principalOf('manager');
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [w.tenantId, w.environmentId, principal],
      );
      if (!wall)
        await client.query(
          'ALTER TABLE platform.bank_reconciliation_matches DISABLE TRIGGER bank_match_beside_paper',
        );
      const { rows: parts } = await client.query<{ parts: unknown }>(
        `SELECT jsonb_agg(jsonb_build_object('lineId', l.line_id, 'entryId', j.entry_id, 'lineNumber', j.line_number, 'amount', l.amount)) AS parts
           FROM unnest($1::uuid[],$2::uuid[]) x(line,record) JOIN platform.bank_lines l ON l.line_id=x.line
           JOIN platform.ledger_entries e ON e.record_id=x.record JOIN platform.ledger_lines j ON j.entry_id=e.entry_id AND j.account_id=l.account_id`,
        [lines, records],
      );
      await client.query("SET LOCAL track_functions = 'all'");
      const from = performance.now();
      await client.query(
        `SELECT north_star_internal.bank_match_make($1,$2,$3,'CAD',$4,false,gen_random_uuid(),NULL,NULL)`,
        [
          w.releaseId,
          COMPANY,
          w.accounts.get(`${COMPANY} ${code}`),
          JSON.stringify(parts[0]!.parts),
        ],
      );
      const took = performance.now() - from;
      const { rows: asked } = await client.query<{ calls: number }>(
        "SELECT calls::int FROM pg_stat_xact_user_functions WHERE funcname = 'bank_has_lines'",
      );
      return { took, looked: asked[0]?.calls ?? 0 };
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  /** Makes an issued document void. */
  const voided = (type: string, recordId: string) =>
    g.done(`${type}_action_void`, {
      recordId,
      expectedRevision: 2,
      arguments: {},
    });
  /** Pays a bill whole from this account; the payment is told. */
  const paid = async (
    shop: string,
    bill: string,
    amount: string,
    day: string,
    from: string,
  ) => {
    const PAID = 'custom_office_payment';
    const own = (local: string) => `${NS}:field.${PAID}_${local}`;
    const payment = randomUUID();
    await g.done(`${PAID}_create`, {
      recordId: payment,
      legalEntityId: COMPANY,
      values: {
        [own('name')]: 'Paid',
        [own('currency')]: 'CAD',
        [own('document_date')]: day,
        [own('amount')]: amount,
      },
      relations: { [`${NS}:relation.${PAID}_supplier`]: shop },
    });
    await w.issue(PAID, payment, w.accounts.get(`${COMPANY} ${from}`));
    await g.done('custom_office_allocation_create', {
      recordId: payment,
      expectedRevision: 2,
      arguments: {
        lines: [{ applicationId: randomUUID(), target: bill, amount }],
      },
    });
    return payment;
  };
  /** Takes back the statement whose lines are of this account. */
  const takeBack = async (code: string) => {
    const at = await pathOf(STATEMENTS);
    const found = (
      await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          readSourceView(
            w.app.runtime.queryGateway,
            view as never,
            STATEMENTS,
            'All',
            COMPANY,
          ),
      )
    ).rows.find(({ text }) =>
      text[BANK_STATEMENTS.account]?.startsWith(`${code} `),
    );
    assert.ok(found);
    const review = await http.review(
      at,
      rows.back.actionId,
      { reason: 'wrong' },
      found.rowId,
    );
    return {
      text: mainOf(review.html),
      checked: found.text[BANK_STATEMENTS.checked],
      yes: async () =>
        mainOf((await http.post(at, engineForm(review.html, 'review'))).html),
    };
  };
  /** One question or act of the ledger, as this person at the program's own login. */
  const asked = async <T extends object>(
    actor: string,
    sql: string,
    values: readonly unknown[],
  ): Promise<T[]> => {
    const principal = await principalOf(actor);
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE north_star_runtime');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [w.tenantId, w.environmentId, principal],
      );
      const { rows: found } = await client.query<T>(sql, [...values]);
      await client.query('COMMIT');
      return found;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** An account of its own that takes lines, without a file. */
  const lined = async (
    code: string,
    kind: string,
    company: string = COMPANY,
  ) => {
    const id = await account(code, kind, `Account ${code}`, company);
    await w.asOwner(
      `INSERT INTO platform.bank_statement_accounts (tenant_id,environment_id,company_id,account_id,principal_id)
         SELECT p.tenant_id,p.environment_id,$1,$2,gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$3`,
      [company, id, w.releaseId],
    );
    return id;
  };
  /** Lines of one file on an account, in cents, with the number each has. */
  const lines = async (
    code: string,
    rows: readonly (readonly [
      day: string,
      amount: number,
      words: string,
      number?: string,
    ])[],
    company: string = COMPANY,
  ) => {
    const found = await w.asOwner<{ id: string; place: number }>(
      `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
           first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
         SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file','card.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),
             (SELECT min((r->>0)::date) FROM jsonb_array_elements($3::jsonb) r),(SELECT max((r->>0)::date) FROM jsonb_array_elements($3::jsonb) r),
             false,jsonb_array_length($3::jsonb),0,gen_random_uuid(),gen_random_uuid()
           FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
       INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words,bank_number)
         SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,r.n,(r.v->>0)::date,(r.v->>1)::bigint,r.v->>2,r.v->>3
           FROM i, jsonb_array_elements($3::jsonb) WITH ORDINALITY r(v,n) RETURNING line_id AS id, place`,
      [
        company,
        w.accounts.get(`${company} ${code}`),
        JSON.stringify(rows),
        w.releaseId,
      ],
    );
    return found.sort((a, b) => a.place - b.place).map(({ id }) => id);
  };
  /** Puts a record on a line, or takes it off, as this person at the ledger
   * itself: `done`, or what is refused. */
  const put = async (
    actor: string,
    type: string,
    record: string,
    line: string,
    act: 'tied' | 'off' = 'tied',
    company: string = COMPANY,
  ) =>
    asked(actor, 'SELECT platform.bank_paper_apply($1,$2,$3,$4,$5,$6,$7)', [
      company,
      w.releaseId,
      await fence(),
      `${NS}:operation.${type}_update`,
      record,
      JSON.stringify({ act, lineId: line }),
      randomUUID(),
    ]).then(
      () => 'done',
      (error: unknown) => (error as Error).message,
    );
  const fence = async () =>
    (
      await w.asOwner<{ fence: string }>(
        'SELECT fence::text AS fence FROM platform.active_release_pointers WHERE release_id=$1',
        [w.releaseId],
      )
    )[0]!.fence;
  /** The number of the newest entry of a record, or of the whole company. */
  const entryOf = async (record: string | null = null) =>
    (
      await w.asOwner<{ n: string }>(
        `SELECT entry_number::text AS n FROM platform.ledger_entries
          WHERE company_id = $1 AND ($2::uuid IS NULL OR record_id = $2) ORDER BY entry_number DESC LIMIT 1`,
        [COMPANY, record],
      )
    )[0]!.n;
  /** The key of a line, by its words. */
  const lineOf = async (words: string) => {
    const row = (await papers()).find(
      ({ text }) => text[BANK_PAPERS.words] === words,
    );
    assert.ok(row, `no line ${words}`);
    return row.rowId;
  };
  return {
    ...w,
    match,
    toMatch,
    matchEntries,
    openMatch,
    unmatch,
    timedMatch,
    voided,
    paid,
    takeBack,
    asked,
    lineOf,
    lined,
    lines,
    put,
    fence,
    entryOf,
    g,
    f,
    press,
    principalOf,
    person,
    held,
    names,
    slip,
    photo,
    account,
    agreed,
    takesLines,
    bringIn,
    papers,
    said,
    pathOf,
    mainOf,
    http,
  };
}
export type CardWorld = Awaited<ReturnType<typeof cards>>;
