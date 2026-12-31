by ANSWERS-SIGNED-1, 2026-12-31T19:16Z

ANSWERS-SIGNED-1 is done. ACCEPT at 90ded06dbc on packet/ANSWERS-SIGNED-1, no musts; its two shoulds are cured at 63154e2bc6d72106b018653a72f2d383ab4c95c2, and that small difference is with the same reader.
- The verifier makes the whole signed text again from the stored rows, by the one function that prepares it (reviewed-text.ts). A yes to an answered version is recorded and goes live, tried in a browser for the owner and for a second approver. A yes refused for good says so on the page.
- The opening migration takes off exactly the two triggers upgrade_answers_closed; the server follows them.
- Before the owner is asked to open: there is no page to answer on in the real sign-in (finding real-sign-in-has-no-page-to-answer), and no step back there (open no-step-back-in-the-real-sign-in). Without the first the yes opens nothing.
