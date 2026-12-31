export const CUSTOMER_LINK_SURFACE_READER = 81;
// X14 Decide: an older contact reader would offer a read for a decision.
export const CUSTOMER_DECISION_SURFACE_READER = 85;
// X14 slice 2: Submit files links and customer upload categories. Rung 86
// (orchestrator ruling; X17-DISPATCH-S2 moves to 87).
export const CUSTOMER_UPLOAD_SURFACE_READER = 86;
// LINK-DAYS-1: a link that asks for a yes or no and stays open for days.
export const CUSTOMER_LINK_DAYS_SURFACE_READER = 220;
// READ-LINK-90-1: a link that stays readable for days, its answer apart.
export const CUSTOMER_LINK_READ_SURFACE_READER = 260;
/** What a link to look at, or to answer, may stay readable at most, in days. */
export const CUSTOMER_LINK_READ_DAYS = 90;
/** What every customer link may last at most, in hours. */
export const CUSTOMER_LINK_HOURS = 24;
/** What a link that asks to approve or decline may last at most, in days. */
export const CUSTOMER_LINK_DAYS = 14;
/** Said by the form, the assistant's builder and the compiler alike. */
export const LINK_DAYS_REFUSAL =
  'Only a link that asks the customer to approve or decline can stay open for days. A link to send files or to sign lasts at most 24 hours, and so does one to read, unless it is kept readable for days.';
export const READ_DAYS_REFUSAL =
  'Only a link to read, or one that asks the customer to approve or decline, can stay readable for days. A link to send files or to sign lasts at most 24 hours.';
export const READ_DAYS_SHORT_REFUSAL =
  'A link stays readable at least as long as the customer can answer. Choose more days to read, or fewer to answer.';
/** The open links to customers, and how many of them stay open for days. */
export interface OpenCustomerLinks {
  readonly links: number;
  readonly ofDays: number;
}
/** What the approver of any change reads while customers hold open links;
 * null when they could not be counted. The list is named only to a company
 * that has such links. */
export const customerLinksEndSentence = (
  open: OpenCustomerLinks | null,
): string => {
  if (open?.links === 0) return '';
  const ends =
    open === null
      ? 'Open links to customers, if there are any, end'
      : open.links === 1
        ? '1 open link to customers ends'
        : `${String(open.links)} open links to customers end`;
  return `${ends} when this goes live. Nothing is sent by itself.${
    open?.ofDays
      ? ' Those that were open for days and wait for an answer, or are only to read, then stand under “Links to send again”, a list you make in Customize with one press.'
      : ''
  }`;
};
/** Elapsed hours, never calendar days: a day with a clock change is not 24. */
export const staysOpenForDays = (link: {
  readonly maximumLifetimeHours: number;
}): boolean => link.maximumLifetimeHours > CUSTOMER_LINK_HOURS;
/** READ-LINK-90-1: a link that stays readable for days, also after its answer. */
export const staysReadableForDays = (link: {
  readonly readableDays?: number | undefined;
}): boolean => link.readableDays !== undefined;
/** Why a link may not last as long as its design says, or null. Asked by the
 * builder, by the apply step and by the compiler; the database asks again. */
export function customerLinkLifeRefusal(link: {
  readonly maximumLifetimeHours: number;
  readonly readableDays?: number | undefined;
  readonly purpose: { readonly kind: string };
}): string | null {
  const { kind } = link.purpose;
  if (staysOpenForDays(link) && kind !== 'decide') return LINK_DAYS_REFUSAL;
  if (link.readableDays === undefined) return null;
  if (kind !== 'view' && kind !== 'decide') return READ_DAYS_REFUSAL;
  return kind === 'decide' && link.readableDays * 24 < link.maximumLifetimeHours
    ? READ_DAYS_SHORT_REFUSAL
    : null;
}
/** An older reader would treat a customer category or file request as unknown. */
export function customerUploads(documents: {
  readonly categories?: readonly { readonly visibility: string }[];
  readonly customerLinks?:
    readonly { readonly purpose: { readonly kind: string } }[] | undefined;
}): boolean {
  return (
    (documents.categories ?? []).some((c) => c.visibility === 'customer') ||
    (documents.customerLinks ?? []).some(
      (l) => l.purpose.kind === 'submitFiles',
    )
  );
}
// X14 Sign: an older reader would neither show a signature slot nor sign.
export const SIGNATURE_SURFACE_READER = 102;
// SIGN-SLOT-CUSTOMIZE S1: an older reader would read a retired slot as active.
export const RETIRED_SIGNATURE_SURFACE_READER = 105;
export const DOCUMENT_FILES_SURFACE_FLOOR = 27;
// Allocate from origin/main again at integration.
export const DOCUMENT_TEMPLATES_SURFACE_FLOOR = 38;
export const DOCUMENT_TEMPLATE_MAX_ROWS = 100;
/** PAPER-NAMES-1: lines of its own a record's paper prints, as many as may stand
 * under linked records. A statement keeps the number above. */
export const DOCUMENT_TEMPLATE_MAX_LINES = 300;
export const DOCUMENT_TEMPLATE_RENDERER = 'pdfkit-0.17.2/quickjs/v1';
export const DOCUMENTS_PROJECTION_FAMILY =
  'northstar.compiler:projection-family.documents' as const;
export const DOCUMENT_ATTACH_CAPABILITY =
  'northstar.documents:capability.attach' as const;
export const DOCUMENTS_PAYLOAD_VERSION =
  'northstar.documents-payload/v1' as const;

/** FILE-ROOM-1: one file. What a company may keep stands in `platform.file_room`. */
export const DOCUMENT_BLOB_MAX_BYTES = 100 * 1024 * 1024;
export const DOCUMENT_STAGING_MAX_BYTES = 400 * 1024 * 1024;
/** What a file of a record may be; every place that takes any file takes these. */
export const DOCUMENT_CONTENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
] as const;
/** An older reader refuses a category that names one of the four newer kinds, or
 * more than the 20 MiB of before. */
export const FILE_KINDS_SURFACE_READER = 420;
const FIRST_KINDS: readonly string[] = DOCUMENT_CONTENT_TYPES.slice(0, 3);
export const takesNewerFiles = (category: {
  readonly contentTypes: readonly string[];
  readonly maxBytes: number;
}): boolean =>
  category.maxBytes > 20 * 1024 * 1024 ||
  category.contentTypes.some((type) => !FIRST_KINDS.includes(type));
/** What a place takes where the newer kinds and sizes are closed (`moreFiles`):
 * what every place took before. The database holds the same line. */
export const filesTakenHere = (
  place: {
    readonly contentTypes: readonly string[];
    readonly maxBytes: number;
  },
  more: boolean,
): { readonly contentTypes: readonly string[]; readonly maxBytes: number } =>
  more
    ? place
    : {
        contentTypes: place.contentTypes.filter((type) =>
          FIRST_KINDS.includes(type),
        ),
        maxBytes: Math.min(place.maxBytes, 20 * 1024 * 1024),
      };
export const EVERY_FILE = Object.freeze({
  contentTypes: DOCUMENT_CONTENT_TYPES,
  maxBytes: DOCUMENT_BLOB_MAX_BYTES,
});
/** What a photo may have as it arrives; it is stored smaller. */
export const DOCUMENT_PHOTO_MAX_BYTES = 40 * 1024 * 1024;
export const DOCUMENT_RESPONSE_MILLISECONDS = 30_000;
/** How much longer a file may be under way: a second for each MiB, so 8 Mbit/s
 * are enough. Every clock on the way in, through the check and out adds it. */
export const transferMilliseconds = (bytes: number): number =>
  Math.ceil(Math.min(bytes, DOCUMENT_BLOB_MAX_BYTES) / (1024 * 1024)) * 1000;
/** What is this large has a place of its own on the way in, one at a time, so
 * that slow lines never stop the photos of others. */
export const DOCUMENT_LARGE_BYTES = 20 * 1024 * 1024;

export const DOCUMENT_DEMO_SCANNER_LABEL =
  'Demo only — malware scanning disabled';

export const DOCUMENT_PERMISSIONS = Object.freeze({
  view: 'northstar.documents:permission.view',
  download: 'northstar.documents:permission.download',
  upload: 'northstar.documents:permission.upload',
  voidSignature: 'northstar.documents:permission.void-signature',
});

export function documentAttachPermission(entityId: string): string {
  const [namespace, local] = entityId.split(':entity.');
  return `${namespace}:permission.document_attach_${local}`;
}

/** ROLE-PDF-1: a role makes and opens papers of this type, by its tick alone. */
export function documentPaperPermission(entityId: string): string {
  const [namespace, local] = entityId.split(':entity.');
  return `${namespace}:permission.document_paper_${local}`;
}

/** ROLE-SEND-1: a role sends customers papers of this type, by its tick alone. */
export function documentSendPermission(entityId: string): string {
  const [namespace, local] = entityId.split(':entity.');
  return `${namespace}:permission.document_send_${local}`;
}

export function documentAttachOperation(entityId: string): string {
  const [namespace, local] = entityId.split(':entity.');
  return `${namespace}:operation.document_attach_${local}`;
}

export function documentGenerateOperation(entityId: string): string {
  const [namespace, local] = entityId.split(':entity.');
  return `${namespace}:operation.document_generate_${local}`;
}

/**
 * The first character the PDF renderer's built-in WinAnsi fonts cannot print,
 * or null. The renderer refuses such a text; a drafter asks here first.
 */
export function unprintableInPdf(text: string): string | null {
  return (
    /[^\n\x20-\x7e\xa0-\xff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u2013\u2014\u2018\u2019\u201a\u201c\u201d\u201e\u2020\u2021\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/u.exec(
      text.normalize('NFC').replaceAll('\u202f', '\u00a0'),
    )?.[0] ?? null
  );
}
