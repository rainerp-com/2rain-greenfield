/**
 * BOOKS-GAPS-1: buttons of the books put on pages in Customize, and pressed as a
 * person does. "Harbour logs" is a record type no line of the program knows.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineForm, engineHttp } from './engine-press.js';
import {
  booksAuthored,
  NS,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';
import { visibleText, withoutTags } from './visible-text.js';

export const LOG = 'custom_harbour_logs';
export const logType: Json = {
  kind: 'addRecordType',
  label: 'Harbour logs',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
};

/** A button of an engine's act on a page of a design, in the company's words. */
export function bookButton(
  chain: readonly Json[],
  type: string,
  kind: StepEngineKind,
  label: string,
  yes = 'Yes, book it',
  /** What a question is picked from, by its label. */
  picks: Readonly<Record<string, object>> = {},
) {
  const option = allPopupOptions(
    booksAuthored(chain) as unknown as LayoutDefinition,
  ).find(
    (one) =>
      one.surface === `${NS}:surface.${type}_detail` &&
      one.engine?.kind === kind,
  );
  assert.ok(option, `${kind} cannot be put on ${type}`);
  const button = popupCommand([option], {
    option: popupOptionId(option),
    inputs: option.fields.map(({ id, label: asked }) => ({
      binding: id,
      source: 'entry',
      ...(picks[asked] && { pick: picks[asked] }),
    })),
    label,
    yes,
  });
  return { button: button as unknown as Json, actionId: button.actionId };
}

/** The cells of every table row of a page. */
export const cellsOf = (html: string): readonly (readonly string[])[] =>
  [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
    .map(([, row]) =>
      [...row!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gu)].map(
        ([, cell]) => withoutTags(cell!).trim(),
      ),
    )
    .filter((cells) => cells.length > 0);

export interface Answered {
  readonly status: number;
  readonly html: string;
  readonly text: string;
}

export function booksGaps(w: MonthlyBooksWorld) {
  const answered = (answer: { status: number; html: string }): Answered => ({
    ...answer,
    text: visibleText(
      /<main[\s\S]*<\/main>/u.exec(answer.html)?.[0] ?? answer.html,
    ),
  });
  /** One person at one button of one record. */
  const at = (
    type: string,
    recordId: string,
    actionId: string,
    { actor = 'manager', company = COMPANY as string } = {},
  ) => {
    const http = engineHttp(w.app.baseUrl, {
      cookie: `northstar-demo-actor=${actor}`,
    });
    const path = w
      .recordUrl(type, recordId, {}, company)
      .slice(w.app.baseUrl.length);
    return {
      path,
      open: async () => answered(await http.open(path, actionId)),
      review: async (typed: Readonly<Record<string, string>>) =>
        answered(await http.review(path, actionId, typed)),
      /** The review of a form as the browser sends it. */
      send: async (form: Readonly<Record<string, string>>) =>
        answered(
          await http.post(path, {
            stepButton: actionId,
            stepStage: 'review',
            ...form,
          }),
        ),
      /** The yes to that review, under its own key or the one given. */
      yes: async (review: Answered, stepKey?: string) =>
        answered(
          await http.post(path, {
            ...engineForm(review.html, 'review'),
            ...(stepKey && { stepKey }),
          }),
        ),
    };
  };
  const done = async (local: string, input: Json) => {
    const answer = await w.world.invoke(local, input as never);
    assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
  };
  /** A journal typed, marked ready and posted. */
  const posted = async (
    ...args: Parameters<MonthlyBooksWorld['journal']>
  ): Promise<string> => {
    const recordId = await w.journal(...args);
    await done('bookkeeping_draft_ready', { recordId, expectedRevision: 1 });
    await done('bookkeeping_draft_post', { recordId, expectedRevision: 2 });
    return recordId;
  };
  /** Every entry of a company: its number, day, kind, what it takes back, lines. */
  const entries = async (company: string = COMPANY) =>
    (
      await w.pool.query<{ said: string }>(
        `SELECT concat_ws(' ', x.entry_number, x.accounting_date, x.entry_kind,
                (SELECT 'takes back ' || o.entry_number FROM platform.ledger_entries o WHERE o.entry_id = x.reverses_entry_id),
                (SELECT string_agg(a.account_code || l.side || l.amount, ' ' ORDER BY l.line_number)
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
                  WHERE l.entry_id = x.entry_id)) AS said
           FROM platform.ledger_entries x WHERE x.company_id = $1 ORDER BY x.entry_number`,
        [company],
      )
    ).rows.map(({ said }) => said);
  /** Gives a person every right there is but these, in one company alone, or
   * in all (null), as the page of a company itself asks. */
  const holds = async (
    actor: string,
    company: string | null,
    left: readonly string[] = [],
    /** Ticks of the role that no other role here has, by their mark. */
    ticks: readonly string[] = [],
    /** Rights that nobody has until an owner names them: permission, resource. */
    named: readonly (readonly [string, string])[] = [],
  ) => {
    const principal = await w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) =>
        Promise.resolve(trustedContextForRequestRuntimeView(view).principalId),
    );
    const scope = [w.tenantId, w.environmentId];
    const { rows: all } = await w.pool.query<{ p: string; r: string }>(
      `SELECT DISTINCT ON (permission_id) permission_id AS p, resource_id AS r FROM platform.current_policy_permission_grants
        WHERE revoked_at IS NULL AND tenant_id = $1 ORDER BY permission_id, resource_id`,
      [w.tenantId],
    );
    for (const one of left)
      assert.ok(
        all.some(({ p }) => p === one),
        `there is no right ${one}`,
      );
    await w.pool.query(
      'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL',
      [principal],
    );
    const role = randomUUID();
    await w.pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [...scope, role, `part-${role.slice(0, 8)}`],
    );
    await w.pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT $1,$2,$3,g->>'p',g->>'r' FROM jsonb_array_elements($4::jsonb) g ON CONFLICT DO NOTHING`,
      [
        ...scope,
        role,
        JSON.stringify([
          ...all.filter(({ p }) => !left.includes(p)),
          ...named.map(([p, r]) => ({ p, r })),
          ...ticks.map((mark) => ({
            p: `northstar.roles:permission.${mark}`,
            r: `northstar.roles:scope.${mark}`,
          })),
        ]),
      ],
    );
    await w.pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [...scope, principal, role, company],
    );
  };
  const log = async (name: string, company: string = COMPANY) => {
    const recordId = randomUUID();
    await done(`${LOG}_create`, {
      recordId,
      legalEntityId: company,
      relations: {},
      values: { [`${NS}:field.${LOG}_name`]: name },
    });
    return recordId;
  };
  /** Gives a person these rights of the application and ticks of a role, and nothing else: the
   * grants the platform's own functions derive from them. In one company alone, or in all (null). */
  const holdsOnly = async (
    actor: string,
    company: string | null,
    rights: readonly string[],
    ticks: readonly string[] = [],
  ) => {
    const principal = await w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) =>
        Promise.resolve(trustedContextForRequestRuntimeView(view).principalId),
    );
    const scope = [w.tenantId, w.environmentId];
    const role = randomUUID();
    await w.pool.query(
      'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL',
      [principal],
    );
    await w.pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [...scope, role, `only-${role.slice(0, 8)}`],
    );
    const { rowCount } = await w.pool.query(
      `WITH app AS (SELECT platform.document_app($1,$2,release_id) AS d FROM platform.active_release_pointers
           WHERE (tenant_id,environment_id)=($1,$2))
       INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,pair->>0,pair->>1 FROM app, LATERAL (
         SELECT value AS pair FROM jsonb_array_elements(north_star_internal.staff_selected_grants(d,$4::jsonb,false))
         UNION ALL SELECT value FROM jsonb_array_elements(north_star_internal.staff_choice_grants(d,
           jsonb_build_object('applicationPermissions',$4::jsonb,'choices',$5::jsonb)))) x`,
      [
        ...scope,
        role,
        JSON.stringify(rights.map((one) => `${NS}:permission.${one}`)),
        JSON.stringify([...ticks].sort()),
      ],
    );
    assert.ok(rowCount && rowCount >= rights.length, 'a right is not there');
    await w.pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
      [...scope, principal, role, company],
    );
    return principal;
  };
  return { at, posted, entries, holds, holdsOnly, log, done };
}
