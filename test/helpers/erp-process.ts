/**
 * TASKS-SURVIVE-DESIGN-1: one composed ERP server in a process of its own, on
 * a database another process already installed. `startErpProcess` spawns it
 * and resolves with its address once it listens; `kill` ends it at once
 * (SIGKILL: no shutdown hook runs, as when a host dies or a deploy replaces
 * it). Run directly, the module is the child: it reads the database address
 * and tenant from the environment and prints one READY line.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

export interface ErpProcess {
  readonly baseUrl: string;
  readonly child: ChildProcess;
  /** Everything the process wrote to stdout and stderr so far. */
  output(): string;
  kill(): Promise<void>;
}

export async function startErpProcess(
  databaseUrl: string,
  tenantSlug: string,
  /** TASKS-SURVIVE-2: the server's confirmation grant setting (default accept). */
  confirmationGrantRows: 'accept' | 'issue' = 'accept',
): Promise<ErpProcess> {
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      join(__dirname, 'erp-process.ts'),
      '--serve-erp-process',
    ],
    {
      env: {
        ...process.env,
        ERP_PROCESS_DATABASE_URL: databaseUrl,
        ERP_PROCESS_TENANT: tenantSlug,
        ERP_PROCESS_CONFIRMATION_GRANTS: confirmationGrantRows,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  // TASKS-SURVIVE-1: kept, so a test can say what the process printed; its
  // diagnostics still reach this process's stderr.
  const written: string[] = [];
  child.stderr!.on('data', (chunk: Buffer) => {
    written.push(chunk.toString('utf8'));
    process.stderr.write(chunk);
  });
  const exited = new Promise<void>((resolve) =>
    child.once('exit', () => resolve()),
  );
  const baseUrl = await new Promise<string>((resolve, reject) => {
    const lines = createInterface({ input: child.stdout! });
    lines.on('line', (line) => {
      written.push(`${line}\n`);
      const ready = /^ERP-PROCESS READY (\S+)$/u.exec(line);
      if (ready) resolve(ready[1]!);
    });
    child.once('exit', (code) =>
      reject(
        new Error(`ERP process exited before it listened: ${String(code)}`),
      ),
    );
  });
  return {
    baseUrl,
    child,
    output: () => written.join(''),
    async kill() {
      if (child.exitCode === null && child.signalCode === null)
        child.kill('SIGKILL');
      await exited;
    },
  };
}

if (process.argv.includes('--serve-erp-process')) {
  void import('../../apps/api/src/composition-root.js').then(
    async ({ startComposedApplication }) => {
      const app = await startComposedApplication({
        databaseUrl: process.env.ERP_PROCESS_DATABASE_URL!,
        port: 0,
        seedProfile: 'demo',
        tenantSlug: process.env.ERP_PROCESS_TENANT ?? 'order-entry',
        ...(process.env.ERP_PROCESS_CONFIRMATION_GRANTS === 'issue'
          ? { confirmationGrantRows: 'issue' as const }
          : {}),
      });
      process.stdout.write(`ERP-PROCESS READY ${app.baseUrl}\n`);
    },
  );
}
