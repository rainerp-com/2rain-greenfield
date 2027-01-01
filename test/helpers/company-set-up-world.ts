/**
 * COMPANY-2: a business that calls its companies "Boat house", with a button
 * that copies one, and a repair order made in Customize whose lines take from
 * stock. No line of the program names any of them. Invented names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import type { Pool, PoolClient } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  allPopupOptions,
  type PopupOption,
} from '../../packages/canonical-model/src/popup-actions.js';
import { recordCopyOffers } from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { ids, onHand, openingStock } from '../agent/arrange.js';
import { hostChange, lineStockMember } from './line-stock-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export const N = 'northstar.app:';
export const HOUSE = `${N}entity.legal_entity`;
export const house = (name: string) => `${N}field.legal_entity_${name}`;

/** The design, the company type under the name this business has for it. */
export function boatHouses() {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as {
    entities: { entityId: string; label: string }[];
    surfaces: { surfaceId: string; label: string; popupActions?: unknown[] }[];
  };
  shipped.entities.find(({ entityId }) => entityId === HOUSE)!.label =
    'Boat house';
  for (const [page, label] of [
    ['list', 'Boat houses'],
    ['detail', 'Boat house detail'],
    ['form', 'Boat house form'],
  ] as const)
    shipped.surfaces.find(
      ({ surfaceId }) => surfaceId === `${N}surface.legal_entity_${page}`,
    )!.label = label;
  // The tests' books have put as many buttons on that page as it holds.
  delete shipped.surfaces.find(
    ({ surfaceId }) => surfaceId === `${N}surface.legal_entity_detail`,
  )!.popupActions;
  const { parts } = recordCopyOffers(
    shipped as unknown as Record<string, unknown>,
  ).find(({ entityId }) => entityId === HOUSE)!;
  const result = applyCustomizationPatches(
    shipped,
    [
      hostChange(),
      lineStockMember({ noun: 'parts' }),
      {
        kind: 'declareRecordCopy',
        entity: HOUSE,
        name: 'Another house',
        along: parts.map(({ value }) => value),
        starts: 'asTheyWere',
        asksField: house('code'),
      },
    ].map((change) => CustomizationPatchSchema.parse(change)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 2000));
  // The business's own button for it.
  const option = allPopupOptions(
    result.authored as unknown as LayoutDefinition,
  ).find(
    ({ engine, surface }): boolean =>
      engine?.kind === 'copyRecord' &&
      surface === `${N}surface.legal_entity_detail`,
  ) as PopupOption;
  const button = applyCustomizationPatches(result.authored, [
    CustomizationPatchSchema.parse(
      popupCommand([option], {
        option: popupOptionId(option),
        label: 'Another house',
        yes: 'Yes, another house',
        inputs: option.fields.map(({ id }) =>
          id.endsWith(':ask.copy')
            ? { binding: id, source: 'constant', value: 'Another house' }
            : { binding: id, source: 'entry' },
        ),
      }),
    ),
  ]);
  assert.ok(button.status === 'applied', JSON.stringify(button).slice(0, 2000));
  return rentalApplication(button.authored, result.permissionBindings);
}

export type HouseWorld = Awaited<ReturnType<typeof prepare>>;

async function prepare(
  pool: Pool,
  databaseUrl: string,
  slug: string,
  release: ReturnType<typeof boatHouses>,
) {
  const start = () =>
    startComposedApplication({
      compiledApplication: release,
      databaseUrl,
      port: 0,
      tenantSlug: slug,
    });
  let app = await start();
  let open = true;
  const close = async () => {
    if (open) await app.close();
    open = false;
  };
  const { tenantId, environmentId } = app.runtime.identity;
  const scope = [tenantId, environmentId] as const;
  const inCompany = (company: string = COMPANY) =>
    worldOver(app.runtime, slug, databaseUrl, slug, company);
  const as = <T>(
    actor: DemoActor,
    body: (view: RequestRuntimeView) => Promise<T>,
  ) =>
    app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) => body(view as RequestRuntimeView),
    );
  const input = (code: string, recordId: string = randomUUID()) => ({
    recordId,
    relations: {},
    values: {
      [house('name')]: `House ${code}`,
      [house('code')]: code,
      [house('is_default')]: false,
      [house('status')]: `${N}option.legal_entity_status_active`,
    },
  });
  const revision = async (company: string) =>
    Number(
      (
        await pool.query<{ r: string }>(
          `SELECT revision::text AS r FROM ${await table()} WHERE record_id=$1`,
          [company],
        )
      ).rows[0]!.r,
    );
  let house_: string | undefined;
  /** The table that the live storage plan marks as the companies. */
  const table = async () =>
    (house_ ??= (
      await pool.query<{ name: string }>(
        `SELECT format('north_star_module.%I', v->>'physicalTableName') AS name
           FROM platform.active_release_pointers p CROSS JOIN LATERAL jsonb_array_elements(
             north_star_internal.workflow_release_projection(p.tenant_id,p.environment_id,p.release_id,'storage-target')->'entities') v
          WHERE (p.tenant_id,p.environment_id)=($1,$2) AND v ? 'legalEntityMaster'`,
        [...scope],
      )
    ).rows[0]!.name);
  return {
    pool,
    databaseUrl,
    slug,
    scope,
    get app() {
      return app;
    },
    as,
    in: inCompany,
    input,
    revision,
    table,
    restart: async () => {
      await close();
      app = await start();
      open = true;
    },
    close,
    customize: () =>
      openCustomizeService({
        databaseUrl,
        tenantSlug: slug,
        compiledApplication: release,
      }),
    /** A company, made as a person makes it. */
    make: async (code: string) => {
      const asked = input(code);
      const made = await inCompany().invoke('legal_entity_create', asked);
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      return asked.recordId;
    },
    move: async (company: string, does: 'archive' | 'restore') => {
      const done = await inCompany().invoke(`legal_entity_${does}`, {
        recordId: company,
        expectedRevision: await revision(company),
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    },
    /** The button of the business for that act, on the page of a company. */
    button: (action: string) =>
      as('manager', (view) =>
        Promise.resolve(
          (
            view.projections.surface.payload as unknown as {
              surfaces: {
                surfaceId: string;
                popupActions?: {
                  revision: { actionId: string; target: { action?: string } };
                }[];
              }[];
            }
          ).surfaces
            .find(
              ({ surfaceId }) =>
                surfaceId === `${N}surface.legal_entity_detail`,
            )!
            .popupActions!.find(
              ({ revision }) => revision.target.action === action,
            )!.revision.actionId,
        ),
      ),
    /** Ten pieces in, as anybody takes them in, and what is there after. */
    takeIn: async (company: string, quantity = '10') => {
      const { notebook, calgary } = ids();
      const at = inCompany(company);
      await openingStock(at, notebook, calgary, quantity);
      return onHand(at, notebook, calgary);
    },
    /** The companies that have their row of the stock engine. */
    settings: async () =>
      (
        await pool.query<{ company: string; row: Record<string, unknown> }>(
          `SELECT legal_entity_id::text AS company, to_jsonb(c)-'tenant_id'-'environment_id'-'legal_entity_id'-'updated_at'-'revision' AS row
             FROM platform.inventory_posting_configurations c WHERE (tenant_id,environment_id)=($1,$2) ORDER BY 1`,
          [...scope],
        )
      ).rows,
    /** Of the companies, archived ones too: how many, and which live. */
    companies: async () => {
      const { rows } = await pool.query<{ id: string; live: boolean }>(
        `SELECT record_id::text AS id, archived_at IS NULL AS live FROM ${await table()} WHERE (tenant_id,environment_id)=($1,$2) ORDER BY 1`,
        [...scope],
      );
      return {
        all: rows.length,
        live: rows.filter(({ live }) => live).map(({ id }) => id),
      };
    },
    liveRoot: async () =>
      (
        await pool.query<{ root: string }>(
          `SELECT content_hash AS root FROM platform.active_release_pointers JOIN platform.tenant_releases USING (tenant_id,environment_id,release_id)
            WHERE (tenant_id,environment_id)=($1,$2)`,
          [...scope],
        )
      ).rows[0]!.root,
    /** Past the program: one transaction as a login or role, in this scope. */
    past: async <T>(
      role: string,
      work: (client: PoolClient) => Promise<T>,
      [tenant, environment]: readonly [string, string] = scope,
    ): Promise<T> => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`,
          [tenant, environment, randomUUID()],
        );
        await client.query(`SET LOCAL ROLE ${role}`);
        return await work(client);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    },
  };
}

export async function withBoatHouses(
  slug: string,
  run: (w: HouseWorld) => Promise<void>,
) {
  const release = boatHouses();
  await withEphemeralPostgres(
    slug,
    async ({ connection: c, pool }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await prepare(pool, databaseUrl, slug, release);
      try {
        await run(w);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}
