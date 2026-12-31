/**
 * ADOPT-1: a company that issued, was paid and credited without books, and whose
 * books then begin. Its papers enter through the two functions of the kernel as
 * an act will call them: attested by the login that attests, pressed by the login
 * of the running program, each press with its receipt. No type of paper here
 * declares old bills, and no line of the program knows one of them.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { PostgresTrustService } from '../../packages/postgres-provider/src/trust/postgres-trust-service.js';
import { TrustedActorEnvelopeIssuer } from '../../packages/postgres-provider/src/trust/trusted-actor-envelope.js';
import { draftSettlement } from '../../packages/customization/src/linked-document-draft.js';
import {
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  today,
  withMonthlyBooks,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
  PAID,
  takenBack,
} from './write-off-designs.js';

export { firstOf, NS };
export const INVOICE = MOORING;
export const PAYMENT = PAID;
export const CREDIT = 'custom_berth_credit';
/** A credit that names the invoice whose lines it takes back. */
export const LINE_CREDIT = 'custom_days_not_moored';
export const BILL = 'custom_office_bill';
export const BILL_PAYMENT = 'custom_office_payment';
export const USES: Readonly<Record<string, string>> = {
  [PAYMENT]: 'custom_payment_use',
  [CREDIT]: 'custom_berth_credit_use',
  [LINE_CREDIT]: 'custom_days_credit_use',
  [BILL_PAYMENT]: 'custom_office_allocation',
};
/** The act these presses are written under; slice 2 gives it to people. */
export const ACT = `${NS}:operation.bring_older_papers_in`;

export function olderPapersChain(): Json[] {
  const chain: Json[] = [supplierTypes(), mooringInvoice()];
  chain.push(mooringPayment(chain), takenBack(chain));
  const lines = draftSettlement(booksAuthored(chain), 'Days not moored', {
    target: `${NS}:entity.${MOORING}`,
    applicationLabel: 'Days credit use',
    prefix: 'DN',
    creditRole: CREDIT_INVOICE_LINES,
  });
  assert.ok(lines, 'a credit of lines is not offered');
  chain.push(lines as unknown as Json);
  return chain;
}

/** The first day of the books, the day before it, and a day long before. */
export const START = firstOf(-1);
export const EVE = new Date(Date.parse(START) - 86_400_000)
  .toISOString()
  .slice(0, 10);
export const OLD = new Date(Date.parse(START) - 20 * 86_400_000)
  .toISOString()
  .slice(0, 10);

/** The first day of the month before that of this day. */
export const firstBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 8) + '01';

export type Paper = readonly [type: string, id: string];
interface Listed {
  readonly entity: string;
  readonly record: string;
  readonly revision: number;
  readonly total: string;
  readonly left: string;
}

/** What was said, with everything it was caused by. */
export const saidBy = (pending: Promise<unknown>): Promise<string> =>
  pending.then(
    () => 'ok',
    (error: unknown) => {
      let text = '';
      for (
        let one = error as { message?: string; cause?: unknown } | undefined;
        one;
        one = one.cause as typeof one
      )
        text += `${String(one.message)} `;
      return text.trim();
    },
  );

export function withOlderPapers(
  slug: string,
  run: (w: OlderPapersWorld) => Promise<void>,
  more: readonly Json[] = [],
  /** The same design with something Customize does not write. */
  authored?: Json,
) {
  return withMonthlyBooks(
    slug,
    [...olderPapersChain(), ...more],
    async (books) => {
      const pools = [
        rolePool(books.databaseUrl, 'north_star_runtime', 6),
        rolePool(books.databaseUrl, 'north_star_approval_issuer', 2),
      ] as const;
      try {
        await run(await worldOf(books, ...pools));
      } finally {
        await Promise.all(pools.map((pool) => pool.end()));
      }
    },
    authored ? { authored } : {},
  );
}
export type OlderPapersWorld = Awaited<ReturnType<typeof worldOf>>;

async function worldOf(
  books: MonthlyBooksWorld,
  runtime: ReturnType<typeof rolePool>,
  issuer: ReturnType<typeof rolePool>,
) {
  const { pool, tenantId, environmentId, releaseId } = books;
  const f = (type: string, local: string) => `${NS}:field.${type}_${local}`;
  const table = (type: string) => books.table(`${NS}:entity.${type}`);
  const trust = new PostgresTrustService(runtime);
  const actors = new TrustedActorEnvelopeIssuer({
    resolve: (context) =>
      Promise.resolve({
        approvingHumanId: null,
        delegation: null,
        executionPrincipal: {
          kind: 'HUMAN' as const,
          principalId: context.principalId,
        },
        initiatingHumanId: context.principalId,
        subject: null,
      }),
  });
  /** The two columns by which a use names its money and its paper. */
  const ends = (type: string): readonly [string, string] => {
    const links = books.storage.relations.filter(
      ({ sourceEntityId }) => sourceEntityId === `${NS}:entity.${type}`,
    );
    const to = (paying: boolean) =>
      `"${
        links.find(
          ({ targetEntityId }) =>
            Object.keys(USES).includes(targetEntityId.split(':entity.')[1]!) ===
            paying,
        )!.relationColumn.physicalName
      }"`;
    return [to(true), to(false)];
  };
  const one = async <T extends object>(
    sql: string,
    values: readonly unknown[] = [],
  ): Promise<T> => {
    const { rows } = await pool.query<T>(sql, [...values]);
    assert.equal(rows.length, 1, sql);
    return rows[0]!;
  };
  const manager = (
    await one<{ id: string }>(
      `SELECT m.principal_id AS id FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
        WHERE m.tenant_id=$1 AND r.role_key='local-demo-manager'`,
      [tenantId],
    )
  ).id;

  const invoke = (operation: string, input: Json) =>
    books.world.invoke(operation, input as never).then((done) => {
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    });
  const revision = async (type: string, id: string) =>
    Number(
      (
        await one<{ r: string }>(
          `SELECT revision AS r FROM ${table(type).name} WHERE record_id=$1`,
          [id],
        )
      ).r,
    );
  const company = async (code: string) => {
    const recordId = randomUUID();
    await invoke('legal_entity_create', {
      recordId,
      relations: {},
      values: {
        [f('legal_entity', 'code')]: code,
        [f('legal_entity', 'name')]: `Harbour ${code}`,
        [f('legal_entity', 'is_default')]: false,
        [f('legal_entity', 'status')]:
          `${NS}:option.legal_entity_status_active`,
      },
    });
    return recordId;
  };
  /** An issued paper of one line, or of one amount. */
  const paper = async (
    at: string,
    type: string,
    party: string,
    amount: string,
    {
      day = OLD,
      currency = 'CAD',
      credits,
      links = {},
    }: {
      day?: string;
      currency?: string;
      credits?: string;
      /** What a company added to the type: a record it names, by the link. */
      links?: Readonly<Record<string, string>>;
    } = {},
  ): Promise<string> => {
    const recordId = randomUUID();
    const lined = ![PAYMENT, BILL_PAYMENT].includes(type);
    await invoke(`${type}_create`, {
      recordId,
      legalEntityId: at,
      values: {
        [f(type, 'name')]: `Paper ${amount}`,
        [f(type, 'currency')]: currency,
        [f(type, 'document_date')]: day,
        ...(!lined && { [f(type, 'amount')]: amount }),
      },
      relations: {
        [`${NS}:relation.${type}_${type.includes('office') ? 'supplier' : 'customer'}`]:
          party,
        ...(credits && { [`${NS}:relation.${type}_invoice`]: credits }),
        ...links,
      },
    });
    if (lined) {
      const line = credits
        ? (
            await one<{ id: string }>(
              `SELECT record_id AS id FROM ${table(`${INVOICE}_lines`).name} WHERE ${table(`${INVOICE}_lines`).column(`${NS}:relation.${INVOICE}_lines_parent`)}=$1`,
              [credits],
            )
          ).id
        : undefined;
      await invoke(`${type}_lines_create`, {
        recordId: randomUUID(),
        legalEntityId: at,
        values: {
          [f(type, 'lines_line_number')]: '1',
          ...(!line && { [f(type, 'lines_item')]: 'Berth' }),
          [f(type, 'lines_amount')]: amount,
        },
        relations: {
          [`${NS}:relation.${type}_lines_parent`]: recordId,
          ...(line && {
            [`${NS}:relation.${type}_lines_invoice_line`]: line,
          }),
        },
      });
    }
    await books.issue(
      type,
      recordId,
      lined ? undefined : books.accounts.get(`${at} 1010`),
      at,
    );
    return recordId;
  };
  /** Puts money or a credit on papers; what it answers takes it off again. */
  const use = async (
    source: Paper,
    ...on: readonly (readonly [target: string, amount: string])[]
  ) => {
    const lines = on.map(([target, amount]) => ({
      applicationId: randomUUID(),
      target,
      amount,
    }));
    await invoke(`${USES[source[0]]!}_create`, {
      recordId: source[1],
      expectedRevision: await revision(...source),
      arguments: { lines },
    });
    return async () =>
      invoke(`${USES[source[0]]!}_archive`, {
        recordId: source[1],
        expectedRevision: await revision(...source),
        arguments: { applicationIds: lines.map((l) => l.applicationId) },
      });
  };
  /** Many more of a group that is stored already, for what only their number shows:
   * its papers and the uses between them, by the rows and not by an issue. Each
   * answers with its own papers, in the order of `group`. */
  const copies = async (
    group: readonly Paper[],
    count: number,
  ): Promise<readonly (readonly Paper[])[]> => {
    const all = Array.from({ length: count }, () =>
      group.map(([type]) => [type, randomUUID()] as const),
    );
    const client = await pool.connect();
    /** The rows of one table again: what `from` finds as `o`, with what is said anew. */
    const again = async (
      place: string,
      from: string,
      said: string,
      values: readonly unknown[],
    ) => {
      const { rows } = await client.query<{ column: string }>(
        "SELECT attname AS column FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''",
        [place],
      );
      const columns = rows.map(({ column }) => `"${column}"`).join(',');
      await client.query(
        `INSERT INTO ${place} (${columns}) SELECT ${columns} FROM (SELECT (jsonb_populate_record(o,${said})).* FROM ${place} o ${from}) x`,
        [...values],
      );
    };
    try {
      await client.query('BEGIN');
      // No trigger and no foreign key: these rows are what an issue left behind.
      await client.query('SET LOCAL session_replication_role = replica');
      const was = all.flatMap(() => group.map(([, id]) => id));
      const now = all.flatMap((one) => one.map(([, id]) => id));
      const n = all.flatMap((_, at) => group.map(() => at + 1));
      for (const type of new Set(group.map(([type]) => type))) {
        const t = table(type);
        const number = t.column(f(type, 'number')).replaceAll('"', '');
        await again(
          t.name,
          'JOIN unnest($1::uuid[],$2::uuid[],$3::integer[]) m(was,now,n) ON o.record_id=m.was',
          `jsonb_build_object('record_id',m.now,'${number}',o."${number}"||'-'||m.n)`,
          [was, now, n],
        );
      }
      await client.query(
        `INSERT INTO platform.open_item_post_dispositions (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
           SELECT d.tenant_id,d.environment_id,d.company_id,d.entity_id,m.now,d.reason_code,gen_random_uuid(),d.entry_id,d.currency_code,d.not_posted
             FROM platform.open_item_post_dispositions d JOIN unnest($1::uuid[],$2::uuid[]) m(was,now) ON d.record_id=m.was`,
        [was, now],
      );
      for (const type of new Set(group.map(([type]) => USES[type]!))) {
        if (!type) continue;
        const t = table(type);
        const [from, to] = ends(type);
        const pair = 'unnest($1::uuid[],$2::uuid[],$3::integer[])';
        await again(
          t.name,
          `JOIN ${pair} a(was,now,n) ON a.was=o.${from} JOIN ${pair} b(was,now,n) ON b.was=o.${to} AND b.n=a.n WHERE o.archived_at IS NULL`,
          `jsonb_build_object('record_id',gen_random_uuid(),'${from.replaceAll('"', '')}',a.now,'${to.replaceAll('"', '')}',b.now)`,
          [was, now, n],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return all;
  };
  const voidIt = async ([type, id]: Paper) =>
    invoke(`${type}_action_void`, {
      recordId: id,
      expectedRevision: await revision(type, id),
      arguments: {},
    });

  /** The books of a company begin, with an account for opening balances. */
  const begin = async (at: string, start = START) => {
    await books.openBooks(at, start);
    const equity = randomUUID();
    books.accounts.set(`${at} 3900`, equity);
    await books.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [
        at,
        equity,
        '3900',
        'northstar.ledger:role.opening_balance',
        'Opening balances',
      ],
    );
  };

  const sides: Readonly<Record<string, readonly [string, 1 | -1, string]>> = {
    [INVOICE]: ['receivable', 1, '1100'],
    [PAYMENT]: ['receivable', -1, '1100'],
    [CREDIT]: ['receivable', -1, '1100'],
    [LINE_CREDIT]: ['receivable', -1, '1100'],
    [BILL]: ['payable', -1, '2000'],
    [BILL_PAYMENT]: ['payable', 1, '2000'],
  };
  /** Cents open on the papers that are in the books, and on the account. */
  const tie = async (
    at: string,
    account: '1100' | '2000' = '1100',
    currency = 'CAD',
  ) => {
    let papers = 0;
    for (const [type, [, sign, code]] of Object.entries(sides)) {
      if (code !== account) continue;
      const t = table(type);
      papers +=
        sign *
        Number(
          (
            await one<{ n: string }>(
              `SELECT coalesce(sum(h.${t.column(f(type, 'balance'))}),0)*100 AS n FROM ${t.name} h
                WHERE h.legal_entity_id=$1 AND h.${t.column(f(type, 'currency'))}=$2 AND EXISTS (SELECT FROM platform.open_item_post_dispositions d
                  WHERE d.record_id=h.record_id AND d.entry_id IS NOT NULL AND d.reason_code IN ('openItem.issue','openItem.carryIn'))`,
              [at, currency],
            )
          ).n,
        );
    }
    const held = Number(
      (
        await one<{ n: string }>(
          `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0) AS n FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE l.company_id=$1 AND a.account_code=$2 AND l.currency_code=$3`,
          [at, account, currency],
        )
      ).n,
    );
    return { papers, account: held };
  };
  /** Papers and account agree, and stand at this. */
  const stands = async (
    at: string,
    cents: number,
    what: string,
    account: '1100' | '2000' = '1100',
  ) =>
    assert.deepEqual(
      await tie(at, account),
      { papers: cents, account: cents },
      what,
    );
  const entriesOf = async (at: string) =>
    Number(
      (
        await one<{ n: string }>(
          'SELECT count(*) AS n FROM platform.ledger_entries WHERE company_id=$1',
          [at],
        )
      ).n,
    );

  /** The papers of a group as a person reads them now. */
  const read = async (group: readonly Paper[]): Promise<Listed[]> =>
    Promise.all(
      group.map(async ([type, id]) => {
        const t = table(type);
        return {
          entity: `${NS}:entity.${type}`,
          record: id,
          ...(await one<{ revision: number; total: string; left: string }>(
            `SELECT revision::integer AS revision, ${t.column(f(type, 'total'))}::text AS total, ${t.column(f(type, 'balance'))}::text AS left
               FROM ${t.name} WHERE record_id=$1`,
            [id],
          )),
        };
      }),
    );
  const accountsFor = (
    at: string,
    groups: readonly (readonly Paper[])[],
    currency = 'CAD',
  ) =>
    [...new Set(groups.flat().map(([type]) => sides[type]![0]))].map(
      (direction) => ({
        direction,
        currency,
        control: books.accounts.get(
          `${at} ${direction === 'payable' ? '2000' : '1100'}`,
        )!,
        against: books.accounts.get(`${at} 3900`)!,
      }),
    );

  /** One press under this act: what `write` answers, and its receipt. */
  const press = async (
    principalId: string,
    key: string,
    at: string,
    write: (client: PoolClient, policy: string) => Promise<Answer>,
  ): Promise<Answer> => {
    const context = await trustedContext({
      tenantId,
      environmentId,
      principalId,
    });
    const { hash, pointer, fence } = await one<{
      hash: string;
      pointer: string;
      fence: string;
    }>(
      `SELECT p.pointer_id AS pointer, p.fence, r.content_hash AS hash FROM platform.active_release_pointers p
         JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id) WHERE p.tenant_id=$1`,
      [tenantId],
    );
    const { mutationResult } =
      await trust.executeIdempotentAcceptedMutation<Answer>(
        context,
        await actors.issue(context),
        {
          actionId: ACT,
          idempotencyKey: key,
          inputDigest: createHash('sha256').update(key).digest('hex'),
          releaseContentHash: hash,
          releaseId,
          pointerId: pointer,
          fence: Number(fence),
        },
        async (client) => {
          const { rows } = await client.query<{ epoch: string }>(
            'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
            [tenantId, environmentId],
          );
          const done = await write(
            client,
            `northstar.current-policy/${rows[0]!.epoch}`,
          );
          const metadata = {
            legalEntityId: { classification: 'INTERNAL' as const, value: at },
          };
          return {
            mutationResult: done,
            command: {
              actionId: ACT,
              causationId: null,
              channel: 'UI' as const,
              correlationId: randomUUID(),
              invocationId: done.invocationId,
              metadata,
              releaseContentHash: hash,
              releaseId,
              policy: {
                decision: 'ALLOW' as const,
                evaluatorVersion: 'older-papers-test/v1',
                policyVersion: done.policyVersion,
                relevantInputs: metadata,
                schemaVersion: 'northstar.policy-decision-evidence/v1' as const,
              },
              change: {
                changeDocumentId: randomUUID(),
                recordId: at,
                recordType: `${NS}:entity.legal_entity`,
                revision: done.revision,
                changes: done.changes.map((change) => ({
                  classification: 'INTERNAL' as const,
                  fieldId: `northstar.ledger.fact.${change.fact}`,
                  oldState: { state: 'ABSENT' as const },
                  newState: { state: 'VALUE' as const, value: change.new },
                })),
              },
              event: {
                eventId: randomUUID(),
                eventSchemaVersion: 'northstar.ledger.operation/v1',
                eventType: `${NS}:event.bring_older_papers_in`,
                payload: metadata,
              },
              outbox: {
                outboxId: randomUUID(),
                deduplicationKey: `${ACT}:${principalId}:${key}`,
              },
            },
          };
        },
      );
    return mutationResult;
  };

  const fenceNow = async () =>
    (
      await one<{ fence: string }>(
        'SELECT fence FROM platform.active_release_pointers WHERE tenant_id=$1',
        [tenantId],
      )
    ).fence;
  /** A person says yes to a list; the answer is the ID of the kept yes. */
  const agree = async (
    at: string,
    groups: readonly (readonly Paper[])[],
    {
      by = manager,
      human = by,
      said = {},
      listed,
      currency = 'CAD',
    }: {
      by?: string;
      /** Who confirmed it, where that is somebody else. */
      human?: string;
      /** What is said instead of what a person would have read. */
      said?: Json;
      listed?: readonly (readonly Listed[])[];
      currency?: string;
    } = {},
  ): Promise<string> => {
    const [grant, key, fence] = [randomUUID(), randomUUID(), await fenceNow()];
    const input = JSON.stringify({
      recordId: at,
      expectedRevision: await revision('legal_entity', at),
      arguments: {
        booksStart: START,
        accounts: accountsFor(at, groups, currency),
        groups: listed ?? (await Promise.all(groups.map(read))),
        ...said,
      },
    });
    await issuer.query(
      `SELECT platform.ledger_attest_approval($1,'northstar.ledger:capability.ledger_older_papers',$2,$3,$4,$5,$6,$7,$8,$9,$10,'UI')`,
      [
        grant,
        tenantId,
        environmentId,
        by,
        human,
        releaseId,
        fence,
        ACT,
        key,
        input,
      ],
    );
    const done = await press(by, key, at, async (client, policy) => {
      const { rows } = await client.query<{ done: Answer }>(
        `SELECT platform.open_item_adopt_agree($1,$2,$3,$4,$5,'UI',$6,$7) AS done`,
        [grant, releaseId, fence, ACT, key, policy, input],
      );
      return rows[0]!.done;
    });
    assert.ok(done.yes);
    return done.yes;
  };
  /** One group of a yes; `then` runs behind it, before the commit. */
  const enter = async (
    at: string,
    yes: string,
    group: number | readonly number[] = 1,
    {
      by = manager,
      then,
    }: { by?: string; then?: (client: PoolClient) => Promise<void> } = {},
  ) => {
    const [key, fence] = [randomUUID(), await fenceNow()];
    return press(by, key, at, async (client, policy) => {
      const { rows } = await client.query<{ done: Answer }>(
        `SELECT platform.open_item_adopt_groups($1,$2::integer[],$3,$4,$5,$6,'UI',$7) AS done`,
        [yes, [group].flat(), releaseId, fence, ACT, key, policy],
      );
      await then?.(client);
      return rows[0]!.done;
    });
  };
  /** A yes for one group, and the group. */
  const bring = async (at: string, group: readonly Paper[]) =>
    enter(at, await agree(at, [group]));

  /** A person of this company alone, with these rights. */
  const person = async (
    at: string,
    rights: readonly (readonly [permission: string, resource: string])[],
  ) => {
    const [principal, role] = [randomUUID(), randomUUID()];
    const scope = [tenantId, environmentId];
    await pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [...scope, role, `older-${role.slice(0, 8)}`],
    );
    for (const right of rights)
      await pool.query(
        'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
        [...scope, role, ...right],
      );
    await pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [...scope, principal, role, at],
    );
    return principal;
  };

  return {
    ...books,
    manager,
    runtimePool: runtime,
    issuerPool: issuer,
    actors,
    company,
    paper,
    use,
    voidIt,
    copies,
    ends,
    begin,
    tie,
    stands,
    entriesOf,
    read,
    accountsFor,
    agree,
    enter,
    bring,
    person,
    one,
    revision,
    today,
  };
}

interface Answer {
  readonly invocationId: string;
  readonly policyVersion: string;
  readonly revision: number;
  readonly yes?: string;
  readonly papers?: number;
  readonly changes: readonly { readonly fact: string; readonly new: string }[];
}
export const BOOKS_RIGHT = [
  'northstar.ledger:permission.books_configure',
  'northstar.ledger:capability.books',
] as const;
export const issueRight = (type: string) =>
  [`${NS}:permission.${type}_action_issue`, `${NS}:entity.${type}`] as const;
