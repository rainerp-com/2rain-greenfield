/**
 * BILL-IN-1: a workflow reads a file of the email that began it, or the file that
 * somebody handed in, into a
 * DRAFT, for a person to check. It books, pays and sends nothing, and changes no
 * record that is there.
 *
 * The reader is asked BESIDE the worker's pass: a few at once, one for each
 * customer, with no transaction open. The step then waits for a later pass, so
 * a slow reader holds up nobody's workflow. The bytes are known before anybody
 * is asked, and the same bytes are asked once (0463). What comes back is a value
 * and never an instruction: fixed code decides all that follows.
 *
 * This file names no record type, no field and no trade: a company said all of
 * it in the grant that was approved (`paper-fill.ts`).
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import type {
  PaperFill,
  PaperTold,
} from '../../canonical-model/src/paper-fill.js';
import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import {
  admitPaper,
  paperOutputSchema,
  paperSystemPrompt,
  type PaperAnswer,
  type PaperGiven,
  type PaperMark,
  type PaperTarget,
} from '../../runtime/src/file-lines.js';
import {
  fileReadParts,
  FileReadRefusal,
  FORM_FILL_LIMITS,
  type FileReaderModel,
  type FileReadInput,
  type FillField,
} from '../../runtime/src/file-read.js';
import {
  differenceWords,
  doubtWords,
  type RecordWithLinesGateway,
  type RecordWithLinesThere,
} from '../../runtime/src/record-with-lines.js';
import {
  documentDeadline,
  DocumentRequestError,
} from '../../runtime/src/document-gateway.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { RegisteredOperationDefinition } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { designWords } from './design-words.js';
import {
  documentDigest,
  validateDocumentContent,
  type DocumentScanner,
} from './document-content.js';
import { scanStage } from './document-scan-stage.js';
import { fileIntake } from './file-intake.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  paperGiven,
  paperTargetOf,
  saysNothing,
  type PaperDesign,
} from './paper-record.js';
import { CLOCK_NO_RIGHT, WorkflowEffectRefusal } from './workflow-execution.js';
import { recordNamed } from './record-by-name.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { foldedKey } from './row-matches.js';
import { anotherSays, quotedName, type SameStorage } from './same-record.js';

/** The reader of a deployment, with what one question can cost at most. None is
 * composed anywhere yet: tests bring a scripted one. */
export interface PaperReaderServices {
  readonly model: FileReaderModel & {
    readonly modelId: string;
    readonly mostMicros: number;
  };
  readonly scanner: Pick<DocumentScanner, 'scan'>;
  /** What puts the paper on its draft: the login that writes a verdict, and who
   * gives it. Without it a draft says that its file is not on it. */
  readonly files?: { readonly pool: Pool; readonly scanner: DocumentScanner };
}

/** What one call of a run is, and with whose rights it goes. */
export interface PaperCall {
  readonly runId: string;
  readonly effect: string;
  readonly company: string;
  /** Where its file is: in the email that began this run, or the one that was
   * handed in on a record. */
  readonly from:
    | { readonly kind: 'mail'; readonly messageId: string }
    | {
        readonly kind: 'file';
        readonly fileId: string;
        readonly recordTypeId: string;
        readonly recordId: string;
      };
  readonly file: number;
  readonly fill: PaperFill;
  /** Whose start it is: they open the file and look up names. */
  readonly person: RequestRuntimeView;
  /** The robot of the workflow, which writes for them. */
  readonly robot: RequestRuntimeView;
  readonly design: PaperDesign;
  readonly operations: readonly RegisteredOperationDefinition[];
  readonly storage: SameStorage;
  readonly queries: SemanticQueryGateway;
  /** The one writer, under the rights of this run. `kept` is asked in its
   * transaction, once the record stands, before anything is kept. */
  readonly writer: (
    kept: (client: PoolClient, recordId: string) => Promise<void>,
  ) => RecordWithLinesGateway;
}
/** The step goes on in a later pass. */
export class PaperNotYet extends Error {}
/** Nothing is made of this paper, and why. */
class Refused extends Error {}

const READ_MS = 120_000;
/** The bytes are looked at again within the pass: that must be short. */
const LOOK_MS = 20_000;
const AT_ONCE = 3;
/** What is over a limit is looked at again after this long. */
const LOOK_AGAIN_MS = 60_000;
const MOST_FILES = 10;

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

/** Asked beside the fields of the type, and never put into any of them. */
const ADDRESSED = 'paper:addressed';
const ACCOUNT = 'paper:account';
const asks = (fieldId: string, label: string, help: string): FillField => ({
  fieldId,
  label,
  help,
  kind: 'textFieldType',
  maximumLength: 300,
  precision: null,
  scale: null,
  currency: null,
  unit: null,
  options: [],
  allowedTexts: null,
});
const BESIDES = [
  asks(
    ADDRESSED,
    'Addressed to',
    'the company or person the paper is made out to',
  ),
  asks(
    ACCOUNT,
    'Pay to account',
    'the account number or IBAN the paper asks to pay to',
  ),
];

/** Letters and figures alone: "DE12 3456" is "de123456". */
const bare = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
/**
 * Whether a paper is made out to this company, to another one, or may be to
 * either. Companies of one owner are often called alike, so the longer name that
 * stands on it counts: "Mill Rentals Ltd" is not "Mill". A longer name that does
 * not hold ours may be a street in our own address: that is a doubt. Papers shorten
 * names: where more words of the other's name stand there than ours has, it may be
 * them.
 */
export function addressee(
  to: string,
  ours: readonly string[],
  others: readonly string[],
): 'us' | 'other' | 'either' {
  const on = bare(to);
  const whole = (name: string) => bare(name) !== '' && on.includes(bare(name));
  const longest = (names: readonly string[]) =>
    names
      .map(bare)
      .reduce((most, one) => (one.length > most.length ? one : most), '');
  const own = longest(ours.filter(whole));
  const there = others.filter(whole);
  const holding = there
    .map(bare)
    .filter((one) => one.length > own.length && one.includes(own));
  if (!own || holding.length) return 'other';
  // Theirs is no part of ours, so both stand there; or both are called the same.
  if (there.map(bare).some((one) => one === own || !own.includes(one)))
    return 'either';
  const begun = others.some((name) =>
    name
      .split(/\s+/u)
      .map((_, at, words) => bare(words.slice(0, at + 1).join('')))
      .some((part) => part.length > own.length && on.includes(part)),
  );
  return begun ? 'either' : 'us';
}
/**
 * Whether a call ended before the service took it up: nobody was there, or it
 * answered with an error. A line that breaks in the middle of an answer is none.
 */
export function neverTakenUp(error: unknown): boolean {
  for (let one = error, deep = 0; one && deep < 5; deep += 1) {
    const { code, status, cause } = one as {
      readonly code?: unknown;
      readonly status?: unknown;
      readonly cause?: unknown;
    };
    if (typeof status === 'number' && status >= 400) return true;
    if (
      typeof code === 'string' &&
      /^(?:ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT)$/u.test(
        code,
      )
    )
      return true;
    one = cause;
  }
  return false;
}
/** Words that hold an account number, whatever field they were read for. */
const ACCOUNT_LIKE = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b/u;

export class WorkflowPapers {
  readonly #reading = new Map<string, Promise<void>>();
  /** One for each customer, so that a flood of one is no wait for another. */
  readonly #busy = new Set<string>();
  readonly #again = new Map<string, number>();

  constructor(
    private readonly pool: Pool,
    private readonly services: PaperReaderServices,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Until every reading under way has ended; for a stop, and for tests. */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.#reading.values()]);
  }

  async step(call: PaperCall): Promise<PaperTold> {
    const { effect } = call;
    if (
      this.#reading.has(effect) ||
      (this.#again.get(effect) ?? 0) > this.now()
    )
      throw new PaperNotYet();
    this.#again.delete(effect);
    const customer = `${call.robot.tenantId} ${call.robot.environmentId}`;
    if (this.#busy.has(customer) || this.#busy.size >= AT_ONCE)
      throw new PaperNotYet();
    const found = await this.#file(call);
    if (!found)
      return {
        outcome: 'refused',
        recordId: null,
        reason:
          call.from.kind === 'mail'
            ? `This email has no file number ${String(call.file)} that is kept here.`
            : 'The file that was handed in is not there any more, or whose start this is may not open it.',
        doubts: 0,
      };
    const target = this.#target(call);
    if (!target)
      return {
        outcome: 'refused',
        recordId: null,
        reason: 'No record of this type can be made from a paper.',
        doubts: 0,
      };
    const cells = /spreadsheet|csv/u.test(found.type);
    const system = paperSystemPrompt(target, { cells });
    const robot = trustedContextForRequestRuntimeView(call.robot);
    const digest = documentDigest(found.bytes);
    const begun = await this.#ask<Begun>(
      robot,
      'SELECT platform.file_reading_begin($1,$2,$3,$4,$5,$6,$7,$8,$9) AS told',
      [
        call.runId,
        effect,
        call.fill.recordTypeId,
        digest,
        sha256(system),
        found.name,
        found.type,
        this.services.model.modelId,
        this.services.model.mostMicros,
      ],
    );
    switch (begun.state) {
      case 'settled':
        return toldOf(begun);
      case 'waits':
        this.#again.set(
          effect,
          this.now() +
            Math.min(LOOK_AGAIN_MS, (begun.seconds ?? Infinity) * 1_000),
        );
        throw new PaperNotYet();
      case 'asked':
        throw new PaperNotYet();
      case 'givenUp':
        return this.#settle(call, {
          outcome: 'refused',
          reason:
            'The AI service gave no answer in ten tries. Enter this paper by hand.',
        });
      case 'ask':
        this.#read(call, robot, begun.try, found, target, system, cells);
        throw new PaperNotYet();
    }
    // Checked anew: what is stored is the reader's answer and nothing else.
    try {
      const why = noAnswer(begun.answer);
      if (why) throw new Refused(why);
      const input = await this.#checked(found, LOOK_MS);
      return await this.#record(
        call,
        target,
        admitPaper(target, [input], begun.answer),
        digest,
        found,
      );
    } catch (error) {
      if (
        error instanceof Refused ||
        error instanceof FileReadRefusal ||
        error instanceof DocumentRequestError
      )
        return this.#settle(call, {
          outcome: 'refused',
          reason: error.message,
        });
      throw error;
    }
  }

  // ---------------------------------------------------------- the reading

  #read(
    call: PaperCall,
    robot: TrustedRequestContext,
    turn: number,
    found: Found,
    target: PaperTarget,
    system: string,
    cells: boolean,
  ): void {
    const { model } = this.services;
    const work = async () => {
      let said: string | null = null;
      let cost: number | null = 0;
      const signal = AbortSignal.timeout(READ_MS);
      try {
        const input = await this.#checked(found, READ_MS);
        cost = null;
        const turnOf = await model.read({
          system,
          parts: fileReadParts([input]),
          schema: paperOutputSchema(target, { cells }),
          signal,
        });
        cost = turnOf.costMicros ?? null;
        // Cut off or declined: a paper is never one with fewer lines.
        said =
          turnOf.stop === 'end'
            ? turnOf.text
            : JSON.stringify({ stopped: turnOf.stop });
      } catch (error) {
        // The check of the file says no for good; the rest may pass by itself.
        if (
          error instanceof FileReadRefusal ||
          error instanceof DocumentRequestError
        )
          said = JSON.stringify({ refused: error.message });
        // A call that was never taken up gives back what was reserved for it. Any
        // other that broke off may have been charged: it counts, unless the
        // reader knows better.
        cost =
          (error as { readonly costMicros?: number } | null)?.costMicros ??
          (cost === null && !neverTakenUp(error) ? null : 0);
      }
      await this.#ask(
        robot,
        'SELECT to_jsonb(platform.file_reading_answered($1,$2,$3,$4,$5)) AS told',
        [call.runId, call.effect, turn, said, cost],
      );
    };
    const key = call.effect;
    const customer = `${call.robot.tenantId} ${call.robot.environmentId}`;
    this.#busy.add(customer);
    this.#reading.set(
      key,
      work()
        .catch(() => undefined)
        .finally(() => {
          this.#reading.delete(key);
          this.#busy.delete(customer);
        }),
    );
  }

  async #checked(
    { bytes, name, type }: Found,
    within: number,
  ): Promise<FileReadInput> {
    const input = await fileIntake(this.services.scanner)(
      { bytes, fileName: name, declaredType: type },
      AbortSignal.timeout(within),
    );
    if (input.pages > FORM_FILL_LIMITS.pdfPages)
      throw new FileReadRefusal(
        413,
        `This paper has ${String(input.pages)} pages; at most ${String(FORM_FILL_LIMITS.pdfPages)} are read.`,
      );
    return input;
  }

  /** File number `file` of what began this run, and of nothing else. */
  async #file(call: PaperCall): Promise<Found | null> {
    const { person, company, from, file } = call;
    if (from.kind === 'file')
      return file === 1 ? this.#handedIn(call, from) : null;
    const { messageId } = from;
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(person),
      async (client) => {
        let kept = 0;
        for (let number = 1; number <= MOST_FILES; number += 1) {
          const { rows } = await client.query<{
            file_name: string | null;
            content_type: string;
            bytes: Buffer;
            sender_check: string;
          }>(
            'SELECT file_name, content_type, bytes, sender_check FROM platform.mail_in_file($1,$2,$3)',
            [company, messageId, number],
          );
          if (rows[0] && ++kept === file)
            return {
              name: rows[0].file_name || 'file',
              type: rows[0].content_type,
              bytes: rows[0].bytes,
              senderCheck: rows[0].sender_check,
            };
        }
        return null;
      },
    );
  }

  /** As the person whose start it is opens it: they may read that very record and
   * its files, asked anew, and nobody took it off meanwhile. */
  async #handedIn(
    { person, company, queries }: PaperCall,
    {
      fileId,
      recordTypeId,
      recordId,
    }: Extract<PaperCall['from'], { readonly kind: 'file' }>,
  ): Promise<Found | null> {
    try {
      // Files of that type, but not this very record: a right that is missing, as
      // below. That the file or its record is gone was asked before this step.
      if (!(await valuesOf(queries, person, company, recordTypeId, recordId)))
        throw new WorkflowEffectRefusal(CLOCK_NO_RIGHT);
    } catch (error) {
      // Told to who looks after it, who lets it go on when the right is back.
      if (error instanceof SemanticQueryPolicyDeniedError)
        throw new WorkflowEffectRefusal(CLOCK_NO_RIGHT);
      throw error;
    }
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(person),
      async (client) => {
        const of = [company, recordTypeId, recordId];
        // The list leaves out what was taken off; the read does not.
        let versionId: string | undefined;
        for (let after: string | null = null, more = true; more;) {
          const listed: {
            readonly rows: readonly { link: string; version: string }[];
          } = await client.query(
            `SELECT l.metadata->>'linkId' AS link, l.metadata->>'versionId' AS version FROM platform.list_document_versions($1,$2,$3,$4,100) l`,
            [...of, after],
          );
          versionId ??= listed.rows.find(
            ({ link }) => link === fileId,
          )?.version;
          after = listed.rows.at(-1)?.link ?? null;
          more = !versionId && listed.rows.length === 100;
        }
        if (!versionId) return null;
        const { rows } = await client.query<{
          metadata: { readonly fileName: string; readonly contentType: string };
          bytes: Buffer;
        }>('SELECT * FROM platform.read_document_version($1,$2,$3,$4,$5)', [
          ...of,
          fileId,
          versionId,
        ]);
        const one = rows[0];
        return one
          ? {
              name: one.metadata.fileName || 'file',
              type: one.metadata.contentType,
              bytes: one.bytes,
              senderCheck: null,
            }
          : null;
      },
    );
  }

  #target({ design, operations, robot, fill }: PaperCall): PaperTarget | null {
    const ticked = new Set(fill.fills);
    const whole = paperTargetOf(
      design,
      operations,
      fill.recordTypeId,
      designWords(robot, fill.recordTypeId),
      undefined,
      // A field by which money goes somewhere only where whoever approved it
      // ticked that very field; the guess by its words is the second wall.
      ticked,
    );
    if (!whole) return null;
    const allowed = <T extends Pick<PaperTarget, 'fields' | 'links'>>(
      part: T,
    ): T => ({
      ...part,
      fields: part.fields.filter(
        (one) => one.compared || ticked.has(one.fieldId),
      ),
      links: part.links.filter((one) => ticked.has(one.relationId)),
    });
    const target = allowed(whole);
    return {
      ...target,
      fields: [...target.fields, ...BESIDES],
      lines: whole.lines
        .map(allowed)
        .filter(({ fields, links }) =>
          [
            ...fields.map((one) => one.fieldId),
            ...links.map((one) => one.relationId),
          ].some((id) => ticked.has(id)),
        ),
    };
  }

  // ------------------------------------------------------ fixed code after it

  async #record(
    call: PaperCall,
    target: PaperTarget,
    read: PaperAnswer,
    digest: string,
    found: Found,
  ): Promise<PaperTold> {
    const beside = (id: string) =>
      read.fields.find(({ fieldId }) => fieldId === id)?.value ?? null;
    const isBeside = ({ fieldId }: { readonly fieldId: string }) =>
      fieldId === ADDRESSED || fieldId === ACCOUNT;
    const answer: PaperAnswer = {
      ...read,
      fields: read.fields.filter((one) => !isBeside(one)),
      unsure: read.unsure.filter((one) => !isBeside(one)),
      unread: read.unread.filter((one) => !isBeside(one)),
    };
    const own = target.formName;
    if (saysNothing(answer))
      throw new Refused(
        `It is not a ${own}: no ${[...target.links.map(({ label }) => label), ...target.lines.map(({ label }) => label)].join(', no ') || 'value of one'} was found on it.`,
      );
    const marks: PaperMark[] = [];
    const markOf = (
      reason: string,
      column: string | null = null,
      quotes?: true,
    ): PaperMark => ({
      kind: null,
      line: null,
      id: null,
      column,
      reason,
      ...(quotes && { quotes }),
    });
    const mark = (...said: Parameters<typeof markOf>) =>
      void marks.push(markOf(...said));

    // Whoever writes an email can write any address into it: only the check of
    // the mail service says where it came from, whatever address stands there.
    if (found.senderCheck !== null && found.senderCheck !== 'passed')
      mark(
        found.senderCheck === 'failed'
          ? 'The check of the sender failed: this may not have come from that address.'
          : 'Nobody checked that this really came from that address.',
      );

    // To whom it is made out.
    const to = beside(ADDRESSED);
    if (to === null)
      mark('The paper does not say which company it is made out to.');
    else {
      const names = await this.#companyNames(call);
      const whose = addressee(
        to,
        [...names.ours, ...(call.fill.names ?? [])],
        names.others,
      );
      if (whose === 'other')
        throw new Refused(
          `This paper is addressed to “${to.slice(0, 120)}”, not to this company.`,
        );
      if (whose === 'either') mark('It may be made out to another company.');
    }

    const types = new Map(
      call.design.relations.map((one) => [
        one.relationId,
        one.targetEntity.targetId,
      ]),
    );
    const { given: named, marks: unnamed } = await paperGiven(
      target,
      answer,
      (id, label, words) =>
        recordNamed(
          call.queries,
          call.robot,
          call.company,
          {
            entityId: types.get(id)!,
            label,
            codes: codesOf(call.design, types.get(id)!),
          },
          words,
        ).then((one) =>
          // Which ones there are is told to who may open them, on the record.
          'reason' in one && /^More than one/u.test(one.reason)
            ? {
                reason: `More than one ${label} is called so. Choose the right one.`,
              }
            : one,
        ),
    );
    const { given, marks: left } = await this.#linesOf(
      call,
      target,
      named,
      unnamed,
    );
    marks.push(...left);

    const { sender, account } = call.fill;
    if (sender) {
      const linked = given.links?.[sender.relationId];
      const ours =
        typeof linked === 'string'
          ? await this.#text(call, sender, linked)
          : null;
      const from = await this.#from(call);
      if (!from || !ours || !sameAddress(from, ours))
        mark('This came from an address we do not have for them.');
    }
    const asked = beside(ACCOUNT);
    if (asked !== null) {
      const linked = account && given.links?.[account.relationId];
      const ours =
        typeof linked === 'string'
          ? await this.#text(call, account!, linked)
          : null;
      // The number itself is not repeated, here or anywhere.
      if (!ours || !bare(ours) || bare(ours) !== bare(asked))
        mark(
          'This paper names another bank account than the one we have. Ask them by a number you know, before anything is paid.',
        );
    }
    for (const { fields } of [
      answer,
      ...answer.lines.flatMap(({ rows }) => rows),
    ])
      for (const { value, label, fieldId } of fields)
        if (
          ACCOUNT_LIKE.test(value.toUpperCase()) &&
          fieldId !== account?.fieldId
        )
          mark(
            'These words hold an account number. Do not pay by them.',
            label,
          );

    if (await this.#alike(call, target, answer, given))
      mark(
        `Another ${own} with the same date and total is there already, under another number. It may be this one.`,
      );

    /** All that was compared: from here on the draft may be made, and settled. */
    let compared = false;
    let told: PaperTold | null = null;
    /** Known from the look: a paper is staged for the very record it makes. */
    let recordOf: string | null = null;
    let stage: string | null = null;
    let withoutFile: string | null = null;
    // Asked by the look and by the press, each time anew: it adds to no list.
    const writer = call.writer(async (client, recordId) => {
      recordOf = recordId;
      const last: PaperMark[] = [];
      for (const condition of sameRules(
        call.operations,
        call.fill.recordTypeId,
      )) {
        const said = await withModuleRuntimeRole(client, () =>
          anotherSays({ client, storage: call.storage, condition, recordId }),
        );
        if (said === 'yes')
          throw new Refused(
            `Another ${own} with this ${condition.parts.map(({ label }) => label).join(' and ')} is there already.`,
          );
        if (said !== 'no')
          last.push(
            markOf(
              `Whether it is here already could not be asked: ${said} is not on it.`,
            ),
          );
      }
      if (!compared) return;
      const without = stage
        ? await this.#putFile(client, call, recordId, stage)
        : withoutFile;
      if (without)
        last.push(
          markOf(
            `The file is not on this draft; it stands with ${call.from.kind === 'mail' ? 'its email' : 'the record it was handed in on'}. ${without}`,
          ),
        );
      // The draft, its marks and that it was made: all of them, or none.
      told = await this.#settled(client, call, {
        outcome: 'made',
        recordId,
        marks: [...marks, ...last],
      });
      if (told.outcome !== 'made' || told.recordId !== recordId)
        throw new PaperNotYet();
    });
    const request = {
      entityId: call.fill.recordTypeId,
      company: call.company,
      key: call.effect,
      channel: 'WORKFLOW' as const,
      source: { kind: 'paper', id: digest },
      ...given,
    };
    const seen = await writer.look(call.robot, request);
    if (seen.status === 'busy') throw new PaperNotYet();
    if (seen.status === 'there') return this.#there(call, seen);
    if (seen.status === 'refused') throw new Refused(seen.reason);
    if (seen.status === 'doubts')
      // What a person would have to fill in first. The answer is kept.
      throw new Refused(
        `No draft was made: ${seen.doubts.slice(0, 5).map(doubtWords).join(' ')}${seen.doubts.length > 5 ? ` And ${String(seen.doubts.length - 5)} more.` : ''}`,
      );
    for (const one of seen.differs) mark(differenceWords(one), null, true);
    for (const { fieldId, label } of answer.unread)
      if (target.fields.some((one) => one.fieldId === fieldId && one.compared))
        mark(
          'This figure was not found on the paper, so it was not compared.',
          label,
        );
    if (call.fill.file && recordOf) {
      const staged = await this.#stageFile(call, recordOf, found);
      if ('stage' in staged) stage = staged.stage;
      else withoutFile = staged.why;
    }
    compared = true;
    const made = await writer.make(call.robot, request, seen.seen);
    if (made.status === 'made') return told!;
    if (made.status === 'there') return this.#there(call, made);
    if (made.status === 'refused') throw new Refused(made.reason);
    // Somebody changed what it rests on between the two: a later pass looks anew.
    throw new PaperNotYet();
  }

  /** Another call made a record of these bytes. One of this very call was settled
   * with its record, so the next try finds that before it comes here. */
  async #there(
    call: PaperCall,
    { by, record }: RecordWithLinesThere,
  ): Promise<PaperTold> {
    if (by === 'key') throw new Error('a draft of this call is not settled');
    return this.#settle(call, {
      outcome: 'there',
      recordId: record?.recordId ?? null,
      reason: 'This very file was read before.',
    });
  }

  /**
   * The bytes are kept for the record that is about to be made, as an open form
   * of a person keeps them, and are free again if nothing comes of it. Whatever
   * hinders it is told on the draft: a paper is never lost for its file.
   */
  async #stageFile(
    call: PaperCall,
    recordId: string,
    { bytes, name, type }: Found,
  ): Promise<{ readonly stage: string } | { readonly why: string }> {
    const { files } = this.services;
    const { fieldId, categoryId } = call.fill.file!;
    if (!files) return { why: 'Files are not kept here yet.' };
    const deadline = documentDeadline(AbortSignal.timeout(LOOK_MS));
    try {
      const contentType = await validateDocumentContent(
        bytes,
        type,
        deadline.signal,
      );
      const stage = randomUUID();
      await withTrustedRequestTransaction(
        this.pool,
        trustedContextForRequestRuntimeView(call.robot),
        (client) =>
          client.query(
            "SELECT platform.stage_document_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,'formCreate')",
            [
              call.company,
              call.fill.recordTypeId,
              recordId,
              stage,
              fieldId,
              categoryId,
              name
                .trim()
                .replace(/[\\/\p{Cc}\p{Cf}]/gu, '_')
                .slice(-180) || 'file',
              contentType,
              bytes,
            ],
          ),
        'read committed',
      );
      const clean = await scanStage(
        files.pool,
        files.scanner,
        call.robot,
        stage,
        documentDigest(bytes),
        bytes,
        contentType,
        deadline,
      );
      return clean ? { stage } : { why: 'It did not pass the safety check.' };
    } catch (error) {
      const why = fileWhy(error);
      if (why === null) throw moved(error) ? new PaperNotYet() : error;
      return { why };
    }
  }

  /** In the transaction of the record: both stand, or neither. A file that is
   * refused undoes itself alone. Null: it is on the record. */
  async #putFile(
    client: PoolClient,
    call: PaperCall,
    recordId: string,
    stage: string,
  ): Promise<string | null> {
    await client.query('SAVEPOINT paper_file');
    try {
      await client.query(
        "SELECT platform.apply_form_documents($1,$2,'create','[]',$3,$4,$5)",
        [
          call.fill.recordTypeId,
          recordId,
          JSON.stringify([
            { fieldId: call.fill.file!.fieldId, stageId: stage },
          ]),
          call.robot.release.releaseId,
          this.services.files!.scanner.policyVersion,
        ],
      );
      await client.query('RELEASE SAVEPOINT paper_file');
      return null;
    } catch (error) {
      const why = fileWhy(error);
      if (why === null) throw moved(error) ? new PaperNotYet() : error;
      await client.query('ROLLBACK TO SAVEPOINT paper_file');
      return why;
    }
  }

  /**
   * A line of the paper names what it is for and never the line it came from.
   * So where the design links a line to a line of ANOTHER record (an order, an
   * arrival) that the paper names, and both name the same thing, the one line
   * there that fits is taken. None or several: marked, never guessed.
   */
  async #linesOf(
    call: PaperCall,
    target: PaperTarget,
    given: PaperGiven['given'],
    marks: readonly PaperMark[],
  ): Promise<PaperGiven> {
    const { relations } = call.design;
    const targetOf = (id: string) =>
      relations.find((one) => one.relationId === id)?.targetEntity.targetId;
    const left = [...marks];
    const lines = await Promise.all(
      given.lines.map(async (kind) => {
        const own = target.lines.find(
          ({ entityId }) => entityId === kind.entityId,
        )!;
        const ways = own.links.flatMap(({ relationId, label }) => {
          const theirs = targetOf(relationId);
          const parent = relations.find(
            (one) =>
              one.ownership === 'parentScopedChild' &&
              one.sourceEntity.targetId === theirs,
          );
          const record = Object.entries(given.links ?? {}).find(
            ([id]) => targetOf(id) === parent?.targetEntity.targetId,
          )?.[1];
          const same = relations.flatMap((one) => {
            const mine = own.links.find(
              (link) =>
                link.relationId !== relationId &&
                targetOf(link.relationId) === one.targetEntity.targetId,
            );
            return one.sourceEntity.targetId === theirs &&
              one.relationId !== parent?.relationId &&
              mine
              ? [{ theirs: one.relationId, mine: mine.relationId }]
              : [];
          });
          return parent && typeof record === 'string' && same.length === 1
            ? [
                {
                  relationId,
                  label,
                  theirs: theirs!,
                  parent: parent.relationId,
                  record,
                  same: same[0]!,
                },
              ]
            : [];
        });
        const rows = await Promise.all(
          kind.rows.map(async (row, at) => {
            const links = { ...row.links };
            for (const way of ways) {
              const thing = links[way.same.mine];
              if (links[way.relationId] || typeof thing !== 'string') continue;
              const found = await this.#fitting(call, way, thing);
              const here = (one: PaperMark) =>
                one.kind === own.label &&
                one.line === at + 1 &&
                one.id === way.relationId;
              for (let i = left.length - 1; i >= 0; i -= 1)
                if (here(left[i]!)) left.splice(i, 1);
              if (found.length === 1) links[way.relationId] = found[0]!;
              else
                left.push({
                  kind: own.label,
                  line: at + 1,
                  id: way.relationId,
                  column: way.label,
                  reason: found.length
                    ? 'More than one line there fits. Choose the right one.'
                    : 'No line there fits what this line is for.',
                });
            }
            return { ...row, links };
          }),
        );
        return { ...kind, rows };
      }),
    );
    return { given: { ...given, lines }, marks: left };
  }

  /** At most two of the lines of that record that name this thing. Whether the
   * run may link to one, the writer asks. */
  async #fitting(
    { robot, storage }: PaperCall,
    way: {
      readonly theirs: string;
      readonly parent: string;
      readonly record: string;
      readonly same: { readonly theirs: string };
    },
    thing: string,
  ): Promise<readonly string[]> {
    const table = storage.entities.find(
      ({ entityId }) => entityId === way.theirs,
    );
    const column = (id: string) =>
      storage.relations.find((one) => one.relationId === id)?.relationColumn
        .physicalName;
    const [parent, same] = [column(way.parent), column(way.same.theirs)];
    if (!table || !parent || !same) return [];
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(robot),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{ id: string }>(
            `SELECT s.${quotedName(table.recordIdentity.column)}::text AS id FROM north_star_module.${quotedName(table.physicalTableName)} s
              WHERE s.tenant_id = north_star_internal.trusted_tenant_id() AND s.environment_id = north_star_internal.trusted_environment_id()
                AND s.archived_at IS NULL AND s.${quotedName(parent)} = $1 AND s.${quotedName(same)} = $2 LIMIT 2`,
            [way.record, thing],
          );
          return rows.map(({ id }) => id);
        }),
    );
  }

  /**
   * Whether another record says the same of whom, when and how much, whatever
   * its number: a number that is read wrongly is no way around the double. Whom
   * is what the rule of the type names, else the link the sender stands behind.
   */
  async #alike(
    call: PaperCall,
    target: PaperTarget,
    answer: PaperAnswer,
    given: PaperGiven['given'],
  ): Promise<boolean> {
    const { storage, fill, company } = call;
    const entityId = fill.recordTypeId;
    const table = storage.entities.find((one) => one.entityId === entityId);
    const whom = new Set([
      ...sameRules(call.operations, entityId).flatMap(({ parts }) =>
        parts.filter(({ on }) => on === 'link').map(({ id }) => id),
      ),
      ...(fill.sender ? [fill.sender.relationId] : []),
    ]);
    const said = (id: string) =>
      answer.fields.find(({ fieldId }) => fieldId === id)?.value;
    const totals = target.fields.filter(
      (one) => one.compared && said(one.fieldId),
    );
    const days = target.fields.filter(
      (one) => one.kind === 'dateFieldType' && said(one.fieldId),
    );
    if (!table?.legalEntity || !totals.length || !whom.size || !days.length)
      return false;
    const same = [
      ...[...whom].map((id) => ({
        column: storage.relations.find((one) => one.relationId === id)
          ?.relationColumn.physicalName,
        value: given.links?.[id],
      })),
      ...days.map(({ fieldId }) => ({
        column: table.columns.find((one) => one.canonicalFieldId === fieldId)
          ?.physicalName,
        value: said(fieldId),
      })),
    ];
    if (same.some(({ column, value }) => !column || typeof value !== 'string'))
      return false;
    const { legalEntity, recordIdentity, physicalTableName } = table;
    const likely = await withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(call.robot),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{ id: string }>(
            `SELECT s.${quotedName(recordIdentity.column)}::text AS id FROM north_star_module.${quotedName(physicalTableName)} s
              WHERE s.tenant_id = north_star_internal.trusted_tenant_id() AND s.environment_id = north_star_internal.trusted_environment_id()
                AND s.archived_at IS NULL AND s.${quotedName(legalEntity.column)}::text = $1
                AND ${same.map(({ column }, at) => `s.${quotedName(column!)}::text = $${String(at + 2)}`).join(' AND ')} LIMIT 20`,
            [company, ...same.map(({ value }) => value)],
          );
          return rows.map(({ id }) => id);
        }),
    );
    for (const recordId of likely) {
      // What the run may not read stays unsaid.
      const values = await valuesOf(
        call.queries,
        call.robot,
        company,
        entityId,
        recordId,
      );
      if (
        values &&
        totals.every(({ fieldId }) =>
          sameFigure(values[fieldId], said(fieldId)!),
        )
      )
        return true;
    }
    return false;
  }

  /** What became of it, where no record was made. */
  async #settle(call: PaperCall, became: Became): Promise<PaperTold> {
    return withTrustedRequestTransaction(
      this.pool,
      trustedContextForRequestRuntimeView(call.robot),
      (client) => this.#settled(client, call, became),
      'read committed',
    );
  }
  async #settled(
    client: PoolClient,
    call: PaperCall,
    became: Became,
  ): Promise<PaperTold> {
    const { rows } = await client.query<{ told: PaperTold }>(
      'SELECT platform.file_reading_settle($1,$2,$3,$4,$5,$6,$7) AS told',
      [
        call.runId,
        call.effect,
        call.fill.recordTypeId,
        became.outcome,
        became.reason ?? null,
        became.recordId ?? null,
        JSON.stringify(became.marks ?? []),
      ],
    );
    return toldOf(rows[0]!.told);
  }

  // ------------------------------------------------------------ small reads

  async #ask<T>(
    context: TrustedRequestContext,
    sql: string,
    values: readonly unknown[],
  ): Promise<T> {
    return withTrustedRequestTransaction(
      this.pool,
      context,
      async (client) =>
        (await client.query<{ told: T }>(sql, values as unknown[])).rows[0]!
          .told,
      'read committed',
    );
  }

  /** One text of one linked record, for a comparison alone: whoever this run is
   * for may not be allowed to read it, and it is told to nobody. */
  async #text(
    { robot, storage, company }: PaperCall,
    {
      relationId,
      fieldId,
    }: { readonly relationId: string; readonly fieldId: string },
    recordId: string,
  ): Promise<string | null> {
    const type = storage.relations.find(
      (one) => one.relationId === relationId,
    )?.targetEntityId;
    const table = storage.entities.find((one) => one.entityId === type);
    const column = table?.columns.find(
      (one) => one.canonicalFieldId === fieldId,
    );
    if (!table || !column) return null;
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(robot),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{ said: string | null }>(
            `SELECT s.${quotedName(column.physicalName)}::text AS said FROM north_star_module.${quotedName(table.physicalTableName)} s
              WHERE s.tenant_id = north_star_internal.trusted_tenant_id() AND s.environment_id = north_star_internal.trusted_environment_id()
                AND s.${quotedName(table.recordIdentity.column)} = $1
                ${table.legalEntity ? `AND (s.${quotedName(table.legalEntity.column)} = $2 OR s.${quotedName(table.legalEntity.column)} IS NULL)` : 'AND $2::uuid IS NOT NULL'}`,
            [recordId, company],
          );
          return rows[0]?.said ?? null;
        }),
    );
  }

  async #from({ person, company, from }: PaperCall): Promise<string | null> {
    if (from.kind !== 'mail') return null;
    const { messageId } = from;
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(person),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{ from_address: string | null }>(
            'SELECT m.from_address FROM north_star_internal.mail_in_read($1, NULL, NULL, NULL, 0) m WHERE m.message_id = $2',
            [company, messageId],
          );
          return rows[0]?.from_address ?? null;
        }),
    );
  }

  /** What this company is called, and every other one of the same customer. */
  async #companyNames({ robot, storage, company }: PaperCall): Promise<{
    readonly ours: readonly string[];
    readonly others: readonly string[];
  }> {
    const table = storage.entities.find(({ entityId }) =>
      entityId.endsWith(':entity.legal_entity'),
    );
    const column = table?.columns.find(({ canonicalFieldId }) =>
      canonicalFieldId?.endsWith('.legal_entity_name'),
    );
    if (!table || !column) return { ours: [], others: [] };
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(robot),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{ said: string; own: boolean }>(
            `SELECT s.${quotedName(column.physicalName)}::text AS said, s.${quotedName(table.recordIdentity.column)} = $1 AS own FROM north_star_module.${quotedName(table.physicalTableName)} s
              WHERE s.tenant_id = north_star_internal.trusted_tenant_id() AND s.environment_id = north_star_internal.trusted_environment_id()`,
            [company],
          );
          const named = (own: boolean) =>
            rows.flatMap((one) =>
              one.own === own && one.said ? one.said : [],
            );
          return { ours: named(true), others: named(false) };
        }),
    );
  }
}

/** One record as somebody may read it through this run; undefined: they may not,
 * or it is not there. */
const valuesOf = async (
  queries: SemanticQueryGateway,
  who: RequestRuntimeView,
  company: string,
  entityId: string,
  recordId: string,
) => {
  const query = registeredQueryFromPinnedView(
    who,
    `${entityId.replace(':entity.', ':query.')}_get`,
  );
  if (query?.sourceEntityId !== entityId) return undefined;
  const scope = query.legalEntityScope;
  const { outcome, records } = await queries.invoke(
    who,
    {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    },
    {},
  );
  return outcome === 'unsupported' ? undefined : records[0]?.values;
};

interface Became {
  readonly outcome: PaperTold['outcome'];
  readonly recordId?: string | null;
  readonly reason?: string;
  readonly marks?: readonly PaperMark[];
}
interface Found {
  readonly name: string;
  readonly type: string;
  readonly bytes: Buffer;
  /** What the mail service said of the sender of its email; null: nobody sent
   * it, somebody handed it in. */
  readonly senderCheck: string | null;
}
type Begun =
  | {
      readonly state: 'settled';
      readonly outcome: PaperTold['outcome'];
      readonly recordId: string | null;
      readonly reason: string | null;
      readonly doubts: number;
    }
  | { readonly state: 'answered'; readonly answer: string }
  | {
      readonly state: 'waits';
      readonly why: string;
      /** Until the reader is asked again, where that is known. */
      readonly seconds?: number;
    }
  | { readonly state: 'ask'; readonly try: number }
  | { readonly state: 'asked' | 'givenUp' };

/** What a run is told: of a draft how many places there are to look at, and no
 * word of the paper. */
const toldOf = ({
  outcome,
  recordId,
  reason,
  doubts,
}: Omit<PaperTold, 'reason'> & {
  readonly reason: string | null;
}): PaperTold => ({
  outcome,
  recordId,
  reason:
    outcome === 'made' && doubts
      ? `This draft has ${String(doubts)} ${doubts === 1 ? 'place' : 'places'} to look at. Compare it with its file.`
      : (reason ?? ''),
  doubts,
});

/** What was kept in place of an answer, in words; null: it is an answer. */
const noAnswer = (answer: string): string | null => {
  let kept: { readonly stopped?: unknown; readonly refused?: unknown } | null;
  try {
    kept = JSON.parse(answer) as typeof kept;
  } catch {
    return null;
  }
  if (typeof kept?.refused === 'string') return kept.refused;
  if (kept?.stopped === undefined) return null;
  return kept.stopped === 'limit'
    ? 'This paper has more on it than is read in one go. Enter it by hand, or ask for it in parts.'
    : 'The reader declined to read this paper. Enter it by hand.';
};
/** A right, the design or the staged file moved meanwhile: another pass. */
const moved = (error: unknown) =>
  (error instanceof DocumentRequestError && error.status === 409) ||
  (error as { readonly code?: unknown }).code === 'D0409';
/** Why a file was not kept, in the words of the file store; null: a fault. */
const fileWhy = (error: unknown): string | null => {
  if (error instanceof DocumentRequestError)
    return error.status === 409 ? null : error.message;
  const code = error instanceof Error && 'code' in error ? error.code : null;
  if (code === 'D0404')
    return 'This workflow may not add files to a record of this kind.';
  return typeof code === 'string' && /^D0(413|415|422)$/u.test(code)
    ? (error as Error).message
    : null;
};
/** "30" and "30.00" are one figure; what is no figure is like none. */
const sameFigure = (ours: unknown, theirs: string) => {
  const plain = (value: string) =>
    !/^-?\d+(\.\d+)?$/u.test(value)
      ? null
      : value.includes('.')
        ? value.replace(/\.?0+$/u, '')
        : value;
  const mine = plain(String(ours));
  return mine !== null && mine === plain(theirs);
};

const codesOf = (
  { fields }: PaperDesign,
  entityId: string,
): readonly string[] =>
  fields.flatMap(({ fieldId, entity, businessKey, fieldType }) =>
    entity.targetId === entityId &&
    businessKey &&
    fieldType.kind === 'textFieldType'
      ? [fieldId]
      : [],
  );
/** The very address, or the very domain where ours is one ("@harbour.example"). */
const sameAddress = (from: string, ours: string) => {
  const [a, b] = [foldedKey(from), foldedKey(ours)];
  return b.startsWith('@') ? a.endsWith(b) : a === b;
};
/** What the company's own rules on moves of this type call the same paper. */
const sameRules = (
  operations: readonly RegisteredOperationDefinition[],
  entityId: string,
) => {
  const rules = new Map<
    string,
    Extract<CompiledMoveCondition, { kind: 'noOther' }>
  >();
  for (const { effect } of operations)
    if ('conditions' in effect)
      for (const one of effect.conditions ?? [])
        if (one.kind === 'noOther' && one.entityId === entityId)
          rules.set(JSON.stringify(one.parts), one);
  return [...rules.values()];
};
