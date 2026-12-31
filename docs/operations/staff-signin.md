# Run the staff sign-in pilot

Use one installed tenant/environment with a verified serving release and the current migrations.
Use a dedicated pilot database. The first committed identity-mode claim fixes the mode for every environment in that database.
The pilot serves the ERP and identity service as two HTTPS processes. Both can run on one host.
Set these deployment values for the installer and both processes.

| Setting | Value |
| --- | --- |
| `STAFF_TENANT_ID`, `STAFF_ENVIRONMENT_ID` | IDs of the installed environment |
| `STAFF_ERP_ORIGIN`, `STAFF_IDENTITY_ORIGIN` | Fixed HTTPS origins with distinct hostnames, including a non-default port when used |
| `STAFF_RP_ID` | The registrable parent of the identity host that the owner intends to keep. Use `localhost` for the local identity test. Changing the RP ID requires enrolling new keys. |

Run the installer separately with `STAFF_INSTALLER_DATABASE_URL` for the installation role.
Set `STAFF_OWNER_NAME`, `STAFF_VERIFIED_RECOVERY_CONTACT` and `STAFF_INVITATION_FILE` to a new
file in an owner-only directory. Run `corepack pnpm --filter @north-star/api staff bootstrap`.
Give the short-lived link in that file to the verified owner in person. Remove it after delivery.
Bootstrap creates the owner and member policy roles. Provision business permissions and
company scope on those roles using the existing policy grants before serving business records.

Provide each process its own `STAFF_TLS_CERT_FILE` and `STAFF_TLS_KEY_FILE` for its hostname.
Configure PostgreSQL client authentication separately for each service login. Give the ERP
process `STAFF_RUNTIME_DATABASE_URL` as `north_star_runtime` and `STAFF_APPROVAL_DATABASE_URL` as
`north_star_approval_issuer` (without it, no invoice, stock, journal or booking can be confirmed),
and no other login. When the identity host uses a
private CA, set the ERP’s `STAFF_IDENTITY_CA_FILE` to the trusted CA certificate. Give the identity
process only `STAFF_IDENTITY_DATABASE_URL` as `north_star_identity`.
For each service, set `STAFF_RATE_KEY_FILE` to a protected file of at least 32 random bytes.
Use a stable key shared by replicas of the same service.
**Run more than one ERP replica only behind sticky routing** (OWNER-JOURNEYS-4): route every
request carrying a given `__Host-erp-session` cookie to the same replica. A Task's steps and a
confirmation page are held in the memory of the process that issued them (it signs confirmation
pages with a key it makes at start, and keeps Task steps in a process map); on another replica the
confirm is refused and a Task step says "Task unavailable". **Sticky routing does not cover a
restart, a deploy or a crash**: with one process too, every confirmation page and Task open at that
moment fails once and must be started again. This is a product defect, filed (a shared
confirmation key and stored Task steps). The owner click-through journeys run on one server
process: two in-process instances behind a sticky test balancer (`sticky` in
`test/helpers/staff-browser-fixture.ts`), the owner's session pinned to one; the other serves none
of the clicked requests.
Use separate service accounts and restrict access to each process’s files and database login.
`STAFF_ERP_DRAFTING` sets what the ERP's drafting screens send to the staff worker for review: `on` (the default) sends every change; `no-storage` sends staff roles and other changes without storage, and does not offer a change that adds storage for review: the screen says so in place of "Send for review", and a press from an older page reads the same sentence; `off` leaves the drafting screens out. Storage a review prepared and that was then refused stays in its table; since STORAGE-RETIRE-1 it no longer blocks later storage changes (the storage checker accounts for it, and the same field proposed again reuses it), and since FIELD-ID-CHOICE-1 a later field with the same label and another type gets its own numbered ID instead of being refused. `no-storage` does not cover two ways into that state: a platform upgrade whose storage was staged and whose verification then failed (or whose worker was killed before it recorded the decision) leaves its columns until the same release is staged again, which the worker retries by itself; and with `on`, an author who presses Withdraw while the worker prepares the review leaves the column that preparation staged. Every storage step of a review is the staff worker's: while no worker runs, no review is prepared, a lapsed or withdrawn review keeps its staged storage (and so keeps a revised change of the same field waiting) until a worker pass releases it, and an approved review whose go-live failed for good keeps the company's other storage reviews waiting until a worker pass settles it. A failed platform upgrade stops blocking other storage reviews once its approval has ended; its own storage is closed only when another change has gone live, because until then it can be approved again. That works only while its storage was not finished: a failure after the last storage step leaves storage only the approval that finished it can make live, so a second approval is refused and says so (send another change; once that is live, the upgrade is closed, and starting the new version prepares it again). A worker pass settles such a go-live by itself (its approval expired, its fence moved, its attempt ended or was given up, and nothing was switched): its staged storage is retired and never goes live; what it stored stays and stops nobody while no live design names those columns, and an index that is not unique (a date-time field's, a report's, a search's) stops nobody on any column; a design that gives such a field other rules (other options, no uniqueness) is refused and needs another label. Only a go-live that wrote default values into records, or put a rule (a uniqueness, a choice list) on a field that is live in any company, is named in the refusal of every later storage change and still needs an operator. The drafting screen tells the owner for seven days that such a change was closed and why, even after something else went live, and its author's own request line says it did not go live; the same change is not reviewed twice, so it is drafted again with a difference, or after the application changed. A busy storage lock, or a table somebody holds for more than five seconds, is retried on the next pass and never spends one of a review's three attempts. One company's undecided review refuses no other company's change.

`STAFF_WORKER_HOUSEKEEPING` names the housekeeping the staff worker does without a press, for its own company realm only, as a list with commas. Unset or empty (the default) it does none and opens no connection for it. Each job names the owner's ruling that opened it, as the date and the number of the answer: `reversals@2026-12-23/9`, `bookings@2026-12-23/8`, `discussionNotices@2026-12-23/8`. A job without its ruling is refused (`STAFF_HOUSEKEEPING_REFUSED`) and does not start; go-live and the other jobs run on. An unknown or repeated name stops the worker at start. The worker writes `STAFF_HOUSEKEEPING_OPEN` with the open jobs and their rulings at start, and Customize, Go-live settings shows the same: a job reads as on only if it ran in the last ten minutes. Before opening `reversals`, run `corepack pnpm --filter @north-star/api staff housekeeping` with the worker's settings: it only reads, and prints how many reversals are overdue, since when and their total, and how many bookings wait. All overdue reversals are posted at the first pass, each dated its own day.

`reversals`: a journal that a person posted with a reverse-on date gets its exact opposite on that day, once. This posts to the books. A reversal the books refuse stays on Today, on the company's page and on the journal, with when it was tried, why not and what to do, for everyone who may post journals, until it is posted. `discussionNotices`: mentions and replies reach the person's inbox (no page shows an inbox yet). `bookings`: a hold past its deadline is cancelled; a booking past its end is finished, or becomes a no-show when the unit was never handed over. The first pass after each start only counts and writes `STAFF_HOUSEKEEPING_BOOKINGS_WAITING` with the number; if any wait, none is ended until `bookingBacklog` is named as well (it takes no ruling) and the worker is started again. Keep both named from then on, or a restart that finds one due stops again. Each job runs at most once a minute on the `north_star_workflow_worker` login (`STAFF_WORKFLOW_WORKER_DATABASE_URL`, else derived), beside the go-live work and never in its way; one that fails is written as `STAFF_HOUSEKEEPING_FAILED` with its name and tried again.

Without `reversals` nothing reverses a journal by itself: the books then cannot be closed through that day, the refusal names the journals, and a person who may post journals opens each one, reads the exact opposite under "Review the reversal" and confirms it, once. An older version of the worker ignores this setting without a word, so after going back a version reversals wait for a person again.

`STAFF_ERP_CUSTOMIZE` serves the whole Customize page to a signed-in person who may change the application: `off` (the default) leaves it out, `on` serves it at `/?customize` and needs `STAFF_ERP_DRAFTING` not to be `off`. Any other value stops the start. The page offers only the kinds of change that are open for review, saves each one under that person's name and sends it to the same review as the Builder's own forms. It cannot approve, activate, recover or roll back.

`STAFF_ERP_ASSISTANT` offers "Describe a new record with lines" on the signed-in Builder: `off` (the default) leaves it out and sends nothing to a model provider; `on` needs `ANTHROPIC_API_KEY`, or `NORTH_STAR_AGENT_KEY_FILE` naming the key file, and the ERP refuses to start without one. With `STAFF_ERP_DRAFTING=off` there is no Builder, so the assistant is left out and no key is asked for. The provider receives the sentence the person wrote, the form's rules and the names of the record types that person may link to, never a record. The answer only fills in the form. Each request is at most three model calls of up to 60 seconds each, never sent again by the client library, one call at a time per process. `changes` is `on` and adds "Describe a change" to the Customize page, so it needs `STAFF_ERP_CUSTOMIZE=on`: the provider receives what the person typed and the names of the record types they may read, with their moves and stages, never a record; the answer is saved as a draft that only the person can send for review.

**Counts, scrap and damage in the books.** In a company that keeps its stock in the books they are refused in words, by the page and by the database, until the installer opens them: `staff open-kinds --ruling "<whose yes, where it is written, and when>" stockDifferences`, with the realm settings and `STAFF_INSTALLER_DATABASE_URL` like every other part. `staff close-kinds` closes them again at once; what was booked stays booked. There is no setting for it. Companies without stock in their books are not touched by either.

**Opening stock in the books.** What a business already had on the shelf when its books start comes in with a stock count of the type "Opening inventory", at a cost a person states, against opening balances. It is closed until the installer opens it the same way, under the name `openingStock`; until then such a count is an ordinary one.

`STAFF_ERP_CHAT` puts the assistant's panel on the signed-in pages: `off` (the default) leaves it out; `on` needs the same key. It reads and searches as the person who asks, changes nothing before that person presses Yes, and forgets the conversation when they sign out. What people write there **and the records it reads for them, with the words it finds in their files,** go to the AI provider, so switch it on only for a company that agreed to that in writing.

**The monthly limit.** Neither setting is enough by itself: until the installer sets a limit for the company, no call is made and the page says so. Run `corepack pnpm --filter @north-star/api staff assistant-limit` with the realm settings, `STAFF_INSTALLER_DATABASE_URL`, `STAFF_ASSISTANT_LIMIT_RULING` (who decided, and when) and, for another figure than 50 US dollars, `STAFF_ASSISTANT_MONTHLY_LIMIT_USD`. `0` closes the assistant again at once. Each call is counted in the database before it is made, at the most it can cost, and corrected to what it did cost. A call whose answer was lost, or that somebody stopped, keeps counting in full. A month is a UTC month. Prices are the list prices this version knows; with a `NORTH_STAR_CUSTOMIZE_MODEL` it has no price for, the ERP refuses to start.

**Opening the chat.** The setting and a limit are not enough: records leave through the chat, so the installer opens it for the one company that agreed in writing. Run `corepack pnpm --filter @north-star/api staff assistant-chat` with the realm settings, `STAFF_INSTALLER_DATABASE_URL`, `STAFF_ASSISTANT_CHAT=open`, `STAFF_ASSISTANT_CHAT_RULING`, `STAFF_ASSISTANT_CHAT_AGREED_ON` (the day of the agreement, `2026-12-31`) and `STAFF_ASSISTANT_CHAT_AGREED_BY_ROLE` (a role, such as managing director, never a name). `STAFF_ASSISTANT_CHAT=closed` with a ruling closes it at once. It is stored with the company, and the database refuses a chat call without it, so settings copied to another company open nothing there. Only people who may change the application (the Customize right) see the chat.

**Before going back to an older version** set `STAFF_ERP_ASSISTANT` to `off`: older versions call the provider without counting and give the key to every service. At start the ERP prints the address its words go to (`STAFF_ASSISTANT_PROVIDER`); `ANTHROPIC_BASE_URL` changes it.

**The key.** `staff services` gives the provider's settings (`ANTHROPIC_*`, `OPENAI_*`, any `*_API_KEY`, `NORTH_STAR_AGENT_KEY_FILE`) to the ERP only, and every staff process drops them from its environment at start. As with the database logins, processes of one operating-system account can still read each other's starting environment: run the ERP under its own account and give it `NORTH_STAR_AGENT_KEY_FILE`, a file only that account can read.

Run `corepack pnpm --filter @north-star/api staff identity` and
`corepack pnpm --filter @north-star/api staff erp` in separate processes. Each binds to
loopback by default. Set `STAFF_BIND_ADDRESS` when binding directly to a pilot interface.
Browser and ERP backchannel clients must trust the identity certificate. For direct connections the attempt limit uses
the TCP peer. Behind an ingress, set `STAFF_TRUSTED_INGRESS_ADDRESSES` to its comma-separated
IP addresses and configure it to overwrite `X-Real-IP` with one verified client address on every
request. A missing or invalid address from a listed ingress refuses the attempt.
Keep bodies, query strings, fragments, cookies and enrollment links out of diagnostics.

**Time-zone data.** Every staff process (each mode of `staff`, and the services it supervises)
first checks the time-zone data it will convert typed times with, and the database's, before it
serves or writes anything. The `corepack pnpm … staff` script points Node at the repository's
`zone-data/icu` by itself; nothing needs to be set. Node reads that setting
(`ICU_TIMEZONE_FILES_DIR`) only when it starts, so a process started some other way (a service
unit calling `node` directly) sets `ICU_TIMEZONE_FILES_DIR` to the absolute path of
`zone-data/icu` in its environment; a value already set is kept and checked, never replaced.
When either side is older than the recorded rules, the process stops with one sentence that names
the zone, the two offsets and the fix, and stores nothing. For Node: start through the script, or
set the variable to the path the sentence gives. For PostgreSQL (its zone data must be IANA 2026c
or newer): back up the database, then run a new container from the pinned image on the same data
volume, which keeps the data (16.14 to 16.15 is a minor update in place); `zone-data/README.md`
has the steps. A PostgreSQL installed on the host (not in a container) is fixed by updating the
OS `tzdata` package and restarting PostgreSQL. A sentence that says the rules *differ* (rather than *out of date*) means the
server is newer than this version expects: follow "When a government changes a zone" in that
README.

The owner opens the invitation, chooses **Create a passkey**, follows **Sign in to the ERP**,
chooses **Continue to staff sign-in**, and confirms the passkey again. **Manage sign-in** offers spare keys, lost-key revocation and
sign-out everywhere. **Manage staff** lets the owner invite, deactivate and recover a member.
For attended recovery, check the person and notify them and the owner via their established
channels. Record the reason and delivery reference. The replacement keeps the same principal.
For sole-owner recovery, the installer verifies the saved contact, supplies the same contact,
`STAFF_OWNER_PRINCIPAL`, `STAFF_RECOVERY_REASON` and a new invitation file, then runs
`corepack pnpm --filter @north-star/api staff recover-owner`.

## Confirmation pages, Tasks, restarts and more than one ERP server

**Confirmation pages** (Archive, Issue, Receive stock, a payment review and the like) are bound to
the ERP process that drew it while `STAFF_CONFIRMATION_GRANTS` is unset, which is the default and
stays the default. Turn it on in exactly two deploys, never one:

1. Deploy this version to every ERP server and the staff worker with the setting unset. Each ERP
   server then accepts the stored pages of the next deploy; nothing is stored yet. Wait until no
   server runs an older version.
2. Set `STAFF_CONFIRMATION_GRANTS=issue` on every ERP server (it needs
   `STAFF_APPROVAL_DATABASE_URL`; the ERP refuses to start without it) and redeploy.

From then on a page drawn on one server is confirmed on any other and after a restart, for 60
minutes, by the same person in the same sign-in: signing out, the 30-minute idle rule or another
sign-in expires it (**This review has expired**; **Review again** keeps what was typed). A review
that cannot be kept (the person's 500 open reviews, too much entered, the database not answering)
says **Save unavailable** and keeps what was typed. Rolling back past this version refuses each
open stored page once; the person reviews again.

**Tasks.** A Task with more than one step, once confirmed, writes its plan, request keys, the
reviewed record and lines and each step's input to the database before the step runs. If the ERP
process dies or is replaced mid-Task, the record page shows **Unfinished task** to everyone who may
open the record (who started it, when, which steps are done), and the person who started it
presses **Finish** on any server: the remaining steps run with the values that were confirmed,
each once; a step whose record changed since is refused in plain words. Finish needs the same
person, signed in (a new sign-in of the same person is fine; a signed-out or idle session is not),
in the browser that confirmed it (an HttpOnly `__Host-` cookie, 7 days). No new Task of that kind
starts on that record until it is finished or dismissed. **Dismiss** (the starter, or anyone who
may edit the record: every edit of its record type) shows what was done and what never will be,
undoes nothing, writes an audit line and erases the typed values. A Task touched in the last two
minutes may still be running: the box says **is still running**, offers no Dismiss, and the
database refuses one. A Task refused before any step committed, and a one-step Task, leave nothing
behind. A Task whose plan and reviewed values exceed 256 KB is refused at Confirm before any step
("Confirm fewer lines at a time"); a counter sale measured about 3 KB a line, so about 80 lines fit
although the form admits 100. Tasks need no setting.

**Retention.** The staff worker (`staff worker`, part of `staff services`) sweeps both, on the
`north_star_workflow_worker` login: stored pages a day after they expire, Task journals that never
started after an hour and journals whose first step provably never committed after 7 days. A
journal with a step that committed, or whose outcome is unknown, is never swept: only Finish or
Dismiss ends it. Give the login its own credential with `STAFF_WORKFLOW_WORKER_DATABASE_URL`;
without it the worker derives it from the publishing URL with no password (trust authentication
only). The ERP processes never receive it. Sweep counts and failures are written to standard
error as `STAFF_SWEEP` and `STAFF_SWEEP_FAILED`; a failing sweep never stops an activation pass. A
login that cannot be opened at start is written once as `STAFF_SWEEPS_UNAVAILABLE` and the worker
runs on without the sweeps until its next start. With no staff worker in the composition the sweeps
do not run (`STAFF_SERVICES_NO_WORKER` says so).

**Backups.** Reviewed values of stored pages and the typed values of confirmed, unfinished Tasks
are written to the database. WAL archives, base backups and replicas keep them until their own
retention ends, also after the sweep, Finish or Dismiss erased them.

**Sticky routing** is still needed for what stays in one process: a Task opened but not yet
confirmed (after a restart the person reopens the record and starts it again), board moves,
unsaved document-editor drafts, assistant conversations and "more" links and list cursors. A
restart loses them regardless. With the setting unset, confirmation pages also need it.

## Approvals and activation

Use **Manage sign-in → Review a decision** on the identity host. Choose **Find pending decisions** and select the change, or enter its preparation ID. A release applies to all companies in the environment. For Retry, enter the suspended run ID and its company ID. List multiple IDs to review one batch of the same kind and scope. Review the changes and fence for each target, then choose **Confirm with passkey**. Nobody approves a change they made, with one exception (ADR-0006 amendment 2026-12-20): the owner of a company where nobody else could approve changes sees their own design there, with the sentence "You are the only person who can approve changes, so you are approving your own change. Nobody else has checked it." and a link to name a reviewer, and confirms with **Approve my own change**. If a reviewer or approver is named before the staff worker applies it, the decision is not applied (its receipt says why) and the change waits for that person. A person re-enrolling a lost passkey still counts: remove them as an approver or wait until they enrol again. The review names anyone who could approve and was removed, deactivated or sent to recovery in the last 30 days, and the Customize change history marks the change as approved by its own author. Platform releases always need a second full approver. So does an upgrade, except that an owner who is the only person who can approve one may approve it with their own changes in it (ADR-0006 amendment 2026-12-30): the review says so, links to naming a second approver, and the button reads **Approve this new version myself**. A design reviewer cannot approve an upgrade and does not count as one who can. If everybody who can approve made a change that is in it, nobody can approve it and nobody finds it under Decisions; the notice of the new version on Customize says to name another second approver who made none. The confirmation can be consumed within five minutes. Keep its decision reference and use **Find receipt** to retrieve the recorded outcome and attempt IDs.

Give the separate activation verifier service account its own `STAFF_ACTIVATION_DATABASE_URL` for the `north_star_activation_verifier` login and the same realm settings as the identity process. Run `corepack pnpm --filter @north-star/api staff decisions` to apply pending confirmations. Each result gives the decision reference and its prebound attempt IDs. Run `corepack pnpm --filter @north-star/api staff activate <attempt-id>` to activate an approved release or resume its verification. Approved designs go live without an attempt ID through the staff worker. Start the deployment with `corepack pnpm --filter @north-star/api staff services`: it runs each service in `STAFF_SERVICES` (default `identity,erp`) as its own process, restarts one that exits (back-off from 1 s to 60 s), stays running while a restart is pending even when the only service it runs has exited, and stops all of them on SIGINT or SIGTERM. Each process receives only its own `*_DATABASE_URL` settings; libpq `PG*` variables and the installer login are withheld from all of them. The worker needs `STAFF_ACTIVATION_DATABASE_URL` and `STAFF_PUBLISHING_DATABASE_URL` (the installation-owned publishing login). Give its derived logins their own credentials with `STAFF_WORKER_RUNTIME_DATABASE_URL`, `STAFF_MATERIALIZER_DATABASE_URL` and `STAFF_MODULE_RUNTIME_DATABASE_URL`; without them it derives each role from the publishing URL with no password, which works only under trust authentication. On start it checks that each derived login is exactly its role (a storage login that cannot log in yet is checked again before its first use), and that the publishing login reaches the same server, database and staff realm as the verifier. The worker is as privileged as the installer: it holds the publishing login because going live runs the publishing service's own checks, storage preparation, swap and scope move under one release-scope lock. Keep it on the installer's host and account. Run the migrations with a PostgreSQL superuser as the installer login: it owns every security-definer function, and those read tables under FORCE ROW LEVEL SECURITY whose policies name the service logins. With a non-superuser owner the install fails closed (sign-in is refused; with BYPASSRLS, candidate verification is refused in module storage), as `test/postgres/staff-review-recovery.test.ts` probes. **Recommended shape:** run the worker as its own service under its own operating-system account (`STAFF_SERVICES=worker`, with the worker's logins only in that service's environment), and run `STAFF_SERVICES=identity,erp` under a different account whose environment holds none of the worker's logins. The default (`identity,erp`) starts no staff worker: approved designs and requested reviews then wait and nothing goes live until `STAFF_SERVICES=worker` runs under its own account. The supervisor says so on standard error at start (`STAFF_SERVICES_NO_WORKER`), and Customize says so beside an approved change. It also refuses to start an internet-facing service while the account's home holds libpq's `~/.pgpass` or `~/.pg_service.conf` (node-postgres and psql read them without any setting), naming the file; keep those only under the installer's or the worker's own account. The environment filter is not isolation: every process `staff services` starts runs under the supervisor's account and can read the supervisor's and its siblings' environment (`/proc/<pid>/environ`), so a file-read or code-execution bug in an internet-facing process would reach the publishing login. The supervisor therefore refuses at start, and prints on standard error a sentence naming the risk, the settings involved (names only, never values) and the two ways out, to run `worker` beside `identity`, `erp`, `contact` or `scanner` (which parses uploaded documents), or to run any of those while its own environment holds a privileged database setting that no listed service owns: the installer's `STAFF_INSTALLER_DATABASE_URL`, any of the worker's logins (verifier, publishing, materializer, worker runtime, module runtime), libpq's `PG*` settings (`PGPASSWORD`, `PGUSER`, `PGPASSFILE`, `PGSERVICEFILE` and the rest), or any other `*_DATABASE_URL` name. The list fails closed: a new database setting is refused beside an internet-facing service until a service names it as its own. So keep `staff bootstrap`, `recover-owner` and `contact-provision` (which need the installer login) out of the internet-facing account's environment. `STAFF_SERVICES_SHARED_ACCOUNT=accept-worker-beside-internet-facing` (exactly that value) accepts the shared account; use it only on a disposable local machine. The supervisor cannot see `staff worker` and `staff erp` started directly as two units under one account, or two supervisors under one account: the different account is the protection there. Every `STAFF_WORKER_INTERVAL_SECONDS` (default 30) a pass applies pending confirmations, repairs the inventory scopes to the verified release, finishes a switch whose verification was cut, then makes each current approval live. A review request or an approval also wakes the worker when it is saved (at most one early pass every 3 seconds), so an idle worker starts it at once; the interval still finds whatever a lost wake-up missed. One worker prepares and activates in turn, so an approval given while it prepares another review waits for that to finish (about 45 seconds). The ERP writes `ERP_PAGE_FAILED` with the real reason when a signed-in person's page, go-live settings, withdrawal or Customize step could not be shown (not for a signed-out visit, the address settings page or a part of a page that refreshes by itself), and `updating: true` only when a go-live can have caused it: the live release changed while the page was read, or the permissions changed and the live release also moved or is switched and not yet verified (the person then reads "This app is being updated, try again in a moment"). It skips expired approvals and approvals made against a release that another change has since replaced. Whether staff-approved customization upgrades go live the same way is the owner's setting, stored with the company: Customize, then Go-live settings (`/?customize=activation`); only a staff owner can change it, and the default is automatic (Recommended). `STAFF_WORKER_UPGRADES=hold` forces them off for the deployment whatever the setting says; held upgrades wait for `staff activate <attempt-id>`. A switch that already committed is always finished, held or not. Each pass also stages every drafted platform upgrade of the live release onto the worker's own release for a staff decision, held or not: hold means "do not go live", not "do not prepare", so staging an upgrade that changes storage prepares its inert storage (a new table, unused until it goes live). An upgrade that cannot be staged is written as `STAFF_UPGRADE_STAGING_REFUSED` or `STAFF_UPGRADE_STAGING_FAILED`, shown on Customize as "A platform upgrade is not ready for a decision" with the reason, and tried again by itself: 30 seconds after a first refusal that prepared nothing, then twice as long after each next one, at most 30 minutes apart, and 30 minutes after one that prepared storage (storage a failed staging prepared is retired at once). An error that clears by itself is retried on the next pass; the third in a row counts as a refusal. The worker verifies each staged candidate itself and inserts its preparation only through the verifier login. A worker whose platform package version is lower than the live release's never stages the way back, and the owner sees that refusal on Customize. Retryable conditions are written to standard error as `STAFF_ACTIVATION_WAITING` and are never counted: in-flight writes, an unconfirmed switch, an unreachable database or login, or something that people have to end first (`CUSTOMIZE_UNDER_WAY`: a running clock or a booking that the change could not end any more; `CUSTOMIZE_STOCK_UNITS_OUT`: units that are out). For the last two the owner reads who has to do what, and the change goes live by itself after that. After five waiting passes in a row (a wrong password, a login that is not allowed, a database that stays down) the owner sees "An approved change is waiting to go live" on Customize with the reason in plain words; the approval stays usable and the notice goes away once the change is live. Other refusals are `STAFF_ACTIVATION_REFUSED` or `STAFF_ACTIVATION_FAILED`. The limit counts passes, not time: each approval or review request can add an early pass, so a failing attempt can reach it sooner than five intervals. After five counted failures in one worker's lifetime the attempt is recorded as given up, written once as `STAFF_ACTIVATION_GAVE_UP`, and never retried by the worker. An operator can still run `staff activate <attempt-id>` while the approval is open, but only for an upgrade or a change without storage: the same pass closes the storage of a customization it gave up, and a closed change never goes live. The owner sees it at the top of Customize until another change goes live (a change the worker closed because its approval lapsed, its go-live ended or another change went live first is shown for seven days, whatever goes live since), named by the change's label (or "An upgrade") and its attempt id to quote to the operator: a refusal with its own sentence, any other failure as "An internal check stopped the switch" (the details stay in the worker's log, which keeps file paths, identifier names, the error's name and two stack frames, and drops addresses, password-like settings and quoted data). A give-up or waiting notice that cannot be written is reported as `STAFF_ACTIVATION_FAILED` and tried again on the next pass; it never stops the pass, so a write that keeps failing for a lasting reason appears every pass in the log and never on Customize. A switch that committed is never given up: the worker keeps finishing it and, if that keeps failing, the owner sees a waiting notice. An approval of a change that is already live is reported `ALREADY_LIVE` and needs nothing. The same change is not reviewed twice: after fixing the cause, draft it again, with some difference (for example another label) while nothing else has gone live since. A given-up upgrade can be approved again on Decisions until another change goes live. A pass that throws is written as `STAFF_WORKER_PASS_FAILED` and retried with back-off up to ten intervals. `staff activations` runs one pass and exits 1 on a failure or give-up, or 75 while waiting. A one-shot run keeps no failure count, so it never gives an attempt up. The worker reads the installed release from `STAFF_AUTHORED_APPLICATION_FILE` and `STAFF_COMPILED_APPLICATION_FILE` (default `apps/web/release/app.authored.json` and the directory `apps/web/release/app.compiled`, which is deployed whole: a missing, altered or extra file in it, or a setting that still names the old `app.compiled.json`, stops the worker at start with a message naming it). These must be what the installer deployed; a mismatch refuses every activation with its reason. The verifier reads the committed pointer, swap and candidate evidence before it records the outcome.

Retry writes the operator decision and journal entry and restores the run to its approved fence in one transaction. The scheduler stays disabled outside the local demo. When a worker later steps a run, it checks committed effect receipts before dispatch. Provider enablement and outward-send confirmation await CONNECT-1’s canonical pending records and writers.

### Which changes a signed-in person may send for review

A new installation sends for review only what the ready forms make: a field, a staff role, the approval of a move, and the sets those forms write. Every other kind of change is closed, by the staff worker and by the database, until the installer opens it for this customer. Nothing else can open one: no setting, migration, starter or release.

```bash
corepack pnpm --filter @north-star/api staff open-kinds --ruling "<whose yes, where it is written, and when>" saveListView addMetricCard
corepack pnpm --filter @north-star/api staff close-kinds --ruling "<why, and when>" saveListView
```

Run it with the realm settings and `STAFF_INSTALLER_DATABASE_URL`, outside the internet-facing account. It refuses without a ruling, refuses a kind it does not know, refuses the kinds the owner keeps closed (posting rules, tax, customer links and their signatures, the rest of access, calculations and automations) and refuses each money, stock, booking or map kind until that kind has had a full review of its own. A kind that is open still refuses a change that holds one of those powers: ending customer links, a tax code, stock that moves, an action that posts. An action added to a record type that has an approval needs an author in the owner seat.

It prints what it opened, the database login that did it, and everything that is open afterwards. **The ruling is typed, not verified:** anybody with the installer's login can type one. Each opening and closing stays on record with its login and time.

**What the owner of this product said yes to, and an installer gives a customer by its word** (each stays closed until it is given):

| Word | What it opens | Whose yes, and when |
|---|---|---|
| `setCalendar` | The button "Set the time zone and the start of the day", for an owner of the business alone | the owner, 31 December 2026 |
| `moreFiles` | Files of Word, Excel, text and CSV; up to 100 MB a file and 2 GiB a company. Only where the server has that room: see `staff file-room` | the owner, 31 December 2026 |
| `declareEnginePart` | An owner adds our ready parts to a page and takes them off: Books, Bank, Stock in the books, Fixed assets, Income and costs over time, Between own companies, with the buttons they had on that day. A seventh part, and a part that got a new button since, stay closed by themselves | the owner, 31 December 2026 |
| `fitIn` | The button "Fit in": one piece of work into something that goes out already. See below | the owner, 31 December 2026 |
| `bookNewTimes` | The button "Book the new times": what goes along is booked for the time that its plan needs. See below | the owner, 31 December 2026 |
| `planDay` | The button "Plan a day": up to 40 pieces of work into what goes out on one day. See below | the owner, 31 December 2026 |

```bash
corepack pnpm --filter @north-star/api staff open-kinds --ruling "owner, 31 December 2026" setCalendar moreFiles
```

**The three buttons for trips** appear on Customize only in a company whose application already has a work plan at a place and, for the first two, a set of bookings whose times can be changed together. Making those two is not open in the real sign-in yet, so opening the words for any other company shows nothing. Each button shows the old and the new plan first and writes after a person's yes; nobody is told by itself. The right "Change times of (the set)" is in the owner's seat and in no role until the company ticks it in one.

Closing a kind also stops changes of that kind that are waiting for a decision, or approved and not live yet. A go-live that has already passed its check still completes. Storage that was prepared for a waiting change stays reserved, and blocks other storage reviews, until its author withdraws it or it runs out after 23 hours. Opening the kind again lets an approval that has not run out go live without a new signature.

## The public site (`staff site`), closed

Nothing starts it: no installation lists it, its two logins have no password, no host is written, and the words `outsideDoor` and `outsideBasket` are stored for no company. Each of these waits for a yes of the owner.

`staff site` is a process of its own with the login `north_star_visitor`, which reads, and where it keeps baskets with `north_star_guest` beside it, and nothing else; it loads nothing of the application for staff. It needs an operating-system account of its own: `staff services` starts `site` only by itself (`STAFF_SERVICES=site`), and no setting accepts it beside another service or another database login. It is given its own settings and no others: `SITE_ORIGIN` (its HTTPS address, on a domain that neither staff nor customer passkeys belong to), `SITE_RESTORE_NUMBER` (the restore number of the database), `SITE_VISITOR_DATABASE_URL`, `SITE_GUEST_DATABASE_URL` (left out: no basket is offered), `SITE_TLS_KEY_FILE`, `SITE_TLS_CERT_FILE`, `SITE_KEY_FILE`, `SITE_BIND_ADDRESS`, `SITE_PROXY_ADDRESSES` (below), and `STAFF_RP_ID` and `CONTACT_RP_ID` as the other processes have them. The installer writes which company a host belongs to with `staff site-host <company> <host> [language]`.

`SITE_KEY_FILE` holds one key on each line, `<number> <64 hexadecimal digits>`; the first one writes the addresses of records and pictures. It is kept on the server of the site, never in the database or in a backup of it, and **one sealed copy is kept elsewhere**: without it every address that people saved ends. To change it on schedule, put a new line with the next number first and give the old one a last day at most 90 days ahead: `1 <key> 2027-03-31`. It reads until the end of that day in UTC. Let only the account of the site read this file and the TLS key; at the start the site says it when others can. Take a stolen key out at once. No key lets anybody in: each read asks again whether the record is shown.

Limits: one address may ask for 120 pages and 600 pictures a minute, an IPv6 network of 48 bits for 600 and 3,000; an IPv6 network of 64 bits counts as one address. The database gets four pages and two pictures at once, and in a rush that lasts one of each, so that staff keep the machine. A free place goes in turn: an address that has nothing else running or waiting comes first, and of those the network and the address that used the database least in this minute. One page takes at most two seconds of the database. Whoever waits longer than three seconds, or asks too often, reads "Too many at once. Try again in a minute." The counts stand in the memory of the process, are gone after their minute, and no address of a visitor is written anywhere. The site holds 500 connections, 50 from one address.

Baskets: where the company ticked "People may keep these in a basket" and the word `outsideBasket` is stored, a visitor can keep up to 50 records. The key stands in a cookie of this host alone, the database has only its digest. What was kept is gone 30 days after the basket was last used, by the staff worker (`outsideGuests` in its lines), and the site shows none of it after that even while the worker is away; the row without a key goes after 90 days. A company gets 2,000 new guests a day, an address 20 an hour, an IPv6 network of 48 bits 60; above half of the day a tenth of that. A guest asks 30 times a minute of the basket, an address 120 times. A company's baskets take at most 256 MB; then the worker empties the oldest first. After a backup was put back all of them are ended.

With a server of your own in front of it:

- Name its addresses in `SITE_PROXY_ADDRESSES`, with commas between. Only from them does the site take the address of a visitor, from `X-Real-IP`; that server must set this header itself and throw away what a visitor sent. A server that is not named there counts as one visitor.
- It hands the host on unchanged and speaks HTTPS to the site. The address of a page can be 20,000 letters long where names and choices are.
- It keeps no page and no picture. The site says so with each (`no-store`, `private`): what was kept would be shown after it was taken off.
- It writes no log with cookies, with what a press sends, with addresses of visitors that you do not need, nor with what stands after the question mark in the address of a page: there are the words that people search. A flood that fills the line itself is for that server to hold.

After a backup was put back, give the site the new restore number; until then it does not start, and it stays closed until an owner opens it again.

## Customer updates

The contact origin serves a single issued PDF. Set `CONTACT_ORIGIN` to its fixed HTTPS origin and `CONTACT_RP_ID` to its permanent registrable domain. Use a domain separate from the staff RP. Generate a random UUID for `CONTACT_RESTORE_GENERATION` and store it in deployment configuration outside the database backup. The installer runs `corepack pnpm --filter @north-star/api staff contact-provision` against the installed staff realm.

| Process | Configuration for customer access |
| --- | --- |
| ERP (`staff erp`) | Set `CONTACT_ORIGIN` to enable the staff Record actions. Set `DOCUMENT_SCANNER_SOCKET` and `DOCUMENT_SCANNER_POLICY_REVISION` for document issuance. |
| Identity (`staff identity`) | Set the contact origin, RP and restore generation. Supply an Ed25519 private key through `CONTACT_SIGNING_KEY_FILE` and a random backchannel key of at least 32 bytes through `CONTACT_CHANNEL_KEY_FILE`. |
| Contact (`staff contact`) | Set the same contact origin, RP and restore generation. Use `CONTACT_READER_DATABASE_URL` for the dedicated `north_star_contact` login, the shared channel key file, and the identity TLS trust anchor. Use the contact host's certificate and private key for this process's `STAFF_TLS_CERT_FILE` and `STAFF_TLS_KEY_FILE`. Customer file requests need `DOCUMENT_SCANNER_SOCKET` and `DOCUMENT_SCANNER_POLICY_REVISION` here too; without them the request page refuses. |
| Scanner (`staff scanner`) | Supply `DOCUMENT_SCANNER_DATABASE_URL` for `north_star_document_scanner`, the worker socket and policy revision, and `DOCUMENT_CLAMD_SOCKET` for the local ClamAV daemon. The worker socket directory is accessible to the scanner, ERP and contact service accounts. Advance the revision when the approved scan policy changes. |

## Room for files

`staff file-room` shows how much this company keeps in files, how much it may keep, and the same for the whole server; it warns from 80 % on. Say first what the whole server may keep: `staff file-room --server-gib 900 --ruling "<whose yes, and when>"`. Take less than the disk has free, for copies need room too. Until more files are opened for a company, it has 100 MiB, whatever the server may keep. Once they are opened, it has 2 GiB until the number of the server is said, and 100 GiB after it. One company gets more, or less, with `--gib`. No restart is needed. After one company was put back alone from a copy, run the command once: it counts anew.

One file may have 100 MiB. ClamAV needs four lines for that in its `clamd.conf`: `StreamMaxLength 100M`, `MaxFileSize 100M`, `MaxScanSize 600M` (what a packed file may hold) and `AlertExceedsMax yes`. The last one matters most: without it ClamAV leaves out what is over its limits, or takes too long, and still calls the file clean. Our scanner service tries that once with a harmless file. If ClamAV calls it clean, the service says so in its log and no file is taken until the line is there. Over `StreamMaxLength` a file is refused with "Document scanning is unavailable". If a proxy stands before the ERP or the contact service, let it pass bodies of 100 MiB and wait 130 seconds.

## Words in files (`staff files`)

By the owner's yes of 31 December 2026 a search finds a record by the words in its files. Nothing is read until the installer sets it up; then every file is read, the old ones too, in the background and on this server. Somebody finds a file only if they may open it on that record. Where a company uses the assistant and it searches, the few words around a hit go to that company's AI provider, as the records it reads do: tell the company before you start this.

1. Give the login `north_star_file_reader` a password of its own, or whatever this server signs its other service logins in with. It takes the next file, reads its bytes and hands in its words, and can do nothing else.
2. Give the process its own operating-system account, for it opens files that people sent. `staff services` refuses to start it beside the staff worker.
3. In that account set `NORTH_STAR_FILE_TEXT=on`, `NORTH_STAR_FILE_TEXT_DATABASE_URL` with that login, and `STAFF_SERVICES=files`, and run `corepack pnpm --filter @north-star/api staff services`; or run `staff files` by itself. It needs no setting of the realm and no other login. With one of the two missing, or another login, it does not start and says which.
4. It writes `STAFF_FILE_READER_STARTED`. `FILE_TEXT_READER_FAILED` means that a look did not work, mostly because the database could not be reached; it tries again by itself.

To stop reading, stop the service or set `NORTH_STAR_FILE_TEXT=off`. New files then wait. Words that were read stay and are still found; they go when their file is erased. A scan or a photo has no words yet.

Programs that a company writes run in a service of their own, `staff room`, under an account of its own: [the room where a company's programs run](code-room.md).

In Customize, select a published document template and the stored relation that identifies its recipient. Review its disclosed fields, company branding and lifetime before approval. The attending staff member needs live company and Record access, the contact issue and enroll permissions, and a disclosure grant for each printed field and the company name. The company owner's seat holds these rights for the live design from the moment it is live. It keeps them after a link is retired, and no screen adds or removes one of them. Before you take the issue right away from the seat in the database, withdraw the links already sent: without that right the owner can no longer withdraw them, and they stay refused until they expire. Scope any other role's grants to the intended companies. Select the actual individual as recipient. The enrollment and invitation links are separate, single-use handoffs.

A link that asks the customer to approve or decline can stay open for 1 to 14 days, if the company chooses it in Customize (LINK-DAYS-1); every other link ends after 24 hours at most. Such an invitation opens again with the same passkey until it ends or is answered. A page stays open 24 hours at most, and an answer on a later day needs the passkey again. Whoever finds or forwards the invitation alone cannot open it. Every change that goes live ends every open link: the approver reads how many, and the list of the record type then shows **Links to send again**.

After restoring a backup, keep both contact entry points offline. Generate a new restore UUID outside the restored database. Run `staff contact-restore` with the installer login and the new generation. The installer checks retained document digests before installing it. Start identity and contact with that same generation. Prior invitations, ceremonies, sessions and contact credentials belong to the previous generation. Use **Recover contact** and enroll a fresh passkey before issuing another invitation. Existing audit and publication records retain their original identities.
