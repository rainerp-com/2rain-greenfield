-- ROAD-SIGNED-2, THE OPENING: a signed-in person answers a new version of ours. It
-- takes off the two triggers of 0490 and nothing else; the server asks for them itself.
--
-- WHAT OPENS: whoever may change the application is asked, on Customize, about the
-- changes of their company that a new version does not take any more, and sends their
-- answers. Somebody else, or an owner where nobody else can, says yes with a passkey.
-- THE WORST IT COULD DO: two people together leave out a change that the company still
-- wanted. What was saved under it is hidden, and there again after one step back.
-- DECIDED by the desk for the owner on 31 December 2026: with ANSWERS-SIGNED-1,
-- ROAD-SIGNED-1 and ROAD-SIGNED-2 read, accepted and on main, and not before.
DROP TRIGGER upgrade_answers_closed ON platform.customization_upgrades;
DROP TRIGGER upgrade_answers_closed ON platform.release_approvals;
