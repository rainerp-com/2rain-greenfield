import {
  lineParent,
  type BlockHostParent,
  type BlockHostSource,
} from '../../canonical-model/src/block-host.js';
import { slug } from '../../canonical-model/src/record-field.js';
import { TIME_TOTAL_SOURCE } from '../../canonical-model/src/time-totals.js';

/**
 * LINE-HOST-1: people clock on one line of a record; the record shows the
 * hours of its lines only when a total says so. This finds the clocked lines
 * whose record has no such total, words it for the author and the approver,
 * and drafts the two existing totals an owner could add by hand: the hours of
 * one line, and their sum on the record. Nothing is added by itself.
 */
type Row = Record<string, unknown>;
export interface LineHoursSource extends Pick<
  BlockHostSource,
  'entities' | 'relations'
> {
  readonly operations?: readonly object[] | undefined;
  readonly rollups?: readonly object[] | undefined;
  readonly derivedTotals?: readonly object[] | undefined;
}
const rows = (value: readonly object[] | undefined) =>
  (value ?? []) as readonly Row[];
const key = (label: unknown) => String(label).trim().toLowerCase();
/** What the lines' own hours are called when this makes them. */
const HOURS_NAMES = ['Actual hours', 'Clocked hours', 'Hours clocked'];

/** One type of clocked lines and the record they belong to. */
export interface ClockedLines {
  readonly entityId: string;
  readonly label: string;
  readonly parent: BlockHostParent;
  /** The lines' own hours total, when they have one. */
  readonly hoursFieldId: string | null;
  /** A free name for that total, when they have none. */
  readonly hoursName: string | null;
  /** Whether the record already adds the hours of these lines. */
  readonly shown: boolean;
}

export function clockedLines(source: LineHoursSource): ClockedLines[] {
  const clocked = new Set(
    rows(source.operations).flatMap((operation) => {
      const block = operation.timeClock as Row | undefined;
      return operation.lifecycle !== 'retired' && block?.operation === 'clockIn'
        ? [String(block.entityId)]
        : [];
    }),
  );
  const totals = rows(source.rollups);
  return rows(source.entities).flatMap((entity) => {
    const entityId = String(entity.entityId);
    if (!clocked.has(entityId) || entity.lifecycle === 'retired') return [];
    const parent = lineParent(source, entityId);
    if (!parent) return [];
    const hours = totals.filter(
      (total) =>
        total.entityId === entityId &&
        (total.source as Row | undefined)?.kind === TIME_TOTAL_SOURCE &&
        (total.operator ?? 'sum') === 'sum',
    );
    const taken = new Set(
      [...totals, ...rows(source.derivedTotals)]
        .filter((one) => one.entityId === entityId)
        .map((one) => key(one.label)),
    );
    const shown = totals.some(
      (total) =>
        total.entityId === parent.entityId &&
        total.relationId === parent.relationId &&
        // One narrowed to some lines is not the hours of all of them.
        total.filter === undefined &&
        total.window === undefined &&
        hours.some((inner) => inner.fieldId === total.aggregandFieldId),
    );
    return [
      {
        entityId,
        label: String(entity.label),
        parent,
        hoursFieldId: hours[0] ? String(hours[0].fieldId) : null,
        hoursName: HOURS_NAMES.find((name) => !taken.has(key(name))) ?? null,
        shown,
      },
    ];
  });
}

export const LINE_HOURS_SENTENCES = {
  /** Beside a new clock on lines, and in what the approver reads. */
  notShown: (lines: string, record: string) =>
    `The hours of these lines are not shown on the ${record} yet. Once this change is live, add them in Customize: “Hours of its lines”, ${record}: ${lines}.`,
  shown: (record: string) =>
    `The ${record} shows the hours of these lines together.`,
  where: (lines: string, record: string) =>
    `People open one line of ${lines} from its ${record} and clock in there.`,
  heard: (lines: string, record: string) =>
    `An automation on ${record} does not hear these clocks. One on ${lines} does.`,
  /** HAS-NOW-1 will let the record ask its lines too. */
  notAsked: (lines: string, record: string) =>
    `A rule that waits until nobody is clocked in on the ${record} does not see people clocked in on its ${lines} yet.`,
  notBilled: (lines: string, record: string) =>
    `Time clocked on ${lines} has no pay rate and cannot be billed yet: they are lines of ${record}, and only time clocked on the ${record} itself can.`,
} as const;

/** What a clock on these lines means for their record, for both readers. */
export function clockedLineSentences(
  lines: Pick<ClockedLines, 'label' | 'shown'> & {
    readonly parent: Pick<BlockHostParent, 'label'>;
  },
): readonly string[] {
  const record = lines.parent.label;
  return [
    LINE_HOURS_SENTENCES.where(lines.label, record),
    lines.shown
      ? LINE_HOURS_SENTENCES.shown(record)
      : LINE_HOURS_SENTENCES.notShown(lines.label, record),
    LINE_HOURS_SENTENCES.heard(lines.label, record),
    LINE_HOURS_SENTENCES.notAsked(lines.label, record),
    LINE_HOURS_SENTENCES.notBilled(lines.label, record),
  ];
}

/** The words of the total itself. */
export const lineHoursSentence = (lines: ClockedLines, label: string) =>
  `“${label}” on ${lines.parent.label} adds the hours clocked on its ${lines.label}, from the entries that have ended, rounded once. Open clocks and removed lines are not counted, nor is time clocked on the ${lines.parent.label} itself. People who may not see the time of the ${lines.label} read “Hidden”.`;

/**
 * The change behind "Hours of its lines": the lines' own hours when they have
 * none yet, then their sum on the record. Null when it is shown already, has
 * no name, or every name for the lines' own hours is taken.
 */
export function draftLineHours(
  lines: ClockedLines,
  label: string,
  place?: { readonly showOn?: readonly string[] },
): object | null {
  if (lines.shown || !label.trim()) return null;
  const total = (entity: string, value: Row) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: { kind: 'total', ...value },
  });
  const sum = (hoursFieldId: string) =>
    total(lines.parent.entityId, {
      label: label.trim(),
      relationId: lines.parent.relationId,
      aggregandFieldId: hoursFieldId,
      ...place,
    });
  if (lines.hoursFieldId) return sum(lines.hoursFieldId);
  if (!lines.hoursName) return null;
  // The ID the first member gets, as `addDerivedValue` derives it.
  const [namespace, local = ''] = lines.entityId.split(':entity.');
  return {
    kind: 'changeSet',
    patches: [
      total(lines.entityId, {
        label: lines.hoursName,
        source: { kind: TIME_TOTAL_SOURCE },
      }),
      sum(
        `${String(namespace)}:field.custom_${local.replace(/^custom_/u, '')}_${slug(lines.hoursName).slice(0, 45)}`,
      ),
    ],
  };
}
