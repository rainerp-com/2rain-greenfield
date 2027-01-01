import { expect, test, type Page, type Route } from '@playwright/test';

import { renderFilesFields } from '../../src/files-fields.js';
import { SURFACE_CLIENT_SCRIPT } from '../../src/surface-client.js';

/**
 * FILES-DROPZONE-1 fix round 1: the files-field block and the shipped client
 * script, in a real browser with the document routes answered by the test (no
 * database). A record form with a two-category field still saves; a stored
 * upload never vanishes when the list cannot be read; stored pictures are
 * downloaded once; the words follow the file's category and the answer.
 */

const entityId = 'northstar.app:entity.equipment_type';
const fieldId = 'northstar.app:field.photos';
const category = (local: string, contentTypes: string[], maxBytes: number) => ({
  schemaVersion: 'v6',
  categoryId: `northstar.app:category.${local}`,
  entityId,
  fieldId,
  label: local,
  contentTypes,
  maxBytes,
  maxCount: 4,
  required: false,
  retentionClass: 'northstar.documents:retention.manual',
  visibility: 'internal',
  documentExpiryDate: null,
});

function viewWith(categories: ReturnType<typeof category>[], maxCount: number) {
  return {
    projections: {
      documents: {
        payload: {
          kind: 'documentsPayload',
          schemaVersion: 'northstar.documents-payload/v1',
          fields: [
            {
              schemaVersion: 'v6',
              type: 'files',
              entityId,
              fieldId,
              label: 'Photos',
              maxCount,
              required: false,
              allowedCategoryIds: categories.map((c) => c.categoryId),
            },
          ],
          categories,
          bindings: [
            {
              entityId,
              queryId: 'northstar.app:query.get',
              attachPermissionId: 'northstar.app:permission.a',
              attachOperationId: 'northstar.app:operation.a',
              surfaceIds: ['northstar.app:surface.detail'],
            },
          ],
        },
      },
    },
  } as never;
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

async function serve(
  page: Page,
  view: ReturnType<typeof viewWith>,
  max: number,
  uploads = true,
) {
  const block = renderFilesFields(
    view,
    {
      surfaceId: 'northstar.app:surface.detail',
      entityId,
      companyId: null,
    },
    { kind: 'record', recordId: 'r1', uploads },
  );
  void max;
  await page.route('https://app.test/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta name="erp-csrf" content="tok"><form id="surface-record-form" method="post" action="/save"><input name="title" value="x" required>${block}<button id="save">Save</button></form><script>${SURFACE_CLIENT_SCRIPT}</script>`,
    }),
  );
  await page.route('https://app.test/save', (route) =>
    route.fulfill({ contentType: 'text/html', body: 'saved' }),
  );
}

const record = (n: number) => ({
  linkId: `link-${String(n)}`,
  versionId: `version-${String(n)}`,
  fieldId,
  categoryId: null,
  fileName: `photo-${String(n)}.png`,
  contentType: 'image/png',
  byteLength: PNG.length,
});

test('a two-category files field does not stop the record form from saving', async ({
  page,
}) => {
  await serve(
    page,
    viewWith(
      [
        category('front', ['image/png'], 1024),
        category('back', ['image/png'], 1024),
      ],
      2,
    ),
    2,
  );
  await page.route(/\/documents\?.*mode=list/u, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto('https://app.test/');
  await expect(page.locator('[data-files-category-select]')).toBeVisible();
  expect(
    await page
      .locator('#surface-record-form')
      .evaluate((form) => (form as HTMLFormElement).checkValidity()),
  ).toBe(true);
  await page.click('#save');
  await expect(page.locator('body')).toHaveText('saved');
});

test('a stored upload stays when the list cannot be read, and the add tile stays hidden on a full field', async ({
  page,
}) => {
  await serve(
    page,
    viewWith([category('photo', ['image/png'], 1 << 20)], 1),
    1,
  );
  let listFails = false;
  let lists = 0;
  const stored: ReturnType<typeof record>[] = [];
  await page.route(/\/documents\?.*mode=list/u, (route) => {
    lists++;
    return listFails
      ? route.fulfill({ status: 500, json: {} })
      : route.fulfill({ json: stored });
  });
  await page.route(/\/documents\?.*mode=preview/u, (route) =>
    route.fulfill({ body: PNG, contentType: 'image/png' }),
  );
  await page.route(/\/documents\?.*mode=upload/u, (route: Route) => {
    stored.push(record(1));
    listFails = true;
    return route.fulfill({ status: 201, json: stored[0] });
  });
  await page.goto('https://app.test/');
  await expect(page.locator('[data-files-add]')).toBeVisible();
  await page.locator('[data-files-input]').setInputFiles({
    name: 'photo-1.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.locator('.files-item[data-state="done"]')).toHaveCount(1);
  await expect(page.locator('[data-files-status]')).toContainText(
    'photo-1.png added',
  );
  await expect(page.locator('[data-files-add]')).toBeHidden();
  expect(lists).toBeGreaterThan(1);
});

test('stored pictures are downloaded once, not again on every refresh, and each has a Download link', async ({
  page,
}) => {
  await serve(
    page,
    viewWith([category('photo', ['image/png'], 1 << 20)], 4),
    4,
  );
  const stored = [record(1)];
  let previews = 0;
  await page.route(/\/documents\?.*mode=list/u, (route) =>
    route.fulfill({ json: stored }),
  );
  await page.route(/\/documents\?.*mode=small/u, (route) => {
    previews++;
    return route.fulfill({ body: PNG, contentType: 'image/png' });
  });
  await page.route(/\/documents\?.*mode=upload/u, (route) => {
    stored.push(record(2));
    return route.fulfill({ status: 201, json: stored[1] });
  });
  await page.goto('https://app.test/');
  await expect(page.locator('img.files-tile__image')).toHaveCount(1);
  await page.locator('[data-files-input]').setInputFiles({
    name: 'photo-2.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.locator('.files-item[data-state="done"]')).toHaveCount(2);
  await expect(page.locator('img.files-tile__image')).toHaveCount(2);
  // Version 1 once, version 2 once: the refresh reused the first tile.
  expect(previews).toBe(2);
  await expect(
    page.getByRole('link', { name: 'Download photo-1.png' }),
  ).toHaveAttribute('href', /mode=download/u);
});

test('FILE-ROOM-1: a photo is made smaller before it is sent, a kind the server does not read becomes a JPEG, the list shows the small copy, and people are told that the room fills up', async ({
  page,
}) => {
  await serve(
    page,
    viewWith([category('photo', ['image/jpeg', 'image/png'], 1 << 20)], 4),
    4,
  );
  const sent: { name: string; type: string; bytes: Buffer }[] = [];
  const asked: string[] = [];
  await page.route(/\/documents\?/u, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const mode = url.searchParams.get('mode')!;
    asked.push(mode);
    if (mode === 'list')
      return route.fulfill({
        json: [{ ...record(1), contentType: 'image/jpeg' }],
        headers: { 'x-file-room': '91' },
      });
    if (mode === 'small')
      return route.fulfill({ contentType: 'image/png', body: PNG });
    sent.push({
      name: url.searchParams.get('fileName')!,
      type: (await request.headerValue('content-type'))!,
      bytes: request.postDataBuffer()!,
    });
    return route.fulfill({ status: 201, json: record(2) });
  });
  await page.goto('https://app.test/');
  await expect(page.locator('img.files-tile__image')).toHaveCount(1);
  expect(asked).not.toContain('preview');
  await expect(page.locator('[data-files-room]')).toHaveText(
    'The room for files is 91 % full. Ask whoever runs this system for more before it is full.',
  );
  // Made in the page: larger than its place takes, and a WebP.
  const drawn = (type: string) =>
    page.evaluate(async (kind) => {
      const canvas = document.createElement('canvas');
      canvas.width = 3000;
      canvas.height = 1500;
      const at = canvas.getContext('2d')!;
      const points = at.createImageData(3000, 1500);
      for (let n = 0; n < points.data.length; n++)
        points.data[n] = n % 4 === 3 ? 255 : (n * 7919) % 97;
      at.putImageData(points, 0, 0);
      const blob = await new Promise<Blob>((resolve) =>
        canvas.toBlob((one) => resolve(one!), kind, 0.95),
      );
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const one of bytes) text += String.fromCharCode(one);
      return btoa(text);
    }, type);
  for (const [name, type] of [
    ['a.jpg', 'image/jpeg'],
    ['b.webp', 'image/webp'],
  ] as const) {
    const buffer = Buffer.from(await drawn(type), 'base64');
    expect(buffer.length).toBeGreaterThan(1 << 20);
    await page
      .locator('[data-files-input]')
      .setInputFiles({ name, mimeType: type, buffer });
    await expect
      .poll(() => sent.at(-1)?.name)
      .toBe(name.replace('webp', 'jpg'));
    const one = sent.at(-1)!;
    expect(one.type).toBe('image/jpeg');
    expect(one.bytes.subarray(0, 2).toString('hex')).toBe('ffd8');
    expect(one.bytes.length).toBeLessThan(buffer.length);
  }
});

test('FILE-SEARCH-3: beside a file stands why a search does not look into it, until it does; where nothing reads files it is said once', async ({
  page,
}) => {
  await serve(
    page,
    viewWith([category('photo', ['image/png'], 1 << 20)], 4),
    4,
  );
  let off = true;
  let words: string | undefined;
  await page.route(/\/documents\?/u, (route) => {
    const mode = new URL(route.request().url()).searchParams.get('mode');
    if (mode !== 'list')
      return route.fulfill({ contentType: 'image/png', body: PNG });
    return route.fulfill({
      json: [{ ...record(1), ...(words && { notSearched: words }) }, record(2)],
      ...(off && { headers: { 'x-files-unread': '1' } }),
    });
  });
  await page.goto('https://app.test/');
  await expect(page.locator('.files-item')).toHaveCount(2);
  await expect(page.locator('[data-files-unread]')).toHaveText(
    'Words inside files are not searched here yet: no file has been read.',
  );
  const note = page.locator('[data-file-not-searched]');
  await expect(note).toHaveCount(0);
  off = false;
  words = 'Not searched yet: its words are still to be read.';
  await page.reload();
  await expect(note).toHaveText(words);
  await expect(page.locator('[data-files-unread]')).toHaveCount(0);
  await expect(
    page.locator('.files-item', { has: note }).getByRole('link', {
      name: 'Open photo-1.png',
    }),
  ).toBeVisible();
  // The list is read again on the same page: its tiles stay, the note goes.
  words = undefined;
  await page.evaluate(() => document.dispatchEvent(new Event('files-turned')));
  await expect(note).toHaveCount(0);
  await expect(page.locator('.files-item')).toHaveCount(2);
});

test('the words follow the file category and the answer, and failures are said once and tied to Retry', async ({
  page,
}) => {
  await serve(
    page,
    viewWith(
      [
        category('front', ['image/png'], 5 * 1024 * 1024),
        category('scan', ['application/pdf'], 20 * 1024 * 1024),
      ],
      4,
    ),
    4,
  );
  await page.route(/\/documents\?.*mode=list/u, (route) =>
    route.fulfill({ json: [] }),
  );
  let upload: (route: Route) => Promise<void> = (route) =>
    route.fulfill({ status: 500, json: {} });
  await page.route(/\/documents\?.*mode=upload/u, (route) => upload(route));
  await page.goto('https://app.test/');
  const select = page.locator('[data-files-category-select]');
  const input = page.locator('[data-files-input]');
  await input.setInputFiles({
    name: 'a.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.locator('[data-files-status]')).toHaveText(
    'Choose a category first.',
  );
  // The PDF category: PNG is refused in that category's words.
  await select.selectOption({ label: 'scan' });
  await input.setInputFiles({
    name: 'a.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.locator('.files-tile__message')).toHaveText('Only PDF');
  await page.getByRole('button', { name: 'Dismiss a.png' }).click();
  // The image category has its own, smaller, limit.
  await select.selectOption({ label: 'front' });
  await input.setInputFiles({
    name: 'big.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(6 * 1024 * 1024),
  });
  await expect(page.locator('.files-tile__message')).toHaveText(
    'Too large: limit is 5 MB',
  );
  await page.getByRole('button', { name: 'Dismiss big.png' }).click();
  // A 413 for a file under the limit says the server's words, not size words.
  upload = (route) =>
    route.fulfill({
      status: 413,
      json: { message: 'The room for files is full.' },
    });
  await input.setInputFiles({
    name: 'ok.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  const message = page.locator('.files-tile__message');
  await expect(message).toHaveText('The room for files is full.');
  await expect(message).not.toHaveAttribute('role', 'alert');
  const id = await message.getAttribute('id');
  expect(id).toBeTruthy();
  await expect(
    page.getByRole('button', { name: 'Dismiss ok.png' }),
  ).toHaveAttribute('aria-describedby', id!);
  await expect(page.locator('[data-files-status]')).toHaveText(
    'ok.png was not added',
  );
});

test('the add tile keeps the focus when the list arrives and the tiles are drawn again', async ({
  page,
}) => {
  await serve(
    page,
    viewWith([category('photo', ['image/png'], 1 << 20)], 4),
    4,
  );
  // The chooser listener is registered before the page loads, not as a
  // one-shot `waitForEvent` just before the key: Playwright switches picker
  // interception on asynchronously when a waiter is made, so an Enter pressed
  // right after it could open a picker nobody was listening for (CI run
  // 47756214944; the same race a0e23f95c fixed in the journey).
  const choosers: unknown[] = [];
  page.on('filechooser', (chooser) => choosers.push(chooser));
  let answer: () => void = () => undefined;
  const late = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(/\/documents\?.*mode=list/u, async (route) => {
    await late;
    await route.fulfill({ json: [record(1)] });
  });
  await page.route(/\/documents\?.*mode=preview/u, (route) =>
    route.fulfill({ body: PNG, contentType: 'image/png' }),
  );
  await page.goto('https://app.test/');
  const add = page.locator('[data-files-add]');
  await add.focus();
  await expect(add).toBeFocused();
  answer();
  await expect(page.locator('.files-item')).toHaveCount(1);
  await expect(add).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => choosers.length).toBe(1);
});

test('Enter on the add tile opens the picker whether the list has answered or not', async ({
  page,
}) => {
  await serve(
    page,
    viewWith([category('photo', ['image/png'], 1 << 20)], 4),
    4,
  );
  // The listener is registered first and collects every picker: Playwright
  // turns picker interception on asynchronously when a one-shot waiter is
  // made, so a key pressed right after `waitForEvent` can beat it (the CI
  // flake on the composed journey; a bare button and input fails the same).
  const choosers: unknown[] = [];
  page.on('filechooser', (chooser) => choosers.push(chooser));
  let answer: () => void = () => undefined;
  const late = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(/\/documents\?.*mode=list/u, async (route) => {
    await late;
    await route.fulfill({ json: [record(1)] });
  });
  await page.route(/\/documents\?.*mode=preview/u, (route) =>
    route.fulfill({ body: PNG, contentType: 'image/png' }),
  );
  await page.goto('https://app.test/');
  const add = page.locator('[data-files-add]');
  await add.focus();
  await expect(add).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => choosers.length).toBe(1);
  answer();
  await expect(page.locator('.files-item')).toHaveCount(1);
  await expect(add).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => choosers.length).toBe(2);
});

/**
 * The owner's screenshots. With FILES_DROPZONE_OUT set, the real block (the
 * server markup, the shipped stylesheet and script) is drawn for a record
 * with a Customize-built images-only "Image" field and a documents "Photos"
 * field, as the record page, the edit form and the create form, wide and at
 * phone width. The whole application is not in the frame.
 */
test('screenshots of the block', async ({ page }) => {
  const out = process.env.FILES_DROPZONE_OUT;
  test.skip(!out, 'FILES_DROPZONE_OUT names the screenshot folder');
  const { mkdirSync } = await import('node:fs');
  const { LEDGER_STYLES } = await import('../../src/ledger-styles.js');
  const { DESIGN_TOKENS } = await import('../../src/design-tokens.js');
  const { patchFromForm } = await import('../../src/customize-screen.js');
  mkdirSync(out!, { recursive: true });
  const built = patchFromForm({
    kind: 'addDocumentField',
    entity: entityId,
    label: 'Image',
    maxCount: '1',
    accepted: 'images',
    categories: '',
  } as never) as { patches: Record<string, unknown>[] };
  const imageField = {
    schemaVersion: 'v6',
    type: 'files',
    entityId,
    fieldId: 'northstar.app:field.custom_image',
    label: 'Image',
    maxCount: 1,
    required: false,
    allowedCategoryIds: [built.patches[1]!.categoryId],
  };
  const photosField = {
    ...imageField,
    fieldId,
    label: 'Photos',
    maxCount: 4,
    allowedCategoryIds: [],
  };
  const view = {
    projections: {
      documents: {
        payload: {
          kind: 'documentsPayload',
          schemaVersion: 'northstar.documents-payload/v1',
          fields: [imageField, photosField],
          categories: [
            {
              ...category('image', ['image/jpeg', 'image/png'], 20 << 20),
              categoryId: built.patches[1]!.categoryId,
              contentTypes: built.patches[1]!.contentTypes,
              label: built.patches[1]!.label,
              fieldId: imageField.fieldId,
            },
          ],
          bindings: [
            {
              entityId,
              queryId: 'northstar.app:query.get',
              attachPermissionId: 'northstar.app:permission.a',
              attachOperationId: 'northstar.app:operation.a',
              surfaceIds: ['northstar.app:surface.detail'],
            },
          ],
        },
      },
    },
  } as never;
  const target = {
    surfaceId: 'northstar.app:surface.detail',
    entityId,
    companyId: null,
  };
  const stored = [
    { ...record(1), fieldId: imageField.fieldId },
    { ...record(2), fieldId },
    { ...record(3), fieldId },
  ];
  await page.route(/\/documents\?.*mode=list/u, (route) =>
    route.fulfill({ json: stored }),
  );
  await page.route(/\/documents\?.*mode=preview/u, (route) =>
    route.fulfill({ body: PNG, contentType: 'image/png' }),
  );
  const scene = (
    mode: Parameters<typeof renderFilesFields>[2],
    inForm: boolean,
  ) => {
    const block = renderFilesFields(view, target, mode);
    const body = inForm
      ? `<form id="surface-record-form" class="panel data-panel"><h2>Details</h2><label>Name <input value="Forklift"></label>${block}<p><button type="button" class="primary-action">Save</button></p></form>`
      : `<section class="panel data-panel files-panel" data-files-section><h2>Images and files</h2>${block}</section>`;
    return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${DESIGN_TOKENS}${LEDGER_STYLES}</style><meta name="erp-csrf" content="tok"><main style="padding:16px;max-width:1100px">${body}</main><script>${SURFACE_CLIENT_SCRIPT}</script>`;
  };
  const scenes: [string, Parameters<typeof renderFilesFields>[2], boolean][] = [
    ['record', { kind: 'record', recordId: 'r1', uploads: true }, false],
    ['edit', { kind: 'record', recordId: 'r1', uploads: true }, true],
    ['create', { kind: 'create' }, true],
  ];
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 700 });
    for (const [name, mode, inForm] of scenes) {
      await page.route('https://app.test/', (route) =>
        route.fulfill({ contentType: 'text/html', body: scene(mode, inForm) }),
      );
      await page.goto('https://app.test/');
      await page.waitForLoadState('networkidle');
      if (mode.kind === 'record')
        await expect(page.locator('img.files-tile__image')).toHaveCount(3);
      await page.screenshot({
        path: `${out!}/${name}-${String(width)}.png`,
        fullPage: true,
      });
      await page.unroute('https://app.test/');
    }
  }
  // The Customize-built images-only field with nothing stored: the square.
  await page.unroute(/\/documents\?.*mode=list/u);
  await page.route(/\/documents\?.*mode=list/u, (route) =>
    route.fulfill({ json: [] }),
  );
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.route('https://app.test/', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: scene({ kind: 'record', recordId: 'r1', uploads: true }, true),
      }),
    );
    await page.goto('https://app.test/');
    await expect(page.locator('[data-files-add]').first()).toBeVisible();
    await page.screenshot({
      path: `${out!}/images-only-square-${String(width)}.png`,
      fullPage: true,
    });
    await page.unroute('https://app.test/');
  }
});

test('uploads off: a stored file is still shown, with its Download link', async ({
  page,
}) => {
  await serve(
    page,
    viewWith([category('photo', ['image/png'], 1 << 20)], 4),
    4,
    false,
  );
  await page.route(/\/documents\?.*mode=list/u, (route) =>
    route.fulfill({ json: [record(1)] }),
  );
  await page.route(/\/documents\?.*mode=preview/u, (route) =>
    route.fulfill({ body: PNG, contentType: 'image/png' }),
  );
  await page.goto('https://app.test/');
  await expect(page.locator('[data-files-add-item]')).toHaveCount(0);
  await expect(page.locator('.files-item[data-state="done"]')).toHaveCount(1);
  await expect(
    page.getByRole('link', { name: 'Download photo-1.png' }),
  ).toHaveAttribute('href', /mode=download/u);
});
