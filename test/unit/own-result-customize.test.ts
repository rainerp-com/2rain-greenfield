/**
 * ONE-SHOP-ROLE-1 without a database: the owner says which link names a shop's
 * person and ticks a box on a role; both read in words. A trade without either
 * keeps every byte, and meets no box. Shop here, a department beside it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  myResultHref,
  minorAmount,
  readMyResultAsk,
} from '../../apps/web/src/my-result.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  normalizeApplicationPackage,
  roleChoiceGrants,
} from '../../packages/canonical-model/src/index.js';
import {
  OWN_RESULT_OPERATION_READER,
  personLinkProblem,
} from '../../packages/canonical-model/src/ledger-dimension.js';
import {
  laterLinkOf,
  laterLinks,
  LINK_RESTS,
} from '../../packages/canonical-model/src/link-later.js';
import { ledgerDimensionCatalogOf } from '../../packages/compiler/src/document-posting-admission.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  offeredRoleChoices,
} from '../../packages/customization/src/index.js';
import { resultMarkLists } from '../../packages/customization/src/apply/declare-result-mark.js';
import { resultMarkSentences } from '../../packages/customization/src/result-mark-words.js';
import { roleChoiceOpens } from '../../packages/customization/src/role-choice-words.js';
import { partWaits } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { compileOpenItems, NOTE } from '../helpers/open-item-fixture.js';
import {
  PARTY,
  SHOP_MANAGER,
  withManagers,
} from '../helpers/own-result-design.js';
import {
  BILL_SHOP,
  DEPARTMENT,
  markedDesign,
  NS,
  SHOP,
} from '../helpers/result-marks-design.js';

type Json = Record<string, unknown>;
const before = markedDesign('bill').authored as Json;
const managed = withManagers(before) as Json;
const kindOf = (design: Json, entity = SHOP) =>
  (design.ledgerDimensions as Json[]).find((one) => one.entityId === entity)!;
const change = (design: Json, member: Json) =>
  applyCustomizationPatches(design, [
    CustomizationPatchSchema.parse({ kind: 'declareResultMark', ...member }),
  ]);
const said = (design: Json, member: Json) => {
  const result = change(design, member);
  assert.ok(result.status === 'refused', 'the change was taken');
  return result.message;
};

test('the link of the list to a person is offered by name and kept with the kind', () => {
  assert.equal(kindOf(managed).personLink, SHOP_MANAGER);
  const offer = (design: Json) =>
    resultMarkLists(design).find((one) => one.entityId === SHOP);
  assert.deepEqual(offer(managed)?.people ?? [{ id: SHOP_MANAGER }], [
    { id: SHOP_MANAGER, ...(offer(managed) && { label: 'Manager' }) },
  ]);
  // A list without such a link offers what it offered.
  assert.equal(offer(before)?.people, undefined);
});

test('what cannot say whose shop it is is refused in words', () => {
  assert.match(said(managed, { entity: SHOP, sources: [] }), /at least one/u);
  assert.match(
    said(managed, { entity: SHOP, sources: [], person: SHOP_MANAGER }),
    /already says whose Shop/u,
  );
  // A link of a paper to the shop is no link of the shop to a person.
  assert.match(
    said(managed, { entity: SHOP, sources: [], person: BILL_SHOP }),
    /Choose a link of Shop to a person/u,
  );
  assert.match(
    said(managed, { entity: DEPARTMENT, sources: [], person: SHOP_MANAGER }),
    /Choose a link of Department to a person/u,
  );
  const forged = structuredClone(managed);
  kindOf(forged).personLink = BILL_SHOP;
  assert.equal(
    personLinkProblem(normalizeApplicationPackage(forged) as never),
    BILL_SHOP,
    'the compiler would take a link to anything',
  );
});

test('the approver reads who decides, and only when it changes', () => {
  const sentences = resultMarkSentences(before, managed);
  assert.equal(sentences.length, 1);
  assert.match(sentences[0]!, /^Access change: a Shop belongs to the person/u);
  assert.match(sentences[0]!, /“Manager”/u);
  assert.match(sentences[0]!, /whoever may change Shop decides/u);
  assert.deepEqual(resultMarkSentences(managed, managed), []);
});

test('the release names who could name themselves, and asks for its reader', () => {
  const normal = normalizeApplicationPackage(managed);
  const kind = ledgerDimensionCatalogOf(normal as never)!.kinds.find(
    ({ entityId }) => entityId === SHOP,
  ) as unknown as { person: { relationId: string; writers: string[] } };
  assert.equal(kind.person.relationId, SHOP_MANAGER);
  for (const action of ['create', 'update'])
    assert.ok(
      kind.person.writers.includes(`${NS}permission.custom_shop_${action}`),
      action,
    );
  assert.ok(!kind.person.writers.includes(`${NS}permission.custom_shop_read`));
  const floors = (design: Json) =>
    postingOperationReaderFloors(normalizeApplicationPackage(design));
  assert.ok(floors(managed).includes(OWN_RESULT_OPERATION_READER));
  assert.ok(
    !floors(before).includes(OWN_RESULT_OPERATION_READER),
    'a company without it needs a newer server',
  );
});

test('the box is on the form only where a list names its people, and brings one right', () => {
  assert.ok(!offeredRoleChoices(before).includes('ownResult'));
  assert.ok(offeredRoleChoices(managed).includes('ownResult'));
  assert.deepEqual(
    roleChoiceGrants(managed, {
      applicationPermissions: [],
      choices: ['ownResult'],
    }),
    [
      [
        'northstar.ledger:permission.own_result_read',
        'northstar.ledger:capability.own_result',
      ],
    ],
  );
  assert.deepEqual(
    roleChoiceGrants(managed, {
      applicationPermissions: 'all',
      choices: ['ownResult'],
    }),
    [],
  );
  const words = roleChoiceOpens(managed, 'ownResult', []);
  assert.match(words, /the one “Shop” that names the person/u);
  assert.match(words, /Never another one, what is not marked, the total/u);
  assert.match(roleChoiceOpens(before, 'ownResult', []), /gives it nothing/u);
  assert.ok(String(PARTY).endsWith('party'));
});

test('the person of a shop may change though the shop is billed; a link a bill goes by still asks', () => {
  const later = (link: string) => ({
    kind: 'declareLinkLater',
    entity: link === SHOP_MANAGER ? SHOP : NOTE,
    links: [link],
    change: 'yes',
  });
  // Bills are made out to contacts here, and whoever runs a shop is one.
  const made = markedDesign('bill', false, PARTY);
  const both = (...changes: Json[]) => {
    const result = applyCustomizationPatches(
      made.authored as Json,
      changes.map((one) => CustomizationPatchSchema.parse(one)),
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored as Json;
  };
  const link = {
    kind: 'addLink',
    entity: SHOP,
    label: 'Manager',
    target: PARTY,
  };
  const person = {
    kind: 'declareResultMark',
    entity: SHOP,
    sources: [],
    person: SHOP_MANAGER,
  };
  // Not chosen as anybody's shop yet, it asks as any link to a contact does.
  assert.deepEqual(
    laterLinkOf(both(link, later(SHOP_MANAGER)), SHOP_MANAGER).asks,
    LINK_RESTS,
  );
  // Whichever was chosen first, the release is one that compiles and asks nothing.
  const [one, two] = [
    both(link, person, later(SHOP_MANAGER)),
    both(link, later(SHOP_MANAGER), person),
  ];
  for (const design of [one, two]) {
    assert.deepEqual(laterLinkOf(design, SHOP_MANAGER).asks, []);
    const release = compileOpenItems(design, made.bindings);
    assert.equal(
      release.status,
      'compiled',
      JSON.stringify(release).slice(0, 900),
    );
    assert.ok(
      laterLinks(design).some(({ relationId }) => relationId === SHOP_MANAGER),
    );
  }
  // Whoever may make that change could name themselves too.
  const writers = JSON.stringify(
    ledgerDimensionCatalogOf(normalizeApplicationPackage(one) as never),
  );
  const [set] = laterLinks(one);
  const operation = (
    one.operations as {
      operationId: string;
      permission: { targetId: string };
    }[]
  ).find(({ operationId }) => operationId === set!.operationId)!;
  assert.ok(writers.includes(`"${operation.permission.targetId}"`));
  // The owner is told what a saved shop needs, until it is chosen.
  assert.match(
    resultMarkSentences(both(link), both(link, person))[0]!,
    /choose “May be changed later” for this link too/u,
  );
  assert.doesNotMatch(
    resultMarkSentences(both(link), one)[0]!,
    /May be changed later/u,
  );
  // The same link where a design also bills by it, or copies it into one that does.
  const billedBy = {
    ...one,
    documentGenerations: [
      { target: { counterpartyRelationId: SHOP_MANAGER, header: [] } },
    ],
  };
  assert.deepEqual(
    laterLinkOf(billedBy, SHOP_MANAGER).asks,
    LINK_RESTS,
    'a link that a bill goes by would change under the bill',
  );
  const customer = `${NS}relation.custom_bill_customer`;
  const copied = {
    ...one,
    relations: [
      ...(one.relations as Json[]),
      {
        relationId: customer,
        sourceEntity: { targetId: NOTE },
        targetEntity: { targetId: PARTY },
      },
    ],
    documentGenerations: [
      { target: { header: [{ from: SHOP_MANAGER, to: customer }] } },
    ],
  };
  assert.deepEqual(laterLinkOf(copied, SHOP_MANAGER).asks, LINK_RESTS);
});

test('where people sign in the tick and the link wait for one name of their own', () => {
  const link = {
    kind: 'declareResultMark',
    entity: SHOP,
    sources: [],
    person: SHOP_MANAGER,
  };
  const tick = { kind: 'saveStaffRole', role: { choices: ['ownResult'] } };
  const open = new Set(['roleChoices', 'declareResultMark']);
  for (const change of [link, tick, { kind: 'changeSet', patches: [link] }]) {
    assert.equal(partWaits(change, open), true, 'it opens with another yes');
    assert.equal(partWaits(change, new Set([...open, 'ownResult'])), false);
  }
  const items = { kind: 'saveStaffRole', role: { choices: ['items'] } };
  assert.equal(partWaits(items, open), false);
});

test('the address says which period and account, never which shop', () => {
  const at = (query: string) => readMyResultAsk(new URL(`http://a/?${query}`));
  const company = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(at('myResult'), {});
  assert.deepEqual(at(`myResult=&company=${company}&kind=shop&from=`), {
    company,
    kind: 'shop',
  });
  for (const wrong of [
    'myResult&shop=South',
    'myResult&mark=others',
    // What stands behind an amount is opened with days that are, in order.
    `myResult&account=${company}&currency=CAD&from=2025-02-30&through=2025-03-01`,
    `myResult&account=${company}&currency=CAD&from=2025-03-01&through=2025-02-01`,
    `myResult&from=${'9'.repeat(41)}`,
    'myResult&kind=shop&kind=depot',
    `myResult&account=${company}`,
    'myResult&after=1',
  ])
    assert.equal(at(wrong), null, wrong);
  // The page answers these in words (NEW-YEAR-1): they stay as they were typed.
  assert.deepEqual(at('myResult&from=2025-02-30'), { from: '2025-02-30' });
  assert.deepEqual(at('myResult&from=2025-03-01&through=2025-02-01'), {
    from: '2025-03-01',
    through: '2025-02-01',
  });
  assert.equal(
    myResultHref({ kind: 'shop', after: undefined }),
    '/?myResult=&kind=shop',
  );
  assert.deepEqual(
    [
      minorAmount('320000', 2),
      minorAmount('-5', 2),
      minorAmount('7', 0),
      minorAmount('0', 2),
    ],
    ['3200.00', '-0.05', '7', '0.00'],
  );
});
