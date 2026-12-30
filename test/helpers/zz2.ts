import { readFileSync } from 'node:fs';
const seen: any = {};
const f = JSON.parse(readFileSync('test/fixtures/change-kinds.json', 'utf8'));
console.log(Object.keys(f).slice(0, 5), JSON.stringify(f[Object.keys(f)[0]!]).slice(0, 300));
