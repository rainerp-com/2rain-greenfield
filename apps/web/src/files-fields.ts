import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import { DocumentsProjectionSchema } from '../../../packages/canonical-model/src/schemas.js';
import {
  EVERY_FILE,
  filesTakenHere,
} from '../../../packages/canonical-model/src/documents.js';
import { escapeHtml } from './html.js';

/**
 * The generic files-field block: one square drop zone per files field, drawn
 * wherever a record's page or edit form is drawn, whichever record type
 * (first-party or Customize-built) declares the field. Server-rendered HTML;
 * surface-client.ts enhances it. Without JavaScript the plain file input
 * stays visible and the tile button stays hidden.
 */

const IMAGE_TYPES = ['image/jpeg', 'image/png'];
const MIB = 1024 * 1024;

export type FilesFieldsMode =
  /** A saved record's page or edit form: tiles upload at once. */
  | {
      readonly kind: 'record';
      readonly recordId: string;
      readonly uploads: boolean;
    }
  /** A create form: the record does not exist yet, so the tile is disabled. */
  | { readonly kind: 'create' };

export interface FilesFieldsTarget {
  readonly surfaceId: string;
  readonly entityId: string;
  readonly companyId: string | null;
}

const ICONS = {
  image:
    '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/></svg>',
  file: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
};

const TYPE_WORDS: Readonly<Record<string, string>> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'Word (.docx)',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    'Excel (.xlsx)',
  'text/plain': 'text',
  'text/csv': 'CSV',
};

/** Plain words for accepted types: 'PDF', 'JPG or PNG', 'PDF, JPG or PNG'. */
export function typeWords(types: readonly string[]): string {
  const words = [
    ...new Set(types.map((type) => TYPE_WORDS[type] ?? type.toUpperCase())),
  ];
  return words.length > 1
    ? `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]!}`
    : (words[0] ?? '');
}

function megabytes(bytes: number): string {
  const value = bytes / MIB;
  return `${Number.isInteger(value) ? value : value.toFixed(1)} MB`;
}

export function filesFieldHelp(input: {
  readonly maxCount: number;
  readonly image: boolean;
  readonly kinds: string;
  readonly limitLabel: string;
  readonly required: boolean;
}): string {
  const noun = input.image ? 'image' : 'file';
  return `Up to ${String(input.maxCount)} ${noun}${input.maxCount === 1 ? '' : 's'}, ${input.kinds}, ${input.limitLabel}${input.maxCount === 1 ? '' : ' each'}${input.required ? '. Needed to complete a document task' : ''}`;
}

/** The declared files fields of one record type, as blocks; '' when none. */
export function renderFilesFields(
  view: RuntimeViewContract.RequestRuntimeView,
  target: FilesFieldsTarget,
  mode: FilesFieldsMode,
  /** Whether the newer kinds and larger files are open (`takesMoreFiles`). */
  more = true,
): string {
  const projection = view.projections.documents;
  if (!projection) return '';
  const declaration = DocumentsProjectionSchema.parse(projection.payload);
  // X14: signature slots are not file fields; their line is rendered apart.
  const fields = declaration.fields.flatMap((field) =>
    field.type === 'files' && field.entityId === target.entityId ? [field] : [],
  );
  if (!fields.length) return '';
  const blocks = fields.map((field) => {
    const declared = declaration.categories.filter(
      (category) => category.fieldId === field.fieldId,
    );
    // One that names newer kinds alone takes nothing while those are closed.
    const categories = declared
      .map((category) => ({ ...category, ...filesTakenHere(category, more) }))
      .filter(({ contentTypes }) => contentTypes.length);
    if (declared.length && !categories.length)
      return `<div class="files-field" data-document-field="${escapeHtml(field.fieldId)}" data-files-field><h3 class="files-field__label">${escapeHtml(field.label)}</h3><p class="files-field__note">Files of this kind are not taken here yet. Whoever runs this system can open them.</p><ul class="files-grid" data-document-rows data-files-grid></ul></div>`;
    const every = filesTakenHere(EVERY_FILE, more);
    const types = new Set<string>(
      categories.length
        ? categories.flatMap((category) => category.contentTypes)
        : every.contentTypes,
    );
    const image = [...types].every((type) => IMAGE_TYPES.includes(type));
    const accept = [...types].join(',');
    const limit = categories.length
      ? Math.min(...categories.map((category) => category.maxBytes))
      : every.maxBytes;
    const limitLabel = megabytes(limit);
    const kinds = typeWords([...types]);
    const canUpload = mode.kind === 'record' && mode.uploads;
    const id = escapeHtml(field.fieldId);
    const slug = id.replace(/[^A-Za-z0-9_-]/gu, '-');
    const noun = image ? 'image' : 'file';
    const help = filesFieldHelp({
      maxCount: field.maxCount,
      image,
      kinds,
      limitLabel,
      required: field.required,
    });
    // Several categories: the person names one, and that category's own
    // types and size limit then apply. Not offered where nothing uploads.
    const picker =
      canUpload && categories.length > 1
        ? `<label class="files-field__category">Category <select data-files-category-select><option value="">Choose a category</option>${categories.map((category) => `<option value="${escapeHtml(category.categoryId)}" data-accept="${escapeHtml(category.contentTypes.join(','))}" data-limit="${String(category.maxBytes)}" data-limit-label="${escapeHtml(megabytes(category.maxBytes))}" data-type-words="${escapeHtml(typeWords(category.contentTypes))}">${escapeHtml(category.label)}</option>`).join('')}</select></label>`
        : '';
    const onlyCategory =
      categories.length === 1
        ? ` data-files-category="${escapeHtml(categories[0]!.categoryId)}"`
        : '';
    const icon = image ? ICONS.image : ICONS.file;
    const tile =
      mode.kind === 'create'
        ? `<li class="files-tile files-tile--add" data-files-add-item><button type="button" class="files-tile__button" disabled aria-describedby="files-${slug}-help"><span class="files-tile__icon" aria-hidden="true">${icon}</span><span class="files-tile__title">Save first, then add ${noun}s</span></button></li>`
        : mode.uploads
          ? `<li class="files-tile files-tile--add" data-files-add-item><button type="button" class="files-tile__button" data-files-add hidden aria-describedby="files-${slug}-help"><span class="files-tile__icon" aria-hidden="true">${icon}</span><span class="files-tile__title">Add ${noun}</span><span class="files-tile__hint">or drop here</span></button><label class="files-tile__fallback"><span>Choose ${noun}</span><input type="file" data-files-input accept="${escapeHtml(accept)}"${field.maxCount > 1 ? ' multiple' : ''}></label></li>`
          : '';
    const camera =
      mode.kind === 'record' && mode.uploads && image
        ? `<label class="files-field__camera secondary-action" data-document-camera hidden><span>Take photo</span><input type="file" data-files-photo accept="image/jpeg,image/png" capture="environment"></label>`
        : '';
    const note =
      mode.kind === 'record' && !mode.uploads
        ? `<p class="files-field__note">Uploads are not available right now.</p>`
        : '';
    return `<div class="files-field" data-document-field="${id}" data-files-field data-files-kind="${image ? 'image' : 'file'}" data-max-count="${String(field.maxCount)}" data-files-accept="${escapeHtml(accept)}" data-files-limit="${String(limit)}" data-files-limit-label="${escapeHtml(limitLabel)}" data-files-type-words="${escapeHtml(kinds)}"${onlyCategory}><h3 class="files-field__label" id="files-${slug}-label">${escapeHtml(field.label)}</h3><p class="files-field__help" id="files-${slug}-help">${escapeHtml(help)}</p>${picker}<ul class="files-grid" data-document-rows data-files-grid tabindex="-1" aria-labelledby="files-${slug}-label">${tile}</ul>${camera}${note}<p class="files-field__status" role="status" aria-live="polite" data-files-status></p></div>`;
  });
  const root =
    mode.kind === 'record' && target.surfaceId
      ? ` data-files-fields="${escapeHtml(
          '/documents?' +
            new URLSearchParams({
              surface: target.surfaceId,
              record: mode.recordId,
              ...(target.companyId ? { company: target.companyId } : {}),
            }).toString(),
        )}"`
      : '';
  return `<div class="files-fields"${root}>${root ? '<p class="files-field__note" role="status" data-files-room hidden></p>' : ''}${blocks.join('')}</div>`;
}
