import { readFile, open } from 'node:fs/promises';
import { createPrivateKey } from 'node:crypto';
import { homedir } from 'node:os';
import {
  ContactIdentity,
  ContactInvitations,
  validateContactRealm,
  type ContactRealm,
} from './contact-identity.js';
import { contactBackchannel } from './contact-channel.js';
import {
  CompiledReleaseRefusal,
  compiledReleaseDirectoryFrom,
} from '../../web/scripts/compiled-release-files.js';
import { companyCodeRunsIn } from '../../../packages/postgres-provider/src/company-code-place.js';
import { ProgramProcessRefusal } from './program-process.js';
import { StaffServicesRefusal } from './staff-services.js';
import { takeProviderSettings } from './provider-settings.js';
import { contactHandler } from './contact-http.js';
import { contactUploads } from './contact-upload-http.js';
import {
  DOCUMENT_BLOB_MAX_BYTES,
  transferMilliseconds,
} from '../../../packages/canonical-model/src/documents.js';
import { onlyFilesTakeLong } from './slow-files.js';
import { stagedScannerClient } from './staged-scanner-client.js';
import { createServer } from 'node:https';
import pg from 'pg';
import { survivePoolClientErrors } from '@north-star/postgres-provider/pool-client-errors';
import {
  ZoneDataOutOfDate,
  assertZoneDataCurrentAt,
  refuseStaleNodeZoneData,
} from '../../../packages/postgres-provider/src/zone-data-guard.js';
import {
  assertPilotDatabase,
  check,
  validateRealm,
  type StaffRealm,
} from './staff-protocol.js';

/** STAFF-DRAFTS-1: the closest a review-request hint brings the next pass. */
const STAFF_WORKER_HINT_SPACING_MILLISECONDS = 3000;

function setting(name: string) {
  const value = process.env[name];
  check(value && value.trim());
  return value;
}

/**
 * TASKS-SURVIVE-2 (ruling 13): `STAFF_CONFIRMATION_GRANTS=issue` is the second
 * deploy, after every ERP server accepts stored grants. Unset or `accept`
 * leaves rendered grants as process tokens; anything else stops the ERP.
 */
function confirmationGrantRowsSetting(value: string | undefined) {
  if (value === undefined || value === '' || value === 'accept') return {};
  if (value !== 'issue')
    throw new Error('STAFF_CONFIRMATION_GRANTS must be accept or issue');
  return { confirmationGrantRows: 'issue' as const };
}

/**
 * TIME-ZONE-DATA-1 (R1): every mode that opens a database checks that
 * database's zone data once, before its first use of it.
 */
const zoneDataChecked = new Set<string>();
async function databaseSetting(name: string) {
  const url = setting(name);
  if (!zoneDataChecked.has(url)) {
    await assertZoneDataCurrentAt(url);
    zoneDataChecked.add(url);
  }
  return url;
}

async function main() {
  // TIME-ZONE-DATA-1 (R1): every mode, before any setting, service or
  // database connection; the sentence names the fix.
  refuseStaleNodeZoneData();
  const mode = process.argv[2];
  // SIGNIN-KEY-1: no mode but the ERP keeps the AI provider's key.
  const provider = takeProviderSettings(process.env);
  // The old setting stops every mode that reads or supervises it, before any
  // service or database connection opens.
  // STAFF-APPROVAL-MERGE-1: `erp` reads it too since STAFF-DRAFTS-1 (drafting).
  const compiledRelease = ['services', 'worker', 'activations', 'erp'].includes(
    mode ?? '',
  )
    ? compiledReleaseDirectoryFrom('STAFF_COMPILED_APPLICATION_FILE')
    : undefined;
  if (mode === 'services') {
    // OWNER-ACTIVATION-2: the deployment composition; each service is its own
    // process with only its own database credentials.
    const { superviseStaffServices } = await import('./staff-services.js');
    await superviseStaffServices({ ...process.env, ...provider });
    return;
  }
  if (mode === 'room') {
    // CODE-ROOM-1: before any setting of the realm: it is told none of them.
    const { startCodeRoom } =
      await import('../../../packages/postgres-provider/src/code-room.js');
    const keeper = await startCodeRoom(setting('CODE_ROOM_SOCKET'), {
      environment: { ...process.env, ...provider },
      ...(process.env.CODE_ROOM_FOLDER
        ? { folder: process.env.CODE_ROOM_FOLDER }
        : {}),
    });
    process.stdout.write(
      'CODE_ROOM_STARTED ' +
        JSON.stringify({
          ...keeper.health(),
          sharedMemory: keeper.sharedMemory,
        }) +
        '\n',
    );
    const stopped = new Promise<'stopped'>((resolve) => {
      for (const signal of ['SIGINT', 'SIGTERM'] as const)
        process.once(signal, () => resolve('stopped'));
    });
    const why = await Promise.race([stopped, keeper.broken]);
    await keeper.close();
    // Whoever supervises it starts it again.
    if (why !== 'stopped') {
      process.stderr.write('CODE_ROOM_BROKEN no more rooms can be made\n');
      process.exitCode = 1;
    }
    return;
  }
  if (mode === 'room-check') {
    const { askCodeRoomHealth } =
      await import('../../../packages/postgres-provider/src/code-room-client.js');
    const health = await askCodeRoomHealth(setting('CODE_ROOM_SOCKET'));
    if (typeof health === 'string') {
      process.stderr.write(`CODE_ROOM_UNWELL ${health}\n`);
      process.exitCode = 1;
    } else
      process.stdout.write('CODE_ROOM_WELL ' + JSON.stringify(health) + '\n');
    return;
  }
  // CODE-ROOM-1 (ADR-0096, condition 10): every mode below may hold a login, so
  // none of them ever runs a company's program itself: a room does, or nobody.
  companyCodeRunsIn(
    process.env.CODE_ROOM_SOCKET
      ? (
          await import('../../../packages/postgres-provider/src/code-room-client.js')
        ).codeRoom(process.env.CODE_ROOM_SOCKET, (what) =>
          process.stderr.write(what + '\n'),
        )
      : 'nowhere',
  );
  if (mode === 'site' || mode === 'door') {
    const { runApart } = await import('./staff-services.js');
    await runApart(mode);
    return;
  }
  if (mode === 'answer') {
    // PROGRAMS-APPS-SIGNED-1: before any setting of the realm: it is told none
    // of them, and has no login beside its own.
    const { assertAlone, programSetting } =
      await import('./program-process.js');
    // With the keys that were taken out above: they were within its reach.
    assertAlone(mode, { ...process.env, ...provider });
    programSetting(mode, process.env, 'PROGRAM_ANSWER_SOCKET');
    await databaseSetting('PROGRAM_ANSWER_DATABASE_URL');
    const { startAnswer } = await import('./answer-main.js');
    const { stop } = await startAnswer(process.env);
    process.stdout.write('PROGRAM_ANSWER_STARTED\n');
    for (const signal of ['SIGINT', 'SIGTERM'] as const)
      process.once(signal, () => void stop());
    return;
  }
  if (mode === 'scanner') {
    const { startDocumentScanner } = await import('./staged-scanner-worker.js');
    await startDocumentScanner(
      await databaseSetting('DOCUMENT_SCANNER_DATABASE_URL'),
      setting('DOCUMENT_SCANNER_SOCKET'),
      setting('DOCUMENT_CLAMD_SOCKET'),
      setting('DOCUMENT_SCANNER_POLICY_REVISION'),
    );
    return;
  }
  if (mode === 'files') {
    // FILE-SEARCH-1: it listens to nobody, and is told no setting of the realm.
    const { fileReaderSettings, runFileReader } =
      await import('./staff-file-reader.js');
    const { assertSeparateWorkerAccount } = await import('./staff-services.js');
    // Started by itself it asks what the supervisor asks of its account.
    assertSeparateWorkerAccount(
      ['files'],
      process.env,
      process.env.HOME ?? homedir(),
    );
    const settings = fileReaderSettings(process.env);
    await databaseSetting('NORTH_STAR_FILE_TEXT_DATABASE_URL');
    await runFileReader(settings);
    return;
  }
  const realm: StaffRealm = {
    tenantId: setting('STAFF_TENANT_ID'),
    environmentId: setting('STAFF_ENVIRONMENT_ID'),
    erpOrigin: setting('STAFF_ERP_ORIGIN'),
    identityOrigin: setting('STAFF_IDENTITY_ORIGIN'),
    rpId: setting('STAFF_RP_ID'),
  };
  validateRealm(realm);
  let contactRealm: ContactRealm | undefined;
  if (
    (mode !== 'erp' && process.env.CONTACT_ORIGIN) ||
    ['contact', 'contact-provision', 'contact-restore'].includes(mode ?? '')
  ) {
    contactRealm = {
      origin: setting('CONTACT_ORIGIN'),
      rpId: setting('CONTACT_RP_ID'),
      generation: setting('CONTACT_RESTORE_GENERATION'),
    };
    validateContactRealm(realm, contactRealm);
  }
  if (mode === 'contact-provision' || mode === 'contact-restore') {
    check(contactRealm);
    const pool = new pg.Pool({
      connectionString: await databaseSetting('STAFF_INSTALLER_DATABASE_URL'),
      max: 1,
    });
    try {
      const values = [
        realm.tenantId,
        realm.environmentId,
        contactRealm.origin,
        contactRealm.rpId,
        contactRealm.generation,
      ];
      if (mode === 'contact-provision') {
        await pool.query(
          `INSERT INTO platform.contact_realms SELECT $1,$2,$3,$4,$5 FROM platform.staff_relying_parties
          WHERE (tenant_id,environment_id)=($1,$2) ON CONFLICT DO NOTHING`,
          values,
        );
      } else {
        check(
          (
            await pool.query(
              `UPDATE platform.contact_realms SET restore_generation=$5 WHERE (tenant_id,environment_id,origin,rp_id)=
          ($1,$2,$3,$4) AND restore_generation<>$5 AND NOT EXISTS (
            SELECT FROM platform.contact_grants g LEFT JOIN platform.document_versions v ON
              (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id,v.digest)=
              (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest)
            LEFT JOIN platform.document_blobs b ON (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=
              (v.tenant_id,v.environment_id,v.owner_scope,v.digest)
            WHERE (g.tenant_id,g.environment_id)=($1,$2) AND encode(sha256(b.bytes),'hex') IS DISTINCT FROM g.digest)`,
              values,
            )
          ).rowCount === 1,
        );
      }
      check(
        (
          await pool.query(
            'SELECT platform.contact_realm_matches($1,$2,$3,$4,$5) AS ok',
            values,
          )
        ).rows[0]?.ok,
      );
    } finally {
      await pool.end();
    }
    return;
  }
  check(!process.env.NORTH_STAR_LOCAL_DEMO_IDENTITY);
  if (mode === 'open-kinds' || mode === 'close-kinds') {
    // SIGNIN-KINDS-1: the installer opens change kinds, naming the ruling.
    const { runStaffKindsCommand } = await import('./staff-open-kinds.js');
    await runStaffKindsCommand(mode, realm, process.argv.slice(3), () =>
      databaseSetting('STAFF_INSTALLER_DATABASE_URL'),
    );
    return;
  }
  if (mode === 'site-host') {
    const { writeSiteHost } = await import('./site-host.js');
    const pool = new pg.Pool({
      connectionString: await databaseSetting('STAFF_INSTALLER_DATABASE_URL'),
      max: 1,
    });
    try {
      const [, , , company, host, language] = process.argv;
      const written = await writeSiteHost(pool, realm, company, host, language);
      process.stdout.write(`STAFF_SITE_HOST ${JSON.stringify(written)}\n`);
    } finally {
      await pool.end();
    }
    return;
  }
  if (mode === 'file-room') {
    // FILE-ROOM-1: how much every company keeps in files, and how much it may.
    const { runFileRoomCommand } = await import('./staff-file-room.js');
    await runFileRoomCommand(realm, process.argv.slice(3), () =>
      databaseSetting('STAFF_INSTALLER_DATABASE_URL'),
    );
    return;
  }
  if (mode === 'erasing-settings' || mode === 'erasing-take-over') {
    // OUTSIDE-1, E: how long backups stay and where the copy outside stands; and
    // the step after a backup was put back.
    const { runErasingCommand } = await import('./staff-erasing.js');
    await runErasingCommand(mode, realm, process.argv.slice(3), () =>
      databaseSetting('STAFF_INSTALLER_DATABASE_URL'),
    );
    return;
  }
  if (mode === 'programs') {
    // PROGRAMS-SIGNED-1: a company's workflows, closed until the database says
    // otherwise (`code_open('programs')`). No setting here opens them.
    const { openStaffPrograms } = await import('./staff-programs.js');
    const programs = await openStaffPrograms({
      realm,
      workerDatabaseUrl: await databaseSetting(
        'STAFF_PROGRAMS_WORKER_DATABASE_URL',
      ),
      runtimeDatabaseUrl: await databaseSetting(
        'STAFF_PROGRAMS_RUNTIME_DATABASE_URL',
      ),
      report: (line) => process.stderr.write(line + '\n'),
    });
    await new Promise<void>((resolve) => {
      for (const signal of ['SIGINT', 'SIGTERM'] as const)
        process.once(signal, () => resolve());
    });
    await programs.close();
    return;
  }
  if (mode === 'decisions' || mode === 'activate') {
    const pool = new pg.Pool({
      connectionString: await databaseSetting('STAFF_ACTIVATION_DATABASE_URL'),
      max: 2,
    });
    try {
      const { runDecisionVerifier } = await import('./staff-decisions.js');
      const attempt = process.argv[3];
      if (mode === 'activate') check(attempt);
      const outcomes = await runDecisionVerifier(
        pool,
        realm,
        mode === 'activate' ? attempt : undefined,
      );
      process.stdout.write(JSON.stringify(outcomes) + '\n');
    } finally {
      await pool.end();
    }
    return;
  }
  if (mode === 'housekeeping') {
    // SIGNIN-CARE-1: what each job would find, before it is opened. Reads only.
    const { reportStaffHousekeeping } = await import('./staff-housekeeping.js');
    const report = await reportStaffHousekeeping(
      realm,
      () => setting('STAFF_PUBLISHING_DATABASE_URL'),
      process.env.STAFF_WORKFLOW_WORKER_DATABASE_URL,
    );
    process.stdout.write(JSON.stringify(report) + '\n');
    return;
  }
  if (mode === 'worker' || mode === 'activations') {
    // SIGNIN-CARE-1: none unless the deployment names it; a wrong name stops
    // the worker here.
    const { openStaffHousekeeping, staffHousekeeping } =
      await import('./staff-housekeeping.js');
    const asked = staffHousekeeping(process.env.STAFF_WORKER_HOUSEKEEPING);
    for (const refusal of asked.refused)
      process.stderr.write(
        'STAFF_HOUSEKEEPING_REFUSED ' + JSON.stringify(refusal) + '\n',
      );
    // OWNER-ACTIVATION-1: the staff worker. Each pass applies pending passkey
    // decisions on the verifier login, then makes independently approved
    // designs live through the publishing service (its own installer-owned
    // login; its storage worker on the materializer login, checked on open).
    // `worker` runs the pass on its loop; `activations` runs one pass.
    const verifier = new pg.Pool({
      connectionString: await databaseSetting('STAFF_ACTIVATION_DATABASE_URL'),
      // One more connection holds the review-request LISTEN (STAFF-DRAFTS-1).
      max: 3,
    });
    let closePublisher: (() => Promise<unknown>) | undefined;
    let closeSweeps: (() => Promise<unknown>) | undefined;
    let closeHousekeeping: (() => Promise<unknown>) | undefined;
    try {
      await assertPilotDatabase(
        verifier,
        'north_star_activation_verifier',
        realm,
      );
      const { openStaffPublisher, readStaffRelease } =
        await import('./staff-publisher.js');
      const upgrades = process.env.STAFF_WORKER_UPGRADES ?? 'activate';
      check(upgrades === 'activate' || upgrades === 'hold');
      const opened = await openStaffPublisher(
        await databaseSetting('STAFF_PUBLISHING_DATABASE_URL'),
        realm,
        verifier,
        await readStaffRelease(
          process.env.STAFF_AUTHORED_APPLICATION_FILE ??
            new URL('../../web/release/app.authored.json', import.meta.url)
              .pathname,
          compiledRelease ??
            new URL('../../web/release/app.compiled', import.meta.url).pathname,
        ),
        {
          logins: {
            ...(process.env.STAFF_WORKER_RUNTIME_DATABASE_URL && {
              runtime: process.env.STAFF_WORKER_RUNTIME_DATABASE_URL,
            }),
            ...(process.env.STAFF_MATERIALIZER_DATABASE_URL && {
              materializer: process.env.STAFF_MATERIALIZER_DATABASE_URL,
            }),
            ...(process.env.STAFF_MODULE_RUNTIME_DATABASE_URL && {
              moduleRuntime: process.env.STAFF_MODULE_RUNTIME_DATABASE_URL,
            }),
          },
        },
      );
      closePublisher = opened.close;
      const { runStaffWorkerPass, workerLogDetail } =
        await import('./staff-decisions.js');
      const worker = {
        verifier,
        publisher: opened.publisher,
        failures: new Map<
          string,
          { count: number; reason: string; owner?: string }
        >(),
        waits: new Map<string, number>(),
        // OWNER-SEAT-3, as changed by STAFF-APPROVAL-MERGE-1 (review L6): an
        // upgrade it could not stage is tried again by itself, after a
        // growing wait of at most 30 minutes (30 minutes once it prepared
        // storage), or at once when the live application changes.
        staging: new Map(),
        // The deployment may force upgrades off; otherwise the owner's
        // setting, stored with the company, decides (OWNER-ACTIVATION-3).
        upgrades: upgrades === 'activate',
      };
      const pass = async () => {
        const result = await runStaffWorkerPass(worker, realm);
        process.stdout.write(JSON.stringify(result) + '\n');
        // Refusals and failures announce themselves with their reasons.
        for (const outcome of result.activations)
          if (
            outcome.status !== 'SWAPPED_VERIFIED' &&
            outcome.status !== 'ALREADY_LIVE'
          )
            process.stderr.write(
              'STAFF_ACTIVATION_' +
                outcome.status +
                ' ' +
                JSON.stringify(outcome) +
                '\n',
            );
        // OWNER-SEAT-3: so does an upgrade that could not be staged (the
        // owner also reads it on Customize).
        for (const outcome of result.staged as { status?: string }[])
          if (outcome.status !== 'prepared')
            process.stderr.write(
              'STAFF_UPGRADE_STAGING_' +
                String(outcome.status).toUpperCase() +
                ' ' +
                JSON.stringify(outcome) +
                '\n',
            );
        return result.activations.some(
          (outcome) =>
            outcome.status === 'FAILED' || outcome.status === 'GAVE_UP',
        )
          ? 1
          : result.activations.some((outcome) => outcome.status === 'WAITING')
            ? 75
            : 0;
      };
      // STAFF-DRAFTS-1 (ruling 5, review R4): a review request wakes the loop
      // early through NOTIFY on a fixed channel with an empty payload. Any
      // database login can notify, so it is only a hint: at most one early
      // pass every few seconds, and the poll stays.
      const { STAFF_REVIEW_REQUEST_CHANNEL } =
        await import('@north-star/postgres-provider/customization-service');
      // STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review N5): a hint that arrives
      // during a pass is kept for the next wait, and a lost LISTEN connection
      // is reported and opened again before the next wait (the poll covers
      // the gap); an idle pool connection's error never ends the process.
      let hintPending = false;
      const keepHint = () => {
        hintPending = true;
      };
      let hinted = keepHint;
      verifier.on('error', (error) => {
        process.stderr.write(
          'STAFF_WORKER_CONNECTION_LOST ' +
            JSON.stringify({ reason: workerLogDetail(error) }) +
            '\n',
        );
      });
      let listener: pg.PoolClient | undefined;
      const listen = async () => {
        let client: pg.PoolClient | undefined;
        try {
          client = await verifier.connect();
          const held = client;
          held.on('error', (error) => {
            process.stderr.write(
              'STAFF_REVIEW_LISTEN_LOST ' +
                JSON.stringify({ reason: workerLogDetail(error) }) +
                '\n',
            );
            if (listener === held) listener = undefined;
            held.release(error);
          });
          held.on('notification', (message) => {
            if (message.channel === STAFF_REVIEW_REQUEST_CHANNEL) hinted();
          });
          await held.query(`LISTEN ${STAFF_REVIEW_REQUEST_CHANNEL}`);
          listener = held;
        } catch (error) {
          process.stderr.write(
            'STAFF_REVIEW_LISTEN_LOST ' +
              JSON.stringify({ reason: workerLogDetail(error) }) +
              '\n',
          );
          if (client && listener !== client)
            client.release(error instanceof Error ? error : true);
        }
      };
      if (mode === 'worker') await listen();
      if (mode === 'activations') {
        // One pass: 1 on a failure or give-up, 75 (try again) when waiting.
        // A one-shot run keeps no failure count between runs; only the
        // long-running `staff worker` gives an attempt up.
        process.exitCode = await pass();
        return;
      }
      const interval =
        1000 * Number(process.env.STAFF_WORKER_INTERVAL_SECONDS ?? '30');
      check(Number.isInteger(interval) && interval >= 1000);
      // TASKS-SURVIVE-3 (M4): the retention sweeps of confirmation grants
      // and Task journals run here, on the workflow worker login.
      // BATCH-249B: a sweep login that cannot connect stops the sweeps with
      // one plain line, never the activation worker.
      const { openStaffSweepsOrNone } = await import('./staff-sweeps.js');
      const sweeps = await openStaffSweepsOrNone(
        await databaseSetting('STAFF_PUBLISHING_DATABASE_URL'),
        process.env.STAFF_WORKFLOW_WORKER_DATABASE_URL,
        (line) => process.stderr.write(line),
      );
      closeSweeps = sweeps.close;
      const housekeeping = asked.jobs.length
        ? openStaffHousekeeping(
            asked,
            realm,
            await databaseSetting('STAFF_PUBLISHING_DATABASE_URL'),
            process.env.STAFF_WORKFLOW_WORKER_DATABASE_URL,
            (line) => process.stderr.write(line),
            workerLogDetail,
          )
        : undefined;
      closeHousekeeping = housekeeping?.close;
      let stopping = false;
      let wake = () => {};
      for (const signal of ['SIGINT', 'SIGTERM'])
        process.once(signal, () => {
          stopping = true;
          wake();
        });
      // A pass that throws (database unreachable, a decision unavailable) is
      // reported and retried with back-off up to ten intervals; the loop does
      // not end on it. Per-attempt failures are bounded inside the pass.
      let delay = interval;
      let lastPass = 0;
      while (!stopping) {
        housekeeping?.start();
        await sweeps.poll((line) => process.stderr.write(line));
        try {
          lastPass = Date.now();
          await pass();
          delay = interval;
        } catch (error) {
          process.stderr.write(
            'STAFF_WORKER_PASS_FAILED ' +
              JSON.stringify({
                reason: workerLogDetail(error),
                retryInMilliseconds: delay,
              }) +
              '\n',
          );
          delay = Math.min(delay * 2, interval * 10);
        }
        if (stopping) break;
        if (!listener) await listen();
        const wait = delay;
        await new Promise<void>((resolve) => {
          let timer = setTimeout(resolve, wait);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
          const pending = hintPending;
          hintPending = false;
          hinted = () => {
            // Rate limit: never sooner than a few seconds after the last pass.
            const early = Math.max(
              0,
              lastPass + STAFF_WORKER_HINT_SPACING_MILLISECONDS - Date.now(),
            );
            clearTimeout(timer);
            timer = setTimeout(resolve, early);
            hinted = () => {};
          };
          if (pending) hinted();
        });
        hinted = keepHint;
      }
      listener?.release();
    } finally {
      await closeHousekeeping?.();
      await closeSweeps?.();
      await closePublisher?.();
      await verifier.end();
    }
    return;
  }
  if (mode === 'assistant-chat') {
    // SIGNIN-KEY-1: the chat's own opening, with the company's agreement.
    const { setStaffChat } = await import('./staff-assistant.js');
    const revision = await setStaffChat(
      await databaseSetting('STAFF_INSTALLER_DATABASE_URL'),
      realm,
      {
        state: setting('STAFF_ASSISTANT_CHAT'),
        ruling: setting('STAFF_ASSISTANT_CHAT_RULING'),
        agreedOn: process.env.STAFF_ASSISTANT_CHAT_AGREED_ON,
        agreedByRole: process.env.STAFF_ASSISTANT_CHAT_AGREED_BY_ROLE,
      },
    );
    process.stdout.write(`STAFF_ASSISTANT_CHAT_SET ${String(revision)}\n`);
    return;
  }
  if (mode === 'assistant-limit') {
    // SIGNIN-KEY-1: what the assistant may cost this company in a month.
    const { setStaffAssistantLimit } = await import('./staff-assistant.js');
    const revision = await setStaffAssistantLimit(
      await databaseSetting('STAFF_INSTALLER_DATABASE_URL'),
      realm,
      // The owner's ruling of 2026-12-23: 50 until another figure is named.
      process.env.STAFF_ASSISTANT_MONTHLY_LIMIT_USD ?? '50',
      setting('STAFF_ASSISTANT_LIMIT_RULING'),
    );
    process.stdout.write(`STAFF_ASSISTANT_LIMIT_SET ${String(revision)}\n`);
    return;
  }
  if (mode === 'bootstrap' || mode === 'recover-owner') {
    const { bootstrapStaff } = await import('./staff-identity.js');
    const name = setting('STAFF_OWNER_NAME'),
      contact = setting('STAFF_VERIFIED_RECOVERY_CONTACT');
    const recovery =
      mode === 'recover-owner'
        ? {
            recover: setting('STAFF_OWNER_PRINCIPAL'),
            reason: setting('STAFF_RECOVERY_REASON'),
          }
        : undefined;
    const pool = new pg.Pool({
      connectionString: await databaseSetting('STAFF_INSTALLER_DATABASE_URL'),
      max: 1,
    });
    const file = await open(setting('STAFF_INVITATION_FILE'), 'wx', 0o600);
    try {
      const token = await bootstrapStaff(pool, realm, {
        name,
        contact,
        ...recovery,
      });
      await file.writeFile(
        realm.identityOrigin + '/enroll#invite=' + token + '\n',
      );
      await file.sync();
    } finally {
      await file.close();
      await pool.end();
    }
    process.stdout.write(
      'Enrollment invitation saved for attended delivery.\n',
    );
    return;
  }
  const tls = {
    key: await readFile(setting('STAFF_TLS_KEY_FILE')),
    cert: await readFile(setting('STAFF_TLS_CERT_FILE')),
  };
  const origin = new URL(
    mode === 'erp'
      ? realm.erpOrigin
      : mode === 'contact'
        ? contactRealm!.origin
        : realm.identityOrigin,
  );
  const rateKey =
    mode === 'contact' ? null : await readFile(setting('STAFF_RATE_KEY_FILE'));
  const trustedIngress = process.env.STAFF_TRUSTED_INGRESS_ADDRESSES?.split(
    ',',
  ).map((address) => address.trim());
  // Pinned receipt root kids (deployment configuration, never the DB).
  const receiptRoots = process.env.NORTHSTAR_RECEIPT_ROOT_KIDS
    ? setting('NORTHSTAR_RECEIPT_ROOT_KIDS')
        .split(',')
        .map((kid) => kid.trim())
    : [];
  check(receiptRoots.every((kid) => /^[0-9a-f]{64}$/u.test(kid)));
  let server, close: () => Promise<unknown>;
  if (mode === 'erp') {
    const { createPilotApplication } =
      await import('./pilot-composition-root.js');
    check(rateKey);
    // STAFF-DRAFTS-1: Customize drafting on this process's own runtime login
    // (no installer login); submitting asks the staff worker for a review.
    const { openStaffDraftingService, staffDraftingSetting } =
      await import('./staff-drafting.js');
    const draftingSetting = staffDraftingSetting(
      process.env.STAFF_ERP_DRAFTING,
    );
    const { readStaffRelease } = await import('./staff-publisher.js');
    const drafts =
      draftingSetting !== 'off'
        ? await openStaffDraftingService(
            await databaseSetting('STAFF_RUNTIME_DATABASE_URL'),
            realm,
            await readStaffRelease(
              process.env.STAFF_AUTHORED_APPLICATION_FILE ??
                new URL('../../web/release/app.authored.json', import.meta.url)
                  .pathname,
              compiledRelease ??
                new URL('../../web/release/app.compiled', import.meta.url)
                  .pathname,
            ),
            { storageReviews: draftingSetting === 'on' },
          )
        : undefined;
    // SIGNIN-PAGE-1: the Customize page, off unless the deployment asks.
    const { staffAssistantSetting, staffCustomizeSetting } =
      await import('./staff-customize.js');
    const customizing = staffCustomizeSetting(
      process.env.STAFF_ERP_CUSTOMIZE,
      Boolean(drafts),
    );
    // AI-NEW-RECORD-1: off unless the deployment asks for it and holds a key.
    const assistantFor = staffAssistantSetting(
      process.env.STAFF_ERP_ASSISTANT,
      customizing,
    );
    const { onOffSetting, openStaffAssistant } =
      await import('./staff-assistant.js');
    const chat = onOffSetting(process.env.STAFF_ERP_CHAT);
    // SIGNIN-KEY-1: every call is counted against the company's limit first.
    const assistant =
      (drafts && assistantFor.model) || chat
        ? await openStaffAssistant(
            await databaseSetting('STAFF_RUNTIME_DATABASE_URL'),
            provider,
            process.env.NORTH_STAR_CUSTOMIZE_MODEL,
          )
        : undefined;
    const app = await createPilotApplication({
      ...(drafts && { drafting: drafts.drafting }),
      ...(assistant &&
        assistantFor.model && {
          assistantModel: assistant.draftingModel('newRecord'),
        }),
      ...(drafts &&
        customizing && {
          customize: {
            ...drafts.customize,
            ...(assistant &&
              assistantFor.changes && {
                describe: assistant.draftingModel('change'),
              }),
          },
        }),
      ...(assistant && chat && { chat: assistant }),
      realm,
      // This server installs no additional per-query filters.
      queryPolicyNarrowing: 'none',
      contactEntry: Boolean(process.env.CONTACT_ORIGIN),
      receiptRootKids: receiptRoots,
      rateKey,
      ...(trustedIngress ? { trustedIngress } : {}),
      ...(process.env.STAFF_APPROVAL_DATABASE_URL
        ? { approvalDatabaseUrl: process.env.STAFF_APPROVAL_DATABASE_URL }
        : {}),
      ...confirmationGrantRowsSetting(process.env.STAFF_CONFIRMATION_GRANTS),
      ...(process.env.DOCUMENT_SCANNER_SOCKET ||
      process.env.DOCUMENT_SCANNER_POLICY_REVISION
        ? {
            scanner: {
              socketPath: setting('DOCUMENT_SCANNER_SOCKET'),
              policyRevision: setting('DOCUMENT_SCANNER_POLICY_REVISION'),
            },
          }
        : {}),
      runtimeDatabaseUrl: await databaseSetting('STAFF_RUNTIME_DATABASE_URL'),
      ...(process.env.STAFF_IDENTITY_CA_FILE
        ? { identityCa: await readFile(process.env.STAFF_IDENTITY_CA_FILE) }
        : {}),
    });
    server = createServer(tls, (req, res) => {
      app.server.emit('request', req, res);
    });
    close = () =>
      Promise.all([app.close(), drafts?.close(), assistant?.close()]);
  } else if (mode === 'contact') {
    check(contactRealm);
    const channelKey = await readFile(setting('CONTACT_CHANNEL_KEY_FILE'));
    const reader = survivePoolClientErrors(
      new pg.Pool({
        connectionString: await databaseSetting('CONTACT_READER_DATABASE_URL'),
        max: 4,
        statement_timeout: 10000,
      }),
    );
    try {
      check(
        (
          await reader.query(
            `SELECT current_user='north_star_contact' AND session_user=current_user
        AND NOT (rolsuper OR rolinherit OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
        AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid)
        AND platform.contact_realm_matches($1,$2,$3,$4,$5) AS ok FROM pg_roles r WHERE rolname=current_user`,
            [
              realm.tenantId,
              realm.environmentId,
              contactRealm.origin,
              contactRealm.rpId,
              contactRealm.generation,
            ],
          )
        ).rows[0]?.ok,
      );
      const scoped = {
        ...contactRealm,
        tenantId: realm.tenantId,
        environmentId: realm.environmentId,
      };
      // X14 slice 2: customer uploads exist only beside the staged scanner.
      const uploads = process.env.DOCUMENT_SCANNER_SOCKET
        ? contactUploads(
            scoped,
            reader,
            stagedScannerClient(
              setting('DOCUMENT_SCANNER_SOCKET'),
              setting('DOCUMENT_SCANNER_POLICY_REVISION'),
            ),
          )
        : undefined;
      server = createServer(
        tls,
        contactHandler(
          scoped,
          reader,
          contactBackchannel(
            realm.identityOrigin,
            channelKey,
            process.env.STAFF_IDENTITY_CA_FILE
              ? await readFile(process.env.STAFF_IDENTITY_CA_FILE)
              : undefined,
          ),
          trustedIngress,
          uploads,
          receiptRoots,
        ),
      );
      close = () => reader.end();
    } catch (error) {
      await reader.end();
      throw error;
    }
  } else {
    check(mode === 'identity' && rateKey);
    const pool = survivePoolClientErrors(
      new pg.Pool({
        connectionString: await databaseSetting('STAFF_IDENTITY_DATABASE_URL'),
        max: 6,
      }),
    );
    try {
      await assertPilotDatabase(pool, 'north_star_identity', realm);
      const { identityHandler } = await import('./staff-identity-http.js');
      const { StaffIdentity } = await import('./staff-identity.js');
      const contacts =
        contactRealm &&
        new ContactIdentity(
          pool,
          realm,
          contactRealm,
          new ContactInvitations(
            createPrivateKey(
              await readFile(setting('CONTACT_SIGNING_KEY_FILE')),
            ),
          ),
        );
      if (contacts) await contacts.assertProvisioned();
      const channel =
        contacts && (await readFile(setting('CONTACT_CHANNEL_KEY_FILE')));
      if (channel) check(channel.length >= 32);
      const identity = new StaffIdentity(pool, realm, rateKey, contacts);
      server = createServer(
        tls,
        identityHandler(identity, trustedIngress, channel),
      );
      close = () => pool.end();
    } catch (error) {
      await pool.end();
      throw error;
    }
  }
  onlyFilesTakeLong(
    server,
    30000 + transferMilliseconds(DOCUMENT_BLOB_MAX_BYTES),
  );
  server.listen(
    Number(origin.port || 443),
    process.env.STAFF_BIND_ADDRESS ?? '127.0.0.1',
  );
  server.once('error', () => {
    process.stderr.write('Staff listener unavailable.\n');
    process.exitCode = 1;
    void close();
  });
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () =>
      server.close(() => {
        void close();
      }),
    );
}
void main().catch((error: unknown) => {
  process.stderr.write(
    // Named refusals carry sentences written for the operator (setting names,
    // never values); anything else gets the fixed setup line.
    // TIME-ZONE-DATA-1: a zone-data refusal is its own operator sentence.
    error instanceof ZoneDataOutOfDate ||
      // CODE-ROOM-1: which wall is missing, or what is in its reach.
      (error instanceof Error && error.name === 'RoomWallsMissing') ||
      error instanceof ProgramProcessRefusal ||
      error instanceof CompiledReleaseRefusal ||
      error instanceof StaffServicesRefusal
      ? `${error.message}\n`
      : 'Staff service setup refused. Check the configured realm, database role and protected files.\n',
  );
  process.exitCode = 1;
});
