/**
 * CURE-1: what is offered first for every fault of `CASES`, in its own words, for
 * each finding of it in turn; null: no fix is known, and the person reads so. An empty
 * list: today's check finds no fault there, or a hint. `notStorable`: no such design
 * can be saved; `refused`: Customize refuses the change that would make it. Nobody
 * gets to either.
 */
export type Expected = 'notStorable' | 'refused' | readonly (string | null)[];
export const EXPECTED: Readonly<Record<string, Expected>> = {
  'live: a button copies what nobody can fill in': 'notStorable',
  'live: a company of one person, and an approval by another': [
    'with: Whoever asks for “Send” may approve it too.',
  ],
  'live: a good answer that nobody can choose any more': 'notStorable',
  'live: a line is asked for while lines are still closed': [
    'with: From today “Hand in” no longer asks for this: it needs at least one line.',
  ],
  'live: a link that is a must, to a type nobody can make': [null],
  'live: a list is read by a query that was taken off': 'notStorable',
  'live: a move waits for a stage that is not there': [
    'with: Permit gets the stage “Stamped” and the action “Make it Stamped”, from Asked.',
  ],
  'live: a move waits for a stage whose action was taken off': [
    'with: Permit gets the action “Give again”, from Asked to Given, for whoever had “Give”.',
  ],
  'live: a must that no form shows': 'notStorable',
  'live: a paper is sent to a customer who may be missing': [null],
  'live: a reason that a button leaves out and nobody can add later': [
    'with: From today “File” no longer asks for this: “Reason” has to be filled in.',
  ],
  'live: a stage nobody can ever reach': [null],
  'live: a step begins where the other record never stands': [
    'with: Boat gets the action “Cast off again”, from Moored to At sea, for whoever had “Cast off”.',
  ],
  'live: a step over a link that may stay empty': [
    'with: “Boat” has to be filled in on every new Trip from now on. Those that are there already may go on without it.',
  ],
  'live: a workflow makes a record of a type that was taken off': [null],
  'live: a workflow waits for the answer to an act that nobody can do': [
    'with: The workflow “ask-to-give” is taken off.',
  ],
  'live: an action also does something that was taken off': [
    'with: Boat gets the action “Cast off again” for whoever had “Cast off”, and “Leave” does that one.',
  ],
  'live: an action taken from everybody who had it': [null],
  'live: an action whose right was taken off': [null],
  'live: an answer on the lines that no form of theirs shows': 'notStorable',
  'live: an end waits for records that never get there': [
    'with: Watch gets the action “Stand down again”, from Standing to Stood, for whoever had “Stand down”.',
  ],
  'live: one check that never passes': [null],
  'live: own code reads a field that was taken off': [null],
  'live: the named approver has no right to approve': [
    'with: The role “Admin”, which may approve it already, approves “Send” instead.',
  ],
  'live: the right to approve was taken off': [
    'with: “Send” needs no approval any more.',
  ],
  'live: two checks that can never both pass': [null],
  'live: two types that each have to be there first': [null, null],
  'open: a check before an action, and its box may stay empty': [
    'first: “Leave” asks for “Crew” itself, and is refused without it.',
  ],
  'open: a company of one person, and an approval by another': [
    'with: Whoever asks for “Send” may approve it too.',
  ],
  'open: a rule that wants a link which nobody can fill in later': [
    'first: “Boat” has to be filled in on every new Trip from now on. Those that are there already may go on without it.',
  ],
  'open: a step over a link that may stay empty, in one set': [
    'with: “Boat” has to be filled in when somebody makes a Trip.',
  ],
  'open: the same step, added to what is live': [
    'first: “Boat” has to be filled in on every new Trip from now on. Those that are there already may go on without it.',
  ],
  'open: two checks that can never both pass': [null],
  'open: two types that each have to be there first': 'refused',
  'reader: a-part-nobody-stated': 'notStorable',
  'reader: acts-on-what-it-cannot-open': [null],
  'reader: always-no-beside-approval': [],
  'reader: answer-that-sticks': [
    'with: Trial and its lines can also be edited while it is Done.',
  ],
  'reader: approval-on-a-shared-record': [
    'with: Whoever asks for “Take” may approve it too.',
  ],
  'reader: approver-in-other-company': [null, null],
  'reader: approver-is-the-only-asker': [
    null,
    null,
    'with: Whoever asks for “Send” may approve it too.',
  ],
  'reader: approver-left': [null],
  'reader: archived-target': [],
  'reader: button-into-a-check': [
    'with: “Adds a validation “The check small does not pass.”” ends from today.',
  ],
  'reader: button-onto-what-it-cannot-make': [null, null],
  'reader: demanded-and-refused': [],
  'reader: link-to-what-it-cannot-open': [null, null, null],
  'reader: links-that-never-agree-again': [],
  'reader: longer-than-the-box': [null, null],
  'reader: must-on-the-linked-record': [],
  'reader: no-other-in-a-locked-stage': [
    'with: Permit and its lines can also be edited while it is Read.',
  ],
  'reader: number-that-sticks': [
    'with: Trial and its lines can also be edited while it is Done.',
  ],
  'reader: photo-after-three': 'refused',
  'reader: photo-no-box-says-so': [],
  'reader: photo-nobody-may-add': [null],
  'reader: reason-hidden-from-who-gives-it': 'refused',
  'reader: step-behind-a-check': [
    'with: “Adds a validation “The check full does not pass.”” ends from today.',
  ],
  'reader: step-needs-a-yes': [
    'with: “Leave” no longer does “Cast off” as well.',
  ],
  'reader: two-lines-of-approvers': [null],
  'reader: when-then-no-star': [
    'with: “Buyer” has to be filled in on every new Quote from now on. Those that are there already may go on without it.',
  ],
  'reader: workflow-makes-without-a-must': [],
  'reader: workflow-needs-a-yes': [
    'with: The workflow “give-it” is taken off.',
  ],
  'reader: workflow-too-early': ['with: The workflow “end-it” is taken off.'],
};
