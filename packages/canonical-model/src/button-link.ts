/**
 * BUTTON-FORMS-1: the one address that opens the form of a company's own button,
 * filled in. A page, a mail or the assistant makes it with `buttonLink`, and the
 * pages read it with `readButtonLink`; nobody writes such an address by hand.
 *
 * A link only fills. It names a button, what it stands on and what to put in the
 * boxes: it holds no step, no yes, no key and no proof, so there is nothing in it
 * that could review or press. Whoever opens it is asked everything a person who
 * pressed the button is asked, and each value is checked as if it was typed
 * (`StepButtonGateway.fill`, and the ticked rows' own form).
 *
 * Nothing here knows an act, a record type or a page.
 */
import {
  buttonPlace,
  buttonStands,
  flatAsks,
  type PopupRevision,
} from './popup-actions.js';
import {
  buttonEntry,
  STEP_CATALOG,
  type StepAsk,
  type StepAskType,
} from './step-catalog.js';

/** SCAN-1: the button a scan starts, as if it was pressed there. */
export const START = 'start';
/** The button whose form a link opens, filled in. */
export const FILL = 'fill';
/** What a value answers stands after this. */
export const ANSWER = 'ask:';
/** The row a button stands beside, and the rows that are ticked. */
export const ROW = 'fillRow';
export const TICKED = 'fillTicked';
/** One opening of a link: put there by the server, never by `buttonLink`. It is
 * no key and no proof. The key of the form is made from the person, the address
 * and this mark, so the browser's Back key finds the same form again, and that
 * says whether it was done; the link itself, opened anew, is another turn. */
export const TURN = 'fillTurn';
/** Longer than this no address is made, and none is read. */
export const BUTTON_LINK_LIMIT = 4_000;

/** What may stand in an address. A new type of ask has to be put here by hand:
 * a password, a key or a token is `false`, whatever it is called. */
const MAY_STAND: Readonly<Record<StepAskType, boolean>> = {
  choice: true,
  // Each one only where the form itself offers it to this person.
  several: true,
  record: true,
  company: true,
  quantity: true,
  amount: true,
  day: true,
  minute: true,
  yesNo: true,
  text: true,
  // A file is never in an address.
  file: false,
  // BANK-LINK-1: a key is typed into its box, and stands nowhere else.
  secret: false,
};
/** Whether the answer to an ask may stand in an address. */
export const mayStandInLink = (ask: {
  readonly type: StepAskType;
  readonly private?: true;
}): boolean => MAY_STAND[ask.type] && !ask.private;

/** Every place a button stands asks here, and nowhere else. */
const secretSaid = (
  asks: readonly Parameters<typeof mayStandInLink>[0][],
  hidden: boolean,
): string | null =>
  asks.every(mayStandInLink) && !hidden
    ? null
    : 'one of the values is secret or hidden, and nothing like that stands in an address.';
/** The question of an engine that a button over ticked rows asks (`ask.<id>`).
 * The button names an operation and no engine, so where several engines have a
 * question of that name each of them must let its answer stand. */
const engineAsks = (operationId: string, askId: string): readonly StepAsk[] => {
  const over = Object.values(STEP_CATALOG).filter(({ ticked }) => ticked);
  const named = over.filter(({ ticked }) => ticked!.named === operationId);
  return (named.length ? named : over).flatMap(({ ticked, button }) =>
    [
      ...(ticked!.asks ?? []),
      ...(typeof button === 'object' ? button.asks : []),
    ].flatMap((ask) => (ask.type !== 'lines' && ask.id === askId ? [ask] : [])),
  );
};
const ENGINE_ASK = 'ask.';
const NOT_ASKED = 'this button asks for no such thing.';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const snake = (value: string) =>
  value.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`);

export interface ButtonLinkFrom {
  /** The page the button stands on, as its own links give it (`/?surface=...`):
   * with the record and the company, where it has them. */
  readonly page: string;
  /** The button, as the release has it. */
  readonly button: PopupRevision;
  /** The row it is pressed beside, where it stands beside rows. */
  readonly row?: string;
  /** The records that are ticked, where it stands over ticked rows. */
  readonly ticked?: readonly string[];
  /** Every field that is kept from the person the link is for, or that nobody
   * may see in an address; empty where there is none. */
  readonly hiddenFieldIds: readonly string[];
}
/**
 * The address, or in words why there is none. A value answers an ask by the
 * ask's own ID (`to`; `lines.0.item` in a group); over ticked rows by the field
 * (`<fieldId>` for all of them, `<recordId>.<fieldId>` for one).
 */
export function buttonLink(
  { page, button, row, ticked, hiddenFieldIds }: ButtonLinkFrom,
  values: Readonly<Record<string, string>>,
): { readonly href: string } | { readonly refused: string } {
  const refused = (why: string) => ({ refused: `No link was made: ${why}` });
  // Our own page and no other place.
  if (!page.startsWith('/?')) return refused('that is no page of this app.');
  if (
    button.status !== 'active' ||
    (button.target.kind === 'engineAction' && !buttonStands(button))
  )
    return refused('this button is not in use any more.');
  const { target } = button;
  const hidden = new Set(hiddenFieldIds);
  /** Why a value may not stand in the address; null where it may. */
  let stands: (name: string) => string | null;
  if (target.kind === 'tickedRows') {
    if (!ticked?.length || !ticked.every((one) => UUID.test(one)))
      return refused('it does not say which rows are ticked.');
    stands = (name) => {
      const [recordId, ...rest] = name.split('.');
      const one = UUID.test(recordId!)
        ? ticked.includes(recordId!)
          ? { fieldId: rest.join('.'), per: 'row' }
          : null
        : { fieldId: name, per: 'press' };
      const ask = target.asks.find(
        ({ fieldId, per }) => fieldId === one?.fieldId && per === one.per,
      );
      if (!ask) return NOT_ASKED;
      const ofEngine = ask.fieldId.startsWith(ENGINE_ASK);
      const asks = ofEngine
        ? engineAsks(target.operationId, ask.fieldId.slice(ENGINE_ASK.length))
        : [];
      return ofEngine && !asks.length
        ? NOT_ASKED
        : secretSaid(asks, hidden.has(ask.fieldId));
    };
  } else if (target.kind === 'engineAction') {
    const entry = buttonEntry(target.action);
    if (!entry || entry.button.window || !entry.button.asks.length)
      return refused('this button has no form.');
    if (
      (buttonPlace(button) === 'row' || typeof entry.button.on === 'object') !==
      (row !== undefined)
    )
      return refused('it does not say which row the button stands beside.');
    const asks = flatAsks(entry.button.asks);
    stands = (name) => {
      const [first, at, inner] = name.split('.');
      const path = at === undefined ? [first!] : [first!, inner ?? ''];
      const found = asks.find(
        (one) =>
          one.path.join('.') === path.join('.') && one.ask.type !== 'lines',
      );
      const input =
        found &&
        (at === undefined || /^\d{1,4}$/u.test(at)) &&
        button.inputs.find(({ binding }) =>
          binding.endsWith(`:ask.${path.map(snake).join('.')}`),
        );
      if (!input || (input.source.kind !== 'userEntry' && input.asked !== true))
        return NOT_ASKED;
      return secretSaid(
        [found.ask as StepAsk],
        input.source.kind === 'recordField' && hidden.has(input.source.fieldId),
      );
    };
  }
  // A Task keeps a state of its own from the moment it opens, and opening it
  // may put an earlier one away: no address may do that.
  else return refused('this button has no form that a link can fill in.');
  for (const [name, value] of Object.entries(values)) {
    const why = value === '' ? null : stands(name);
    if (why) return refused(why);
  }
  const href = addressOf(page, FILL, button.actionId, values, {
    ...(row !== undefined && { [ROW]: row }),
    ...(ticked &&
      target.kind === 'tickedRows' && { [TICKED]: ticked.join(',') }),
  });
  return href.length > BUTTON_LINK_LIMIT
    ? refused(
        'the address would be too long. Give fewer values, or shorter ones, and let the person type the rest.',
      )
    : { href };
}

/** SCAN-1: the address a scan goes to. What it answers is what was scanned. */
export const startLink = (
  page: string,
  actionId: string,
  answers: Readonly<Record<string, string>> = {},
): string => addressOf(page, START, actionId, answers);

function addressOf(
  page: string,
  mark: typeof START | typeof FILL,
  actionId: string,
  values: Readonly<Record<string, string>>,
  more: Readonly<Record<string, string>> = {},
): string {
  const url = plainPage(new URL(page, 'http://surface.local'));
  url.searchParams.set(mark, actionId);
  for (const [name, value] of Object.entries(more))
    url.searchParams.set(name, value);
  for (const [id, value] of Object.entries(values))
    if (value !== '') url.searchParams.set(ANSWER + id, value);
  return url.pathname + url.search;
}
/** The page itself, without a button and what was filled in. */
function plainPage(url: URL): URL {
  const rest = new URL(url);
  for (const name of [...rest.searchParams.keys()])
    if (
      name.startsWith(ANSWER) ||
      [START, FILL, ROW, TICKED, TURN].includes(name)
    )
      rest.searchParams.delete(name);
  return rest;
}

/** What an address opens; null where it names no button. */
export interface ReadButtonLink {
  /** `fill`: the form, filled in. `start`: what a scan starts. */
  readonly mark: typeof START | typeof FILL;
  readonly actionId: string;
  readonly answers: Readonly<Record<string, string>>;
  readonly row: string | null;
  readonly ticked: readonly string[];
  /** It is longer than any we make: nothing of it is filled in. */
  readonly tooLong: boolean;
  /** The page itself, without the button. */
  readonly page: string;
  /** The link itself, without the mark of a turn. */
  readonly address: string;
  /** The turn this opening is; null where the link was only just opened. */
  readonly turn: string | null;
}
export function readButtonLink(url: URL): ReadButtonLink | null {
  const mark = [FILL, START].find((one) => url.searchParams.has(one)) as
    ReadButtonLink['mark'] | undefined;
  if (!mark) return null;
  const rest = plainPage(url);
  const turn = turnOf(url);
  const bare = new URL(url);
  if (bare.searchParams.has(TURN)) bare.searchParams.delete(TURN);
  const address = bare.pathname + bare.search;
  // The mark is ours and takes nothing from what the link may hold.
  const tooLong =
    (url.pathname + url.search).length -
      (turn ? turnedLink('', turn).length : 0) >
    BUTTON_LINK_LIMIT;
  return {
    mark,
    actionId: url.searchParams.get(mark)!,
    answers: tooLong
      ? {}
      : Object.fromEntries(
          [...url.searchParams].flatMap(([name, value]) =>
            name.startsWith(ANSWER) ? [[name.slice(ANSWER.length), value]] : [],
          ),
        ),
    row: url.searchParams.get(ROW),
    ticked: [
      ...new Set(
        (url.searchParams.get(TICKED) ?? '')
          .split(',')
          .filter((one) => UUID.test(one)),
      ),
    ],
    tooLong,
    page: rest.pathname + rest.search,
    address,
    turn,
  };
}
/** The link as one opening of it (`ReadButtonLink.address`). */
/** The turn an address stands for, whatever form it opens. */
export const turnOf = (url: URL): string | null =>
  url.searchParams.getAll(TURN).findLast((one) => UUID.test(one)) ?? null;
export const turnedLink = (address: string, turn: string): string =>
  `${address}&${TURN}=${turn}`;
/** The same link over these of its rows alone, with what it says of them. */
export function linkOverRows(address: string, rows: readonly string[]): string {
  const url = new URL(address, 'http://surface.local');
  url.searchParams.set(TICKED, rows.join(','));
  for (const name of [...url.searchParams.keys()]) {
    const [of] = name.slice(ANSWER.length).split('.');
    if (name.startsWith(ANSWER) && UUID.test(of!) && !rows.includes(of!))
      url.searchParams.delete(name);
  }
  return url.pathname + url.search;
}

/** What a page says of a form that a link opened. */
export interface FilledByLink {
  /** The asks whose value came from the link. */
  readonly filled: readonly string[];
  /** What was left empty, a sentence each. */
  readonly left: readonly string[];
  /** The asks that were left empty. */
  readonly leftAt?: readonly string[];
  /** Over ticked rows: how many of the rows on the form the link ticked. */
  readonly rows?: number;
}
/** One sentence for every reason: a record that is not there and one that this
 * person may not see are told alike. */
export const leftEmpty = (label: string): string =>
  `The link had something for “${label}” that cannot be used here, so it was left empty.`;
export const LINK_NOT_ASKED =
  'The link had something that this form does not ask. It was left out.';
export const LINK_TOO_LONG =
  'This link is too long to be read, so none of its values was filled in.';
export const LINK_NO_FORM =
  'This button asks nothing, so there is nothing for a link to fill in. Go back to the page and press it there.';
/** A value holds nothing that a person would not see: no control signs, none
 * that turn the direction of a text, and none that show nothing. */
export const typeable = (value: string): boolean =>
  !/[^\P{Cc}\n\r\t]/u.test(value) &&
  !/[\p{Default_Ignorable_Code_Point}\u2028\u2029\ufff9-\ufffb]/u.test(value);
