/**
 * BOOKS-START-1, slice 3: a yard that opens with lists: a made-up ready-made set
 * over the pages of files of a business that moves over from other books. The
 * set names no type, page or file. Names and amounts are invented.
 */
import assert from 'node:assert/strict';

import { ACCOUNT_KIND_CHOICES } from '../../packages/canonical-model/src/account-kinds.js';
import type { ReadySet } from '../../packages/canonical-model/src/ready-set.js';
import {
  fileImportDeclarations,
  importIdOf,
} from '../../packages/canonical-model/src/file-import.js';
import { COMPANY } from '../agent/agent-world.js';
import { MOVE_IN_STEPS, openBills } from './move-in-design.js';
import { moveInWorld } from './move-in-world.js';
import {
  COMPANIES,
  JOURNAL,
  listOf,
  pageStep,
  PAYMENT,
  worldOf,
} from './moving-over-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { readySetPages, type SetPage } from './ready-set-world.js';
import { composeSteps } from './three-in-one-setup.js';

const NS = 'northstar.app';
export const LISTS_ID = `${NS}:ready_set.custom_open_with_lists`;
const amount = (questionId: string, label: string) => ({
  questionId,
  label,
  type: 'amount' as const,
});
const KINDS = ACCOUNT_KIND_CHOICES.map(({ id, label }) => ({
  optionId: id,
  label,
}));
export const WITH_LISTS = {
  setId: LISTS_ID,
  label: 'Open with old lists',
  about: 'The first day of a yard, its accounts, and what its old books hold.',
  status: 'active',
  questions: [
    { questionId: 'day', label: 'First day', type: 'day', required: true },
    {
      questionId: 'money',
      label: 'Currency',
      type: 'choice',
      options: [
        { optionId: 'CAD', label: 'CAD' },
        { optionId: 'USD', label: 'USD' },
      ],
    },
    {
      questionId: 'accounts',
      label: 'Accounts',
      type: 'rows',
      most: 20,
      asks: [
        { questionId: 'code', label: 'Number', type: 'text', required: true },
        { questionId: 'name', label: 'Name', type: 'text', required: true },
        {
          questionId: 'kind',
          label: 'Kind',
          type: 'choice',
          required: true,
          options: KINDS,
        },
        amount('holds', 'It holds'),
        amount('owes', 'It owes'),
      ],
    },
  ],
  steps: [
    {
      stepId: 'start',
      label: 'First day',
      act: 'setBooksStart',
      answers: [{ ask: 'date', answer: 'day' }],
    },
    {
      stepId: 'accounts',
      label: 'Account',
      act: 'putAccount',
      each: 'accounts',
      answers: [
        { ask: 'code', row: 'code' },
        { ask: 'kind', row: 'kind' },
        { ask: 'label', row: 'name' },
      ],
    },
    {
      stepId: 'more',
      label: 'Accounts of the old books',
      act: 'putAccounts',
      lists: true,
      answers: [],
    },
    {
      stepId: 'papers',
      label: 'Open papers',
      act: 'carryIn',
      lists: true,
      answers: [],
    },
    {
      stepId: 'balances',
      label: 'Balances',
      act: 'openBooks',
      lists: true,
      typed: {
        each: 'accounts',
        of: 'code',
        sides: ['holds', 'owes'],
        currency: 'money',
      },
      answers: [],
    },
    {
      stepId: 'months',
      label: 'Old months',
      act: 'oldBooks',
      lists: true,
      answers: [],
    },
  ],
} satisfies ReadySet;
export const saved = (set: ReadySet) => ({
  name: `Set ${set.setId}`,
  draft: () => ({ kind: 'declareReadySet', show: true, set }),
});

const NONE: readonly unknown[] = [];
const made = new Map<readonly unknown[], ReturnType<typeof composeSteps>>();
/** `more`: changes of the owner's that come before the other pages of files;
 * `after`: those that come last, when every page is there. */
export const listsDesign = (
  more: readonly unknown[] = NONE,
  after: readonly unknown[] = NONE,
) =>
  made.get(after.length ? after : more) ??
  made
    .set(
      after.length ? after : more,
      composeSteps([
        ...MOVE_IN_STEPS,
        ...more,
        openBills(PAYMENT),
        pageStep(COMPANIES),
        pageStep(JOURNAL, 'openBooks'),
        pageStep(JOURNAL, 'oldBooks'),
        saved(WITH_LISTS),
        ...after,
      ] as Parameters<typeof composeSteps>[0]),
    )
    .get(after.length ? after : more)!;

export type ListsWorld = Awaited<ReturnType<typeof listsWorld>>;
async function listsWorld(
  w: Awaited<ReturnType<typeof moveInWorld>>,
  design: ReturnType<typeof listsDesign>,
) {
  const over = worldOf(
    w,
    fileImportDeclarations(design.authored).map((one) => ({
      id: importIdOf(one),
      ...(one.title && { title: one.title }),
    })),
  );
  const { baseUrl } = w.app;
  const pages = readySetPages(baseUrl);
  const post = async (
    path: string,
    body: Record<string, string> | FormData,
    actor = 'manager',
  ) => {
    const answer = await fetch(new URL(path, baseUrl), {
      method: 'POST',
      headers: {
        cookie: `northstar-demo-actor=${actor}`,
        origin: new URL(baseUrl).origin,
      },
      body: body instanceof FormData ? body : new URLSearchParams(body),
      redirect: 'follow',
    });
    return pages.pageOf(answer.status, await answer.text(), answer.url);
  };
  /** The page of a list, as the set leads to it: `papers|Customer`. */
  const listAt = (page: SetPage, which: string) => {
    const [step, title = ''] = which.split('|');
    const found = [
      ...page.html.matchAll(/<li data-ready-set-list="([^"]*)">([^:<]*)/gu),
    ].find(
      ([, key, words]) =>
        key!.startsWith(`${step!}:`) && words!.includes(title),
    );
    assert.ok(found, `no list ${which}: ${page.text.slice(0, 900)}`);
    return found[1]!;
  };
  /** Gives rows as an Excel file for a step, from the form of the set: with what
   * is filled in there, and what the page of the list asks. */
  const give = async (
    at: ReturnType<typeof pages.at>,
    from: SetPage,
    which: string,
    rows: readonly (readonly string[])[],
    more: Readonly<Record<string, string>> = {},
    actor = 'manager',
  ) => giveAt(await listPage(at, from, which), rows, more, actor);
  /** The address of the page of a list, where its form leads. */
  const listPage = async (
    at: ReturnType<typeof pages.at>,
    from: SetPage,
    which: string,
  ) => {
    const key = listAt(from, which);
    const page = await at.press({
      ...from.form('save'),
      setThen: `list ${key}`,
    });
    assert.equal(page.status, 200, page.text.slice(0, 600));
    assert.match(page.html, /name="artifact"/u, page.text.slice(0, 600));
    return page.url!;
  };
  /** The same on the page of a list whose address is known. */
  const giveAt = async (
    url: string,
    rows: readonly (readonly string[])[],
    more: Readonly<Record<string, string>> = {},
    actor = 'manager',
  ) => {
    const body = new FormData();
    body.set('importAction', 'upload');
    body.set('artifact', new Blob([new Uint8Array(listOf(rows))]), 'old.xlsx');
    const looked = await post(url, body, actor);
    return looked.html.includes('name="column-1"')
      ? say(looked, url, more, actor)
      : looked;
  };
  /** The columns as they are proposed, every amount in CAD, and what is said. */
  const say = (
    looked: SetPage,
    url: string,
    more: Readonly<Record<string, string>> = {},
    actor = 'manager',
  ) => {
    const { columnsOf } = over.jobs;
    return post(
      url,
      {
        ...columnsOf(looked.html),
        ...Object.fromEntries(
          [...looked.html.matchAll(/name="(currency-\d+)"/gu)].map(
            ([, name]) => [name!, 'CAD'],
          ),
        ),
        ...more,
      },
      actor,
    );
  };
  /** Goes on, as the page does by itself, until it is over or stops. */
  const toEnd = async (at: ReturnType<typeof pages.at>, first: SetPage) => {
    let page = first;
    for (
      let times = 0;
      times < 40 && /data-step-go-on/u.test(page.html);
      times++
    )
      page = await at.press(page.form('goOn'));
    return page;
  };
  return {
    ...over,
    set: (
      actor?: string,
      company: string = COMPANY,
      setId: string = LISTS_ID,
    ) => pages.at(setId, company, actor),
    post,
    listPage,
    give,
    giveAt,
    say,
    toEnd,
    firstDay: async () =>
      (
        await over.asOwner<{ day: string | null }>(
          'SELECT books_start::text AS day FROM platform.ledger_companies WHERE company_id=$1',
          [COMPANY],
        )
      )[0]?.day ?? null,
  };
}
export const withLists = (
  slug: string,
  run: (w: ListsWorld) => Promise<void>,
  more?: readonly unknown[],
  after?: readonly unknown[],
) =>
  withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const w = await moveInWorld(
        connection as never,
        pool,
        slug,
        listsDesign(more, after),
      );
      try {
        await run(await listsWorld(w, listsDesign(more, after)));
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );

interface Asked {
  query(sql: string): Promise<unknown>;
}
/** Something in the way of every job as it begins; the answer takes it off. */
async function asJobsBegin(pool: Asked, does: string) {
  await pool.query(
    `CREATE FUNCTION public.jobs_begin() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.state='running' AND OLD.state<>'running' THEN ${does} END IF; RETURN NEW; END $$`,
  );
  await pool.query(
    'CREATE TRIGGER jobs_begin BEFORE UPDATE ON platform.bulk_jobs FOR EACH ROW EXECUTE FUNCTION public.jobs_begin()',
  );
  return () => pool.query('DROP FUNCTION public.jobs_begin() CASCADE');
}
/** The server goes away as a list is begun. */
export const cutJobs = (pool: Asked) =>
  asJobsBegin(pool, "RAISE EXCEPTION 'gone' USING ERRCODE='57P01';");
/** A list is paused as it is begun. */
export const pausedJobs = (pool: Asked) =>
  asJobsBegin(pool, "NEW.state:='paused'; NEW.why:='left';");
/** A list takes longer to begin than one press has. */
export const slowJobs = (pool: Asked) =>
  asJobsBegin(pool, 'PERFORM pg_sleep(8.5);');
