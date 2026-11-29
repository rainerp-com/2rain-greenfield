import { base, compile } from './lib.js';
const t = Date.now();
const c = compile(base(), []);
console.log(c.status, Date.now() - t, c.status === 'compiled' ? '' : JSON.stringify(c.diagnostics).slice(0, 2000));
