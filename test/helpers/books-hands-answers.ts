/**
 * BOOKS-HANDS-1: what the assistant can do of all that a person can press, one
 * answer for each act. The walk (`books-hands-walk.test.ts`) tries them; an act
 * that is new has no answer here and turns it red, until somebody lets the
 * assistant do it or says why not.
 */
import type { StepKind } from '../../packages/canonical-model/src/step-catalog.js';
import type { RegisteredOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { effectKind } from '../../packages/operations-agent/src/catalog.js';

/** What kind of act an operation is, by what the release says of it alone. */
export function actOf(operation: RegisteredOperationDefinition): string {
  if ('documentSend' in operation && operation.documentSend)
    return `send ${operation.documentSend.action}`;
  if ('billAgain' in operation && operation.billAgain) return 'bill again';
  if ('documentEmail' in operation && operation.documentEmail) return 'email';
  if ('openItem' in operation && operation.openItem)
    return operation.openItem.bindingVersion;
  if ('documentPosting' in operation && operation.documentPosting)
    return 'post';
  return effectKind(operation);
}

export type Answer =
  /** It does it with its five tools, by these acts, each tried in the walk. */
  | {
      readonly does: readonly string[];
      /** Not an act on a paper that posts: the test that lets it do this. */
      readonly seenIn?: string;
    }
  /** Kept for a person's own hand; why. */
  | { readonly person: string }
  /** Not yet; the piece of the plan it belongs to. */
  | { readonly cannot: string };

/** The operations of a type that posts, by the kind of act. */
export const OPERATION_ANSWERS: Readonly<Record<string, Answer>> = {
  createRecordEffect: { does: ['createRecordEffect'] },
  updateRecordEffect: { does: ['updateRecordEffect'] },
  archiveRecordEffect: { does: ['archiveRecordEffect'] },
  restoreRecordEffect: { does: ['restoreRecordEffect'] },
  transitionStateEffect: { does: ['transitionStateEffect'] },
  post: { does: ['post'] },
  'openItem.issue/v2': { does: ['openItem.issue/v2'] },
  'openItem.apply/v1': { does: ['openItem.apply/v1'] },
  'openItem.unapply/v1': { does: ['openItem.unapply/v1'] },
  'send sent': { does: ['send sent'] },
  'send notSent': { does: ['send notSent'] },
  'openItem.void/v1': {
    person: 'The page shows which billed lines become due again (MONEY-ASKS-1)',
  },
  'bill again': {
    person: 'The page shows which billed lines become due again (MONEY-ASKS-1)',
  },
  email: { cannot: 'AI-SEND-1' },
};

/** No piece of the plan has it: the assistant presses a company's own button. */
const BUTTON = 'no piece yet: a press of a company’s own button';
const ITS_VIEW = { person: 'It opens something on the person’s own screen' };
const OWNER = { person: 'Only an owner may, by their own hand' };
const CLOCK = { person: 'A person looks after the clocks, one at a time' };
const STATEMENT = {
  person:
    'A person reads what a line of a statement is, and what it is tied to',
};
const SET_UP = {
  person: 'A person sets up the books, and reads what cannot be changed later',
};
const CLOSE = {
  person: 'A person reads what is still open before the books close or open',
};
const RULE = {
  person: 'A person reads what the rule makes, and says yes to that',
};
const APP = {
  person: 'The owner says what an app may do, and takes back what it did',
};
const LIST = {
  person: 'It comes with the rows of a list, which a person reads whole',
};
const CURRENCY = {
  person: 'A person says the rate or the currency, and reads what it does',
};
const MAILBOX = {
  person: 'It is about a mailbox, its secrets, or what left the company by it',
};
const ONLINE = {
  person:
    'It asks a customer for money, or books what came or went back online',
};
const TAX = {
  person: 'A person reads every box of a return, and what is booked',
};
const DOOR = { person: 'It lets rows from outside in, by a key they hold' };
const TRIP = {
  person:
    'A person reads who goes along, in what order and what is booked anew, and says yes to that',
};
const THEIR_ANSWER = { person: 'It is the answer that a person is asked for' };

export const STEP_ANSWERS: Readonly<Record<StepKind, Answer>> = {
  // By the ordinary operations of the records themselves.
  move: { does: ['transitionStateEffect'] },
  moveMade: { does: ['transitionStateEffect'] },
  setField: { does: ['updateRecordEffect'] },
  copyDay: { does: ['updateRecordEffect'] },
  makeRecord: { does: ['createRecordEffect'] },
  addLine: { does: ['createRecordEffect'] },
  issueBill: { does: ['openItem.issue/v2'] },
  settle: {
    does: ['createRecordEffect', 'openItem.issue/v2', 'openItem.apply/v1'],
  },
  payWhole: {
    does: ['createRecordEffect', 'openItem.issue/v2', 'openItem.apply/v1'],
  },
  moveMoney: { does: ['createRecordEffect', 'transitionStateEffect', 'post'] },
  markSent: { does: ['send sent'] },
  takeBackSent: { does: ['send notSent'] },
  return: {
    does: [],
    seenIn: 'test/postgres/returned-unit-assistant.test.ts',
  },
  // By its engine, on a card, as the button does it (SAY-ENTRY-1).
  send: { does: [], seenIn: 'test/postgres/person-tell.test.ts' },
  turnBack: { does: [], seenIn: 'test/postgres/say-entry.test.ts' },
  repeat: { does: [], seenIn: 'test/postgres/say-entry.test.ts' },
  // A person's own.
  approveRequest: THEIR_ANSWER,
  sendBackRequest: THEIR_ANSWER,
  answerAsk: THEIR_ANSWER,
  sayYes: THEIR_ANSWER,
  sayNo: THEIR_ANSWER,
  stopRun: THEIR_ANSWER,
  takeActBack: {
    person: 'A person reads what is taken back and says yes to exactly that',
  },
  tryAgain: THEIR_ANSWER,
  setClock: CLOCK,
  startNow: CLOCK,
  holdClock: CLOCK,
  giveWorkflow: CLOCK,
  giveWorkflowRole: APP,
  answerFailed: CLOCK,
  nameStatementAccount: STATEMENT,
  bringInStatement: STATEMENT,
  takeStatementBack: STATEMENT,
  startFromLines: STATEMENT,
  matchLine: STATEMENT,
  undoMatch: STATEMENT,
  startReconciliation: STATEMENT,
  matchBankLines: STATEMENT,
  postBankLine: STATEMENT,
  completeReconciliation: STATEMENT,
  reopenReconciliation: STATEMENT,
  discardReconciliation: STATEMENT,
  setBooksStart: SET_UP,
  putAccount: SET_UP,
  setUpChart: SET_UP,
  setUpStockBooks: SET_UP,
  chooseAssetAccounts: SET_UP,
  chooseBetweenAccounts: SET_UP,
  chooseWear: SET_UP,
  closeBooks: CLOSE,
  closeYear: CLOSE,
  reopenBooks: CLOSE,
  tieToLine: STATEMENT,
  takeOffLine: STATEMENT,
  makeFromRow: RULE,
  bookByRules: RULE,
  undoMake: RULE,
  sayRight: THEIR_ANSWER,
  answerNoBillYet: THEIR_ANSWER,
  sayNoBillYet: SET_UP,
  sayHolder: { person: 'It says whose card it is, and so who sees its lines' },
  unsayHolder: {
    person: 'It says whose card it is, and so who sees its lines',
  },
  connectApp: APP,
  chooseAppRole: APP,
  newAppKey: APP,
  endAppKeys: APP,
  turnAppOff: APP,
  turnAppOn: APP,
  pauseApp: APP,
  undoAppAct: APP,
  endApp: APP,
  letProgramAct: APP,
  stopPrograms: APP,
  endStandingYes: APP,
  connectRows: DOOR,
  askRowsNow: DOOR,
  renewRowsKey: DOOR,
  endRows: DOOR,
  rowsKeyGone: DOOR,
  answerRow: THEIR_ANSWER,
  forgetChoice: { person: 'It is what they themselves let be remembered' },
  addAiLimit: OWNER,
  setCalendar: OWNER,
  liftAiLimit: OWNER,
  stopBulkJob: OWNER,
  customerAccess: { person: 'It gives somebody access' },
  fitIn: TRIP,
  bookNewTimes: TRIP,
  planDay: TRIP,
  openLabels: ITS_VIEW,
  goTo: ITS_VIEW,
  countLine: ITS_VIEW,
  openCamera: ITS_VIEW,
  // From lists, currencies, tax, the mail and paying online (299 to 301).
  postJournal: LIST,
  openBooks: LIST,
  oldBooks: LIST,
  bringOlderPapersIn: LIST,
  putAccounts: LIST,
  nameAccount: { person: 'It says where papers and rules book from then on' },
  setUpCurrencies: CURRENCY,
  sayCurrency: CURRENCY,
  typeRate: CURRENCY,
  sayAccountCurrency: CURRENCY,
  changeMoney: CURRENCY,
  takeChangedMoneyBack: CURRENCY,
  workOutOpenAmounts: CURRENCY,
  fileTaxReturn: TAX,
  undoTaxReturn: TAX,
  connectMailbox: MAILBOX,
  connectOutlook: MAILBOX,
  signInMailbox: MAILBOX,
  renewMailbox: MAILBOX,
  wordMailbox: MAILBOX,
  testMailbox: MAILBOX,
  seeSender: MAILBOX,
  takeOverMailbox: MAILBOX,
  endMailbox: MAILBOX,
  readMailbox: MAILBOX,
  readersOfMailbox: MAILBOX,
  keepMailbox: MAILBOX,
  emptyMailbox: MAILBOX,
  blankMail: MAILBOX,
  mailWent: MAILBOX,
  mailDidNotGo: MAILBOX,
  takeBackMail: MAILBOX,
  stopAddress: MAILBOX,
  allowAddress: MAILBOX,
  payOnline: ONLINE,
  endPayLink: ONLINE,
  bookPayment: ONLINE,
  bookPayments: ONLINE,
  takeBackPayment: ONLINE,
  bringPayout: ONLINE,
  startAtMailbox: CLOCK,
  // Not yet, and whose it is.
  writeOff: { cannot: 'TAX-ENDS-1' },
  carryIn: { cannot: 'BOOKS-IN-1' },
  draftNoBillYet: { cannot: BUTTON },
  ledgerFile: { cannot: 'BOOKS-ASK-1' },
  makeBillThere: { cannot: 'TOGETHER-1' },
  nameOwnCompany: { cannot: 'TOGETHER-1' },
  postBetweenCompanies: { cannot: 'TOGETHER-1' },
  reverseBetweenCompanies: { cannot: 'TOGETHER-1' },
  prepareDue: { cannot: 'BOOKS-RUN-1' },
  emailPaper: { cannot: 'AI-SEND-1' },
  sendReminder: { cannot: 'AI-SEND-1' },
  handOver: { cannot: BUTTON },
  copyRecord: { cannot: BUTTON },
  holdStock: { cannot: BUTTON },
  holdTraced: { cannot: BUTTON },
  releaseStock: { cannot: BUTTON },
  keepExpected: { cannot: BUTTON },
  takeSpare: { cannot: BUTTON },
  takeOver: { cannot: BUTTON },
  makeSlip: { cannot: BUTTON },
  billLines: { cannot: BUTTON },
  billTime: { cannot: BUTTON },
  endLost: { cannot: BUTTON },
  collect: { cannot: BUTTON },
  moveBooked: { cannot: BUTTON },
  takeBack: { cannot: BUTTON },
  takeStock: { cannot: BUTTON },
  clockIn: { cannot: BUTTON },
  clockOut: { cannot: BUTTON },
  clockInNamed: { cannot: BUTTON },
  orderItems: { cannot: BUTTON },
  draftNeeds: { cannot: BUTTON },
  moveLine: { cannot: BUTTON },
  correctTime: { cannot: BUTTON },
  removeTime: { cannot: BUTTON },
  fillInTime: { cannot: BUTTON },
  putBreakBack: { cannot: BUTTON },
  approveHours: { cannot: BUTTON },
  takeHoursBack: { cannot: BUTTON },
  changeLink: { cannot: BUTTON },
  fillLines: { cannot: BUTTON },
  dateLot: { cannot: BUTTON },
  allowExpiredLot: { cannot: BUTTON },
  datesForLots: OWNER,
  expiredLotRule: OWNER,
  dateLotsFromList: { cannot: BUTTON },
  takesFromStock: OWNER,
  useBeyond: { cannot: BUTTON },
  settleBeyond: { cannot: BUTTON },
  sayWorkCost: { cannot: BUTTON },
  mergeDuplicate: { cannot: BUTTON },
  giveNumbers: { cannot: BUTTON },
  moveToCompany: { cannot: BUTTON },
  takeMoveBack: { cannot: BUTTON },
  addCode: { cannot: BUTTON },
  makeCode: { cannot: BUTTON },
  takeOffCode: { cannot: BUTTON },
  moveCode: { cannot: BUTTON },
  moveGoods: { cannot: BUTTON },
  chooseCosts: { cannot: BUTTON },
  costsWait: { cannot: BUTTON },
  costsBack: { cannot: BUTTON },
  becomeEquipment: { cannot: BUTTON },
  backToStock: { cannot: BUTTON },
  addStock: { cannot: BUTTON },
  takeOffStock: { cannot: BUTTON },
  depositReceipts: { cannot: BUTTON },
  voidDeposit: { cannot: BUTTON },
  putAssetInService: { cannot: BUTTON },
  depreciateAssets: { cannot: BUTTON },
  disposeOfAsset: { cannot: BUTTON },
  recognizeOverTime: { cannot: BUTTON },
  reverseRecognized: { cannot: BUTTON },
};
