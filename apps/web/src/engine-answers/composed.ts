import type { BulkCompanyJob } from '../../../../packages/postgres-provider/src/bulk-jobs.js';
import type { ReadyBeforeGateway } from '../../../../packages/runtime/src/ready-before-press.js';
import type { BilledBeyondPage } from '../../../../packages/canonical-model/src/billed-beyond.js';
import type { CreditsWaiting } from '../../../../packages/canonical-model/src/credits-waiting.js';
import type { ChargeSourceValues } from '../../../../packages/canonical-model/src/record-members.js';
import type { ChargesSoFar } from '../../../../packages/canonical-model/src/billing-running-charge.js';
import type { HasNowPanel } from '../../../../packages/canonical-model/src/has-now-words.js';
import type { KindShortPanel } from '../../../../packages/canonical-model/src/kind-short-words.js';
import type { TaxReasons } from '../../../../packages/canonical-model/src/tax-answer-words.js';
import type { LimitNames } from '../../../../packages/operations-agent/src/limit-words.js';
import type { AiLimit } from '../../../../packages/operations-agent/src/run-rights.js';
import type { LinkChangeGateway } from '../../../../packages/postgres-provider/src/link-change-gateway.js';
import type { RecordTreeLevels } from '../../../../packages/postgres-provider/src/record-tree-level.js';
import type { EngineRecordAt } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import type { RecordStaysGateway } from '../../../../packages/postgres-provider/src/record-tree-stays-read.js';
import type { PriceOfTimeGateway } from './price-of-time.js';
import type { RecordCodesGateway } from '../../../../packages/runtime/src/record-codes.js';
import type { RecordFileImportGateway } from '../../../../packages/runtime/src/record-file-import.js';
import type { RequestRuntimeView } from '../../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../../../packages/runtime/src/semantic-operation-gateway.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../../../packages/runtime/src/semantic-query-gateway.js';
import type { StockNumberTrace } from '../../../../packages/postgres-provider/src/stock-number-trace.js';
import type { StockTrackingScreens } from '../../../../packages/postgres-provider/src/stock-tracking-screens.js';
import type { UnbilledLinesGateway } from '../bill-stage-words.js';
import type { BookedStockGateway } from '../booked-stock.js';
import type { DailyStockGateway } from '../daily-stock.js';
import type { DuePageGateway } from '../due-again.js';
import type { JournalReversalsGateway } from '../journal-reversal.js';
import type {
  LineStockPositionGateway,
  SlipStockPositionGateway,
} from '../line-position.js';
import type { OrderedForGateway } from '../ordered-for.js';
import type { PressToldGateway } from '../press-told.js';
import type { RecordChangesGateway } from '../record-changes.js';
import type {
  LinkedFiguresGateway,
  RaisedFromGateway,
  RecordInvoicedGateway,
} from '../record-invoiced.js';
import type { RecordOrderedGateway } from '../record-ordered.js';
import type { DraftProof } from '../tax-settings.js';
import type { ItemVoidsGateway } from '../void-asks.js';

type OneRecord = { readonly entityId: string; readonly recordId: string };

/** The reads an engine's answer about one record may go through. A page is not
 * among them: what only a page knows it hands over itself (`at.page`). */
interface EngineReads {
  readonly operationGateway: SemanticOperationGateway;
  readonly queryGateway: SemanticQueryGateway;
  readonly recordInvoiced: RecordInvoicedGateway;
  readonly recordOrdered: RecordOrderedGateway;
  readonly raisedFrom: RaisedFromGateway;
  readonly unbilledLines: UnbilledLinesGateway;
  readonly orderedFor: OrderedForGateway;
  readonly lineStockPosition: LineStockPositionGateway;
  readonly slipStockPosition: SlipStockPositionGateway;
  readonly journalReversals: JournalReversalsGateway;
  readonly itemVoids: ItemVoidsGateway;
  /** The saved values of a line and of the one it was received on. */
  readonly chargeSources: (
    view: RequestRuntimeView,
    company: string,
    header: SemanticRecordDto,
    line: SemanticRecordDto,
    visibleLines: readonly SemanticRecordDto[],
  ) => Promise<ChargeSourceValues | null>;
  readonly stockTracking: Pick<StockTrackingScreens, 'itemNote' | 'numbered'>;
  /** LOT-SERIAL-2: every movement of one number; what is kept and on hold. */
  readonly stockNumbers: {
    readonly trace?: (
      view: RequestRuntimeView,
      asked: {
        readonly number: string;
        readonly itemId: string | null;
        readonly companies: readonly string[];
      },
    ) => Promise<StockNumberTrace>;
    readonly heldFor?: (
      view: RequestRuntimeView,
      company: string,
      entityId: string,
      recordIds: readonly string[],
    ) => Promise<ReadonlyMap<string, { readonly long: string }>>;
  };
  readonly dailyStock: Pick<
    DailyStockGateway,
    'byLot' | 'page' | 'sheet' | 'shown'
  >;
  readonly dueAgain: DuePageGateway;
  readonly recordChanges: RecordChangesGateway;
  readonly recordStays: RecordStaysGateway;
  readonly recordTrees: RecordTreeLevels;
  readonly linkChanges: Pick<LinkChangeGateway, 'may'>;
  readonly recordCodes: Pick<RecordCodesGateway, 'codesOf'>;
  readonly fileImport: RecordFileImportGateway;
  readonly linkedFigures: LinkedFiguresGateway;
  readonly bookedStock: BookedStockGateway;
  readonly pressTold: PressToldGateway;
  readonly readyBefore: ReadyBeforeGateway;
  readonly chargesSoFar: {
    quoteFor(view: RequestRuntimeView, entityId: string): string | null;
    read(
      view: RequestRuntimeView,
      input: {
        readonly quoteQueryId: string;
        readonly records: readonly {
          readonly recordId: string;
          readonly revision: number;
        }[];
        readonly company: string | null;
      },
    ): Promise<ChargesSoFar>;
  };
  readonly priceOfTime: PriceOfTimeGateway;
  readonly taxReasons: (
    view: RequestRuntimeView,
    record: OneRecord,
    readId: string,
  ) => Promise<TaxReasons | null>;
  readonly draftProofs: (
    view: RequestRuntimeView,
    record: OneRecord,
    readId: string,
  ) => Promise<readonly DraftProof[]>;
  readonly kindShort: (
    view: RequestRuntimeView,
    company: string,
    of: { readonly entityId: string; readonly recordId?: string },
  ) => Promise<KindShortPanel | null>;
  readonly creditsWaiting: (
    view: RequestRuntimeView,
    company: string,
    record: SemanticRecordDto,
    told: boolean,
  ) => Promise<CreditsWaiting | 'withheld' | null>;
  readonly billedBeyond: (
    view: RequestRuntimeView,
    company: string,
    record: OneRecord,
  ) => Promise<BilledBeyondPage | 'withheld' | null>;
  /** The limits of one company's AI, for who is in that company. */
  readonly aiLimits: (
    view: RequestRuntimeView,
    company: string,
  ) => Promise<readonly AiLimit[]>;
  /** How the design calls what those limits name. */
  readonly aiLimitNames: (view: RequestRuntimeView) => Promise<LimitNames>;
  /** BULK-1: the changes to many records that run, for an owner alone. */
  readonly companyJobs: (
    view: RequestRuntimeView,
    company: string,
  ) => Promise<readonly BulkCompanyJob[]>;
  readonly whoHas: (
    view: RequestRuntimeView,
    company: string,
    record: OneRecord,
  ) => Promise<HasNowPanel | null>;
}

/** The reads this process composed (`composition-root.ts`), for the engine
 * that owns one of them. */
export const composed = ({ engines }: EngineRecordAt) =>
  engines as Partial<EngineReads>;
