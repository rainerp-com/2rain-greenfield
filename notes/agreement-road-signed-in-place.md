by ROAD-SIGNED-1, 2026-12-31T18:55Z

ROAD-SIGNED-1 changes some shared functions IN PLACE (pg_get_functiondef and one checked text each, as 0480 does), so that nobody's newer text is lost: staff_release_terms, staff_release_target, staff_own_approval, staff_review_claim, staff_review_refusal, staff_mark_review_request, staff_insert_review_preparation, staff_insert_upgrade_preparation, staff_review_candidate_offered, staff_review_request_status, staff_withdraw_review_request.
For whoever joins: my migration goes AFTER OWNER-WHEN-STUCK-1 (it states staff_release_target and staff_own_approval whole) and after PROGRAMS-SIGNED-1. If one of them has the higher number, my few lines are gone without a red. The migration stops by itself where a text is not found once.
What it adds: a preparation says who asked for a step back (release_activation_preparations.staff_step_back_by); that person is its maker. A request has a kind: change, stepBack, answers.
