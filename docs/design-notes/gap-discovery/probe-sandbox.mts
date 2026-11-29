// The real tenant path for the accepted layer-A chain: the Customize sandbox
// (separate bounded process), exactly as the Customize service compiles.
import { readFileSync } from 'node:fs';
import { readUnboundPermissionAcknowledgementFor } from '../../../apps/web/scripts/unbound-permission-acknowledgement.js';
import * as customization from '../../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../../packages/postgres-provider/src/composed-application-runtime.js';
import { authoredPath, base, run } from './lib.ts';
import { rentalSteps } from './rental.steps.ts';
import { distributorSteps } from './distributor.steps.ts';

const app = process.argv[2] ?? 'rental';
const { accepted } = run(app === 'rental' ? rentalSteps : distributorSteps, { compileA: false });
const tip = parseCompiledApplication(JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8'))).application;
const t = Date.now();
const result = await customization.compileInSandbox({
  acknowledgement: readUnboundPermissionAcknowledgementFor(authoredPath, 'northstar.app:package.application'),
  base: base(),
  chain: accepted as never,
  tip: customization.serializeRelease(tip),
  startAt: accepted.length - 1,
}, { wallClockLimitMilliseconds: 540_000, heapLimitMegabytes: 2048 } as never);
console.log(app, 'chain', accepted.length, 'sandbox', result.status, Date.now() - t, 'ms', result.status === 'compiled' ? '' : JSON.stringify(result).slice(0, 1500));
