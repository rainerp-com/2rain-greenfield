/**
 * PROVE-1: a company that was installed with nothing of its own and makes its
 * record types through the Customize service, one change drafted, approved and
 * made live after the other, and presses the operations its pages press. The
 * PDF scanner is the isolated demo one, so a paper can be made and read back.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';

import { chromium, type Browser, type Page } from '@playwright/test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { documentPdfText } from './document-pdf-text.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { N, field, relation, type Json } from './proof-names.js';

export * from './proof-names.js';
export { COMPANY };

export type Prove1World = Awaited<ReturnType<typeof open>>;
type Database = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];

async function open({ connection: c, pool }: Database, slug: string) {
  await pool.query(
    "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
  );
  const options = {
    databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
    tenantSlug: slug,
  };
  const app = await startComposedApplication({
    ...options,
    port: 0,
    documentDemoScanner: true,
  });
  const customize = await openCustomizeService(options);
  const world = worldOver(app.runtime, String(c.database));

  /** One change of the company: drafted, approved, made live. */
  const save = async (...changes: readonly Json[]) => {
    for (const change of changes) {
      const draft = await customize.service.draft(
        change as unknown as CustomizationPatch,
        'visualBuilder',
      );
      assert.ok(draft.status === 'drafted', JSON.stringify(draft));
      await customize.service.approve(draft.patchId);
      const live = await customize.service.activate(draft.patchId);
      assert.equal(live.status, 'activated', JSON.stringify(live));
    }
  };

  /** A record type's presses, in one company. */
  const inCompany = (company: string) => {
    const at =
      company === COMPANY
        ? world
        : worldOver(app.runtime, String(c.database), '', undefined, company);
    const shared = ['party', 'legal_entity'];
    const values = (type: string, given: Json) =>
      Object.fromEntries(
        Object.entries(given).map(([k, v]) => [field(`${type}_${k}`), v]),
      );
    const create = async (
      type: string,
      given: Json,
      links: Record<string, string> = {},
    ) => {
      const recordId = randomUUID();
      const done = await at.invoke(`${type}_create`, {
        recordId,
        ...(!shared.includes(type) && { legalEntityId: company }),
        values: values(type, given),
        relations: Object.fromEntries(
          Object.entries(links).map(([k, v]) => [relation(`${type}_${k}`), v]),
        ),
      } as never);
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return recordId;
    };
    const onRecord = async (type: string, recordId: string) => ({
      recordId,
      expectedRevision: (await at.read(type, recordId)).revision,
    });
    /** A press, or why it was refused. */
    const tried = async (operation: string, input: unknown) => {
      try {
        const done = await at.invoke(operation, input as never);
        return done.outcome === 'succeeded' ? 'done' : JSON.stringify(done);
      } catch (error) {
        const { code, message } = error as Error & { code?: string };
        return `${String(code ?? '')} ${message}`;
      }
    };
    const edit = async (type: string, recordId: string, given: Json) =>
      tried(`${type}_update`, {
        ...(await onRecord(type, recordId)),
        patch: values(type, given),
      });
    const act = async (type: string, recordId: string, action: string) =>
      tried(`${type}_action_${action}`, await onRecord(type, recordId));
    const rows = (type: string) => at.list(`${N}query.${type}_list`);
    const linesOf = (lines: string, parent: string) =>
      at.list(`${N}query.${lines}_list`, {
        parentScope: {
          recordId: parent,
          relationId: relation(`${lines}_parent`),
        },
      });
    /** A figure or field as the record's read gives it. */
    const shown = async (type: string, id: string, name: string) =>
      (await at.read(type, id)).values[field(`${type}_${name}`)];
    return {
      world: at,
      create,
      edit,
      act,
      onRecord,
      tried,
      rows,
      linesOf,
      shown,
    };
  };

  /** A second company of the same application. */
  const secondCompany = async () => {
    const id = randomUUID();
    const done = await world.invoke('legal_entity_create', {
      recordId: id,
      relations: {},
      values: {
        [`${N}field.legal_entity_name`]: 'Second company',
        [`${N}field.legal_entity_code`]: 'SECOND',
        [`${N}field.legal_entity_is_default`]: false,
        [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
      },
    } as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return { id, ...inCompany(id) };
  };

  const urlOf = (type: string, recordId: string, company: string = COMPANY) =>
    `${app.baseUrl}/?${new URLSearchParams({
      surface: `${N}surface.${type}_detail`,
      record: recordId,
      [`${N}parameter.${type}_get_legal_entity_scope`]: company,
    }).toString()}`;

  /** The texts of every paper made of a record, oldest first. */
  const papers = async (recordId: string) =>
    (
      await pool.query<{ bytes: Buffer }>(
        `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
          USING (tenant_id,environment_id,owner_scope,digest)
          WHERE v.record_id=$1 ORDER BY v.created_at`,
        [recordId],
      )
    ).rows.map(({ bytes }) => documentPdfText(bytes));

  /** "Generate PDF" as the page posts it, for a company that asks. */
  const generate = async (
    type: string,
    recordId: string,
    template: string,
    company: string = COMPANY,
  ) => {
    const url = new URL('/documents', app.baseUrl);
    url.search = new URLSearchParams({
      surface: `${N}surface.${type}_detail`,
      record: recordId,
      company,
      template,
      mode: 'generate',
      retryKey: randomUUID(),
    }).toString();
    const made = await fetch(url, {
      method: 'POST',
      headers: { origin: app.baseUrl },
    });
    return { status: made.status, body: await made.text() };
  };

  let browser: Browser | undefined;
  const faults: string[] = [];
  const page = async (): Promise<Page> => {
    const installed = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome']
      .filter((path) => existsSync(path))
      .at(0);
    browser ??= await chromium.launch(
      installed ? { executablePath: installed } : {},
    );
    const opened = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    opened.on('pageerror', (error) => faults.push(error.message));
    opened.setDefaultTimeout(60_000);
    return opened;
  };

  return {
    app,
    pool,
    customize,
    save,
    ...inCompany(COMPANY),
    secondCompany,
    urlOf,
    papers,
    generate,
    page,
    faults,
    close: async () => {
      await browser?.close();
      await customize.close();
      await app.close();
    },
  };
}

export const withProve1World = (
  slug: string,
  run: (world: Prove1World) => Promise<void>,
) =>
  withEphemeralPostgres(
    slug,
    async (database) => {
      const world = await open(database, slug);
      try {
        await run(world);
      } finally {
        await world.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
