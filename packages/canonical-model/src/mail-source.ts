/**
 * MAIL-1: what the mail of a company lets others LIST: its mailboxes, the emails
 * that went, those that did not arrive, and the addresses that get none. They
 * are ordinary sources of `engine-sources.ts`; a company makes its lists of them
 * in Customize and puts the acts of `step-catalog.ts` on them. They are there
 * where a design sends any paper by email, whatever type that is. MAIL-2: the
 * mailboxes and what came to them are there in every design with a type: a company that
 * sends nothing can still read one.
 *
 * Every email stands in one of the two lists: `sent` once a service took it,
 * else `open`, until somebody says what became of it.
 */
import type { Condition } from './condition.js';
import { EMAIL_OUTCOMES, type EmailOutcome } from './document-email.js';
import {
  designRows,
  designTarget,
  listedTypes,
  recordColumns,
  typeParts,
} from './engine-listed-types.js';
import {
  MOST_DAYS_BACK,
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineRests,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { MAIL_PROVIDER, MAIL_SOURCES } from './mail-source-ids.js';
import { sharedNameFieldIds } from './shared-names.js';

export { MAIL_PROVIDER, MAIL_SOURCES } from './mail-source-ids.js';

const P = MAIL_PROVIDER;
export const MAIL_LIMIT = 50_000;
export const MAIL = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  type: `${P}:column.type`,
  subject: `${P}:column.subject`,
  to: `${P}:column.to`,
  from: `${P}:column.from`,
  approved: `${P}:column.approved`,
  by: `${P}:column.approved_by`,
  stands: `${P}:column.stands`,
  why: `${P}:column.why`,
  tries: `${P}:column.tries`,
  last: `${P}:column.last`,
  said: `${P}:column.said`,
} as const;
export const MAILBOX = {
  address: `${P}:column.address`,
  way: `${P}:column.way`,
  stands: `${P}:column.box_stands`,
  since: `${P}:column.since`,
  sent: `${P}:column.sent_today`,
  left: `${P}:column.left_today`,
  person: `${P}:column.person`,
  answers: `${P}:column.answers_to`,
} as const;
export const STOP = {
  address: `${P}:column.stopped_address`,
  why: `${P}:column.stopped_why`,
  since: `${P}:column.stopped_since`,
  by: `${P}:column.stopped_by`,
  now: `${P}:column.stopped_now`,
  lifted: `${P}:column.lifted`,
} as const;
export const RECEIVED = {
  record: `${P}:column.answers_record`,
  title: `${P}:column.answers_title`,
  type: `${P}:column.answers_type`,
  mailbox: `${P}:column.received_by`,
  came: `${P}:column.came`,
  from: `${P}:column.says_from`,
  name: `${P}:column.says_name`,
  subject: `${P}:column.says_subject`,
  text: `${P}:column.says_text`,
  files: `${P}:column.says_files`,
  hasFile: `${P}:column.has_file`,
  check: `${P}:column.sender_check`,
  warning: `${P}:column.warning`,
  started: `${P}:column.started`,
} as const;
/** BILL-IN-1: one file of an email that a workflow read. */
export const PAPER = {
  record: `${P}:column.paper_record`,
  title: `${P}:column.paper_title`,
  type: `${P}:column.paper_type`,
  read: `${P}:column.paper_read`,
  file: `${P}:column.paper_file`,
  workflow: `${P}:column.paper_workflow`,
  stands: `${P}:column.paper_stands`,
  why: `${P}:column.paper_why`,
  doubts: `${P}:column.paper_doubts`,
  look: `${P}:column.paper_look`,
} as const;
export const PAPER_STANDS = {
  made: 'A draft was made',
  there: 'It was there already',
  refused: 'No draft was made',
  waits: 'It waits',
  asked: 'It is being read',
  ended: 'Its workflow ended before it was done',
} as const;
export const paperState = (stands: keyof typeof PAPER_STANDS): string =>
  `${P}:paper.${stands}`;
/** What the company's own mail service said of the sender. */
export const SENDER_CHECKS = {
  failed: 'Its check failed: it may not be from there',
  passed: 'Checked by your mail service',
  notChecked: 'Not checked: anybody can write this name',
} as const;
export type SenderCheck = keyof typeof SENDER_CHECKS;
export const senderCheck = (check: SenderCheck): string =>
  `${P}:check.${check.toLowerCase()}`;
export const mailState = (outcome: EmailOutcome): string =>
  `${P}:state.${outcome.toLowerCase()}`;
/** What stands in “Mail sent”; every other state is in the other list. */
export const MAIL_TAKEN = 'sent' satisfies EmailOutcome;
export const MAILBOX_STANDS = {
  live: 'It sends',
  needsPasskey: 'It waits for the owner’s passkey',
  needsTest:
    'No paper goes yet: send a test, then say which sender stands on it',
  signInRefused:
    'Paused: its sign-in is not accepted any more. Give the new password, or sign in again at Outlook',
  hostRefused:
    'Paused: its mail server cannot be used. End it and connect the right one',
  personLeft:
    'Paused: the person who connected it is no longer here. Take it over',
  ended: 'Ended',
  // MAIL-2: of one that is read.
  reads: 'It is read',
  notRead: 'No email is read at the moment: the part that reads is not running',
  mailClosed: 'Reading real email is not open yet',
  serverNotReached: 'Its mail server could not be reached. It is tried again',
  serverNotSecure:
    'Its mail server has no secure connection under this name. It is tried again',
  serverBusy: 'Its mail server is busy. It is tried again',
  serverBrokeOff: 'Its mail server broke off. It is tried again',
  scannerAway:
    'The part that checks files is away. What came waits at the mail server',
  keyNotOpened: 'Its password could not be opened here. Give it again',
  readFailed: 'It could not be read. It is tried again',
  dayFull: 'As much came as is taken in one day. The rest comes tomorrow',
  noRoom:
    'Its room is full: files are only named. Give it more room, or take words away',
  roomOver:
    'It holds twice its room: nothing more is taken. Give it more room, or take words away',
} as const;
export type MailboxStands = keyof typeof MAILBOX_STANDS;
export const mailboxState = (stands: MailboxStands): string =>
  `${P}:box.${stands.toLowerCase()}`;
export const MAILBOX_WAYS = {
  mailServer: 'A mail server',
  outlook: 'Outlook',
  mailRead: 'It is read from a mail server',
} as const;
export const mailboxWay = (way: keyof typeof MAILBOX_WAYS): string =>
  `${P}:way.${way.toLowerCase()}`;
export const STOP_WHY = {
  receiverRefused: 'The receiver’s side says there is no such address',
  person: 'Somebody asked for it',
} as const;
export const stopWhy = (why: keyof typeof STOP_WHY): string =>
  `${P}:why.${why.toLowerCase()}`;

const options = <K extends string>(
  words: Readonly<Record<K, string>>,
  id: (key: K) => string,
): EngineColumnDeclaration['value'] => ({
  kind: 'choice',
  options: (Object.entries(words) as [K, string][]).map(([key, label]) => ({
    optionId: id(key),
    label,
  })),
});
const column = (
  columnId: string,
  label: string,
  value: EngineColumnDeclaration['value'],
  more: Partial<EngineColumnDeclaration> = {},
): EngineColumnDeclaration => ({ columnId, label, value, ...more });
const text = (columnId: string, label: string, rests?: EngineRests) =>
  column(
    columnId,
    label,
    { kind: 'text' },
    { empty: true, ...(rests && { rests }) },
  );

/** The papers a design sends: their types, and whom they go to. */
function mailed(revision: unknown) {
  const emails = designRows(revision, 'documentEmails');
  const relations = designRows(revision, 'relations');
  const customers = new Map<string, string[]>();
  for (const { entityId, customerRelationId, addressFieldId } of emails) {
    // A statement goes to the very customer whose type it names.
    const party = customerRelationId
      ? designTarget(
          relations.find(({ relationId }) => relationId === customerRelationId)
            ?.targetEntity,
        )
      : String(entityId);
    customers.set(party, [
      ...(customers.get(party) ?? []),
      ...(typeof addressFieldId === 'string' ? [addressFieldId] : []),
    ]);
  }
  const names: NonNullable<EngineRests['names']> = [...customers.keys()].map(
    (party) => {
      const queryId = `${party.replace(':entity.', ':query.')}_get`;
      const known = sharedNameFieldIds(party);
      const query = designRows(revision, 'queries').find(
        (one) => one.queryId === queryId,
      );
      return {
        queryId,
        fieldIds: (Array.isArray(query?.selections)
          ? (query.selections as { readonly field?: unknown }[])
          : []
        ).flatMap(({ field }) =>
          known.has(designTarget(field)) ? [designTarget(field)] : [],
        ),
      };
    },
  );
  return {
    types: listedTypes(
      revision,
      emails.flatMap(({ entityId, customerRelationId }) =>
        customerRelationId ? [String(entityId)] : [],
      ),
    ),
    /** The words of an email name its customer. */
    named: { queryIds: [], fieldIds: [], names } satisfies EngineRests,
    /** The address, beside that. */
    address: {
      queryIds: [],
      fieldIds: [...new Set([...customers.values()].flat())],
      names,
    } satisfies EngineRests,
  };
}

const isOpen: Condition = {
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: { kind: 'engine', schemaVersion: 'v6', valueId: STOP.now },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'boolean', value: true },
  },
};
const stands = (outcome: EmailOutcome): Condition => ({
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: { kind: 'engine', schemaVersion: 'v6', valueId: MAIL.stands },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'text', value: mailState(outcome) },
  },
});

registerEngineSourceProvider({
  provider: P,
  sources(revision): readonly EngineSourceDeclaration[] {
    if (!designRows(revision, 'entities').length) return [];
    const { types, named, address } = mailed(revision);
    const newest = [
      { column: MAIL.approved, direction: 'descending' as const },
      { column: MAIL.last, direction: 'descending' as const },
    ];
    const orderOf = (sort: typeof newest) =>
      sort.map(({ column: columnId, direction }) => ({ columnId, direction }));
    const base = {
      speaksOf: 'now' as const,
      companies: 'one' as const,
      judged: true as const,
      limits: { rows: MAIL_LIMIT },
    };
    const emails = (
      sourceId: string,
      label: string,
      row: string,
      more: Pick<EngineSourceDeclaration, 'ready'>,
    ): EngineSourceDeclaration => ({
      ...base,
      sourceId,
      label,
      row,
      columns: [
        // A test and a statement stand on no record of a list.
        ...recordColumns(types, MAIL).map((one) => ({
          ...one,
          empty: true as const,
        })),
        text(MAIL.subject, 'Subject', named),
        text(MAIL.to, 'To', address),
        text(MAIL.from, 'From mailbox'),
        column(MAIL.approved, 'Approved on', { kind: 'date' }),
        text(MAIL.by, 'Approved by'),
        column(
          MAIL.stands,
          'What became of it',
          options(EMAIL_OUTCOMES, mailState),
        ),
        text(MAIL.why, 'Why'),
        column(MAIL.tries, 'Times tried', { kind: 'count', unit: '' }),
        column(MAIL.last, 'Last news', { kind: 'instant' }, { empty: true }),
        text(MAIL.said, 'What a person said of it'),
      ],
      standsFor: { columnId: MAIL.record },
      parts: typeParts(P, types, ({ titleFieldIds }) => ({
        nameFieldIds: titleFieldIds,
      })),
      narrowedBy: [MAIL.record],
      reaches: {
        column: { columnId: MAIL.approved },
        days: 92,
        most: MOST_DAYS_BACK,
      },
      order: orderOf(newest),
      ...more,
    });
    const own: EngineSourceDeclaration['parts'] = [
      {
        partId: `${P}:part.own`,
        label: 'Mail',
        // A page over it stands on a list; who is told is the engine's to say.
        rests: {
          queryIds: types.slice(0, 1).map(({ queryId }) => queryId),
          fieldIds: [],
        },
      },
    ];
    const shown = [
      MAIL.title,
      MAIL.type,
      MAIL.subject,
      MAIL.to,
      MAIL.approved,
      MAIL.by,
    ];
    const mailboxes: EngineSourceDeclaration[] = [
      {
        ...base,
        sourceId: MAIL_SOURCES.mailboxes,
        label: 'Mailboxes',
        row: 'One mailbox your company sends its papers from, or reads, or did.',
        explains:
          'Only the owner of the company sees its mailboxes, connects one and ends it. What came to one is read by whoever connected it and whom they name, not by the owner as such.',
        columns: [
          column(MAILBOX.address, 'Address', { kind: 'text' }),
          column(MAILBOX.way, 'What for', options(MAILBOX_WAYS, mailboxWay)),
          column(
            MAILBOX.stands,
            'How it stands',
            options(MAILBOX_STANDS, mailboxState),
          ),
          column(MAILBOX.since, 'Since', { kind: 'instant' }),
          column(MAILBOX.sent, 'Sent today', { kind: 'count', unit: '' }),
          column(MAILBOX.left, 'Left today', { kind: 'count', unit: '' }),
          text(MAILBOX.person, 'Connected by'),
          text(MAILBOX.answers, 'Answers go to'),
        ],
        parts: own,
        order: [{ columnId: MAILBOX.since, direction: 'descending' }],
        ready: [
          {
            label: 'Mailboxes',
            views: [
              {
                label: 'All',
                columns: Object.values(MAILBOX),
                sort: [{ column: MAILBOX.since, direction: 'descending' }],
              },
            ],
            buttons: [
              { label: 'Connect a mailbox', does: 'connectMailbox' },
              { label: 'Connect Outlook', does: 'connectOutlook' },
              { label: 'Read a mailbox', does: 'readMailbox' },
              { label: 'Who reads it', does: 'readersOfMailbox' },
              { label: 'How long mail is kept', does: 'keepMailbox' },
              { label: 'Take away what came', does: 'emptyMailbox' },
              { label: 'Send a test', does: 'testMailbox' },
              { label: 'Who the test is from', does: 'seeSender' },
              { label: 'Name and signature', does: 'wordMailbox' },
              { label: 'New password', does: 'renewMailbox' },
              { label: 'Sign in again', does: 'signInMailbox' },
              { label: 'Take over', does: 'takeOverMailbox' },
              { label: 'End', does: 'endMailbox' },
            ],
          },
        ],
      },
      {
        ...base,
        sourceId: MAIL_SOURCES.received,
        label: 'Mail received',
        row: 'One email that came to a mailbox of your company that is read.',
        explains:
          'You see the mail of the mailboxes you connected or were named for, and of no other. An email stands with a record when it answers one your company sent from it. Who it is from is what it says itself.',
        columns: [
          ...recordColumns(types, RECEIVED).map((one) => ({
            ...one,
            label: one.columnId === RECEIVED.title ? 'Answers' : one.label,
            empty: true as const,
          })),
          text(RECEIVED.mailbox, 'Mailbox'),
          column(RECEIVED.came, 'Came', { kind: 'instant' }),
          text(RECEIVED.from, 'It says it is from'),
          text(RECEIVED.name, 'Under the name'),
          text(RECEIVED.subject, 'Subject'),
          text(RECEIVED.text, 'Text'),
          text(RECEIVED.files, 'Files'),
          column(RECEIVED.hasFile, 'Has a file', { kind: 'yesNo' }),
          column(
            RECEIVED.check,
            'Its sender',
            options(SENDER_CHECKS, senderCheck),
          ),
          text(RECEIVED.warning, 'Mind'),
          text(RECEIVED.started, 'What it started'),
        ],
        ...(types.length && { standsFor: { columnId: RECEIVED.record } }),
        parts: [
          {
            partId: `${P}:part.received`,
            label: 'Mail received',
            rests: { queryIds: [], fieldIds: [] },
          },
          ...typeParts(P, types, ({ titleFieldIds }) => ({
            nameFieldIds: titleFieldIds,
          })),
        ],
        ...(types.length && { narrowedBy: [RECEIVED.record] }),
        reaches: {
          column: { columnId: RECEIVED.came },
          days: 92,
          most: MOST_DAYS_BACK,
        },
        order: [{ columnId: RECEIVED.came, direction: 'descending' }],
        ready: [
          {
            label: 'Mail received',
            views: [
              {
                label: 'All',
                columns: [
                  RECEIVED.came,
                  RECEIVED.from,
                  RECEIVED.subject,
                  RECEIVED.text,
                  RECEIVED.files,
                  RECEIVED.check,
                  RECEIVED.warning,
                  RECEIVED.started,
                  RECEIVED.title,
                ],
                sort: [{ column: RECEIVED.came, direction: 'descending' }],
              },
            ],
            buttons: [{ label: 'Take its words away', does: 'blankMail' }],
          },
        ],
      },
    ];
    const readInto = listedTypes(
      revision,
      designRows(revision, 'workflows').flatMap(({ grants }) =>
        designRows(grants, 'papers').map((one) => String(one.recordTypeId)),
      ),
    );
    mailboxes.push({
      ...base,
      sourceId: MAIL_SOURCES.papers,
      label: 'Papers that were read',
      row: 'One file of an email that a workflow of yours read, or waits to read.',
      explains:
        'You see the papers of the mailboxes you read, and those that became a record you may open. The words of a paper go with the words of its email, and after a year; that it was read stays.',
      columns: [
        ...recordColumns(readInto, PAPER).map((one) => ({
          ...one,
          empty: true as const,
        })),
        column(PAPER.read, 'Came to be read', { kind: 'instant' }),
        text(PAPER.file, 'File'),
        text(PAPER.workflow, 'Workflow'),
        column(
          PAPER.stands,
          'What became of it',
          options(PAPER_STANDS, paperState),
        ),
        text(PAPER.why, 'Why'),
        column(PAPER.doubts, 'Places to look at', { kind: 'count', unit: '' }),
        text(PAPER.look, 'What to look at'),
      ],
      ...(readInto.length && { standsFor: { columnId: PAPER.record } }),
      parts: [
        {
          partId: `${P}:part.papers`,
          label: 'Papers that were read',
          rests: { queryIds: [], fieldIds: [] },
        },
        ...typeParts(P, readInto, ({ titleFieldIds }) => ({
          nameFieldIds: titleFieldIds,
        })),
      ],
      ...(readInto.length && { narrowedBy: [PAPER.record] }),
      reaches: {
        column: { columnId: PAPER.read },
        days: 92,
        most: MOST_DAYS_BACK,
      },
      order: [{ columnId: PAPER.read, direction: 'descending' }],
      ready: [
        {
          label: 'Papers that were read',
          views: [
            {
              label: 'All',
              columns: [
                PAPER.read,
                PAPER.file,
                PAPER.stands,
                PAPER.why,
                PAPER.doubts,
                PAPER.look,
                PAPER.title,
              ],
              sort: [{ column: PAPER.read, direction: 'descending' }],
            },
          ],
        },
      ],
    });
    if (types.length === 0) return mailboxes;
    return [
      ...mailboxes,
      emails(
        MAIL_SOURCES.sent,
        'Mail sent',
        'One email that a mail service took, or that a person says went.',
        {
          ready: [
            {
              label: 'Mail sent',
              views: [
                {
                  label: 'All',
                  columns: [...shown, MAIL.last, MAIL.said],
                  sort: newest,
                },
              ],
            },
          ],
        },
      ),
      emails(
        MAIL_SOURCES.open,
        'Mail that did not arrive',
        'One email that waits, was stopped or refused, or of which nobody knows whether it went.',
        {
          ready: [
            {
              label: 'Mail that did not arrive',
              views: [
                {
                  label: 'All',
                  columns: [...shown, MAIL.stands, MAIL.why, MAIL.last],
                  sort: newest,
                },
                {
                  label: 'Unknown, check',
                  columns: [...shown, MAIL.why, MAIL.last],
                  sort: newest,
                  conditions: stands('unknown'),
                },
              ],
              buttons: [
                { label: 'It went', does: 'mailWent' },
                { label: 'It did not go', does: 'mailDidNotGo' },
                { label: 'Do not send it', does: 'takeBackMail' },
              ],
            },
          ],
        },
      ),
      {
        ...base,
        sourceId: MAIL_SOURCES.stops,
        label: 'Stopped addresses',
        row: 'One address that gets no mail from your company, or got none for a time.',
        columns: [
          text(STOP.address, 'Address', address),
          column(STOP.why, 'Why', options(STOP_WHY, stopWhy)),
          column(STOP.since, 'Since', { kind: 'instant' }),
          text(STOP.by, 'By'),
          column(STOP.now, 'Stopped now', { kind: 'yesNo' }),
          text(STOP.lifted, 'Gets mail again because'),
        ],
        actsWhen: { columnId: STOP.now },
        parts: own,
        order: [{ columnId: STOP.since, direction: 'descending' }],
        ready: [
          {
            label: 'Stopped addresses',
            views: [
              {
                label: 'Stopped now',
                columns: [STOP.address, STOP.why, STOP.since, STOP.by],
                sort: [{ column: STOP.since, direction: 'descending' }],
                conditions: isOpen,
              },
              {
                label: 'All',
                columns: Object.values(STOP),
                sort: [{ column: STOP.since, direction: 'descending' }],
              },
            ],
            buttons: [
              { label: 'Stop an address', does: 'stopAddress' },
              { label: 'Send there again', does: 'allowAddress' },
            ],
          },
        ],
      },
    ];
  },
});
