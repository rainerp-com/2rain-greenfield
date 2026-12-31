/** BUTTON-ACTS-2, door 5, and HAND-SCREENS-1: the day of a lot, the yes to an
 * expired one, whether the lots of an item have a day at all, what happens with
 * an expired one, and days from a list, by the company's own buttons. */
import { COMPANY } from '../agent/agent-world.js';
import { buttonStep, placeButtons } from './as-saved.js';
import { base } from './combined-business.js';
import { N, engineHttp, placedButton, pressOnPage } from './engine-press.js';

const ACTS = { date: 'dateLot', allow: 'allowExpiredLot' } as const;

const PLACED = [
  ['item', ACTS.date],
  ['item', ACTS.allow],
  ['item', 'datesForLots'],
  ['legal_entity', 'expiredLotRule'],
  ['legal_entity', 'dateLotsFromList'],
] as const;

/** The buttons, written into a design a test installs. */
export const placeLotButtons = placeButtons(...PLACED);
/** The same as a change the owner saves. */
export const lotButtons = () => ({
  kind: 'changeSet',
  patches: PLACED.map(([type, act]) => buttonStep(type, act).draft(base)),
});

export const itemPage = (item: string) =>
  `/?${new URLSearchParams({ surface: `${N}surface.item_detail`, record: item }).toString()}`;

export const companyPage = (company: string) =>
  `/?${new URLSearchParams({ surface: `${N}surface.legal_entity_detail`, record: company }).toString()}`;

/** Presses one of the two as a person does: filled in, read, and the yes. */
export function lotPress(
  baseUrl: string,
  cookie = 'northstar-demo-actor=manager',
  company: string = COMPANY,
) {
  const http = engineHttp(baseUrl, { cookie });
  return async (
    item: string,
    {
      act,
      ...answers
    }: { readonly act: 'date' | 'allow' } & Readonly<Record<string, string>>,
  ) => {
    const { done } = await pressOnPage(
      (form) => http.post(itemPage(item), form),
      placedButton(ACTS[act], 'item', 'detail'),
      { company, ...answers },
    );
    return { ...done, given: / data-step-done/u.test(done.html) };
  };
}

/** What an owner sets up, and the days of many lots, pressed the same way. */
export function lotSetup(
  baseUrl: string,
  cookie = 'northstar-demo-actor=manager',
  company: string = COMPANY,
) {
  const http = engineHttp(baseUrl, { cookie });
  const ofCompany = companyPage(company);
  const press = async (
    page: string,
    type: 'item' | 'legal_entity',
    act: 'datesForLots' | 'dateLotsFromList' | 'expiredLotRule',
    answers: Readonly<Record<string, string>>,
  ) => {
    const { done } = await pressOnPage(
      (form) => http.post(page, form),
      placedButton(act, type, 'detail'),
      answers,
    );
    return { ...done, given: / data-step-done/u.test(done.html) };
  };
  return {
    turn: (item: string, on: boolean) =>
      press(itemPage(item), 'item', 'datesForLots', {
        company,
        on: on ? 'yes' : 'no',
      }),
    rule: (expired: 'ask' | 'refuse') =>
      press(ofCompany, 'legal_entity', 'expiredLotRule', { expired }),
    list: (rows: string) =>
      press(ofCompany, 'legal_entity', 'dateLotsFromList', { rows }),
  };
}
