// postgres-suite: postgres-65 (estimate 626 s)
import '../helpers/use-orders-design.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openReviewKinds } from '../../apps/api/src/staff-customize.js';
import {
  assistantModelFrom,
  limitedModel,
  type StaffAssistant,
} from '../../apps/api/src/staff-assistant.js';
import { assistantSpending } from '../../packages/postgres-provider/src/assistant-spending.js';
import { ASSISTANT_HELPED_SENTENCE } from '../../packages/postgres-provider/src/release-diff-binding.js';
import { PLAIN_PRICES, setLimit, spent } from '../helpers/staff-chat-client.js';
import { runStaffKindsCommand } from '../../apps/api/src/staff-open-kinds.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { DraftingModel } from '../../packages/customization/src/index.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import {
  previewPaths,
  staffPreviewSnapshot,
  withoutSeatAuthor,
} from '../helpers/staff-builder-preview.js';
import {
  field,
  ownerSession,
  sessionFor,
  transport,
} from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const LOCATION = ns + 'entity.location';
const ORDER = ns + 'entity.purchase_order';
const PAGE = '/?customize';
const REFUSED = /data-customize-refusal="CUSTOMIZE_KIND_NOT_OPEN"/u;
const NO_SUCH_ACTION = /That is not something this screen can do\./u;

const saved = async (f: BrowserStaffFixture) =>
  (
    await f.pool.query<{
      author: string;
      channel: string;
      kind: string;
      change: unknown;
      patch: string;
    }>(
      `SELECT authored_by::text AS author, channel, patch_kind AS kind,
              patch_id::text AS patch, convert_from(payload,'UTF8')::jsonb AS change
         FROM platform.customization_patches
        WHERE tenant_id=$1 AND environment_id=$2 ORDER BY created_at`,
      [f.realm.tenantId, f.realm.environmentId],
    )
  ).rows;

const requested = async (f: BrowserStaffFixture) =>
  (
    await f.pool.query<{ patch: string; status: string }>(
      `SELECT patch_id::text AS patch, status
         FROM platform.staff_customize_review_requests
        WHERE tenant_id=$1 ORDER BY requested_at`,
      [f.realm.tenantId],
    )
  ).rows;

/** A signed-in person's own posts: their cookie and their form token. */
function person(f: BrowserStaffFixture, handle: string) {
  const visit = transport(f, handle);
  return {
    visit,
    open: (path = PAGE) => visit(path),
    post: (form: Record<string, string>) =>
      visit(PAGE, new URLSearchParams({ _csrf: csrf(handle), ...form })),
  };
}

const NEW_FIELD = {
  action: 'draft',
  kind: 'addField',
  entity: LOCATION,
  field_1_label: 'Dock code',
  field_1_type: 'text',
};
/** Every action the local demo's page has that this server must not have. */
const DECISIONS: readonly Record<string, string>[] = [
  // Pasted changes are not taken here either.
  {
    action: 'shareImport',
    change: JSON.stringify({
      kind: 'requireApproval',
      entity: ORDER,
      action: 'Release order',
    }),
  },
  { action: 'shareDraft', change: '{}' },
  { action: 'approve' },
  { action: 'activate' },
  { action: 'reverify', attemptId: 'a', fence: '1' },
  { action: 'revert', attemptId: 'a', fence: '1' },
  { action: 'rollback', releaseId: 'r', fence: '1' },
];

test('the signed-in Customize page drafts and sends as the person, and has no approve, activate, recover or roll back', async () => {
  await withStaffBrowser(
    async (f) => {
      const handle = await ownerSession(f);
      const owner = person(f, handle);
      const principal = (
        await f.pool.query<{ id: string }>(
          `SELECT principal_id::text AS id FROM platform.staff_accounts
            WHERE tenant_id=$1 AND display_name='Pilot owner'`,
          [f.realm.tenantId],
        )
      ).rows[0]!.id;

      // 1. The page offers the open kind it has a form for, and no other.
      const opened = await owner.open();
      assert.equal(opened.status, 200, opened.html);
      assert.match(opened.html, /data-customize-form="addField"/u);
      assert.deepEqual(
        [...opened.html.matchAll(/name="kind" value="([^"]+)"/gu)].map(
          (match) => match[1],
        ),
        ['addField'],
        'a kind that is not open is offered',
      );
      assert.doesNotMatch(
        opened.html,
        /data-customize-action="(?:approve|activate|reverify|revert|rollback)"|field_2_label|shareImport|data-customize-form="ask"/u,
      );
      // The Builder's own Customize page leads here.
      const builder = await owner.open(previewPaths(f).builder);
      assert.match(builder.html, /<a href="\/\?customize">All your changes/u);

      // 2. Posted by hand, a closed kind records nothing.
      const before = await staffPreviewSnapshot(f);
      for (const [what, form] of Object.entries({
        'a record type': {
          action: 'draft',
          kind: 'addRecordType',
          label: 'Vans',
          field_1_label: 'Name',
          field_1_type: 'text',
        },
        'a set of open kinds': { ...NEW_FIELD, field_2_label: 'Bay' },
      })) {
        const refused = await owner.post(form as Record<string, string>);
        assert.match(refused.html, REFUSED, what + ' was not refused');
      }
      const editor = await owner.open(
        PAGE + '=&arrange=' + ns + 'surface.location_list',
      );
      assert.match(editor.html, REFUSED, 'a closed editor opened');

      // 3. The four decisions do not exist, whatever is posted.
      for (const form of DECISIONS) {
        const answer = await owner.post({ ...form, patchId: f.locationId });
        assert.match(
          answer.html,
          NO_SUCH_ACTION,
          'the page answered a posted ' + form.action,
        );
      }
      assert.deepEqual(await staffPreviewSnapshot(f), before);
      // Another site, or no form token: refused at the door.
      const body = new URLSearchParams({ _csrf: csrf(handle), ...NEW_FIELD });
      assert.equal(
        (await owner.visit(PAGE, body, { 'sec-fetch-site': 'cross-site' }))
          .status,
        403,
      );
      assert.equal(
        (await owner.visit(PAGE, new URLSearchParams(NEW_FIELD))).status,
        403,
      );
      assert.deepEqual(await staffPreviewSnapshot(f), before);

      // 4. A field is saved under the person's own name, not the server's.
      const drafted = await owner.post(NEW_FIELD);
      assert.equal(drafted.status, 200, drafted.html);
      assert.match(drafted.html, /Dock code/u);
      const [first, ...others] = await saved(f);
      assert.deepEqual(others, []);
      assert.equal(first!.author, principal, 'the author is not the person');
      assert.equal(first!.channel, 'visualBuilder');
      assert.doesNotMatch(
        drafted.html,
        /data-customize-action="(?:approve|activate)"/u,
      );
      for (const form of DECISIONS)
        assert.match(
          (await owner.post({ ...form, patchId: first!.patch })).html,
          NO_SUCH_ACTION,
          form.action,
        );

      // 5. Someone else neither sees, opens nor sends it.
      // They may change the application too, so only the change is not theirs.
      const second = await anotherApprover(f.pool, {
        tenantId: f.realm.tenantId,
        environmentId: f.realm.environmentId,
      });
      await f.pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT tenant_id,environment_id,role_id,$3,$4
           FROM platform.current_policy_memberships
          WHERE tenant_id=$1 AND principal_id=$2`,
        [
          f.realm.tenantId,
          second,
          'northstar.runtime:permission.customize_author',
          'northstar.runtime:customization.application',
        ],
      );
      const other = person(f, await sessionFor(f, second));
      assert.equal((await other.open()).status, 200);
      // A second approver joined since: access changed, so what was shown
      // before is read again before it is sent.
      const old = await owner.post({
        action: 'sendReview',
        reviewToken: field(drafted.html, 'reviewToken'),
      });
      assert.match(old.html, /CUSTOMIZE_DRAFT_STALE/u);
      const list = await owner.open();
      assert.match(list.html, /data-patch-state="drafted"/u);
      const again = await owner.post({
        action: 'reviewChange',
        patchId: first!.patch,
      });
      assert.match(again.html, /Dock code/u);
      const token = field(again.html, 'reviewToken');
      const stolen = await other.post({
        action: 'sendReview',
        reviewToken: token,
      });
      assert.match(
        stolen.html,
        /CUSTOMIZE_DRAFT_STALE/u,
        "another person's token was accepted",
      );
      const altered = await owner.post({
        action: 'sendReview',
        reviewToken: token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'),
      });
      assert.match(altered.html, /CUSTOMIZE_DRAFT_STALE/u);
      assert.deepEqual(await requested(f), []);

      // 6. Its author sends it.
      const sent = await owner.post({
        action: 'sendReview',
        reviewToken: token,
      });
      assert.match(sent.html, /data-customize-result="sent"/u);
      assert.deepEqual(await requested(f), [
        { patch: first!.patch, status: 'PREPARED' },
      ]);
      assert.match(
        (await owner.open()).html,
        /data-review-request="PREPARED"/u,
      );

      // 7. The installer's command opens a kind: its form is there, and the
      // change passes the page, the worker and SQL. Closed again: refused.
      const kinds = (mode: 'open-kinds' | 'close-kinds') =>
        runStaffKindsCommand(
          mode,
          f.realm,
          ['--ruling', "test ruling: the owner's yes, Q1", 'arrangeLayout'],
          () => Promise.resolve(f.review!.databaseUrl('postgres')),
          () => undefined,
        );
      const listPage = PAGE + '=&arrange=' + ns + 'surface.location_list';
      assert.match((await owner.open(listPage)).html, REFUSED);
      await kinds('open-kinds');
      assert.match(
        (await owner.open()).html,
        /data-customize-form="arrangeLayout"/u,
        'an opened kind has no form',
      );
      const columns = await owner.open(listPage);
      const arrange = {
        ...Object.fromEntries(
          [
            ...columns.html.matchAll(
              /<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gu,
            ),
          ].map((match) => [match[1]!, match[2]!]),
        ),
        column_1_label: 'Depot',
      };
      const arranged = await owner.post(arrange);
      assert.match(arranged.html, /data-customize-result="drafted"/u);
      const went = await owner.post({
        action: 'sendReview',
        reviewToken: field(arranged.html, 'reviewToken'),
      });
      assert.match(went.html, /data-customize-result="sent"/u, went.html);
      assert.equal((await requested(f)).at(-1)!.status, 'PREPARED');
      await kinds('close-kinds');
      assert.match(
        (await owner.post({ ...arrange, column_1_label: 'Site' })).html,
        REFUSED,
        'a kind closed again was drafted',
      );
      assert.equal((await saved(f)).length, 2);

      // 8. The right to change the application ends: the page is gone.
      await withoutSeatAuthor(f);
      const ended = await owner.open();
      assert.equal(ended.status, 403, 'the page was served without the right');
      assert.doesNotMatch(ended.html, /Dock code|data-customize-form/u);
      const late = await owner.post({
        ...NEW_FIELD,
        field_1_label: 'Too late',
      });
      assert.equal(late.status, 403);
      assert.equal((await saved(f)).length, 2);
    },
    { drafts: true, customize: {} },
  );
});

test('with the setting absent the page is not served and nothing posted to it does anything', async () => {
  await withStaffBrowser(
    async (f) => {
      const handle = await ownerSession(f);
      const owner = person(f, handle);
      const before = await staffPreviewSnapshot(f);
      const page = await owner.open();
      assert.doesNotMatch(
        page.html,
        /data-customize-screen/u,
        'the page is served although nobody switched it on',
      );
      for (const form of [
        NEW_FIELD,
        { action: 'ask', request: 'Add a field' },
        { action: 'sendReview', reviewToken: 'x' },
        ...DECISIONS,
      ])
        assert.doesNotMatch(
          (await owner.post(form)).html,
          /data-customize-screen/u,
          form.action,
        );
      // SALES-TAX-T2: the sample's ten built-in tax codes are taken out,
      // so the list is empty and only the server's rule can keep it.
      const release = (
        await f.pool.query<{ id: string }>(
          'SELECT release_id AS id FROM platform.active_release_pointers WHERE tenant_id = $1',
          [f.realm.tenantId],
        )
      ).rows[0]!.id;
      const client = await f.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('session_replication_role','replica',true)",
          [f.realm.tenantId, f.realm.environmentId],
        );
        const table = (
          await client.query<{ name: string }>(
            `SELECT v->>'physicalTableName' AS name FROM jsonb_array_elements(
               north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.storage-target')->'entities') v
              WHERE v->>'entityId' = $2`,
            [release, ns + 'entity.tax_code'],
          )
        ).rows[0]!.name;
        const gone = await client.query(
          `DELETE FROM north_star_module.${client.escapeIdentifier(table)}`,
        );
        assert.equal(gone.rowCount, 10);
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      const builder = await owner.open(previewPaths(f).builder);
      assert.equal(builder.status, 200);
      assert.doesNotMatch(builder.html, /All your changes/u);
      // SALES-TAX-T2: the Sales tax page is not on this server, for the owner
      // either; the built-in list stays in the menu, although it is empty.
      const tax = '/?salesTax';
      const start = await owner.open('/');
      const home = start.location ? await owner.open(start.location) : start;
      const asked = await owner.open(tax);
      for (const { html } of [home, builder, asked])
        assert.doesNotMatch(html, /Sales tax|data-tax-/u);
      assert.match(builder.html, /surface\.tax_code_list/u);
      const posted = await owner.visit(
        tax,
        new URLSearchParams({
          _csrf: csrf(handle),
          taxForm: 'place',
          taxStep: 'review',
          label: 'Place 9',
        }),
      );
      assert.doesNotMatch(posted.html, /data-tax-/u);
      const reviews = await f.pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM platform.tax_catalog_reviews',
      );
      assert.equal(reviews.rows[0]!.n, 0);
      assert.deepEqual(await staffPreviewSnapshot(f), before);
    },
    { drafts: true },
  );
});

/** Chooses its kinds, then proposes each change in turn. */
function describing(
  changes: readonly Record<string, unknown>[],
  turns: unknown[],
  kinds: readonly string[] = ['requireApproval'],
): DraftingModel {
  let next = 0;
  return {
    modelId: 'scripted',
    next(turn) {
      turns.push(structuredClone(turn));
      const tool = turn.tools[0]!.name;
      return Promise.resolve({
        text: '',
        toolCalls: [
          {
            id: 'c' + String(turns.length),
            name: tool,
            input:
              tool === 'choose_customization_kinds'
                ? { kinds }
                : changes[Math.min(next++, changes.length - 1)],
          },
        ],
      });
    },
  };
}

test('"Describe a change" sends names only, keeps to the open kinds, and only the person sends its draft', async (t) => {
  const turns: unknown[] = [];
  const approval = {
    kind: 'requireApproval',
    entity: ORDER,
    action: 'Release order',
  };
  let model = describing([approval], turns);
  let counted: ReturnType<StaffAssistant['draftingModel']> | undefined;
  let open = openReviewKinds();
  await withStaffBrowser(
    async (f) => {
      const handle = await ownerSession(f);
      const owner = person(f, handle);
      // Record values this company holds: none of them may leave.
      const values = (
        await f.pool.query<Record<string, unknown>>(
          `SELECT * FROM north_star_module.${f.locationTable}`,
        )
      ).rows
        .flatMap((row) => Object.values(row))
        .filter(
          (value): value is string =>
            typeof value === 'string' && value.length > 5,
        )
        .filter((value) => !value.startsWith(ns));
      assert.ok(values.includes('North depot'), 'no record value is planted');

      const opened = await owner.open();
      assert.match(opened.html, /data-customize-form="ask"/u);
      assert.match(opened.html, /sent to the AI provider this company uses/u);
      const ask = (request: string) => owner.post({ action: 'ask', request });
      const drafted = await ask('Releasing an order needs an approval');
      assert.equal(drafted.status, 200, drafted.html);
      assert.match(drafted.html, /data-customize-result="drafted"/u);

      // What left: the words, and the names of records, moves and stages.
      const told = JSON.stringify(turns);
      assert.match(told, /Releasing an order needs an approval/u);
      assert.ok(told.includes(ORDER) && told.includes('Release order'));
      for (const value of values)
        assert.ok(!told.includes(value), 'a record value left: ' + value);
      const { tenantId, environmentId } = f.realm;
      for (const id of [tenantId, environmentId, 'Pilot owner'])
        assert.ok(!told.includes(id), 'who is asking left');
      for (const { system } of turns as { system: string }[])
        assert.doesNotMatch(
          system,
          /Staff roles|Posting targets|Report sources[^\n]*\n\{|Validation targets/u,
          'more than names left',
        );

      // Saved as the assistant's, by this person; nothing is sent by itself.
      const [row, ...others] = await saved(f);
      assert.deepEqual(others, []);
      assert.equal(row!.channel, 'conversationalAi');
      assert.deepEqual(row!.change, approval);
      assert.deepEqual(await requested(f), []);
      const sent = await owner.post({
        action: 'sendReview',
        reviewToken: field(drafted.html, 'reviewToken'),
      });
      assert.match(sent.html, /data-customize-result="sent"/u, sent.html);
      assert.deepEqual(await requested(f), [
        { patch: row!.patch, status: 'PREPARED' },
      ]);
      // Its reviewer reads who helped (SIGNIN-KEY-1).
      const { rows: reviewed } = await f.pool.query<{ diff: string }>(
        'SELECT reviewed_diff AS diff FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1',
        [row!.patch],
      );
      assert.ok(
        reviewed[0]!.diff.startsWith(ASSISTANT_HELPED_SENTENCE),
        'the reviewer is not told that the assistant wrote it',
      );

      // A model that proposes a closed kind anyway saves nothing.
      model = describing(
        [
          {
            kind: 'addField',
            entity: LOCATION,
            field: { label: 'Bay', type: 'text' },
          },
        ],
        turns,
      );
      const refused = await ask('Add a bay to locations');
      assert.match(refused.html, /data-customize-result="refused"/u);
      assert.equal((await saved(f)).length, 1);

      // The provider fails: a plain sentence, never its own words.
      const scripted = model;
      model = {
        modelId: 'failing',
        next: () => Promise.reject(new Error('secret provider detail')),
      };
      const failed = await ask('Releasing an order needs an approval');
      assert.match(failed.html, /The assistant is not available right now/u);
      assert.doesNotMatch(failed.html, /secret provider detail/u);
      const asked = turns.length;
      model = scripted;
      assert.match(
        (await ask('x'.repeat(2001))).html,
        /data-customize-refusal="CUSTOMIZE_REQUEST_LENGTH"/u,
      );
      assert.equal(turns.length, asked, 'an overlong request was sent');
      // Access changes while the model answers: nothing is saved.
      const slow = describing([{ ...approval, action: 'Close order' }], turns);
      model = {
        modelId: 'slow',
        next: async (turn) => {
          await anotherApprover(f.pool, { tenantId, environmentId });
          return slow.next(turn);
        },
      };
      const late = await ask('Closing an order needs an approval');
      assert.match(late.html, /CUSTOMIZE_DRAFT_STALE/u);
      assert.equal((await saved(f)).length, 1);

      // Opened, a kind gets its form and saves under the person; the staff
      // worker's own list is the second wall and still refuses to review it.
      open = { byPerson: ['arrangeLayout'], byAssistant: [], inSet: [] };
      const wider = await owner.open();
      assert.match(wider.html, /data-customize-form="arrangeLayout"/u);
      assert.doesNotMatch(
        wider.html,
        /data-customize-form="(?:addField|ask)"/u,
      );
      const columns = await owner.open(
        PAGE + '=&arrange=' + ns + 'surface.location_list',
      );
      assert.equal(columns.status, 200, columns.html);
      const form = Object.fromEntries(
        [
          ...columns.html.matchAll(
            /<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gu,
          ),
        ].map((match) => [match[1]!, match[2]!]),
      );
      const arranged = await owner.post({ ...form, column_1_label: 'Depot' });
      assert.match(
        arranged.html,
        /data-customize-result="drafted"/u,
        arranged.html,
      );
      assert.equal((await saved(f))[1]!.channel, 'visualBuilder');
      const unsent = await owner.post({
        action: 'sendReview',
        reviewToken: field(arranged.html, 'reviewToken'),
      });
      assert.match(unsent.html, /data-customize-result="refused"/u);
      assert.equal((await requested(f)).length, 1);
      open = openReviewKinds();

      // Saved, and its send token read, while its type could still be read.
      const early = await owner.post(NEW_FIELD);
      const earlyToken = field(early.html, 'reviewToken');
      const earlyPatch = (await saved(f))[2]!.patch;

      // A record type the author may not read is not named to the model.
      const hidden = await f.pool.query(
        `UPDATE platform.current_policy_permission_grants g
            SET revoked_at=clock_timestamp()
           FROM platform.current_policy_roles r
          WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
            AND g.tenant_id=$1 AND g.environment_id=$2 AND g.revoked_at IS NULL
            AND g.permission_id ~ ':permission\\.location_read'`,
        [tenantId, environmentId],
      );
      assert.ok(hidden.rowCount! > 0);
      const from = turns.length;
      model = describing([approval], turns);
      await ask('Releasing an order needs an approval');
      assert.ok(turns.length > from);
      assert.ok(
        !JSON.stringify(turns.slice(from)).includes(LOCATION),
        'a record type the person may not read was named',
      );
      assert.ok(!(await owner.open()).html.includes(LOCATION + '"'));

      // Posted by hand, that type answers exactly like one that is not there,
      // and the older saved change on it is neither listed, opened nor sent.
      const rowsBefore = await saved(f);
      const answers: string[] = [];
      const started = Date.now();
      for (const entity of [LOCATION, ns + 'entity.not_there']) {
        const answer = await owner.post({ ...NEW_FIELD, entity });
        assert.match(
          answer.html,
          /There is no such record type here\./u,
          'a type the person may not read was drafted on',
        );
        assert.doesNotMatch(answer.html, /Location|reviewToken/u);
        answers.push(answer.html.replace(/name="erp-csrf"[^>]*>/u, ''));
      }
      t.diagnostic(`two refused posts took ${String(Date.now() - started)} ms`);
      assert.equal(answers[0], answers[1]);
      // The assistant's proposal meets the same wall: were its kind open and
      // the type readable, this very change would be saved.
      open = { byPerson: ['addField'], byAssistant: ['addField'], inSet: [] };
      model = describing(
        [
          {
            kind: 'addField',
            entity: LOCATION,
            field: { label: 'Gate', type: 'text' },
          },
        ],
        turns,
        ['addField'],
      );
      const named = await ask('Add a gate');
      assert.match(
        named.html,
        /data-customize-result="refused"/u,
        'the assistant drafted on a type the person may not read',
      );
      assert.doesNotMatch(named.html, /Location/u);
      open = openReviewKinds();
      const list = (await owner.open()).html;
      for (const { patch } of rowsBefore.slice(1))
        assert.ok(!list.includes(patch), 'a change on that type is listed');
      const reopened = await owner.post({
        action: 'reviewChange',
        patchId: earlyPatch,
      });
      assert.match(
        reopened.html,
        /This saved change is unavailable/u,
        'a saved change on a type the person may not read was opened',
      );
      const sentLate = await owner.post({
        action: 'sendReview',
        reviewToken: earlyToken,
      });
      assert.match(sentLate.html, /data-customize-result="refused"/u);
      assert.doesNotMatch(sentLate.html, /Location|Dock code/u);
      assert.equal((await requested(f)).length, 1);
      assert.deepEqual(await saved(f), rowsBefore);

      // SIGNIN-KEY-1: each call is the signed-in person's, counted against the
      // company's limit first. Without one, or with 0, none is made, and the
      // page says why.
      let calls = 0;
      counted = assistantModelFrom((actor) =>
        limitedModel(
          {
            modelId: 'made-up',
            next: () => {
              calls += 1;
              return Promise.resolve({
                text: 'I cannot.',
                toolCalls: [],
                stop: 'end',
                usage: {
                  inputTokens: 30,
                  outputTokens: 12,
                  cacheReadTokens: 0,
                  cacheWriteTokens: 0,
                },
              });
            },
          },
          PLAIN_PRICES,
          100,
          assistantSpending(f.review!.runtime),
        )(actor, 'change'),
      );
      for (const limit of [undefined, 0]) {
        if (limit !== undefined) await setLimit(f, limit);
        const closed = await ask('Releasing an order needs an approval');
        assert.match(
          closed.html,
          /no monthly spending limit is set, so nothing was sent/u,
          'the page does not say why the assistant is closed',
        );
        assert.doesNotMatch(closed.html, /not available right now/u);
        assert.equal(calls, 0, 'a call was made without a limit');
      }
      await setLimit(f, 50_000_000);
      await ask('Releasing an order needs an approval');
      assert.ok(calls > 0);
      const { principal_id: owns } = (
        await f.pool.query<{ principal_id: string }>(
          'SELECT DISTINCT authored_by AS principal_id FROM platform.customization_patches WHERE patch_id=$1',
          [row!.patch],
        )
      ).rows[0]!;
      assert.deepEqual(
        [
          ...new Set(
            (await spent(f)).map((c) => [c.purpose, c.principal_id].join()),
          ),
        ],
        ['change,' + owns],
        'a call was not counted as this person’s',
      );
      assert.equal((await spent(f)).length, calls);
    },
    {
      drafts: true,
      customize: {
        describe: (actor) => counted?.(actor) ?? Promise.resolve(model),
        openKinds: () => Promise.resolve(open),
      },
    },
  );
});
