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
process only `STAFF_RUNTIME_DATABASE_URL` as `north_star_runtime`. When the identity host uses a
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

## Approvals and activation

Use **Manage sign-in → Review a decision** on the identity host. Choose **Find pending decisions** and select the change, or enter its preparation ID. A release applies to all companies in the environment. For Retry, enter the suspended run ID and its company ID. List multiple IDs to review one batch of the same kind and scope. Review the changes and fence for each target, then choose **Confirm with passkey**. The confirmation can be consumed within five minutes. Keep its decision reference and use **Find receipt** to retrieve the recorded outcome and attempt IDs.

Give the separate activation verifier service account its own `STAFF_ACTIVATION_DATABASE_URL` for the `north_star_activation_verifier` login and the same realm settings as the identity process. Run `corepack pnpm --filter @north-star/api staff decisions` to apply pending confirmations. Each result gives the decision reference and its prebound attempt IDs. Run `corepack pnpm --filter @north-star/api staff activate <attempt-id>` to activate an approved release or resume its verification. To make approved designs live without an attempt ID, run the staff worker as a long-running service: `corepack pnpm --filter @north-star/api staff worker` with `STAFF_ACTIVATION_DATABASE_URL` and `STAFF_PUBLISHING_DATABASE_URL` (the installation-owned publishing login; the worker derives and checks the `north_star_module_materializer` storage login from it). Every `STAFF_WORKER_INTERVAL_SECONDS` (default 30) it applies pending confirmations, then makes each independently approved design live through the publishing service's own go-live checks, storage preparation, swap and inventory-scope move. A refused or failed attempt is written to standard error as `STAFF_ACTIVATION_REFUSED`, `STAFF_ACTIVATION_FAILED` or, after five failures, `STAFF_ACTIVATION_GAVE_UP` with its reason, and the approval stays usable; restart the worker to retry a given-up attempt. `staff activations` runs one pass and exits non-zero on a failure or give-up. The verifier reads the committed pointer, swap and candidate evidence before it records the outcome.

Retry writes the operator decision and journal entry and restores the run to its approved fence in one transaction. The scheduler stays disabled outside the local demo. When a worker later steps a run, it checks committed effect receipts before dispatch. Provider enablement and outward-send confirmation await CONNECT-1’s canonical pending records and writers.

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
