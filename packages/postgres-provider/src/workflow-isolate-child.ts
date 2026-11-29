import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import type { Duplex } from 'node:stream';

import type { WorkflowStepInput } from './workflow-isolate-worker.js';

export interface WorkflowProcessIdentity {
  readonly kind: 'isolation';
  readonly uid: number;
  readonly pid: number;
  readonly pidNamespace: number;
  readonly envCount: number;
  readonly extraFds: number;
  readonly dumpable: number;
}

export class WorkflowWatchdogExpired extends Error {
  constructor() {
    super('Workflow isolate watchdog expired');
  }
}
export type ArmWatchdog = (expire: () => void) => () => void;
export const startWatchdog: ArmWatchdog = (expire) => {
  const timer = setTimeout(expire, 500);
  return () => clearTimeout(timer);
};

const launcher = '/usr/local/libexec/northstar-workflow-launcher';

export function spawnWorkflowChild(command: string, args: string[]) {
  return spawn(command, args, {
    env: {},
    cwd: '/',
    stdio: ['pipe', 'ignore', 'ignore', 'pipe'],
  });
}

export function runTenantWorkflowChild(
  tenantId: string,
  step: WorkflowStepInput,
  watchdog?: ArmWatchdog,
) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(tenantId))
    throw new Error('Workflow guest requires a provisioned tenant');
  const status = readFileSync('/proc/self/status', 'utf8');
  if (
    !/^Uid:\s+([1-9]\d*)\s+\1\s+\1\s+\1$/m.test(status) ||
    !['CapInh', 'CapPrm', 'CapEff', 'CapAmb'].every((key) =>
      new RegExp('^' + key + ':\\s+0+$', 'm').test(status),
    )
  )
    throw new Error('Workflow supervisor requires an unprivileged account');
  const supervisorNamespace = statSync('/proc/self/ns/pid').ino;
  const child = spawnWorkflowChild('/usr/bin/sudo', ['-n', '--', launcher]);
  child.stdin!.on('error', () => {}); // early launcher refusal also closes IPC
  const result = superviseWorkflowChild(
    child,
    step,
    (identity) => {
      if (identity.pid !== 1 || identity.pidNamespace === supervisorNamespace)
        throw new Error('Workflow guest requires a private PID namespace');
      if (
        identity.uid === process.getuid!() ||
        identity.uid < 60000 ||
        identity.uid >= 65000
      )
        throw new Error('Workflow guest requires a separate tenant account');
    },
    watchdog,
  );
  child.stdin!.write(tenantId + '\n');
  return result;
}

/** The caller owns the launcher; the privileged monitor owns killing and
 * reaping the guest. A complete response and clean exit are both required. */
export async function superviseWorkflowChild(
  child: ChildProcess,
  step: WorkflowStepInput,
  checkIdentity: (identity: WorkflowProcessIdentity) => void,
  watchdog: ArmWatchdog = startWatchdog,
) {
  const ipc = child.stdio[3] as Duplex;
  const closed = new Promise<number | null>((resolve) =>
    child.once('close', resolve),
  );
  let cancel: (() => void) | undefined;
  let startup: NodeJS.Timeout | undefined;
  try {
    return await new Promise<{
      identity: WorkflowProcessIdentity;
      outcome: string;
    }>((resolve, reject) => {
      let identity: WorkflowProcessIdentity | undefined;
      let outcome: string | undefined;
      let buffer = '';
      startup = setTimeout(
        () => reject(new Error('Workflow isolate startup expired')),
        5000,
      );
      child.once('error', reject);
      ipc.once('error', reject);
      ipc.setEncoding('utf8');
      ipc.on('data', (chunk: string) => {
        try {
          buffer += chunk;
          if (buffer.length > 128 * 1024)
            throw new Error('Unexpected workflow isolate response');
          for (
            let end = buffer.indexOf('\n');
            end !== -1;
            end = buffer.indexOf('\n')
          ) {
            const message = JSON.parse(buffer.slice(0, end));
            buffer = buffer.slice(end + 1);
            if (
              !identity &&
              message?.kind === 'isolation' &&
              Number.isSafeInteger(message.pid) &&
              message.pid > 0 &&
              Number.isSafeInteger(message.pidNamespace) &&
              message.pidNamespace > 0 &&
              Number.isSafeInteger(message.uid) &&
              message.uid >= 0 &&
              message.extraFds === 0 &&
              message.envCount === 0 &&
              message.dumpable === 0
            ) {
              checkIdentity(message);
              identity = message;
              ipc.end(JSON.stringify(step) + '\n');
            } else if (
              identity &&
              !cancel &&
              outcome === undefined &&
              message?.kind === 'ready'
            ) {
              clearTimeout(startup);
              cancel = watchdog(() => reject(new WorkflowWatchdogExpired()));
            } else if (
              cancel &&
              outcome === undefined &&
              message?.kind === 'outcome' &&
              typeof message.outcome === 'string'
            ) {
              outcome = message.outcome;
              cancel();
              cancel = undefined;
              // A completed evaluation can still fail during guest teardown.
              startup = setTimeout(
                () => reject(new WorkflowWatchdogExpired()),
                5000,
              );
            } else throw new Error('Unexpected workflow isolate response');
          }
        } catch (error) {
          reject(error);
        }
      });
      void closed.then((code) => {
        if (code === 0 && identity && outcome !== undefined && !buffer)
          resolve({ identity, outcome });
        else
          reject(
            new Error(`Workflow isolate exited without an outcome (${code})`),
          );
      });
    });
  } finally {
    clearTimeout(startup);
    cancel?.();
    child.stdin?.destroy(); // signals the privileged monitor, including on timeout
    ipc.destroy();
    await closed;
  }
}
