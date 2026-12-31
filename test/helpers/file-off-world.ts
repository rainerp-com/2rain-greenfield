/**
 * FILE-OFF-1: records of two trades with photos and an action that needs one,
 * invoices, the owner (Ana), and Ben, whose role holds only what a test gives it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  openItemLineSetDigest,
  roleChoiceGrants,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import {
  documentDeadline,
  DocumentRequestError,
  type DocumentTarget,
} from '../../packages/runtime/src/document-gateway.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import { openStockDifferences } from './count-books-world.js';
import {
  entity,
  invoiceTemplate,
  invoiceWordsTypes,
  TEMPLATE,
} from './invoice-words-fixture.js';
import { extraPatches, rulesOn } from './job-gaps-276-setup.js';
import { roleReadsRelease } from './role-reads-fixture.js';
import { roleReadsWorldOf } from './role-reads-world.js';

export const NS = 'northstar.app:';
export const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
/** A workshop and a haulier. */
export const TRADES = ['Repairs', 'Loads'] as const;
export type Trade = (typeof TRADES)[number];
export const localOf = (trade: Trade) => `custom_${trade.toLowerCase()}`;

/** The one place for photos of a record, by the IDs its design gave it. */
export const photosOf = ({ surfaceId }: DocumentTarget) =>
  documentFieldMembers(
    surfaceId.replace(':surface.', ':entity.').slice(0, -'_detail'.length),
    'Photos',
    { accepted: 'images' },
  ).at(-1) as unknown as { fieldId: string; categoryId: string };

const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });
let made: unknown;
const release = () =>
  (made ??= roleReadsRelease(
    ...TRADES.map((trade) => set(extraPatches(trade))),
    ...TRADES.map((trade) => rulesOn(trade)[2]),
    // Invoices with lines; what they post is proved elsewhere.
    set(
      invoiceWordsTypes().filter(
        ({ kind }) => kind !== 'declareOpenItemPosting',
      ),
    ),
    invoiceTemplate(),
  ));

export async function fileOffWorld(name: string) {
  const w = await roleReadsWorldOf(name, release());
  const pool = w.admin;
  const tenantId = w.tenant;
  const environmentId = w.environment;
  await pool.query(
    `ALTER DATABASE "${w.world.databaseName}" SET north_star.isolated_document_demo='on'`,
  );
  // A second process over the same release, which takes files.
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release(),
    documentDemoScanner: true,
    port: 0,
  });
  const openTakeOff = (opened = true) =>
    openStockDifferences(pool as never, opened, 'takeOffFiles');
  const documents = app.runtime.documents!;
  const runAs =
    (cookie: string) =>
    <T>(work: Parameters<typeof app.runtime.entry.run<T>>[1]) =>
      app.runtime.entry.run(
        { headers: { cookie: `northstar-demo-actor=${cookie}` } },
        work,
      );
  const personOf = async (cookie: string) => {
    const run = runAs(cookie);
    const id = await run((view) => Promise.resolve(view.principalId));
    const target = (at: DocumentTarget) => ({
      list: async () =>
        (await run((view) => documents.list(view, at)))
          .map(({ fileName }) => fileName)
          .sort(),
      files: () => run((view) => documents.list(view, at)),
      changes: () => run((view) => documents.fileChanges!(view, at)),
      add: (fileName: string, field = true) => {
        const limit = documentDeadline();
        const place = field ? photosOf(at) : null;
        return run((view) =>
          documents.upload(
            view,
            at,
            {
              retryKey: randomUUID(),
              fieldId: place?.fieldId ?? null,
              categoryId: place?.categoryId ?? null,
              fileName,
              contentType: 'image/png',
            },
            () => Promise.resolve(PIXEL),
            limit.signal,
            limit,
          ),
        );
      },
      open: async (file: { linkId: string; versionId: string }) => {
        let bytes = 0;
        await run((view) =>
          documents.read(view, at, file.linkId, file.versionId, (_, body) => {
            bytes = body.length;
          }),
        );
        return bytes;
      },
      off: (linkId: string, reason = 'wrong machine', seen = 0) =>
        run((view) =>
          documents.turnFile!(view, at, { linkId, off: true, reason, seen }),
        ),
      back: (linkId: string, seen = 1) =>
        run((view) =>
          documents.turnFile!(view, at, {
            linkId,
            off: false,
            reason: '',
            seen,
          }),
        ),
    });
    return { id, run, at: target };
  };
  const owner = await personOf(w.ana.actor);
  const ilse = await personOf(w.ben.actor);
  assert.notEqual(owner.id, ilse.id);
  const design = async () =>
    (
      await pool.query<{ app: Record<string, unknown> }>(
        'SELECT platform.document_app($1,$2) AS app',
        [tenantId, environmentId],
      )
    ).rows[0]!.app;
  /** Ilse holds one role, in `at`, that reads both trades and has these ticks. */
  const hold = async (
    choices: readonly RoleChoice[],
    at: string = COMPANY,
    alone = true,
  ) => {
    const live = await design();
    if (alone)
      await pool.query(
        `UPDATE platform.current_policy_memberships SET revoked_at = now()
          WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
        [tenantId, environmentId, ilse.id],
      );
    const role = randomUUID();
    await pool.query(
      'INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)',
      [tenantId, environmentId, role, `staff-business:files:${role}`],
    );
    const permissions = [
      ...TRADES.map((trade) => `${NS}permission.${localOf(trade)}_read`),
      // The pages of the demo sign-in ask for the companies of the person.
      `${NS}permission.legal_entity_read`,
    ];
    const pairs = [
      ...[
        ['semantic-query-boundary', 'gateway.semantic-query'],
        ['semantic-operation-boundary', 'gateway.semantic-operation'],
        ['legal-entity-read-scope', 'scope.legal-entity'],
      ].map(([permission, resource]) => [
        `northstar.runtime:permission.${permission}`,
        `northstar.runtime:${resource}`,
      ]),
      ...(
        live.permissions as {
          permissionId: string;
          resource: { targetId: string };
        }[]
      )
        .filter((one) => permissions.includes(one.permissionId))
        .map((one) => [one.permissionId, one.resource.targetId]),
      ...roleChoiceGrants(live, {
        applicationPermissions: permissions,
        choices,
      }),
    ];
    for (const [permission, resource] of pairs)
      await pool.query(
        'INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)',
        [tenantId, environmentId, role, permission, resource],
      );
    await pool.query(
      `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
      [tenantId, environmentId, ilse.id, role, at],
    );
  };
  const at = (local: string, recordId: string): DocumentTarget => ({
    surfaceId: `${NS}surface.${local}_detail`,
    recordId,
    companyId: COMPANY,
  });
  const record = async (trade: Trade, title = 'J-1') =>
    at(localOf(trade), await w.made(localOf(trade), { name: title }));
  /** The action that needs a photo; its words when it is refused. */
  const putInOrder = (trade: Trade, recordId: string) =>
    w.act(w.ana, localOf(trade), 'action_in_order', recordId).then(
      ({ outcome }) => outcome as string,
      (error: unknown) => (error as Error).message,
    );
  const stage = async (trade: Trade, recordId: string) =>
    (await w.get(w.ana, localOf(trade), recordId))!.values[
      `${NS}derived_state_field.machine.${localOf(trade)}`
    ];
  /** An invoice of one line, and the press that issues it. */
  const invoice = async () => {
    const client = randomUUID();
    const added = await w.invokeAs(w.ana, 'custom_client_create', {
      recordId: client,
      values: { [`${NS}field.custom_client_name`]: 'Ruben Oak' },
    });
    assert.equal(added.outcome, 'succeeded');
    const recordId = await w.made(
      'custom_invoice',
      { name: 'Repair', currency: 'CAD' },
      { client },
    );
    const line = await w.made(
      'custom_invoice_lines',
      { line_number: '1', item: 'Pump fitted', amount: '45' },
      { parent: recordId },
    );
    return {
      at: at('custom_invoice', recordId),
      issue: async () => {
        const done = await w.act(
          w.ana,
          'custom_invoice',
          'action_issue',
          recordId,
          {
            arguments: {
              total: '45',
              lineSetDigest: openItemLineSetDigest([
                { recordId: line, revision: 1 },
              ]),
            },
          },
        );
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return (
          await pool.query<{ number: string }>(
            'SELECT number FROM platform.open_item_issued_numbers WHERE record_id=$1',
            [recordId],
          )
        ).rows[0]!.number;
      },
    };
  };
  /** The PDF of an invoice, made here. */
  const paper = (target: DocumentTarget) =>
    owner.run((view) =>
      documents.generate!(
        view,
        target,
        TEMPLATE,
        randomUUID(),
        new AbortController().signal,
      ),
    );
  /** As a database session of this person, rolled back afterwards. */
  const session = async <T>(
    work: (client: pg.PoolClient) => Promise<T>,
    who = owner.id,
    tenant = tenantId,
  ) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)",
        [tenant, environmentId, who],
      );
      return await work(client);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  return {
    pool,
    tenantId,
    environmentId,
    app,
    openTakeOff,
    owner,
    ilse,
    hold,
    record,
    putInOrder,
    stage,
    invoice,
    paper,
    session,
    entityOf: (trade: Trade) => entity(trade.toLowerCase()),
    close: () => app.close(),
    databaseUrl: w.world.databaseUrl,
    /** The database too, before the test file ends. */
    closeDatabase: () => w.close(),
  };
}
export type FileOffWorld = Awaited<ReturnType<typeof fileOffWorld>>;
export { COMPANY };

/** Refused with this status and exactly these words. */
export const refusedWith = (
  work: Promise<unknown>,
  status: number,
  words: string | RegExp,
  message?: string,
) =>
  assert.rejects(
    work,
    (error: unknown) => {
      assert.ok(error instanceof DocumentRequestError, String(error));
      assert.equal(error.status, status, error.message);
      if (typeof words === 'string') assert.equal(error.message, words);
      else assert.match(error.message, words);
      return true;
    },
    message,
  );
