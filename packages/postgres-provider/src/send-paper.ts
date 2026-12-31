/**
 * SEND-MAIL-1 behind the catalogue (TICK-ACT-1, BUTTON-ACTS-2): one document and
 * one email of it. `emailPaper` sends it with the words its company chose,
 * `sendReminder` on one of the days it chose for one that is unpaid. Both are
 * read as they will go: to whom, the words with their names filled in, and the
 * PDF, which is made when it is read. The database compares all of it again
 * behind the document's lock (`document_email_apply`, 0379); nothing goes
 * without the yes.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import {
  DOCUMENT_EMAIL_REFUSALS,
  DocumentEmailArguments,
  DocumentPaperEmailArguments,
  EMAIL_SUBJECT_MAXIMUM,
  EMAIL_WORDS_MAXIMUM,
  emailGone,
  emailInput,
  emailNamesIn,
  emailOnItsWay,
  fillEmailNames,
  isEmailAddress,
  type DocumentEmailBinding,
  type EmailName,
} from '../../canonical-model/src/document-email.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import { readCivilDate } from '../../runtime/src/civil-date.js';
import {
  documentDeadline,
  DocumentRequestError,
  type DocumentGateway,
} from '../../runtime/src/document-gateway.js';
import { documentEmailOf } from '../../runtime/src/document-email-operations.js';
import {
  ADDRESS_NOT_SHOWN,
  addressSource,
  emailNotices,
  emailOutcome,
  mailboxFacts,
  mailboxRead,
  standingSend,
} from '../../runtime/src/document-email-words.js';
import {
  mayReadAddress,
  mayReadAddressee,
} from '../../runtime/src/document-send-operations.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { documentDefinition } from './document-attachments.js';
import {
  documentEmailReader,
  type CompanySenderReader,
} from './document-email.js';
import { documentSendReader } from './document-send.js';
import { withTrustedRequestRead } from './request-context.js';
import type {
  FormReceipts,
  StepAnswers,
  StepDone,
  StepEngine,
  StepRefused,
  StepThing,
} from './step-engines.js';

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const says = (code: string) =>
  refused('changed', DOCUMENT_EMAIL_REFUSALS[`openItem.${code}`]);
/** The file a review showed, as its yes brings it back. */
const fileShown = (proof: string | null | undefined) => {
  const [linkId, versionId, ...more] = proof?.split(' ') ?? [];
  return linkId && versionId && !more.length ? { linkId, versionId } : null;
};
/** How long one PDF may take. */
const FILE_MS = 20_000;

export function emailEngine(
  act: 'emailPaper' | 'sendReminder',
  options: {
    readonly pool: Pool;
    readonly queryGateway: SemanticQueryGateway;
    readonly operationGateway: Pick<
      SemanticOperationGateway,
      'invoke' | 'previewTaskEligibility'
    >;
    readonly mediation: Pick<
      SemanticOperationMediationAuthority,
      'issueInvocation' | 'issueOrdinaryGrant'
    >;
    /** Makes the PDF; without it no document is sent from here. */
    readonly documents: Pick<
      DocumentGateway,
      'generate' | 'read' | 'papersByTick'
    > | null;
    readonly senderOf: CompanySenderReader;
    readonly receipts: FormReceipts;
  },
): StepEngine {
  const { pool, queryGateway, operationGateway, mediation, documents } =
    options;
  type OperationView = Parameters<typeof operationGateway.invoke>[0];
  const emailsOf = documentEmailReader(pool, queryGateway);
  const sendsOf = documentSendReader(pool, queryGateway);
  const operationOf = (
    view: RequestRuntimeView,
    entityId: string | null,
    byRole = false,
  ) => {
    const operation =
      entityId &&
      documentEmailOf(
        parsePinnedOperationCatalog(view.projections.operation.payload),
        entityId,
        byRole,
      );
    return operation &&
      (act === 'emailPaper' || operation.documentEmail.reminders)
      ? operation
      : null;
  };
  /** ROLE-SEND-1: by which right this person sends it, as on the email's own
   * page. Who holds the tick of a role, and may not issue the document or does
   * not open its paper without that tick, sends by the tick; null: by none. */
  const sendsBy = async (view: RequestRuntimeView, thing: StepThing) => {
    const { entityId, company, recordId } = thing;
    if (!company || !recordId) return null;
    const allowed = async (operation: ReturnType<typeof operationOf>) =>
      operation !== null &&
      (await operationGateway.previewTaskEligibility(
        view as OperationView,
        [operation.operationId],
        company,
      )) === 'eligible';
    const ordinary = operationOf(view, entityId);
    const tick = operationOf(view, entityId, true);
    const asBefore = await allowed(ordinary);
    if (!(await allowed(tick))) return asBefore ? ordinary : null;
    const surfaceId = documentDefinition(view)?.bindings.find(
      (binding) => binding.entityId === entityId,
    )?.surfaceIds[0];
    return !asBefore ||
      (surfaceId &&
        (await documents
          ?.papersByTick?.(view, { surfaceId, recordId, companyId: company })
          // A record this person may not read is refused by the read itself.
          .catch(() => true)))
      ? tick
      : ordinary;
  };
  /** Which of the chosen days it is for, as the database says it is due now. */
  const dueOf = (
    view: RequestRuntimeView,
    email: DocumentEmailBinding,
    company: string,
    recordId: string,
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ days: number; late: number }>(
            `SELECT days, late FROM platform.document_email_reminders($1, $2, 2147483647)
              WHERE record_id = $3`,
            [email.operationId, company, recordId],
          )
        ).rows[0] ?? null,
    );
  const recordOf = async (
    view: RequestRuntimeView,
    entityId: string,
    company: string,
    recordId: string,
    links: readonly string[] = [],
  ) => {
    const query = registeredSemanticQueryFromPinnedView(
      view,
      `${entityId.replace(':entity.', ':query.')}_get`,
    );
    if (!query) return null;
    const scope = query.legalEntityScope;
    return queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
          ...(links.length && { relationTargets: [...links] }),
        },
      })
      .then(
        ({ records }) => records[0] ?? null,
        // Not for this person is the same as not there.
        () => null,
      );
  };
  /** The PDF of the document as it stands. A reminder is of an issued one: the
   * same file again, for whoever reads it the same day while nothing of it
   * changed. Any other paper may have got other lines, which move no version of
   * its record: it is made at each look, and the yes reads the one that was
   * shown (the digest that was agreed to and the database compare it). */
  const fileOf = async (
    view: RequestRuntimeView,
    email: DocumentEmailBinding,
    thing: { readonly company: string; readonly recordId: string },
    stands: readonly unknown[],
    shown: string | null | undefined,
  ) => {
    const surfaceId = documentDefinition(view)?.bindings.find(
      ({ entityId }) => entityId === email.entityId,
    )?.surfaceIds[0];
    if (!documents?.generate || !surfaceId) return null;
    const target = {
      surfaceId,
      recordId: thing.recordId,
      companyId: thing.company,
    };
    const { linkId, versionId } =
      // A reminder shows its file by its own key; a name sent for it is forged.
      (act === 'emailPaper' ? fileShown(shown) : null) ??
      (await documents.generate(
        view,
        target,
        email.templateId,
        act === 'emailPaper'
          ? randomUUID()
          : openedRecordKey(
              thing.recordId,
              `reminder ${JSON.stringify(stands)}`,
            ),
        AbortSignal.timeout(FILE_MS),
      ));
    let read = { fileName: '', digest: '' };
    await documents.read(
      view,
      target,
      linkId,
      versionId,
      ({ fileName }, bytes) => {
        read = {
          fileName,
          digest: createHash('sha256').update(bytes).digest('hex'),
        };
      },
      documentDeadline(),
    );
    return { ...read, surfaceId, linkId, versionId };
  };

  const may = async (view: RequestRuntimeView, thing: StepThing) => {
    const operation = await sendsBy(view, thing);
    return (
      operation !== null &&
      mayReadAddressee(view, queryGateway, operation.documentEmail, [
        thing.company!,
      ])
    );
  };

  const read = async (
    view: RequestRuntimeView,
    thing: StepThing,
    typed: StepAnswers,
    { filled, byButton, proof, stated }: Parameters<StepEngine['read']>[3],
  ): ReturnType<StepEngine['read']> => {
    const operation = await sendsBy(view, thing);
    const { company, recordId } = thing;
    if (!operation || !company || !recordId) return refused('unavailable');
    const email = operation.documentEmail;
    const { reminders, customerRelationId: link } = email;
    if (!link) return refused('unavailable');
    const record = await recordOf(view, email.entityId, company, recordId, [
      link,
    ]);
    if (!record || record.archived) return refused('notFound');
    const customerId = record.relationLabels?.[link]?.recordId;
    if (!customerId) return says('emailCustomer');
    const remind =
      act === 'sendReminder' && reminders
        ? {
            ...reminders,
            due: await dueOf(view, email, company, recordId),
          }
        : null;
    if (remind) {
      if (!remind.due) return refused('notDue');
    } else if (
      !email.stateIds.includes(String(record.values[email.stateFieldId]))
    )
      return says('emailStage');
    const due = remind?.due ?? null;
    const starting = remind ?? email;
    const customer = await recordOf(
      view,
      email.counterpartyEntityId,
      company,
      customerId,
    );
    const name =
      email.counterpartyNameFieldId &&
      customer?.values[email.counterpartyNameFieldId];
    if (!customer || customer.archived || typeof name !== 'string')
      return says('emailCustomerNotShown');
    const text = (fieldId: string | undefined) => {
      const value = fieldId && record.values[fieldId];
      return typeof value === 'string' ? value : null;
    };
    // Words that name what is still to pay hold only for the amount of now.
    const namesOwed =
      remind !== null ||
      emailNamesIn(`${email.subject} ${email.words}`).names.includes('owed');
    const stands = text(remind?.balanceFieldId ?? email.names.owed);
    if (namesOwed && (stands === null || !/^\d+(?:\.\d+)?$/u.test(stands)))
      return says('emailAmount');
    const owed = namesOwed ? stands : null;
    const stored =
      email.addressFieldId && customer.values[email.addressFieldId];
    const own = typeof stored === 'string' ? stored.trim() : '';
    // ROLE-SEND-1: by the tick of a role it goes to the address on the
    // customer's record and to no typed one. Who may not see that address is
    // told so; the database takes it from the record.
    const byRole = operation.emailByRole === true;
    const addressShown =
      !byRole || (await mayReadAddress(view, queryGateway, email, [company]));
    if (
      byRole &&
      (!email.addressFieldId || (addressShown && !isEmailAddress(own)))
    )
      return says('emailNoAddress');
    // Not asked by the tick: anything else that is sent for it is refused.
    const fixed = byRole ? (addressShown ? own : ADDRESS_NOT_SHOWN) : null;
    if (fixed !== null && typed.address && typed.address !== fixed)
      return says('emailTyped');
    const emails =
      (await emailsOf(view, email, [company], [recordId])).get(recordId) ?? [];
    if (emails.some(({ outcome }) => emailOnItsWay(outcome)))
      return says('emailWaiting');
    const standing = standingSend(
      (await sendsOf(view, email.entityId, [company], [recordId])).get(recordId)
        ?.sends ?? [],
    );
    const currency = text(email.currencyFieldId ?? undefined);
    const money = (amount: string | null) =>
      amount === null
        ? ''
        : `${moneyText(amount)}${currency ? ` ${currency}` : ''}`;
    const day = text(remind?.dueDateFieldId ?? email.names.due);
    const civil = day && readCivilDate('dateFieldType', day);
    const values: Record<EmailName, string> = {
      number: text(email.names.number) ?? '',
      customer: name,
      total: money(text(email.names.total)),
      owed: money(stands),
      due: civil
        ? new Intl.DateTimeFormat('en', {
            dateStyle: 'medium',
            timeZone: 'UTC',
          }).format(civil)
        : '',
    };
    const starts = {
      address: fixed ?? (isEmailAddress(own) ? own : ''),
      // Held to one line and to the limit; the person reads it.
      subject: fillEmailNames(starting.subject, values)
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, EMAIL_SUBJECT_MAXIMUM),
      words: fillEmailNames(starting.words, values)
        .slice(0, EMAIL_WORDS_MAXIMUM)
        .trim(),
    };
    const sender = await options.senderOf(view, company);
    const notices = emailNotices({ emails, standing, sender });
    if (!filled)
      return {
        kind: 'ask',
        parts: [
          {
            kind: 'facts',
            rows: [
              { label: 'Customer', value: name },
              ...(due
                ? [
                    { label: 'Still to pay', value: values.owed },
                    {
                      label: 'Reminder',
                      value: `${String(due.days)} ${due.days === 1 ? 'day' : 'days'} after it was due`,
                    },
                  ]
                : []),
            ],
          },
          ...(notices.length
            ? [{ kind: 'follows' as const, sentences: notices }]
            : []),
        ],
        starts,
        ...(fixed !== null && {
          closed: {
            address: addressShown
              ? `It goes to ${own}, the address on this customer’s record, and to no other.`
              : `It goes to ${ADDRESS_NOT_SHOWN}, and to no other.`,
          },
        }),
        ...(!starts.address && {
          hints: [
            {
              ask: 'address',
              says: own
                ? `The address of ${name} reads “${own}”, which is not one email address. Correct it there, or type one address here.`
                : `${name} has no email address that you can see. Type it.`,
            },
          ],
        }),
        problem: null,
      };
    let file: Awaited<ReturnType<typeof fileOf>>;
    try {
      file = await fileOf(
        view,
        email,
        { company, recordId },
        [
          view.release.releaseId,
          email.templateId,
          record.revision,
          customerId,
          customer.revision,
          due,
          emails.length,
        ],
        proof,
      );
    } catch (error) {
      if (!(error instanceof DocumentRequestError)) throw error;
      // The PDF's own refusal, written for a person.
      return refused(
        'unavailable',
        error.status === 404
          ? 'The PDF of this document cannot be made or read now. A field it prints is empty, or you may not see one of them or make files here. Open the PDF on the record to see which.'
          : error.message,
      );
    }
    if (!file)
      return refused(
        'unavailable',
        'The PDF cannot be made here, so this document cannot be sent by email.',
      );
    const said = (
      byRole ? DocumentPaperEmailArguments : DocumentEmailArguments
    ).safeParse({
      to: byRole ? (addressShown ? own : null) : typed.address,
      toFieldId:
        email.addressFieldId && (byRole || typed.address === own)
          ? email.addressFieldId
          : null,
      subject: typed.subject,
      words: typed.words?.replace(/\r\n?/gu, '\n'),
      versionId: file.versionId,
      digest: file.digest,
      earlier: emails.length,
      earlierGone: emails.filter(emailGone).length,
      standingSend: standing?.sendNo ?? 0,
      reminder: due && { days: due.days },
      owed,
      sender: sender.id,
      ...mailboxRead(sender.mailbox),
      ...(byRole && {
        customerRevision: addressShown ? null : customer.revision,
      }),
    });
    const to = said.data?.to ?? ADDRESS_NOT_SHOWN;
    if (!said.success)
      return byRole || isEmailAddress(typed.address ?? '')
        ? says('emailInput')
        : refused(
            'changed',
            `${name}: type one email address. “${typed.address ?? ''}” is none.`,
          );
    const input = {
      recordId,
      expectedRevision: record.revision,
      arguments: emailInput(said.data),
    };
    const { operationId } = operation;
    return {
      kind: 'review',
      parts: [
        {
          kind: 'facts',
          rows: [
            { label: 'To', value: to },
            {
              label: 'This address',
              value: byRole
                ? `The address on the record of ${name}.`
                : addressSource(
                    said.data.toFieldId ? (email.addressLabel ?? null) : null,
                    name,
                    byButton?.includes('address'),
                    stated?.includes('address'),
                  ),
            },
            { label: 'Subject', value: said.data.subject },
            { label: 'Words', value: said.data.words },
            ...mailboxFacts(sender.mailbox),
            {
              label: 'Attached',
              value: {
                kind: 'file',
                label: file.fileName,
                surfaceId: file.surfaceId,
                company,
                recordId,
                linkId: file.linkId,
                versionId: file.versionId,
              },
            },
          ],
        },
        {
          kind: 'follows',
          sentences: [
            ...notices,
            due
              ? `${name} gets this email, for ${String(due.days)} ${due.days === 1 ? 'day' : 'days'} after it was due.`
              : `${name} gets this email. One that went cannot be taken back.`,
          ],
        },
      ],
      agreed: { operationId, company, ...input },
      locks: [{ kind: 'record', entityId: email.entityId, recordId }],
      ...(act === 'emailPaper' && {
        proof: () => `${file.linkId} ${file.versionId}`,
      }),
      run: async ({ requestKey }) => {
        try {
          const own = view as OperationView;
          const done = await operationGateway.invoke(
            own,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              confirmationGrant: mediation.issueOrdinaryGrant(
                own,
                operationId,
                input,
              ),
              idempotencyKey: requestKey,
            },
            mediation.issueInvocation(own, 'UI', company),
          );
          if (done.outcome !== 'succeeded') return refused('unavailable');
        } catch (error) {
          const known = personFacingRefusal(error);
          if (!known) throw error;
          return refused('changed', known.sentence);
        }
        const [last] =
          (await emailsOf(view, email, [company], [recordId])).get(recordId) ??
          [];
        return {
          kind: 'done',
          says: [
            last?.outcome === 'signature'
              ? 'Your yes is recorded, and nothing has gone yet. Open Decisions, choose “Send a document by email” and sign it with your passkey within the hour.'
              : `Approved for ${to}.${last ? ` ${emailOutcome(last)}.` : ''}`,
          ],
        };
      },
    };
  };
  return Object.freeze({
    kind: act,
    may,
    there: async (view: RequestRuntimeView, thing: StepThing) => {
      const { company, entityId, recordId } = thing;
      const email = operationOf(view, entityId)?.documentEmail;
      if (!email || !company || !recordId) return null;
      if (act === 'sendReminder')
        return (await dueOf(view, email, company, recordId)) && {};
      const record = await recordOf(view, email.entityId, company, recordId);
      if (
        !record ||
        record.archived ||
        !email.stateIds.includes(String(record.values[email.stateFieldId]))
      )
        return null;
      // One that is still on its way is waited for.
      const emails = await emailsOf(view, email, [company], [recordId]);
      return emails.get(recordId)?.some(({ outcome }) => emailOnItsWay(outcome))
        ? null
        : {};
    },
    read,
    // Neither operation is one that a button of the design rests on, and by
    // the tick it is another one: so the receipt is looked for here. To whom it
    // went is not said, for who asks again may not see it.
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      const sent = [false, true].flatMap(
        (byRole) =>
          operationOf(view, thing.entityId, byRole)?.operationId ?? [],
      );
      return sent.length && (await options.receipts(view, sent, requestKey))
        ? {
            kind: 'done',
            says: [
              'The email was approved. What became of it stands on the page of the document.',
            ],
          }
        : null;
    },
  });
}
