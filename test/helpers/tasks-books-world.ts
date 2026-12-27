/**
 * TASKS-BOOKS: the company of `tasks-books-company.ts` on one database that
 * starts blank, and what its pages press, by the person who presses. Nora is
 * the installed owner of the tests; the four others take turns at the demo's
 * second sign-in, each with the rights of their own role and no other. The day
 * the books read is the test's clock.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { RecordInquirySchema } from '../../packages/runtime/src/record-inquiry.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { outcome } from './billing-drafts-world.js';
import type { withEphemeralPostgres } from './postgres.js';
import { N, field, relation, type Json } from './proof-names.js';
import { nameStockSetupForDemoManager } from './stock-setup-fixture.js';
import { composeSteps, type Step } from './three-in-one-setup.js';
import { pageText } from './visible-text.js';

/** The month of the forty tasks: 31 days, and none with a change of the hour. */
export const day = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
export const LAST = day(31);

export const OWNER: DemoActor = 'manager';
export const STAFF: DemoActor = 'buyer';
const as = (actor: DemoActor) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
const SHARED = ['party', 'party_role', 'item', 'location', 'legal_entity'];
export const money = (minor: unknown) => (Number(minor ?? 0) / 100).toFixed(2);

/**
 * The program's own "now" (a stock paper is written at it) goes with the test's
 * clock: the same running clock, so many days back. The database keeps its own
 * for sign-ins, reviews and what must not be late.
 */
const RealDate = Date;
let behind = 0;
export function programClock<T>(run: () => Promise<T>): Promise<T> {
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, given: unknown[], as) =>
      Reflect.construct(
        target,
        given.length ? given : [RealDate.now() - behind],
        as === globalThis.Date ? target : as,
      ) as object,
    get: (target, name) =>
      name === 'now'
        ? () => RealDate.now() - behind
        : (Reflect.get(target, name) as unknown),
  });
  return run().finally(() => {
    globalThis.Date = RealDate;
  });
}

type Database = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];

const decoded = (text: string) =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** What a form of a page would send now, found by a text that stands in it. */
export function formWith(html: string, mark: string): Record<string, string> {
  const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
    .map(([one]) => one)
    .find((one) => one.includes(mark));
  assert.ok(form, `no form with ${mark}: ${pageText(html).slice(0, 1500)}`);
  const fields: Record<string, string> = {};
  for (const [input] of form.matchAll(/<input\b[^>]*>/gu)) {
    const name = /\bname="([^"]+)"/u.exec(input)?.[1];
    // A box nobody ticked is not sent.
    if (name && (!/type="checkbox"/u.test(input) || / checked/u.test(input)))
      fields[decoded(name)] = decoded(
        /\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '',
      );
  }
  return fields;
}

/** The changes of Customize as its forms send them, each on what came before. */
export function asDrafted(steps: readonly Step[]) {
  const sent: { name: string; change: Json }[] = [];
  const made = composeSteps(
    steps.map((step) => ({
      name: step.name,
      draft: (authored: Json) => {
        const change = step.draft(authored);
        sent.push({ name: step.name, change: change as Json });
        return change;
      },
    })),
  );
  return { authored: made.authored, sent };
}

export async function openTasksWorld(
  { connection: c, pool }: Database,
  slug: string,
) {
  const options = {
    databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
    tenantSlug: slug,
  };
  const app = await startComposedApplication({
    ...options,
    port: 0,
    seedProfile: 'blank',
  });
  const customize = await openCustomizeService(options);
  const { runtime } = app;
  const world = worldOver(
    runtime,
    String(c.database),
    options.databaseUrl,
    slug,
  );
  const { tenantId, environmentId } = runtime.identity;

  /** Drafted, approved and made live: one approval. */
  const live = async (changes: readonly Json[]) => {
    const members = changes.flatMap((one) =>
      one.kind === 'changeSet' ? (one.patches as Json[]) : [one],
    );
    const change = await customize.service.draft(
      (members.length === 1
        ? members[0]!
        : {
            kind: 'changeSet',
            patches: members,
          }) as unknown as CustomizationPatch,
      'visualBuilder',
    );
    assert.ok(change.status === 'drafted', JSON.stringify(change));
    await customize.service.approve(change.patchId);
    const done = await customize.service.activate(change.patchId);
    assert.equal(done.status, 'activated', JSON.stringify(done));
  };

  /** Every "today" of the books is the test's own instant from here on. */
  const startClock = async () => {
    await pool.query(
      'CREATE TABLE public.tasks_clock(instant timestamptz NOT NULL)',
    );
    await pool.query('INSERT INTO public.tasks_clock VALUES (now())');
    await pool.query('GRANT SELECT ON public.tasks_clock TO PUBLIC');
    const reads =
      /(?<=ledger_business_day\(\s*\w+\s*,\s*)(?:statement|clock)_timestamp\(\)/gu;
    const { rows } = await pool.query<{ sql: string }>(
      `SELECT pg_get_functiondef(p.oid) AS sql
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
          AND p.prosrc ~ 'ledger_business_day\\(\\s*\\w+\\s*,\\s*(statement|clock)_timestamp'`,
    );
    for (const { sql } of rows)
      await pool.query(
        sql.replace(reads, '(SELECT instant FROM public.tasks_clock)'),
      );
    // And the day a record says it was issued or voided on. Not of a contact:
    // an import counts only what its own transaction wrote, by the real time.
    await pool.query(
      `CREATE FUNCTION public.tasks_day() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN SELECT instant INTO NEW.recorded_at FROM public.tasks_clock; RETURN NEW; END $$;
       CREATE TRIGGER aaa_tasks_day BEFORE INSERT ON platform.trust_business_change_documents
         FOR EACH ROW WHEN (NEW.record_type NOT LIKE 'northstar.app:entity.party%') EXECUTE FUNCTION public.tasks_day()`,
    );
  };
  /** It is now this time of that day, in the company's zone (-07:00). */
  const clock = async (date: string, time = '18:00') => {
    const instant = `${date}T${time}:00-07:00`;
    behind = RealDate.now() - RealDate.parse(instant);
    await pool.query('UPDATE public.tasks_clock SET instant=$1', [instant]);
  };

  const press = async (
    operation: string,
    input: Json,
    actor: DemoActor = OWNER,
  ) => {
    const done = await world.invoke(operation, input as never, { actor });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  /** A press that may be refused: its code and sentence, or 'succeeded'. */
  const tried = (operation: string, input: Json, actor: DemoActor = OWNER) =>
    outcome(world.invoke(operation, input as never, { actor }));
  const named = (type: string, kind: typeof field, given: Json) =>
    Object.fromEntries(
      Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]),
    );
  const create = async (
    type: string,
    values: Json,
    links: Record<string, string> = {},
    actor: DemoActor = OWNER,
  ) => {
    const recordId = randomUUID();
    await press(
      `${type}_create`,
      {
        recordId,
        ...(!SHARED.includes(type) && { legalEntityId: COMPANY }),
        values: named(type, field, values),
        relations: named(type, relation, links),
      },
      actor,
    );
    return recordId;
  };
  const values = async (type: string, id: string) =>
    (await world.read(type, id)).values;
  const value = async (type: string, id: string, name: string) =>
    (await values(type, id))[field(`${type}_${name}`)] ?? null;
  const onRecord = async (type: string, recordId: string, args?: Json) => ({
    recordId,
    expectedRevision: (await world.read(type, recordId)).revision,
    ...(args && { arguments: args }),
  });
  const edit = async (
    type: string,
    recordId: string,
    changed: Json,
    actor: DemoActor = OWNER,
  ) =>
    press(
      `${type}_update`,
      {
        ...(await onRecord(type, recordId)),
        patch: named(type, field, changed),
      },
      actor,
    );
  const move = async (
    type: string,
    recordId: string,
    action: string,
    actor: DemoActor = OWNER,
  ) => press(`${type}_action_${action}`, await onRecord(type, recordId), actor);
  /** Reviewed, then confirmed as it was shown; what the review said. */
  const post = async (
    operation: string,
    recordId: string,
    actor: DemoActor = OWNER,
    /** Money given back names the payment or credit it comes out of. */
    source?: string,
    /** The company page's own press, opened by a tick of the role. */
    tick?: 'tick',
  ) => {
    const operationId = `${N}operation.${operation}`;
    return runtime.entry.run(as(actor), async (view) => {
      const { review, grant } =
        await runtime.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          recordId,
          COMPANY,
          source ? { applicationId: randomUUID(), source } : undefined,
        );
      const done = await runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          confirmationGrant: grant,
          idempotencyKey: randomUUID(),
        },
        tick
          ? runtime.operationMediation.issueTickPress(view, COMPANY)
          : runtime.operationMediation.issueInvocation(view, 'UI'),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return review;
    });
  };
  const voided = async (
    type: string,
    recordId: string,
    actor: DemoActor = OWNER,
  ) => tried(`${type}_action_void`, await onRecord(type, recordId, {}), actor);
  const linesOf = (type: string, parent: string) =>
    world.list(`${N}query.${type}_lines_list`, {
      parentScope: {
        recordId: parent,
        relationId: relation(`${type}_lines_parent`),
      },
    });
  /** So much of a payment or credit used on a bill or an invoice. */
  const use = async (
    uses: string,
    type: string,
    source: string,
    target: string,
    amount: string,
    actor: DemoActor = OWNER,
  ) => {
    const applicationId = randomUUID();
    await press(
      `${uses}_create`,
      await onRecord(type, source, {
        lines: [{ applicationId, target, amount: String(Number(amount)) }],
      }),
      actor,
    );
    return applicationId;
  };
  const release = async (
    uses: string,
    type: string,
    source: string,
    applicationId: string,
    actor: DemoActor = OWNER,
  ) =>
    press(
      `${uses}_archive`,
      await onRecord(type, source, { applicationIds: [applicationId] }),
      actor,
    );

  /** One page as this person reads it. */
  const visit = async (
    at: URL | string,
    actor: DemoActor = OWNER,
    body?: Readonly<Record<string, string>>,
  ): Promise<{ status: number; html: string; text: string }> => {
    const url = new URL(at, app.baseUrl);
    const answer = await fetch(url, {
      headers: {
        ...as(actor).headers,
        ...(body && { origin: url.origin }),
      },
      ...(body && {
        method: 'POST',
        redirect: 'manual' as const,
        body: new URLSearchParams(body),
      }),
    });
    const next = answer.headers.get('location');
    if (answer.status === 303 && next) return visit(new URL(next, url), actor);
    const html = await answer.text();
    const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
    return { status: answer.status, html: main, text: pageText(main) };
  };
  const urlOf = (type: string, recordId: string) => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${N}surface.${type}_detail`);
    url.searchParams.set('record', recordId);
    if (type !== 'legal_entity')
      url.searchParams.set(
        `${N}parameter.${type}_get_legal_entity_scope`,
        COMPANY,
      );
    return url;
  };
  const listUrl = (type: string) => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${N}surface.${type}_list`);
    url.searchParams.set(
      `${N}parameter.${type}_list_legal_entity_scope`,
      COMPANY,
    );
    return url;
  };
  /**
   * A Task of the company's own page, typed and confirmed by its forms: what
   * stood before the yes, and what stood after it.
   */
  const task = async (
    name: string,
    inputs: Readonly<Record<string, string>>,
    actor: DemoActor = OWNER,
  ): Promise<{ readonly review: string; readonly done: string }> => {
    const url = urlOf('legal_entity', COMPANY);
    const action = `${N}action.bookkeeping_${name}`;
    const opened = await visit(url, actor);
    const started = await visit(
      url,
      actor,
      formWith(opened.html, `name="compositionAction" value="${action}"`),
    );
    const typed = formWith(started.html, 'name="taskToken"');
    for (const [key, given] of Object.entries(inputs)) {
      const id = `${N}input.bookkeeping_${key}`;
      assert.ok(started.html.includes(`name="${id}"`), `${name} has no ${key}`);
      typed[id] = given;
    }
    const review = await visit(url, actor, { ...typed, taskStage: 'prepare' });
    if (!review.html.includes('name="preparedId"'))
      return { review: review.text, done: '' };
    const done = await visit(url, actor, {
      ...formWith(review.html, 'name="preparedId"'),
      taskStage: 'confirm',
    });
    return { review: review.text, done: done.text };
  };

  /** The same, and it went through. */
  const did = async (...asked: Parameters<typeof task>) => {
    const { review, done } = await task(...asked);
    assert.match(done, /COMPOSITION_COMPLETE/u, done || review);
    return review;
  };

  /** A step that shows what it books before the yes: read, then confirmed with
   * exactly what was shown. */
  const shownStep = async (
    operation: string,
    recordId: string,
    type: string,
    actor: DemoActor = OWNER,
  ) => {
    const { expectedRevision } = await onRecord(type, recordId);
    const shown = await runtime.entry.run(as(actor), (view) =>
      runtime.operationGateway.previewTaskStep(
        view,
        `${N}operation.${operation}`,
        { recordId, expectedRevision, company: COMPANY },
      ),
    );
    assert.ok(shown?.kind === 'preview', JSON.stringify(shown));
    await press(
      operation,
      { recordId, expectedRevision, ...(shown.carries as Json) },
      actor,
    );
    return shown;
  };
  /** The entries a record booked, by the number the journal shows. */
  const entriesOf = async (recordId: string) =>
    (
      await pool.query<{ n: string }>(
        'SELECT entry_number::text AS n FROM platform.ledger_entries WHERE company_id=$1 AND record_id=$2 ORDER BY entry_number',
        [COMPANY, recordId],
      )
    ).rows.map(({ n }) => n);
  /** The month on the bank account by its entries, without the pairs that were
   * undone in the books. */
  const bankLines = async () => {
    const { rows } = await pool.query<{
      entry: string;
      date: string;
      minor: string;
      undoes: boolean;
    }>(
      `SELECT x.entry_number::text AS entry, x.accounting_date::text AS date,
              (CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS minor,
              coalesce(x.reason_code,'openItem.void')='openItem.void' AS undoes
         FROM platform.ledger_lines l
         JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 AND a.account_code='1010'
        ORDER BY x.accounting_date, x.entry_number`,
      [COMPANY],
    );
    const left: typeof rows = [];
    for (const row of rows) {
      const undone = row.undoes
        ? left.findIndex(({ minor }) => Number(minor) === -Number(row.minor))
        : -1;
      if (undone < 0) left.push(row);
      else left.splice(undone, 1);
    }
    return left.map(({ entry, date, minor }) => ({
      entry,
      date,
      amount: money(minor),
    }));
  };
  /** Live records that every company shares: a list of no company. */
  const shared = (
    type: string,
    parentScope?: { readonly recordId: string; readonly relationId: string },
  ) =>
    runtime.entry.run(as(OWNER), async (view) => {
      const { records } = await runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${N}query.${type}_list`,
        arguments: {
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            ...(parentScope && { parentScope }),
          },
        },
      });
      return records;
    });
  /** One of the company's statements for the month, as its page reads it. */
  const statement = (
    local: 'income_statement' | 'balance_sheet',
    actor: DemoActor = OWNER,
  ) =>
    runtime.entry.run(as(actor), async (view) => {
      const name = `bookkeeping_${local}`;
      const result = await runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${N}query.${name}`,
        arguments: {
          recordId: COMPANY,
          [`${N}parameter.${name}_legal_entity_scope`]: COMPANY,
          inquiry: {
            ...(local === 'income_statement' && { from: day(1) }),
            asOf: LAST,
          },
        },
      });
      assert.equal(result.outcome, 'exact', JSON.stringify(result));
      return RecordInquirySchema.parse(
        result.records[0]!.values[`${N}metric.${name}`],
      );
    });

  /** IMPORT-FILE-1: a file checked on the page of a list, and its good rows
   * saved by the button the check offers. */
  const fromFile = async (
    list: string,
    file: { readonly name: string; readonly text: string },
    more: Readonly<Record<string, string>> = {},
  ) => {
    const at = `/?${new URLSearchParams({
      importFile: `${N}surface.${list}_list`,
      importCompany: COMPANY,
    }).toString()}`;
    const sent = {
      artifact: Buffer.from(file.text).toString('base64'),
      fileName: file.name,
    };
    const read = await visit(at, OWNER, { ...sent, importAction: 'match' });
    const columns = Object.fromEntries(
      [
        ...read.html.matchAll(
          /<select id="(column-\d+)"[^>]*>([\s\S]*?)<\/select>/gu,
        ),
      ].map(([, name, options]) => [
        name!,
        /value="([^"]+)" selected/u.exec(options!)?.[1] ?? 'ignore',
      ]),
    );
    const form = { ...sent, ...columns, ...more };
    const check = await visit(at, OWNER, { ...form, importAction: 'check' });
    const token = /name="confirmToken" value="([^"]*)"/u.exec(check.html)?.[1];
    assert.ok(token, check.text);
    const done = await visit(at, OWNER, {
      ...form,
      confirmToken: token,
      importAction: 'confirm',
    });
    const importId = /name="importId" value="([^"]*)"/u.exec(done.html)?.[1];
    assert.ok(importId, done.text);
    return {
      check: check.text,
      done: done.text,
      takeBack: async () =>
        (await visit(at, OWNER, { importAction: 'takeBack', importId })).text,
    };
  };

  /** Whether a page of the live design takes a file of records. */
  const takesFiles = () =>
    runtime.entry.run(as(OWNER), (view) =>
      Promise.resolve(
        /"fileImports"/u.test(
          JSON.stringify(
            Object.values(view.projections).map(({ payload }) => payload),
          ),
        ),
      ),
    );

  /** What each account holds, debit less credit; an account at 0.00 is left out. */
  const books = async () => {
    const { rows } = await pool.query<{ code: string; net: string }>(
      `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`,
      [COMPANY],
    );
    return Object.fromEntries(
      rows
        .filter(({ net }) => Number(net) !== 0)
        .map(({ code, net }) => [code, money(net)]),
    );
  };
  const entries = async () =>
    Number(
      (
        await pool.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id=$1',
          [COMPANY],
        )
      ).rows[0]!.n,
    );
  /** Pieces of an item and what they are worth. */
  const shelf = async (item: string) => {
    const { rows } = await pool.query<{ units: string; value: string }>(
      `SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text AS units,
              (coalesce(sum(k.minor_delta),0)
               + coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s
                            WHERE s.company_id=$1 AND s.item_id=$2),0))::text AS value
         FROM platform.inventory_movement_facts m
         LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.company_id=$1 AND m.item_id=$2 AND m.disposition='complete'`,
      [COMPANY, item],
    );
    return `${rows[0]!.units} / ${money(rows[0]!.value)}`;
  };
  /** An account as a review names it before the yes. */
  const account = async (code: string) => {
    const { rows } = await pool.query<{ id: string; name: string }>(
      'SELECT account_id::text AS id, label AS name FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
      [COMPANY, code],
    );
    assert.ok(rows[0], code);
    return JSON.stringify({ accountId: rows[0].id, code, name: rows[0].name });
  };
  const principal = (actor: DemoActor) =>
    runtime.entry.run(as(actor), (view) =>
      Promise.resolve(view.principalId as string),
    );
  /** An owner's seat holds what the demo's manager is not given by itself. */
  const ownerSeat = async () => {
    const seat = await principal(OWNER);
    await nameStockSetupForDemoManager(pool, { tenantId, environmentId }, seat);
    await grant(
      OWNER,
      {
        permissions: ['configure', 'depreciate', 'dispose'].map(
          (one) => `${N}permission.bookkeeping_fixed_asset_${one}`,
        ),
      },
      'keeps',
    );
  };
  /** The rights a published role with these permissions gives in this company,
   * by the platform's own functions, with the box for the names of customers,
   * items and places ticked. */
  const grant = async (
    actor: DemoActor,
    {
      permissions,
      ticks,
    }: {
      readonly permissions: readonly string[];
      readonly ticks?: readonly string[];
    },
    keeps?: 'keeps',
  ) => {
    const who = await principal(actor);
    const at = [tenantId, environmentId];
    if (!keeps)
      await pool.query(
        `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
        [...at, who],
      );
    const role = randomUUID();
    await pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
      [...at, role, `tasks-books-${role}`],
    );
    const { rowCount } = await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,g->>0,g->>1
         FROM north_star_internal.staff_verified_app($1,$2) app,
              jsonb_array_elements(
                CASE WHEN $4::jsonb ? 'choices'
                  THEN north_star_internal.staff_selected_grants(app.definition,$4::jsonb->'applicationPermissions',false)
                    || north_star_internal.staff_choice_grants(app.definition,$4::jsonb)
                  ELSE north_star_internal.staff_shared_names_grants(
                    north_star_internal.staff_selected_grants(app.definition,$4::jsonb->'applicationPermissions',false)) END) g`,
      [
        ...at,
        role,
        JSON.stringify({
          applicationPermissions: permissions,
          ...(ticks && { choices: ticks }),
        }),
      ],
    );
    assert.ok(
      rowCount! >= permissions.length,
      'a right of the role is unknown',
    );
    await pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
      [...at, who, role, keeps ? null : COMPANY],
    );
  };
  return {
    app,
    pool,
    world,
    shared,
    live,
    startClock,
    clock,
    press,
    tried,
    create,
    values,
    value,
    onRecord,
    edit,
    move,
    post,
    voided,
    linesOf,
    use,
    release,
    visit,
    urlOf,
    listUrl,
    task,
    did,
    shownStep,
    entriesOf,
    bankLines,
    statement,
    takesFiles,
    fromFile,
    books,
    entries,
    shelf,
    account,
    ownerSeat,
    grant,
    close: async () => {
      await customize.close();
      await app.close();
    },
  };
}
export type TasksWorld = Awaited<ReturnType<typeof openTasksWorld>>;
