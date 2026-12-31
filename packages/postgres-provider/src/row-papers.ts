/**
 * YEAR-SLIPS-1: a paper for each row of a report. A look reads everything in
 * one snapshot and keeps nothing; the yes reads it again and keeps a whole set,
 * or nothing when a figure, a word, a right or the design is another one by
 * then. No report, layout or record type is known here by name.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { canonicalize } from '@north-star/canonical-model';

import type { RegisteredReport } from '../../canonical-model/src/declared-report.js';
import type { DocumentTemplateRevision } from '../../canonical-model/src/document-template-schema.js';
import {
  noPapersOver,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import {
  isLinkedPlace,
  type LinkedPlace,
} from '../../canonical-model/src/linked-names.js';
import type { PaperDefinition } from '../../canonical-model/src/linked-paper.js';
import {
  PAPER_COMPANY_QUERY,
  rowPaperList,
  rowPaperRefusal,
} from '../../canonical-model/src/row-papers.js';
import {
  composeRowPapers,
  type PaperSum,
  type RowPaperRow,
} from '../../canonical-model/src/row-paper-read.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';
import { listsTold } from '../../canonical-model/src/engine-sources.js';
import { rowPaperRests } from '../../canonical-model/src/row-paper-rests.js';
import { ROW_PAPER_RIGHTS } from '../../canonical-model/src/row-paper-source.js';
import { sourceColumnLabel } from '../../canonical-model/src/source-report-words.js';
import { sourceColumn } from '../../canonical-model/src/source-report-read.js';
import type { SourceReport } from '../../canonical-model/src/source-report-body.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { registeredReportFromPinnedView } from '../../runtime/src/declared-report.js';
import {
  documentDeadline,
  DocumentRequestError,
  type DocumentDeadline,
} from '../../runtime/src/document-gateway.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  MOST_LONG_LOOKS,
  MOST_LONG_LOOKS_OF_ONE,
  MOST_PAPERS_IN_A_FILE,
  ROW_PAPERS_MILLISECONDS,
  type RowPapersAsk,
  type RowPapersGateway,
  type RowPapersKey,
  type RowPapersLook,
  type RowPapersMade,
  type RowPapersPart,
  type RowPapersSeen,
  type RowPapersStanding,
  type RowPaperSum,
} from '../../runtime/src/row-papers.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { sourceChoicesOf } from '../../runtime/src/source-report.js';
import {
  POLICY_DECISION_EVIDENCE_VERSION,
  type EvidenceMetadataInput,
} from '../../platform-runtime/src/trust/contracts.js';
import { currentPolicyVersionOf } from './current-policy.js';
import {
  companyNameFieldId,
  type CompanyDocumentBrandResolver,
} from './document-company-brand.js';
import {
  addedOrderReader,
  EMPTY,
  linkedNamesReader,
  linkedRecordReads,
  printedWords,
} from './document-linked-names.js';
import {
  DOCUMENT_PDF_PAPER_PAGES,
  renderDocumentPdf,
  type DocumentPdfInput,
} from './document-pdf.js';
import {
  documentSourceField,
  formatDecimal,
  formatField,
  isDocumentSqlCancellation,
  paperWords,
  type DocumentFieldAuthority,
} from './document-template-sources.js';
import {
  readSnapshotGone,
  withReportSnapshot,
} from './report-read-snapshot.js';
import {
  withTrustedRequestRead,
  type ReadSnapshotHandle,
} from './request-context.js';
import {
  askedUnder,
  paperRight,
  paperSaid,
  wholeAnswer,
  type KeptRights,
} from './row-paper-rights.js';
import { rowPaperShare, WHOLE_FILE } from './row-paper-share.js';
import { prepareSourceReport } from './source-report-run.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';

type Block = DocumentPdfInput['blocks'][number];
const NOTHING_MADE = 'Nothing was made.';
const refuse = (status: number, message: string): never => {
  throw new DocumentRequestError(status, message);
};
export const ROW_PAPER_GONE =
  'This paper shows something that is no longer in your design. It opens again when that is put back.';
export const ROW_PAPER_KEPT = `Something on this paper is not shown to you. ${NOTHING_MADE}`;
export const ROW_PAPER_BEFORE_KEPT = `Something on the papers made before is not shown to you. ${NOTHING_MADE}`;
export const ROW_PAPERS_CHANGED = `Something changed since you looked. ${NOTHING_MADE} Look again.`;
const MOVED = `The design or the rights changed while the papers were read. ${NOTHING_MADE} Look again.`;
const BEFORE_GONE = `The papers made before show something that is no longer in your design, so nobody can open them and nothing can be compared with them. Put it back first. ${NOTHING_MADE}`;
const UNAVAILABLE = 'This paper is not here, or you may not open it.';
const TOO_LONG = `This took longer than it may. ${NOTHING_MADE} Choose a shorter period, or try again when fewer people work.`;

const digestOf = (value: unknown) =>
  createHash('sha256').update(canonicalize(value)).digest('hex');
const named = (names: readonly string[], most = 5) =>
  `${names
    .slice(0, most)
    .map((name) => `“${name}”`)
    .join(
      ', ',
    )}${names.length > most ? ` and ${String(names.length - most)} more` : ''}`;

interface PapersRelease {
  readonly storage: StorageTargetPayloadV1 | null;
  readonly documentFields: ReadonlyMap<string, DocumentFieldAuthority> | null;
  readonly openItems: () => { readonly definition: unknown };
}
/** How the papers of a set look, kept with it. */
interface PaperLook {
  readonly name: string;
  readonly ink: string;
  readonly accent: string;
  readonly revision: string;
  readonly paper: 'A4' | 'LETTER';
  readonly pageNumbers: boolean;
  readonly format: DocumentTemplateRevision['format'];
}
interface PaperFacts extends RowPapersKey {
  readonly report: string;
  readonly figures: readonly {
    readonly label: string;
    readonly kind: string;
  }[];
  readonly units: Readonly<Record<string, string>>;
  readonly total: readonly PaperSum[];
  readonly apart: readonly {
    readonly kind: RowPapersLook['apart'][number]['kind'];
    readonly count: number;
    readonly sums: readonly PaperSum[];
  }[];
}
interface Standing {
  readonly set: {
    readonly id: string;
    readonly before: string | null;
    readonly digest: string;
    readonly counts: unknown;
    readonly facts: PaperFacts;
  } | null;
  readonly papers: readonly {
    readonly id: string;
    readonly type: string;
    readonly record: string;
    readonly title: string;
    readonly version: number;
    readonly gone: boolean;
    readonly figures: string;
    readonly words: string;
    readonly share: number;
  }[];
}
interface NewPaper {
  readonly id: string;
  readonly type: string;
  readonly record: string;
  readonly title: string;
  readonly version: number;
  readonly predecessor: string | null;
  readonly gone: boolean;
  readonly figures: readonly PaperSum[];
  readonly figuresDigest: string;
  readonly wordsDigest: string;
  readonly content: readonly Block[];
  /** How much of one file it takes, in thousandths. */
  readonly share: number;
}
/** What a report is asked, once its rights and days are through. */
interface Opened {
  readonly report: RegisteredReport;
  readonly reads: SourceReport;
  readonly choices: SourceReportChoices;
  readonly template: DocumentTemplateRevision;
  readonly definition: PaperDefinition;
  readonly storage: StorageTargetPayloadV1;
  readonly fields: ReadonlyMap<string, DocumentFieldAuthority>;
  readonly listId: string;
  readonly rests: ReturnType<typeof rowPaperRests>;
  readonly prepared: Extract<
    Awaited<ReturnType<typeof prepareSourceReport>>,
    { readonly read: unknown }
  >;
  readonly key: RowPapersKey;
  readonly series: string;
}
interface Worked {
  readonly look: RowPapersLook;
  readonly opened: Opened;
  /** What `report_papers_make` is given. */
  readonly made: Readonly<Record<string, unknown>>;
}

const customerOf = (view: RequestRuntimeView) =>
  `${view.tenantId} ${view.environmentId} `;
const personOf = (view: RequestRuntimeView) =>
  `${customerOf(view)}${view.principalId}`;
const sameAsk = (a: RowPapersAsk, b: RowPapersAsk) =>
  digestOf([a.queryId, a.company, a.parameters]) ===
  digestOf([b.queryId, b.company, b.parameters]);

/** The word of a unit: a design keeps it as the end of an ID, `UNIT_SQ_FT`. */
const unitWord = (per: string) =>
  per.startsWith('UNIT_')
    ? per.slice(5).toLowerCase().replaceAll('_', ' ')
    : per;

export class PostgresRowPapers implements RowPapersGateway {
  readonly #trust: PostgresTrustService;
  /** Who looks or makes now: one at a time for a person, and a few of all
   * together, so that they never hold every connection there is. */
  readonly #looking = new Map<
    string,
    { readonly what: 'look' | 'make'; readonly ask: RowPapersAsk }
  >();

  constructor(
    private readonly pool: Pool,
    private readonly queries: SemanticQueryGateway,
    private readonly release: (
      id: string,
    ) => PapersRelease | Promise<PapersRelease>,
    private readonly brand: CompanyDocumentBrandResolver,
    private readonly actors: TrustedActorEnvelopeIssuer,
  ) {
    this.#trust = new PostgresTrustService(pool);
  }

  async look(
    view: RequestRuntimeView,
    ask: RowPapersAsk,
    deadline?: DocumentDeadline,
  ): Promise<RowPapersLook> {
    return this.#alone(view, 'look', ask, deadline, async (time) => {
      const worked = await this.#work(view, ask, time);
      if (worked === 'again') throw new Error('Nobody said yes yet');
      return worked.look;
    });
  }

  async standing(
    view: RequestRuntimeView,
    ask: RowPapersAsk,
    deadline?: DocumentDeadline,
  ): Promise<RowPapersStanding> {
    return this.#within(deadline, async (time) => {
      // To print is to open what is there: it takes no right to add files.
      const opened = await this.#open(view, ask, time, false);
      await this.#mayCompare(view, ask.company, opened, false);
      const standing = await this.#read(view, (client) =>
        this.#standing(client, view, ask.company, opened, false),
      );
      return standingOf(opened.key, standing);
    });
  }

  async make(
    view: RequestRuntimeView,
    ask: RowPapersAsk,
    seen: RowPapersSeen,
    deadline?: DocumentDeadline,
  ): Promise<RowPapersMade> {
    if (
      !/^[0-9a-f]{64}$/u.test(seen.digest) ||
      !(seen.last === null || WHOLE_ID.test(seen.last))
    )
      return refuse(422, ROW_PAPERS_CHANGED);
    const now = this.#looking.get(personOf(view));
    if (now?.what === 'make' && sameAsk(now.ask, ask))
      return { kind: 'making' };
    return this.#alone(view, 'make', ask, deadline, async (time) => {
      const worked = await this.#work(view, ask, time, seen);
      if (worked === 'again') return { kind: 'again' };
      if (worked.look.digest !== seen.digest || worked.look.last !== seen.last)
        return refuse(409, ROW_PAPERS_CHANGED);
      if (worked.look.nothing) return { kind: 'nothing' };
      return this.#keep(view, ask.company, worked, time);
    });
  }

  async print(
    view: RequestRuntimeView,
    company: string,
    asked: readonly string[],
    deadline: DocumentDeadline,
  ): Promise<Buffer> {
    // Three rows of a list may be one paper.
    const ids = [...new Set(asked)];
    if (
      !WHOLE_ID.test(company) ||
      !ids.length ||
      ids.length > MOST_PAPERS_IN_A_FILE ||
      !ids.every((id) => WHOLE_ID.test(id))
    )
      return refuse(404, UNAVAILABLE);
    const kept = await this.#read(view, (client) =>
      paperSaid<KeptRights>(client, view, company, {
        what: 'rights',
        papers: ids,
      }),
    );
    if (!kept.length) return refuse(404, UNAVAILABLE);
    const ask = this.queries.askRests(view as never, company);
    for (const one of kept) {
      const answer = await paperRight(this.queries, view, company, one, ask);
      if (answer === 'gone') return refuse(409, ROW_PAPER_GONE);
      if (answer === 'no') return refuse(404, UNAVAILABLE);
    }
    const papers = await this.#read(
      view,
      async (client) =>
        (
          await client.query<{
            version: number;
            made_at: Date;
            before_version: number | null;
            before_made_at: Date | null;
            content: readonly Block[];
            look: PaperLook;
          }>(
            'SELECT version,made_at,before_version,before_made_at,content,look FROM platform.report_papers_read($1,$2,$3,$4,$5::uuid[])',
            [company, ...askedUnder(view), ids],
          )
        ).rows,
    );
    if (papers.length !== ids.length) return refuse(404, UNAVAILABLE);
    return renderDocumentPdf(
      {
        name: papers[0]!.look.name,
        identity: null,
        paper: papers[0]!.look.paper,
        ink: papers[0]!.look.ink,
        accent: papers[0]!.look.accent,
        logoDataUri: null,
        pageNumbers: false,
        blocks: [],
        papers: papers.map(({ look, content, ...one }) => ({
          name: look.name,
          paper: look.paper,
          ink: look.ink,
          accent: look.accent,
          pageNumbers: look.pageNumbers,
          blocks: [...content, { kind: 'text', text: versionWords(look, one) }],
        })),
      },
      deadline.signal,
    );
  }

  // ---- the time and the turn --------------------------------------------------
  async #within<T>(
    deadline: DocumentDeadline | undefined,
    work: (time: DocumentDeadline) => Promise<T>,
  ): Promise<T> {
    const own = documentDeadline(
      deadline?.signal,
      undefined,
      undefined,
      ROW_PAPERS_MILLISECONDS,
    );
    const time: DocumentDeadline = {
      signal: own.signal,
      remainingMilliseconds: () =>
        Math.min(
          own.remainingMilliseconds(),
          deadline?.remainingMilliseconds() ?? Infinity,
        ),
    };
    try {
      return await requestDeadline.run(time.remainingMilliseconds, () =>
        work(time),
      );
    } catch (error) {
      if (readSnapshotGone(error)) return refuse(409, MOVED);
      if (
        isDocumentSqlCancellation(error) ||
        (error instanceof DocumentRequestError && error.status === 408)
      )
        return refuse(422, TOO_LONG);
      throw error;
    }
  }
  async #alone<T>(
    view: RequestRuntimeView,
    what: 'look' | 'make',
    ask: RowPapersAsk,
    deadline: DocumentDeadline | undefined,
    work: (time: DocumentDeadline) => Promise<T>,
  ): Promise<T> {
    const person = personOf(view);
    const now = this.#looking.get(person);
    if (now !== undefined)
      return refuse(
        429,
        now.what === 'make'
          ? 'Papers are being made for you by a press before this one. Wait until that is through, then look again.'
          : `You are looking at papers already. Wait until that is through. ${NOTHING_MADE}`,
      );
    const ofOne = [...this.#looking.keys()].filter((one) =>
      one.startsWith(customerOf(view)),
    ).length;
    if (
      this.#looking.size >= MOST_LONG_LOOKS ||
      ofOne >= MOST_LONG_LOOKS_OF_ONE
    )
      return refuse(
        429,
        `Others are looking at papers at this moment. ${NOTHING_MADE} Try again in a moment.`,
      );
    this.#looking.set(person, { what, ask });
    try {
      return await this.#within(deadline, work);
    } finally {
      this.#looking.delete(person);
    }
  }
  #read<T>(
    view: RequestRuntimeView,
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    return withTrustedRequestRead(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      work,
    ).catch((error: unknown) => {
      throw saidByDatabase(error);
    });
  }

  // ---- before the figures -----------------------------------------------------
  /** Rights and days: everything that is asked before the snapshot opens. */
  async #open(
    view: RequestRuntimeView,
    { queryId, company, parameters }: RowPapersAsk,
    time: DocumentDeadline,
    adding = true,
  ): Promise<Opened> {
    const report = registeredReportFromPinnedView(view, queryId)?.report;
    const choices = report && sourceChoicesOf(report);
    if (!report || !choices?.papers || !WHOLE_ID.test(company))
      return refuse(404, 'This report makes no papers.');
    if (
      (await this.queries.mayOpenReport(view as never, queryId, company)) !==
      true
    )
      return refuse(404, 'This report is not here, or you may not open it.');
    const reads = await this.queries.sourceReport(view as never, report);
    if (!reads)
      return refuse(
        422,
        `What this report reads is not there any more. ${NOTHING_MADE}`,
      );
    const over = noPapersOver(reads.source);
    if (over !== null) return refuse(422, over);
    const {
      storage,
      documentFields: fields,
      openItems,
    } = await this.release(view.release.releaseId);
    const definition = openItems().definition as PaperDefinition;
    const template = layoutInUse(definition, choices.papers.layout);
    if (!storage || !fields || !template)
      return refuse(
        422,
        `The layout this report makes papers by is not in use. ${NOTHING_MADE}`,
      );
    const wrong = rowPaperRefusal(definition, template);
    if (wrong !== null) return refuse(422, `${wrong} ${NOTHING_MADE}`);
    const rests = rowPaperRests({
      report: reads,
      hostQueryId: report.revision.body.source.queryId,
      definition,
      layout: template,
      companyNameFieldId,
    });
    const ask = this.queries.askRests(view as never, company);
    if (
      !wholeAnswer(
        await ask({
          queryIds: [PAPER_COMPANY_QUERY],
          fieldIds: [],
          permissionIds: [
            ROW_PAPER_RIGHTS[0],
            adding
              ? 'northstar.documents:permission.upload'
              : ROW_PAPER_RIGHTS[1],
          ],
        }),
      )
    )
      return refuse(
        403,
        adding
          ? `Making papers takes the right to see and to add files in this company, and to read its name. ${NOTHING_MADE}`
          : 'Printing papers takes the right to see and to open files in this company, and to read its name.',
      );
    if (!(await this.queries.restsStand(view as never, rests)))
      return refuse(422, `${ROW_PAPER_GONE} ${NOTHING_MADE}`);
    // Named is only what the report itself shows this person as not theirs.
    const hidden: string[] = [];
    if (choices.rows.kind === 'by')
      for (const { columnId, label } of [
        ...choices.rows.columns,
        ...choices.figures,
      ]) {
        const own = reads.source.columns.find((c) => c.columnId === columnId);
        if (own?.rests && (await ask(own.rests)) === null)
          hidden.push(label ?? own.label);
      }
    if (hidden.length)
      return refuse(
        403,
        `${named([...new Set(hidden)])} ${hidden.length === 1 ? 'is' : 'are'} not shown to you. ${NOTHING_MADE}`,
      );
    if (!wholeAnswer(await ask(rests))) return refuse(403, ROW_PAPER_KEPT);

    const prepared = await prepareSourceReport(
      {
        pool: this.pool,
        view,
        company,
        storage: () => Promise.resolve(storage),
        ask,
        askIn: (other) => this.queries.askRests(view as never, other),
        queries: this.queries,
        remaining: time.remainingMilliseconds,
        // The page has limits of its own; here only the engine's stand.
        groups: 100_000_000,
      },
      reads,
      // "Only some" is a choice of the page: papers are of the whole report.
      Object.fromEntries(
        Object.entries(parameters).filter(([name]) => !/^only\d$/u.test(name)),
      ),
    );
    if ('kind' in prepared) return refuse(422, whyNone(prepared));
    if (prepared.partly || prepared.kept.size)
      return refuse(403, ROW_PAPER_KEPT);
    const first = prepared.times[0];
    if (prepared.since !== undefined && (!first || first.from < prepared.since))
      return refuse(
        422,
        `“${reads.source.label}” goes back to ${prepared.since}: nothing before that day is counted, so papers of an earlier day would say too little. ${first ? 'Choose a later first day.' : 'Give this report a period first.'} ${NOTHING_MADE}`,
      );
    const key: RowPapersKey = {
      // What stands at a day has no first day.
      from: reads.source.speaksOf === 'day' ? null : (first?.from ?? null),
      through: first?.through ?? null,
      days: prepared.asked.days,
      also: [...prepared.asked.also].sort(),
    };
    return {
      report,
      reads,
      choices,
      template,
      definition,
      storage,
      fields,
      listId: rowPaperList(definition, template)!,
      rests,
      prepared,
      key,
      series: canonicalize(key),
    };
  }

  /** The papers a look compares with are asked like the new ones: what changed,
   * and who gets nothing any more, tells of them. */
  async #mayCompare(
    view: RequestRuntimeView,
    company: string,
    { report, series }: Opened,
    adding = true,
  ): Promise<void> {
    const kept = await this.#read(view, (client) =>
      paperSaid<KeptRights>(client, view, company, {
        what: 'rights',
        report: report.revision.reportId,
        series,
        ...(adding && { adding }),
      }),
    );
    const ask = this.queries.askRests(view as never, company);
    for (const one of kept) {
      const answer = await paperRight(this.queries, view, company, one, ask);
      if (answer === 'gone') refuse(409, BEFORE_GONE);
      if (answer === 'no') refuse(403, ROW_PAPER_BEFORE_KEPT);
    }
  }
  async #standing(
    client: PoolClient,
    view: RequestRuntimeView,
    company: string,
    { report, series }: Pick<Opened, 'report' | 'series'>,
    adding = true,
  ): Promise<Standing> {
    const [standing] = await paperSaid<Standing>(client, view, company, {
      what: 'standing',
      report: report.revision.reportId,
      series,
      ...(adding && { adding }),
    });
    // None at all is told when there is no set in the company yet.
    return standing ?? { set: null, papers: [] };
  }

  // ---- one reading --------------------------------------------------------------
  async #work(
    view: RequestRuntimeView,
    ask: RowPapersAsk,
    time: DocumentDeadline,
    agreed?: RowPapersSeen,
  ): Promise<Worked | 'again'> {
    const { company } = ask;
    const opened = await this.#open(view, ask, time);
    await this.#mayCompare(view, company, opened);
    const { prepared, reads, choices, template, key } = opened;
    const context = trustedContextForRequestRuntimeView(view);
    return withReportSnapshot(this.pool, context, async (read) => {
      const handle = () =>
        read((_client, held: ReadSnapshotHandle) => Promise.resolve(held));
      const first = await handle();
      if (
        currentPolicyVersionOf(first.policyVersion) !== view.entryPolicyVersion
      )
        return refuse(409, MOVED);
      const standing = await read((client) =>
        this.#standing(client, view, company, opened),
      ).catch((error: unknown) => {
        throw saidByDatabase(error);
      });
      // The same press again, whose answer was lost on the way.
      if (
        agreed &&
        standing.set?.digest === agreed.digest &&
        standing.set.before === agreed.last
      )
        return 'again';
      const answer = await prepared.read(read);
      if (answer.kind !== 'read') return refuse(422, whyNone(answer));
      if (answer.partly)
        return refuse(
          422,
          `Not everything this report counts could be read. ${NOTHING_MADE}`,
        );
      const rows = composeRowPapers({
        source: reads.source,
        choices,
        groups: answer.readings[0]!.sorted.groups,
        typeId: template.entityId,
      });
      if (rows.unknown.length)
        return refuse(
          422,
          `A figure is not known for ${named(rows.unknown)}. ${NOTHING_MADE}`,
        );
      const drawn = await this.#words(view, company, opened, rows.papers, time);
      // A read of its own in between would have ended the snapshot, and the
      // next one would have read a later moment without a word.
      if ((await handle()) !== first) return refuse(409, MOVED);

      const before = new Map(
        standing.papers.map((one) => [`${one.type} ${one.record}`, one]),
      );
      const papers: NewPaper[] = [];
      const count = { fresh: 0, figures: 0, words: 0, same: 0 };
      const every: unknown[] = [];
      // Held against what the renderer takes, before anybody can say yes.
      const shares = drawn.papers.map((content) =>
        shareOf(drawn.look, content),
      );
      const long = rows.papers.filter((_, at) => shares[at] === null);
      if (long.length) return refuse(422, tooLong(long));
      for (const [at, row] of rows.papers.entries()) {
        const content = drawn.papers[at]!;
        const id = `${row.record.typeId} ${row.record.recordId}`;
        const figuresDigest = digestOf([row.sums, row.lines]);
        const wordsDigest = digestOf([drawn.look, content]);
        every.push([id, row.title, figuresDigest, wordsDigest]);
        const old = before.get(id);
        before.delete(id);
        if (old && !old.gone && old.figures === figuresDigest)
          if (old.words === wordsDigest) {
            count.same += 1;
            continue;
          } else count.words += 1;
        else if (old) count.figures += 1;
        else count.fresh += 1;
        papers.push({
          id: randomUUID(),
          type: row.record.typeId,
          record: row.record.recordId,
          title: row.title,
          version: (old?.version ?? 0) + 1,
          predecessor: old?.id ?? null,
          gone: false,
          figures: row.sums,
          figuresDigest,
          wordsDigest,
          content,
          share: shares[at]!,
        });
      }
      const small = new Set(
        rows.apart
          .filter(({ kind }) => kind === 'below')
          .flatMap((one) =>
            one.rows.map(
              ({ record }) => `${record!.typeId} ${record!.recordId}`,
            ),
          ),
      );
      const gone: string[] = [];
      const below: string[] = [];
      for (const [id, old] of before) {
        if (old.gone) continue;
        gone.push(old.title);
        if (small.has(id)) below.push(old.title);
        const content = nothingAnyMore(
          template,
          key,
          drawn.printable(old.title, `The name “${old.title}”`),
        );
        const share = shareOf(drawn.look, content);
        if (share === null)
          return refuse(422, tooLong([{ title: old.title, lines: [] }]));
        papers.push({
          id: randomUUID(),
          type: old.type,
          record: old.record,
          title: old.title,
          version: old.version + 1,
          predecessor: old.id,
          gone: true,
          figures: [],
          figuresDigest: digestOf([]),
          wordsDigest: digestOf([drawn.look, content]),
          content,
          share,
        });
      }

      const facts: PaperFacts = {
        ...key,
        report: opened.report.label,
        figures: choices.figures.map(({ label, columnId }) => ({
          label,
          kind: sourceColumn(reads.source, columnId).value.kind,
        })),
        units: Object.fromEntries(
          [...new Set(rows.total.map(({ per }) => per))].flatMap((per) =>
            per !== null && unitWord(per) !== per ? [[per, unitWord(per)]] : [],
          ),
        ),
        total: rows.total,
        apart: rows.apart.map(({ kind, rows: mine, sums }) => ({
          kind,
          count: mine.length,
          sums,
        })),
      };
      const counts = whatCounts(choices, template);
      const last = standing.set?.id ?? null;
      const digest = digestOf({
        report: opened.report.revision.reportId,
        layout: template,
        look: drawn.look,
        facts,
        counts,
        papers: every,
        gone: papers
          .filter((one) => one.gone)
          .map(({ predecessor }) => predecessor),
        apart: rows.apart.map((one) => [one.kind, one.rows, one.sums]),
        last,
      });
      const same = (a: unknown, b: unknown) =>
        canonicalize(a ?? null) === canonicalize(b ?? null);
      const saidSums = (sums: readonly PaperSum[]): RowPaperSum[] =>
        sums.map(({ f, per, v }) => ({
          label: choices.figures[f]!.label,
          per: per === null ? null : unitWord(per),
          value: v,
        }));
      return {
        opened,
        made: {
          report: opened.report.revision.reportId,
          series: opened.series,
          layout: template.templateId,
          layoutRevision: template.revisionId,
          recordType: template.entityId,
          seen: last,
          rests: opened.rests,
          lists: listsTold(opened.rests),
          counts,
          look: drawn.look,
          facts,
          digest,
          total: facts.total,
          apart: facts.apart.flatMap(({ sums }) => sums),
          papers,
        },
        look: {
          ...standingOf(key, standing),
          digest,
          last,
          made: answer.workedOut?.asAt ?? answer.made,
          said: [
            ...answer.said,
            ...(Object.keys(ask.parameters).some((name) =>
              /^only\d$/u.test(name),
            )
              ? [
                  'The papers are of the whole report, not only of what was chosen on its page.',
                ]
              : []),
          ],
          papers: rows.papers.length,
          total: saidSums(rows.total),
          ...count,
          gone: gone.sort(),
          below: below.sort(),
          apart: rows.apart.map(({ kind, rows: mine, sums }) => ({
            kind,
            count: mine.length,
            names: mine.map(({ title }) => title),
            sums: saidSums(sums),
          })),
          empty: drawn.empty,
          countsChanged:
            standing.set !== null && !same(standing.set.counts, counts),
          nothing:
            papers.length === 0 &&
            (standing.set === null ||
              (same(standing.set.counts, counts) &&
                same(standing.set.facts, facts))),
        },
      };
    });
  }

  /** Every printed word of these papers, read in the snapshot that is held. */
  async #words(
    view: RequestRuntimeView,
    company: string,
    {
      template,
      definition,
      storage,
      fields,
      listId,
      choices,
      reads,
      key,
    }: Opened,
    rows: readonly RowPaperRow[],
    time: DocumentDeadline,
  ) {
    const context = { storage, fields };
    const target = { surfaceId: '', recordId: '', companyId: company };
    const wordsOf = paperWords(view, () => definition);
    const { say, printable } = printedWords(template, wordsOf);
    const empty = new Map<string, string[]>();
    const isEmpty = (label: string, whose: string) =>
      empty.set(label, [...(empty.get(label) ?? []), whose]);
    const ids = rows.map(({ record }) => record.recordId);

    const reader = linkedRecordReads(view, target, this.queries, time.signal);
    const access = await reader.access(listId);
    if (!access) return refuse(403, ROW_PAPER_KEPT);
    const records = ids.length
      ? await reader.records(access, ids)
      : new Map<string, SemanticRecordDto>();
    // One the list did not give back is unread, and never an empty field.
    const unread = rows.filter(({ record }) => !records.has(record.recordId));
    if (unread.length)
      return refuse(
        422,
        `${named(unread.map(({ title }) => title))} could not be read, so what is printed of ${unread.length === 1 ? 'it' : 'them'} is not known. ${NOTHING_MADE}`,
      );
    const entity = storage.entities.find(
      ({ entityId }) => entityId === template.entityId,
    )!;
    const linked = linkedNamesReader({
      view,
      target,
      template,
      context,
      gateway: this.queries,
      signal: time.signal,
      definition,
      asIssued: () => Promise.resolve(null),
      wordsOf,
      addedOrder: addedOrderReader(this.pool, view),
    });
    const cells = new Map<number, (recordId: string) => string>();
    /** PAPERS-GAPS-1: whether anything stands there, by place and record. */
    const holds = new Map<number, (recordId: string) => boolean>();
    for (const [index, block] of template.layout.entries()) {
      if (block.kind !== 'field') continue;
      if (isLinkedPlace(block)) {
        const place = block as LinkedPlace<typeof block>;
        const said = await linked.table(
          index,
          'whole',
          'these records',
          listId,
          ids,
          [place],
        );
        cells.set(index, (recordId) => said(recordId, place));
        holds.set(index, (recordId) => said.state(recordId, place) === 'value');
        continue;
      }
      const authority = documentSourceField(
        context,
        access.query,
        entity,
        block.fieldId,
      );
      cells.set(index, (recordId) => {
        const { values } = records.get(recordId)!;
        return say(
          block.fieldId,
          authority,
          values[block.fieldId],
          `“${block.label}” of “${rows.find((row) => row.record.recordId === recordId)!.title}”`,
          block.words,
          template.currencyFieldId === null
            ? null
            : values[template.currencyFieldId],
        );
      });
      holds.set(index, (recordId) => {
        const value = records.get(recordId)!.values[block.fieldId];
        return value !== null && value !== '';
      });
    }
    // The rights to all of it were asked before: what is missing was not given
    // back by a list.
    if (linked.leftOut.length)
      return refuse(
        422,
        `${linked.leftOut[0]!.name} could not be read for each of them. ${NOTHING_MADE}`,
      );

    // A field the layout cannot do without: no paper of any then, by name.
    for (const [index, block] of template.layout.entries()) {
      if (block.kind !== 'field' || block.empty !== 'stop') continue;
      const without = rows.filter(
        ({ record }) => !holds.get(index)!(record.recordId),
      );
      if (without.length)
        return refuse(
          422,
          `“${block.label}” is needed on these papers and is empty for ${named(without.map(({ title }) => title))}. ${NOTHING_MADE}`,
        );
    }

    const brand = await this.brand.resolve(view, company, context);
    const companyBlocks = template.layout.filter(
      (block) => block.kind === 'company',
    );
    const own = companyBlocks.length
      ? await this.#company(view, company)
      : undefined;
    const companyQuery = registeredQueryFromPinnedView(
      view,
      PAPER_COMPANY_QUERY,
    );
    const companyEntity = storage.entities.find(
      ({ entityId }) => entityId === companyQuery?.sourceEntityId,
    );
    const companyWords = new Map(
      companyBlocks.map((block) => {
        if (!own || !companyQuery || !companyEntity)
          return refuse(422, `Your company could not be read. ${NOTHING_MADE}`);
        const said = say(
          block.fieldId,
          documentSourceField(
            context,
            companyQuery,
            companyEntity,
            block.fieldId,
          ),
          own.values[block.fieldId],
          `“${block.label}” of your company`,
        );
        if (said === EMPTY) isEmpty(block.label, brand.displayName);
        return [block.fieldId, said] as const;
      }),
    );

    const format = template.format;
    const amounts = (sums: readonly PaperSum[], f: number) =>
      sums
        .filter((one) => one.f === f)
        .map(({ per, v }) =>
          `${formatDecimal(v, format)}${per ? ` ${unitWord(per)}` : ''}`.trim(),
        )
        .join('; ') || EMPTY;
    const further =
      choices.rows.kind === 'by' ? choices.rows.columns.slice(1) : [];
    const period = periodWords(template, key);
    const papers = rows.map((row) =>
      template.layout.flatMap((block, index): Block[] => {
        switch (block.kind) {
          case 'heading':
          case 'text':
            return [
              { kind: block.kind, text: printable(block.text, 'The layout') },
            ];
          case 'company':
            return [
              {
                kind: 'text',
                text: printable(
                  `${block.label}: ${companyWords.get(block.fieldId)!}`,
                  `“${block.label}”`,
                ),
              },
            ];
          case 'field': {
            const said = cells.get(index)!(row.record.recordId);
            if (!holds.get(index)!(row.record.recordId)) {
              isEmpty(block.label, row.title);
              if (block.empty === 'leaveOut') return [];
            }
            return [
              {
                kind: 'text',
                text: printable(`${block.label}: ${said}`, `“${block.label}”`),
              },
            ];
          }
          case 'row':
            return [
              ...period.map((text): Block => ({ kind: 'text', text })),
              ...choices.figures.map(({ label }, f): Block => ({
                kind: 'text',
                text: printable(
                  `${label}: ${amounts(row.sums, f)}`,
                  `“${label}”`,
                ),
              })),
              ...(further.length
                ? [
                    {
                      kind: 'table' as const,
                      title: printable(block.label, 'The layout'),
                      columns: [
                        ...further.map(({ columnId, label }) =>
                          printable(
                            label ?? sourceColumnLabel(reads.source, columnId),
                            'The report',
                          ),
                        ),
                        ...choices.figures.map(({ label }) =>
                          printable(label, 'The report'),
                        ),
                      ],
                      rows: row.lines.map(({ keys, sums }) => [
                        ...keys.map((said, i) =>
                          said === null
                            ? printable(further[i]!.none ?? EMPTY, 'The report')
                            : printable(
                                dayOrWord(
                                  reads,
                                  further[i]!.columnId,
                                  said,
                                  template,
                                ),
                                `A line of “${row.title}”`,
                              ),
                        ),
                        ...choices.figures.map((_, f) => amounts(sums, f)),
                      ]),
                    },
                  ]
                : []),
            ];
          default:
            return refuse(
              422,
              `This layout is not one for a row of a report. ${NOTHING_MADE}`,
            );
        }
      }),
    );
    const look: PaperLook = {
      name: printable(brand.displayName, 'The name of your company'),
      ink: brand.ink,
      accent: brand.accent,
      revision: brand.revision,
      paper: format.pageSize as PaperLook['paper'],
      pageNumbers: template.pageNumbers,
      format,
    };
    return {
      papers,
      look,
      printable,
      empty: [...empty].map(([label, names]) => ({ label, names })),
    };
  }
  async #company(
    view: RequestRuntimeView,
    company: string,
  ): Promise<SemanticRecordDto | undefined> {
    const { records } = await this.queries.invoke(view as never, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: PAPER_COMPANY_QUERY,
      arguments: { recordId: company },
    });
    return records.find(({ recordId }) => recordId === company);
  }

  // ---- the yes ------------------------------------------------------------------
  async #keep(
    view: RequestRuntimeView,
    company: string,
    { made, opened, look }: Worked,
    time: DocumentDeadline,
  ): Promise<RowPapersMade> {
    const context = trustedContextForRequestRuntimeView(view);
    const actor = await this.actors.issue(context);
    const pressId = randomUUID();
    const metadata: EvidenceMetadataInput = Object.fromEntries(
      Object.entries({
        companyId: company,
        fence: view.pointer.fence,
        reportId: opened.report.revision.reportId,
        revisionId: opened.report.revision.revisionId,
        layoutRevisionId: opened.template.revisionId,
        series: opened.series,
        papers: (made.papers as readonly unknown[]).length,
        digest: look.digest,
      }).map(([name, value]) => [name, { classification: 'INTERNAL', value }]),
    ) as EvidenceMetadataInput;
    let again = false;
    try {
      await this.#trust.executeAcceptedMutation(
        context,
        actor,
        {
          actionId: 'northstar.runtime:action.make_report_papers',
          channel: 'UI',
          causationId: null,
          correlationId: randomUUID(),
          invocationId: pressId,
          metadata,
          releaseId: view.release.releaseId,
          releaseContentHash: view.release.contentHash,
          policy: {
            decision: 'ALLOW',
            evaluatorVersion: 'northstar.postgres-current-policy/v1',
            policyVersion: view.entryPolicyVersion,
            relevantInputs: metadata,
            schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
          },
          change: {
            changeDocumentId: randomUUID(),
            recordType: 'northstar.runtime:entity.report_paper_set',
            recordId: pressId,
            revision: 1,
            changes: [
              {
                fieldId: 'digest',
                classification: 'INTERNAL',
                oldState: { state: 'ABSENT' },
                newState: { state: 'VALUE', value: look.digest },
              },
            ],
          },
          event: {
            eventId: randomUUID(),
            eventType: 'northstar.runtime:event.report_papers_made',
            eventSchemaVersion: 'northstar.report-papers-made/v1',
            payload: metadata,
          },
          outbox: { outboxId: randomUUID(), deduplicationKey: pressId },
        },
        async (client) => {
          await client.query("SELECT set_config('statement_timeout',$1,true)", [
            String(time.remainingMilliseconds()),
          ]);
          const { rows } = await client.query<{ again: boolean }>(
            'SELECT again FROM platform.report_papers_make($1,$2,$3,$4,$5::jsonb)',
            [company, ...askedUnder(view), JSON.stringify(made)],
          );
          again = rows[0]!.again;
          // Another press kept this very set a moment ago: its row stands in the
          // record of what happened already.
          if (again) throw new KeptAlready();
        },
      );
    } catch (error) {
      if (again) return { kind: 'again' };
      throw saidByDatabase(error);
    }
    return { kind: 'made' };
  }
}

class KeptAlready extends Error {
  override readonly name = 'KeptAlready';
}

/** The words of a refusal of the database's own functions. */
function saidByDatabase(error: unknown): unknown {
  const code = error instanceof Error ? error.message : '';
  if (code === 'rowPapers.rightsMoved')
    return new DocumentRequestError(409, MOVED);
  if (code === 'rowPapers.madeMeanwhile')
    return new DocumentRequestError(
      409,
      `Somebody made papers of this meanwhile. ${NOTHING_MADE} Look again.`,
    );
  if (code === 'rowPapers.notAllowed')
    return new DocumentRequestError(403, ROW_PAPER_KEPT);
  if (code === 'rowPapers.sum')
    return new DocumentRequestError(
      500,
      `The papers do not add up to the report. ${NOTHING_MADE} Tell whoever keeps this application.`,
    );
  return error;
}

const whyNone = (
  none:
    | { readonly kind: 'narrow' | 'hidden' | 'days' }
    | { readonly kind: 'refused'; readonly why: string },
): string =>
  none.kind === 'refused'
    ? `${none.why} ${NOTHING_MADE}`
    : none.kind === 'hidden'
      ? `There is nothing to read here for you. ${NOTHING_MADE}`
      : none.kind === 'days'
        ? `Give the first and the last day, the first one not after the last. ${NOTHING_MADE}`
        : `There is more here than its engine can read at once. ${NOTHING_MADE}`;

const layoutInUse = (
  {
    documentTemplateRevisions = [],
    documentTemplatePointers = [],
  }: PaperDefinition,
  templateId: string,
): DocumentTemplateRevision | undefined => {
  const live = documentTemplatePointers.find(
    (one) => one.templateId === templateId,
  )?.activeRevisionId;
  return documentTemplateRevisions.find(
    (one) => one.templateId === templateId && one.revisionId === live,
  );
};

/** What a report counts, without a name or a label: when this is another thing
 * than before, the papers answer another question. */
const whatCounts = (
  { sourceId, chosen, keep, rows, day, figures, papers }: SourceReportChoices,
  { templateId }: DocumentTemplateRevision,
) => ({
  sourceId,
  chosen: chosen ?? null,
  keep: keep ?? null,
  rows: rows.kind === 'by' ? rows.columns.map(({ columnId }) => columnId) : [],
  day: day ?? null,
  figures: figures.map(({ columnId, show }) => [columnId, show]),
  least: papers?.least ?? null,
  layout: templateId,
});

const french = ({ format }: Pick<DocumentTemplateRevision, 'format'>) =>
  format.locale === 'fr-CA';
const dayWords = (day: string, template: DocumentTemplateRevision) =>
  formatField(
    { values: { day } },
    { fieldId: 'day', classification: 'internal', fieldKind: 'dateFieldType' },
    template,
    () => undefined,
  );
/** The days a paper is of, printed with its figures. */
function periodWords(
  template: DocumentTemplateRevision,
  { from, through, days }: RowPapersKey,
): string[] {
  const fr = french(template);
  const said = (day: string) => dayWords(day, template);
  return [
    ...(from !== null && through !== null
      ? [
          fr
            ? `Du ${said(from)} au ${said(through)}`
            : `From ${said(from)} through ${said(through)}`,
        ]
      : through !== null
        ? [fr ? `Au ${said(through)}` : `At the end of ${said(through)}`]
        : []),
    ...(days !== null
      ? [fr ? `Dans les ${String(days)} jours` : `Within ${String(days)} days`]
      : []),
  ];
}
/** A paper that says so, and never that an amount is 0.00. */
function nothingAnyMore(
  template: DocumentTemplateRevision,
  key: RowPapersKey,
  title: string,
): Block[] {
  return [
    ...template.layout.flatMap((block): Block[] =>
      block.kind === 'heading' ? [{ kind: 'heading', text: block.text }] : [],
    ),
    { kind: 'text', text: title },
    ...periodWords(template, key).map((text): Block => ({
      kind: 'text',
      text,
    })),
    {
      kind: 'text',
      text: french(template)
        ? 'Plus rien n’est déclaré sur ce document.'
        : 'Nothing is reported on this paper any more.',
    },
  ];
}
const dayOrWord = (
  { source }: SourceReport,
  columnId: string,
  said: string,
  template: DocumentTemplateRevision,
) =>
  sourceColumn(source, columnId).value.kind === 'date'
    ? dayWords(said, template)
    : said;

/** Which version it is, and of which moment: no part of what is compared. */
function versionWords(
  { format }: PaperLook,
  {
    version,
    made_at: made,
    before_version: before,
    before_made_at: beforeMade,
  }: {
    readonly version: number;
    readonly made_at: Date;
    readonly before_version: number | null;
    readonly before_made_at: Date | null;
  },
): string {
  const said = (at: Date) =>
    new Intl.DateTimeFormat(format.locale, {
      dateStyle: format.dateStyle,
      timeStyle: 'short',
      timeZone: format.timeZone,
    })
      .format(at)
      .normalize('NFC')
      .replaceAll('\u202f', '\u00a0');
  const fr = format.locale === 'fr-CA';
  if (before === null || !beforeMade)
    return fr ? `Fait le ${said(made)}.` : `Made on ${said(made)}.`;
  return fr
    ? `Version ${String(version)}, faite le ${said(made)}. Elle remplace la version ${String(before)} du ${said(beforeMade)}.`
    : `Version ${String(version)}, made on ${said(made)}. It takes the place of version ${String(before)} of ${said(beforeMade)}.`;
}

/** What a paper takes of a file, with the longest line that is printed under it
 * about its version; null: it cannot be printed. */
const shareOf = (look: PaperLook, content: readonly Block[]) => {
  const at = new Date('2026-09-30T23:59:00Z');
  const version = 999_999;
  return rowPaperShare({
    ...look,
    blocks: [
      ...content,
      {
        kind: 'text',
        text: versionWords(look, {
          version,
          made_at: at,
          before_version: version,
          before_made_at: at,
        }),
      },
    ],
  });
};
const tooLong = (
  rows: readonly Pick<RowPaperRow, 'title' | 'lines'>[],
): string => {
  const one = rows.length === 1;
  const most = Math.max(...rows.map(({ lines }) => lines.length));
  return `${one ? 'The paper' : 'The papers'} of ${named(
    rows.map(({ title }) => title),
    40,
  )} ${one ? 'is' : 'are'} longer than one that can be printed, which has at most ${String(DOCUMENT_PDF_PAPER_PAGES)} pages${most ? `; ${one ? 'it has' : 'the longest has'} ${String(most)} lines` : ''}. Divide the figures by fewer columns, choose a shorter period, or shorten a long text on ${one ? 'it' : 'them'}. To go on without ${one ? 'it' : 'them'}, leave ${one ? 'it' : 'them'} out in Customize, under “Which rows count” of this report; a report beside it, with fewer columns, can make ${one ? 'that paper' : 'those papers'}. ${NOTHING_MADE}`;
};

/** The newest papers by name, in files of which each can be drawn. */
function standingOf(
  key: RowPapersKey,
  { papers }: Pick<Standing, 'papers'>,
): RowPapersStanding {
  const sorted = [...papers].sort((a, b) =>
    a.title === b.title ? (a.id < b.id ? -1 : 1) : a.title < b.title ? -1 : 1,
  );
  const parts: RowPapersPart[] = [];
  let ids: string[] = [];
  let filled = 0;
  let first = 1;
  const close = () => {
    if (!ids.length) return;
    parts.push({ first, last: first + ids.length - 1, paperIds: ids });
    first += ids.length;
    ids = [];
    filled = 0;
  };
  for (const { id, share } of sorted) {
    if (ids.length === MOST_PAPERS_IN_A_FILE || filled + share > WHOLE_FILE)
      close();
    ids.push(id);
    filled += share;
  }
  close();
  return { key, count: sorted.length, parts };
}
