/**
 * SCAN-1: what a scan starts, where a company said so on a button of its own:
 * first a button of the page the person is on, which takes what was scanned as
 * its answer; else a button on the page of the scanned record. It is an address:
 * going there opens what the button opens, and whatever writes waits there for
 * the one press. Nothing here knows an act, a record type or an engine.
 */
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type {
  PopupRevision,
  ScanStart,
} from '../../../packages/canonical-model/src/popup-actions.js';
import type { StepButtonGateway } from '../../../packages/postgres-provider/src/step-engines.js';

/** The button an address starts, and what it answers beforehand. */
export const START = 'start';
export const ANSWER = 'ask:';
/** A record to be filled in with one more of something on its lines. */
export const COUNT = 'count';
/** What a tag or a QR code says after our own address. */
export const CODE = 'code';

/** A record that a scanned text names, with the way to its page. */
export interface ScanChoice {
  readonly entityId: string;
  readonly recordId: string;
  readonly href: string;
  readonly label: string;
  /** The batch or unit of the record the code named. */
  readonly trackingNumber?: string;
  /** PARTNER-CODES-1: whose code it was found by, "4711 at Acme". */
  readonly said?: string;
}
export interface ScanStarted {
  readonly label: string;
  readonly href: string;
}
/** Of a page only its buttons are looked at here. */
interface PageWithButtons {
  readonly surfaceId: string;
  readonly popupActions?: readonly { readonly revision: PopupRevision }[];
}
export interface ScanStartReads<Page extends PageWithButtons> {
  readonly stepButtons?: Pick<StepButtonGateway, 'scanned' | 'offered'>;
  /** BUTTON-ACTS-2: this app has a sign-in, where some acts go on. Without it
   * the page shows no such button, so no scan starts it. */
  readonly signIn?: boolean;
  /** The record as this person may read it. */
  readonly read: (one: ScanChoice) => Promise<SemanticRecordDto | null>;
  /** The buttons of a Task on a page that this person may press now. */
  readonly tasks: (
    page: Page,
    record: SemanticRecordDto,
  ) => Promise<ReadonlySet<string>>;
  readonly holds: (
    page: Page,
    record: SemanticRecordDto,
    when: NonNullable<Extract<ScanStart, { on: 'record' }>['when']>,
  ) => Promise<boolean>;
}

const withStart = (
  href: string,
  actionId: string,
  answers: Readonly<Record<string, string>> = {},
) => {
  const url = new URL(href, 'http://surface.local');
  url.searchParams.set(START, actionId);
  for (const [id, value] of Object.entries(answers))
    url.searchParams.set(ANSWER + id, value);
  return url.pathname + url.search;
};

/** The buttons of the page somebody is on that take this record. */
export async function startsHere(
  view: RequestRuntimeView,
  { stepButtons }: Pick<ScanStartReads<never>, 'stepButtons'>,
  page: {
    readonly surface: PageWithButtons;
    readonly company: string | null;
    readonly recordId: string;
    readonly href: string;
  },
  one: ScanChoice,
): Promise<readonly ScanStarted[]> {
  if (
    !stepButtons ||
    !page.surface.popupActions?.some(
      ({ revision }) =>
        revision.status === 'active' && revision.scan?.on === 'page',
    )
  )
    return [];
  return (
    await stepButtons.scanned(
      view,
      {
        surfaceId: page.surface.surfaceId,
        company: page.company,
        recordId: page.recordId,
      },
      one,
    )
  ).map(({ actionId, label, answers }) => ({
    label,
    href: withStart(page.href, actionId, answers),
  }));
}

/** The buttons of the scanned record's own page that a scan starts: those with a
 * condition it meets, and only without any of them the one that has none. */
export async function startsOfRecord<Page extends PageWithButtons>(
  view: RequestRuntimeView,
  reads: ScanStartReads<Page>,
  page: Page,
  company: string | null,
  one: ScanChoice,
  where: 'anyPage' | 'link',
): Promise<readonly ScanStarted[]> {
  const buttons = (page.popupActions ?? []).flatMap(({ revision }) =>
    revision.status === 'active' &&
    revision.scan?.on === 'record' &&
    revision.scan.at.includes(where)
      ? [{ revision, when: revision.scan.when }]
      : [],
  );
  if (!buttons.length) return [];
  const record = await reads.read(one);
  if (!record || record.archived) return [];
  const may = new Set([
    ...(await reads.tasks(page, record)),
    ...(
      (await reads.stepButtons?.offered(view, {
        surfaceId: page.surfaceId,
        company,
        recordId: one.recordId,
      })) ?? []
    ).flatMap(({ actionId, onward }) =>
      onward && !reads.signIn ? [] : [actionId],
    ),
  ]);
  const mine = buttons.filter(({ revision }) => may.has(revision.actionId));
  const met = [];
  for (const button of mine)
    if (button.when && (await reads.holds(page, record, button.when)))
      met.push(button);
  return (met.length ? met : mine.filter(({ when }) => !when)).map(
    ({ revision }) => ({
      label: revision.label.text,
      href: withStart(one.href, revision.actionId),
    }),
  );
}

/** The press an address stands for: what a person sends by pressing the button,
 * and never a yes. Null where it names no button. */
export function startOf(url: URL): {
  readonly actionId: string;
  readonly answers: Readonly<Record<string, string>>;
  /** The page itself, without the button. */
  readonly page: string;
} | null {
  const actionId = url.searchParams.get(START);
  if (actionId === null) return null;
  const rest = new URL(url);
  const answers: Record<string, string> = {};
  for (const [name, value] of url.searchParams)
    if (name.startsWith(ANSWER)) {
      answers[name.slice(ANSWER.length)] = value;
      rest.searchParams.delete(name);
    }
  rest.searchParams.delete(START);
  return { actionId, answers, page: rest.pathname + rest.search };
}
