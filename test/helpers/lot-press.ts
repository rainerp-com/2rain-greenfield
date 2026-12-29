/** BUTTON-ACTS-2, door 5: the day of a lot, and the yes to an expired one, by
 * the company's own buttons on the page of the item. */
import { COMPANY } from '../agent/agent-world.js';
import { buttonStep, placeButtons } from './as-saved.js';
import { base } from './combined-business.js';
import { N, engineHttp, placedButton, pressOnPage } from './engine-press.js';

const ACTS = { date: 'dateLot', allow: 'allowExpiredLot' } as const;

/** Both buttons, written into a design a test installs. */
export const placeLotButtons = placeButtons(
  ['item', ACTS.date],
  ['item', ACTS.allow],
);
/** The same as a change the owner saves. */
export const lotButtons = () => ({
  kind: 'changeSet',
  patches: Object.values(ACTS).map((act) =>
    buttonStep('item', act).draft(base),
  ),
});

export const itemPage = (item: string) =>
  `/?${new URLSearchParams({ surface: `${N}surface.item_detail`, record: item }).toString()}`;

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
