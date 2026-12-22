/**
 * MENU-VISIBILITY-1: a reviewed change hides lists from the menu and brings
 * them back. The stored key, the refusals, the reader rung, the one menu rule
 * in all of its readers, the landing page with few lists left, the queues
 * that follow their list, the review sentence, the platform update and the
 * parity of the form and the AI drafter.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  readCompiledSurfaceManifest,
  type CompiledSurfaceDefinition,
} from '../../apps/web/src/surface-contract.js';
import type { launcherQueues } from '../../apps/web/src/surface-launcher.js';
import {
  launcherTiles,
  listRecordCount,
} from '../../apps/web/src/surface-launcher.js';
import { menuTerms } from '../../apps/web/src/component-registry.js';
import { renderSurfaceRuntime } from '../../apps/web/src/surface-runtime.js';
import {
  MENU_VISIBILITY_SURFACE_READER,
  isMenuSurface,
  landingLauncherId,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { menuVisibilityKind } from '../../packages/customization/src/change-kinds/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { checkSurfaceGrammarConformance } from '../../packages/dev-tooling/src/surface-grammar-conformance/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  projectionBinding,
  requiredProjection,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  type LoadedRequestRuntimeDefinition,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';

type Json = Record<string, unknown>;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Json;
const surface = (local: string) => 'northstar.app:surface.' + local;
const ORDERS = surface('sales_order_list');
const RECEIPTS = surface('expected_receipt_list');
const TODAY = surface('inventory_today');
const WAREHOUSE = surface('inventory_warehouse');
const change = (hide: readonly string[], show: readonly string[] = []) => ({
  kind: 'saveMenuVisibility',
  hide,
  show,
});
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
function refusal(chain: unknown[], from: Json = base): string {
  const result = apply(chain, from);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  const { code, message } = result as { code: string; message: string };
  assert.equal(code, 'CUSTOMIZE_MENU_VISIBILITY_INVALID', message);
  return message;
}
const surfacesOf = (definition: Json) => definition.surfaces as Json[];
const find = (definition: Json, id: string) =>
  surfacesOf(definition).find((entry) => entry.surfaceId === id)!;
/** Every list in the menu, in the definition's order. */
const menuLists = (definition: Json) =>
  surfacesOf(definition)
    .filter((entry) => entry.surfaceRole === 'list' && isMenuSurface(entry))
    .map((entry) => String(entry.surfaceId));

const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
async function compile(chain: unknown[]) {
  const result = await customization.compileInSandbox({
    acknowledgement,
    base,
    chain: chain.map(parse),
    tip: customization.serializeRelease(tip),
  });
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status !== 'compiled' && result).slice(0, 2000),
  );
  return result.steps.map((step) => ({
    text: step.rendered.text,
    compiled: customization.parseSerializedRelease(step.release).compiled,
  }));
}
type Compiled = Awaited<ReturnType<typeof compile>>[number]['compiled'];
/** The compiled release as one signed-in request reads it. */
function withView<T>(
  compiled: Compiled,
  work: (view: RequestRuntimeView) => T,
) {
  const tenantId = '10000000-0000-4000-8000-000000000001';
  const environmentId = '20000000-0000-4000-8000-000000000002';
  const principalId = '40000000-0000-4000-8000-000000000004';
  const definition = {
    tenantId,
    environmentId,
    pointer: { fence: 7, pointerId: '30000000-0000-4000-8000-000000000003' },
    release: {
      contentHash: compiled.releaseRoot,
      releaseId: '50000000-0000-4000-8000-000000000005',
    },
    projections: Object.fromEntries(
      Object.entries(REQUEST_RUNTIME_PROJECTION_FAMILIES).map(
        ([key, family]) => [
          key,
          {
            ...requiredProjection(compiled, family),
            payload: projectionBinding(compiled, family).payload,
          },
        ],
      ),
    ),
  } as unknown as LoadedRequestRuntimeDefinition;
  return new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId,
      environmentId,
      principalId,
    })),
    { load: async () => definition },
    {
      authorize: async () => ({
        decision: 'ALLOW' as const,
        decisionVersion: 'northstar.current-policy-decision/v1' as const,
        policyVersion: 'menu-test',
      }),
      readCurrentVersion: async () => ({ policyVersion: 'menu-test' }),
    },
  ).run({}, async (view) => work(view));
}
const navIds = (html: string) =>
  [...html.matchAll(/data-nav-id="([^"]+)"/gu)].map((match) => match[1]!);
const queueIds = (html: string) =>
  [...html.matchAll(/data-queue="[^"]*?launcher_tile\.([^"]+)"/gu)].map(
    (match) => match[1]!,
  );

/** The conformance reading of the menu agrees with the compiled one. */
function assertConforms(
  manifest: ReturnType<typeof readCompiledSurfaceManifest>,
) {
  const report = checkSurfaceGrammarConformance(
    manifest.surfaces as never,
    manifest.navigation as never,
  );
  assert.deepEqual(
    report.violations.filter((entry) => /NAVIGATION/u.test(entry.ruleId)),
    [],
  );
}

test('hiding writes one key on the chosen lists, and showing them again restores the bytes', () => {
  const hidden = applied([change([ORDERS, RECEIPTS])]);
  const expected = structuredClone(applied([])) as Json;
  for (const id of [ORDERS, RECEIPTS])
    (find(expected, id).workspace as Json).menuHidden = true;
  expected.package = hidden.package;
  assert.deepEqual(hidden, expected, 'the change wrote something else');
  const back = applied([
    change([ORDERS, RECEIPTS]),
    change([], [RECEIPTS, ORDERS]),
  ]);
  assert.deepEqual(
    back,
    { ...structuredClone(base), package: back.package },
    'showing a list again left something behind',
  );
  // Absent, never false and never filled in.
  assert.doesNotMatch(
    JSON.stringify(normalizeApplicationPackage(back)),
    /menuHidden/u,
  );
});

test('a choice that names nothing, one list twice, an unknown list or no change is refused in plain words', () => {
  assert.match(refusal([change([])]), /at least one list/u);
  assert.match(refusal([change([ORDERS], [ORDERS])]), /each list once/u);
  assert.match(refusal([change([ORDERS, ORDERS])]), /each list once/u);
  assert.match(
    refusal([change([surface('sales_order_detail')])]),
    /is not a list in the menu/u,
  );
  assert.match(
    refusal([change([surface('no_such_list')])]),
    /is not a list in the menu/u,
  );
  assert.match(refusal([change([], [ORDERS])]), /is already in the menu/u);
  assert.match(
    refusal([change([ORDERS]), change([ORDERS, RECEIPTS])]),
    /“Sales orders” is already hidden/u,
  );
});

test('the page the application opens on and the last list cannot be hidden', () => {
  assert.equal(landingLauncherId(base), TODAY);
  const today = apply([change([TODAY])]);
  assert.equal(today.status, 'refused', 'the opening page was hidden');
  assert.match(refusal([change([TODAY])]), /“Today” is where the application/u);
  const lists = menuLists(base);
  assert.equal(
    apply([change(lists)]).status,
    'refused',
    'every list was hidden from the menu',
  );
  assert.match(refusal([change(lists)]), /At least one list stays/u);
  // One list and Today is allowed; then that list is the last one.
  const [last, ...rest] = lists;
  applied([change([...rest, WAREHOUSE])]);
  assert.match(
    refusal([change([...rest, WAREHOUSE]), change([last!])]),
    /At least one list stays/u,
  );
});

test('a hidden list raises the reader rung; without one the release keeps its bytes and rung', async () => {
  const [hidden, shown] = await compile([
    change([ORDERS]),
    change([], [ORDERS]),
  ]);
  const rung = (compiled: Compiled) =>
    requiredProjection(compiled, REQUEST_RUNTIME_PROJECTION_FAMILIES.surface)
      .requiredRuntimeCapability.minimumVersion;
  assert.equal(
    rung(hidden!.compiled),
    MENU_VISIBILITY_SURFACE_READER,
    'a hidden list needs no newer reader',
  );
  assert.ok(rung(shown!.compiled) < MENU_VISIBILITY_SURFACE_READER);
  // The approver reads the list, its queues and that access is unchanged.
  assert.match(
    hidden!.text,
    /Hides “Sales orders” from the menu for everyone, in every company, with the queues [^.\n]*To ship \(Today\)/u,
  );
  assert.match(hidden!.text, /It does not restrict access/u);
  assert.match(
    shown!.text,
    /Shows “Sales orders” in the menu again for everyone, in every company, with the queues/u,
  );
});

test('the menu leaves out a hidden list and its queues, an empty group goes, and the list still opens by its address', async () => {
  const contacts = [surface('party_list'), surface('party_role_list')];
  const companies = surface('legal_entity_list');
  const [step] = await compile([change([ORDERS, ...contacts, companies])]);
  await withView(step!.compiled, (view) => {
    const home = renderSurfaceRuntime(view, '/');
    assert.equal(home.statusCode, 200);
    assertConforms(readCompiledSurfaceManifest(view));
    const listed = navIds(home.html);
    for (const id of [ORDERS, ...contacts, companies])
      assert.ok(!listed.includes(id), `${id} is still in the menu`);
    assert.ok(listed.includes(surface('customer_invoice_list')));
    assert.doesNotMatch(home.html, /nav-group-label">Contacts</u);
    const queues = queueIds(home.html);
    assert.deepEqual(
      queues,
      ['today_receive', 'today_get_paid', 'today_reorder'],
      'a queue on a hidden list is drawn',
    );
    assert.match(home.html, new RegExp(`data-surface-id="${TODAY}"`, 'u'));
    // Placement only: the address still opens the page.
    const opened = renderSurfaceRuntime(view, '/?surface=' + ORDERS);
    assert.equal(opened.statusCode, 200, 'a hidden list no longer opens');
    assert.match(opened.html, new RegExp(`data-surface-id="${ORDERS}"`, 'u'));
  });
});

test('with five or fewer destinations left the menu still omits hidden lists and the application opens on Today', async () => {
  const kept = [surface('item_stock_list'), surface('stock_count_list')];
  const hide = menuLists(base).filter((id) => !kept.includes(id));
  const [step] = await compile([change([...hide, WAREHOUSE])]);
  await withView(step!.compiled, (view) => {
    const manifest = readCompiledSurfaceManifest(view);
    assert.equal(manifest.navigation, null, 'the compiled tree is not null');
    const home = renderSurfaceRuntime(view, '/');
    assert.match(
      home.html,
      new RegExp(`data-surface-id="${TODAY}"`, 'u'),
      'the application does not open on Today',
    );
    assert.deepEqual(
      navIds(home.html).sort(),
      [...kept].sort(),
      'the flat menu lists something else',
    );
    assert.deepEqual(
      queueIds(home.html),
      ['today_reorder'],
      'a queue on a hidden list is drawn',
    );
    // The conformance reading of the menu agrees with the runtime's.
    assertConforms(manifest);
  });
});

test('a launcher neither draws nor reads a queue whose list is hidden, and does both once it is shown', async () => {
  const launcher = find(base, TODAY).launcher as Parameters<
    typeof launcherQueues
  >[0];
  const manifest = (definition: Json) =>
    surfacesOf(definition) as unknown as readonly CompiledSurfaceDefinition[];
  const drawn = async (definition: Json) => {
    const asked: unknown[] = [];
    const tiles = await launcherTiles(
      {} as never,
      launcher,
      manifest(definition),
      null,
      {
        previewEligibility: async (_view: unknown, queryId: unknown) => {
          asked.push(queryId);
          return 'eligible';
        },
      } as never,
      new Date('2026-12-22T00:00:00Z'),
      null,
      false,
    );
    return tiles.map((tile) => tile.label);
  };
  assert.deepEqual(await drawn(base), [
    'To receive',
    'To ship',
    'Not yet paid',
    'To reorder',
  ]);
  const hidden = applied([change([ORDERS])]);
  assert.deepEqual(
    await drawn(hidden),
    ['To receive', 'Not yet paid', 'To reorder'],
    'a queue on a hidden list is drawn',
  );
  assert.deepEqual(
    find(hidden, TODAY).launcher,
    launcher,
    'the queue declaration was edited',
  );
  assert.equal(
    (await drawn(applied([change([ORDERS]), change([], [ORDERS])]))).length,
    4,
  );
});

test('a platform update replays the choice, forgets a list it removed and shows a list it adds', () => {
  const chain = [parse(change([ORDERS, RECEIPTS]))];
  const next = structuredClone(base);
  next.surfaces = surfacesOf(next).filter(
    (entry) => entry.surfaceId !== RECEIPTS,
  );
  // The removed list's own queues go with it in a real update.
  for (const id of [TODAY, WAREHOUSE]) {
    const launcher = find(next, id).launcher as { tiles: Json[] };
    launcher.tiles = launcher.tiles.filter((t) => t.surface !== RECEIPTS);
  }
  const added = structuredClone(find(next, surface('price_list_list')));
  added.surfaceId = surface('added_list');
  surfacesOf(next).push(added);
  const origins = [{ patchId: 'p1', differentBase: true, parent: base }];
  const report = replayCustomizationPatches(next, chain, origins as never);
  assert.deepEqual(
    'findings' in report ? report.findings : [],
    [],
    'an update that removes a hidden list is blocked',
  );
  const result = customization.applyCustomizationPatches(
    next,
    chain,
    origins as never,
  );
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 300));
  const lists = menuLists((result as { authored: Json }).authored);
  assert.ok(!lists.includes(ORDERS), 'the choice was not replayed');
  assert.ok(lists.includes(surface('added_list')), 'an added list is hidden');
  // Drafted now, against the version it is for, the same choice is refused.
  assert.match(refusal([change([RECEIPTS])], next), /is not a list/u);
});

test('the form, the Menu panel and the AI drafter propose the same change', async () => {
  const definition = normalizeApplicationPackage(
    applied([change([RECEIPTS])]),
  ) as unknown as Json;
  const targets = customization.customizationTargets(definition as never);
  const [offer] = customization.changeKindOffers(menuVisibilityKind, targets);
  const { shown, hidden } = offer as customization.MenuVisibilityOffer;
  assert.deepEqual(
    hidden.map((entry) => entry.label),
    ['Expected receipts'],
  );
  assert.ok(!shown.some((entry) => entry.surfaceId === TODAY));
  assert.deepEqual(shown.find((entry) => entry.surfaceId === ORDERS)?.queues, [
    'To ship (Today)',
    'Pick and ship (Warehouse)',
  ]);
  const input = customization.changeKindFormInput(menuVisibilityKind, offer, {
    [`hide:${ORDERS}`]: 'yes',
    [`show:${RECEIPTS}`]: 'yes',
  });
  assert.deepEqual(input, change([ORDERS], [RECEIPTS]));
  const composed = customization.composeMenuVisibility(definition, {
    hide: [ORDERS],
    show: [RECEIPTS],
  });
  assert.ok(composed.status === 'proposed');
  assert.deepEqual(composed.change, input);
  assert.match(
    customization.draftingSystemPrompt(targets),
    /Lists hidden from the menu \(saveMenuVisibility show\):\n- northstar\.app:surface\.expected_receipt_list — Expected receipts/u,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['saveMenuVisibility'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'menu-visibility',
      next() {
        const answer = answers[asked];
        asked += 1;
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'We do not use sales orders; bring expected receipts back',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, input);
});

test('the preview says how many records a list holds, and an unread count is unavailable, never zero', async () => {
  const counted = (
    eligibility: string,
    company: string | null,
    invoke: () => Promise<unknown>,
  ) =>
    withView(tip.compiled, (view) =>
      listRecordCount(
        view,
        readCompiledSurfaceManifest(view).surfaces.find(
          (entry) => entry.surfaceId === ORDERS,
        ),
        company,
        { previewEligibility: async () => eligibility, invoke } as never,
      ),
    );
  const company = '74000000-0000-4000-8000-000000000001';
  const three = async () => ({ listCoverage: { totalCount: 3 } });
  const never = async () => assert.fail('an ineligible count was read');
  assert.equal(await counted('eligible', company, three), 3);
  assert.equal(await counted('ineligible', company, never), null);
  assert.equal(await counted('eligible', null, never), null);
  assert.equal(
    await counted('eligible', company, () => Promise.reject(new Error('x'))),
    null,
  );
  const shown = (count: number | null) =>
    menuTerms({
      menu: { shown: [], hidden: [] },
      terms: {
        hide: [{ surfaceId: ORDERS, label: 'Sales orders', queues: [] }],
        show: [],
      },
      counts: new Map([[ORDERS, count]]),
    });
  assert.match(shown(1), /Sales orders<\/strong>: 1 record</u);
  assert.match(shown(0), /: 0 records</u);
  assert.match(shown(null), /: the number of records is unavailable</u);
  assert.match(shown(null), /It does not restrict access/u);
});
