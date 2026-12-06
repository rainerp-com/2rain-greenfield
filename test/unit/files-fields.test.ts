import assert from 'node:assert/strict';
import test from 'node:test';

import type * as RuntimeViewContract from '../../packages/runtime/src/request-runtime-view.js';
import { renderFilesFields } from '../../apps/web/src/files-fields.js';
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
  assert.match(one, /Up to 1 image, JPG or PNG, 20 MB/u);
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

test('FILES-DROPZONE-1: several categories ask for one by name and send it with the upload', () => {
  const html = renderFilesFields(
    viewWith(
      [category('front', ['image/png']), category('back', ['image/png'])],
      2,
    ),
    target,
    { kind: 'record', recordId: 'r1', uploads: true },
  );
  assert.match(html, /<select data-files-category-select required>/u);
  assert.doesNotMatch(html, /<select[^>]* name=/u);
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

test('FILES-DROPZONE-1: the client script reports progress by XMLHttpRequest, uploads two at a time, retries 429 and reads thumbnails as data URLs', () => {
  assert.match(SURFACE_CLIENT_SCRIPT, /upload\.onprogress/u);
  assert.match(SURFACE_CLIENT_SCRIPT, /const uploads = lane\(2\)/u);
  assert.match(SURFACE_CLIENT_SCRIPT, /result\.status !== 429/u);
  assert.match(SURFACE_CLIENT_SCRIPT, /readAsDataURL/u);
  assert.doesNotMatch(SURFACE_CLIENT_SCRIPT, /createObjectURL/u);
});
