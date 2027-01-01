/**
 * ADOPT-1, slice 2: the same company with the list "Papers issued before the books
 * began" as Customize proposes it, its button, and a role a company made, which may
 * not read one kind of paper. The types are made up, as everywhere.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import {
  ISSUED_BEFORE_SOURCE,
  OLDER_PAPERS,
  START_PROVIDER,
} from '../../packages/canonical-model/src/books-start-source.js';
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import type { OwnRecordsPlan } from '../../packages/canonical-model/src/role-reads.js';
import type { AllowedRests } from '../../packages/runtime/src/engine-rests.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { olderPapersEngine } from '../../packages/postgres-provider/src/older-papers-step.js';
import type {
  StepAnswer,
  StepPart,
  StepPress,
  StepReading,
} from '../../packages/postgres-provider/src/step-engines.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { booksAuthored, type Json } from './monthly-books-designs.js';
import {
  BILL,
  EVE,
  INVOICE,
  NS,
  OLD,
  olderPapersChain,
  withOlderPapers,
  type Paper,
  type OlderPapersWorld,
} from './older-papers-world.js';
import { readSourceView, readyList } from './source-lists.js';

export const KEEPER = `${NS}:relation.${INVOICE}_keeper`;
/** Reads no office bill, and sets up the books all the same. */
export const WARDEN = 'warden';
const PARTY = `${NS}:entity.party`;

const added = (): Json[] => {
  const more: Json[] = [
    {
      kind: 'addLink',
      entity: `${NS}:entity.${INVOICE}`,
      target: PARTY,
      label: 'Keeper',
      required: false,
    },
  ];
  const before = booksAuthored([...olderPapersChain(), ...more]);
  const { permissions } = before as {
    permissions: { permissionId: string }[];
  };
  more.push({
    kind: 'saveStaffRole',
    role: {
      roleKey: WARDEN,
      label: 'Warden',
      applicationPermissions: permissions
        .map(({ permissionId }) => permissionId)
        .filter((id) => !id.endsWith(`:permission.${BILL}_read`))
        .filter((id) =>
          /:permission\.(?:custom_|bookkeeping_draft|bookkeeping_books_start|legal_entity_read|party_read)/u.test(
            id,
          ),
        ),
    },
  });
  more.push(
    readyList(ISSUED_BEFORE_SOURCE)(
      booksAuthored([...olderPapersChain(), ...more]),
    ),
  );
  return more;
};
interface Drawn {
  readonly surfaceId: string;
  readonly list?: { readonly source?: { readonly sourceId?: string } | string };
  readonly popupActions?: readonly PopupRevision[];
}

export type OlderPapersActWorld = OlderPapersWorld &
  Awaited<ReturnType<typeof acting>>;
export function withOlderPapersAct(
  slug: string,
  run: (w: OlderPapersActWorld) => Promise<void>,
  extra: readonly Json[] = [],
) {
  const more = [...added(), ...extra];
  const { surfaces } = booksAuthored([...olderPapersChain(), ...more]) as {
    surfaces: readonly Drawn[];
  };
  const page = surfaces.find(({ popupActions }) =>
    popupActions?.some(
      ({ target }) =>
        target.kind === 'engineAction' &&
        target.action === 'bringOlderPapersIn',
    ),
  );
  assert.ok(page, 'the proposed list has no such button');
  const { actionId } = page.popupActions!.find(
    ({ target }) =>
      target.kind === 'engineAction' && target.action === 'bringOlderPapersIn',
  )!;
  return withOlderPapers(
    slug,
    async (w) => run({ ...w, ...(await acting(w, page.surfaceId, actionId)) }),
    more,
  );
}

const plain = (value: unknown): string =>
  typeof value === 'string' ? value : (value as { label: string }).label;
/** Everything a part says, as lines. */
export const linesOf = (parts: readonly StepPart[]): string[] =>
  parts.flatMap((part) =>
    part.kind === 'table'
      ? [
          ...(part.title ? [part.title] : []),
          ...part.rows.map((row) => row.map(plain).join(' | ')),
        ]
      : part.kind === 'totals'
        ? part.rows.map((r) => `${r.label}: ${r.currency} ${r.amount}`)
        : part.kind === 'follows'
          ? part.sentences.map((one) =>
              typeof one === 'string' ? one : one.map(plain).join(''),
            )
          : [],
  );
export type Shown = StepAnswer & { readonly lines: readonly string[] };
export const NO_TAX = { tax: 'no' } as const;

function acting(w: OlderPapersWorld, surfaceId: string, actionId: string) {
  const as = <T>(
    actor: string,
    work: (view: RequestRuntimeView) => Promise<T>,
  ): Promise<T> =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      work as never,
    ) as Promise<T>;
  const press = (company: string): StepPress => ({
    surfaceId,
    actionId,
    company,
    recordId: null,
    rowId: null,
  });
  const shown = (answer: StepAnswer | null): Shown => {
    assert.ok(answer, 'the button is not there');
    return {
      ...answer,
      lines: 'parts' in answer ? linesOf(answer.parts ?? []) : [],
    };
  };
  /** What the form says with these answers; without any, when it opens. */
  const look = (
    company: string,
    answers: Readonly<Record<string, string>> | null = NO_TAX,
    actor = 'manager',
  ) =>
    as(actor, async (view) =>
      shown(
        await w.app.runtime.stepButtons.read(
          view,
          press(company),
          answers && { answers, search: {} },
        ),
      ),
    );
  /** The yes to exactly that review, under one key; again: the same form. */
  const say = (
    company: string,
    review: Shown,
    {
      key = randomUUID(),
      carry = null,
      answers = NO_TAX,
      actor = 'manager',
    }: {
      key?: string;
      carry?: string | null;
      answers?: Readonly<Record<string, string>>;
      actor?: string;
    } = {},
  ) => {
    assert.ok('digest' in review, JSON.stringify(review).slice(0, 900));
    return as(actor, async (view) =>
      shown(
        await w.app.runtime.stepButtons.confirm(view, press(company), answers, {
          digest: review.digest,
          proof: null,
          requestKey: key,
          carry,
        }),
      ),
    );
  };
  /** Reads, says yes and lets the page go on until it is over. */
  const bringAll = async (
    company: string,
    answers: Readonly<Record<string, string>> = NO_TAX,
    actor = 'manager',
  ) => {
    const review = await look(company, answers, actor);
    assert.equal(review.kind, 'review', JSON.stringify(review).slice(0, 1500));
    const key = randomUUID();
    let done = await say(company, review, { key, answers, actor });
    while (done.kind === 'done' && done.goesOn)
      done = await say(company, done, {
        key,
        answers,
        actor,
        carry: done.goesOn,
      });
    return { review, done };
  };
  /** The rows of the list, as this person reads it. */
  const list = (company: string, actor = 'manager') =>
    as(actor, async (view) => {
      const { rows, ...seen } = await readSourceView(
        w.app.runtime.queryGateway,
        view,
        surfaceId,
        'All',
        company,
      );
      return {
        ...seen,
        rows: rows.map(({ recordId, text }) => ({
          recordId,
          number: text[OLDER_PAPERS.number],
          who: text[OLDER_PAPERS.who],
          total: text[OLDER_PAPERS.total],
          left: text[OLDER_PAPERS.left],
          stays: text[OLDER_PAPERS.stays],
        })),
      };
    });
  let role: string | undefined;
  const wardenRole = async (): Promise<string> => {
    const scope = [w.tenantId, w.environmentId];
    const made = randomUUID();
    await w.pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [...scope, made, WARDEN],
    );
    // Everything the manager may do, but to read one kind of paper.
    await w.pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT g.tenant_id,g.environment_id,$3::uuid,g.permission_id,g.resource_id FROM platform.current_policy_permission_grants g
           JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
          WHERE (g.tenant_id,g.environment_id,m.principal_id)=($1,$2,$4) AND g.revoked_at IS NULL AND m.revoked_at IS NULL AND g.permission_id<>$5`,
      [...scope, made, w.manager, `${NS}:permission.${BILL}_read`],
    );
    return made;
  };
  /** Another demo sign-in becomes the warden of a company, with a person of its own. */
  const warden = async (actor: string, company: string): Promise<string> => {
    const principal = await as(actor, (view) =>
      Promise.resolve(view.principalId as string),
    );
    const scope = [w.tenantId, w.environmentId];
    const person = await w.supplier(`Keeper ${company.slice(0, 8)}`);
    const made = await w.world.invoke('party_role_create', {
      recordId: randomUUID(),
      values: {
        [`${NS}:field.party_role_kind`]: `${NS}:option.worker`,
        [`${NS}:field.party_role_status`]: `${NS}:option.active`,
      },
      relations: { [`${NS}:relation.party_role_party`]: person },
    } as never);
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    await w.pool.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`,
      [...scope, principal, randomBytes(32), actor],
    );
    // Who was linked to somebody else before is that one no more.
    await w.pool.query(
      'UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(),unlinked_by=principal_id WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND unlinked_at IS NULL',
      [...scope, principal],
    );
    await w.pool.query(
      `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
         VALUES($1,$2,$3,$4,$5,$3)`,
      [...scope, principal, PARTY, person],
    );
    await w.pool.query(
      'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL',
      [...scope, principal],
    );
    role ??= await wardenRole();
    await w.pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [...scope, principal, role, company],
    );
    return person;
  };
  /** Who sees every record of these types, but of invoices only those that name its
   * own person. Customize refuses such a role yet for a type with an open amount, so
   * the condition is handed over as the rights of a list would hand it. */
  const ownInvoices = (): AllowedRests => ({
    own: new Map([
      [
        `${NS}:query.${INVOICE}_list`,
        [
          {
            kind: 'ownRecordsPlan',
            entityId: `${NS}:entity.${INVOICE}`,
            relationId: KEEPER,
          } as OwnRecordsPlan,
        ],
      ],
    ]),
    hidden: new Set(),
  });
  /** The engine behind the button, for whoever has these rights. */
  const engineFor = (
    rights: () => AllowedRests,
    now: () => number = () => performance.now(),
  ) =>
    olderPapersEngine({
      pool: w.runtimePool,
      queryGateway: w.app.runtime.queryGateway,
      approvalPool: w.issuerPool,
      actorIssuer: w.actors as never,
      ask: () => Promise.resolve(() => Promise.resolve(rights())),
      now,
    });
  const everything = (): AllowedRests => ({
    own: new Map(),
    hidden: new Set(),
  });
  const at = (company: string) => ({
    entityId: null,
    company,
    recordId: null,
    rowId: null,
  });
  /** The list as its reader gives it to whoever has these rights. */
  const listFor = (
    actor: string,
    company: string,
    rights: () => AllowedRests,
  ) =>
    as(actor, async (view) => {
      const declared = view.engines!.sources.find(
        ({ sourceId }) => sourceId === ISSUED_BEFORE_SOURCE,
      )!;
      const found = await engineSourceReader(START_PROVIDER).prepare!({
        view,
        company,
        pool: w.runtimePool,
        queryGateway: w.app.runtime.queryGateway,
        ...rights(),
        remaining: () => 10_000,
        declared,
        sourceId: ISSUED_BEFORE_SOURCE,
        partIds: declared.parts.map(({ partId }) => partId),
      });
      assert.ok(found?.kind === 'rows');
      return found;
    });
  /** Only the yes itself, as if the page was closed behind it: a clock that jumps ends
   * the press before the first paper. The same form then finds the yes it gave. */
  const agreeAs = async (
    actor: string,
    company: string,
    review: Shown,
    key: string,
    now: () => number = jumping(),
  ) => {
    const engine = engineFor(everything, now);
    assert.equal(review.kind, 'review');
    return as(actor, async (view) => {
      const seen = await engine.read(view, at(company), NO_TAX, {
        filled: true,
        search: {},
        requestKey: key,
      });
      assert.equal(seen.kind, 'review', JSON.stringify(seen).slice(0, 600));
      return (seen as StepReading).run({
        requestKey: key,
        proof: null,
        stillAgreed: () => true,
        carry: null,
      });
    });
  };
  const taxOn = ([type, record]: Paper, company: string) =>
    w.pool.query(
      `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,invocation_id,
         direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
       VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,gen_random_uuid(),'output','charge','CAD',$6,'documentDate',2,9.50,0.50,10)`,
      [
        w.tenantId,
        w.environmentId,
        company,
        `${NS}:entity.${type}`,
        record,
        EVE,
      ],
    );
  /** A reading function of the database, as the login of the program asks it for
   * this person. */
  const toldTo = async <T>(
    principal: string,
    sql: string,
    values: readonly unknown[],
  ): Promise<T> => {
    const client = await w.runtimePool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [w.tenantId, w.environmentId, principal],
      );
      return (await client.query<{ told: T }>(sql, [...values])).rows[0]!.told;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  const told = <T>(
    sql: string,
    values: (view: RequestRuntimeView) => readonly unknown[],
  ): Promise<T> =>
    as('manager', (view) => toldTo<T>(w.manager, sql, values(view)));
  /** What the tax report and Close say of a paper: `posted`, or why it is not. */
  const coverage = async (company: string, [, record]: Paper) => {
    const seen = await told<{
      rows: { record_id: string; reason: string }[];
      totals: { reason: string }[];
    }>(
      'SELECT platform.ledger_posting_coverage($1,$2,$3,$4,$5::date,$6::date,NULL,50) AS told',
      (view) => [
        company,
        view.release.releaseId,
        view.pointer.fence,
        view.entryPolicyVersion,
        OLD,
        OLD,
      ],
    );
    return (
      seen.rows.find((one) => one.record_id === record)?.reason ??
      (seen.totals.every(({ reason }) => reason === 'posted')
        ? 'posted'
        : JSON.stringify(seen.totals))
    );
  };
  const asOwner = async <T>(sql: string, values: readonly unknown[]) =>
    (await w.asOwner<{ told: T }>(sql, values))[0]!.told;
  /** Why asking for an online payment of it is refused; null: it is not. */
  const payStand = (company: string, [type, record]: Paper) =>
    asOwner<string | null>(
      "SELECT north_star_internal.pay_stand($1,$2,$3,false)->>'refused' AS told",
      [company, `${NS}:entity.${type}`, record],
    );
  const openingBills = async (company: string, type: string) =>
    (
      await told<{ bills: unknown[] }>(
        'SELECT platform.opening_bills_read($1,$2,$3,$4,$5) AS told',
        (view) => [
          view.release.releaseId,
          view.pointer.fence,
          `${NS}:query.${type}_get`,
          company,
          `${NS}:entity.${type}`,
        ],
      )
    ).bills.length;
  return Promise.resolve({
    as,
    look,
    say,
    bringAll,
    list,
    warden,
    agreeAs,
    engineFor,
    everything,
    ownInvoices,
    listFor,
    thing: at,
    taxOn,
    toldTo,
    coverage,
    payStand,
    openingBills,
    surfaceId,
  });
}
/** Every look at it is a minute later. */
export const jumping = () => {
  let at = 0;
  return () => (at += 60_000);
};
