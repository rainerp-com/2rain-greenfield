/**
 * OWNER-JOURNEYS-5 (ruling 4, F3): what one saved Customize change is, in the
 * words a person reads, from its own stored payload: the record type it
 * names and what changes ("Outgoing funds: new record type"). The author's
 * request line on Customize (whoever drafted it, the owner or the assistant)
 * and the change's row on Decisions (the owner or a second approver) say the
 * same, because both are built here from the same payload. Only labels the
 * payload itself carries are used: nothing is looked up, so nothing beyond
 * the change is shown.
 */

const MAX_LABEL = 80;

/** What a single change kind does, in words, after its label. */
const CHANGE_WORDS: Readonly<Record<string, string>> = Object.freeze({
  addRecordType: 'new record type',
  addLink: 'new link',
  addLineTable: 'new lines',
  addDocumentField: 'new document field',
  declareDocumentGeneration: 'document behaviour',
  declareCustomerLink: 'customer link',
  addUploadCategory: 'new upload category',
  addDocumentTemplateRevision: 'document template',
  saveListView: 'list view',
  addMetricCard: 'new metric card',
});

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\s+/gu, ' ').trim().slice(0, MAX_LABEL);
  return trimmed === '' ? undefined : trimmed;
}

function labelOf(value: unknown): string | undefined {
  return typeof value === 'object' && value !== null
    ? text((value as { label?: unknown }).label)
    : undefined;
}

function memberTitle(change: Record<string, unknown>): string | undefined {
  const kind = change.kind;
  if (kind === 'addField') {
    const field = labelOf(change.field);
    return field ? 'New field ' + field : undefined;
  }
  if (kind === 'saveStaffRole') {
    const role = labelOf(change.role);
    return role ? 'Staff role ' + role : undefined;
  }
  if (typeof kind !== 'string') return undefined;
  const words = CHANGE_WORDS[kind];
  const label = text(change.label);
  return words && label ? label + ': ' + words : undefined;
}

/** The title of one change, from its parsed payload. */
export function customizeChangeTitle(change: unknown): string {
  if (typeof change !== 'object' || change === null)
    return 'A change to the application';
  const record = change as Record<string, unknown>;
  if (record.kind === 'changeSet' && Array.isArray(record.patches)) {
    const members = record.patches.filter(
      (member): member is Record<string, unknown> =>
        typeof member === 'object' && member !== null,
    );
    // A design names the record type it creates, whatever else it carries.
    const created = members.find((member) => member.kind === 'addRecordType');
    const first = created ?? members.find((member) => memberTitle(member));
    const title = first && memberTitle(first);
    if (!title)
      return `${String(members.length)} ${members.length === 1 ? 'change' : 'changes'} together`;
    const others = members.length - 1;
    return created || others === 0
      ? title
      : `${title} and ${String(others)} more ${others === 1 ? 'change' : 'changes'}`;
  }
  return memberTitle(record) ?? 'A change to the application';
}

/** The title of one change, from its stored payload bytes. */
export function customizeChangeTitleFromPayload(
  payload: Buffer | string,
): string {
  try {
    return customizeChangeTitle(
      JSON.parse(
        typeof payload === 'string' ? payload : payload.toString('utf8'),
      ),
    );
  } catch {
    return 'A change to the application';
  }
}
