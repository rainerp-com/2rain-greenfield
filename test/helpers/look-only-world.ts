/**
 * LOOK-ONLY-1: a harbour with books, record types of its own, and a second
 * company beside it. Bea holds one role, "Looks at the books", in the first: the
 * grants are what the platform derives from the filled-in form, and nothing else.
 * Every name, type and amount is invented; whatever belongs to the second
 * company carries one word, so that it is found wherever it slips out.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  ROLE_CHOICES,
  type RoleChoice,
} from '../../packages/canonical-model/src/role-choices.js';
import {
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/shared-names.js';
import {
  BANK_LEFT_SOURCE,
  OWED_BESIDE_SOURCE,
  STOCK_BESIDE_SOURCE,
  UNPOSTED_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  composeStaffRole,
  fillReadyRole,
  type ReadyRole,
} from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { READY_ROLES } from '../../packages/domain/src/starters/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from './books-gaps-world.js';
import { labourCostChain } from './labour-cost-fixture.js';
import { ledgerFileWorld } from './ledger-file-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';
import { quoteEmail, quoteTypes } from './document-email-changes.js';
import { readyList } from './source-lists.js';
import { whoOwes } from './who-owes-fixture.js';

/** Stands in every record and name of the other company. */
export const THEIRS = 'Zanzibar';
export const OURS = 'Harbour';

const madeType = (label: string, fields: readonly object[] = []): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const entity = (local: string) => `${NS}:entity.custom_${local}`;

/** Papers that post, people they name, questions, every ready list, and an
 * offer to customers that is sent by email and is no part of the books. */
export function lookOnlyDesign(): readonly Json[] {
  const chain: Json[] = [
    supplierTypes(),
    madeType('Crewmate'),
    {
      kind: 'addLink',
      entity: entity('office_bill'),
      label: 'Asked for by',
      target: entity('crewmate'),
    },
    // What is asked about the books: a type of this company, read by its tick.
    madeType('Question on the books', [{ label: 'Answer', type: 'longText' }]),
    { kind: 'saveLogicBlock', block: whoOwes() },
    ...(quoteTypes() as Json[]),
    quoteEmail(),
    // An invoice to a customer, and hours of people with what an hour costs.
    {
      kind: 'changeSet',
      patches: openDocument(
        entity('sales_slip'),
        'Sales slip',
        `${NS}:entity.party`,
        'SS',
      ),
    },
  ];
  for (const source of [
    BANK_LEFT_SOURCE,
    UNPOSTED_SOURCE,
    OWED_BESIDE_SOURCE,
    STOCK_BESIDE_SOURCE,
  ])
    chain.push(readyList(source)(booksAuthored(chain)) as Json);
  chain.push(...(labourCostChain(booksAuthored(chain)) as unknown as Json[]));
  return chain;
}

/** A ready role as the form fills it in, with one more tick by hand. */
export function lookOnlyRole(authored: Json, id = 'looks-at-the-books') {
  const definition = normalizeApplicationPackage(authored);
  const held = new Set<string>(
    definition.permissions.map(({ permissionId }) => permissionId),
  );
  const ready = (READY_ROLES as readonly ReadyRole[]).find(
    (one) => one.id === id,
  );
  const filled = fillReadyRole(definition, ready!, {
    held,
    ticks: new Set<RoleChoice>(ROLE_CHOICES),
  });
  assert.ok(filled);
  const composed = composeStaffRole(definition, held, {
    ...filled,
    permissionIds: [
      ...filled.permissionIds,
      `${NS}:permission.custom_question_on_the_books_read`,
    ],
  });
  assert.ok(composed.status === 'proposed', JSON.stringify(composed));
  return { filled, role: composed.change.role };
}

export async function lookOnlyWorld(
  w: MonthlyBooksWorld,
  { role }: ReturnType<typeof lookOnlyRole>,
) {
  const g = booksGaps(w);
  const f = await ledgerFileWorld(w);
  const other = await f.company('ZNZ', `${THEIRS} Works`);
  const scope = [w.tenantId, w.environmentId];
  const reader = { headers: { cookie: 'northstar-demo-actor=buyer' } };
  const readerId = await w.app.runtime.entry.run(reader, (view) =>
    Promise.resolve(view.principalId),
  );
  /** Bea now holds the role, in one company, and nothing besides. */
  const giveRole = async (company: string, of: typeof role = role) => {
    await w.pool.query(
      'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL',
      [readerId],
    );
    const roleId = randomUUID();
    await w.pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [...scope, roleId, `${of.roleKey}-${roleId.slice(0, 8)}`],
    );
    await w.pool.query(
      `WITH app AS (SELECT platform.document_app($1,$2,release_id) AS d FROM platform.active_release_pointers
           WHERE (tenant_id,environment_id)=($1,$2))
       INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,pair->>0,pair->>1 FROM app,LATERAL (
         SELECT value AS pair FROM jsonb_array_elements(north_star_internal.staff_selected_grants(d,$4::jsonb->'applicationPermissions',false))
         UNION ALL SELECT value FROM jsonb_array_elements(north_star_internal.staff_choice_grants(d,$4::jsonb))) x`,
      [...scope, roleId, JSON.stringify(of)],
    );
    if (of.sharedNames)
      await w.pool.query(
        'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
        [
          ...scope,
          roleId,
          SHARED_NAMES_PERMISSION_ID,
          SHARED_NAMES_RESOURCE_ID,
        ],
      );
    await w.pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [...scope, readerId, roleId, company],
    );
    return roleId;
  };

  /** A journal posted as its page does it: a line may name a job here, so the
   * person first reads what is booked. */
  const postJournal = (recordId: string, company: string, actor = 'manager') =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      async (view) => {
        const operationId = `${NS}:operation.bookkeeping_draft_post`;
        const { operationGateway, operationMediation } = w.app.runtime;
        const { review, grant } =
          await operationGateway.prepareIssueConfirmation(
            view,
            operationId,
            recordId,
            company,
          );
        const { outcome } = await operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            idempotencyKey: randomUUID(),
            confirmationGrant: grant,
          },
          operationMediation.issueInvocation(view, 'UI'),
        );
        assert.equal(outcome, 'succeeded');
        return outcome as string;
      },
    );

  /** One record of a type in one company, by the act of that type. */
  const made = async (
    local: string,
    company: string,
    values: Json,
    relations: Json = {},
  ) => {
    const recordId = randomUUID();
    await g.done(`${local}_create`, {
      recordId,
      legalEntityId: company,
      relations,
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [
          `${NS}:field.${local}_${k}`,
          v,
        ]),
      ),
    });
    return recordId;
  };
  const day = firstOf(-1);
  const supplier = await w.supplier('Rope maker');
  const lineOf = async (type: string, link: string, parent: string) => {
    const t = w.table(type);
    const { rows } = await w.pool.query<{ id: string }>(
      `SELECT record_id AS id FROM ${t.name} WHERE ${t.column(link)} = $1 LIMIT 1`,
      [parent],
    );
    return rows[0]!.id;
  };
  /** The same kinds of records in each company, by type: a bill that is issued
   * and paid in part, a journal that is posted, a person and a question. */
  const records = async (company: string, word: string, amount: string) => {
    const crew = await made('custom_crewmate', company, {
      name: `${word} hand`,
    });
    const question = await made('custom_question_on_the_books', company, {
      name: `${word} question`,
    });
    const bill = await w.bill(supplier, `${word} paint`, amount, day, company);
    const payment = await made(
      'custom_office_payment',
      company,
      { name: `${word} pays`, currency: 'CAD', document_date: day, amount },
      { [`${NS}:relation.custom_office_payment_supplier`]: supplier },
    );
    await w.issue(
      'custom_office_payment',
      payment,
      w.accounts.get(`${company} 1010`)!,
      company,
    );
    const use = randomUUID();
    await g.done('custom_office_allocation_create', {
      recordId: payment,
      expectedRevision: 2,
      arguments: {
        lines: [{ applicationId: use, target: bill, amount: '10' }],
      },
    });
    const journal = await w.journal(
      day,
      `${word} dues`,
      [
        ['6000', 'D', amount],
        ['1010', 'C', amount],
      ],
      company,
    );
    await g.done('bookkeeping_draft_ready', {
      recordId: journal,
      expectedRevision: 1,
    });
    await postJournal(journal, company);
    const journalType = `${NS}:entity.bookkeeping_draft`;
    return new Map<string, string>([
      [entity('crewmate'), crew],
      [entity('question_on_the_books'), question],
      [entity('office_bill'), bill],
      [
        entity('office_bill_lines'),
        await lineOf(
          entity('office_bill_lines'),
          `${NS}:relation.custom_office_bill_lines_parent`,
          bill,
        ),
      ],
      [entity('office_payment'), payment],
      [entity('office_allocation'), use],
      [journalType, journal],
      [
        `${journalType}_line`,
        await lineOf(
          `${journalType}_line`,
          `${NS}:relation.bookkeeping_draft_line_draft`,
          journal,
        ),
      ],
      [`${NS}:entity.legal_entity`, company],
    ]);
  };
  const ours = await records(COMPANY, OURS, '31.25');
  const theirs = await records(other, THEIRS, '777.77');
  /** What is no part of the books: an offer to a customer, in each company. */
  const client = randomUUID();
  await g.done('custom_client_create', {
    recordId: client,
    values: { [`${NS}:field.custom_client_name`]: 'Lighthouse' },
    relations: {},
  });
  const offer = async (company: string, word: string) =>
    new Map([
      [
        entity('quote'),
        await made(
          'custom_quote',
          company,
          { name: `${word} offer` },
          { [`${NS}:relation.custom_quote_client`]: client },
        ),
      ],
    ]);
  const beside = {
    ours: await offer(COMPANY, OURS),
    theirs: await offer(other, THEIRS),
  };
  return {
    ...w,
    g,
    f,
    other,
    reader,
    readerId,
    giveRole,
    postJournal,
    made,
    supplier,
    ours,
    theirs,
    beside,
    day,
  };
}
export type LookOnlyWorld = Awaited<ReturnType<typeof lookOnlyWorld>>;
