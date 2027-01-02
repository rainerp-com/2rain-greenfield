import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SPEAKS_FOR_ITSELF,
  patchFromForm,
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  leadWithVerificationSentence,
  VERIFICATION_REFUSAL_SENTENCES,
} from '../../packages/postgres-provider/src/verification-leftovers.js';
import { templatePatchFromForm } from '../../apps/web/src/document-template-form.js';
import type { DocumentTemplateRevision } from '../../packages/canonical-model/src/document-template-schema.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';

const patchId = '11111111-1111-4111-8111-111111111111';

function fakeService(calls: string[]): CustomizeScreenService {
  return {
    activate: (id) => {
      calls.push(`activate ${id}`);
      return Promise.resolve({
        releaseId: 'r' as never,
        releaseRoot: 'a'.repeat(64),
        status: 'activated',
      });
    },
    approve: (id) => {
      calls.push(`approve ${id}`);
      return Promise.resolve({
        activationAttemptId: 'x' as never,
        renderedDiff: 'New record type "Equipment" with 1 field:',
        status: 'approved',
      });
    },
    draft: (input, channel) => {
      calls.push(`draft ${channel} ${JSON.stringify(input)}`);
      const parsed = parseCustomizationPatch(input);
      if (parsed.status === 'unsupported') {
        return Promise.resolve({
          message: parsed.message,
          missingCapability: parsed.missingCapability,
          status: 'unsupported',
        });
      }
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: patchId as never,
        releaseId: 'r' as never,
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff:
          'New record type "Equipment" with 1 field:\n  - Name (text, required)',
        revisionId: 'v' as never,
        reused: false,
        status: 'drafted',
      });
    },
    recover: (mode, expected) => {
      calls.push(`${mode} ${expected.attemptId} ${expected.fence}`);
      return Promise.resolve({ releaseRoot: 'a'.repeat(64) });
    },
    rollback: () => {
      calls.push('rollback');
      return Promise.resolve({
        releaseId: 'r' as never,
        releaseRoot: 'a'.repeat(64),
        status: 'rolledBack',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 2,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r' as never,
        activeReleaseRoot: 'a'.repeat(64),
        patches: [],
      }),
    targets: () =>
      Promise.resolve({
        choiceFields: [],
        lists: [
          {
            columns: [
              { fieldId: 'northstar.app:field.location_code', label: 'Code' },
              { fieldId: 'northstar.app:field.location_name', label: 'Name' },
            ],
            label: 'Location list',
            surfaceId: 'northstar.app:surface.location_list',
          },
        ],
        recordTypes: [
          {
            entityId: 'northstar.app:entity.party',
            label: 'Party',
            tenantAuthored: false,
          },
        ],
      }),
  };
}

test('the Customize screen offers the four kinds and the live state', async () => {
  const response = await renderCustomizeScreen(
    fakeService([]),
    'http://local/?customize',
    null,
  );
  assert.equal(response.statusCode, 200);
  for (const kind of [
    'addRecordType',
    'addField',
    'addChoice',
    'arrangeLayout',
  ]) {
    assert.match(
      response.html,
      new RegExp(`data-customize-form="${kind}"|A new choice`, 'u'),
    );
  }
  assert.match(
    response.html,
    /The standard application, with no customizations/u,
  );
  assert.match(
    response.html,
    /<header[^>]*>.*Back to the application.*<h1>Customize this application<\/h1>.*<\/header>/u,
  );
  assert.match(response.html, /href="#record-types-fields"/u);
  assert.match(
    response.html,
    /Price lines from the catalog <input name="priced_quantity"/u,
  );
  assert.match(
    response.html,
    /<section[^>]+id="record-types-fields"><h3>Record types and fields<\/h3><form method="post" data-customize-form="addRecordType"><fieldset class="panel"><legend>A new record type<\/legend>/u,
  );
  assert.doesNotMatch(response.html, /<script/u);
});

test('Customize shows a drafted instant in local display format and retains the ISO value', async () => {
  const createdAt = '2026-11-29T07:45:00.000Z';
  const service = fakeService([]);
  const response = await renderCustomizeScreen(
    {
      ...service,
      async status() {
        return {
          ...(await service.status()),
          patches: [
            {
              createdAt,
              patchId,
              kind: 'addField',
              displayLabel: 'Reference',
              state: 'drafted',
            },
          ],
        };
      },
    },
    '/?customize',
    null,
  );
  const expectedLocalTime = new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(createdAt));
  const row = response.html.match(
    /<tr[^>]+data-patch-state="drafted"[^>]*>.*?<\/tr>/su,
  )?.[0];
  assert.ok(row);
  assert.ok(
    row.includes(`<time datetime="${createdAt}">${expectedLocalTime}</time>`),
  );
});

test('Customize history says a change was approved by its own author (SOLE-OWNER-APPROVAL-1 ruling 5)', async () => {
  const service = fakeService([]);
  const response = await renderCustomizeScreen(
    {
      ...service,
      async status() {
        return {
          ...(await service.status()),
          patches: [
            {
              createdAt: '2026-12-20T07:00:00.000Z',
              patchId,
              kind: 'addField',
              displayLabel: 'Reference',
              state: 'live',
              ownApproval: true,
            },
          ],
        };
      },
    },
    '/?customize',
    null,
  );
  const row = response.html.match(
    /<tr[^>]+data-patch-state="live"[^>]*>.*?<\/tr>/su,
  )?.[0];
  assert.ok(row);
  assert.match(
    row,
    /data-own-approval>· approved by its own author; nobody else checked it/u,
  );
});

test('Customize says it of a live workflow that nothing starts any more', async () => {
  const response = await renderCustomizeScreen(
    {
      ...fakeService([]),
      async workflows() {
        return [
          {
            workflowId: 'after-receiving',
            trigger: 'A goods receipt is posted',
            idle: true,
            grants: {
              queries: ['northstar.app:query.item_list'],
              operations: [],
            },
            body: 'sdk.sleep(2);',
          },
        ];
      },
    },
    'http://local/?customize',
    null,
  );
  assert.match(
    response.html,
    /Nothing starts this workflow any more\. Make one that starts on one of your own record types\./u,
  );
  assert.doesNotMatch(response.html, /this workflow may read/u);
});

test('Customize shows bound workflow source and grants read-only', async () => {
  const response = await renderCustomizeScreen(
    {
      ...fakeService([]),
      async workflows() {
        return [
          {
            workflowId: 'inspection-review',
            trigger: 'A goods receipt is posted',
            grants: {
              queries: ['northstar.app:query.receipt_items'],
              operations: ['northstar.app:operation.inspection_create'],
            },
            body: 'sdk.sleep(2); // <script>',
          },
        ];
      },
    },
    'http://local/?customize',
    null,
  );
  const section = response.html.match(
    /<section\b[^>]*\bdata-customize-workflows\b[^>]*>.*?<\/section>/su,
  )?.[0];
  assert.ok(section);
  assert.match(section, /A goods receipt is posted/u);
  assert.match(
    section,
    /may use the inspection create action and read receipt items/u,
  );
  assert.match(section, /northstar\.app:operation\.inspection_create/u);
  assert.match(section, /northstar\.app:query\.receipt_items/u);
  assert.match(section, /<code>sdk\.sleep\(2\); \/\/ &lt;script&gt;<\/code>/u);
  assert.doesNotMatch(section, /<(?:textarea|input|button|script)\b/u);
});

test('a workflow at rest says why on its card, and each is taken off beside the cards', async () => {
  const card = (workflowId: string, rests?: string) => ({
    workflowId,
    trigger: 'A posted goods receipt starts it.',
    grants: { queries: [], operations: [] },
    body: '',
    ...(rests && { rests }),
  });
  const { html } = await renderCustomizeScreen(
    {
      ...fakeService([]),
      workflows: () =>
        Promise.resolve([
          card('runs-on'),
          card('at-rest', '“Needs <service>” needs an approval of its own.'),
        ]),
    },
    'http://local/?customize',
    null,
  );
  assert.equal(html.match(/data-workflow-rests/gu)?.length, 1);
  assert.match(
    html,
    /It rests: nothing starts it\.<\/strong> “Needs &lt;service&gt;” needs an approval of its own\./u,
  );
  assert.deepEqual(
    [...html.matchAll(/name="takeOff" value="([^"]+)"/gu)].map(([, id]) => id),
    ['runs-on', 'at-rest'],
  );
});

test('adding fields to one record type uses a single review and keeps the single-field shape', async () => {
  const entity = 'northstar.app:entity.party';
  const first = {
    kind: 'addField',
    entity,
    field: { label: 'Contact', type: 'text' },
  };
  const submission = {
    kind: 'addField',
    action: 'draft',
    entity,
    field_1_label: 'Contact',
    field_2_label: ' ',
    field_2_type: 'text',
  };
  assert.deepEqual(patchFromForm(submission), first);
  const calls: string[] = [];
  const response = await renderCustomizeScreen(
    fakeService(calls),
    'http://local/?customize',
    {
      ...submission,
      field_3_label: 'Visits',
      field_3_type: 'number',
      field_6_label: 'Tier',
      field_6_type: 'choice',
      field_6_options: 'B, A',
    },
  );
  assert.equal(calls.length, 1);
  assert.match(calls[0]!, /^draft visualBuilder /u);
  const sent: unknown = JSON.parse(
    calls[0]!.slice('draft visualBuilder '.length),
  );
  assert.deepEqual(sent, {
    kind: 'changeSet',
    patches: [
      first,
      { kind: 'addField', entity, field: { label: 'Visits', type: 'number' } },
      {
        kind: 'addField',
        entity,
        field: { label: 'Tier', type: 'choice', options: ['B', 'A'] },
      },
    ],
  });
  assert.equal(parseCustomizationPatch(sent).status, 'parsed');
  assert.match(response.html, /data-customize-action="approve"/u);
});

test('an unfinished extra field stops the entire form before drafting', async () => {
  for (const partial of [
    { field_2_type: 'date' },
    { field_2_options: 'One, Two' },
    { field_2_unique: 'company' },
    { field_2_required: 'on' },
  ]) {
    const calls: string[] = [];
    const response = await renderCustomizeScreen(
      fakeService(calls),
      'http://local/?customize',
      {
        kind: 'addField',
        action: 'draft',
        entity: 'northstar.app:entity.party',
        field_1_label: 'Contact',
        field_2_label: ' ',
        ...partial,
      },
    );
    assert.deepEqual(calls, []);
    assert.match(response.html, /Enter a name for field 2/u);
  }
});

test('a described record type drafts as one typed patch and shows its plain diff with Approve', async () => {
  const calls: string[] = [];
  const response = await renderCustomizeScreen(
    fakeService(calls),
    'http://local/?customize',
    {
      action: 'draft',
      field_1_label: 'Name',
      field_1_type: 'text',
      field_2_label: 'Status',
      field_2_options: 'In service, Retired',
      field_2_type: 'choice',
      field_3_label: '',
      kind: 'addRecordType',
      label: 'Equipment',
    },
  );
  assert.equal(response.statusCode, 200);
  assert.match(response.html, /data-customize-result="drafted"/u);
  assert.match(
    response.html,
    /<section class="panel" data-customize-diff><h2>What this change does<\/h2><pre>New record type &quot;Equipment&quot; with 1 field:\n {2}- Name \(text, required\)<\/pre>/u,
  );
  assert.match(response.html, /data-customize-action="approve"/u);
  assert.equal(calls.length, 1);
  assert.match(calls[0]!, /^draft visualBuilder /u);
  const sent = JSON.parse(
    calls[0]!.replace(/^draft visualBuilder /u, ''),
  ) as unknown;
  const parsed = parseCustomizationPatch(sent);
  assert.equal(parsed.status, 'parsed');
  assert.deepEqual(sent, {
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Status', options: ['In service', 'Retired'], type: 'choice' },
    ],
    kind: 'addRecordType',
    label: 'Equipment',
  });
});

test('a failed setup warning preserves approval and a saved draft, including their next buttons', async (t) => {
  const calls: string[] = [];
  const logged = t.mock.method(console, 'error', () => undefined);
  const failed = () => Promise.reject(new Error('private design'));
  const service: CustomizeScreenService = {
    ...fakeService(calls),
    setupFindings: async () => ({
      state: 'checked',
      leftOut: 0,
      brings: [],
      stood: [],
      hints: [],
      cannotFollow: [],
      couldNotFollow: [],
    }),
    targets: failed,
  };
  const approved = await renderCustomizeScreen(service, '/?customize', {
    action: 'approve',
    patchId,
  });
  assert.match(approved.html, /data-customize-action="activate"/u);
  assert.match(approved.html, /data-setup-findings="notChecked"/u);
  assert.doesNotMatch(
    approved.html,
    /private design|data-customize-action="approve"/u,
  );
  assert.deepEqual(calls, [`approve ${patchId}`]);
  const drafted = await renderCustomizeScreen(
    { ...fakeService(calls), setupFindings: failed },
    '/?customize',
    {
      action: 'draft',
      kind: 'addRecordType',
      label: 'Equipment',
      field_1_label: 'Name',
      field_1_type: 'text',
    },
  );
  assert.match(drafted.html, /data-customize-result="drafted"/u);
  assert.match(drafted.html, /data-customize-action="approve"/u);
  assert.match(drafted.html, /data-setup-findings="notChecked"/u);
  assert.equal(calls.length, 2);
  assert.equal(logged.mock.callCount(), 2);
  assert.doesNotMatch(
    JSON.stringify(logged.mock.calls.map(({ arguments: args }) => args)),
    /private design/u,
  );
});

test('the setup warning has one deadline through the cure links after approval', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls: string[] = [];
  const service: CustomizeScreenService = {
    ...fakeService(calls),
    setupFindings: async () => {
      t.mock.timers.tick(2_500);
      return {
        state: 'checked',
        leftOut: 0,
        brings: [],
        stood: [],
        hints: [],
        cannotFollow: [],
        couldNotFollow: [],
      };
    },
    targets: () => {
      calls.push('targets');
      return new Promise(() => {});
    },
  };
  const page = renderCustomizeScreen(service, '/?customize', {
    action: 'approve',
    patchId,
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [`approve ${patchId}`, 'targets']);
  t.mock.timers.tick(500);
  const approved = await page;
  assert.match(approved.html, /data-customize-action="activate"/u);
  assert.match(approved.html, /data-setup-findings="notInTime"/u);
});

test('approve, activate and roll back each act once and say what happened', async () => {
  const calls: string[] = [];
  const service = fakeService(calls);
  const approved = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    {
      action: 'approve',
      patchId,
    },
  );
  assert.match(approved.html, /data-customize-action="activate"/u);
  const activated = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    {
      action: 'activate',
      patchId,
    },
  );
  assert.match(activated.html, /data-customize-result="activated"/u);
  const rolledBack = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    {
      action: 'rollback',
      releaseId: 'r',
      fence: '2',
    },
  );
  assert.match(rolledBack.html, /data-customize-result="rolledBack"/u);
  assert.match(rolledBack.html, /Every record entered under it is kept/u);
  assert.deepEqual(calls, [
    `approve ${patchId}`,
    `activate ${patchId}`,
    'rollback',
  ]);
});

test('a database conflict on Approve or Activate says pressing it again is safe, never the database words', async () => {
  // STORAGE-DEADLOCK-1: raw, and wrapped by another error.
  const raw = Object.assign(new Error('deadlock detected'), { code: '40P01' });
  for (const error of [raw, new Error('storage failed', { cause: raw })])
    for (const [action, label, says] of [
      ['approve', 'Approve', /Nothing was changed\. Pressing Approve again/u],
      ['activate', 'Activate', /Pressing Activate again is safe/u],
    ] as const) {
      const response = await renderCustomizeScreen(
        { ...fakeService([]), [action]: () => Promise.reject(error) },
        'http://local/?customize',
        {
          action,
          patchId,
          ...(action === 'approve' && { reviewedDigest: 'seen' }),
        } as never,
      );
      assert.equal(response.statusCode, 409);
      assert.match(response.html, says);
      assert.doesNotMatch(response.html, /deadlock|storage failed/u);
      assert.match(
        response.html,
        new RegExp(
          `data-customize-action="${action}".*>${label}</button>`,
          'u',
        ),
      );
      if (action === 'approve')
        assert.match(response.html, /name="reviewedDigest" value="seen"/u);
    }
  // BATCH-253: an earlier check's test records are named by their refusal,
  // even when a deadlock is what kept them from being cleared.
  assert.deepEqual(
    [...SPEAKS_FOR_ITSELF].sort(),
    Object.keys(VERIFICATION_REFUSAL_SENTENCES).sort(),
  );
  const named = leadWithVerificationSentence(
    Object.assign(new Error('Customer probe 7: deadlock detected'), {
      code: 'VERIFICATION_LEFTOVER_CLEANUP_FAILED',
      cause: raw,
    }),
  );
  for (const error of [
    named,
    Object.assign(new Error(named.message, { cause: raw }), {
      cleanupError: { code: 'VERIFICATION_CLEANUP_INCOMPLETE' },
    }),
  ]) {
    const left = await renderCustomizeScreen(
      { ...fakeService([]), approve: () => Promise.reject(error) },
      'http://local/?customize',
      { action: 'approve', patchId } as never,
    );
    assert.match(left.html, /left test records behind/u);
    assert.match(left.html, /Customer probe 7/u);
    assert.doesNotMatch(left.html, /Pressing Approve again is safe/u);
  }
  // A refusal of the change itself still speaks for itself.
  const refused = await renderCustomizeScreen(
    {
      ...fakeService([]),
      approve: () =>
        Promise.reject(
          Object.assign(new Error('Pick another label.'), {
            code: 'CUSTOMIZE_REFUSED',
          }),
        ),
    },
    'http://local/?customize',
    { action: 'approve', patchId } as never,
  );
  assert.match(refused.html, /Pick another label\./u);
});

test('an unsupported request is named and nothing is recorded', async () => {
  const response = await renderCustomizeScreen(
    fakeService([]),
    'http://local/?customize',
    { action: 'draft', kind: 'addWorkflow' },
  );
  assert.equal(response.statusCode, 422);
  assert.match(response.html, /data-customize-refusal="addWorkflow"/u);
  assert.match(response.html, /Nothing was recorded/u);
});

test('an arranged list becomes order, hide and relabel by field', () => {
  const patch = patchFromForm({
    column_1_field: 'northstar.app:field.location_code',
    column_1_hide: 'on',
    column_1_label: 'Code',
    column_1_position: '2',
    column_2_field: 'northstar.app:field.location_name',
    column_2_label: 'Location',
    column_2_position: '1',
    columns: '2',
    kind: 'arrangeLayout',
    surface: 'northstar.app:surface.location_list',
  });
  assert.deepEqual(patch, {
    hide: ['northstar.app:field.location_code'],
    kind: 'arrangeLayout',
    order: ['northstar.app:field.location_name'],
    relabel: [
      { field: 'northstar.app:field.location_name', label: 'Location' },
    ],
    surface: 'northstar.app:surface.location_list',
  });
  assert.equal(parseCustomizationPatch(patch).status, 'parsed');
});

test('Customize reports activation on another page until the operation settles', async () => {
  const service = fakeService([]);
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const activate = service.activate!;
  service.activate = async (id) => {
    await gate;
    return activate(id);
  };
  const approving = await renderCustomizeScreen(service, '/?customize', {
    action: 'approve',
    patchId,
  });
  assert.match(approving.html, /Activating your change…/u);
  const work = renderCustomizeScreen(service, '/?customize', {
    action: 'activate',
    patchId,
  });
  try {
    const overview = await renderCustomizeScreen(service, '/?customize', null);
    assert.match(overview.html, /Activation is still running/u);
  } finally {
    finish();
    await work;
  }
  assert.doesNotMatch(
    (await renderCustomizeScreen(service, '/?customize', null)).html,
    /Activation is still running/u,
  );
});

test('the live platform upgrade is the named and release-bound rollback target', async () => {
  const calls: string[] = [];
  const service = fakeService(calls);
  const status = await service.status();
  service.status = () =>
    Promise.resolve({
      ...status,
      rollbackAvailable: true,
      activeReleaseId: 'selected-release',
      activeChain: [{ kind: 'addField', patchId, displayLabel: 'Order note' }],
      upgrades: [
        {
          candidateReleaseId: 'selected-release',
          upgradeId: 'upgrade-b',
          state: 'live',
        },
      ],
      upgradeRefusal: {
        code: 'CUSTOMIZE_BASE_MOVED',
        message: 'This chain cannot be upgraded.',
      },
    });
  service.rollback = (releaseId, fence) => {
    calls.push(releaseId, fence);
    return Promise.resolve({ releaseRoot: 'restored' });
  };
  const page = await renderCustomizeScreen(service, '/?customize', null);
  assert.match(page.html, /Latest: Platform upgrade upgrade-b/u);
  assert.match(page.html, /name="releaseId" value="selected-release"/u);
  assert.match(page.html, /CUSTOMIZE_BASE_MOVED/u);
  service.status = () =>
    Promise.resolve({
      ...status,
      activeReleaseId: 'selected-release',
      historyUnavailable: true,
      rollbackAvailable: true,
    });
  const unavailable = await renderCustomizeScreen(service, '/?customize', null);
  assert.match(unavailable.html, /customization history is unavailable/u);
  assert.match(unavailable.html, /name="releaseId" value="selected-release"/u);

  assert.equal(
    (
      await renderCustomizeScreen(service, '/?customize', {
        action: 'rollback',
      })
    ).statusCode,
    409,
  );
  await renderCustomizeScreen(service, '/?customize', {
    action: 'rollback',
    releaseId: 'selected-release',
    fence: '2',
  });
  assert.deepEqual(calls, ['selected-release', '2']);
});

test('both failed activation actions submit the displayed attempt and fence', async () => {
  const calls: string[] = [];
  const service = fakeService(calls);
  const status = await service.status();
  service.status = async () => ({
    ...status,
    failedActivation: { attemptId: patchId, fence: '8' },
  });
  const page = await renderCustomizeScreen(service, '/?customize', null);
  for (const action of ['reverify', 'revert']) {
    const form = page.html.match(
      new RegExp(
        `<form method="post" data-customize-action="${action}">([^]*?)</form>`,
        'u',
      ),
    )?.[1];
    assert.ok(form);
    assert.ok(form.includes(`name="attemptId" value="${patchId}"`));
    assert.ok(form.includes('name="fence" value="8"'));
    await renderCustomizeScreen(service, '/?customize', {
      action,
      attemptId: patchId,
    });
    await renderCustomizeScreen(service, '/?customize', {
      action,
      attemptId: patchId,
      fence: '8',
    });
  }
  assert.deepEqual(calls, [`reverify ${patchId} 8`, `revert ${patchId} 8`]);
});

test('the template form preserves representable labels and refuses layouts it cannot represent', () => {
  const queryId = 'northstar.app:query.work_get';
  const childQueryId = 'northstar.app:query.work_lines_list';
  const parentRelationId = 'northstar.app:relation.work_lines_parent';
  const fieldId = 'northstar.app:field.work_name';
  const child = {
    fieldId: 'northstar.app:field.work_lines_description',
    label: 'Description',
    kind: 'textFieldType',
  };
  const table = {
    kind: 'table' as const,
    queryId: childQueryId,
    parentRelationId,
    label: 'Work',
    currencyFieldId: null,
    columns: [{ fieldId: child.fieldId, label: 'Instructions' }],
  };
  const revision: DocumentTemplateRevision = {
    schemaVersion: 'v6',
    entityId: 'northstar.app:entity.work',
    templateId: 'northstar.app:template.work',
    revisionId: 'northstar.app:revision.work_first',
    documentKind: 'workOrder',
    label: 'Service work order',
    headerQueryId: queryId,
    identityFieldId: fieldId,
    currencyFieldId: null,
    pageNumbers: true,
    format: {
      locale: 'en-CA',
      timeZone: 'UTC',
      currency: 'CAD',
      dateStyle: 'medium',
      numberGrouping: true,
      pageSize: 'LETTER',
    },
    layout: [
      { kind: 'heading', text: 'Work order' },
      { kind: 'text', text: 'First terms' },
      { kind: 'field', fieldId, label: 'Issued as' },
      table,
    ],
  };
  const form = {
    previousRevisionId: revision.revisionId,
    label: revision.label,
    identity: queryId + '/' + fieldId,
    heading: 'Work order',
    body: 'First terms',
    field_0: queryId + '/' + fieldId,
    column_0: [childQueryId, parentRelationId, child.fieldId].join('/'),
    tableLabel: table.label,
    locale: 'en-CA',
    timeZone: 'UTC',
    currency: 'CAD',
    dateStyle: 'medium',
    pageSize: 'A4',
    pageNumbers: 'on',
    numberGrouping: 'on',
  };
  const target = {
    entityId: revision.entityId,
    label: 'Work',
    queries: [
      { queryId, fields: [{ fieldId, label: 'Name', kind: 'textFieldType' }] },
    ],
    tables: [
      {
        queryId: childQueryId,
        relationId: parentRelationId,
        label: 'Work',
        fields: [child],
      },
    ],
    templates: [revision],
  };
  const revised = templatePatchFromForm(form, target);
  assert.equal(revised.format.pageSize, 'A4');
  assert.deepEqual(revised.layout, revision.layout);
  for (const layout of [
    [...revision.layout, table],
    [
      revision.layout[0]!,
      revision.layout[1]!,
      { kind: 'text' as const, text: 'Second terms' },
      ...revision.layout.slice(2),
    ],
  ]) {
    assert.throws(
      () =>
        templatePatchFromForm(form, {
          ...target,
          templates: [{ ...revision, layout }],
        }),
      /This template layout cannot be edited in this form/u,
    );
  }
});
