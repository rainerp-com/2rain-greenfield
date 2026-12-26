// postgres-suite: postgres-594 (estimate 120 s)
/**
 * JOB-GAPS-276 on PostgreSQL. A ready-made list brings its prices into a
 * record of the same currency, to the cent; in another currency, or for a
 * person who may not see them, the lines come without a price and it is said.
 * An action that needs a line, a price or a photo is refused in words by every
 * way it is made, and writes nothing.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  EXTRA,
  EXTRA_PHOTO_CATEGORY,
  EXTRA_PHOTOS,
  EXTRAS,
  extraTypes,
  needsPhoto,
  needsPrice,
  needsTask,
  PRICE_FROM,
  PRICE_TO,
  pricedFill,
  prices,
} from '../helpers/job-gaps-276-setup.js';
import { field, fillHostPatches, id } from '../helpers/line-fill-fixture.js';
import { words } from '../helpers/rate-hires.js';
import { hide, roleReadsRelease } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const PATTERN = 'custom_pattern';
const SHEET = 'custom_sheet';
const FILL = 'custom_sheet_fill_pattern';
const STATE = `northstar.app:derived_state_field.machine.${EXTRA}`;
let made: unknown;
const release = () =>
  (made ??= roleReadsRelease(
    ...fillHostPatches(),
    ...prices,
    pricedFill(),
    // Ben may not see what a line costs, neither on the list nor on the sheet.
    hide(`${SHEET}_lines`, PRICE_TO),
    hide(`${PATTERN}_lines`, PRICE_FROM),
    extraTypes,
    needsTask,
    needsPrice,
    needsPhoto,
  ));
let shared: ReturnType<typeof shop> | undefined;
const world = () => (shared ??= shop());
async function shop() {
  const w = await roleReadsWorldOf('job-gaps', release());
  /** A ready-made list that makes one: a frame at 18.50, glass at 4.00 and screws without a price. */
  const kit = async (currency?: string) => {
    const pattern = await w.made(PATTERN, {
      name: 'Door',
      batch: '1',
      ...(currency && { currency }),
    });
    for (const [n, note, amount, price] of [
      ['1', 'Frame', '1', '18.5'],
      ['2', 'Glass', '4', '4'],
      ['3', 'Screws', '8', null],
    ] as const)
      await w.made(
        `${PATTERN}_lines`,
        { line_number: n, note, amount, ...(price && { price }) },
        { parent: pattern },
      );
    return pattern;
  };
  const sheet = async (pattern: string, currency?: string) =>
    w.made(
      SHEET,
      { name: 'Job', ordered: '2', ...(currency && { currency }) },
      { pattern },
    );
  const preview = (who: Person, record: string) =>
    w.run(who.actor, (view) =>
      w.world.runtime.operationGateway.previewLineFill(
        view,
        id('operation', 'sheet_fill_pattern'),
        record,
      ),
    );
  /** The lines the fill added, as somebody who sees everything reads them. */
  const lines = async (added: readonly string[]) =>
    (await Promise.all(added.map((one) => w.get(w.ana, `${SHEET}_lines`, one))))
      .map((one) => one!.values)
      .map((values) => [
        values[field('sheet_lines_note')],
        Number(values[field('sheet_lines_amount')]),
        values[PRICE_TO] == null ? null : Number(values[PRICE_TO]),
      ])
      .sort();
  const press = async (who: Person, record: string) => {
    const seen = await preview(who, record);
    const done = await w.invokeAs(who, FILL, seen.input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    const result = done.capabilityResult as {
      lines: string[];
      notes?: string[];
    };
    return { seen, result, lines: await lines(result.lines) };
  };
  return { ...w, kit, sheet, preview, press };
}
const PRICED = [
  ['Frame', 2, 18.5],
  ['Glass', 8, 4],
  ['Screws', 16, null],
];
const EMPTY = PRICED.map(([note, many]) => [note, many, null]);

test('the prices of a ready-made list come to the cent where the currency is the same, and are never multiplied', async () => {
  const w = await world();
  const done = await w.press(w.ana, await w.sheet(await w.kit('CAD'), 'CAD'));
  assert.deepEqual(done.lines, PRICED);
  assert.equal(done.seen.notes, undefined);
  assert.equal(done.result.notes, undefined);
});

test('another currency, or none, leaves the price empty and says so before and after', async () => {
  const w = await world();
  const cad = await w.kit('CAD');
  for (const [pattern, currency, note] of [
    [
      cad,
      'USD',
      '“Price” is left empty on 2 lines: it is in CAD there and in USD here. Nothing is converted.',
    ],
    [
      cad,
      undefined,
      '“Price” is left empty on 2 lines: no currency is chosen here.',
    ],
    [
      await w.kit(),
      undefined,
      '“Price” is left empty on 2 lines: no currency is chosen where it comes from.',
    ],
  ] as const) {
    const done = await w.press(w.ana, await w.sheet(pattern, currency));
    assert.deepEqual(done.lines, EMPTY, 'a price came in another currency');
    assert.deepEqual(done.seen.notes, [note]);
    assert.deepEqual(done.result.notes, [note]);
  }
});

test('who may not see the price adds the lines without it, and reads neither the price nor its currency', async () => {
  const w = await world();
  const sheet = await w.sheet(await w.kit('CAD'), 'CAD');
  const done = await w.press(w.ben, sheet);
  assert.doesNotMatch(
    JSON.stringify([done.seen, done.result]),
    /18\.5|CAD/u,
    'the price was told to somebody who may not see it',
  );
  assert.deepEqual(done.lines, EMPTY, 'a hidden price was copied');
  assert.deepEqual(done.result.notes, [
    '“Price” is left empty: you may not see it, so it is not copied.',
  ]);
});

test('a price or a currency changed after the review is reviewed again', async () => {
  const w = await world();
  const sheet = await w.sheet(await w.kit('CAD'), 'CAD');
  const seen = await w.preview(w.ana, sheet);
  await w.act(w.ana, SHEET, 'update', sheet, {
    patch: { [field('sheet_currency')]: 'USD' },
  });
  await assert.rejects(
    w.invokeAs(w.ana, FILL, seen.input as never),
    { code: 'lineFill.stalePreview' },
    'prices of the old currency were added',
  );
});

test('Ask needs a line under Tasks and a price; In order needs a photo; by a request, the assistant and for each its own words', async () => {
  const w = await world();
  const stage = async (recordId: string) =>
    (await w.get(w.ana, EXTRA, recordId))!.values[STATE];
  const extra = async (name: string, more: Record<string, unknown> = {}) =>
    w.made(EXTRA, { name, ...more });
  const press = async (
    recordId: string,
    action: string,
    channel: 'UI' | 'AGENT',
  ) =>
    w.world
      .invoke(
        `${EXTRA}_action_${action}`,
        {
          recordId,
          expectedRevision: (await w.get(w.ana, EXTRA, recordId))!.revision,
        },
        { channel, actor: w.ana.actor },
      )
      .then(
        ({ outcome }: { outcome: string }) => outcome,
        (error: unknown) => (error as Error).message,
      );
  const task = (parent: string) =>
    w.made(`${EXTRA}_lines`, { line_number: '1', task: 'Fit' }, { parent });
  for (const channel of ['UI', 'AGENT'] as const) {
    const priced = { currency: 'CAD', price: '0' };
    const bare = await extra('E-1', priced);
    assert.match(
      await press(bare, 'ask', channel),
      /^Ask is not possible now\. E-1 has no line under “.*Tasks.*” yet\. Add one first\. Nothing was changed\.$/u,
      'an extra without a task was sent',
    );
    // A line that was archived does not count; one that stands does.
    const gone = await task(bare);
    await w.act(w.ana, `${EXTRA}_lines`, 'archive', gone);
    assert.match(await press(bare, 'ask', channel), /has no line under/u);
    await task(bare);
    assert.equal(await stage(bare), `northstar.app:state.${EXTRA}_new`);
    // 0 is a price.
    assert.equal(await press(bare, 'ask', channel), 'succeeded');
    assert.equal(await stage(bare), `northstar.app:state.${EXTRA}_waiting`);

    const free = await extra('E-2');
    await task(free);
    assert.equal(
      await press(free, 'ask', channel),
      'Ask is not possible now. “Price” on E-2 is empty. Write it there first. Nothing was changed.',
      'an extra without a price was sent',
    );
    assert.equal(
      await press(free, 'in_order', channel),
      '“Photos” is empty. Add a file there first, then press “In order”.',
      'it was put in order without a photo',
    );
    await photo(w, free);
    assert.equal(await press(free, 'in_order', channel), 'succeeded');
  }
});

test('on the pages: the review says why a price is empty, the added lines hold it, and the record page refuses in words', async () => {
  const w = await world();
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release(),
    port: 0,
  });
  try {
    const page = (local: string, record: string) => {
      const url = new URL('/', app.baseUrl);
      url.searchParams.set('surface', `northstar.app:surface.${local}_detail`);
      url.searchParams.set('record', record);
      url.searchParams.set(
        `northstar.app:parameter.${local}_get_legal_entity_scope`,
        COMPANY,
      );
      return url;
    };
    const cookie = `northstar-demo-actor=${w.ana.actor}`;
    const post = async (url: URL, form: Record<string, string>) =>
      (
        await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { cookie, origin: url.origin },
          body: new URLSearchParams(form),
        })
      ).text();
    const hiddenOf = (html: string, holding: string) => {
      const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
        .map((m) => m[0])
        .find((f) => f.includes(holding));
      assert.ok(form, `no form holds ${holding}: ${words(html).slice(-600)}`);
      return Object.fromEntries(
        [
          ...form.matchAll(
            /<(?:input|button)[^>]*name="([^"]+)" value="([^"]*)"/gu,
          ),
        ].map((m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')]),
      );
    };
    const url = page(SHEET, await w.sheet(await w.kit('CAD'), 'USD'));
    const review = await post(url, {
      lineFill: id('operation', 'sheet_fill_pattern'),
    });
    const said =
      '“Price” is left empty on 2 lines: it is in CAD there and in USD here. Nothing is converted.';
    assert.ok(words(review).includes(said), words(review).slice(-900));
    const added = await post(url, hiddenOf(review, 'previewDigest'));
    assert.match(words(added), /Lines added/u);
    assert.ok(words(added).includes(said), words(added).slice(-900));

    const same = page(SHEET, await w.sheet(await w.kit('CAD'), 'CAD'));
    const priced = words(
      await post(same, { lineFill: id('operation', 'sheet_fill_pattern') }),
    );
    assert.match(priced, /Price/u);
    assert.match(priced, /18\.50?/u);
    assert.doesNotMatch(priced, /left empty/u);

    const extra = page(EXTRA, await w.made(EXTRA, { name: 'E-9', price: '5' }));
    const html = await (await fetch(extra, { headers: { cookie } })).text();
    const asked = await post(extra, hiddenOf(html, '>Ask<'));
    const refused = asked.includes('confirmationGrant')
      ? await post(extra, hiddenOf(asked, 'confirmationGrant'))
      : asked;
    assert.match(words(refused), /E-9 has no line under “.*Tasks.*” yet\./u);
  } finally {
    await app.close();
  }
});

/** A published photo in the record's own place, as an upload leaves it. */
async function photo(w: Awaited<ReturnType<typeof world>>, recordId: string) {
  const at = [w.tenant, w.environment];
  const bytes = Buffer.from(`photo-${randomUUID()}`);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const upload = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
     VALUES ($1, $2, $3, $4, 'image/png', $5)`,
    [...at, COMPANY, digest, bytes],
  );
  await w.admin.query(
    `INSERT INTO platform.document_upload_staging (tenant_id, environment_id, upload_id, principal_id, owner_scope, entity_id, record_id, field_id, file_name, content_type, digest, bytes, category_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'photo.png', 'image/png', $9, $10, $11)`,
    [
      ...at,
      upload,
      w.ana.principal,
      COMPANY,
      EXTRAS,
      recordId,
      EXTRA_PHOTOS,
      digest,
      bytes,
      EXTRA_PHOTO_CATEGORY,
    ],
  );
  await w.admin.query(
    `INSERT INTO platform.document_versions (tenant_id, environment_id, link_id, version_id, upload_id, owner_scope, digest, entity_id, record_id, record_revision, field_id, file_name, actor_id, release_id, scan_policy_version, category_id, retention_class)
     SELECT $1, $2, gen_random_uuid(), gen_random_uuid(), $3, $4, $5, $6, $7, 1, $8, 'photo.png', $9, release_id, 'fixture/v1', $10, 'northstar.documents:retention.manual'
       FROM platform.active_release_pointers WHERE tenant_id = $1 AND environment_id = $2`,
    [
      ...at,
      upload,
      COMPANY,
      digest,
      EXTRAS,
      recordId,
      EXTRA_PHOTOS,
      w.ana.principal,
      EXTRA_PHOTO_CATEGORY,
    ],
  );
}
