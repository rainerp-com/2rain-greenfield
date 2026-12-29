/** What `readMailParts` takes at most; each a bound of its own. */
export interface MailPartLimits {
  readonly messageBytes: number;
  readonly textLength: number;
  readonly files: number;
  readonly fileBytes: number;
  readonly filesBytes: number;
  readonly parts: number;
  readonly levels: number;
}
export const MAIL_PART_LIMITS: MailPartLimits;

/** Why a file of a message was not kept. */
export type MailFileLeftOut =
  'tooLarge' | 'tooMany' | 'inText' | 'kind' | 'check';
export interface MailFilePart {
  /** As the message names it, without a path; empty where it names none. */
  readonly name: string;
  readonly type: string;
  readonly size: number;
  /** In base64; null: left out, and why. */
  readonly bytes: string | null;
  readonly why: MailFileLeftOut | null;
}
export interface MailParts {
  /** The one address it says it is from; null: none, several or no address. */
  readonly from: string | null;
  readonly fromName: string | null;
  readonly subject: string | null;
  readonly text: string;
  /** What the reader has to say about it. */
  readonly notes: readonly (
    'textCut' | 'unclear' | 'deep' | 'severalSenders' | 'headOnly'
  )[];
  readonly files: readonly MailFilePart[];
  /** Files beyond those that are named one by one. */
  readonly moreFiles: number;
  /** IDs of ours it says it answers, the nearest first. */
  readonly answers: readonly string[];
  /** The receiving service reports that a check of the sender failed. */
  readonly checkFailed: boolean;
}
/** `headOnly`: only the head of the message was fetched. */
export function readMailParts(
  bytes: Uint8Array,
  options?: {
    readonly headOnly?: boolean;
    readonly limits?: MailPartLimits;
  },
): MailParts;
/** One piece of text without signs that hide or turn it. */
export function plainText(value: string): string;
/** The words of an HTML text; nothing in it is run, fetched or kept as a tag. */
export function wordsOfHtml(html: string): string;
