/**
 * TIME-RULES-1: the company of time-billing-world.ts on the application of
 * time-rules-fixture.ts, its clocks in Denver, and its pages over HTTP: a Task
 * of a record, a button of an engine, the top bar.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { engineForm, placedButton } from './engine-press.js';
import { timeBillingWorld } from './time-billing-world.js';
import { headers, SCOPE, type Person } from './time-clock-world.js';
import { FIRING, PHOTO, rulesRelease } from './time-rules-fixture.js';

export const plain = (html: string) =>
  (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replace(/\s+/gu, ' ');

export async function rulesWorld(name: string) {
  const s = await timeBillingWorld(name, rulesRelease());
  const { w } = s;
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    // A link is append-only, so the test turns its guard off once.
    await client.query("SET LOCAL session_replication_role='replica'");
    await client.query(
      "UPDATE platform.staff_record_links SET linked_at='2024-01-01T00:00:00Z' WHERE tenant_id=$1 AND unlinked_at IS NULL",
      [w.tenant],
    );
    for (const company of [COMPANY, w.companyB]) {
      const calendar = randomUUID();
      await client.query(
        'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)',
        [calendar, w.tenant, w.environment, company],
      );
      await client.query(
        "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES($1,$2,1,'2000-01-01T00:00:00Z','America/Denver','00:00')",
        [w.tenant, calendar],
      );
    }
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  const { runtime } = w.world;
  const server = createSurfaceRuntimeServer(runtime.entry, {
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
    queryGateway: runtime.queryGateway,
    timeClock: runtime.timeClock as never,
    stepButtons: runtime.stepButtons,
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const send = async (
    who: Person,
    path: string,
    form?: Record<string, string>,
    cookie = '',
  ) => {
    const own = headers(who.actor).headers;
    const response = await fetch(new URL(path, base), {
      redirect: 'manual',
      headers: {
        cookie: [own.cookie, cookie].filter(Boolean).join('; '),
        ...(form && {
          origin: base,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/x-www-form-urlencoded',
        }),
      },
      ...(form && { method: 'POST', body: new URLSearchParams(form) }),
    });
    const html = await response.text();
    return {
      status: response.status,
      html,
      text: plain(html),
      /** The top bar too. */
      whole: plain(html.replaceAll(/<\/?main[^>]*>/gu, ' ')),
      cookie: response.headers.get('set-cookie'),
    };
  };
  const recordPath = (
    type: string,
    recordId: string,
    company: string = COMPANY,
  ) =>
    `/?${new URLSearchParams({
      surface: `${NS}:surface.${type}_detail`,
      record: recordId,
      [SCOPE(type)]: company,
    }).toString()}`;
  const listPath = (type: string, company: string = COMPANY) =>
    `/?${new URLSearchParams({
      surface: `${NS}:surface.${type}_list`,
      [`${NS}:parameter.${type}_list_legal_entity_scope`]: company,
    }).toString()}`;

  /** A Task of a record's page, from the button to the yes. */
  const task = async (
    who: Person,
    type: string,
    recordId: string,
    act: string,
    typed: Record<string, string> = {},
    company: string = COMPANY,
  ) => {
    const path = recordPath(type, recordId, company);
    const action = { compositionAction: `${NS}:action.${type}_${act}` };
    const opened = await send(who, path, action);
    const token = /name="taskToken" value="([^"]+)"/u.exec(opened.html)?.[1];
    if (!token) return opened;
    const asked = {
      ...action,
      taskToken: token,
      taskStage: 'prepare',
      ...Object.fromEntries(
        Object.entries(typed).map(([name, value]) => [
          `${NS}:input.${type}_${act}_${name}`,
          value,
        ]),
      ),
    };
    const prepared = await send(who, path, asked);
    const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
      prepared.html,
    )?.[1];
    if (!preparedId) return prepared;
    return send(who, path, {
      ...action,
      taskToken:
        /name="taskToken" value="([^"]+)"/u.exec(prepared.html)?.[1] ?? token,
      taskStage: 'confirm',
      preparedId,
    });
  };

  /** An engine's button: the form, what follows, and the yes to it. */
  const button = async (
    who: Person,
    act: StepEngineKind,
    type: string,
    on: { readonly record: string; readonly entry: string } | 'list',
    typed: Record<string, string>,
    company: string = COMPANY,
  ) => {
    const path =
      on === 'list'
        ? listPath(type, company)
        : recordPath(type, on.record, company);
    const form = {
      stepButton: placedButton(act, type, on === 'list' ? 'list' : 'detail'),
      ...(on !== 'list' && { stepRow: on.entry }),
    };
    const asked = await send(who, path, form);
    const review = await send(who, path, {
      ...form,
      stepStage: 'review',
      ...Object.fromEntries(
        Object.entries(typed).map(([id, value]) => [`ask:${id}`, value]),
      ),
    });
    const fields = engineForm(review.html, 'review');
    return {
      asked,
      review,
      yes: (more: Record<string, string> = {}) =>
        send(who, path, { ...fields, ...more }),
    };
  };

  return {
    ...s,
    send,
    task,
    button,
    recordPath,
    listPath,
    page: (
      who: Person,
      type: string,
      recordId: string,
      company: string = COMPANY,
    ) => send(who, recordPath(type, recordId, company)),
    /** One picture on the record, as its upload leaves it. */
    async picture(who: Person, recordId: string, at?: string) {
      const bytes = Buffer.from(`picture ${randomUUID()}`);
      const digest = createHash('sha256').update(bytes).digest('hex');
      const scope = COMPANY;
      await w.admin.query(
        "INSERT INTO platform.document_blobs(tenant_id,environment_id,owner_scope,digest,content_type,bytes) VALUES($1,$2,$3,$4,'image/png',$5)",
        [w.tenant, w.environment, scope, digest, bytes],
      );
      await w.admin.query(
        `INSERT INTO platform.document_versions(tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,digest,entity_id,record_id,
             record_revision,field_id,file_name,actor_id,release_id,scan_policy_version,created_at)
           SELECT $1,$2,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$3,$4,$5,$6,1,$7,'kiln.png',$8,p.release_id,'test',coalesce($9::timestamptz,clock_timestamp())
             FROM platform.active_release_pointers p WHERE p.tenant_id=$1`,
        [
          w.tenant,
          w.environment,
          scope,
          digest,
          `${NS}:entity.${FIRING}`,
          recordId,
          PHOTO,
          who.principal,
          at ?? null,
        ],
      );
    },
    /** The key of this person's roles, as a published role has one; null: as
     * the demo gave them. */
    role: (who: Person, key: string | null) =>
      w.admin.query(
        `UPDATE platform.current_policy_roles r
            SET role_key = CASE WHEN $4::text IS NULL THEN 'demo-' || r.role_id::text
                                ELSE 'staff-business:' || $4 || ':' || r.role_id::text END
           FROM platform.current_policy_memberships m
          WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
            AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`,
        [w.tenant, w.environment, who.principal, key],
      ),
    /** What stands of a record's time now, in whole seconds. */
    seconds: async (type: string, recordId: string) =>
      (await w.entries('manager', type, recordId)).map((one) => one.seconds),
    async one(type: string, recordId: string) {
      const rows = await w.entries('manager', type, recordId);
      assert.equal(rows.length, 1, JSON.stringify(rows));
      return rows[0]!;
    },
    async labour(type: string, recordId: string, who: Person = w.ana) {
      const reader = await w.admin.connect();
      try {
        await reader.query('BEGIN');
        for (const [key, value] of [
          ['tenant_id', w.tenant],
          ['environment_id', w.environment],
          ['principal_id', who.principal],
        ])
          await reader.query('SELECT set_config($1,$2,true)', [
            `north_star.${key!}`,
            value,
          ]);
        const { rows } = await reader.query<{
          cost: { status: string; totals?: unknown };
        }>(
          `SELECT north_star_internal.labour_cost_for_record(p.release_id,$1,$2,$3) AS cost
             FROM platform.active_release_pointers p WHERE p.tenant_id=$4`,
          [`${NS}:entity.${type}`, recordId, COMPANY, w.tenant],
        );
        return rows[0]!.cost;
      } finally {
        await reader.query('ROLLBACK');
        reader.release();
      }
    },
    /** Whether a merge finds time of the record that is still to bill. */
    async stillDue(type: string, recordId: string, invoice: string) {
      const reader = await w.admin.connect();
      try {
        await reader.query('BEGIN');
        for (const [key, value] of [
          ['tenant_id', w.tenant],
          ['environment_id', w.environment],
        ])
          await reader.query('SELECT set_config($1,$2,true)', [
            `north_star.${key!}`,
            value,
          ]);
        const { rows } = await reader.query<{ due: boolean }>(
          `SELECT north_star_internal.time_still_due($1,$2,s.counterparty_id,s.currency,NULL) AS due
             FROM platform.open_item_supplied_lines s
            WHERE s.issued_at IS NOT NULL AND s.sources @> jsonb_build_array(jsonb_build_object('recordId',$2::text)) LIMIT 1`,
          [`${NS}:entity.${type}`, recordId],
        );
        assert.equal(rows.length, 1, `no issued line of ${invoice}`);
        return rows[0]!.due;
      } finally {
        await reader.query('ROLLBACK');
        reader.release();
      }
    },
    async stop() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
export type RulesWorld = Awaited<ReturnType<typeof rulesWorld>>;
