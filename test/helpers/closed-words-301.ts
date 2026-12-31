/**
 * BATCH-301: every word that batches 293 to 301 closed, written by hand and not
 * read from the lists they stand on: a word that a join loses from a list is
 * missed here, where a walk over the same list would pass without it.
 */
type Json = Readonly<Record<string, unknown>>;
export interface ClosedWord {
  readonly word: string;
  /** The change that holds it, as a company would send it by itself. */
  readonly change: Json;
}
const said = (word: string, change: Json): ClosedWord => ({ word, change });
const paper = (part: Json): Json => ({
  kind: 'addDocumentTemplateRevision',
  template: part,
});
const button = (target: Json): Json => ({
  kind: 'declareDocumentGeneration',
  target,
});

/** Parts of a change that stay closed also where their kind is opened. */
export const CLOSED_PARTS_301: readonly ClosedWord[] = [
  said('byItself', { kind: 'declareMatching', byItself: true }),
  said('alone', { kind: 'declareRowRule', alone: true }),
  said('words', paper({ words: 'amount' })),
  said('documentKind=reportRow', paper({ documentKind: 'reportRow' })),
  said('kind=row', paper({ blocks: [{ kind: 'row' }] })),
  said('kind=company', paper({ blocks: [{ kind: 'company' }] })),
  said('eachCustomer', button({ lines: { eachCustomer: true } })),
  said('moreLines', button({ kind: 'create', moreLines: [{}] })),
  said('only', button({ kind: 'create', lines: { only: {} } })),
  said('answers', button({ kind: 'create', lines: { answers: [] } })),
  said('kind=answers', button({ kind: 'answers' })),
  said('addresses', button({ kind: 'create', addresses: [] })),
  said('kind=bankMatched', {
    kind: 'guardMove',
    requires: { kind: 'bankMatched' },
  }),
  said('kind=unchangedFor', {
    kind: 'guardMove',
    requires: { kind: 'unchangedFor' },
  }),
  said('explain', { kind: 'addReportRevision', explain: true }),
  said('papers', { kind: 'addReportRevision', papers: {} }),
  said('guess', { kind: 'declareStartingValue', guess: {} }),
  said('fileLayout', { kind: 'saveListView', fileLayout: {} }),
  said('fileOnce', { kind: 'saveListView', fileOnce: true }),
];

/** Whole kinds that wait for a review of their own. */
export const CLOSED_KINDS_301 = [
  'declareEnginePart',
  'declareMatching',
  'declareNoBillYet',
  'declareOddRule',
  'declareReadyBefore',
  'declareReadySet',
  'declareRowRule',
] as const;

/** Boxes of a role that wait for a yes of their own, by the name that opens each. */
export const CLOSED_TICKS_301 = {
  readBank: 'roleBankRead',
  seeCompany: 'roleCompanyPage',
  closeMonth: 'roleMonthClose',
} as const;
export const roleWith = (tick: string): Json => ({
  kind: 'saveStaffRole',
  role: { roleKey: 'office', applicationPermissions: [], choices: [tick] },
});

/** The same word in a set, beside a new field that anybody may add. */
export const inASet = (change: Json): Json => ({
  kind: 'changeSet',
  patches: [{ kind: 'addField', entity: 'x', label: 'Note' }, change],
});
