/**
 * AI-SEND-1: the ways a message goes out by, in one list. The step `send` of
 * the step catalogue asks this list and knows no way by name; the engine half of
 * a way is registered under its id. A later way adds a line here, and nothing
 * of the plan, the limits or the log changes with it.
 */
export type SendWayId = 'inProgram';
export interface SendWay {
  readonly id: SendWayId;
  readonly label: string;
  /** Who can be reached by it: a person of the company, or a contact that a
   * record names. */
  readonly reaches: 'colleague' | 'contact';
  readonly carries: readonly ('words' | 'paper')[];
  /** Its longest text, in letters. */
  readonly longest: number;
  /** Whether what goes by it leaves the company. */
  readonly leaves: boolean;
}
export const SEND_WAYS: readonly SendWay[] = Object.freeze([
  Object.freeze({
    id: 'inProgram',
    label: 'In the program',
    reaches: 'colleague',
    carries: Object.freeze(['words'] as const),
    longest: 4_000,
    leaves: false,
  }),
]);
/** The first that fits who receives and what is sent. */
export const wayFor = (
  reaches: SendWay['reaches'],
  carries: SendWay['carries'][number],
): SendWay | null =>
  SEND_WAYS.find(
    (way) => way.reaches === reaches && way.carries.includes(carries),
  ) ?? null;
