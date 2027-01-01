import { DOCUMENT_RESPONSE_MILLISECONDS } from '../../canonical-model/src/documents.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import type { RowPapersGateway } from './row-papers.js';

export interface DocumentTarget {
  readonly surfaceId: string;
  readonly recordId: string;
  readonly companyId: string | null;
}

export interface DocumentMetadata {
  readonly linkId: string;
  readonly versionId: string;
  readonly fieldId: string | null;
  readonly categoryId: string | null;
  readonly fileName: string;
  readonly contentType: string;
  readonly byteLength: number;
  /** FILE-SEARCH-3: why a search does not look into it, where that was asked
   * for; null: nothing was ever read on this server. */
  readonly notSearched?: string | null;
}

export interface DocumentUpload {
  readonly retryKey: string;
  readonly fieldId: string | null;
  readonly categoryId: string | null;
  readonly fileName: string;
  readonly contentType: string;
}

/** OUTSIDE-1: a picture as people outside would get it, or why there is no such
 * copy; `waits`: none is made yet. */
export type SmallPictureShown =
  | { readonly copy: Buffer }
  | { readonly why: 'waits' | 'kind' | 'broken' | 'large' };

export class DocumentRequestError extends Error {
  readonly code = 'DOCUMENT_REQUEST_REFUSED';
  constructor(
    readonly status: number,
    message: string,
    /** PAPERS-LINKED-1: what a second press has to name to be a yes. */
    readonly ask?: { readonly without: string },
  ) {
    super(message);
  }
}

export interface DocumentDeadline {
  readonly signal: AbortSignal;
  /** Throws on cancellation or expiry, even if the event loop delayed the timer. */
  remainingMilliseconds(): number;
  readonly beginPublicationCommit?: (() => void) | undefined;
}

export function documentDeadline(
  signal = new AbortController().signal,
  now = () => performance.now(),
  beginPublicationCommit?: () => void,
  durationMilliseconds = DOCUMENT_RESPONSE_MILLISECONDS,
): DocumentDeadline {
  const expires = now() + durationMilliseconds;
  return {
    signal,
    beginPublicationCommit,
    remainingMilliseconds() {
      signal.throwIfAborted();
      const remaining = expires - now();
      if (remaining <= 0)
        throw new DocumentRequestError(408, 'The file response expired.');
      return Math.ceil(remaining);
    },
  };
}

export const DOCUMENT_PAGE_SIZE = 50;

/** SCAN-1. */
export interface LabelRequest {
  readonly surfaceId: string;
  readonly companyId: string | null;
  readonly of: readonly LabelledThing[];
  /** Of each of them. */
  readonly copies: number;
  /** Our own address, `https://host`, for a QR code that a phone opens. */
  readonly origin: string;
}
/** A record, or one batch or unit of it by its number. */
export interface LabelledThing {
  readonly recordId: string;
  readonly trackingNumber: string | null;
}
/** One label in use for a type, where this person may print it. */
export interface LabelPaper {
  readonly surfaceId: string;
  readonly templateId: string;
  readonly label: string;
}

export interface StatementSelection {
  readonly surfaceId: string;
  readonly companyId: string;
  readonly partyId: string;
  readonly currency: string;
  readonly templateId: string;
}

export interface StatementReview {
  readonly digest: string;
  readonly day: string;
  readonly company: string;
  readonly customer: string;
  readonly net: string;
  readonly charges: string;
  readonly credit: string;
  readonly overdue: string;
  readonly lineCount: number;
}

export interface StatementEdition {
  readonly id: string;
  readonly edition: number;
  readonly predecessor: string | null;
  readonly date: string;
  readonly currency: string;
  readonly issued: boolean;
}

export interface CustomerStatementGateway {
  history(
    view: RequestRuntimeView,
    company: string,
    partyType: string,
    party: string,
    currency: string | null,
  ): Promise<readonly StatementEdition[]>;
  review(
    view: RequestRuntimeView,
    selection: StatementSelection,
    deadline?: DocumentDeadline,
  ): Promise<StatementReview>;
  preview(
    view: RequestRuntimeView,
    selection: StatementSelection,
    digest: string,
    deadline: DocumentDeadline,
  ): Promise<Buffer>;
  capture(
    view: RequestRuntimeView,
    selection: StatementSelection,
    digest: string,
    occurrence: string,
    predecessor: string | null,
    deadline: DocumentDeadline,
  ): Promise<string>;
  publish(
    view: RequestRuntimeView,
    company: string,
    id: string,
    deadline: DocumentDeadline,
  ): Promise<DocumentMetadata>;
  download(
    view: RequestRuntimeView,
    company: string,
    id: string,
    deliver: (metadata: DocumentMetadata, bytes: Buffer) => void,
    deadline: DocumentDeadline,
  ): Promise<void>;
}

export interface ContactRecordEvent {
  readonly definitionId: string;
  readonly event: string;
  readonly actor: string;
  readonly actorLabel: string | null;
  /** ROLE-SEND-1: the contact it is for, where this person may see the name. */
  readonly recipient?: string | null;
  /** The paper by its name, where this person may send it. */
  readonly paper?: string | null;
  readonly grant: string | null;
  readonly version: string | null;
  readonly at: string;
}
export interface ContactRecordAccess {
  readonly events: readonly ContactRecordEvent[];
  /**
   * HOLD-EDIT-1: plain reasons a customer's decision on a link of this
   * record is refused now (a parts slip waits), for staff.
   */
  readonly notices?: readonly string[];
  readonly commands: readonly {
    definitionId: string;
    /** The link's purpose kind: a sign link's new invitation is a Request signature. */
    kind: 'view' | 'decide' | 'submitFiles' | 'sign';
    canEnroll: boolean;
    grants: readonly {
      id: string;
      recipient: string;
      publication: string;
      version: string;
      /** READ-LINK-90-1: of a readable one, when it was sent and until when it
       * can be answered and read. */
      standing?: string | null;
    }[];
    label: string;
    /** X14 slice 2: a Submit files link is issued without a publication. */
    request?: boolean;
    versions: readonly { id: string; label: string }[];
  }[];
}
/** X14: a Record's signature slots, with each outcome's seal checked. */
export interface RecordSignatureOutcome {
  readonly outcomeId: string;
  readonly kind: 'signed' | 'declined' | 'voided';
  readonly displayName: string;
  readonly occurredAt: string;
  readonly pointerRevision: number;
  readonly receiptSha256: string;
  readonly reason: string | null;
  readonly voids: string | null;
  /** sealed: a seal verified from a configured root; unverifiable: a seal exists but none verified. */
  readonly seal: 'sealed' | 'pending' | 'unverifiable';
  readonly canDownload: boolean;
}
export interface RecordSignatureLine {
  readonly fieldId: string;
  readonly label: string | null;
  readonly definitionId: string;
  readonly status: string;
  readonly pointerRevision: number;
  readonly versionId: string;
  readonly fileName: string;
  readonly changedSince: boolean;
  readonly canVoid: boolean;
  /** S2: the consent revision this line's obligation is under. */
  readonly consentRevision?: number;
  /**
   * S2: the obligation was requested under the live release and fence and a
   * live sign grant for its pointer exists, to the record's contact now.
   */
  readonly invitationLive?: boolean;
  /** CANCELLED-ASKS-1: the record is cancelled: nobody waits for it. */
  readonly cancelled?: true;
  readonly outcomes: readonly RecordSignatureOutcome[];
}
export interface RecordSignatures {
  readonly lines: readonly RecordSignatureLine[];
  readonly roots: readonly string[];
  /**
   * PAPER-NAMES-1: the signature places with a paper, or a signature, that this
   * person may not see. Absent when there is none.
   */
  readonly keptBack?: readonly string[];
}
/**
 * LINK-SET-LATER S2 (note §3.5): shown before a person confirms a set. The
 * count is a disclosure, not a guard: the confirmation is bound to the record
 * revision, and reloading recounts.
 */
export interface LinkSetDisclosure {
  readonly openCustomerLinks: number;
  /** Null when no open customer link would stop working. */
  readonly sentence: string | null;
}
/** FILE-OFF-1: one press: a file is taken off its record, or put back. */
export interface FileTurn {
  readonly linkId: string;
  readonly off: boolean;
  /** Why it is taken off; not kept of a file that is put back. */
  readonly reason: string;
  /** How many such presses the person saw on this file. */
  readonly seen: number;
}
/** A file that was taken off at least once, with every press on it. */
export interface TurnedFile {
  readonly linkId: string;
  readonly versionId: string;
  readonly fileName: string;
  readonly contentType: string;
  readonly off: boolean;
  /** This person may turn it. */
  readonly may: boolean;
  readonly seen: number;
  readonly turns: readonly {
    readonly off: boolean;
    readonly at: string;
    /** Null: not known, or somebody of another company (`elsewhere`). */
    readonly by: string | null;
    readonly elsewhere: boolean;
    readonly reason: string | null;
  }[];
}
export interface FileChanges {
  /** The files on the record that this person added; every one for an owner. */
  readonly mayTakeOff: readonly string[];
  readonly files: readonly TurnedFile[];
  readonly older: boolean;
  /** The company's time zone; UTC for a record of no company. */
  readonly zone: string;
}
export interface DocumentGateway {
  readonly statements?: CustomerStatementGateway;
  /** YEAR-SLIPS-1: the papers a report makes for its rows. */
  readonly rowPapers?: RowPapersGateway;
  signatures?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    rootKids: readonly string[],
  ): Promise<RecordSignatures>;
  signatureBundle?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    outcomeId: string,
    rootKids: readonly string[],
  ): Promise<{ bytes: Buffer; fileName: string }>;
  contactAccess?(
    view: RequestRuntimeView,
    target: DocumentTarget,
  ): Promise<ContactRecordAccess>;
  /** LINK-SET-LATER S2: the open customer links a set would stop. */
  linkSetDisclosure?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    operationId: string,
  ): Promise<LinkSetDisclosure>;
  /** ROLE-SEND-1: whether papers of it are this person's by a tick alone. */
  papersByTick?(
    view: RequestRuntimeView,
    target: DocumentTarget,
  ): Promise<boolean>;
  readonly scannerLabel: string | null;
  generate?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    templateId: string,
    retryKey: string,
    signal: AbortSignal,
    deadline?: DocumentDeadline,
    agreedWithout?: string | null,
  ): Promise<DocumentMetadata>;
  /** SCAN-1: labels of several records, in one PDF that nobody keeps. */
  labels?(
    view: RequestRuntimeView,
    asked: LabelRequest,
    templateId: string,
    signal: AbortSignal,
    deadline?: DocumentDeadline,
  ): Promise<Buffer>;
  /** The labels this person may print of a type; none for who may print none. */
  labelPapers?(
    view: RequestRuntimeView,
    companyId: string | null,
    entityId: string,
  ): Promise<readonly LabelPaper[]>;
  /** Why each of these cannot be printed now, in words, by its place among
   * them; the others can. Nothing is made or kept. */
  labelsLeftOut?(
    view: RequestRuntimeView,
    asked: LabelRequest,
    templateId: string,
  ): Promise<ReadonlyMap<number, string>>;
  previewTemplate?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    templateId: string,
    signal: AbortSignal,
    deadline?: DocumentDeadline,
  ): Promise<Buffer>;
  list(
    view: RequestRuntimeView,
    target: DocumentTarget,
    /** `files`: only what is kept in fields, refused to whoever may not open
     * files, also when a tick opens the papers of the record to them. */
    page?: {
      after: string | null;
      limit: number;
      files?: true;
      /** FILE-SEARCH-3: say of each file why a search does not look into it. */
      searched?: true;
    },
    deadline?: DocumentDeadline,
  ): Promise<readonly DocumentMetadata[]>;
  read(
    view: RequestRuntimeView,
    target: DocumentTarget,
    linkId: string,
    versionId: string,
    deliver: (metadata: DocumentMetadata, bytes: Buffer) => void,
    deadline?: DocumentDeadline,
  ): Promise<void>;
  /** OUTSIDE-1: the small copy that people outside get of this picture by the
   * pages of `company`, for who may open the file itself; `onlyWhether`: none
   * of its bytes. */
  smallPicture?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    company: string,
    linkId: string,
    versionId: string,
    onlyWhether?: boolean,
    deadline?: DocumentDeadline,
  ): Promise<SmallPictureShown>;
  /** FILE-ROOM-1: the small copy of a stored picture that a list shows, for who
   * may open the file itself; made at the first look. */
  listPicture?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    linkId: string,
    versionId: string,
    deadline?: DocumentDeadline,
  ): Promise<SmallPictureShown>;
  /** FILE-ROOM-1: how full the room for files is, in percent, once four fifths
   * of it are used, for who may add files here; else null. */
  roomUsed?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    deadline?: DocumentDeadline,
  ): Promise<number | null>;
  upload(
    view: RequestRuntimeView,
    target: DocumentTarget,
    upload: DocumentUpload,
    receive: (maximumBytes: number) => Promise<Buffer>,
    signal: AbortSignal,
    deadline?: DocumentDeadline,
  ): Promise<DocumentMetadata>;
  /** FILE-OFF-1: whether files are taken off and put back here at all; asked
   * with the list of files, never by a page. */
  takesFilesOff?(view: RequestRuntimeView): Promise<boolean>;
  /** FILE-ROOM-1: whether the newer kinds and larger files are open here. For
   * the words of a page; the door asks again for every file. */
  takesMoreFiles?(view: RequestRuntimeView): Promise<boolean>;
  /** Null while that is closed. */
  fileChanges?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    deadline?: DocumentDeadline,
  ): Promise<FileChanges | null>;
  turnFile?(
    view: RequestRuntimeView,
    target: DocumentTarget,
    turn: FileTurn,
    deadline?: DocumentDeadline,
  ): Promise<void>;
}
