// postgres-suite: postgres-373 (estimate 162 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  ISSUE_NOTE,
  NOTE,
  NOTE_LINES,
  line,
} from '../helpers/open-item-fixture.js';
import {
  issueDraftFixture,
  prepareTaxCatalog,
} from '../helpers/issue-draft-fixture.js';
import {
  withBillingDraftsWorld,
  type BillingDraftsWorld,
  outcome,
} from '../helpers/billing-drafts-world.js';

const role = (name: string) => 'northstar.ledger:role.' + name;
function task(
  w: BillingDraftsWorld,
  recordId: string,
  form: Record<string, string> = {},
  company: string = COMPANY,
) {
  const runtime = w.world.runtime;
  const params = new URLSearchParams({
    surface: 'northstar.app:surface.custom_fee_note_detail',
    recordId,
    'northstar.app:parameter.custom_fee_note_get_legal_entity_scope': company,
  });
  return runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      submitSurfaceRuntimeIntent(
        view,
        '/?' + params,
        {
          recordId,
          operationId: ISSUE_NOTE,
          idempotencyKey: randomUUID(),
          ...form,
        },
        {
          ...(runtime.documents ? { documents: runtime.documents } : {}),
          operationGateway: runtime.operationGateway,
          operationMediation: runtime.operationMediation,
          queryGateway: runtime.queryGateway,
        },
      ),
  );
}
function confirmation(html: string) {
  const grant = /name="confirmationGrant" value="([^"]+)"/u.exec(html)?.[1];
  const key = /name="idempotencyKey" value="([^"]+)"/u.exec(html)?.[1];
  assert.ok(grant && key, html.slice(0, 1200));
  return { confirmationGrant: grant, idempotencyKey: key };
}
function table(html: string) {
  const body = /<tbody[^>]*>(.*?)<\/tbody>/su.exec(html)?.[1] ?? '';
  return [...body.matchAll(/<tr[^>]*>(.*?)<\/tr>/gsu)].map((row) =>
    [...row[1]!.matchAll(/<td[^>]*>(.*?)<\/td>/gsu)].map((cell) => cell[1]),
  );
}
test('the Issue task binds exactly the four displayed legs and reopens review after a remap', async (t) => {
  await withBillingDraftsWorld(
    'issue-review',
    {
      posting: true,
      tax: 'receivable',
      lines: [
        {
          componentId: 'time',
          roleId: role('revenue'),
          taxCode: { code: 'TEST-GST-PST' },
        },
      ],
    },
    { daily: '30' },
    async (w) => {
      await prepareTaxCatalog(w);
      const accounts = new Map<string, string>();
      const scope = [w.tenant, w.environment, COMPANY];
      await w.pool.query(
        "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES($1,$2,$3,'2020-01-01')",
        scope,
      );
      await w.pool.query(
        'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES($1,$2,$3)',
        scope,
      );
      for (const [code, kind, label] of [
        ['1100', 'receivable', 'Receivable'],
        ['4000', 'revenue', 'Revenue'],
        ['4050', 'revenue', 'Other revenue'],
        ['2100', 'tax_payable', 'GST payable'],
        ['2110', 'tax_payable', 'PST payable'],
      ] as const) {
        const id = randomUUID();
        accounts.set(code, id);
        await w.pool.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [...scope, id, code, role(kind), label],
        );
      }
      const map = async (
        code: string,
        kind: string,
        qualifier: string | null,
        version: number,
      ) => {
        const { table } = w.physical('northstar.app:entity.legal_entity');
        const revision = Number(
          (
            await w.pool.query(
              `SELECT revision FROM ${table} WHERE record_id=$1`,
              [COMPANY],
            )
          ).rows[0].revision,
        );
        assert.equal(
          await outcome(
            w.world.invoke('bookkeeping_account_name', {
              recordId: COMPANY,
              expectedRevision: revision,
              arguments: {
                roleId: role(kind),
                accountId: accounts.get(code)!,
                qualifier,
                expectedVersion: version,
              },
            }),
          ),
          'succeeded',
        );
      };
      await map('4000', 'revenue', null, 0);
      await map('2100', 'tax_payable', 'ca.gst', 1);
      await map('2110', 'tax_payable', 'ca-bc.pst', 2);
      const { manual, legs } = issueDraftFixture(w);
      const id = await manual();
      await t.test('a door without review cannot grant Issue', async () => {
        await w.world.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => {
            assert.throws(
              () =>
                w.world.runtime.operationMediation.issueOrdinaryGrant(
                  view,
                  ISSUE_NOTE,
                  { recordId: id, expectedRevision: 1 },
                ),
              /server-issued confirmation grant/u,
              'ordinary door minted an issue grant',
            );
          },
        );
      });
      // Count calls in PostgreSQL itself, including any made on another pooled connection.
      await w.pool.query('CREATE SEQUENCE public.review_calls');
      const { definition } = (
        await w.pool.query<{ definition: string }>(
          "SELECT pg_get_functiondef('platform.open_item_post_preview(uuid,text,uuid,uuid)'::regprocedure) AS definition",
        )
      ).rows[0]!;
      assert.match(definition, /\bBEGIN\b/u);
      await w.pool.query(
        definition.replace(
          /\bBEGIN\b/u,
          "BEGIN PERFORM nextval('public.review_calls');",
        ),
      );
      const previews = async () =>
        Number(
          (
            await w.pool.query(
              'SELECT CASE WHEN is_called THEN last_value ELSE 0 END AS n FROM public.review_calls',
            )
          ).rows[0].n,
        );
      // No tax-reader grant is necessary to post a taxed document.
      await w.pool.query(
        'REVOKE EXECUTE ON FUNCTION platform.document_tax_preview(uuid,text,text,text,date,date,integer,jsonb,jsonb) FROM north_star_runtime',
      );
      const forged = {
        postingDigest: '0'.repeat(64),
        lineSetDigest: '1'.repeat(64),
        total: '999.99',
      };
      const page = await task(w, id, forged);
      assert.match(page.html, /Total CAD 235\.20/u, page.html.slice(0, 1500));
      // Read here, asserted after UI-GAPS-1: a count failing at once would end
      // this test before that subtest ran.
      const shown = await previews();
      const rows = table(page.html);
      assert.deepEqual(rows, [
        ['1100 Receivable', 'receivable', '', '235.20', ''],
        ['4000 Revenue', 'revenue', '', '', '210.00'],
        ['2110 PST payable', 'tax payable', 'ca-bc.pst', '', '14.70'],
        ['2100 GST payable', 'tax payable', 'ca.gst', '', '10.50'],
      ]);
      const old = confirmation(page.html);
      await map('4050', 'revenue', null, 3);
      const changed = await task(w, id, { ...old, ...forged });
      assert.match(
        changed.html,
        /issue details changed/u,
        changed.html.slice(0, 1500),
      );
      assert.deepEqual(await legs(id), [], 'a stale click posted');
      const refused = await previews();
      const newRows = table(changed.html);
      assert.deepEqual(
        newRows,
        rows.map((r) =>
          r[0] === '4000 Revenue' ? ['4050 Other revenue', ...r.slice(1)] : r,
        ),
      );
      const fresh = confirmation(changed.html);
      assert.notEqual(old.confirmationGrant, fresh.confirmationGrant);
      await task(w, id, { ...fresh, ...forged });
      const confirmed = await previews();
      assert.deepEqual(
        await legs(id),
        newRows
          .map(([account, , component, debit, credit]) => [
            account!.split(' ')[0],
            component || null,
            debit ? 'D' : 'C',
            (debit || credit)!.replace('.', ''),
          ])
          .sort(),
      );

      await t.test(
        'UI-GAPS-1: an issued note offers Void and no longer offers Issue',
        async () => {
          const runtime = w.world.runtime;
          const page = (recordId: string) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                renderSurfaceRuntimeWithData(
                  view,
                  '/?' +
                    new URLSearchParams({
                      surface: 'northstar.app:surface.custom_fee_note_detail',
                      record: recordId,
                      'northstar.app:parameter.custom_fee_note_get_legal_entity_scope':
                        COMPANY,
                    }),
                  {
                    ...(runtime.documents
                      ? { documents: runtime.documents }
                      : {}),
                    operationGateway: runtime.operationGateway,
                    operationMediation: runtime.operationMediation,
                    queryGateway: runtime.queryGateway,
                  },
                ),
            );
          const offers = (html: string, operationId: string) =>
            html.includes(`value="${operationId}"`);
          const VOID_NOTE = ISSUE_NOTE.replace(/_issue$/u, '_void');
          const draft = await page(await manual());
          assert.equal(draft.statusCode, 200, draft.html.slice(0, 1500));
          assert.ok(
            offers(draft.html, ISSUE_NOTE),
            'a draft does not offer Issue',
          );
          const issued = await page(id);
          assert.equal(issued.statusCode, 200, issued.html.slice(0, 1500));
          assert.ok(
            offers(issued.html, VOID_NOTE),
            'an issued note does not offer Void',
          );
          assert.ok(
            !offers(issued.html, ISSUE_NOTE),
            'an issued note still offers Issue',
          );
        },
      );
      assert.equal(
        shown,
        1,
        'an issue grant must use exactly one posting preview',
      );
      assert.equal(refused, 2, 'a refused click prepares one replacement');
      assert.equal(confirmed, 2, 'confirmation fetched a replacement digest');
      const agentDraft = await manual();
      const agent = new OperationsAgentSession({
        runtime: w.world.runtime,
        companyId: COMPANY,
        personHeaders: { cookie: 'northstar-demo-actor=manager' },
        immediateEdits: [],
        approve: async (card) => {
          assert.match(card.steps[0]!.effect, /CAD 235\.20/u);
          assert.deepEqual(card.steps[0]!.review?.rows, newRows);
          return true;
        },
      });
      const lookup = await agent.call('erp_query', {
        queryId: 'custom_fee_note_get',
        arguments: { recordId: agentDraft },
      });
      assert.equal(lookup.isError, false, JSON.stringify(lookup));
      const planned = await agent.call('erp_plan', {
        intents: [{ operationId: ISSUE_NOTE, target: agentDraft }],
      });
      const planId = (planned.content as { planId?: string }).planId;
      assert.ok(planId, JSON.stringify(planned.content));
      assert.equal(await previews(), 3, 'approval must display one plan');
      const executed = await agent.call('erp_execute', {
        planId,
        executionIdempotencyKey: randomUUID(),
      });
      assert.deepEqual(
        await legs(agentDraft),
        await legs(id),
        JSON.stringify(executed.content),
      );
      assert.equal(await previews(), 3, 'agent execution fetched a new plan');
      const second = randomUUID();
      assert.equal(
        await outcome(
          w.world.invoke('legal_entity_create', {
            recordId: second,
            relations: {},
            values: {
              'northstar.app:field.legal_entity_name': 'Second',
              'northstar.app:field.legal_entity_code': 'TWO',
              'northstar.app:field.legal_entity_is_default': false,
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
            },
          }),
        ),
        'succeeded',
      );
      const foreign = await manual('TEST-GST-PST', undefined, second);
      const permission = await w.world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) => {
          const { parsePinnedOperationCatalog } =
            await import('../../packages/runtime/src/semantic-operation-gateway.js');
          return parsePinnedOperationCatalog(
            view.projections.operation.payload,
          ).find((op) => op.operationId === ISSUE_NOTE)!.permissionId;
        },
      );
      const issuer = await w.world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (v) => v.principalId,
      );
      const scoped = randomUUID();
      await w.pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3',
        [w.tenant, w.environment, permission],
      );
      await w.pool.query(
        "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'issue_review_clerk')",
        [w.tenant, w.environment, scoped],
      );
      await w.pool.query(
        'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
        [w.tenant, w.environment, scoped, permission, NOTE],
      );
      await w.pool.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
        [w.tenant, w.environment, issuer, scoped, COMPANY],
      );
      const owned = await manual();
      assert.match(
        (await task(w, owned)).html,
        /Total CAD 235\.20/u,
        'a scoped issuer cannot see the owned draft',
      );
      const denied = await task(w, foreign, {}, second);
      assert.doesNotMatch(
        denied.html,
        /name="confirmationGrant"|235\.20|GST payable/u,
      );
      assert.doesNotMatch(
        (await task(w, foreign, {}, COMPANY)).html,
        /name="confirmationGrant"|235\.20/u,
      );
    },
  );
});
test('tax-only Issue requires tax read and confirms the grand total', async () => {
  await withBillingDraftsWorld(
    'tax-only-review',
    {
      tax: 'receivable',
      lines: [{ componentId: 'time', taxCode: { code: 'TEST-GST-PST' } }],
    },
    { daily: '30' },
    async (w) => {
      const taxCatalog = await prepareTaxCatalog(w);
      const id = await issueDraftFixture(w).manual();
      const manager = await w.world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (v) => v.principalId,
      );
      await w.pool.query(
        "UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id='northstar.tax:permission.document_tax_read' AND revoked_at IS NULL",
        [w.tenant, w.environment],
      );
      const denied = await task(w, id);
      assert.doesNotMatch(
        denied.html,
        /name="confirmationGrant"|235\.20|210\.00/u,
      );
      const rid = randomUUID();
      await w.pool.query(
        "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'issue_tax_reader')",
        [w.tenant, w.environment, rid],
      );
      await w.pool.query(
        "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.tax:permission.document_tax_read','northstar.tax:capability.tax_catalog')",
        [w.tenant, w.environment, rid],
      );
      await w.pool.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
        [w.tenant, w.environment, manager, rid, COMPANY],
      );
      const page = await task(w, id);
      assert.match(page.html, /Total CAD 235\.20/u, page.html.slice(0, 1500));
      assert.match(page.html, /Subtotal CAD 210\.00/u);
      assert.deepEqual(table(page.html), [
        ['ca-bc.pst', '14.70', '0.00'],
        ['ca.gst', '10.50', '0.00'],
      ]);
      // A revision-only change still requires a new click on the same total.
      const { rows: storedLine } = await w.pool.query<{
        recordId: string;
        revision: number;
      }>(
        `SELECT record_id AS "recordId", revision::int FROM ${w.physical(NOTE_LINES).table} WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
        [w.tenant, w.environment],
      );
      assert.equal(storedLine.length, 1);
      assert.equal(
        await outcome(
          w.world.invoke('custom_fee_note_lines_update', {
            recordId: storedLine[0]!.recordId,
            expectedRevision: storedLine[0]!.revision,
            patch: { [line('tax_code')]: 'TEST-GST-PST-ALIAS' },
          }),
        ),
        'succeeded',
      );
      const updated = await task(w, id, confirmation(page.html));
      assert.match(updated.html, /issue details changed/u);
      assert.deepEqual(table(updated.html), table(page.html));
      await task(w, id, confirmation(updated.html));
      assert.equal(
        (
          await w.pool.query(
            'SELECT grand_total::text AS total FROM platform.document_tax_assessments WHERE record_id=$1',
            [id],
          )
        ).rows[0]?.total,
        '235.20',
      );

      const next = await issueDraftFixture(w).manual();
      const previous = await task(w, next);
      await taxCatalog.version('TEST-GST-PST', '2025-12-01', []);
      const rerated = await task(w, next, confirmation(previous.html));
      assert.match(rerated.html, /issue details changed/u);
      assert.match(rerated.html, /Total CAD 210\.00/u);
      assert.equal(
        (
          await w.pool.query(
            'SELECT 1 FROM platform.document_tax_assessments WHERE record_id=$1',
            [next],
          )
        ).rowCount,
        0,
        'a stale tax total was assessed before the new click',
      );
      await task(w, next, confirmation(rerated.html));
      assert.equal(
        (
          await w.pool.query(
            'SELECT grand_total::text AS total FROM platform.document_tax_assessments WHERE record_id=$1',
            [next],
          )
        ).rows[0]?.total,
        '210.00',
      );
    },
  );
});
