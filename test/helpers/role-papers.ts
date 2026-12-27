/**
 * ROLE-PDF-1: what its database tests share. A hire with its lines and client
 * and a job with its lines, each with a paper, and one person who holds one
 * role with ticks in one company. The names and amounts are test data only.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import type pg from 'pg';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import {
  documentDeadline,
  DocumentRequestError,
} from '../../packages/runtime/src/document-gateway.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, type AgentWorld } from '../agent/agent-world.js';
import { documentPdfText } from './document-pdf-text.js';

export const NS = 'northstar.app:';
export const entity = (local: string) => `${NS}entity.custom_${local}`;
export const field = (local: string) => `${NS}field.custom_${local}`;
export const relation = (local: string) => `${NS}relation.custom_${local}`;
const text = (label: string, required = false) => ({
  label,
  type: 'text',
  required,
});
const number = (label: string) => ({
  label,
  type: 'decimal',
  scale: 2,
  required: false,
});
const type = (label: string, fields: readonly object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const link = (from: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target,
  required: false,
});
export const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
export const HIRE = ['custom_hire', 'custom_hire_lines', 'custom_client'];
export const JOB = ['custom_job', 'custom_job_lines'];

export const PAPER_TYPES = [
  type('Client', [text('Name', true), text('Address')]),
  type('Hire', [text('Name', true), number('Price'), text('Note')]),
  link('hire', 'Client', entity('client')),
  {
    kind: 'addLineTable',
    entity: entity('hire'),
    label: 'Lines',
    fields: [text('What', true), number('Rate')],
  },
  type('Job', [text('Name', true), text('Finding')]),
  link('job', 'Technician', `${NS}entity.party`),
  link('job', 'Hire', entity('hire')),
  {
    kind: 'addLineTable',
    entity: entity('job'),
    label: 'Lines',
    fields: [text('Done', true)],
  },
];

export const QUOTE = {
  label: 'Quote',
  documentKind: 'quote',
  identityField: field('hire_name'),
  fields: [
    field('hire_name'),
    field('hire_price'),
    `${relation('hire_client')}>${field('client_name')}`,
  ],
  table: {
    relation: relation('hire_lines_parent'),
    label: 'What you hire',
    columns: [field('hire_lines_what'), field('hire_lines_rate')],
  },
  format: { currency: 'CAD' },
};

export const SHEET = {
  label: 'Job sheet',
  documentKind: 'workOrder',
  identityField: field('job_name'),
  fields: [field('job_name'), field('job_finding')],
  table: {
    relation: relation('job_lines_parent'),
    label: 'Work',
    columns: [field('job_lines_done')],
  },
  format: { currency: 'CAD' },
};
/** One paper of `of`, drafted over what the design offers. */
export const paperOf = (
  targets: Parameters<typeof draftDocumentTemplate>[0],
  of: string,
  templateEdit: object,
  template?: string,
) =>
  draftDocumentTemplate(targets, {
    kind: 'addDocumentTemplateRevision',
    entity: entity(of),
    templateEdit: { ...templateEdit, ...(template && { template }) },
  } as never) as unknown as { templateId: string };

/** A role that sees its own jobs only, as a company writes it. */
export const TECHNICIAN = [
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'technician',
      label: 'Technician',
      applicationPermissions: JOB.map((one) => `${NS}permission.${one}_read`),
      choices: ['makePapers'],
    },
  },
  {
    kind: 'declareRoleReads',
    roleKey: 'technician',
    entity: entity('job'),
    hiddenFields: [],
    ownBy: relation('job_technician'),
  },
];
export const NOT_SEEN =
  'This paper shows something you may not see, so it does not open for you.';
export const GONE = 'This attachment or record is unavailable.';

export interface PaperFile {
  readonly linkId: string;
  readonly versionId: string;
}

export async function rolePapers({
  pool,
  runtime,
  world,
}: {
  readonly pool: pg.Pool;
  readonly runtime: ComposedApplicationRuntime;
  readonly world: AgentWorld;
}) {
  const { tenantId, environmentId } = runtime.identity;
  const documents = runtime.documents!;
  const as = <T>(
    work: (view: RequestRuntimeView) => Promise<T>,
    actor = 'buyer',
  ) =>
    runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      work,
    );
  const person = await as((view) => Promise.resolve(view.principalId));

  let live: Record<string, unknown> = {};
  const design = async () => {
    live = (
      await pool.query<{ app: Record<string, unknown> }>(
        'SELECT platform.document_app($1,$2) AS app',
        [tenantId, environmentId],
      )
    ).rows[0]!.app;
  };
  await design();
  const boundary = [
    ['semantic-query-boundary', 'gateway.semantic-query'],
    ['semantic-operation-boundary', 'gateway.semantic-operation'],
    ['legal-entity-read-scope', 'scope.legal-entity'],
  ].map(([permission, resource]) => [
    `northstar.runtime:permission.${permission}`,
    `northstar.runtime:${resource}`,
  ]);
  /** The person holds one role, in `at`, with these reads and ticks. */
  const hold = async (
    reads: readonly string[],
    choices: readonly RoleChoice[],
    {
      at = COMPANY as string | null,
      alone = true,
      key = 'clerk',
      /** Other permissions of the application, beside the reads. */
      may = [] as readonly string[],
    } = {},
  ) => {
    if (alone)
      await pool.query(
        `UPDATE platform.current_policy_memberships SET revoked_at = now()
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
        [tenantId, environmentId, person],
      );
    const role = randomUUID();
    await pool.query(
      'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)',
      [tenantId, environmentId, role, `staff-business:${key}:${role}`],
    );
    const permissions = [
      ...reads.map((one) => `${NS}permission.${one}_read`),
      ...may,
    ];
    const brought = roleChoiceGrants(live, {
      applicationPermissions: permissions,
      choices,
    });
    // The database works out the same rights from the same ticks.
    assert.deepEqual(
      (
        await pool.query<{ grants: unknown }>(
          'SELECT north_star_internal.staff_choice_grants($1::jsonb, $2::jsonb) AS grants',
          [
            JSON.stringify(live),
            JSON.stringify({
              applicationPermissions: permissions,
              choices,
            }),
          ],
        )
      ).rows[0]!.grants,
      brought,
    );
    const pairs = [
      ...boundary,
      ...(
        live.permissions as {
          permissionId: string;
          resource: { targetId: string };
        }[]
      )
        .filter((one) => permissions.includes(one.permissionId))
        .map((one) => [one.permissionId, one.resource.targetId]),
      ...brought,
    ];
    for (const [permission, resource] of pairs)
      await pool.query(
        'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)',
        [tenantId, environmentId, role, permission, resource],
      );
    await pool.query(
      `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
      [tenantId, environmentId, person, role, at],
    );
    return role;
  };
  const at = (of: string, recordId: string, companyId: string = COMPANY) => ({
    surfaceId: `${NS}surface.custom_${of}_detail`,
    recordId,
    companyId,
  });
  type At = ReturnType<typeof at>;
  const make = (
    target: At,
    { templateId }: { templateId: string },
    actor = 'buyer',
    without: string | null = null,
  ) => {
    const limit = documentDeadline();
    return as(
      (view) =>
        documents.generate!(
          view,
          target,
          templateId,
          randomUUID(),
          limit.signal,
          limit,
          without,
        ),
      actor,
    );
  };
  const open = async (target: At, file: PaperFile, actor = 'buyer') => {
    let body = Buffer.alloc(0);
    await as(
      (view) =>
        documents.read(
          view,
          target,
          file.linkId,
          file.versionId,
          (_, bytes) => {
            body = Buffer.from(bytes);
          },
        ),
      actor,
    );
    return documentPdfText(body);
  };
  const files = async (target: At, actor = 'buyer') =>
    (await as((view) => documents.list(view, target), actor)).map(
      ({ versionId }) => versionId,
    );
  const add = (target: At, actor = 'buyer') => {
    const limit = documentDeadline();
    return as(
      (view) =>
        documents.upload(
          view,
          target,
          {
            retryKey: randomUUID(),
            fieldId: null,
            categoryId: null,
            fileName: 'photo.png',
            contentType: 'image/png',
          },
          () => Promise.resolve(PIXEL),
          limit.signal,
          limit,
        ),
      actor,
    );
  };
  const refused = async (
    work: Promise<unknown>,
    status: number,
    message: string,
  ) => {
    await assert.rejects(work, (error: unknown) => {
      assert.ok(error instanceof DocumentRequestError, String(error));
      assert.deepEqual([error.status, error.message], [status, message]);
      return true;
    });
  };
  const papers = async () =>
    Number(
      (
        await pool.query<{ n: string }>(
          'SELECT count(*) AS n FROM platform.document_versions',
        )
      ).rows[0]!.n,
    );
  const inOrder = (paperText: string, words: readonly string[]) => {
    let from = 0;
    for (const word of words) {
      const found = paperText.indexOf(word, from);
      assert.ok(found >= 0, `${word} in:\n${paperText}`);
      from = found + word.length;
    }
  };
  /** All that the quote of the hire prints; the two lines in either order. */
  const whole = (paperText: string) => {
    inOrder(paperText, ['Hire 7', '451.25', 'Maple Farm', 'What you hire']);
    inOrder(paperText, ['What you hire', 'Digger', '120.75']);
    inOrder(paperText, ['What you hire', 'Trailer', '35.25']);
  };
  const farm = async () => {
    const farm = (
      await world.create('custom_client', {
        name: 'Maple Farm',
        address: '12 Hill Road',
      })
    ).recordId;
    const hire = (
      await world.create(
        'custom_hire',
        { name: 'Hire 7', price: '451.25' },
        { client: farm },
      )
    ).recordId;
    for (const [n, what, rate] of [
      ['1', 'Digger', '120.75'],
      ['2', 'Trailer', '35.25'],
    ] as const)
      await world.create(
        'custom_hire_lines',
        { line_number: n, what, rate },
        { parent: hire },
      );
    return at('hire', hire);
  };
  /** Somebody a job may name; `own`: the person who signs in. */
  const party = async (name: string, own = false) => {
    const recordId = randomUUID();
    const done = await world.invoke('party_create', {
      recordId,
      values: {
        [`${NS}field.party_name`]: name,
        [`${NS}field.party_number`]: `P-${name.split(' ')[0]!}`,
        [`${NS}field.party_contact_summary`]: 'In person',
      },
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    const worker = await world.invoke('party_role_create', {
      recordId: randomUUID(),
      values: {
        [`${NS}field.party_role_kind`]: `${NS}option.worker`,
        [`${NS}field.party_role_status`]: `${NS}option.active`,
      },
      relations: { [`${NS}relation.party_role_party`]: recordId },
    });
    assert.equal(worker.outcome, 'succeeded', JSON.stringify(worker));
    if (own) {
      await pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,$4,'Sam Own','attended','active') ON CONFLICT DO NOTHING`,
        [tenantId, environmentId, person, randomBytes(32)],
      );
      await pool.query(
        `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
             VALUES($1,$2,$3,$4,$5,$3)`,
        [tenantId, environmentId, person, `${NS}entity.party`, recordId],
      );
    }
    return recordId;
  };
  return {
    add,
    as,
    at,
    design,
    documents,
    environmentId,
    farm,
    files,
    hold,
    inOrder,
    make,
    open,
    papers,
    party,
    person,
    refused,
    tenantId,
    whole,
  };
}
