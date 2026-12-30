/**
 * BOOKS-START-1: a new yard without books beside a company that has them, and
 * the forms of a ready-made set sent as a person sends them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { readySetHref } from '../../apps/web/src/ready-set-screen.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { booksGaps } from './books-gaps-world.js';
import type { MonthlyBooksWorld } from './monthly-books-world.js';
import { NS } from './monthly-books-world.js';
import { visibleText } from './visible-text.js';

/** Invented, as every company here. */
export const NEW_YARD = '10000000-0000-4000-8000-0000000000aa';

const decoded = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

export interface SetPage {
  readonly status: number;
  readonly html: string;
  readonly text: string;
  /** Where it was read, once every redirect was followed. */
  readonly url?: string;
  /** What the form of that stage would send, ticks as they stand. */
  readonly form: (stage: string) => Record<string, string>;
}

/** The forms of a ready-made set, sent as a person sends them. */
export function readySetPages(baseUrl: string) {
  const send = async (
    path: string,
    body: Readonly<Record<string, string>> | null,
    actor: string,
  ): Promise<SetPage> => {
    const answer = await fetch(new URL(path, baseUrl), {
      redirect: 'follow',
      headers: {
        cookie: `northstar-demo-actor=${actor}`,
        ...(body && { origin: new URL(baseUrl).origin }),
      },
      ...(body && { method: 'POST', body: new URLSearchParams(body) }),
    });
    return pageOf(answer.status, await answer.text(), answer.url);
  };
  const pageOf = (status: number, html: string, url?: string): SetPage => {
    const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
    return {
      status,
      ...(url && { url }),
      html: main,
      text: visibleText(main),
      form: (stage) => {
        const form = [...main.matchAll(/<form [\s\S]*?<\/form>/gu)]
          .map(([one]) => one)
          .find((one) => one.includes(`name="setStage" value="${stage}"`));
        assert.ok(
          form,
          `no form for ${stage}: ${visibleText(main).slice(0, 900)}`,
        );
        const chosen = [
          ...form.matchAll(
            /<select [^>]*name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/gu,
          ),
        ].map(([, name, inner]): [string, string] => [
          decoded(name!),
          decoded(
            /<option value="([^"]*)"[^>]* selected/u.exec(inner!)?.[1] ?? '',
          ),
        ]);
        return Object.fromEntries([
          ...chosen,
          ...[...form.matchAll(/<input [^>]*>/gu)].flatMap(([tag]) => {
            const name = / name="([^"]*)"/u.exec(tag)?.[1];
            return !name ||
              (/type="checkbox"/u.test(tag) && !/ checked/u.test(tag))
              ? []
              : ([
                  [
                    decoded(name),
                    decoded(/ value="([^"]*)"/u.exec(tag)?.[1] ?? ''),
                  ],
                ] as [string, string][]);
          }),
        ]);
      },
    };
  };
  const at = (setId: string, company: string = NEW_YARD, actor = 'manager') => {
    const path = readySetHref(setId, company);
    const press = (body: Readonly<Record<string, string>>) =>
      send(path, body, actor);
    const answers = (typed: Readonly<Record<string, string>>) =>
      Object.fromEntries(
        Object.entries(typed).map(([key, value]) => [`ask:${key}`, value]),
      );
    return {
      open: () => send(path, null, actor),
      press,
      save: async (
        from: SetPage,
        typed: Readonly<Record<string, string>>,
        then: 'stay' | 'review' = 'stay',
      ) => press({ ...from.form('save'), ...answers(typed), setThen: then }),
      yes: (review: SetPage) =>
        press({ ...review.form('yes'), setThen: 'yes' }),
      yesBack: (review: SetPage) => press(review.form('yesBack')),
    };
  };
  return { send, at, pageOf };
}

export async function readySetWorld(w: MonthlyBooksWorld) {
  const g = booksGaps(w);
  const made = await w.world.invoke('legal_entity_create', {
    recordId: NEW_YARD,
    relations: {},
    values: {
      [`${NS}:field.legal_entity_name`]: 'Quiet Yard',
      [`${NS}:field.legal_entity_code`]: 'QUIET',
      [`${NS}:field.legal_entity_is_default`]: false,
      [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
    },
  } as never);
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));

  const { send, at } = readySetPages(w.app.baseUrl);
  const today = (company: string = NEW_YARD, actor = 'manager') =>
    send(
      `/?${new URLSearchParams({
        surface: `${NS}:surface.inventory_today`,
        [`${NS}:parameter.on_hand_legal_entity_id`]: company,
      }).toString()}`,
      null,
      actor,
    );
  const accounts = async (company: string = NEW_YARD) =>
    (
      await w.asOwner<{ said: string }>(
        `SELECT account_code || ' ' || label || CASE WHEN active THEN '' ELSE ' off' END AS said
           FROM platform.ledger_accounts WHERE company_id = $1 ORDER BY account_code`,
        [company],
      )
    ).map(({ said }) => said);
  const firstDay = async (company: string = NEW_YARD) =>
    (
      await w.asOwner<{ day: string | null }>(
        'SELECT books_start::text AS day FROM platform.ledger_companies WHERE company_id = $1',
        [company],
      )
    )[0]?.day ?? null;
  /** The server goes away at the account of this number, once a yes is given;
   * the answer gives it back. A rehearsal comes before any yes. */
  const cutAt = async (
    /** The number of an account, or the first day of the company. */
    code: string,
    during: 'agreed' | 'back' = 'agreed',
  ) => {
    const day = code === 'first day';
    await w.pool
      .query(`CREATE FUNCTION public.yard_cut() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
      IF ${day ? 'true' : `NEW.account_code = '${code}'`} AND '${during}' = (SELECT v.state FROM platform.ready_set_versions v
          ORDER BY v.kept_at DESC LIMIT 1) THEN
        RAISE EXCEPTION 'gone' USING ERRCODE='57P01'; END IF; RETURN NEW; END $$`);
    await w.pool.query(
      `CREATE TRIGGER yard_cut BEFORE INSERT OR UPDATE ON platform.${day ? 'ledger_companies' : 'ledger_accounts'} FOR EACH ROW EXECUTE FUNCTION public.yard_cut()`,
    );
    return () => w.pool.query('DROP FUNCTION public.yard_cut() CASCADE');
  };
  /** What this press writes is committed, and its answer never comes: the server
   * goes away while the commit, which is on disk, waits to be told. `what` is
   * the number of an account that is taken back, or the state a version of the
   * set is kept with. */
  const lostAfter = async (
    what: string | { readonly kept: 'open' | 'agreed' },
    press: () => Promise<SetPage>,
  ) => {
    const [table, when] =
      typeof what === 'string'
        ? [
            'ledger_accounts',
            `NEW.account_code = '${what}' AND 'back' = (SELECT v.state FROM platform.ready_set_versions v
          ORDER BY v.kept_at DESC LIMIT 1)`,
          ]
        : ['ready_set_versions', `NEW.state = '${what.kept}'`];
    const settings = async (...all: string[]) => {
      for (const one of all) {
        await w.pool.query(`ALTER SYSTEM ${one}`);
        await w.pool.query('SELECT pg_reload_conf()');
        // Every session hears of it by a signal of its own, a moment later: no
        // other commit may wait too.
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    };
    await w.pool
      .query(`CREATE FUNCTION public.yard_lost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
      IF ${when} THEN
        PERFORM set_config('synchronous_commit','on',true); END IF; RETURN NEW; END $$`);
    await w.pool.query(
      `CREATE TRIGGER yard_lost BEFORE INSERT OR UPDATE ON platform.${table} FOR EACH ROW EXECUTE FUNCTION public.yard_lost()`,
    );
    await settings(
      "SET synchronous_commit='local'",
      "SET synchronous_standby_names='nobody'",
    );
    try {
      let over = false;
      const answer = press().finally(() => {
        over = true;
      });
      let ended = 0;
      while (!over && !ended) {
        ended = (
          await w.pool.query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE wait_event='SyncRep'",
          )
        ).rowCount!;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const page = await answer;
      assert.equal(ended, 1, `no commit was lost: ${page.text.slice(0, 500)}`);
      return page;
    } finally {
      await settings(
        'RESET synchronous_standby_names',
        'RESET synchronous_commit',
      );
      await w.pool.query('DROP FUNCTION public.yard_lost() CASCADE');
    }
  };
  const principalOf = (actor: string) =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) =>
        Promise.resolve(trustedContextForRequestRuntimeView(view).principalId),
    );
  /** What the database answers this person by itself, whoever calls it. */
  const asPerson = async (
    actor: string,
    sql: string,
    values: readonly unknown[],
  ) => {
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                set_config('north_star.principal_id',$3,true)`,
        [w.tenantId, w.environmentId, await principalOf(actor)],
      );
      await client.query('SET LOCAL ROLE north_star_runtime');
      return (await client.query<{ out: unknown }>(sql, [...values])).rows[0]
        ?.out;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  /** An entry of the company itself, on two of its accounts. */
  const entry = (
    debit: string,
    credit: string,
    day = '2026-02-03',
    kind: 'manual' | 'opening' = 'manual',
  ) =>
    w.asOwner(
      `SELECT north_star_internal.ledger_write_entry($1,$2,$6,jsonb_build_object('civil',$7::text),'CAD',
         (SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'side',CASE a.account_code WHEN $3 THEN 'D' ELSE 'C' END,'amount',1250))
            FROM platform.ledger_accounts a WHERE a.company_id=$2 AND a.account_code IN ($3,$4)),$5,NULL)`,
      [
        w.releaseId,
        NEW_YARD,
        debit,
        credit,
        { operationReceiptId: randomUUID(), entryOrdinal: 1 },
        kind,
        day,
      ],
    );
  /** Chosen as the account of its kind, in the account map. */
  const chosen = (code: string) =>
    w.asOwner(
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
       SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
        WHERE company_id=$1 AND account_code=$2`,
      [NEW_YARD, code],
    );
  /** A journal that repeats and names this account by its number; stopped from
   * its first month on when `stopped`. Of a month that has not come yet. */
  const repeats = async (code: string, stopped = false) => {
    const repeatId = randomUUID();
    for (const version of stopped ? [1, 2] : [1])
      await w.asOwner(
        `INSERT INTO platform.ledger_journal_repeats(tenant_id,environment_id,company_id,repeat_id,version,from_month,until_month,
           day_of_month,journal,source_record_id,principal_id)
         SELECT tenant_id,environment_id,company_id,$2,$3,(date_trunc('month',now())+interval '1 month')::date,
             CASE WHEN $3=1 THEN (date_trunc('month',now())+interval '6 months')::date END,1,
             CASE WHEN $3=1 THEN jsonb_build_object('currency','CAD','memo','Rent','lines',jsonb_build_array(
               jsonb_build_object('account',$4::text,'side','D','amount','10'),
               jsonb_build_object('account','1000','side','C','amount','10'))) END,$2,$5
           FROM platform.ledger_companies WHERE company_id=$1`,
        [NEW_YARD, repeatId, version, code, await principalOf('manager')],
      );
  };
  /** A cost way of what this company makes: costs wait on this account from
   * tomorrow on. The company keeps no stock, so its key is not asked. */
  const costsWaitOn = async (code: string) => {
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role=replica');
      const { rowCount } = await client.query(
        `INSERT INTO platform.cost_ways(tenant_id,environment_id,company_id,entity_id,version,from_day,lines,chosen_by,invocation_id,recorded_at)
         SELECT tenant_id,environment_id,company_id,'made_up',1,current_date+1,
             jsonb_build_array(jsonb_build_object('line','parts','waits',account_id)),gen_random_uuid(),gen_random_uuid(),now()
           FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2`,
        [NEW_YARD, code],
      );
      assert.equal(rowCount, 1);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  return {
    ...g,
    w,
    /** A button on the page of a record, where `at` is a set. */
    onPage: g.at,
    repeats,
    costsWaitOn,
    at,
    today,
    accounts,
    firstDay,
    cutAt,
    lostAfter,
    entry,
    asPerson,
    chosen,
  };
}
