import { resolve } from 'node:path'; import pg from 'pg'; import { writeFileSync } from 'node:fs';
import { loadMigrations, runMigrations } from './packages/postgres-provider/src/migrations.js';
const [dir,url,out]=process.argv.slice(2);
const pool=new pg.Pool({connectionString:url,max:1}); const c=await pool.connect();
try{ const r=await runMigrations(c, await loadMigrations(resolve(dir!))); console.log(dir,'applied',r.applied.length);
const q=await c.query(`SELECT p.oid::regprocedure::text AS f, pg_get_functiondef(p.oid) AS d, coalesce(p.proacl::text,'') AS a, pg_get_userbyid(p.proowner) o FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND p.prokind IN ('f','p') ORDER BY 1`);
writeFileSync(out!,JSON.stringify(Object.fromEntries(q.rows.map(r=>[r.f,r.d+'\n--acl '+r.a+' owner '+r.o])),null,0)); console.log(dir,q.rows.length,'functions'); }
catch(e){console.log(dir,'FAILED',(e as Error).message)} finally{c.release();await pool.end();}
