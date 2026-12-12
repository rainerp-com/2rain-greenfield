#!/usr/bin/env node
// AI-EMPLOYEE-S1: the owner's AI-employee decisions against a running local demo
// (`corepack pnpm dev`), as the demo Manager. Dev only; the settings screen is S6.
//
//   node scripts/dev/ai-employee.mjs <app url> list
//   node scripts/dev/ai-employee.mjs <app url> create <name>
//   node scripts/dev/ai-employee.mjs <app url> role <employee id> <role key> [company id]
//   node scripts/dev/ai-employee.mjs <app url> unrole <employee id> <role key> [company id]
//   node scripts/dev/ai-employee.mjs <app url> stop|resume|retire <employee id>
//   node scripts/dev/ai-employee.mjs <app url> preset <employee id|default> recommended|default
//
// The server decides: only an owner (the demo Manager) is allowed, never an AI.
import process from 'node:process';
import { URL } from 'node:url';

const [url, command, ...rest] = process.argv.slice(2);
const bodies = {
  list: () => ({ op: 'list' }),
  create: ([name]) => ({ op: 'create', name }),
  role: ([employee, roleKey, companyId]) => ({
    op: 'assignRole',
    employee,
    roleKey,
    companyId,
  }),
  unrole: ([employee, roleKey, companyId]) => ({
    op: 'revokeRole',
    employee,
    roleKey,
    companyId,
  }),
  stop: ([employee]) => ({ op: 'stop', employee }),
  resume: ([employee]) => ({ op: 'resume', employee }),
  retire: ([employee]) => ({ op: 'retire', employee }),
  preset: ([employee, preset]) => ({
    op: 'settings',
    employee: employee === 'default' ? null : employee,
    preset,
  }),
};
if (!url || !bodies[command]) {
  process.stderr.write(
    'usage: node scripts/dev/ai-employee.mjs <app url> list|create|role|unrole|stop|resume|retire|preset ...\n',
  );
  process.exit(2);
}
const origin = new URL(url).origin;
const response = await globalThis.fetch(`${origin}/?assistant=employee-admin`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-northstar-assistant': '1',
    origin,
    cookie: 'northstar-demo-actor=manager',
  },
  body: JSON.stringify(bodies[command](rest)),
});
process.stdout.write(`${response.status} ${await response.text()}\n`);
process.exitCode = response.ok ? 0 : 1;
