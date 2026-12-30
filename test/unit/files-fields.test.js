"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const files_fields_js_1 = require("../../apps/web/src/files-fields.js");
const document_http_js_1 = require("../../apps/web/src/document-http.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const field_member_draft_js_1 = require("../../packages/customization/src/field-member-draft.js");
const surface_client_js_1 = require("../../apps/web/src/surface-client.js");
const entityId = 'northstar.app:entity.equipment_type';
const category = (local, contentTypes, maxBytes = 20 * 1024 * 1024) => ({
    schemaVersion: 'v6',
    categoryId: `northstar.app:category.${local}`,
    entityId,
    fieldId: 'northstar.app:field.photos',
    label: local,
    contentTypes,
    maxBytes,
    maxCount: 4,
    required: false,
    retentionClass: 'northstar.documents:retention.manual',
    visibility: 'internal',
    documentExpiryDate: null,
});
function viewWith(categories, maxCount, fieldId = 'northstar.app:field.photos') {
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
                    categories: categories.map((c) => ({ ...c, fieldId })),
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
    };
}
const target = {
    surfaceId: 'northstar.app:surface.detail',
    entityId,
    companyId: null,
};
(0, node_test_1.default)('FILES-DROPZONE-1: an image-only field with room for four is a grid of squares with plain help and an images-only picker', () => {
    const html = (0, files_fields_js_1.renderFilesFields)(viewWith([category('photo', ['image/jpeg', 'image/png'])], 4), target, { kind: 'record', recordId: 'r1', uploads: true });
    strict_1.default.match(html, /data-document-field="northstar.app:field.photos"/u);
    strict_1.default.match(html, /data-files-kind="image"/u);
    strict_1.default.match(html, /Up to 4 images, JPG or PNG, 20 MB each/u);
    strict_1.default.doesNotMatch(html, /Up to \d+ files/u);
    strict_1.default.match(html, /<input type="file" data-files-input accept="image\/jpeg,image\/png" multiple>/u);
    strict_1.default.doesNotMatch(html, /application\/pdf/u);
    strict_1.default.match(html, /data-document-camera hidden/u);
    strict_1.default.match(html, /capture="environment"/u);
    strict_1.default.match(html, /<button type="button" class="files-tile__button" data-files-add hidden/u);
    strict_1.default.match(html, /Add image<\/span><span class="files-tile__hint">or drop here/u);
    strict_1.default.match(html, /data-files-fields="\/documents\?surface=northstar\.app%3Asurface\.detail&amp;record=r1"/u);
    // Nothing in the block is submitted with the record form.
    strict_1.default.doesNotMatch(html, /\sname=/u);
});
(0, node_test_1.default)('FILES-DROPZONE-1: a one-image field is singular and a documents field keeps PDF with no camera', () => {
    const one = (0, files_fields_js_1.renderFilesFields)(viewWith([category('photo', ['image/png'])], 1), target, { kind: 'record', recordId: 'r1', uploads: true });
    strict_1.default.match(one, /Up to 1 image, PNG, 20 MB/u);
    strict_1.default.doesNotMatch(one, /multiple/u);
    const documents = (0, files_fields_js_1.renderFilesFields)(viewWith([category('scan', ['application/pdf', 'image/jpeg', 'image/png'])], 2), target, { kind: 'record', recordId: 'r1', uploads: true });
    strict_1.default.match(documents, /data-files-kind="file"/u);
    strict_1.default.match(documents, /Up to 2 files, PDF, JPG or PNG, 20 MB each/u);
    strict_1.default.match(documents, /accept="application\/pdf,image\/jpeg,image\/png"/u);
    strict_1.default.doesNotMatch(documents, /capture=/u);
    strict_1.default.match(documents, /Add file/u);
});
(0, node_test_1.default)('FILES-DROPZONE-1: a create form shows a disabled tile that says to save first, with no picker and no upload address', () => {
    const html = (0, files_fields_js_1.renderFilesFields)(viewWith([category('photo', ['image/png'])], 1), target, { kind: 'create' });
    strict_1.default.match(html, /<button type="button" class="files-tile__button" disabled/u);
    strict_1.default.match(html, /Save first, then add images/u);
    strict_1.default.doesNotMatch(html, /type="file"|data-files-fields/u);
});
const twoCategories = () => viewWith([
    category('front', ['image/png'], 5 * 1024 * 1024),
    category('back', ['application/pdf']),
], 2);
(0, node_test_1.default)('FILES-DROPZONE-1: several categories ask for one by name, each with its own types and size', () => {
    const html = (0, files_fields_js_1.renderFilesFields)(twoCategories(), target, {
        kind: 'record',
        recordId: 'r1',
        uploads: true,
    });
    strict_1.default.match(html, /<select data-files-category-select>/u);
    strict_1.default.match(html, /data-accept="image\/png" data-limit="5242880" data-limit-label="5 MB" data-type-words="PNG"/u);
    strict_1.default.match(html, /data-accept="application\/pdf" data-limit="20971520" data-limit-label="20 MB" data-type-words="PDF"/u);
    strict_1.default.doesNotMatch(html, /<select[^>]* name=/u);
});
(0, node_test_1.default)('FILES-DROPZONE-1: nothing in the block can stop the record form from saving, and no picker shows where nothing uploads', () => {
    const html = (0, files_fields_js_1.renderFilesFields)(twoCategories(), target, {
        kind: 'record',
        recordId: 'r1',
        uploads: true,
    });
    // A required control inside the record form would block Save.
    strict_1.default.doesNotMatch(html, /\srequired(?=[\s>=])/u);
    for (const mode of [
        { kind: 'create' },
        { kind: 'record', recordId: 'r1', uploads: false },
    ])
        strict_1.default.doesNotMatch((0, files_fields_js_1.renderFilesFields)(twoCategories(), target, mode), /data-files-category-select/u);
});
(0, node_test_1.default)('FILES-DROPZONE-1: help and error words come from the accepted types', () => {
    const pdf = (0, files_fields_js_1.renderFilesFields)(viewWith([category('scan', ['application/pdf'])], 1), target, { kind: 'record', recordId: 'r1', uploads: true });
    strict_1.default.match(pdf, /Up to 1 file, PDF, 20 MB/u);
    strict_1.default.match(pdf, /data-files-type-words="PDF"/u);
    strict_1.default.doesNotMatch(pdf, /JPG/u);
    const none = (0, files_fields_js_1.renderFilesFields)(viewWith([], 1), target, {
        kind: 'record',
        recordId: 'r1',
        uploads: true,
    });
    strict_1.default.match(none, /Up to 1 file, PDF, JPG or PNG, 20 MB/u);
});
(0, node_test_1.default)('FILES-DROPZONE-1: a saved record with no upload address says uploads are not available, never "save first"', () => {
    const html = (0, files_fields_js_1.renderFilesFields)(viewWith([category('photo', ['image/png'])], 1), { ...target, surfaceId: '' }, { kind: 'record', recordId: 'r1', uploads: false });
    strict_1.default.match(html, /Uploads are not available right now\./u);
    strict_1.default.doesNotMatch(html, /Save first|data-files-fields/u);
});
(0, node_test_1.default)('FILES-DROPZONE-1: a record without upload ability shows the list and no add tile', () => {
    const html = (0, files_fields_js_1.renderFilesFields)(viewWith([category('photo', ['image/png'])], 1), target, { kind: 'record', recordId: 'r1', uploads: false });
    strict_1.default.doesNotMatch(html, /data-files-add|type="file"/u);
    strict_1.default.match(html, /Uploads are not available right now/u);
});
(0, node_test_1.default)('FILES-DROPZONE-1: a record type with no files field renders nothing', () => {
    const html = (0, files_fields_js_1.renderFilesFields)(viewWith([category('photo', ['image/png'])], 1), { ...target, entityId: 'northstar.app:entity.other' }, { kind: 'create' });
    strict_1.default.equal(html, '');
});
/**
 * The shipped script's list, retry and upload-request logic, evaluated as
 * shipped: the text between its two markers, with the page's `pause` stubbed.
 */
function shipped(pause = () => Promise.resolve()) {
    const from = surface_client_js_1.SURFACE_CLIENT_SCRIPT.indexOf('/*files-list:start*/');
    const to = surface_client_js_1.SURFACE_CLIENT_SCRIPT.indexOf('/*files-list:end*/');
    strict_1.default.ok(from > 0 && to > from, 'the script carries its tested region');
    return new Function('pause', `${surface_client_js_1.SURFACE_CLIENT_SCRIPT.slice(from, to)}; return { lane, UPLOAD_SLOTS, retrying, createStoredList, withoutListed, finishStored, gridChildren, CSRF_HEADER, uploadParams };`)(pause);
}
function page(list, load) {
    const view = {
        stored: [],
        local: [],
    };
    const stored = list(load);
    const code = shipped();
    stored.subscribe((records) => {
        view.stored = records;
        view.local = code.withoutListed(view.local);
    });
    return { view, stored, code };
}
(0, node_test_1.default)('FILES-DROPZONE-1: a stored upload stays on the page when the list cannot be read, and goes once a list shows it', async () => {
    const code = shipped();
    let failing = true;
    const { view, stored } = page(code.createStoredList, () => failing
        ? Promise.reject(new Error('unavailable'))
        : Promise.resolve(['forklift.png']));
    const done = { state: 'uploading', percent: 0, name: 'forklift.png' };
    const other = { state: 'uploading', percent: 0, name: 'side.png' };
    view.local.push(done, other);
    strict_1.default.equal(await code.finishStored(done, stored.refresh), false);
    strict_1.default.equal(done.state, 'done', 'the tile still shows as stored');
    strict_1.default.deepEqual(view.local, [done, other], 'nothing was removed');
    failing = false;
    strict_1.default.equal(await stored.refresh(), true);
    strict_1.default.deepEqual(view.stored, ['forklift.png']);
    strict_1.default.deepEqual(view.local, [other], 'only the listed upload is replaced');
});
(0, node_test_1.default)('FILES-DROPZONE-1: an older list answer that lands last is ignored', async () => {
    const code = shipped();
    const answers = [];
    const { view, stored } = page(code.createStoredList, () => new Promise((resolve) => answers.push(resolve)));
    const first = stored.refresh();
    const second = stored.refresh();
    answers[1](['front.png', 'side.png']);
    strict_1.default.equal(await second, true);
    answers[0](['front.png']);
    strict_1.default.equal(await first, true);
    strict_1.default.deepEqual(view.stored, ['front.png', 'side.png']);
});
(0, node_test_1.default)('FILES-DROPZONE-1: uploads run two at a time and a busy server (429) is retried', async () => {
    const code = shipped();
    strict_1.default.equal(code.UPLOAD_SLOTS, 2);
    const lane = code.lane(code.UPLOAD_SLOTS);
    let running = 0;
    let most = 0;
    await Promise.all(Array.from({ length: 6 }, () => lane(async () => {
        most = Math.max(most, ++running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
    })));
    strict_1.default.equal(most, 2);
    let pauses = 0;
    const busy = shipped(() => {
        pauses++;
        return Promise.resolve();
    });
    const statuses = [429, 429, 201];
    const result = await busy.retrying(() => Promise.resolve({ status: statuses.shift() }));
    strict_1.default.equal(result.status, 201);
    strict_1.default.equal(pauses, 2);
});
(0, node_test_1.default)("FILES-DROPZONE-1: the upload request names what the server's route reads", () => {
    const code = shipped();
    const item = {
        retryKey: 'key-1',
        file: { name: 'front view.png' },
        category: 'northstar.app:category.front',
    };
    const url = new URL('http://app.test/documents');
    for (const [name, value] of Object.entries(code.uploadParams(item, 'northstar.app:field.photos')))
        url.searchParams.set(name, value);
    strict_1.default.deepEqual((0, document_http_js_1.uploadQueryParameters)(url), {
        retryKey: 'key-1',
        fieldId: 'northstar.app:field.photos',
        categoryId: 'northstar.app:category.front',
        fileName: 'front view.png',
    });
    strict_1.default.equal(code.CSRF_HEADER, document_http_js_1.CSRF_REQUEST_HEADER);
    strict_1.default.doesNotMatch(surface_client_js_1.SURFACE_CLIENT_SCRIPT, /createObjectURL/u);
});
(0, node_test_1.default)('FILES-DROPZONE-1: a Customize-built images-only field shows the image square, wording and camera', () => {
    const drafted = (0, customize_screen_js_1.patchFromForm)({
        kind: 'addDocumentField',
        entity: entityId,
        label: 'Photos',
        maxCount: '1',
        accepted: 'images',
        categories: '',
    });
    const made = drafted.patches[1];
    strict_1.default.deepEqual(made.contentTypes, ['image/jpeg', 'image/png']);
    const html = (0, files_fields_js_1.renderFilesFields)(viewWith([category('photos', made.contentTypes)], 1), target, { kind: 'record', recordId: 'r1', uploads: true });
    strict_1.default.match(html, /data-files-kind="image"/u);
    strict_1.default.match(html, /Add image<\/span>/u);
    strict_1.default.match(html, /capture="environment"/u);
    // The assistant's drafted member says the same.
    const members = (0, field_member_draft_js_1.documentFieldMembers)(entityId, 'Photos', {
        accepted: 'images',
    });
    strict_1.default.deepEqual(members[1].contentTypes, [
        'image/jpeg',
        'image/png',
    ]);
    // A documents field stays as it was.
    const documents = (0, customize_screen_js_1.patchFromForm)({
        kind: 'addDocumentField',
        entity: entityId,
        label: 'Scans',
        maxCount: '1',
        accepted: 'files',
        categories: '',
    });
    strict_1.default.equal(documents.kind, 'addDocumentField');
});
(0, node_test_1.default)('FILES-DROPZONE-1: stored and local tiles are drawn where uploads are off and there is no add tile', () => {
    const code = shipped();
    strict_1.default.deepEqual(code.gridChildren(['stored'], [{ li: 'local' }], null), [
        'stored',
        'local',
    ]);
    strict_1.default.deepEqual(code.gridChildren(['stored'], [{ li: 'local' }], 'add'), [
        'stored',
        'local',
        'add',
    ]);
});
