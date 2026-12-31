/**
 * OUTSIDE-1: an installed application whose pages for people outside an owner
 * opened, what staff see in the preview over HTTP, and the same records as the
 * reader for people outside gives them, both in the words of the page.
 */
import assert from 'node:assert/strict';

import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { outsideText } from '../../apps/web/src/outside-parts.js';
import { DOCUMENT_PERMISSIONS } from '../../packages/canonical-model/src/documents.js';
import {
  OUTSIDE_DOOR_DECISION,
  writeOutsideNotes,
} from '../../packages/postgres-provider/src/outside-door.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Json } from './outside-door-world.js';
import type { OneRecord, Part } from './outside-lines-world.js';
import { roleReadsWorldOf } from './role-reads-world.js';
import { decisionDesk, signedIn } from './standing-authority.js';

export async function previewWorld(
  name: string,
  release: unknown,
  design: Json,
  audience: 'customer' | 'everyone',
) {
  const w = await roleReadsWorldOf(name, release);
  const { admin } = w;
  const scope = { tenantId: w.tenant, environmentId: w.environment };
  const at = [scope.tenantId, scope.environmentId];
  const url = new URL(w.world.databaseUrl);
  const connection = {
    host: url.hostname,
    port: Number(url.port),
    database: url.pathname.slice(1),
  };
  await admin.query(
    `INSERT INTO platform.staff_relying_parties(tenant_id,environment_id,rp_id,identity_origin,application_origin)
     VALUES ($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING`,
    at,
  );
  await admin.query(
    "INSERT INTO platform.contact_realms VALUES ($1,$2,'https://door.test','door.test',gen_random_uuid())",
    at,
  );
  await recordStaffKinds(admin, scope, true, {
    kinds: ['outsideDoor'],
    ruling: 'test ruling: the owner on outsideDoor',
  });
  const owner = await signedIn(admin, scope);
  await admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT $1,$2,r.role_id,g->>0,g->>1 FROM platform.current_policy_roles r, jsonb_array_elements($3) g
      WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,'staff-owner')`,
    [
      ...at,
      JSON.stringify([
        ...(design.permissions as Json[]).map((one) => [
          one.permissionId,
          (one.resource as Json).targetId,
        ]),
        // As every owner may: the design names no right to files.
        ...[DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download].map(
          (right) => [right, 'northstar.documents:resource.attachments'],
        ),
      ]),
    ],
  );
  const login = (user: string) => new pg.Pool({ ...connection, user, max: 2 });
  const [verifier, runtime] = [
    login('north_star_activation_verifier'),
    login('north_star_runtime'),
  ];
  const desk = decisionDesk(connection, scope, {
    kind: OUTSIDE_DOOR_DECISION,
    outcome: 'open',
  });
  let door: string;
  let terms: unknown;
  try {
    const written = await writeOutsideNotes(
      verifier,
      runtime,
      owner.context,
      async () => design,
    );
    assert.equal(written, 1);
    door = await withTrustedRequestTransaction(
      runtime,
      owner.context,
      async (client) =>
        (
          await client.query<{ door: string }>(
            'SELECT platform.outside_door_prepare($1,$2) AS door',
            [COMPANY, audience],
          )
        ).rows[0]!.door,
    );
    ({ terms } = await desk.review(owner, COMPANY, door));
    await desk.sign(owner, COMPANY, door);
  } finally {
    await Promise.all([verifier.end(), runtime.end(), desk.close()]);
  }
  const reader = new pg.Client({
    ...connection,
    user:
      audience === 'customer' ? 'north_star_customer' : 'north_star_visitor',
  });
  // The database is stopped before the hook of a test runs.
  reader.on('error', () => undefined);
  await reader.connect();
  // The worker's own login, which makes the small copies.
  const cleaner = login('north_star_workflow_worker');
  cleaner.on('error', () => undefined);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release as never,
  });
  /** What the owner read before they signed. */
  const [signed] = (terms as { targets: Record<string, string>[] }).targets;
  return { ...w, app, cleaner, door, reader, owner, signed: signed! };
}

export const NONE = 'Not available';
export const LIKE_ID =
  'Left out for people outside: it looks like an internal ID, such as “shop.north:gate”';
/** As the shared part of the pages words what a reader answers. */
const saying = (part: Part) => {
  const text = outsideText(part);
  return text === undefined ? LEFT : (text ?? '–');
};
/** Nothing of it is shown, and nothing else moves into its place. */
const LEFT = '';
const clean = (html: string) =>
  html
    .replaceAll(/<[^>]*>/gu, '')
    .replaceAll('&amp;', '&')
    .trim();
/** What the preview shows of one record of the view: its name, its other
 * values and its lines, each by its label. */
export async function previewed(
  baseUrl: string,
  view: string,
  record: string,
  customer?: string,
) {
  const answer = await fetch(
    `${baseUrl}/?${new URLSearchParams({ outside: view, company: COMPANY, record, ...(customer && { customer }) }).toString()}`,
    { headers: { cookie: 'northstar-demo-actor=manager' } },
  );
  const html = await answer.text();
  assert.equal(answer.status, 200, html.slice(0, 400));
  const [own, lines = ''] = html.split('data-outside-part="lines"');
  const cells = (row: string, tag: string) =>
    [...row.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, 'gu'))].map(
      ([, cell]) => clean(cell!),
    );
  const heads = cells(lines, 'th');
  return {
    name: clean(/<h1>(.*?)<\/h1>/u.exec(own!)![1]!),
    values: [...own!.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/gu)].map(
      ([, label, value]) => [clean(label!), clean(value!)],
    ),
    title: cells(lines, 'h2')[0],
    lines: [...lines.matchAll(/<tr>(<td>.*?)<\/tr>/gu)].map(([, row]) =>
      cells(row!, 'td').map((value, n) => [heads[n], value]),
    ),
    more: lines.includes('There are more. Ask us.'),
    html,
  };
}
/** The same of a record as a reader gives it. */
export const asRead = (seen: OneRecord) => {
  const said = (parts: readonly Part[]) =>
    parts.map((part) => [part.label, saying(part)]);
  const [name, ...values] = said(seen.fields);
  return {
    name: name![1] === '–' || name![1] === LEFT ? 'Without a name' : name![1],
    values: values.filter(([, text]) => text !== LEFT),
    title: seen.lines?.label,
    lines: seen.lines?.lines.map(({ fields }) =>
      said(fields).filter(([, text]) => text !== LEFT),
    ),
    more: seen.lines?.more,
  };
};
