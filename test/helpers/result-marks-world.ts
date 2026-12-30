import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withJobMonths } from './job-months-world.js';
import { applicationFromFixture } from './open-item-fixture.js';
import {
  BILL_SHOP,
  markedDesign,
  NS,
  type Papers,
  POST_JOURNAL,
  SHOP,
  resultByShop,
} from './result-marks-design.js';

export * from './result-marks-design.js';

type World = Parameters<Parameters<typeof withJobMonths>[2]>[0];
export type MarksWorld = World &
  Awaited<ReturnType<typeof marks>> & {
    /** What it was started with, for a test that changes it in Customize. */
    readonly compiled?: ReturnType<typeof applicationFromFixture>;
    readonly authored?: Record<string, unknown>;
  };

export async function withResultMarks(
  tenantSlug: string,
  papers: Papers,
  body: (world: MarksWorld) => Promise<void>,
  plain = false,
  options?: Parameters<typeof withJobMonths>[5],
  /** ONE-SHOP-ROLE-1: what the owner adds to the design. */
  added = (authored: Record<string, unknown>) => authored,
  counterparty?: string,
) {
  const { authored: marked, bindings } = markedDesign(
    papers,
    plain,
    counterparty,
  );
  const authored = added(marked as Record<string, unknown>);
  const compiled = applicationFromFixture({
    authored,
    // What was added has rights of its own.
    bindings: [
      ...new Map(
        [
          ...customPermissionBindings(authored as never),
          ...(bindings as { permissionId: string }[]),
        ].map((one) => [one.permissionId, one]),
      ).values(),
    ],
  } as never);
  await withJobMonths(
    tenantSlug,
    papers === 'bill' ? 'bill' : 'invoice',
    async (world) =>
      body({ ...world, ...(await marks(world)), compiled, authored }),
    undefined,
    applicationFromFixture(withBindings(added(authored), bindings) as never),
    options,
  );
}

/** What was added brings rights of its own, each once. */
function withBindings(
  authored: Record<string, unknown>,
  bindings: readonly unknown[],
) {
  const known = new Set(bindings.map((one) => JSON.stringify(one)));
  return {
    authored,
    bindings: [
      ...bindings,
      ...customPermissionBindings(authored as never).filter(
        (one) => !known.has(JSON.stringify(one)),
      ),
    ],
  };
}

/** A company where “Result by: Shop” is no part of the design it began with:
 * the owner turns it on, takes it back and turns it on again in Customize. */
export async function withShopSwitched(
  tenantSlug: string,
  papers: Papers,
  body: (
    world: MarksWorld,
    shop: {
      readonly on: () => Promise<void>;
      readonly back: () => Promise<void>;
    },
  ) => Promise<void>,
  options?: Parameters<typeof withJobMonths>[5],
) {
  const compiled = applicationFromFixture(markedDesign(papers, true) as never);
  await withJobMonths(
    tenantSlug,
    papers === 'bill' ? 'bill' : 'invoice',
    async (world) => {
      const customize = await openCustomizeService({
        databaseUrl: world.databaseUrl,
        tenantSlug,
        compiledApplication: compiled,
      });
      const { service } = customize;
      try {
        await body(
          { ...world, ...(await marks(world)) },
          {
            on: async () => {
              const drafted = await service.draft(
                resultByShop(papers),
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              await service.approve(drafted.patchId);
              const live = await service.activate(drafted.patchId);
              assert.equal(live.status, 'activated', JSON.stringify(live));
            },
            back: async () => {
              const { status } = await service.rollback();
              assert.equal(status, 'rolledBack');
            },
          },
        );
      } finally {
        await customize.close();
      }
    },
    undefined,
    compiled,
    options,
  );
}

async function marks(w: World) {
  const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
  const [shops] = await w.trusted<{ tbl: string; col: string }>([
    [
      `SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col FROM platform.active_release_pointers p,
         jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
           'northstar.compiler:projection-family.storage-target')->'entities') s
        WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`,
      [...w.scope, SHOP],
    ],
  ]);
  const table = `north_star_module."${shops!.tbl}"`;
  const invoke = async (
    ...args: Parameters<typeof w.world.invoke>
  ): Promise<void> => {
    const result = await w.world.invoke(...args);
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  const shop = async (owner: string, name: string) => {
    const recordId = randomUUID();
    await invoke('custom_shop_create', {
      recordId,
      legalEntityId: owner,
      values: { [`${NS}field.custom_shop_name`]: name },
      relations: {},
    });
    return recordId;
  };
  /** A department belongs to no company: every company shares the list. */
  const department = async (name: string) => {
    const recordId = randomUUID();
    await invoke('custom_department_create', {
      recordId,
      values: { [`${NS}field.custom_department_name`]: name },
      relations: {},
    });
    return recordId;
  };
  /** Net debit in cents by shop; `-` is not marked. Income and cost only. */
  const byShop = async (
    owner: string,
    names: Readonly<Record<string, string>>,
  ) => {
    const { rows } = await w.pool.query<{ shop: string; net: string }>(
      `SELECT coalesce($4::jsonb->>(SELECT m->>'recordId' FROM jsonb_array_elements(s.members) m WHERE m->>'dimensionId'='shop'),'-') AS shop,
              sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id AND r.role_class IN ('income','expense')
         LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
           (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
        WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1`,
      [
        ...w.scope,
        owner,
        JSON.stringify(
          Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k])),
        ),
      ],
    );
    const found = Object.fromEntries(
      rows.filter((r) => r.net !== '0').map((r) => [r.shop, Number(r.net)]),
    );
    // After every step: all shops and what is not marked equal the books, as
    // the statement itself adds them up, and no balance line has a mark.
    const [books] = (
      await w.pool.query<{ net: string; stray: string }>(
        `SELECT coalesce(sum(b.debit_total-b.credit_total),0)::text AS net,
                (SELECT count(*) FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.dimension_set_id IS NOT NULL
                    AND r.role_class NOT IN ('income','expense'))::text AS stray
           FROM platform.ledger_balances b JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
           JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
          WHERE (b.tenant_id,b.environment_id,b.company_id)=($1,$2,$3)`,
        [...w.scope, owner],
      )
    ).rows;
    assert.equal(
      Object.values(found).reduce((sum, net) => sum + net, 0),
      Number(books!.net),
      'the shops and what is not marked are not the books',
    );
    assert.equal(books!.stray, '0', 'a balance line has a mark');
    return found;
  };
  const journal = async (
    owner: string,
    lines: readonly (readonly [
      account: string,
      side: 'debit' | 'credit',
      amount: string,
      links?: Readonly<Record<string, string>>,
    ])[],
    links: Readonly<Record<string, string>> = {},
    extra: Readonly<Record<string, string>> = {},
  ) => {
    const recordId = randomUUID();
    const field = (name: string) => `${NS}field.bookkeeping_draft_${name}`;
    await invoke('bookkeeping_draft_create', {
      recordId,
      legalEntityId: owner,
      values: {
        [field('kind')]: `${NS}option.bookkeeping_draft_kind_manual`,
        [field('currency')]: 'CAD',
        [field('date')]: '2025-03-01',
        [field('memo')]: 'By hand',
        ...Object.fromEntries(
          Object.entries(extra).map(([k, v]) => [field(k), v]),
        ),
      },
      relations: links,
    });
    for (const [at, [account, side, amount, own]] of lines.entries())
      await invoke('bookkeeping_draft_line_create', {
        recordId: randomUUID(),
        legalEntityId: owner,
        relations: {
          [`${NS}relation.bookkeeping_draft_line_draft`]: recordId,
          ...own,
        },
        values: {
          [field('line_number')]: String(at + 1),
          [field('line_account_code')]: account,
          [field('line_side')]:
            `${NS}option.bookkeeping_draft_line_side_${side}`,
          [field('line_amount')]: amount,
        },
      });
    await invoke('bookkeeping_draft_ready', {
      recordId,
      expectedRevision: 1,
    });
    return {
      recordId,
      review: () =>
        w.app.entry.run(MANAGER, (view) =>
          w.app.operationGateway
            .prepareIssueConfirmation(view, POST_JOURNAL, recordId, owner)
            .then(({ review }) => review),
        ),
      post: () =>
        w.app.entry.run(MANAGER, async (view) => {
          const { grant, review } =
            await w.app.operationGateway.prepareIssueConfirmation(
              view,
              POST_JOURNAL,
              recordId,
              owner,
            );
          const result = await w.app.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: POST_JOURNAL,
              input: review.input,
              idempotencyKey: randomUUID(),
              confirmationGrant: grant,
            },
            w.app.operationMediation.issueInvocation(view, 'UI'),
          );
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return review;
        }),
    };
  };
  const setShopArchived = (id: string, archived: boolean) =>
    w.pool.query(
      `UPDATE ${table} SET "${shops!.col}"=${archived ? 'now()' : 'NULL'} WHERE record_id=$1`,
      [id],
    );
  /** Another shop on an issued paper, past every page: a storage step. */
  const relink = async (record: string, to: string) => {
    const [paper] = await w.trusted<{ tbl: string; col: string }>([
      [
        `SELECT s->>'physicalTableName' AS tbl,r#>>'{relationColumn,physicalName}' AS col FROM platform.active_release_pointers p
           CROSS JOIN LATERAL north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') plan
           CROSS JOIN LATERAL jsonb_array_elements(plan->'relations') r
           JOIN LATERAL jsonb_array_elements(plan->'entities') s ON s->>'entityId'=r->>'sourceEntityId'
          WHERE (p.tenant_id,p.environment_id)=($1,$2) AND r->>'relationId'=$3`,
        [...w.scope, BILL_SHOP],
      ],
    ]);
    await w.pool.query(
      `UPDATE north_star_module."${paper!.tbl}" SET "${paper!.col}"=$2 WHERE record_id=$1`,
      [record, to],
    );
  };
  /** The same person without the right to read the list of shops. */
  const withoutShopRead = async <T>(work: () => Promise<T>): Promise<T> => {
    const { rows } = await w.pool.query<Record<string, unknown>>(
      'DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1 RETURNING *',
      [`${NS}permission.custom_shop_read`],
    );
    assert.ok(rows.length > 0, 'nobody could read shops to begin with');
    try {
      return await work();
    } finally {
      for (const row of rows) {
        const names = Object.keys(row);
        await w.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(${names.join(',')}) VALUES (${names.map((_, i) => `$${String(i + 1)}`).join(',')})`,
          Object.values(row),
        );
      }
    }
  };
  return {
    table,
    shop,
    department,
    byShop,
    journal,
    relink,
    setShopArchived,
    withoutShopRead,
  };
}
