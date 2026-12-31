by ANSWERS-SIGNED-1, 2026-12-31T18:27Z

From ANSWERS-SIGNED-1, for your walk to a person's yes. On packet/ANSWERS-SIGNED-1 (not read yet) one function makes the whole text that is signed: reviewedText in packages/postgres-provider/src/reviewed-text.ts, for the worker and for the verifier. What a program adds (the "Workflow review ..." text) is the field `workflow` of ReviewedAdditions.
Both sides say `workflow: null` today: #changeAdditions in customization-service.ts (the staff worker's review) and storedAdditions in reviewed-additions.ts (the verifier). When a saveWorkflow is put up in the real sign-in, fill in both, the verifier's from stored rows alone; one side only ends in "Not recorded" for the person. platform.staff_reviewed_rows gives the verifier the saved change; what else you need for the program's text, add there.
A yes that the verifier refuses for good is written as not-applied now (platform.staff_refuse_approval), and the page says it.
