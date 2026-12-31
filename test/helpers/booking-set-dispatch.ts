import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { surfaceHref } from '../../apps/web/src/component-registry.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { withBookingApplication } from './booking-release.js';
import { LINEAGE_INSTALL_VOLUME } from './postgres.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { dispatchRelease } from './dispatch-definition.js';
import { NS, readBase } from './resource-rows-fixture.js';

/**
 * X17-S4b1 (docs/design-notes/X17-S4.md §6): a release built only by
 * Customize members, served; the owner's record page drives the set Task as a
 * person does (Hold, review, approve), and later changes go through the
 * Customize service (draft, approve, activate, roll back).
 */
type Row = Record<string, unknown>;
type Values = Readonly<Record<string, string>>;
export const setDay = '2030-11-05';
const manager = { cookie: 'northstar-demo-actor=manager' };

export async function withSetDispatch(
  chain: readonly CustomizationPatch[],
  units: readonly (readonly [type: string, name: string, values?: Values])[],
  owners: readonly string[],
  run: (
    f: Awaited<ReturnType<typeof fixture>> & {
      /** The release it was installed with. */
      readonly envelope: ReturnType<typeof dispatchRelease>;
    },
  ) => Promise<void>,
) {
  const base = readBase();
  const applied = applyCustomizationPatches(base, chain);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied).slice(0, 400),
  );
  const authored = (applied as { authored: Row }).authored;
  authored.package = base.package;
  const envelope = dispatchRelease(authored);
  await withBookingApplication(
    envelope,
    async ({ app, databaseUrl }) => {
      const admin = new pg.Pool({ connectionString: databaseUrl });
      const opened = await openCustomizeService({
        databaseUrl,
        compiledApplication: envelope,
        tenantSlug: 'booking-serving',
      });
      try {
        await run({
          ...(await fixture(
            app,
            databaseUrl,
            admin,
            opened.service,
            units,
            owners,
          )),
          envelope,
        });
      } finally {
        await opened.close?.();
        await admin.end();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function fixture(
  app: Parameters<Parameters<typeof withBookingApplication>[1]>[0]['app'],
  databaseUrl: string,
  admin: pg.Pool,
  service: Awaited<ReturnType<typeof openCustomizeService>>['service'],
  units: readonly (readonly [string, string, Values?])[],
  owners: readonly string[],
) {
  const { tenantId, environmentId } = app.runtime.identity;
  await seedBusinessCalendar(admin, {
    tenantId,
    timeZone: 'UTC',
    boundary: '00:00',
  });
  const calendarId = randomUUID();
  await admin.query(
    'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)',
    [calendarId, tenantId, environmentId, COMPANY],
  );
  await admin.query(
    "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,1,'2020-01-01','UTC','00:00')",
    [tenantId, calendarId],
  );
  const world = worldOver(
    app.runtime,
    'booking-serving',
    databaseUrl,
    'booking-serving',
  );
  const unitIds: Record<string, string> = {};
  for (const [type, name, values] of units) {
    const recordId = randomUUID();
    const created = await world.invoke(type + '_create', {
      recordId,
      values: { [`${NS}:field.${type}_name`]: name, ...values },
      relations: {},
    });
    assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
    unitIds[name] = recordId;
  }
  const ownerIds: Record<string, string> = {};
  for (const name of owners)
    ownerIds[name] = (
      await world.create('custom_delivery_work_order', { name })
    ).recordId;
  const recordSurface = `${NS}:surface.custom_delivery_work_order_detail`;
  const recordUrl = (owner: string) =>
    app.runtime.entry.run({ headers: manager }, (view) => {
      const record = readCompiledSurfaceManifest(view).surfaces.find(
        (s) => s.surfaceId === recordSurface,
      )!;
      return new URL(
        surfaceHref(record, ownerIds[owner]!, false, {
          view,
          legalEntitySelection: [COMPANY],
        }),
        app.baseUrl,
      );
    });
  const page = async (owner: string) => {
    const res = await fetch(await recordUrl(owner), { headers: manager });
    assert.equal(res.status, 200);
    return res.text();
  };
  const post = async (owner: string, fields: Record<string, string>) => {
    const url = await recordUrl(owner);
    const res = await fetch(url, {
      method: 'POST',
      headers: { ...manager, origin: url.origin },
      body: new URLSearchParams(fields),
    });
    const html = await res.text();
    return { status: res.status, html };
  };
  const decode = (value: string) =>
    value
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .replaceAll('&amp;', '&');
  /** Review the Task with these fields, then approve what was reviewed. */
  const approve = async (owner: string, fields: Record<string, string>) => {
    const reviewed = await post(owner, { ...fields, review: 'yes' });
    assert.equal(reviewed.status, 200, reviewed.html.slice(-1600));
    const form =
      /<form method="post">((?:(?!<form)[\s\S])*?)<button>Approve [^<]*<\/button><\/form>/u.exec(
        reviewed.html,
      );
    assert.ok(form, 'no approval form: ' + reviewed.html.slice(-1600));
    const submitted = Object.fromEntries(
      [
        ...form[1]!.matchAll(
          /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
        ),
      ].map((m) => [m[1]!, decode(m[2]!)]),
    );
    return post(owner, submitted);
  };
  const button = (operationId: string) =>
    '<button name="bookingSet" value="' + operationId + '">';
  /** The set's groups on an owner record: group ID to member states. */
  const groups = async (owner: string) => {
    const rows = (
      await admin.query<{ group_id: string; state: string }>(
        'SELECT c.group_id,c.state FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key) WHERE o.record_id=$1 AND c.group_id IS NOT NULL ORDER BY c.slot_id',
        [ownerIds[owner]],
      )
    ).rows;
    const out = new Map<string, string[]>();
    for (const r of rows)
      out.set(r.group_id, [...(out.get(r.group_id) ?? []), r.state]);
    return out;
  };
  /** Draft, approve and activate one change through Customize. */
  const publish = async (change: unknown) => {
    const draft = await service.draft(change as never, 'declarativeEditor');
    assert.equal(draft.status, 'drafted', JSON.stringify(draft).slice(0, 600));
    const patchId = (draft as { patchId: string }).patchId;
    await service.approve(patchId);
    const activation = await service.activate(patchId);
    assert.equal(activation.status, 'activated', JSON.stringify(activation));
    return patchId;
  };
  return {
    app,
    admin,
    world,
    service,
    units: unitIds,
    owners: ownerIds,
    page,
    post,
    approve,
    button,
    groups,
    publish,
  };
}
