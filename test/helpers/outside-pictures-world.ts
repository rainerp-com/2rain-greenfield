/**
 * OUTSIDE-1, the pictures: the made-up shop of the visitor with files fields
 * for one picture on machines (by a yes), jobs (by a stage) and places that all
 * companies share, and the worker's own login that makes the small copies. A
 * file is put in as an upload that passed its checks leaves it.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

import pg from 'pg';

import { DOCUMENT_PERMISSIONS } from '../../packages/canonical-model/src/documents.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { outsidePictureLooks } from '../../packages/postgres-provider/src/outside-pictures.js';
import type { Json } from './outside-door-world.js';
import { jobStage, SITE, viewIdOf } from './outside-fixture.js';
import {
  ALL,
  JOB,
  MACHINE,
  NAME,
  PLACE,
  shopWith,
  visitorWorld,
  type SeenRecord,
} from './outside-visitor-world.js';
import { entity, field } from './role-reads-fixture.js';

const files = (local: string, label: string) => {
  const members = documentFieldMembers(entity(local), label, {
    maxCount: 1,
    accepted: 'images',
  }) as unknown as readonly { fieldId: string; categoryId?: string }[];
  return {
    members,
    local,
    fieldId: members[0]!.fieldId,
    /** What a visitor asks for it by. */
    name: createHash('sha256')
      .update(members[0]!.fieldId)
      .digest('hex')
      .slice(0, 32),
    categoryId: members[1]!.categoryId!,
  };
};
/** `inside`: of a machine too, and no view shows it. */
export const PICTURES = {
  machine: files(MACHINE, 'Site picture'),
  inside: files(MACHINE, 'Inside'),
  job: files(JOB, 'Result'),
  place: files(PLACE, 'Gate'),
} as const;
export type PictureField = keyof typeof PICTURES;

const kept = Object.values(PICTURES).flatMap(({ members }) => members);
const views = [
  {
    kind: 'declareOutsideView',
    entity: entity(MACHINE),
    audience: 'everyone',
    title: 'With pictures',
    onlyWhen: SITE,
    fields: [PICTURES.machine.fieldId, NAME],
  },
  (now: Json) => ({
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'everyone',
    title: 'Pictures of our work',
    fields: [field(`${JOB}_name`), PICTURES.job.fieldId],
    stages: [jobStage(now, 'Done')],
  }),
  {
    kind: 'declareOutsideView',
    entity: entity(PLACE),
    audience: 'everyone',
    title: 'Pictures of our places',
    onlyWhen: field(`${PLACE}_open_to_visitors`),
    fields: [field(`${PLACE}_name`), PICTURES.place.fieldId],
  },
] as const;
export const pictureShop = shopWith(
  ...ALL,
  { kind: 'changeSet', patches: kept },
  ...views,
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'Pictures',
    parts: [
      'With pictures',
      'Pictures of our work',
      'Pictures of our places',
    ].map((title) => `cards ${viewIdOf(now, title)}`),
  }),
);
export const WITH = {
  machines: viewIdOf(pictureShop.design, 'With pictures'),
  jobs: viewIdOf(pictureShop.design, 'Pictures of our work'),
  places: viewIdOf(pictureShop.design, 'Pictures of our places'),
  /** Of the same machines, without a picture. */
  bare: viewIdOf(pictureShop.design, 'What we rent'),
};

export interface Marked extends SeenRecord {
  readonly pictures?: readonly { readonly field: string; label: string }[];
}

/** A picture on a record, as an upload that passed its checks leaves it. */
export async function putPicture(
  admin: pg.Pool,
  { tenantId, environmentId }: { tenantId: string; environmentId: string },
  {
    local,
    fieldId,
    categoryId,
  }: Pick<(typeof PICTURES)[PictureField], 'categoryId' | 'fieldId' | 'local'>,
  {
    record,
    bytes,
    scope,
    by,
  }: { record: string; bytes: Buffer; scope: string; by: string },
): Promise<string> {
  const digest = createHash('sha256').update(bytes).digest('hex');
  const link = randomUUID();
  await admin.query(
    `INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
    [
      tenantId,
      environmentId,
      scope,
      digest,
      bytes[0] === 137 ? 'image/png' : 'image/jpeg',
      bytes,
    ],
  );
  await admin.query(
    `INSERT INTO platform.document_versions (tenant_id, environment_id, link_id, version_id, upload_id, owner_scope, digest, entity_id,
       record_id, record_revision, field_id, category_id, retention_class, file_name, actor_id, release_id, scan_policy_version)
     SELECT $1, $2, $3, gen_random_uuid(), gen_random_uuid(), $4, $5, $6, $7, 1, $8, $9, 'northstar.documents:retention.manual',
       'IMG_0007 workshop.jpg', $10, p.release_id, 'fixture/v1'
       FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = ($1, $2)`,
    [
      tenantId,
      environmentId,
      link,
      scope,
      digest,
      entity(local),
      record,
      fieldId,
      categoryId,
      by,
    ],
  );
  return link;
}

/** Looks of the worker until it has been round every open door and every copy
 * and found nothing more to do. */
export async function lookedRound(
  admin: pg.Pool,
  look: ReturnType<typeof outsidePictureLooks>,
) {
  const { rows } = await admin.query<{ round: number }>(
    `SELECT (SELECT count(*) FROM platform.outside_doors WHERE state IN ('live','prepared')) * $1::integer
        + (SELECT count(DISTINCT (tenant_id, environment_id, company_id)) FROM platform.outside_pictures) + 1 AS round`,
    [Object.keys(PICTURES).length],
  );
  for (let idle = 0; idle < Number(rows[0]!.round);) {
    const { busy, failed, broke } = await look();
    assert.deepEqual([failed, broke], [[], undefined]);
    idle = busy ? 0 : idle + 1;
  }
}

export const picturesWorld = async (
  admin: pg.Pool,
  connection: pg.PoolConfig,
) =>
  withPictures(
    await visitorWorld(admin, connection, pictureShop),
    admin,
    connection,
  );
/** A visitor's world with the worker beside it, and pictures on its records. */
export async function withPictures<
  W extends Pick<
    Awaited<ReturnType<typeof visitorWorld>>,
    'ana' | 'end' | 'scope' | 'visitor' | 'west'
  >,
>(w: W, admin: pg.Pool, connection: pg.PoolConfig) {
  const cleaner = new pg.Pool({
    ...connection,
    user: 'north_star_workflow_worker',
    max: 1,
  });
  cleaner.on('error', () => undefined);
  const at = [w.scope.tenantId, w.scope.environmentId];
  // As every owner may: the design names no right to files.
  await admin.query(
    `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     SELECT $1, $2, r.role_id, p, 'northstar.documents:resource.attachments'
       FROM platform.current_policy_roles r, unnest($3::text[]) p WHERE (r.tenant_id, r.environment_id, r.role_key) = ($1, $2, 'staff-owner')`,
    [...at, [DOCUMENT_PERMISSIONS.view, DOCUMENT_PERMISSIONS.download]],
  );
  /** A picture stands on a record; answers its link. */
  const put = (
    where: PictureField,
    record: string,
    bytes: Buffer,
    { scope = where === 'place' ? 'shared' : w.west } = {},
  ) =>
    putPicture(admin, w.scope, PICTURES[where], {
      record,
      bytes,
      scope,
      by: w.ana.principalId,
    });
  /** The row that a person's press leaves (0370). */
  const takeOff = async (link: string, off = true) => {
    const { rowCount } = await admin.query(
      `INSERT INTO platform.document_link_events (tenant_id, environment_id, link_id, event_no, taken_off, reason, actor_id, record_revision, release_id)
       SELECT $1, $2, $3, (SELECT count(*) + 1 FROM platform.document_link_events x WHERE x.link_id = $3), $4, CASE WHEN $4 THEN 'another' END, $5, 1, p.release_id
         FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = ($1, $2)`,
      [...at, link, off, w.ana.principalId],
    );
    assert.equal(rowCount, 1);
  };
  /** Looks of the worker until nothing is left to make. */
  const make = () => lookedRound(admin, outsidePictureLooks(cleaner));
  const small = async (
    door: string | null,
    record: string | null,
    view: string | null = WITH.machines,
    wanted: string | null = PICTURES.machine.name,
    on: pg.Pool | pg.PoolClient = w.visitor,
  ) =>
    (
      await on.query<{ copy: Buffer | null }>(
        'SELECT platform.outside_picture($1,$2,$3,$4) AS copy',
        [door, view, record, wanted],
      )
    ).rows[0]!.copy;
  return {
    ...w,
    cleaner,
    put,
    takeOff,
    make,
    small,
    /** What is kept for this tenant: the record, and why there is no copy. */
    kept: async () =>
      (
        await admin.query<{ record: string; why: string | null }>(
          `SELECT record_id AS record, why FROM platform.outside_pictures WHERE (tenant_id, environment_id) = ($1, $2)
            ORDER BY record_id, made_at`,
          at,
        )
      ).rows,
    end: async () => {
      await cleaner.end();
      await w.end();
    },
  };
}
export type PicturesWorld = Awaited<ReturnType<typeof picturesWorld>>;
