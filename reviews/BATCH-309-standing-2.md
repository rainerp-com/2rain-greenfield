Verdict: REVISE
f13d3692df06d44b65291cff37dfb68bc78f92ec

Independent Git read of the payment and test repairs since 21ab3b1c800f0a0d499fc4dd083486fdfe01ca80. The company finding is cured. One test requirement remains.

## Must

The list of controls that use dynamic SQL is short by two. The 3,488 entries aimed at migrations exceed the 3,363 classified entries plus 123 named ones. expected-red-live-target.test.ts lines 967–977 check both the list and the sum. Pin sy1-payment-settles-the-bill and sy1-use-the-signed-payment in sorted order. I checked both against the final standing_yes_figure. Each is injected by the 0519 DO block and no later migration replaces it. The separate company control targets a new ordinary function and is in the classified count. The payment balance pin was missing on the previous head too. My earlier search checked the control's text and case, and missed this separate list.

## Checked

The new standing_paper_value uses the pinned table, field or relation column, company column and archive column. It locks the active row in the right tenant, environment, company and type. Missing and ambiguous rows fail. The payment's day, currency and total, both application links, amount used, remaining bill balance and the issued bill values now use that read. The count and the deferred verification share it. The earlier application can no longer point at a different payment. The snapshot reflects the new function and its restriction to the database owner.

The payment fixture moves each of the three rows to another company in turn, changes each link separately and inserts a duplicate bill with its own balance. Every trial rolls back. The billing fixture restores the relinked movement in a finally block. The judge still asks every operation and checks the returned row count. All 10,482 control originals occur once across 888 manifests, the referenced files exist and the 149 entries in the 13 changed manifests have named cases. The 917 database groups match four lists and scripts. The 839 core unit entries are distinct.

## Should

Keep the three payment cases and the duplicate case in the hosted repair run. I ran no tests or controls.

## For the owner

The signed amount and links now have to come from the signing company's own records. In 0519 the internal helper standing_paper_value replaces standing_linked. No new login, role, user permission or table. The pilot still keeps these program powers closed. The rest of the owner's list at 21ab3b1c80 is unchanged.
