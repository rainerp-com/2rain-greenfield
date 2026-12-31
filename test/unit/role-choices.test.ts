/**
 * ROLE-CHOICES-1: the ticks on a role of the company: what each one is, the
 * change that sets it, its words for the author and the approver, the version
 * it makes, and the wall it waits behind. The definition is the released
 * application.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  ROLE_CHOICES,
  RoleChoicesSchema,
  ROLE_CHOICES_OPERATION_READER,
  ROLE_PAPERS_OPERATION_READER,
  ROLE_APPS_OPERATION_READER,
  ROLE_SENDS_OPERATION_READER,
  VersionedNormalizedApplicationPackageSchema,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
  roleChoiceGrants,
  sharedRecordFieldIds,
  sharedRecordPermissionId,
  sharedRecordRelationIds,
  standardCostFieldIds,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import { aloneActs } from '../../packages/canonical-model/src/app-alone.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import {
  composeStaffRole,
  ownFieldsNotShown,
  roleChoiceOpens,
} from '../../packages/customization/src/index.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/patch.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';

const ns = 'northstar.app:';
const authored = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Record<string, unknown>;
const definition = normalizeApplicationPackage(authored);
const read = (type: string) => `${ns}permission.${type}_read`;
const all = new Set<string>(definition.permissions.map((p) => p.permissionId));
const compose = (
  ticks: readonly RoleChoice[],
  permissionIds = [read('sales_order')],
) =>
  composeStaffRole(definition, all, { label: 'Counter', permissionIds, ticks });
const changeOf = (composed: ReturnType<typeof compose>) => {
  assert.ok(composed.status === 'proposed', JSON.stringify(composed));
  return CustomizationPatchSchema.parse(composed.change);
};

const rendered = (from: unknown, to: unknown) =>
  renderReleaseDiff({
    diff: { changes: [] },
    from,
    to,
    storage: [],
  } as never).text;

/** DOOR-1: three of them are of a role for an app, which has no other. */
const FOR_PEOPLE = ROLE_CHOICES.filter((tick) => !tick.startsWith('app'));

test('a role for an app reads, and has nothing that is for a person', () => {
  const role = (choices: readonly RoleChoice[], permissions: string[]) => ({
    kind: 'saveStaffRole',
    role: {
      roleKey: 'yard-planner',
      label: 'Yard planner',
      applicationPermissions: permissions,
      choices,
    },
  });
  for (const no of [
    ['appShared'],
    ['app', 'openFiles'],
    ['app', 'customers'],
    // LOOK-ONLY-1: the three boxes for people who look at the books.
    ['app', 'closeMonth'],
    ['app', 'readBank'],
    ['app', 'seeCompany'],
  ])
    assert.equal(RoleChoicesSchema.safeParse(no).success, false, no.join());
  const made = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse(
      role(['app', 'appShared'], [read('item'), read('sales_order')]),
    ),
  ]);
  assert.ok(made.status === 'applied', JSON.stringify(made));
  // Its mark, and one for the type that no company owns.
  assert.deepEqual(
    roleChoiceGrants(normalizeApplicationPackage(made.authored), {
      applicationPermissions: [read('item'), read('sales_order')],
      choices: ['app', 'appShared'],
    }),
    [
      [
        'northstar.programs:permission.app_role',
        'northstar.programs:scope.app_role',
      ],
      ['northstar.programs:permission.shared_read_item', `${ns}entity.item`],
    ],
  );
  assert.ok(
    postingOperationReaderFloors(
      normalizeApplicationPackage(made.authored),
    ).includes(ROLE_APPS_OPERATION_READER),
  );
  const text = rendered(definition, normalizeApplicationPackage(made.authored));
  assert.match(
    text,
    /for an app or a workflow of your company, never for a person/u,
  );
  assert.match(text, /every field, also those your company added/u);
  // DOOR-2: an act it names it asks for; the right to it comes from the release.
  const names = [read('sales_order'), `${ns}permission.sales_order_create`];
  const does = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse(role(['app', 'appAlone'], names)),
  ]);
  assert.ok(does.status === 'applied', JSON.stringify(does));
  const live = normalizeApplicationPackage(does.authored);
  assert.deepEqual(
    roleChoiceGrants(live, {
      applicationPermissions: names,
      choices: ['app', 'appAlone'],
    }),
    [
      [
        'northstar.programs:permission.app_role',
        'northstar.programs:scope.app_role',
      ],
      [
        'northstar.programs:permission.ask_sales_order_create',
        `${ns}entity.sales_order`,
      ],
    ],
  );
  assert.match(
    rendered(definition, live),
    /The app does without asking: “[^”]*” \([^)]*Notes[^)]*\), while it is in its first stage\./u,
  );
  // Of a list that all companies share it may ask, and never does it alone.
  const ofItems = (act: string) =>
    applyCustomizationPatches(authored, [
      CustomizationPatchSchema.parse(
        role(
          ['app', 'appAlone'],
          [read('item'), `${ns}permission.item_${act}`],
        ),
      ),
    ]);
  const shared = ofItems('update');
  assert.ok(shared.status === 'applied', JSON.stringify(shared).slice(0, 400));
  assert.deepEqual(
    [
      ...aloneActs(normalizeApplicationPackage(shared.authored)).values(),
    ].filter(({ entityId }) => entityId === `${ns}entity.item`),
    [],
  );
  // What one yes of a person does not do whole it cannot even ask for.
  const refused = ofItems('archive');
  assert.ok(refused.status === 'refused', 'an app may put items away');
  assert.match(refused.message, /An app cannot be given/u);
  const named = role(['app'], [read('sales_order')]);
  assert.equal(
    applyCustomizationPatches(authored, [
      CustomizationPatchSchema.parse({
        ...named,
        role: { ...named.role, sharedNames: true },
      }),
    ]).status,
    'refused',
  );
});

test('a shared record shows the release’s own fields and never a cost', () => {
  for (const type of ['party', 'party_address', 'party_role', 'location'])
    assert.deepEqual(
      [...sharedRecordFieldIds(`${ns}entity.${type}`)].sort(),
      definition.fields
        .filter((f) => f.entity.targetId === `${ns}entity.${type}`)
        .map((f) => f.fieldId)
        .sort(),
      type,
    );
  // A new field of the release starts hidden, and this test asks about it.
  assert.deepEqual(
    definition.fields
      .filter((f) => f.entity.targetId === `${ns}entity.item`)
      .map((f) => String(f.fieldId))
      .filter((id) => !sharedRecordFieldIds(`${ns}entity.item`).has(id))
      .sort(),
    [...standardCostFieldIds(`${ns}entity.item`)].sort(),
  );
  // The same of its links: only those the release itself put on the type.
  for (const type of [
    'item',
    'item_alias',
    'location',
    'party',
    'party_address',
    'party_role',
  ])
    assert.deepEqual(
      [...sharedRecordRelationIds(`${ns}entity.${type}`)].sort(),
      definition.relations
        .filter((r) => r.sourceEntity.targetId === `${ns}entity.${type}`)
        .map((r) => String(r.relationId))
        .sort(),
      type,
    );
  for (const type of ['legal_entity', 'tax_code', 'price_list', 'custom_bay'])
    assert.equal(sharedRecordPermissionId(`${ns}entity.${type}`), null, type);
});

test('a tick brings only its own grants, over what the same role reads', () => {
  const grants = (choices: RoleChoice[], reads: string[]) =>
    roleChoiceGrants(definition, {
      applicationPermissions: reads,
      choices,
    }).map(([permission]) => permission);
  assert.deepEqual(grants(['items'], []), [
    'northstar.roles:permission.sees_item',
    'northstar.roles:permission.sees_item_alias',
  ]);
  assert.deepEqual(grants(['openFiles'], [read('sales_order')]), [
    'northstar.documents:permission.download',
    'northstar.documents:permission.view',
  ]);
  assert.deepEqual(
    grants(['addFiles', 'openFiles'], [read('sales_order')]).filter((id) =>
      id.includes('document_attach_'),
    ),
    [`${ns}permission.document_attach_sales_order`],
    'files are added on a type the role may not read',
  );
  assert.deepEqual(
    grants(['makePapers'], [read('sales_order')]),
    [`${ns}permission.document_paper_sales_order`],
    'the tick for papers brings more than papers of what the role reads',
  );
  assert.deepEqual(
    grants(['makePapers', 'sendPapers'], [read('sales_order')]).filter(
      (id) => !id.includes(':permission.document_paper_'),
    ),
    [`${ns}permission.document_send_sales_order`],
    'the tick for sending brings more than papers of what the role reads',
  );
  const figures = grants(['reportFigures'], [read('item'), read('shipment')]);
  assert.ok(figures.length > 5);
  for (const id of figures) {
    assert.match(id, /custom_report_field_(?:item|shipment)_/u);
    assert.doesNotMatch(id, /standard_cost/u);
  }
  assert.ok(
    !grants(['reportFigures', 'openFiles'], [read('item')]).some((id) =>
      /report_export|void-signature/u.test(id),
    ),
  );
  assert.deepEqual(
    roleChoiceGrants(definition, {
      applicationPermissions: 'all',
      choices: ROLE_CHOICES,
    }),
    [],
    'all rights take a tick',
  );
});

test('no two grants of one role name one permission', () => {
  // The database keeps one resource for a permission of a role.
  const ids = roleChoiceGrants(definition, {
    applicationPermissions: [...all],
    choices: ROLE_CHOICES,
  }).map(([permission]) => permission);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((id) => !all.has(id)));
});

test('a role stores its ticks sorted, and a role without them keeps its bytes', () => {
  const change = changeOf(compose(['items', 'customers']));
  assert.deepEqual(change, {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'counter',
      label: 'Counter',
      applicationPermissions: [read('sales_order')],
      choices: ['customers', 'items'],
    },
  });
  assert.ok(!('choices' in (changeOf(compose([])) as { role: object }).role));
  assert.equal(compose(['addFiles']).status, 'refused', 'files unopened');
  for (const choices of [[], ['items', 'customers'], ['items', 'items'], ['x']])
    assert.equal(
      CustomizationPatchSchema.safeParse({
        kind: 'saveStaffRole',
        role: {
          roleKey: 'counter',
          label: 'Counter',
          applicationPermissions: [read('item')],
          choices,
        },
      }).success,
      false,
      JSON.stringify(choices),
    );
  const applied = applyCustomizationPatches(authored, [change]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const next = normalizeApplicationPackage(applied.authored);
  assert.equal(
    postingOperationReaderFloors(next)[0],
    ROLE_CHOICES_OPERATION_READER,
  );
  assert.ok(
    (postingOperationReaderFloors(definition)[0] ?? 0) <
      ROLE_CHOICES_OPERATION_READER,
  );
  assert.ok(OPERATION_READER_MAXIMUM >= ROLE_CHOICES_OPERATION_READER);
  const papers = applyCustomizationPatches(authored, [
    changeOf(compose(['makePapers'])),
  ]);
  assert.ok(papers.status === 'applied', JSON.stringify(papers));
  assert.equal(
    postingOperationReaderFloors(
      normalizeApplicationPackage(papers.authored),
    )[0],
    ROLE_PAPERS_OPERATION_READER,
  );
  const sends = applyCustomizationPatches(authored, [
    changeOf(compose(['makePapers', 'sendPapers'])),
  ]);
  assert.ok(sends.status === 'applied', JSON.stringify(sends));
  assert.equal(
    postingOperationReaderFloors(
      normalizeApplicationPackage(sends.authored),
    )[0],
    ROLE_SENDS_OPERATION_READER,
  );
  // Said again, it is no change; "all rights" cannot carry one.
  assert.equal(
    applyCustomizationPatches(applied.authored, [change]).status,
    'refused',
  );
  const everything = structuredClone(definition) as unknown as {
    staffRoles: { choices?: readonly string[] }[];
  };
  everything.staffRoles[0]!.choices = ['items'];
  assert.equal(
    VersionedNormalizedApplicationPackageSchema.safeParse(everything).success,
    false,
  );
});

test('the approver reads who will see and do what, and which own fields stay hidden', () => {
  const own = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse({
      kind: 'addField',
      entity: `${ns}entity.party`,
      field: { label: 'IBAN', type: 'text' },
    }),
    CustomizationPatchSchema.parse({
      kind: 'addRecordType',
      label: 'Risk class',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    CustomizationPatchSchema.parse({
      kind: 'addLink',
      entity: `${ns}entity.party`,
      target: `${ns}entity.custom_risk_class`,
      label: 'Supply rule',
      required: false,
    }),
  ]);
  assert.ok(own.status === 'applied', JSON.stringify(own));
  const before = normalizeApplicationPackage(own.authored);
  const added = applyCustomizationPatches(own.authored, [
    changeOf(compose(FOR_PEOPLE)),
  ]);
  assert.ok(added.status === 'applied', JSON.stringify(added));
  const after = normalizeApplicationPackage(added.authored);
  const text = rendered(before, after);
  assert.match(text, /Access change: Sees every customer and supplier/u);
  assert.match(text, /those of your other companies too/u);
  assert.match(
    text,
    /Fields and links your company added stay hidden, because they could hold bank details: “IBAN”, “Supply rule”\./u,
  );
  assert.match(text, /Never the standard cost/u);
  // The box is not the button: a role that names none is told so.
  assert.match(text, /names no permission to take stock.*gives it nothing/u);
  const withButton = {
    ...definition,
    operations: [
      {
        documentPosting: { effect: 'issue' },
        permission: { targetId: `${ns}permission.take` },
      },
    ],
  };
  assert.match(
    roleChoiceOpens(withButton, 'takeStock', [`${ns}permission.take`]),
    /is told that a cost is recorded, never how much/u,
  );
  assert.match(
    roleChoiceOpens(withButton, 'takeStock', []),
    /gives it nothing/u,
  );
  assert.equal(
    ownFieldsNotShown(before),
    'Own fields and links of customers are not shown: “IBAN”, “Supply rule”.',
  );
  assert.equal(ownFieldsNotShown(definition), null);
  assert.match(text, /Not the export to a file/u);
  // Said as it is: files bring no paper made here, papers have a tick of their
  // own, and what a stock button does.
  assert.match(
    text,
    /Not a PDF made here, signed or not: that needs a right of its own/u,
  );
  assert.match(
    text,
    /only a paper on which this person may read everything: every field, line, amount and name\. Otherwise it is not made and does not open/u,
  );
  assert.match(
    text,
    /shows the name of your company, and this role sees nothing else of the company’s own record/u,
  );
  assert.match(
    text,
    /who signed it only where this role may see that contact/u,
  );
  assert.doesNotMatch(text, /makes the PDF/u);
  assert.match(text, /a stock button this role may press/u);
  assert.match(text, /given again after each new field or report/u);
  for (const tick of FOR_PEOPLE)
    assert.ok(
      text.includes(
        roleChoiceOpens(after, tick, [read('sales_order')], FOR_PEOPLE),
      ),
      tick,
    );
  // Taken away again: named, and nothing opened is claimed.
  const fewer = applyCustomizationPatches(added.authored, [
    changeOf(compose(['customers'])),
  ]);
  assert.ok(fewer.status === 'applied', JSON.stringify(fewer));
  const less = rendered(after, normalizeApplicationPackage(fewer.authored));
  assert.match(less, /removes “Sees items, the whole record without costs”/u);
  assert.doesNotMatch(less, /Access change: .*Sees every item/u);
});

test('a role with ticks waits for its own yes where people sign in', () => {
  const change = changeOf(compose(['items']));
  assert.equal(partWaits(change, openedKinds([])), true);
  assert.equal(partWaits(change, openedKinds(['pricedBy'])), true);
  assert.equal(partWaits(change, openedKinds(['roleChoices'])), false);
  assert.equal(partWaits(changeOf(compose([])), openedKinds([])), false);
  // ROLE-PDF-1: papers wait for a yes of their own, also beside the others.
  const papers = changeOf(compose(['items', 'makePapers']));
  assert.equal(partWaits(papers, openedKinds(['roleChoices'])), true);
  assert.equal(partWaits(papers, openedKinds(['rolePapers'])), true);
  assert.equal(
    partWaits(papers, openedKinds(['roleChoices', 'rolePapers'])),
    false,
  );
  // ROLE-SEND-1: and so does sending them.
  const sends = changeOf(compose(['makePapers', 'sendPapers']));
  assert.equal(
    partWaits(sends, openedKinds(['roleChoices', 'rolePapers'])),
    true,
  );
  assert.equal(
    partWaits(sends, openedKinds(['roleChoices', 'rolePapers', 'roleSends'])),
    false,
  );
});
