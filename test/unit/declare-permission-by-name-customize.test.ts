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
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { explicitOnlyPermissions } from '../../packages/canonical-model/src/capability-engine-grants.js';
import * as customization from '../../packages/customization/src/index.js';
import { permissionByNameKind } from '../../packages/customization/src/change-kinds/index.js';
import * as fixture from '../helpers/line-stock-fixture.js';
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
const permissionOf = (authored: Json, id: string) =>
  (authored.permissions as Json[]).find((p) => p.permissionId === id)!;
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

test('the mark is written on the permission only, and removing it restores the bytes', () => {
  const before = applied([recordType]);
  const marked = applied([recordType, mark]);
  assert.equal(permissionOf(marked, READ).byNameOnly, true);
  const strip = structuredClone(marked);
  delete permissionOf(strip, READ).byNameOnly;
  assert.deepEqual(strip, before, 'the mark changed something else');
  assert.deepEqual(applied([recordType, mark, unmark]), before);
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

test('the review card names the roles that lose it and, unmarked, regain it', () => {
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
  assert.match(
    marked,
    /given by name only\. People with full roles will not see it until it is given to them by name\. Access change: the roles with all permissions lose it when this goes live: “Admin”\. Roles that name it keep it: “Pay clerk”\./u,
    marked,
  );
  const unmarked = card(after, before);
  assert.match(
    unmarked,
    /Access change: “Example read” \(northstar\.app:permission\.custom_example_read\) is no longer given by name only\. Every role with all permissions holds it again when this goes live: “Admin”\./u,
    unmarked,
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
