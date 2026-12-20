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
Use separate service accounts and restrict access to each process’s files and database login.

Run `corepack pnpm --filter @north-star/api staff identity` and
`corepack pnpm --filter @north-star/api staff erp` in separate processes. Each binds to
loopback by default. Set `STAFF_BIND_ADDRESS` when binding directly to a pilot interface.
Browser and ERP backchannel clients must trust the identity certificate. For direct connections the attempt limit uses
the TCP peer. Behind an ingress, set `STAFF_TRUSTED_INGRESS_ADDRESSES` to its comma-separated
IP addresses and configure it to overwrite `X-Real-IP` with one verified client address on every
request. A missing or invalid address from a listed ingress refuses the attempt.
Keep bodies, query strings, fragments, cookies and enrollment links out of diagnostics.

The owner opens the invitation, chooses **Create a passkey**, follows **Sign in to the ERP**,
chooses **Continue to staff sign-in**, and confirms the passkey again. **Manage sign-in** offers spare keys, lost-key revocation and
sign-out everywhere. **Manage staff** lets the owner invite, deactivate and recover a member.
For attended recovery, check the person and notify them and the owner via their established
channels. Record the reason and delivery reference. The replacement keeps the same principal.
For sole-owner recovery, the installer verifies the saved contact, supplies the same contact,
`STAFF_OWNER_PRINCIPAL`, `STAFF_RECOVERY_REASON` and a new invitation file, then runs
`corepack pnpm --filter @north-star/api staff recover-owner`.

## Confirmation pages across servers and restarts

A confirmation page (Archive, Issue, Receive stock, a payment review and the like) is bound to the
ERP process that drew it until `STAFF_CONFIRMATION_GRANTS=issue` is set. Turn it on in two deploys:
first deploy this version to every ERP server with the setting unset (each server then accepts the
stored pages of the next one), then set `STAFF_CONFIRMATION_GRANTS=issue` (it needs
`STAFF_APPROVAL_DATABASE_URL`; the ERP refuses to start without it). From then on a page drawn on one
server is confirmed on any other and after a restart, for 60 minutes; signing out and in again
expires open pages. Rolling back past this version refuses each open stored page once; the person
reviews again. Board moves, unsaved document drafts, assistant conversations, Task pages and
"more" links still belong to one process: keep sticky routing for them, and a restart still loses them.
The database holds a stored page's reviewed values until the workflow worker's sweep erases them,
a day after the page expires; the staff deployment does not run that sweep yet, so they stay until
it does. WAL archives, backups and replicas keep them until their own retention ends.

## Approvals and activation

Use **Manage sign-in → Review a decision** on the identity host. Choose **Find pending decisions** and select the change, or enter its preparation ID. A release applies to all companies in the environment. For Retry, enter the suspended run ID and its company ID. List multiple IDs to review one batch of the same kind and scope. Review the changes and fence for each target, then choose **Confirm with passkey**. The confirmation can be consumed within five minutes. Keep its decision reference and use **Find receipt** to retrieve the recorded outcome and attempt IDs.

Give the separate activation verifier service account its own `STAFF_ACTIVATION_DATABASE_URL` for the `north_star_activation_verifier` login and the same realm settings as the identity process. Run `corepack pnpm --filter @north-star/api staff decisions` to apply pending confirmations. Each result gives the decision reference and its prebound attempt IDs. Run `corepack pnpm --filter @north-star/api staff activate <attempt-id>` to activate an approved release or resume its verification. Approved designs go live without an attempt ID through the staff worker. Start the deployment with `corepack pnpm --filter @north-star/api staff services`: it runs each service in `STAFF_SERVICES` (default `identity,erp,worker`) as its own process, restarts one that exits (back-off from 1 s to 60 s), stays running while a restart is pending even when the only service it runs has exited, and stops all of them on SIGINT or SIGTERM. Each process receives only its own `*_DATABASE_URL` settings; libpq `PG*` variables and the installer login are withheld from all of them. The worker needs `STAFF_ACTIVATION_DATABASE_URL` and `STAFF_PUBLISHING_DATABASE_URL` (the installation-owned publishing login). Give its derived logins their own credentials with `STAFF_WORKER_RUNTIME_DATABASE_URL`, `STAFF_MATERIALIZER_DATABASE_URL` and `STAFF_MODULE_RUNTIME_DATABASE_URL`; without them it derives each role from the publishing URL with no password, which works only under trust authentication. On start it checks that each derived login is exactly its role (a storage login that cannot log in yet is checked again before its first use), and that the publishing login reaches the same server, database and staff realm as the verifier. The worker is as privileged as the installer: it holds the publishing login because going live runs the publishing service's own checks, storage preparation, swap and scope move under one release-scope lock. Keep it on the installer's host and account. The identity and ERP processes never receive any of these logins. Every `STAFF_WORKER_INTERVAL_SECONDS` (default 30) a pass applies pending confirmations, repairs the inventory scopes to the verified release, finishes a switch whose verification was cut, then makes each current approval live. It skips expired approvals and approvals made against a release that another change has since replaced. Whether staff-approved customization upgrades go live the same way is the owner's setting, stored with the company: Customize, then Go-live settings (`/?customize=activation`); only a staff owner can change it, and the default is automatic (Recommended). `STAFF_WORKER_UPGRADES=hold` forces them off for the deployment whatever the setting says; held upgrades wait for `staff activate <attempt-id>`. A switch that already committed is always finished, held or not. Retryable conditions are written to standard error as `STAFF_ACTIVATION_WAITING` and are never counted: in-flight writes, an unconfirmed switch, or an unreachable database or login. After five waiting passes in a row (a wrong password, a login that is not allowed, a database that stays down) the owner sees "An approved change is waiting to go live" on Customize with the reason in plain words; the approval stays usable and the notice goes away once the change is live. Other refusals are `STAFF_ACTIVATION_REFUSED` or `STAFF_ACTIVATION_FAILED`. After five counted failures in one worker's lifetime the attempt is recorded as given up, written once as `STAFF_ACTIVATION_GAVE_UP`, and never retried by the worker (an operator can still run `staff activate <attempt-id>`). The owner sees it at the top of Customize until another change goes live: a refusal with its own sentence, any other failure as "An internal check stopped the switch" (the details stay in the worker's log). A switch that committed is never given up: the worker keeps finishing it and, if that keeps failing, the owner sees a waiting notice. An approval of a change that is already live is reported `ALREADY_LIVE` and needs nothing. Send the change for review again after fixing the cause. A pass that throws is written as `STAFF_WORKER_PASS_FAILED` and retried with back-off up to ten intervals. `staff activations` runs one pass and exits 1 on a failure or give-up, or 75 while waiting. A one-shot run keeps no failure count, so it never gives an attempt up. The worker reads the installed release from `STAFF_AUTHORED_APPLICATION_FILE` and `STAFF_COMPILED_APPLICATION_FILE` (default `apps/web/release/app.authored.json` and the directory `apps/web/release/app.compiled`, which is deployed whole: a missing, altered or extra file in it, or a setting that still names the old `app.compiled.json`, stops the worker at start with a message naming it). These must be what the installer deployed; a mismatch refuses every activation with its reason. The verifier reads the committed pointer, swap and candidate evidence before it records the outcome.

Retry writes the operator decision and journal entry and restores the run to its approved fence in one transaction. The scheduler stays disabled outside the local demo. When a worker later steps a run, it checks committed effect receipts before dispatch. Provider enablement and outward-send confirmation await CONNECT-1’s canonical pending records and writers.

## Restarts, deploys and more than one ERP server

A review page (the "Confirm …" step) is bound to the ERP process that drew it. After that process restarts or is replaced, or on another replica, pressing Confirm writes nothing and says **This review has expired**; **Review again** keeps what was typed. A Task that was opened but not yet confirmed is lost the same way: the person reopens the record and starts it again.
With more than one ERP replica, route each signed-in session to one replica (sticky routing). Until confirmation grants are stored in the database, reviews and open Tasks are refused on any other replica. Board moves, unsaved document-editor drafts, assistant conversations and "more" links also need sticky routing, and a restart loses them regardless.

## Customer updates

The contact origin serves a single issued PDF. Set `CONTACT_ORIGIN` to its fixed HTTPS origin and `CONTACT_RP_ID` to its permanent registrable domain. Use a domain separate from the staff RP. Generate a random UUID for `CONTACT_RESTORE_GENERATION` and store it in deployment configuration outside the database backup. The installer runs `corepack pnpm --filter @north-star/api staff contact-provision` against the installed staff realm.

| Process | Configuration for customer access |
| --- | --- |
| ERP (`staff erp`) | Set `CONTACT_ORIGIN` to enable the staff Record actions. Set `DOCUMENT_SCANNER_SOCKET` and `DOCUMENT_SCANNER_POLICY_REVISION` for document issuance. |
| Identity (`staff identity`) | Set the contact origin, RP and restore generation. Supply an Ed25519 private key through `CONTACT_SIGNING_KEY_FILE` and a random backchannel key of at least 32 bytes through `CONTACT_CHANNEL_KEY_FILE`. |
| Contact (`staff contact`) | Set the same contact origin, RP and restore generation. Use `CONTACT_READER_DATABASE_URL` for the dedicated `north_star_contact` login, the shared channel key file, and the identity TLS trust anchor. Use the contact host's certificate and private key for this process's `STAFF_TLS_CERT_FILE` and `STAFF_TLS_KEY_FILE`. Customer file requests need `DOCUMENT_SCANNER_SOCKET` and `DOCUMENT_SCANNER_POLICY_REVISION` here too; without them the request page refuses. |
| Scanner (`staff scanner`) | Supply `DOCUMENT_SCANNER_DATABASE_URL` for `north_star_document_scanner`, the worker socket and policy revision, and `DOCUMENT_CLAMD_SOCKET` for the local ClamAV daemon. The worker socket directory is accessible to the scanner, ERP and contact service accounts. Advance the revision when the approved scan policy changes. |

In Customize, select a published document template and the stored relation that identifies its recipient. Review its disclosed fields, company branding and lifetime before approval. The attending staff member needs live company and Record access, the contact issue and enroll permissions, and a disclosure grant for each printed field and the company name. Scope those role grants to the intended companies. Select the actual individual as recipient. The enrollment and invitation links are separate, single-use handoffs.

After restoring a backup, keep both contact entry points offline. Generate a new restore UUID outside the restored database. Run `staff contact-restore` with the installer login and the new generation. The installer checks retained document digests before installing it. Start identity and contact with that same generation. Prior invitations, ceremonies, sessions and contact credentials belong to the previous generation. Use **Recover contact** and enroll a fresh passkey before issuing another invitation. Existing audit and publication records retain their original identities.
