import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withJobMonths } from './job-months-world.js';
import { UNIT, UNIT_LINK } from './ledger-cost-object-fixture.js';
import {
  applicationFromFixture,
  CREDIT,
  CREDIT_LINES,
  NOTE,
  NOTE_LINES,
  openItemAuthored,
} from './open-item-fixture.js';

/**
 * SHOP-RESULT-1A: the papers of job-months-world, with a list of shops and the
 * owner's “Result by...” over them. A shop is only an example: the same kind
 * serves a department of an office or the depot of a hire firm.
 */
const NS = 'northstar.app:';
export const SHOP = `${NS}entity.custom_shop`;
export const JOURNAL = `${NS}entity.bookkeeping_draft`;
export const POST_JOURNAL = `${NS}operation.bookkeeping_draft_post`;
const link = (name: string) => `${NS}relation.custom_${name}`;
export const DEPARTMENT = `${NS}entity.custom_department`;
export const BILL_DEPARTMENT = link('fee_note_department');
/** The links a paper gives its shop by. */
export const BILL_SHOP = link('fee_note_shop');
export const LINE_SHOP = link('fee_note_lines_shop');
export const CREDIT_SHOP = link('credit_note_shop');
export const CREDITED = link('credit_note_invoice');
export const CREDITED_LINE = link('credit_note_lines_invoice_line');
export const JOURNAL_SHOP = link('bookkeeping_draft_shop');
export const JOURNAL_LINE_SHOP = link('bookkeeping_draft_line_shop');

/**
 * `bill`: bills that can run over months; `months`: invoices that can, with a
 * credit note that names one; `lines`: plain invoices with a credit note that
 * takes back their lines. `plain` leaves the kind out: nothing else differs.
 */
export type Papers = 'bill' | 'months' | 'lines';

export function markedDesign(papers: Papers, plain = false) {
  const made = openItemAuthored({
    posting: true,
    ...(papers === 'bill'
      ? { payable: true, spreadCosts: 'prepaid_expense' as const }
      : papers === 'months'
        ? { recognition: 'periods' as const }
        : {}),
    extraPatches: [
      {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'declareJournalCostObject',
        entityId: UNIT,
        scope: 'line',
        relationId: UNIT_LINK,
        operationId: POST_JOURNAL,
      },
      { kind: 'addLink', entity: NOTE_LINES, label: 'Unit', target: UNIT },
      {
        kind: 'addRecordType',
        label: 'Shop',
        companyOwnership: 'entityOwned',
        fields: [
          { type: 'text', label: 'Name' },
          { type: 'text', label: 'Address' },
        ],
      },
      { kind: 'addLink', entity: NOTE, label: 'Shop', target: SHOP },
      { kind: 'addLink', entity: NOTE_LINES, label: 'Shop', target: SHOP },
      { kind: 'addLink', entity: CREDIT, label: 'Shop', target: SHOP },
      // A list every company shares, for a second kind on the bills.
      ...(papers === 'bill'
        ? [
            {
              kind: 'addRecordType',
              label: 'Department',
              companyOwnership: 'tenantShared',
              fields: [{ type: 'text', label: 'Name' }],
            },
            {
              kind: 'addLink',
              entity: NOTE,
              label: 'Department',
              target: DEPARTMENT,
            },
          ]
        : []),
      ...(papers === 'lines'
        ? [
            {
              kind: 'addLink',
              entity: CREDIT,
              label: 'Invoice',
              target: NOTE,
              required: true,
            },
            {
              kind: 'addLink',
              entity: CREDIT_LINES,
              label: 'Invoice line',
              target: NOTE_LINES,
              required: true,
            },
          ]
        : []),
    ],
  });
  const { authored } = made;
  for (const rule of authored.openItemPostings as {
    openItemEntityId: string;
    counterRole: { allowedRoleIds: string[]; costObjectLink?: string };
  }[]) {
    if (rule.openItemEntityId !== NOTE) continue;
    if (papers === 'lines')
      // A credit takes back lines of the one account they went to.
      Object.assign(rule, {
        counterRole: {
          defaultRoleId: 'northstar.ledger:role.revenue',
          allowedRoleIds: ['northstar.ledger:role.revenue'],
        },
      });
    else rule.counterRole.costObjectLink = link('fee_note_lines_unit');
    if (papers === 'bill')
      rule.counterRole.allowedRoleIds = [
        ...rule.counterRole.allowedRoleIds,
        'northstar.ledger:role.fixed_asset',
      ];
  }
  if (papers === 'lines')
    (authored.openItems as { entityId: string }[]).find(
      (item) => item.entityId === CREDIT,
    )!['credits' as never] = {
      invoiceRelationId: CREDITED,
      lineRelationId: CREDITED_LINE,
    } as never;
  if (plain) return made;
  const applied = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse({
      kind: 'declareResultMark',
      entity: SHOP,
      name: 'Shop',
      sources: [
        BILL_SHOP,
        LINE_SHOP,
        // A credit of invoice lines follows its invoice and has no link.
        ...(papers === 'lines' ? [] : [CREDIT_SHOP]),
        JOURNAL,
      ],
    }),
    ...(papers === 'bill'
      ? [
          CustomizationPatchSchema.parse({
            kind: 'declareResultMark',
            entity: DEPARTMENT,
            name: 'Department',
            sources: [BILL_DEPARTMENT],
          }),
        ]
      : []),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return { authored: applied.authored, bindings: made.bindings };
}

type World = Parameters<Parameters<typeof withJobMonths>[2]>[0];
export type MarksWorld = World & Awaited<ReturnType<typeof marks>>;

export async function withResultMarks(
  tenantSlug: string,
  papers: Papers,
  body: (world: MarksWorld) => Promise<void>,
  plain = false,
  options?: Parameters<typeof withJobMonths>[5],
) {
  await withJobMonths(
    tenantSlug,
    papers === 'bill' ? 'bill' : 'invoice',
    async (world) => body({ ...world, ...(await marks(world)) }),
    undefined,
    applicationFromFixture(markedDesign(papers, plain) as never),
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
