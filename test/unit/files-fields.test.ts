import assert from 'node:assert/strict';
import test from 'node:test';

import type * as RuntimeViewContract from '../../packages/runtime/src/request-runtime-view.js';
import { renderFilesFields } from '../../apps/web/src/files-fields.js';
import {
  CSRF_REQUEST_HEADER,
  uploadQueryParameters,
} from '../../apps/web/src/document-http.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import { SURFACE_CLIENT_SCRIPT } from '../../apps/web/src/surface-client.js';

const entityId = 'northstar.app:entity.equipment_type';
const category = (
  local: string,
  contentTypes: string[],
  maxBytes = 20 * 1024 * 1024,
) => ({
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

function viewWith(
  categories: ReturnType<typeof category>[],
  maxCount: number,
  fieldId = 'northstar.app:field.photos',
): RuntimeViewContract.RequestRuntimeView {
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
  } as unknown as RuntimeViewContract.RequestRuntimeView;
}

const target = {
  surfaceId: 'northstar.app:surface.detail',
  entityId,
  companyId: null,
};

test('FILES-DROPZONE-1: an image-only field with room for four is a grid of squares with plain help and an images-only picker', () => {
  const html = renderFilesFields(
    viewWith([category('photo', ['image/jpeg', 'image/png'])], 4),
    target,
    { kind: 'record', recordId: 'r1', uploads: true },
  );
  assert.match(html, /data-document-field="northstar.app:field.photos"/u);
  assert.match(html, /data-files-kind="image"/u);
  assert.match(html, /Up to 4 images, JPG or PNG, 20 MB each/u);
  assert.doesNotMatch(html, /Up to \d+ files/u);
  assert.match(
    html,
    /<input type="file" data-files-input accept="image\/jpeg,image\/png" multiple>/u,
  );
  assert.doesNotMatch(html, /application\/pdf/u);
  assert.match(html, /data-document-camera hidden/u);
  assert.match(html, /capture="environment"/u);
  assert.match(
    html,
    /<button type="button" class="files-tile__button" data-files-add hidden/u,
  );
  assert.match(
    html,
    /Add image<\/span><span class="files-tile__hint">or drop here/u,
  );
  assert.match(
    html,
    /data-files-fields="\/documents\?surface=northstar\.app%3Asurface\.detail&amp;record=r1"/u,
  );
  // Nothing in the block is submitted with the record form.
  assert.doesNotMatch(html, /\sname=/u);
});

test('FILES-DROPZONE-1: a one-image field is singular and a documents field keeps PDF with no camera', () => {
  const one = renderFilesFields(
    viewWith([category('photo', ['image/png'])], 1),
    target,
    { kind: 'record', recordId: 'r1', uploads: true },
  );
  assert.match(one, /Up to 1 image, PNG, 20 MB/u);
  assert.doesNotMatch(one, /multiple/u);
  const documents = renderFilesFields(
    viewWith(
      [category('scan', ['application/pdf', 'image/jpeg', 'image/png'])],
      2,
    ),
    target,
    { kind: 'record', recordId: 'r1', uploads: true },
  );
  assert.match(documents, /data-files-kind="file"/u);
  assert.match(documents, /Up to 2 files, PDF, JPG or PNG, 20 MB each/u);
  assert.match(documents, /accept="application\/pdf,image\/jpeg,image\/png"/u);
  assert.doesNotMatch(documents, /capture=/u);
  assert.match(documents, /Add file/u);
});

test('FILES-DROPZONE-1: a create form shows a disabled tile that says to save first, with no picker and no upload address', () => {
  const html = renderFilesFields(
    viewWith([category('photo', ['image/png'])], 1),
    target,
    { kind: 'create' },
  );
  assert.match(
    html,
    /<button type="button" class="files-tile__button" disabled/u,
  );
  assert.match(html, /Save first, then add images/u);
  assert.doesNotMatch(html, /type="file"|data-files-fields/u);
});

const twoCategories = () =>
  viewWith(
    [
      category('front', ['image/png'], 5 * 1024 * 1024),
      category('back', ['application/pdf']),
    ],
    2,
  );

test('FILES-DROPZONE-1: several categories ask for one by name, each with its own types and size', () => {
  const html = renderFilesFields(twoCategories(), target, {
    kind: 'record',
    recordId: 'r1',
    uploads: true,
  });
  assert.match(html, /<select data-files-category-select>/u);
  assert.match(
    html,
    /data-accept="image\/png" data-limit="5242880" data-limit-label="5 MB" data-type-words="PNG"/u,
  );
  assert.match(
    html,
    /data-accept="application\/pdf" data-limit="20971520" data-limit-label="20 MB" data-type-words="PDF"/u,
  );
  assert.doesNotMatch(html, /<select[^>]* name=/u);
});

test('FILES-DROPZONE-1: nothing in the block can stop the record form from saving, and no picker shows where nothing uploads', () => {
  const html = renderFilesFields(twoCategories(), target, {
    kind: 'record',
    recordId: 'r1',
    uploads: true,
  });
  // A required control inside the record form would block Save.
  assert.doesNotMatch(html, /\srequired(?=[\s>=])/u);
  for (const mode of [
    { kind: 'create' } as const,
    { kind: 'record', recordId: 'r1', uploads: false } as const,
  ])
    assert.doesNotMatch(
      renderFilesFields(twoCategories(), target, mode),
      /data-files-category-select/u,
    );
});

test('FILES-DROPZONE-1: help and error words come from the accepted types', () => {
  const pdf = renderFilesFields(
    viewWith([category('scan', ['application/pdf'])], 1),
    target,
    { kind: 'record', recordId: 'r1', uploads: true },
  );
  assert.match(pdf, /Up to 1 file, PDF, 20 MB/u);
  assert.match(pdf, /data-files-type-words="PDF"/u);
  assert.doesNotMatch(pdf, /JPG/u);
  const none = renderFilesFields(viewWith([], 1), target, {
    kind: 'record',
    recordId: 'r1',
    uploads: true,
  });
  assert.match(
    none,
    /Up to 1 file, PDF, JPG, PNG, Word \(\.docx\), Excel \(\.xlsx\), text or CSV, 100 MB/u,
  );
});

test('FILES-DROPZONE-1: a saved record with no upload address says uploads are not available, never "save first"', () => {
  const html = renderFilesFields(
    viewWith([category('photo', ['image/png'])], 1),
    { ...target, surfaceId: '' },
    { kind: 'record', recordId: 'r1', uploads: false },
  );
  assert.match(html, /Uploads are not available right now\./u);
  assert.doesNotMatch(html, /Save first|data-files-fields/u);
});

test('FILES-DROPZONE-1: a record without upload ability shows the list and no add tile', () => {
  const html = renderFilesFields(
    viewWith([category('photo', ['image/png'])], 1),
    target,
    { kind: 'record', recordId: 'r1', uploads: false },
  );
  assert.doesNotMatch(html, /data-files-add|type="file"/u);
  assert.match(html, /Uploads are not available right now/u);
});

test('FILES-DROPZONE-1: a record type with no files field renders nothing', () => {
  const html = renderFilesFields(
    viewWith([category('photo', ['image/png'])], 1),
    { ...target, entityId: 'northstar.app:entity.other' },
    { kind: 'create' },
  );
  assert.equal(html, '');
});

/**
 * The shipped script's list, retry and upload-request logic, evaluated as
 * shipped: the text between its two markers, with the page's `pause` stubbed.
 */
function shipped(
  pause: (ms: number) => Promise<void> = () => Promise.resolve(),
) {
  const from = SURFACE_CLIENT_SCRIPT.indexOf('/*files-list:start*/');
  const to = SURFACE_CLIENT_SCRIPT.indexOf('/*files-list:end*/');
  assert.ok(from > 0 && to > from, 'the script carries its tested region');
  return new Function(
    'pause',
    `${SURFACE_CLIENT_SCRIPT.slice(from, to)}; return { lane, UPLOAD_SLOTS, retrying, createStoredList, withoutListed, finishStored, gridChildren, CSRF_HEADER, uploadParams };`,
  )(pause) as {
    lane: (size: number) => <T>(job: () => Promise<T>) => Promise<T>;
    UPLOAD_SLOTS: number;
    retrying: (
      attempt: () => Promise<{ status: number }>,
    ) => Promise<{ status: number }>;
    createStoredList: (load: () => Promise<unknown[]>) => {
      subscribe: (listener: (records: unknown[]) => void) => void;
      refresh: () => Promise<boolean>;
    };
    withoutListed: <T extends { state: string }>(local: T[]) => T[];
    finishStored: (
      item: { state: string; percent: number },
      refresh: () => Promise<boolean>,
    ) => Promise<boolean>;
    gridChildren: (
      storedTiles: string[],
      local: { li: string }[],
      addItem: string | null,
    ) => string[];
    CSRF_HEADER: string;
    uploadParams: (
      item: { retryKey: string; file: { name: string }; category: string },
      fieldId: string,
    ) => Record<string, string>;
  };
}

function page(
  list: ReturnType<typeof shipped>['createStoredList'],
  load: () => Promise<unknown[]>,
) {
  const view: { stored: unknown[]; local: { state: string; name: string }[] } =
    {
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

test('FILES-DROPZONE-1: a stored upload stays on the page when the list cannot be read, and goes once a list shows it', async () => {
  const code = shipped();
  let failing = true;
  const { view, stored } = page(code.createStoredList, () =>
    failing
      ? Promise.reject(new Error('unavailable'))
      : Promise.resolve(['forklift.png']),
  );
  const done = { state: 'uploading', percent: 0, name: 'forklift.png' };
  const other = { state: 'uploading', percent: 0, name: 'side.png' };
  view.local.push(done, other);
  assert.equal(await code.finishStored(done, stored.refresh), false);
  assert.equal(done.state, 'done', 'the tile still shows as stored');
  assert.deepEqual(view.local, [done, other], 'nothing was removed');
  failing = false;
  assert.equal(await stored.refresh(), true);
  assert.deepEqual(view.stored, ['forklift.png']);
  assert.deepEqual(view.local, [other], 'only the listed upload is replaced');
});

test('FILES-DROPZONE-1: an older list answer that lands last is ignored', async () => {
  const code = shipped();
  const answers: ((records: unknown[]) => void)[] = [];
  const { view, stored } = page(
    code.createStoredList,
    () => new Promise<unknown[]>((resolve) => answers.push(resolve)),
  );
  const first = stored.refresh();
  const second = stored.refresh();
  answers[1]!(['front.png', 'side.png']);
  assert.equal(await second, true);
  answers[0]!(['front.png']);
  assert.equal(await first, true);
  assert.deepEqual(view.stored, ['front.png', 'side.png']);
});

test('FILES-DROPZONE-1: uploads run two at a time and a busy server (429) is retried', async () => {
  const code = shipped();
  assert.equal(code.UPLOAD_SLOTS, 2);
  const lane = code.lane(code.UPLOAD_SLOTS);
  let running = 0;
  let most = 0;
  await Promise.all(
    Array.from({ length: 6 }, () =>
      lane(async () => {
        most = Math.max(most, ++running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
      }),
    ),
  );
  assert.equal(most, 2);
  let pauses = 0;
  const busy = shipped(() => {
    pauses++;
    return Promise.resolve();
  });
  const statuses = [429, 429, 201];
  const result = await busy.retrying(() =>
    Promise.resolve({ status: statuses.shift()! }),
  );
  assert.equal(result.status, 201);
  assert.equal(pauses, 2);
});

test("FILES-DROPZONE-1: the upload request names what the server's route reads", () => {
  const code = shipped();
  const item = {
    retryKey: 'key-1',
    file: { name: 'front view.png' },
    category: 'northstar.app:category.front',
  };
  const url = new URL('http://app.test/documents');
  for (const [name, value] of Object.entries(
    code.uploadParams(item, 'northstar.app:field.photos'),
  ))
    url.searchParams.set(name, value);
  assert.deepEqual(uploadQueryParameters(url), {
    retryKey: 'key-1',
    fieldId: 'northstar.app:field.photos',
    categoryId: 'northstar.app:category.front',
    fileName: 'front view.png',
  });
  assert.equal(code.CSRF_HEADER, CSRF_REQUEST_HEADER);
  assert.doesNotMatch(SURFACE_CLIENT_SCRIPT, /createObjectURL/u);
});

test('FILES-DROPZONE-1: a Customize-built images-only field shows the image square, wording and camera', () => {
  const drafted = patchFromForm({
    kind: 'addDocumentField',
    entity: entityId,
    label: 'Photos',
    maxCount: '1',
    accepted: 'images',
    categories: '',
  } as never) as {
    patches: { contentTypes: string[]; categoryId: string; label: string }[];
  };
  const made = drafted.patches[1]!;
  assert.deepEqual(made.contentTypes, ['image/jpeg', 'image/png']);
  const html = renderFilesFields(
    viewWith([category('photos', made.contentTypes)], 1),
    target,
    { kind: 'record', recordId: 'r1', uploads: true },
  );
  assert.match(html, /data-files-kind="image"/u);
  assert.match(html, /Add image<\/span>/u);
  assert.match(html, /capture="environment"/u);
  // The assistant's drafted member says the same.
  const members = documentFieldMembers(entityId, 'Photos', {
    accepted: 'images',
  });
  assert.deepEqual((members[1] as { contentTypes: string[] }).contentTypes, [
    'image/jpeg',
    'image/png',
  ]);
  // A documents field stays as it was.
  const documents = patchFromForm({
    kind: 'addDocumentField',
    entity: entityId,
    label: 'Scans',
    maxCount: '1',
    accepted: 'files',
    categories: '',
  } as never);
  assert.equal((documents as { kind: string }).kind, 'addDocumentField');
});

test('FILES-DROPZONE-1: stored and local tiles are drawn where uploads are off and there is no add tile', () => {
  const code = shipped();
  assert.deepEqual(code.gridChildren(['stored'], [{ li: 'local' }], null), [
    'stored',
    'local',
  ]);
  assert.deepEqual(code.gridChildren(['stored'], [{ li: 'local' }], 'add'), [
    'stored',
    'local',
    'add',
  ]);
});
