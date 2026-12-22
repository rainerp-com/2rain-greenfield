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
  // OWNER-APPROVER-1: a change of who approves is never "A change to the
  // application". The payload names the action but not the role's label.
  if (kind === 'requireApproval') {
    const action = text(change.action);
    const what = action ? 'Approval of ' + action : 'Approval of edits';
    return (
      what +
      (change.required === false
        ? ': taken off'
        : change.approver
          ? ': who approves'
          : ': now needed')
    );
  }
  if (typeof kind !== 'string') return undefined;
  const words = CHANGE_WORDS[kind];
  const label = text(change.label);
  return words && label ? label + ': ' + words : undefined;
}

/** "A", "A and B", "A, B and C", "A and 3 more" (more than three). */
function recordTypeNames(names: readonly string[]): string {
  if (names.length > 3)
    return `${names[0]!} and ${String(names.length - 1)} more`;
  if (names.length === 1) return names[0]!;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`;
}

/** STAFF-PUBLISH-SET-1: a set's changes, design by design, or undefined. */
function designsOf(
  record: Record<string, unknown>,
): Record<string, unknown>[][] | undefined {
  if (!Array.isArray(record.designs) || !Array.isArray(record.patches))
    return undefined;
  const patches = record.patches as Record<string, unknown>[];
  let at = 0;
  return record.designs.map((design: unknown) => {
    const changes = (design as { changes?: unknown } | null)?.changes;
    const from = at;
    at += typeof changes === 'number' ? changes : 0;
    return patches.slice(from, at);
  });
}

/**
 * STAFF-PUBLISH-SET-1: the title of every design a set holds, in order, as
 * its author ticked them; undefined for any other change.
 */
export function designSetTitles(change: unknown): string[] | undefined {
  if (typeof change !== 'object' || change === null) return undefined;
  return designsOf(change as Record<string, unknown>)?.map((patches) =>
    customizeChangeTitle(
      patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
    ),
  );
}

/** The title of one change, from its parsed payload. */
export function customizeChangeTitle(change: unknown): string {
  if (typeof change !== 'object' || change === null)
    return 'A change to the application';
  const record = change as Record<string, unknown>;
  if (record.kind === 'changeSet' && Array.isArray(record.patches)) {
    // STAFF-PUBLISH-SET-1: a set of saved designs is named by its designs.
    const designs = designsOf(record);
    if (designs)
      return `${designs
        .map(([first]) =>
          first?.kind === 'addRecordType'
            ? (text(first.label) ?? 'Unnamed')
            : ((first && memberTitle(first)) ?? 'Unnamed'),
        )
        .join(', ')}: ${String(designs.length)} designs in one review`;
    const members = record.patches.filter(
      (member): member is Record<string, unknown> =>
        typeof member === 'object' && member !== null,
    );
    // BATCH-250B (OWNER-JOURNEYS-5 review R7): a design names every record
    // type it creates (up to three by name, then "and N more"), whatever
    // order they come in, and counts every other change it carries, so
    // nothing in the set rides unseen under the first record type's name.
    const created = members
      .filter((member) => member.kind === 'addRecordType')
      .map((member) => text(member.label) ?? 'Unnamed');
    const more = (count: number) =>
      count > 0
        ? ` and ${String(count)} more ${count === 1 ? 'change' : 'changes'}`
        : '';
    if (created.length)
      return (
        recordTypeNames(created) +
        (created.length === 1 ? ': new record type' : ': new record types') +
        more(members.length - created.length)
      );
    const first = members.find((member) => memberTitle(member));
    const title = first && memberTitle(first);
    if (!title)
      return `${String(members.length)} ${members.length === 1 ? 'change' : 'changes'} together`;
    return title + more(members.length - 1);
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
