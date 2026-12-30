/**
 * DOOR-2: the lists over what apps do and ask, made as a company makes them in
 * Customize, and their buttons pressed as a person does, by HTTP.
 */
import { randomBytes } from 'node:crypto';

import { customizationTargets } from '../../packages/customization/src/index.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { engineForm, engineHttp } from './engine-press.js';
import type { SignedApp } from './signed-app-world.js';
import { readSourceView } from './source-lists.js';

export const OWNER = { cookie: 'northstar-demo-actor=manager' };
export const plainWords = (html: string) =>
  html
    .replaceAll(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ');

/** Puts the list that a source brings ready made into the company's design. */
export async function takeReadyList(signed: SignedApp, source: string) {
  const { rows } = await signed.pool.query<{ app: Record<string, unknown> }>(
    'SELECT platform.document_app($1,$2,release_id) AS app FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
    [signed.tenant, signed.environment],
  );
  const { patches } = customizationTargets(rows[0]!.app as never).lists.find(
    ({ surfaceId }) => surfaceId === source,
  )!.ofSource!.ready![0]!;
  await signed.goLive(
    patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
  );
}

/** The person at the pages is the owner of the company. */
export async function seatTheOwner(signed: SignedApp): Promise<string> {
  const { app, pool, tenant, environment } = signed;
  const seat = await app.runtime.entry.run({ headers: OWNER }, (view) =>
    Promise.resolve(view.principalId),
  );
  const { rows } = await pool.query<{ id: string }>(
    `SELECT role_id AS id FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner')`,
    [tenant, environment],
  );
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,'Ona Marsh','attended','active') ON CONFLICT DO NOTHING`,
    [tenant, environment, seat, randomBytes(32)],
  );
  await signed.member(seat, rows[0]!.id, null);
  return seat;
}

export function pressedList(signed: SignedApp, list: string) {
  const { app, company } = signed;
  const place = (action: StepEngineKind, headers: typeof OWNER) =>
    app.runtime.entry.run({ headers }, (view) => {
      const surface = (
        view.projections.surface.payload as unknown as {
          surfaces: {
            surfaceId: string;
            dataSourceQueryId: string;
            popupActions?: {
              revision: { actionId: string; target: { action?: string } };
            }[];
          }[];
        }
      ).surfaces.find(({ surfaceId }) => surfaceId === list)!;
      const { queries } = view.projections.query.payload as unknown as {
        queries: {
          queryId: string;
          legalEntityScope: { operand: { parameterId: string } };
        }[];
      };
      const parameter = queries.find(
        ({ queryId }) => queryId === surface.dataSourceQueryId,
      )!.legalEntityScope.operand.parameterId;
      return Promise.resolve({
        path: `/?${new URLSearchParams({ surface: list, [parameter]: company }).toString()}`,
        actionId: surface.popupActions!.find(
          ({ revision }) => revision.target.action === action,
        )!.revision.actionId,
      });
    });
  return {
    rows: (label: string, headers = OWNER) =>
      app.runtime.entry
        .run({ headers }, (view) =>
          readSourceView(app.runtime.queryGateway, view, list, label, company),
        )
        .then((read) => read.rows),
    /** The review, and the yes to it, which may be given later. */
    review: async (
      action: StepEngineKind,
      rowId: string,
      typed: Readonly<Record<string, string>> = {},
      headers = OWNER,
    ) => {
      const { path, actionId } = await place(action, headers);
      const http = engineHttp(app.baseUrl, headers);
      const review = await http.review(path, actionId, typed, rowId);
      const form = engineForm(review.html, 'review');
      return {
        says: plainWords(review.html),
        yes: async () =>
          plainWords(
            form.stepDigest
              ? (await http.post(path, form)).html
              : 'There was nothing to say yes to.',
          ),
      };
    },
  };
}
