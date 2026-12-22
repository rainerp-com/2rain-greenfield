/**
 * LABOUR-COST-1 part 1: a viewing permission of something the owner built can
 * be declared given by name only. The member applies, is refused where it
 * must be, survives compile and raises the reader floor; every TypeScript
 * mirror of "all" leaves it out while a naming role keeps it; the review card
 * names the roles that lose or regain it; and the builder form and the AI
 * drafter propose the same member.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  PERMISSION_BY_NAME_OPERATION_READER,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/index.js';
import {
  OPERATION_READER_MAXIMUM,
  rungTable,
} from '../../packages/canonical-model/src/reader-rungs.js';
import { explicitOnlyPermissions } from '../../packages/canonical-model/src/capability-engine-grants.js';
import * as customization from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { permissionByNameKind } from '../../packages/customization/src/change-kinds/index.js';
import * as fixture from '../helpers/line-stock-fixture.js';
import { byNameOffers } from '../../packages/customization/src/apply/declare-permission-by-name.js';
import { localDemoFullRoleWithheld } from '../../packages/postgres-provider/src/composed-application-runtime.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const READ = 'northstar.app:permission.custom_example_read';
const recordType = {
  kind: 'addRecordType',
  label: 'Example',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
};
const mark = {
  kind: 'declarePermissionByName',
  permission: READ,
  mark: 'byName',
};
const unmark = { ...mark, mark: 'all' };
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (chain: unknown[], from: Json = base) =>
  customization.applyCustomizationPatches(from, chain.map(parse));
function applied(chain: unknown[], from: Json = base): Json {
  const result = apply(chain, from);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 300));
  return (result as { authored: Json }).authored;
}
/** A role that names the marked permission, beside the shipped "all" Admin. */
function withNamingRole(authored: Json): Json {
  const copy = structuredClone(authored);
  (copy.staffRoles as Json[]).push({
    roleKey: 'pay-clerk',
    label: 'Pay clerk',
    applicationPermissions: [READ],
    manageStaff: false,
  });
  return copy;
}
const release = (definition: unknown) =>
  ({
    normalizedDefinitionBytes: new TextEncoder().encode(
      JSON.stringify(definition),
    ),
  }) as never;

const ENTITY = 'northstar.app:entity.custom_example';
const lines = {
  kind: 'addLineTable',
  entity: ENTITY,
  label: 'Example lines',
  fields: [{ label: 'Item', type: 'text', required: true }],
};
const lifecycle = {
  kind: 'declareLifecycle',
  entity: ENTITY,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Closed' }],
  transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
};
const markedIds = (authored: Json) =>
  (authored.permissions as Json[])
    .filter((p) => p.byNameOnly === true)
    .map((p) => String(p.permissionId))
    .sort();
const ownerBuiltOn = (authored: Json, entities: readonly string[]) =>
  (authored.permissions as Json[])
    .filter(
      (p) =>
        p.lifecycle !== 'retired' &&
        entities.includes(String((p.resource as Json).targetId)),
    )
    .map((p) => String(p.permissionId))
    .sort();
function stripMarks(authored: Json): Json {
  const copy = structuredClone(authored);
  for (const p of copy.permissions as Json[]) delete p.byNameOnly;
  return copy;
}

test('owner ruling 4: the mark covers every permission of the record type and its lines, nothing else; removing it restores the bytes', () => {
  const before = applied([recordType, lines, lifecycle]);
  const marked = applied([recordType, lines, lifecycle, mark]);
  const lineEntity = 'northstar.app:entity.custom_example_lines';
  const family = ownerBuiltOn(marked, [ENTITY, lineEntity]);
  // read, create, update, archive, restore, the move and the lines' own.
  assert.ok(family.length >= 11, family.join(', '));
  assert.ok(
    family.some((id) => id.endsWith('_action_close')),
    family.join(),
  );
  assert.deepEqual(
    markedIds(marked),
    family,
    'the mark left a permission of the record type held by "all"',
  );
  assert.deepEqual(
    stripMarks(marked),
    before,
    'the mark changed something else',
  );
  assert.deepEqual(
    applied([recordType, lines, lifecycle, mark, unmark]),
    before,
    'the unmark left a permission of the record type given by name only',
  );
});

test('owner ruling 4: a permission minted later for a marked record type is born marked', () => {
  const later = applied([recordType, mark, lines, lifecycle]);
  const lineEntity = 'northstar.app:entity.custom_example_lines';
  assert.deepEqual(
    markedIds(later),
    ownerBuiltOn(later, [ENTITY, lineEntity]),
    'a permission minted after the mark was born held by "all"',
  );
  // The same release as marking afterwards, and the unmark clears them all.
  assert.deepEqual(later, applied([recordType, lines, lifecycle, mark]));
  assert.deepEqual(
    markedIds(applied([recordType, mark, lines, lifecycle, unmark])),
    [],
    'the unmark left a permission of the record type given by name only',
  );
});

test('the mark is refused where it does not belong', () => {
  const refused = (chain: unknown[]) => {
    const result = apply(chain);
    assert.equal(result.status, 'refused', JSON.stringify(result));
    assert.equal(
      (result as { code: string }).code,
      'CUSTOMIZE_PERMISSION_BY_NAME_INVALID',
    );
  };
  // Not a viewing permission; a first-party permission; unknown.
  refused([
    recordType,
    { ...mark, permission: 'northstar.app:permission.custom_example_update' },
  ]);
  const firstParty = (base.permissions as Json[]).find(
    (p) =>
      p.action === 'read' && !customization.isTenantId(String(p.permissionId)),
  )!.permissionId;
  refused([{ ...mark, permission: firstParty }]);
  refused([{ ...mark, permission: 'northstar.app:permission.custom_nothing' }]);
  // A lines table is covered by its record type, never marked alone.
  refused([
    recordType,
    lines,
    {
      ...mark,
      permission: 'northstar.app:permission.custom_example_lines_read',
    },
  ]);
  // Already in the chosen state.
  refused([recordType, mark, mark]);
  refused([recordType, unmark]);
});

test('the mark survives compile and raises the operation reader floor', () => {
  const definition = normalizeApplicationPackage(applied([recordType, mark]));
  assert.equal(
    (definition.permissions as readonly Json[]).find(
      (p) => p.permissionId === READ,
    )?.byNameOnly,
    true,
    'the mark was dropped by normalization',
  );
  assert.equal(
    postingOperationReaderFloors(definition)[0],
    PERMISSION_BY_NAME_OPERATION_READER,
    'the reader floor was not raised',
  );
  assert.ok(OPERATION_READER_MAXIMUM >= PERMISSION_BY_NAME_OPERATION_READER);
  // Absent means unchanged: no mark, no floor from it.
  const plain = normalizeApplicationPackage(applied([recordType]));
  assert.equal(
    'byNameOnly' in
      (plain.permissions as readonly Json[]).find(
        (p) => p.permissionId === READ,
      )!,
    false,
  );
  assert.notEqual(
    postingOperationReaderFloors(plain)[0],
    PERMISSION_BY_NAME_OPERATION_READER,
  );
});

test('the compiled release keeps the mark (sandbox compile)', async () => {
  const marked = {
    ...mark,
    permission: 'northstar.app:permission.custom_repair_order_read',
  };
  const result = await customization.compileInSandbox({
    acknowledgement: fixture.acknowledgement(),
    base: fixture.base(),
    chain: [fixture.hostChange(), marked]
      .map(fixture.parse)
      .map((patch) => customization.preparePatchForRecording(patch)),
    tip: fixture.serializeRelease(fixture.tip()),
  });
  assert.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 800));
  const step = (
    result as unknown as {
      steps: { release: { normalizedDefinitionBytesBase64: string } }[];
    }
  ).steps.at(-1)!;
  const definition = JSON.parse(
    Buffer.from(
      step.release.normalizedDefinitionBytesBase64,
      'base64',
    ).toString('utf8'),
  ) as { permissions: Json[] };
  assert.equal(
    definition.permissions.find((p) => p.permissionId === marked.permission)
      ?.byNameOnly,
    true,
    'the mark was dropped in compile',
  );
});

test('every TypeScript mirror of "all" leaves a marked permission out; a naming role keeps it', () => {
  const definition = normalizeApplicationPackage(
    withNamingRole(applied([recordType, mark])),
  );
  // capability-engine-grants
  assert.equal(
    explicitOnlyPermissions(definition).has(READ),
    true,
    'the capability-engine-grants mirror gave it to "all"',
  );
  // the role guide (staff_role_catalog's mirror)
  const held = (key: string) =>
    customization
      .staffRoleGrants(release(definition), key)!
      .grants.map(([p]) => p);
  assert.equal(held('admin').includes(READ), false, '"all" received it');
  assert.equal(held('pay-clerk').includes(READ), true, 'naming role lost it');
  // the local demo's full role
  assert.equal(
    localDemoFullRoleWithheld(
      {
        operations: definition.operations as never,
        permissions: definition.permissions as readonly unknown[],
      },
      [],
    ).has(READ),
    true,
    'the local demo full role received it',
  );
  // Unmarked, "all" holds it again everywhere.
  const plain = normalizeApplicationPackage(
    withNamingRole(applied([recordType])),
  );
  assert.equal(explicitOnlyPermissions(plain).has(READ), false);
  assert.equal(
    customization
      .staffRoleGrants(release(plain), 'admin')!
      .grants.some(([p]) => p === READ),
    true,
  );
});

test('the review card lists what the mark covers, names the roles that lose it, and says an unmark gives nobody anything at go-live', () => {
  const card = (from: Json, to: Json) =>
    customization
      .renderReleaseDiff({
        diff: { changes: [] } as never,
        from: from as never,
        to: to as never,
        storage: [],
      })
      .lines.join('\n');
  const before = withNamingRole(applied([recordType]));
  const after = withNamingRole(applied([recordType, mark]));
  const marked = card(before, after);
  for (const action of ['read', 'create', 'update', 'archive', 'restore'])
    assert.match(
      marked,
      new RegExp(
        `“Example ${action}” \\(northstar\\.app:permission\\.custom_example_${action}\\)`,
        'u',
      ),
      `the card does not list Example ${action}`,
    );
  assert.match(
    marked,
    /People with full roles will not see it, add it, change it or archive it until it is given to them by name\. Everyone who holds a role with all permissions \(“Admin”\) loses these when this goes live, in their open sessions and in the approvals waiting for them; nobody given such a role later receives them\. Roles that name them keep what they name: “Pay clerk” keeps “Example read”\./u,
    marked,
  );
  // BATCH-250A fix (review N1-b): the card says what the mark does not take.
  assert.ok(
    marked.includes(
      'The owner keeps them and can give them by name. Other record types that copy values from it, such as linked documents or credit and refund documents, are separate: people with full roles keep them unless you give them by name too.',
    ),
    marked,
  );
  const unmarked = card(after, before);
  assert.match(
    unmarked,
    /Access change: no longer given by name only: [^\n]*“Example read” \(northstar\.app:permission\.custom_example_read\).*This opens them to every role with all permissions \(“Admin”\)\. Nobody gains them when this goes live: people who already hold such a role do not get them; a person gets them with the next assignment of a role with all permissions\./u,
    unmarked,
  );
  assert.doesNotMatch(unmarked, /holds it again/u);
});

test('owner ruling 6: a reader rung family refuses two entries with the same rung', () => {
  assert.deepEqual(rungTable({ A_READER: 1, B_READER: 2 }), {
    A_READER: 1,
    B_READER: 2,
  });
  assert.throws(
    () => rungTable({ A_READER: 139, B_READER: 139 }),
    /reader rung 139 is taken twice in one family: A_READER and B_READER/u,
  );
});

test('the builder form and the AI drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(applied([recordType]));
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(permissionByNameKind, targets);
  const offer = offers.find(
    (o) => (o as { permissionId: string }).permissionId === READ,
  );
  assert.ok(offer, 'the builder offers the viewing permission');
  assert.equal(
    offers.some((o) =>
      (o as { permissionId: string }).permissionId.endsWith('_update'),
    ),
    false,
    'a non-viewing permission was offered',
  );
  const input = customization.changeKindFormInput(permissionByNameKind, offer, {
    mark: 'byName',
  });
  assert.deepEqual(input, mark);
  const [built] = customization.changeKindMembers(
    permissionByNameKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declarePermissionByName'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-permission-by-name',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Only people I name may see examples',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

// BATCH-250A (LABOUR-COST-1 review N1): the stock slip and return record
// types a line-stock link makes are linked by reference, not as lines, yet
// they say which items left stock for which record. The mark takes them with
// their host, whether the link came before or after the mark, the card lists
// them, and unmarking the slip alone while its record stays marked is refused.
test('review N1: the mark takes in the stock slip and return types of the marked record type', () => {
  const RO_READ = 'northstar.app:permission.custom_repair_order_read';
  const roMark = {
    kind: 'declarePermissionByName',
    permission: RO_READ,
    mark: 'byName',
  };
  const stockTypes = (authored: Json) => {
    const binding = (authored.operations as Json[]).find((o) => o.lineStock)!
      .lineStock as Json;
    const headerOf = (operationId: unknown) =>
      String(
        (
          (
            (authored.operations as Json[]).find(
              (o) => o.operationId === operationId,
            )!.documentPosting as Json
          ).header as Json
        ).entity,
      );
    return [
      headerOf((binding.slip as Json).issueOperation),
      headerOf((binding.return as Json).returnOperation),
    ];
  };
  const lineStockFirst = (() => {
    const result = fixture.applyChain([
      fixture.hostChange(),
      fixture.lineStockMember(),
      roMark,
    ]);
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result).slice(0, 300),
    );
    return (result as { authored: Json }).authored;
  })();
  const [slip, putBack] = stockTypes(lineStockFirst);
  const slipPermissions = (lineStockFirst.permissions as Json[]).filter(
    (p) =>
      p.lifecycle !== 'retired' &&
      [slip, putBack].includes(String((p.resource as Json).targetId)),
  );
  // view, add, change, archive, restore of each, take, put back, and draft.
  assert.ok(slipPermissions.length >= 8, String(slipPermissions.length));
  assert.ok(
    slipPermissions.some((p) => String(p.label).startsWith('Take ')),
    'no take permission found',
  );
  assert.deepEqual(
    slipPermissions.filter((p) => p.byNameOnly !== true).map((p) => p.label),
    [],
    'a stock slip or return permission of the marked record type stays held by "all"',
  );
  // Born marked: the link added after the mark gives the same marks.
  const markFirst = fixture.applyChain([
    fixture.hostChange(),
    roMark,
    fixture.lineStockMember(),
  ]);
  assert.equal(markFirst.status, 'applied');
  assert.deepEqual(
    markedIds((markFirst as { authored: Json }).authored),
    markedIds(lineStockFirst),
    'a stock link added after the mark left its slips with "all"',
  );
  // The card's offer lists them.
  const offer = byNameOffers(
    (
      fixture.applyChain([fixture.hostChange(), fixture.lineStockMember()]) as {
        authored: Json;
      }
    ).authored,
  ).find((o) => o.permissionId === RO_READ)!;
  assert.ok(
    offer.covers.some((label) => label.startsWith('Take ')),
    offer.covers.join(', '),
  );
  // The slip type alone cannot be unmarked while its record stays marked.
  const slipRead = slipPermissions.find((p) => p.action === 'read')!;
  const refused = fixture.applyChain([
    fixture.hostChange(),
    fixture.lineStockMember(),
    roMark,
    {
      kind: 'declarePermissionByName',
      permission: slipRead.permissionId,
      mark: 'all',
    },
  ]);
  assert.equal(
    refused.status,
    'refused',
    JSON.stringify(refused).slice(0, 300),
  );
  assert.match(JSON.stringify(refused), /is given by name only with/u);
});

// BATCH-250A (LABOUR-COST-1 review M4): every write to an owner-built record
// returns it, so the operation gateway asks for its read. A composed role
// that may add but not view would be refused every add; the composer asks for
// the view, by name, when the role is made, and takes the role with it.
test('review M4: a composed role that may add an owner-built record but not view it is asked for the view', () => {
  const CREATE = 'northstar.app:permission.custom_example_create';
  const role = (applicationPermissions: string[]) => ({
    kind: 'saveStaffRole',
    role: {
      roleKey: 'example-clerk',
      label: 'Example clerk',
      applicationPermissions,
    },
  });
  // BATCH-250A fix (review F1): asked by the draft step, on the candidate.
  const refused = customization.draftedRoleMissingRead(
    parse(role([CREATE])),
    applied([recordType, role([CREATE, READ])]),
  ) ?? { status: 'made' };
  assert.equal(
    refused.status,
    'refused',
    'a role that may add but not view was made without asking for the view',
  );
  assert.match(
    JSON.stringify(refused),
    /A role that may “[^”]+” must also view the record it changes: add “[^”]+” \(northstar\.app:permission\.custom_example_read\)\./u,
    'the refusal does not name the view the role needs',
  );
  const made = applied([recordType, role([CREATE, READ])]);
  assert.ok(
    (made.staffRoles as Json[]).some((r) => r.roleKey === 'example-clerk'),
  );
});

// BATCH-250A fix (review F1, ruling): the view is asked for only of a role
// written by the change being drafted now. A role recorded before the rule
// (add, no view) was legal and worked; the recorded chain is replayed from the
// base on every draft, by the worker and at go-live (all through
// applyCustomizationPatches) and by the release upgrade
// (replayCustomizationPatches), and none of them may refuse it.
test('review F1: a role recorded with add but no view replays on every later draft, its fix and the upgrade; a new one is still asked', () => {
  const CREATE = 'northstar.app:permission.custom_example_create';
  const role = (applicationPermissions: string[], roleKey = 'time-clerk') => ({
    kind: 'saveStaffRole',
    role: { roleKey, label: 'Time clerk ' + roleKey, applicationPermissions },
  });
  const recorded = [recordType, role([CREATE])];
  const unrelated = {
    kind: 'addField',
    entity: 'northstar.app:entity.custom_example',
    field: { label: 'Shelf', type: 'text' },
  };
  // An unrelated change drafted on top of the old role applies.
  const later = apply([...recorded, unrelated]);
  assert.equal(
    later.status,
    'applied',
    'an unrelated change was refused because of a role recorded before the view rule: ' +
      JSON.stringify(later).slice(0, 300),
  );
  assert.equal(
    customization.draftedRoleMissingRead(
      parse(unrelated),
      (later as { authored: Json }).authored,
    ),
    null,
    'the draft step asked an unrelated change for a role it does not write',
  );
  // The change that adds the view to the old role applies and is not asked.
  const fix = role([CREATE, READ]);
  const fixed = applied([...recorded, unrelated, fix]);
  assert.equal(customization.draftedRoleMissingRead(parse(fix), fixed), null);
  assert.deepEqual(
    (fixed.staffRoles as Json[]).find((r) => r.roleKey === 'time-clerk')
      ?.applicationPermissions,
    [CREATE, READ].sort(),
  );
  // The release upgrade replays the whole chain over it.
  for (const chain of [
    [...recorded, unrelated],
    [...recorded, unrelated, fix],
  ]) {
    const upgraded = replayCustomizationPatches(
      base as never,
      chain.map(parse),
    );
    assert.notEqual(
      upgraded.status,
      'replayConflict',
      'the upgrade replay refused a role recorded before the view rule: ' +
        JSON.stringify(upgraded).slice(0, 400),
    );
  }
  // A role with add but no view written by the change drafted now is asked.
  const fresh = role([CREATE], 'new-clerk');
  const candidate = applied([...recorded, unrelated, fresh]);
  assert.match(
    JSON.stringify(
      customization.draftedRoleMissingRead(parse(fresh), candidate),
    ),
    /must also view the record it changes/u,
    'a role drafted now with add but no view was not asked for the view',
  );
});

// BATCH-250A fix (ruling): the owner is told, on the roles page, about every
// existing role that may add or change an owner-built record but not view it;
// the role is not widened.
test('review F1 ruling: the roles page names an existing role that may add a record but not view it', async () => {
  const CREATE = 'northstar.app:permission.custom_example_create';
  const authored = applied([
    recordType,
    {
      kind: 'saveStaffRole',
      role: {
        roleKey: 'time-clerk',
        label: 'Time clerk',
        applicationPermissions: [CREATE],
      },
    },
  ]);
  const unread = customization.rolesMissingRead(authored);
  assert.deepEqual(
    unread.map((entry) => [entry.roleLabel, entry.readId]),
    [['Time clerk', READ]],
    'an existing role that may add but not view is not named',
  );
  assert.deepEqual(
    (authored.staffRoles as Json[]).find((r) => r.roleKey === 'time-clerk')
      ?.applicationPermissions,
    [CREATE],
    'the role was widened',
  );
  const { unreadRoles } =
    await import('../../apps/web/src/component-registry.js');
  const line = unreadRoles({ choices: [], unread });
  assert.match(
    line,
    /The role <strong>Time clerk<\/strong> may “[^”]+” but cannot view that record, so its holders are refused that change: add “[^”]+” <code>northstar\.app:permission\.custom_example_read<\/code> to it\./u,
  );
  assert.equal(
    customization.rolesMissingRead(
      applied([
        recordType,
        {
          kind: 'saveStaffRole',
          role: {
            roleKey: 'time-clerk',
            label: 'Time clerk',
            applicationPermissions: [CREATE, READ],
          },
        },
      ]),
    ).length,
    0,
  );
});

// BATCH-250A fix (review N1-a, ruling): a retired stock link keeps its slip
// and return types in the marked record type's family, so the slips already
// written stay marked and the slip's view cannot be unmarked on its own.
test('review N1-a: a retired stock link keeps its slip types in the family', () => {
  const RO_READ = 'northstar.app:permission.custom_repair_order_read';
  const marked = fixture.applyChain([
    fixture.hostChange(),
    fixture.lineStockMember(),
    { kind: 'declarePermissionByName', permission: RO_READ, mark: 'byName' },
  ]);
  assert.equal(marked.status, 'applied');
  const retired = structuredClone((marked as { authored: Json }).authored);
  const links = (retired.operations as Json[]).filter((o) => o.lineStock);
  assert.ok(links.length > 0, 'the fixture has no stock link');
  for (const link of links) link.lifecycle = 'retired';
  const binding = links[0]!.lineStock as Json;
  const slipHeader = String(
    (
      (
        (retired.operations as Json[]).find(
          (o) => o.operationId === (binding.slip as Json).issueOperation,
        )!.documentPosting as Json
      ).header as Json
    ).entity,
  );
  const slipRead = (retired.permissions as Json[]).find(
    (p) =>
      p.action === 'read' &&
      p.lifecycle !== 'retired' &&
      String((p.resource as Json).targetId) === slipHeader,
  )!;
  const unmarkSlip = fixture.applyChain(
    [
      {
        kind: 'declarePermissionByName',
        permission: slipRead.permissionId,
        mark: 'all',
      },
    ],
    retired as never,
  );
  assert.equal(
    unmarkSlip.status,
    'refused',
    'the slip view of a retired stock link was unmarked on its own while its record stays marked',
  );
  const offer = byNameOffers(retired).find((o) => o.permissionId === RO_READ)!;
  assert.ok(
    offer.covers.some((label) => label.startsWith('Take ')),
    'the card no longer lists the slip permissions of a retired stock link',
  );
});
