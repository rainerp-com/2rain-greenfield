import { createHash } from 'node:crypto';

import { z } from 'zod';

import {
  STATEMENT_ENTITY,
  STATEMENT_ISSUED,
  statementField,
} from './customer-statement.js';
import {
  EMAIL_SUBJECT_MAXIMUM,
  EMAIL_WORDS_MAXIMUM,
} from './document-email-schema.js';
import type { DocumentEmail } from './document-email-schema.js';
import { oneLine, plainWords } from './document-send.js';
import { sourceTitleFieldId } from './due-again-title.js';

export * from './document-email-schema.js';

/**
 * SEND-MAIL-1: a runtime below this rung does not know that a document may be
 * sent by email, and would refuse the catalog key, so a release that declares
 * it asks for this one. Provisional; renumbered at integration.
 */
export const DOCUMENT_EMAIL_OPERATION_READER = 203;
/** Fixed here and in 0284, which finds the gating action without the suffix. */
export const DOCUMENT_EMAIL_SUFFIX = '.send_email';
/** ROLE-SEND-1: the action of a role that may send papers; 0379 knows it. */
export const PAPER_EMAIL_SUFFIX = '.send_paper';
export const DOCUMENT_EMAIL_LABEL = 'Send by email';

/** What the starting words may name; each is filled from the document. */
export const EMAIL_NAMES = Object.freeze({
  number: 'the document’s number',
  customer: 'the customer’s name',
  total: 'the total',
  owed: 'what is still to pay',
  due: 'the date it is due',
} as const);
export type EmailName = keyof typeof EMAIL_NAMES;

const canonicalId = z.string().min(5).max(180);
/** The declaration with everything the runtime and the database read. */
export const DocumentEmailBindingSchema = z.strictObject({
  entityId: canonicalId,
  templateId: canonicalId,
  customerRelationId: canonicalId.optional(),
  /** A customer statement: the account page it is issued from. */
  statementSurfaceId: canonicalId.optional(),
  addressFieldId: canonicalId.optional(),
  /** What people call that field. */
  addressLabel: z.string().optional(),
  subject: z.string(),
  words: z.string(),
  /** The action whose permission this uses. */
  operationId: canonicalId,
  counterpartyEntityId: canonicalId,
  /** The customer's name, as {customer} and as the page says it. */
  counterpartyNameFieldId: canonicalId.nullable(),
  stateFieldId: canonicalId,
  /** Every stage it may be sent in. */
  stateIds: z.array(canonicalId).min(1).max(32),
  /**
   * Issued: it cannot change afterwards, so a payment stops only an email whose
   * words name what is still to pay.
   */
  issued: z.boolean(),
  /** The field behind each name the words may use. */
  names: z.strictObject({
    number: canonicalId.optional(),
    total: canonicalId.optional(),
    owed: canonicalId.optional(),
    due: canonicalId.optional(),
  }),
  currencyFieldId: canonicalId.nullable(),
  reminders: z
    .strictObject({
      days: z.array(z.int()).min(1),
      subject: z.string(),
      words: z.string(),
      dueDateFieldId: canonicalId,
      balanceFieldId: canonicalId,
      /** Issued and not fully paid. */
      stateIds: z.array(canonicalId).min(1),
    })
    .optional(),
});
export type DocumentEmailBinding = z.infer<typeof DocumentEmailBindingSchema>;

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const ref = (value: unknown): string =>
  String((value as { targetId?: unknown } | null)?.targetId ?? '');
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export const documentEmailsOf = (def: unknown) =>
  rows(def, 'documentEmails') as unknown as readonly DocumentEmail[];
export const declaresDocumentEmail = (def: unknown): boolean =>
  documentEmailsOf(def).length > 0;

/** A plain sentence, and the record type it is about. */
export class DocumentEmailRefusal extends Error {
  constructor(
    message: string,
    readonly subject: string,
  ) {
    super(message);
  }
}

const NAMED = /\{([^{}]*)\}/gu;
/** The names a text uses, and what stands in braces but is no name. */
export function emailNamesIn(text: string): {
  readonly names: readonly EmailName[];
  readonly unknown: readonly string[];
} {
  const found = [...new Set([...text.matchAll(NAMED)].map((m) => m[1]!))];
  const known = (name: string): name is EmailName =>
    Object.hasOwn(EMAIL_NAMES, name);
  return {
    names: found.filter(known),
    unknown: found.filter((name) => !known(name)),
  };
}
/**
 * The starting words with their names filled, once: what a value itself
 * contains is never read as a name again.
 */
export const fillEmailNames = (
  text: string,
  values: Readonly<Partial<Record<EmailName, string>>>,
): string =>
  text.replaceAll(NAMED, (whole, name: string) =>
    Object.hasOwn(EMAIL_NAMES, name)
      ? (values[name as EmailName] ?? '')
      : whole,
  );

/**
 * The one check and resolution. Customize and the compiler call it, so a
 * design is refused in the same words wherever it is written; the operation
 * catalog carries the resolved result.
 */
export function bindDocumentEmails(
  def: unknown,
): readonly DocumentEmailBinding[] {
  const entities = rows(def, 'entities');
  const fields = rows(def, 'fields');
  const label = (id: string) =>
    String(entities.find((e) => e.entityId === id)?.label ?? id);
  const field = (id: string, owner: string) => {
    const found = fields.find((f) => f.fieldId === id);
    return active(found) && ref(found.entity) === owner ? found : undefined;
  };
  const seen = new Set<string>();
  return documentEmailsOf(def).map((email): DocumentEmailBinding => {
    const { entityId } = email;
    const no = (message: string): never => {
      throw new DocumentEmailRefusal(message, entityId);
    };
    const type = label(entityId);
    const entity = entities.find((e) => e.entityId === entityId);
    const pointer = rows(def, 'documentTemplatePointers').find(
      (p) => p.templateId === email.templateId,
    );
    const template = rows(def, 'documentTemplateRevisions').find(
      (r) =>
        r.templateId === email.templateId &&
        r.revisionId === pointer?.activeRevisionId,
    );
    const addressOf = (customer: string) => {
      if (email.addressFieldId === undefined) return {};
      const found = field(email.addressFieldId, customer);
      if ((found?.fieldType as Row | undefined)?.kind !== 'textFieldType')
        return no(
          `The address is a text field of ${label(customer)}, never of the document.`,
        );
      return {
        addressFieldId: email.addressFieldId,
        addressLabel: String(found!.label),
      };
    };
    const checkNames = (names: DocumentEmailBinding['names'], of: string) => {
      for (const [what, text] of [
        ['subject', email.subject],
        ['words', email.words],
        ['reminder’s subject', email.reminders?.subject ?? ''],
        ['reminder’s words', email.reminders?.words ?? ''],
      ] as const) {
        const used = emailNamesIn(text);
        if (used.unknown.length)
          no(
            `The ${what} may name ${Object.keys(EMAIL_NAMES)
              .map((name) => `{${name}}`)
              .join(', ')}, not {${used.unknown[0]!}}.`,
          );
        const missing = used.names.find(
          (name) => name !== 'customer' && names[name] === undefined,
        );
        if (missing)
          no(
            `${of} does not say ${EMAIL_NAMES[missing]}, so the ${what} cannot name {${missing}}.`,
          );
      }
    };
    if (seen.has(entityId)) return no(`${type} already says how it is sent.`);
    seen.add(entityId);
    if (template?.documentKind === 'reportRow')
      return no(
        'A paper for a row of a report is made by that report, not sent by a button. Choose another paper.',
      );
    if (template?.documentKind === 'label')
      return no('A label is printed, never sent. Choose another paper.');
    if (template?.documentKind === 'customerStatement') {
      const surfaceId = String(
        (template.statementSource as Row | undefined)?.accountSurfaceId,
      );
      const account = rows(def, 'surfaces').find(
        (s) => active(s) && s.surfaceId === surfaceId,
      )?.openItemAccount as Row | undefined;
      if (!active(entity) || account?.counterpartyEntityId !== entityId)
        return no('Choose the customers whose accounts the statement states.');
      if (email.reminders)
        return no('A reminder is about one document, not about a statement.');
      if (email.customerRelationId !== undefined || email.final)
        return no(
          'A statement goes to the customer whose account it states, from whoever may issue it. Leave the link, the action and the stages out.',
        );
      const names = { number: statementField('identity') };
      checkNames(names, 'A statement');
      return {
        entityId: STATEMENT_ENTITY,
        templateId: email.templateId,
        statementSurfaceId: surfaceId,
        ...addressOf(entityId),
        subject: email.subject,
        words: email.words,
        operationId: surfaceId.replace(
          ':surface.',
          ':operation.issue_statement_',
        ),
        counterpartyEntityId: entityId,
        counterpartyNameFieldId: String(account.titleFieldId),
        stateFieldId: statementField('state'),
        stateIds: [STATEMENT_ISSUED],
        issued: true,
        names,
        currencyFieldId: null,
      };
    }
    if (!active(entity) || entity.companyOwnership !== 'entityOwned')
      return no('Only a document that belongs to a company is sent by email.');
    const relation = rows(def, 'relations').find(
      (r) => r.relationId === email.customerRelationId,
    );
    if (
      !active(relation) ||
      relation.cardinality !== 'manyToOne' ||
      relation.ownership === 'parentScopedChild' ||
      ref(relation.sourceEntity) !== entityId
    )
      return no(`Choose the link from ${type} to the customer it is for.`);
    const counterpartyEntityId = ref(relation.targetEntity);
    const address = addressOf(counterpartyEntityId);
    if (!template || template.entityId !== entityId)
      return no(
        `Choose a PDF layout of ${type} that is in use. The PDF is what the customer receives.`,
      );
    const machine = rows(def, 'stateMachines').find(
      (m) => active(m) && ref(m.entity) === entityId,
    );
    if (!machine) return no(`${type} has no stages yet. Give it stages first.`);
    const stateFieldId = String(
      (machine.stateField as Row | undefined)?.fieldId ??
        String(machine.machineId).replace(':', ':derived_state_field.'),
    );

    const item = rows(def, 'openItems').find((i) => i.entityId === entityId);
    const names: DocumentEmailBinding['names'] = {};
    let gate: Pick<
      DocumentEmailBinding,
      'operationId' | 'stateIds' | 'issued' | 'currencyFieldId'
    >;
    if (item) {
      if (email.final)
        return no(
          `${type} has its own Issue, so whoever may issue it may send it. Leave the action and the stages out.`,
        );
      if (item.direction !== 'receivable')
        return no(`${type} is a supplier’s document; it is not sent.`);
      if (item.counterpartyRelationId !== email.customerRelationId)
        return no(`Choose the customer ${type} is issued to.`);
      const states = item.states as Row;
      // A type whose Issue also applies a credit is issued by that operation.
      const combined = rows(def, 'openItemApplications').find(
        (a) =>
          a.targetIssue !== undefined &&
          ref(
            rows(def, 'relations').find(
              (r) => r.relationId === a.targetRelationId,
            )?.targetEntity,
          ) === entityId,
      );
      gate = {
        operationId: String(
          (combined ? (combined.targetIssue as Row) : (item.issue as Row))
            .operationId,
        ),
        stateIds: [states.open, states.partiallySettled, states.settled].map(
          String,
        ),
        issued: true,
        currencyFieldId: String(item.currencyFieldId),
      };
      names.number = String(item.numberFieldId);
      names.total = String(item.totalFieldId);
      names.owed = String(item.balanceFieldId);
      if (item.dueDateFieldId !== undefined)
        names.due = String(item.dueDateFieldId);
    } else {
      if (!email.final)
        return no(
          `${type} has no Issue. Choose the action that makes it final, and the stages it may be sent in.`,
        );
      const { operationId, stateIds } = email.final;
      const operation = rows(def, 'operations').find(
        (o) => o.operationId === operationId,
      );
      const effect = operation?.effect as Row | undefined;
      const moves = (machine.transitions as readonly Row[]).filter(active);
      const move = moves.find(
        (t) => t.transitionId === ref(effect?.transition),
      );
      if (
        !active(operation) ||
        effect?.kind !== 'transitionStateEffect' ||
        !move
      )
        return no(`Choose the action of ${type} that makes it final.`);
      const states = ((machine.states ?? []) as readonly Row[]).map((s) =>
        String(s.stateId),
      );
      // A stage that only a cancelling move reaches is a cancelled document.
      const cancelled = (state: string) => {
        const into = moves.filter((t) => ref(t.toState) === state);
        return into.length > 0 && into.every((t) => t.meaning === 'cancels');
      };
      if (
        stateIds.some(
          (s) =>
            !states.includes(s) ||
            s === ref(machine.initialState) ||
            cancelled(s),
        ) ||
        new Set(stateIds).size !== stateIds.length
      )
        return no(
          `Choose the stages of ${type} it may be sent in; a new one and a cancelled one are not sent.`,
        );
      gate = { operationId, stateIds, issued: false, currencyFieldId: null };
      if (template.identityFieldId)
        names.number = String(template.identityFieldId);
    }
    checkNames(names, type);
    if (
      email.reminders &&
      (!item || item.side !== 'debit' || item.dueDateFieldId === undefined)
    )
      return no(
        `Only a document a customer has to pay by a date gets reminders. ${type} is none, or says no date it is due.`,
      );
    return {
      entityId,
      templateId: email.templateId,
      customerRelationId: email.customerRelationId,
      ...address,
      subject: email.subject,
      words: email.words,
      ...gate,
      counterpartyEntityId,
      counterpartyNameFieldId:
        sourceTitleFieldId(fields, counterpartyEntityId) ?? null,
      stateFieldId,
      names,
      ...(email.reminders && {
        reminders: {
          ...email.reminders,
          dueDateFieldId: String(item!.dueDateFieldId),
          balanceFieldId: String(item!.balanceFieldId),
          stateIds: gate.stateIds.slice(0, 2),
        },
      }),
    };
  });
}

export function documentEmailProblem(
  def: unknown,
): { readonly message: string; readonly subject: string } | null {
  try {
    bindDocumentEmails(def);
    return null;
  } catch (error) {
    if (error instanceof DocumentEmailRefusal)
      return { message: error.message, subject: error.subject };
    throw error;
  }
}

/** The resolved entries of an operation catalog; [] when it declares none. */
export const documentEmailBindings = (
  payload: unknown,
): readonly DocumentEmailBinding[] =>
  rows(payload, 'documentEmails') as unknown as readonly DocumentEmailBinding[];

/**
 * One address and nothing else: letters, digits and the ordinary marks, one
 * @, a domain with a dot. No name before it, no list, no quoting, no space, no
 * line break, so a text can never bring a second recipient or a header.
 * 0284 holds the same rule.
 */
export const EMAIL_ADDRESS_MAXIMUM = 200;
export const EMAIL_ADDRESS =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z][A-Za-z0-9-]{0,61}[A-Za-z0-9]$/u;
export const isEmailAddress = (value: string): boolean =>
  value.length <= EMAIL_ADDRESS_MAXIMUM && EMAIL_ADDRESS.test(value);

const digest = z.string().regex(/^[0-9a-f]{64}$/u);
/** Exactly what the person read before saying yes; 0284 compares all of it. */
export const DocumentEmailArguments = z.strictObject({
  to: z.string().refine(isEmailAddress),
  /** The customer's field the address came from; null: the person typed it. */
  toFieldId: z.string().min(5).max(180).nullable(),
  subject: oneLine(EMAIL_SUBJECT_MAXIMUM),
  words: plainWords(EMAIL_WORDS_MAXIMUM),
  versionId: z.uuid(),
  digest,
  /** How many emails of this document there were when the page was made. */
  earlier: z.int().min(0).max(1_000_000),
  /** How many of them went or may have gone (GONE) at that time. */
  earlierGone: z.int().min(0).max(1_000_000),
  /** The send that stood on it then ("Mark as sent"); 0: none. */
  standingSend: z.int().min(0).max(1_000_000),
  /** A reminder: which one. */
  reminder: z.strictObject({ days: z.int().min(1).max(365) }).nullable(),
  /** What the starting words said is still to pay; null: they do not say it. */
  owed: z
    .string()
    .regex(/^\d{1,18}(\.\d{1,18})?$/u)
    .nullable(),
  /** Which sender the person was told of. */
  sender: z.string().regex(/^[a-zA-Z]{1,40}$/u),
  /** MAIL-1: the company's mailbox as it was read, with its name, signature and
   * limit; absent where it has none. */
  mailbox: z
    .strictObject({ connectionId: z.uuid(), revision: z.int().min(1) })
    .optional(),
});
export type DocumentEmailArguments = z.infer<typeof DocumentEmailArguments>;

/**
 * ROLE-SEND-1: the same by the tick of a role. The address is always the one
 * on the customer's record, so its field is named; `to` is null where the
 * person may not see it, and the database takes it from the record.
 */
export const DocumentPaperEmailArguments = DocumentEmailArguments.extend({
  to: DocumentEmailArguments.shape.to.nullable(),
  toFieldId: DocumentEmailArguments.shape.toFieldId.unwrap(),
  /** Where `to` is null: the customer's record as it stood when the person
   * read the page, so a change of the address is refused and never told. */
  customerRevision: z.int().min(1).nullable(),
});
export type DocumentPaperEmailArguments = z.infer<
  typeof DocumentPaperEmailArguments
>;
/** What was read, as the input of the action: a member that is not there is left
 * out, so an email without a mailbox reads as it always did. */
export const emailInput = <T extends Pick<DocumentEmailArguments, 'mailbox'>>({
  mailbox,
  ...said
}: T) => ({ ...said, ...(mailbox && { mailbox }) });

/**
 * What the confirmation keeps for good instead of address, subject and words:
 * those stand in the outbox alone. The first two have no line break, so no
 * other three texts have the same digest. 0284 works it out again.
 */
export const emailSaidDigest = (
  said: Pick<DocumentPaperEmailArguments, 'to' | 'subject' | 'words'>,
): string =>
  createHash('sha256')
    .update(`${said.to ?? ''}\n${said.subject}\n${said.words}`, 'utf8')
    .digest('hex');

/** What became of one email. */
export const EMAIL_OUTCOMES = Object.freeze({
  signature: 'Waiting for your passkey',
  lapsed: 'Not signed in time, nothing was sent',
  waiting: 'Waiting to be handed over',
  handing: 'Being handed over',
  later: 'Not taken yet, it is tried again by itself',
  sent: 'Sent',
  notSent: 'Not sent',
  stopped: 'Stopped before it was handed over',
  unknown: 'Unknown, check',
} as const);
export type EmailOutcome = keyof typeof EMAIL_OUTCOMES;
/** It went, or may have gone. 0284 counts the same ones. */
export const emailGone = ({ outcome }: { readonly outcome: EmailOutcome }) =>
  outcome === 'handing' || outcome === 'sent' || outcome === 'unknown';

/** It can still go by itself, so another one waits for it. */
export const emailOnItsWay = (outcome: EmailOutcome): boolean =>
  outcome === 'waiting' || outcome === 'handing' || outcome === 'later';

/** MAIL-1: no app starts the worker of the mailboxes, so what was said yes to
 * stays. This goes with `MAIL_IS_CLOSED`, on the day sending is opened. */
export const MAIL_NOT_RUNNING =
  'No email leaves at the moment: the part that sends is not running.';

/** Why an email was stopped, not sent or is unknown, for a person. */
export const EMAIL_REASONS: Readonly<Record<string, string>> = Object.freeze({
  noMailService: 'Not sent: no mail service is set up.',
  refusedByService: 'The mail service refused it.',
  notSigned: 'It was not signed with a passkey.',
  markedSent:
    'Somebody recorded that it was sent another way after this was approved.',
  earlierWent:
    'An earlier email of this document went, or may have gone, after this one was read.',
  amountChanged:
    'What is still to pay changed first, by a payment, a credit or a void.',
  statementReplaced: 'A corrected statement was issued first.',
  documentStage: 'The document was voided or moved to another stage first.',
  documentArchived: 'The document was archived first.',
  documentChanged: 'The document changed first.',
  customerChanged: 'The document’s customer changed first.',
  addressChanged: 'The customer’s email address changed first.',
  notPermitted: 'The person who said yes may no longer send this document.',
  notOffered: 'Sending this document by email was taken off first.',
  fileMissing: 'The attached file is no longer there.',
  // MAIL-1: what a mail server said, and what the mailbox needs.
  addressStopped: 'This address gets no more mail from your company.',
  mailboxEnded: 'The mailbox it was to go from was ended first.',
  withdrawn: 'Somebody took it back before it went.',
  triedForADay: 'Not sent: it could not be handed over for a whole day.',
  aPersonSaid: 'Somebody looked and wrote down what became of it.',
  mailClosed: 'Not sent: sending real email is not open yet.',
  cannotBeWritten: 'Not sent: this email cannot be written as one.',
  keyNotReadable: 'The password of the mailbox could not be read.',
  serverNotReached: 'The mail server could not be reached.',
  serverNotSecure:
    'The mail server could not prove who it is, so nothing was said to it.',
  serverBusy: 'The mail server was too busy.',
  serverBrokeOff: 'The mail server broke off before it had the whole email.',
  appRefused:
    'Microsoft does not accept this app’s own key. The people who run this app have to renew it; your mailbox needs nothing from you.',
  signInRefused: 'The mail server did not accept the password of the mailbox.',
  senderRefused:
    'Not sent: the mail server does not let this mailbox send under its address.',
  receiverRefused: 'Not sent: there is no such address at the receiver.',
  receiverCannotNow:
    'The receiver’s side did not take it, for a reason that is not the address.',
  messageRefused: 'Not sent: the mail server refused this email.',
  messageTooLarge: 'Not sent: the email is too large for the mail server.',
  interrupted:
    'The app stopped between handing it over and noting the answer. It may have been sent. Ask the customer or look in the mail service; the app will not send it again by itself.',
});

export interface DocumentEmailRecord {
  readonly messageId: string;
  readonly outcome: EmailOutcome;
  readonly reason: string | null;
  /** The company's own day, or the UTC day and then it says so. */
  readonly approvedOn: string;
  readonly approvedBy: string | null;
  /** MAIL-1: from which mailbox; null: none, so nothing left. */
  readonly from?: string | null;
  /** Why it was not taken the last time it was tried. */
  readonly tried?: string | null;
  /** What a person said became of it, and who; the service's own answer may
   * have come after that, and then both are told. */
  readonly settled?: {
    readonly went: boolean;
    readonly by: string | null;
  } | null;
  /** Days after it was due; null: an ordinary email. */
  readonly reminder: number | null;
  readonly fileName: string;
  /** Null: not for this person, who may not see the document's customer. */
  readonly said: {
    /** Null: the customer's address is not shown to this person. */
    readonly to: string | null;
    readonly subject: string;
    readonly words: string;
  } | null;
}

/** What a refusal says to a person. */
export const DOCUMENT_EMAIL_REFUSALS: Readonly<Record<string, string>> =
  Object.freeze({
    'openItem.emailInput':
      'Enter one email address, a subject on one line and the words, in plain text without hidden characters.',
    'openItem.emailStage':
      'This document cannot be sent in its present stage. Open it again to see where it stands.',
    'openItem.emailNotPermitted':
      'Only somebody who may issue this document can send it.',
    'openItem.emailNotOffered':
      'Sending this document by email is not set up in this app.',
    'openItem.emailFile':
      'The attached file is not this document as it stands now. Start again, so the new file is made and read.',
    'openItem.emailCustomer':
      'This document names no customer of this company, so there is nobody to send it to.',
    'openItem.emailAddressChanged':
      'The customer’s email address changed after you opened this page. Start again and read it once more.',
    'openItem.emailEarlier':
      'Another email of this document was approved, went or may have gone, or it was marked as sent, after you opened this page. Open the document to see it before you send again.',
    'openItem.emailReminder':
      'This reminder is no longer due: the document was paid, reminded or changed. Open the list again.',
    'openItem.emailReminderUnknown':
      'An earlier reminder of this document may have gone: the app does not know. Ask the customer or look in the mail service first. If it has to go again, use “Send by email” on the document.',
    'openItem.emailAmount':
      'This email says what is still to pay. That amount changed after you opened this page, or it is not shown to you. Open the document again and start from there.',
    'openItem.emailWaiting':
      'An email of this document is still on its way. Open the document to see what becomes of it before you send another.',
    'openItem.emailTyped':
      'Your role sends papers only to the address on the customer’s record, not to one that is typed. Correct the address there, or ask somebody who may send to another.',
    'openItem.emailNoAddress':
      'The customer’s record holds no single email address, so nothing was sent. Ask somebody who may change the customer to enter it.',
    'openItem.emailPaperNotShown':
      'This paper shows something you may not see, so you cannot send it.',
    'openItem.emailCustomerChanged':
      'The customer’s record changed after you opened this page. Start again and read it once more.',
    'openItem.emailRightsChanged':
      'Rights or the app changed after you read this paper. Start again and read it once more.',
    'openItem.emailLimit':
      'You approved five emails in the last 15 minutes. Wait a few minutes, then send the next one.',
    'openItem.emailStopped':
      'This address gets no more mail from your company: the receiver refused it, or somebody asked for that. Nothing was sent. The list of stopped addresses says since when and why.',
    'openItem.emailMailboxChanged':
      'The mailbox your company sends from changed after you opened this page. Nothing was sent. Start again and read it once more.',
    'openItem.emailMailboxPaused':
      'The mailbox your company sends from is paused. Nothing was sent. The owner of the company sees why in the list of mailboxes.',
    'openItem.emailSenderNotSeen':
      'The mailbox your company sends from is new, and nobody has said yet which sender stands on its emails. Nothing was sent. The owner of the company sends a test first, in the list of mailboxes.',
    'openItem.emailDayLimit':
      'This mailbox has sent, or has waiting, all the emails it may send today. Nothing was sent. Try again tomorrow, or ask the owner of the company for a higher limit.',
    'openItem.emailFileTooLarge':
      'This paper is too large for Outlook, which takes files under 2 MB from here. Nothing was sent. Download it and send it from Outlook yourself.',
    'openItem.emailPerson':
      'Only a person can say yes to an email, on the page that shows it.',
    'openItem.emailCustomerNotShown':
      'The customer of this document is not shown to you, so you cannot send it. Ask somebody who may see its customer.',
  });
