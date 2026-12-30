/**
 * BOOKS-START-1: a new yard without books beside a company that has them, and
 * the forms of a ready-made set sent as a person sends them.
 */
import assert from 'node:assert/strict';

import { readySetHref } from '../../apps/web/src/ready-set-screen.js';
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
  /** What the form of that stage would send, ticks as they stand. */
  readonly form: (stage: string) => Record<string, string>;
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

  const send = async (
    path: string,
    body: Readonly<Record<string, string>> | null,
    actor: string,
  ): Promise<SetPage> => {
    const answer = await fetch(new URL(path, w.app.baseUrl), {
      redirect: 'follow',
      headers: {
        cookie: `northstar-demo-actor=${actor}`,
        ...(body && { origin: new URL(w.app.baseUrl).origin }),
      },
      ...(body && { method: 'POST', body: new URLSearchParams(body) }),
    });
    const html = await answer.text();
    const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
    return {
      status: answer.status,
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
        return Object.fromEntries(
          [...form.matchAll(/<input [^>]*>/gu)].flatMap(([tag]) => {
            const name = / name="([^"]*)"/u.exec(tag)?.[1];
            return !name ||
              (/type="checkbox"/u.test(tag) && !/ checked/u.test(tag))
              ? []
              : [
                  [
                    decoded(name),
                    decoded(/ value="([^"]*)"/u.exec(tag)?.[1] ?? ''),
                  ],
                ];
          }),
        );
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
  const cutAt = async (code: string, during: 'agreed' | 'back' = 'agreed') => {
    await w.pool
      .query(`CREATE FUNCTION public.yard_cut() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
      IF NEW.account_code = '${code}' AND '${during}' = (SELECT v.state FROM platform.ready_set_versions v
          ORDER BY v.kept_at DESC LIMIT 1) THEN
        RAISE EXCEPTION 'gone' USING ERRCODE='57P01'; END IF; RETURN NEW; END $$`);
    await w.pool.query(
      'CREATE TRIGGER yard_cut BEFORE INSERT OR UPDATE ON platform.ledger_accounts FOR EACH ROW EXECUTE FUNCTION public.yard_cut()',
    );
    return () => w.pool.query('DROP FUNCTION public.yard_cut() CASCADE');
  };
  return { ...g, w, at, today, accounts, firstDay, cutAt };
}
