/**
 * MAIL-2 on PostgreSQL: the world of mailbox-world.ts with a mailbox that is
 * READ, a mail server of the tests' own that holds messages, and the product's
 * reading process on its own login.
 */
import { randomUUID } from 'node:crypto';

import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { fileIntake } from '../../packages/postgres-provider/src/file-intake.js';
import { sealSecret } from '../../packages/postgres-provider/src/connector-secrets.js';
import { MAIL_READER_LOGIN } from '../../packages/postgres-provider/src/mail-outbox-work.js';
import {
  registerMailReadingWork,
  type MailReadingOptions,
} from '../../packages/postgres-provider/src/mail-reading-work.js';
import { COMPANY } from '../agent/agent-world.js';
import type { EmailWorld } from './document-email-world.js';
import { keyringOf, PASSWORD, type MailboxWorld } from './mailbox-world.js';
import {
  openStandInReadingServer,
  READ_HOST,
} from './stand-in-reading-server.js';

export const BILLS = 'bills@harbour.example';
/** Says of every file that it is clean; a test may take another. */
export const cleanScanner = {
  scan: ({ digest }: { readonly digest: string }) =>
    Promise.resolve({ clean: true, digest }),
};

export interface ReceivedRow {
  readonly message_id: string;
  readonly mailbox: string;
  readonly from_address: string | null;
  readonly from_name: string | null;
  readonly subject: string | null;
  readonly words: string | null;
  readonly notes: readonly string[];
  readonly sender_check: string;
  readonly automatic: boolean;
  readonly from_own: boolean;
  readonly other_sender: boolean;
  readonly record_id: string | null;
  readonly files:
    | readonly {
        readonly name: string | null;
        readonly size: number;
        readonly why: string | null;
      }[]
    | null;
  readonly more_files: number;
  readonly blanked: boolean;
  readonly copy_of: string | null;
  readonly before_passkey: boolean;
}

export async function openReadingWorld(
  w: EmailWorld,
  m: MailboxWorld,
  connection: object,
) {
  const { user, host, port, database } = connection as Record<string, unknown>;
  const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
  const [tenantId, environmentId] = w.scope as [string, string, string];
  const readerPool = rolePool(databaseUrl, MAIL_READER_LOGIN, 10);
  const modulePool = rolePool(databaseUrl, 'north_star_module_runtime', 2);
  const server = await openStandInReadingServer({ user: BILLS });
  const keyring = keyringOf('mail-read-1');
  if (keyring.status !== 'ready') throw new Error('no key');
  const sealed = (
    connectionId: string,
    company: string,
    version: number,
    password = PASSWORD,
  ) => {
    const { kekId, nonce, ciphertext } = sealSecret(
      keyring.keyring,
      {
        tenantId,
        environmentId,
        companyId: company,
        connectionId,
        slot: 'password',
      },
      version,
      password,
    );
    return [kekId, nonce, ciphertext];
  };
  const fillIn = async (
    over: Readonly<Record<string, unknown>> = {},
    company: string = COMPANY,
    principal = m.manager,
  ) => {
    const id = randomUUID();
    await m.as(principal, 'SELECT platform.mail_box_put($1,$2,$3,$4,$5,$6)', [
      company,
      id,
      {
        address: BILLS,
        host: READ_HOST,
        port: '993',
        user: BILLS,
        keepDays: '365',
        roomGb: '5',
        ...over,
      },
      ...sealed(id, company, 1),
    ]);
    return id;
  };
  const connect = async (
    over?: Readonly<Record<string, unknown>>,
    company: string = COMPANY,
  ) => {
    const id = await fillIn(over, company);
    await m.signer.sign(company, id);
    return id;
  };
  const logs: string[] = [];
  const worker = (options: Partial<MailReadingOptions> = {}) =>
    registerMailReadingWork({
      keyring,
      intake: fileIntake(cleanScanner),
      dialler: server.dialler,
      report: (line) => logs.push(line),
      ...options,
    })(readerPool);
  /** What a person is given of a company's mail, as the lists ask it. */
  const received = async (
    principal: string,
    company: string = COMPANY,
  ): Promise<readonly ReceivedRow[]> => {
    const client = await modulePool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [tenantId, environmentId, principal],
      );
      const { rows } = await client.query<ReceivedRow>(
        'SELECT * FROM north_star_internal.mail_in_read($1,NULL,NULL,NULL) ORDER BY came_at, message_id',
        [company],
      );
      return rows;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  return {
    server,
    keyring,
    readerPool,
    sealed,
    fillIn,
    connect,
    logs,
    worker,
    received,
    /** Every mailbox wants a look now. */
    due: () =>
      w.pool.query(
        "UPDATE platform.mailbox_looks SET due_at = clock_timestamp() - interval '1 second'",
      ),
    /** One look at every mailbox, whenever the last one was. */
    async look(options?: Partial<MailReadingOptions>) {
      await this.due();
      await worker(options).poll();
    },
    /** One statement as the reading login, in this customer's scope. */
    async asReader<T extends object>(
      text: string,
      values: readonly unknown[] = [],
    ): Promise<readonly T[]> {
      const client = await readerPool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
          [tenantId, environmentId],
        );
        const { rows } = await client.query<T & Record<string, unknown>>(text, [
          ...values,
        ]);
        await client.query('COMMIT');
        return rows;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      await Promise.all([readerPool.end(), modulePool.end()]);
      await server.close();
    },
  };
}
export type ReadingWorld = Awaited<ReturnType<typeof openReadingWorld>>;

/** A made-up email as a stranger's program writes it. */
export const email = (
  over: {
    readonly from?: string | null;
    readonly subject?: string | null;
    readonly id?: string;
    readonly date?: Date | null;
    readonly head?: readonly string[];
    readonly words?: string;
    readonly files?: readonly {
      readonly name: string;
      readonly type?: string;
      readonly bytes: Buffer;
    }[];
  } = {},
): Buffer => {
  const {
    from = 'Ada Vale <ada@clinic.example>',
    subject = 'Two crates',
    id = randomUUID(),
    date = new Date(),
    head = [],
    words = 'Please send two crates.',
    files = [],
  } = over;
  return Buffer.from(
    [
      ...head,
      ...(from === null ? [] : [`From: ${from}`]),
      `To: ${BILLS}`,
      ...(subject === null ? [] : [`Subject: ${subject}`]),
      ...(date === null ? [] : [`Date: ${date.toUTCString()}`]),
      `Message-ID: <${id}@clinic.example>`,
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="edge"',
      '',
      '--edge',
      'Content-Type: text/plain; charset=utf-8',
      '',
      words,
      ...files.flatMap(({ name, type = 'application/pdf', bytes }) => [
        '--edge',
        `Content-Type: ${type}`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${name}"`,
        '',
        bytes.toString('base64'),
      ]),
      '--edge--',
      '',
    ].join('\r\n'),
    'latin1',
  );
};
