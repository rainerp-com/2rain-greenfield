/**
 * CHECK-JOIN-1: what a design can say since the check was begun and nobody has
 * stated. Each place stands here by its own name, with what is missing, so that
 * the check says “not known, because …” of every type it touches and never
 * passes over it. Whoever states one takes its line off.
 */
import { notKnownYet, registerConfigBlock } from './config-contract.js';

const TRANSITIONS = 'stateMachines.transitions';
const POSTING = 'operations.documentPosting';
const CREATE = 'documentGenerations.target:create';
const PLAN = 'surfaces.calendarResourceRows.body.sources';

/** Kinds and answers of a known list, by the place they stand in. */
const PLACES: Readonly<Record<string, string>> = {
  // What a company chooses for one record type.
  askedShort: 'engine: what it keeps of an ask that found nothing in stock',
  erasings: 'how long words and files are kept, and what is gone afterwards',
  otherNames: 'whose rows are other names, and what if two say the same',
  outsideForms: 'what somebody outside fills in, and the record made of it',
  placePlans: 'engine: what a trip and its load have to say before it fits',
  recordTrees: 'which record may stand in which, and how deep',
  rowRules: 'what a rule makes of a row, and its required values',
  // What it chooses for itself.
  amountMatching: 'engine: which difference may be booked without a person',
  noBillYetRules: 'engine: which records or accounts wait for a bill',
  oddRules: 'which rows are called worth a look',
  placedThings: 'which acts, lists and pages of an engine are there',
  readyBefore: 'which lists have to be empty before a press',
  readySets: 'what a ready-made set asks, and what it does then',
  // What a button that makes a record can do as well.
  [`${CREATE}.files`]: 'which files go along, and whether it stops without',
  [`${CREATE}.moreLines`]: 'a second list of lines, with its required values',
  [`${CREATE}.lines.only`]: 'only some lines are copied: what if none is left',
  [`${CREATE}.lines.map.options`]: 'an answer that becomes another one there',
  [`${CREATE}.header.options`]: 'an answer that becomes another one there',
  // Papers.
  'documentTemplateRevisions.layout.words': 'words a person agrees to on it',
  'documentTemplateRevisions.layout.kind=row': 'what stands beside each other',
  'documentTemplateRevisions.layout.kind=company':
    'what the paper takes from the page of the company, and what if it is empty',
  // Documents of stock and of the books.
  [`${POSTING}.effect=transfer`]: 'engine: goods that move between two places',
  [`${POSTING}.custody`]: 'engine: who has it, and how much',
  [`${POSTING}.gathers`]: 'engine: costs that are gathered on one thing',
  [`${POSTING}.handTax`]: 'engine: the tax of an entry that is typed by hand',
  [`${POSTING}.costObject`]: 'engine: what a posting has to name',
  [`${POSTING}.costObjectLink`]: 'engine: what a posting has to name',
  [`${POSTING}.dimensions`]: 'engine: a name on an entry',
  [`${POSTING}.roles.outLocation`]: 'engine: where a unit is while it is out',
  [`${POSTING}.roles.*`]: 'engine: a value of a document nobody has stated',
  [`${POSTING}.options.*`]: 'engine: a choice of a document nobody has stated',
  // Conditions of an action.
  [`${TRANSITIONS}.conditions:bankMatched`]:
    'engine: whether the bank has shown it',
  [`${TRANSITIONS}.conditions:linkedHas`]:
    'whether a record that names the linked one is valid long enough',
  [`${TRANSITIONS}.conditions:planHolds`]:
    'engine: what a place plan checks of the trip',
  [`${TRANSITIONS}.conditions:unchangedFor`]:
    'for how many days something was not changed',
  [`${TRANSITIONS}.conditions:wordsAgreed`]:
    'which words a person has to agree to, and where',
  [`${TRANSITIONS}.conditions:billsPaid.amount`]:
    'which amount of a bill is enough',
  // Pages and lists.
  'firstPages.parts.kind=known': 'a figure of an engine on the first page',
  'firstPages.parts.show': 'how a figure of an engine is shown there',
  'firstPages.parts.source': 'which figure of an engine stands there',
  'outsidePages.parts.kind=form': 'what somebody outside fills in there',
  'outsidePages.parts.kind=basket': 'what somebody outside gathers there',
  'outsidePages.parts.kind=dates': 'the days somebody outside asks for',
  'outsidePages.parts.formId': 'what somebody outside fills in there',
  'outsideViews.basket': 'people outside keep its records in a basket',
  'outsideViews.narrowBy': 'by which boxes people outside may narrow it',
  'outsideViews.order': 'in which order people outside see it',
  'outsideViews.search': 'which texts people outside may search',
  [`${PLAN}.afterRows`]: 'which rows of work have to be done before',
  [`${PLAN}.intoRelationId`]: 'which work goes into which',
  [`${PLAN}.passing`]: 'time that has to pass before the next work',
  [`${PLAN}.stands`]: 'where work stands when it is done',
  [`${PLAN}.also.stands`]: 'where work stands when it is done',
  'surfaces.list.views.file.layout': 'which layout a file of the list has',
  'surfaces.list.views.file.once': 'that a row goes into one file only',
  'surfaces.report.body.engine.explain': 'why a figure of an engine is so',
  'surfaces.report.body.engine.papers': 'which papers stand behind a figure',
  'surfaces.report.body.engine.rows.lines.apart':
    'which lines of an engine stand apart',
  // Workflows and roles.
  'workflows.grants.papers': 'which papers it may write',
  'workflows.trigger:file': 'a file that starts it',
  'workflows.trigger:mail': 'a mail that starts it',
  ...Object.fromEntries(
    ['app', 'appAlone', 'appShared'].map((tick) => [
      `staffRoles.choices=${tick}`,
      'an app holds this role, and no person does',
    ]),
  ),
  ...Object.fromEntries(
    [
      ...['closeMonth', 'holdErasing', 'readBank', 'seeCompany'],
      ...['setWorkCost', 'useBeyond'],
    ].map((tick) => [
      `staffRoles.choices=${tick}`,
      'which acts of an engine this tick opens for a role',
    ]),
  ),
};
for (const [place, because] of Object.entries(PLACES))
  notKnownYet(place, because);

/** Which way a document of stock is written down, and by which cost it goes: the
 * keys that came with each way are named one by one. */
registerConfigBlock({
  block: 'how a document is written down',
  nature: {
    ...{ money: true, stock: true, givesRight: false },
    changed: { none: 'Each engine is changed by changes of its own.' },
    takenOff: { none: 'Each engine is taken off by changes of its own.' },
  },
  // Which of these take a right to see costs is asked in `costsOf`.
  reads: {
    operations: 'documentPosting(costing=actual|movingAverage|quantityOnly)',
  },
  quiet: {
    'which way it is written down': {
      operations: 'documentPosting(bindingVersion=*)',
    },
  },
  states: () => ({}),
});
