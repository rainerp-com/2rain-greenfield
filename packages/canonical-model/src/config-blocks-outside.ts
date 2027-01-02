/** KIND-1: what people outside the company are shown. */
import { asksNothing, type Nature } from './config-contract.js';

const PLAIN = { money: false, stock: false } as const;
const shown = (kind: string): Nature => ({
  ...PLAIN,
  // Somebody outside sees what they could not before.
  givesRight: true,
  changed: { by: [kind] },
  takenOff: { by: [kind] },
});
/**
 * What people outside are shown (`outside-view.ts`, `page-parts.ts`
 * PAGE_PART_READERS: words, records and buttons to other pages). It is a choice
 * and no right: nothing there writes anything, and no act of ours waits for it.
 * An owner opens the pages with a key of their own (`outside-door.ts`); until
 * then, in another stage, or without the asked yes, nothing is shown.
 */
// `outside-seek-sql.ts`: what people search, choose or read it by only narrows
// what they see; nothing there writes.
asksNothing(
  'outsideViews',
  'shows chosen records in chosen stages; nobody can press or write there',
  `viewId entityId audience(kind=customer|everyone relationId) title
    parts(kind=field|linked|lines|picture fieldId relationId
      parts(kind=field|linked fieldId relationId))
    stateIds only(kind=yes fieldId) narrowBy search
    order(fieldId direction=ascending|descending)`,
  shown('declareOutsideView'),
);
asksNothing(
  'outsidePages',
  'shows words, chosen records and ways to other pages; nothing is pressed',
  `pageId address title audience=customer|everyone opensFirst
    parts(kind=page|records|words text pageId viewId as=cards|table)`,
  shown('declareOutsidePage'),
);
