import { getHeapStatistics } from 'node:v8';

import {
  UNTRUSTED_DEFINITION_SANDBOX_CAPS,
  type UntrustedDefinitionSandboxAttestation,
} from '@north-star/compiler';

import { workOutLiveChange } from './live-change.js';
import { parseSerializedRelease } from './release-envelope.js';
import { compileChain } from './sandbox-chain.js';
import {
  SANDBOX_PROTOCOL_VERSION,
  sayStarted,
  type LiveChangeRequest,
  type SandboxRequest,
} from './sandbox.js';

/**
 * The isolated compile worker. It is the ONLY code that declares the
 * untrusted-definition sandbox attestation, and it declares only what it
 * observes about its own process: that a parent holds its IPC channel, that it
 * was started with an explicit heap ceiling, what that ceiling is, and the wall
 * clock its runner will kill it at. Anything else and it refuses to compile.
 */
const observed = observeSandbox();

process.once('message', (message: unknown) => {
  const reply = (body: Record<string, unknown>) => {
    process.send?.({ protocol: SANDBOX_PROTOCOL_VERSION, ...body }, () => {
      process.exit(0);
    });
  };
  if (typeof observed === 'string') {
    reply({ environmentRefusal: observed });
    return;
  }
  const envelope = message as {
    protocol?: unknown;
    kind?: unknown;
    request?: SandboxRequest | LiveChangeRequest;
  };
  if (
    envelope.protocol !== SANDBOX_PROTOCOL_VERSION ||
    envelope.kind !== 'compile' ||
    !envelope.request
  ) {
    reply({
      environmentRefusal: 'the request is outside the sandbox protocol',
    });
    return;
  }
  const { request } = envelope;
  if ('liveChange' in request) {
    const { normalizedDefinitionBytes } = parseSerializedRelease(request.tip);
    reply({
      response: workOutLiveChange(request.liveChange, {
        ...request.input,
        tip: normalizedDefinitionBytes,
      }),
    });
    return;
  }
  reply({ response: compileChain(request, observed) });
});
sayStarted();

function observeSandbox(): UntrustedDefinitionSandboxAttestation | string {
  if (typeof process.send !== 'function') {
    return 'the sandbox worker runs only under a parent that holds its IPC channel';
  }
  if (
    !process.execArgv.some((argument) =>
      argument.startsWith('--max-old-space-size='),
    )
  ) {
    return 'the sandbox worker requires an explicit heap ceiling';
  }
  const heapLimitBytes = getHeapStatistics().heap_size_limit;
  const wallClockLimitMilliseconds = Number(
    process.env.NORTH_STAR_SANDBOX_WALL_CLOCK_MS,
  );
  if (
    heapLimitBytes > UNTRUSTED_DEFINITION_SANDBOX_CAPS.maximumHeapLimitBytes ||
    !Number.isSafeInteger(wallClockLimitMilliseconds) ||
    wallClockLimitMilliseconds <= 0 ||
    wallClockLimitMilliseconds >
      UNTRUSTED_DEFINITION_SANDBOX_CAPS.maximumWallClockLimitMilliseconds
  ) {
    return 'the sandbox worker limits exceed the untrusted-definition caps';
  }
  // The worker enforces its own wall clock too, in case the runner's is lost.
  setTimeout(() => process.exit(70), wallClockLimitMilliseconds).unref();
  return {
    heapLimitBytes,
    kind: 'processIsolatedCompile',
    wallClockLimitMilliseconds,
  };
}
