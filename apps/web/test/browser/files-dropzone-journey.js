import { mkdirSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { expect } from '@playwright/test';
/**
 * FILES-DROPZONE-1: the generic files field as a square drop zone, driven
 * through Customize (a files field on Item, a record type every business has)
 * and the real record page, edit form and create form. The document routes
 * are answered by the test, because an upload needs a malware scanner worker
 * the browser fixtures do not run; the server-side upload path has its own
 * PostgreSQL tests. What this proves is what the page does with the answers:
 * the tile, the thumbnail, the progress, the plain error words, retry on a
 * busy server and the disabled tile on a create form.
 */
function pictureOf(width, height) {
    const raw = Buffer.alloc((width * 3 + 1) * height);
    for (let y = 0; y < height; y++) {
        const row = y * (width * 3 + 1);
        for (let x = 0; x < width; x++) {
            raw[row + 1 + x * 3] = 40 + Math.floor((x / width) * 120);
            raw[row + 2 + x * 3] = 90 + Math.floor((y / height) * 100);
            raw[row + 3 + x * 3] = 130;
        }
    }
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]);
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const sum = Buffer.alloc(4);
        sum.writeUInt32BE(crc32(body));
        return Buffer.concat([length, body, sum]);
    };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(width, 0);
    head.writeUInt32BE(height, 4);
    head[8] = 8;
    head[9] = 2;
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', head),
        chunk('IDAT', deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}
async function addFilesField(page, base, label, maxCount, categories, imagesOnly = false) {
    await page.goto(`${base}/?customize`);
    const form = page.locator('[data-customize-form="addDocumentField"]');
    await form.locator('select[name="entity"]').selectOption({ label: 'Item' });
    await form.locator('input[name="label"]').fill(label);
    await form.locator('input[name="maxCount"]').fill(String(maxCount));
    await form.locator('input[name="categories"]').fill(categories);
    if (imagesOnly)
        await form.locator('select[name="accepted"]').selectOption('images');
    await form.getByRole('button', { name: 'Draft files field' }).click();
    await page
        .getByRole('button', { name: 'Approve', exact: true })
        .click({ timeout: 180_000 });
    await page
        .getByRole('button', { name: 'Activate now' })
        .click({ timeout: 180_000 });
    await expect(page.locator('[data-customize-result="activated"]')).toBeVisible({ timeout: 180_000 });
}
/**
 * Screens the owner looks at, at 1280 and 390 wide, saved as PNGs in `out`.
 * With `assert` the new block's behaviour is also checked; without it the
 * run only photographs (the before pass, taken on a tree without the block).
 */
export async function exerciseFilesDropzone(page, base, out, assert) {
    mkdirSync(out, { recursive: true });
    // The first field is built in Customize as images only: it is the square.
    await addFilesField(page, base, 'Image', 1, '', assert);
    await addFilesField(page, base, 'Photos', 4, 'Gallery');
    const list = `${base}/?surface=${encodeURIComponent('northstar.app:surface.item_list')}`;
    await page.goto(list);
    await page.locator('tbody tr a').first().click();
    const record = page.url();
    const editUrl = new URL((await page
        .getByRole('link', { name: 'Edit', exact: true })
        .getAttribute('href')), base).href;
    await page.goto(list);
    await page.getByRole('link', { name: 'New', exact: true }).first().click();
    const createUrl = page.url();
    const picture = pictureOf(240, 240);
    let stored = [];
    let uploadAnswers = [];
    let release = () => undefined;
    if (assert) {
        await page.route(/\/documents\?.*mode=list/u, (route) => route.fulfill({ json: stored }));
        await page.route(/\/documents\?.*mode=preview/u, (route) => route.fulfill({ body: picture, contentType: 'image/png' }));
        await page.route(/\/documents\?.*mode=upload/u, async (route) => {
            const answer = uploadAnswers.shift();
            if (answer)
                await answer(route);
            else
                await route.fulfill({ status: 500, json: { message: 'No answer.' } });
        });
    }
    const accepted = (fileName, fieldId) => async (route) => {
        stored = [
            ...stored,
            {
                linkId: 'link-' + String(stored.length),
                versionId: 'version-' + String(stored.length),
                fieldId,
                categoryId: null,
                fileName,
                contentType: 'image/png',
                byteLength: picture.length,
            },
        ];
        await route.fulfill({ status: 201, json: stored.at(-1) });
    };
    const shots = [
        ['record', record],
        ['edit', editUrl],
        ['create', createUrl],
    ];
    for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const [name, url] of shots) {
            await page.goto(url);
            await page.waitForLoadState('networkidle');
            await page.screenshot({
                path: `${out}/${name}-${width}.png`,
                fullPage: true,
            });
        }
    }
    if (!assert)
        return;
    // The record page and the edit form draw each field as its own block.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(record);
    const blocks = page.locator('[data-files-field]');
    await expect(blocks).toHaveCount(2);
    const image = blocks.nth(0);
    await expect(image.locator('.files-field__label')).toHaveText('Image');
    await expect(image.locator('.files-field__help')).toHaveText('Up to 1 image, JPG or PNG, 20 MB');
    const tile = image.locator('[data-files-add]');
    await expect(tile).toBeVisible();
    await expect(tile).toContainText('Add image');
    await expect(image).toHaveAttribute('data-files-kind', 'image');
    await expect(image.locator('[data-files-photo]')).toHaveAttribute('capture', 'environment');
    await expect(tile).toContainText('or drop here');
    const box = (await tile.boundingBox());
    expect(Math.abs(box.width - box.height)).toBeLessThan(2);
    expect(box.width).toBeGreaterThan(120);
    await expect(blocks.nth(1).locator('.files-field__help')).toHaveText('Up to 4 files, PDF, JPG or PNG, 20 MB each');
    // A wrong file type and a file over the limit are refused in plain words.
    const choose = image.locator('[data-files-input]');
    await choose.setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('hello'),
    });
    await expect(image.locator('.files-tile__message')).toHaveText('Only JPG or PNG');
    await expect(image.locator('[data-files-status]')).toContainText('notes.txt');
    await image.getByRole('button', { name: 'Dismiss notes.txt' }).click();
    await choose.setInputFiles({
        name: 'huge.png',
        mimeType: 'image/png',
        buffer: Buffer.alloc(21 * 1024 * 1024),
    });
    await expect(image.locator('.files-tile__message')).toHaveText('Too large: limit is 20 MB');
    await image.getByRole('button', { name: 'Dismiss huge.png' }).click();
    // The thumbnail shows at once, before the server has answered.
    const field = 'northstar.app:field.custom_item_image';
    const held = new Promise((resolve) => {
        release = resolve;
    });
    uploadAnswers = [
        async (route) => {
            await held;
            await accepted('forklift.png', field)(route);
        },
    ];
    await choose.setInputFiles({
        name: 'forklift.png',
        mimeType: 'image/png',
        buffer: picture,
    });
    const pending = image.locator('.files-item[data-state="uploading"]');
    await expect(pending).toHaveCount(1);
    await expect(pending.locator('img.files-tile__image')).toBeVisible();
    await expect(pending.locator('img.files-tile__image')).toHaveAttribute('src', /^data:image\/png;base64,/u);
    await expect(pending.getByRole('progressbar')).toHaveAttribute('aria-label', 'Uploading forklift.png');
    await page.screenshot({
        path: `${out}/record-uploading-1280.png`,
        fullPage: true,
    });
    release();
    // Done: the stored picture takes the tile and a one-image field is full.
    const done = image.locator('.files-item[data-state="done"]');
    await expect(done).toHaveCount(1);
    await expect(done.locator('img.files-tile__image')).toBeVisible();
    await expect(done.locator('a.files-tile__face')).toHaveAttribute('href', /mode=preview/u);
    await expect(image.locator('[data-files-status]')).toContainText('forklift.png added');
    await expect(tile).toBeHidden();
    await page.screenshot({
        path: `${out}/record-uploaded-1280.png`,
        fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 900 });
    await page.screenshot({
        path: `${out}/record-uploaded-390.png`,
        fullPage: true,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    // A busy server (429) is retried by the page; a failure offers Retry.
    const gallery = blocks.nth(1);
    const galleryField = 'northstar.app:field.custom_item_photos';
    uploadAnswers = [
        (route) => route.fulfill({
            status: 429,
            headers: { 'retry-after': '1' },
            json: { message: 'File transfers are busy. Try again.' },
        }),
        accepted('front.png', galleryField),
        (route) => route.fulfill({ status: 500, json: { message: 'Broken.' } }),
    ];
    await gallery.locator('[data-files-input]').setInputFiles({
        name: 'front.png',
        mimeType: 'image/png',
        buffer: picture,
    });
    await expect(gallery.locator('.files-item[data-state="done"]')).toHaveCount(1, { timeout: 15_000 });
    await expect(gallery.locator('[data-files-add]')).toBeVisible();
    await gallery.locator('[data-files-input]').setInputFiles({
        name: 'side.png',
        mimeType: 'image/png',
        buffer: picture,
    });
    const failed = gallery.locator('.files-item[data-state="error"]');
    await expect(failed.locator('.files-tile__message')).toHaveText('Upload failed. Retry');
    uploadAnswers = [accepted('side.png', galleryField)];
    await failed.getByRole('button', { name: 'Retry side.png' }).click();
    await expect(gallery.locator('.files-item[data-state="done"]')).toHaveCount(2);
    // The tile is a real button: Enter opens the file picker. Two orders are
    // held: the key lands before the stored list has answered (the list is held
    // back), and after it. The chooser listener is registered first and
    // collects every picker: Playwright switches picker interception on
    // asynchronously when a one-shot waiter is created, so a key pressed right
    // after `waitForEvent` could open a picker nobody was listening for. That
    // was the flake (CI runs 47674132035 and 47679862195); the page was right.
    const choosers = [];
    page.on('filechooser', (chooser) => choosers.push(chooser));
    await page.goto(record);
    stored = [];
    const listAnswer = /\/documents\?.*mode=list/u;
    let answerList = () => undefined;
    const listHeld = new Promise((resolve) => {
        answerList = resolve;
    });
    let answered = () => undefined;
    const listed = new Promise((resolve) => {
        answered = resolve;
    });
    const hold = async (route) => {
        await listHeld;
        await route.fulfill({ json: stored });
        answered();
    };
    await page.route(listAnswer, hold);
    await page.reload();
    const add = blocks.nth(1).locator('[data-files-add]');
    await expect(add).toBeVisible();
    await add.focus();
    await expect(add).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => choosers.length).toBe(1);
    expect(choosers[0]?.isMultiple()).toBe(true);
    // The list answers after the key: the tile keeps the focus and still works.
    answerList();
    await listed;
    await page.unroute(listAnswer, hold);
    await expect(add).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => choosers.length).toBe(2);
    expect(choosers[1]?.isMultiple()).toBe(true);
    page.removeAllListeners('filechooser');
    // The edit form carries the blocks without adding anything to the write.
    await page.goto(editUrl);
    const form = page.locator('#surface-record-form');
    await expect(form.locator('[data-files-field]')).toHaveCount(2);
    await expect(form.locator('[data-files-add]').first()).toBeVisible();
    expect(await form.locator('[data-files-field] [name]').count()).toBe(0);
    // A create form has no record yet: the tile says so and does nothing.
    await page.goto(createUrl);
    const disabled = page.locator('[data-files-field] .files-tile__button');
    await expect(disabled).toHaveCount(2);
    await expect(disabled.first()).toBeDisabled();
    await expect(disabled.first()).toContainText('Save first, then add images');
    await expect(page.locator('[data-files-field] input[type="file"]')).toHaveCount(0);
}
