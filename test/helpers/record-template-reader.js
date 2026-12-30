"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertPersisted = assertPersisted;
exports.exercisePrecedingReader = exercisePrecedingReader;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_http_1 = require("node:http");
const node_events_1 = require("node:events");
const archived_customization_runtime_js_1 = require("./archived-customization-runtime.js");
const record_template_js_1 = require("../../packages/canonical-model/src/record-template.js");
// Update to the actual immediately preceding serving tip when the train is integrated.
const preceding = 'd8aad66b3e6ee6231b0580f2702c26d116f5a68c';
// Names what differs when a persisted release root disagrees with the
// archived compile: the normalized-definition paths and the artifacts held by
// only one side, so a CI red says which bytes changed.
function releaseDifference(row, archived) {
    const parse = (bytes) => {
        try {
            return JSON.parse(bytes.toString('utf8'));
        }
        catch {
            return bytes.toString('base64');
        }
    };
    const paths = [];
    const walk = (left, right, at) => {
        if (paths.length >= 25)
            return;
        if (JSON.stringify(left) === JSON.stringify(right))
            return;
        if (left &&
            right &&
            typeof left === 'object' &&
            typeof right === 'object') {
            const l = left, r = right;
            for (const key of new Set([...Object.keys(l), ...Object.keys(r)]))
                walk(l[key], r[key], at + '/' + key);
            return;
        }
        paths.push(at +
            ': ' +
            JSON.stringify(left)?.slice(0, 160) +
            ' != ' +
            JSON.stringify(right)?.slice(0, 160));
    };
    walk(parse(row.definition), parse(Buffer.from(archived.normalizedDefinitionBytesBase64, 'base64')), '');
    const persisted = new Set(Object.keys(row.artifacts));
    const expected = new Set(archived.artifacts.map((a) => String(a.contentHash)));
    const only = (a, b) => [...a].filter((h) => !b.has(h)).length;
    return JSON.stringify({
        definitionPaths: paths,
        artifactsOnlyPersisted: only(persisted, expected),
        artifactsOnlyArchived: only(expected, persisted),
        archivedKinds: archived.artifacts
            .filter((a) => !persisted.has(String(a.contentHash)))
            .map((a) => String(a.artifactKind))
            .slice(0, 10),
    });
}
async function assertPersisted(pool, releaseId, archived) {
    const { rows: [row], } = await pool.query(`
   SELECT r.content_hash AS root, d.desired_state AS definition, (
      SELECT jsonb_object_agg(b.content_hash,encode(b.canonical_bytes,'base64'))
      FROM platform.release_artifact_blobs b WHERE b.content_hash=r.content_hash OR EXISTS (
        SELECT FROM platform.tenant_release_artifact_links l WHERE
          (l.tenant_id,l.environment_id,l.release_id,l.content_hash,l.artifact_kind)=
          (r.tenant_id,r.environment_id,r.release_id,b.content_hash,b.artifact_kind))
   ) AS artifacts FROM platform.tenant_releases r JOIN platform.app_package_revisions d
     ON (r.tenant_id,r.app_package_revision_id)=(d.tenant_id,d.revision_id) WHERE r.release_id=$1`, [releaseId]);
    strict_1.default.ok(row);
    strict_1.default.equal(row.root, archived.releaseRoot, row.root === archived.releaseRoot ? '' : releaseDifference(row, archived));
    strict_1.default.equal(row.definition.toString('base64'), archived.normalizedDefinitionBytesBase64);
    // Compare identities first to keep a failing assertion from printing megabytes.
    strict_1.default.deepEqual(Object.keys(row.artifacts).sort(), archived.artifacts.map((a) => String(a.contentHash)).sort());
    for (const a of archived.artifacts) {
        strict_1.default.ok(Buffer.from(row.artifacts[String(a.contentHash)], 'base64').equals(Buffer.from(String(a.canonicalBytesBase64), 'base64')), String(a.contentHash));
    }
}
const probe = `
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {ObservabilityMetrics} from './packages/observability/src/index.ts';
import {rolePool,trustedContext} from './packages/postgres-provider/src/composed-application-runtime.ts';
import {PostgresRequestRuntimeViewService} from './packages/postgres-provider/src/request-runtime-view-service.ts';
import {composeServingGateways,readVerifiedServing,loadServingRelease} from './packages/postgres-provider/src/serving-gateways.ts';
import {AuthenticatedRequestRuntimeEntryAdapter} from './packages/runtime/src/request-runtime-view.ts';
import {AuthenticatedRequestEntryAdapter} from './packages/runtime/src/request-context.ts';
import {SEMANTIC_QUERY_REQUEST_VERSION} from './packages/runtime/src/semantic-query-gateway.ts';
import {parseCustomizationPatch} from './packages/customization/src/patch.ts';
const i=JSON.parse(await readFile(process.argv[2],'utf8'));
const pool=rolePool(i.databaseUrl,'north_star_runtime',2), ctx=await trustedContext(i.identity);
let loaderRefusal;
const boot=async()=>{
 const p=await readVerifiedServing(pool,ctx);
 const serving=await loadServingRelease(pool,ctx,p.releaseId);
 const gates=composeServingGateways(pool,pool,ctx,serving,new ObservabilityMetrics(),{providerErrorMappings:[],writeInvariants:[]});
 const loader=new PostgresRequestRuntimeViewService(pool);
 // Request entry redacts detailed loader diagnostics. Observe and rethrow the same error.
 const observedLoader={load:async context=>{
    try{return await loader.load(context);}catch(error){
      loaderRefusal={code:error.code,message:error.message,releaseId:(await readVerifiedServing(pool,context)).releaseId};
      throw error;
    }
 }};
 const entry=new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(async()=>i.identity),observedLoader,gates.policy);
 return ()=>entry.run({headers:{}},v=>gates.queryGateway.invoke(v,{schemaVersion:SEMANTIC_QUERY_REQUEST_VERSION,queryId:i.queryId,arguments:i.args}));
};
const rawParse=JSON.parse, hits=new Set();
let observed=new Set(i.hashes);
JSON.parse=function(text,...rest){
 if(typeof text==='string'){
   const hash=createHash('sha256').update(text).digest('hex');
   if(observed.has(hash)) hits.add(hash);
 }
 return rawParse.call(this,text,...rest);
};
try {
 const oldPatch=parseCustomizationPatch(i.patch);
 const query=await boot();
 const rows=(await query()).records.map(r=>r.recordId);
 assert.deepEqual(rows,[i.recordId]);
 assert.ok(hits.size>0,'compatible request actually decoded release bytes');
 const moved=await (await fetch(i.signal,{method:'POST'})).json();
 if(moved.error) throw Error(moved.error);
 observed=new Set(moved.hashes);
 async function refused(path){
   hits.clear();
   try {await path();return {outcome:'served'};} catch(e){
     return {outcome:'refused',code:e.code,message:e.message,decoded:hits.size};
   }
 }
 console.log(JSON.stringify({oldPatch,rows,hot:await refused(query),cold:await refused(boot),loaderRefusal,releaseId:moved.releaseId}));
}finally {JSON.parse=rawParse;await pool.end();}
`;
async function exercisePrecedingReader(input) {
    const { pool } = input;
    async function fingerprints(id) {
        const result = await pool.query(`SELECT encode(sha256(desired_state),'hex') hash FROM platform.app_package_revisions d
    JOIN platform.tenant_releases r ON (d.tenant_id,d.revision_id)=(r.tenant_id,r.app_package_revision_id) WHERE r.release_id=$1
    UNION SELECT encode(sha256(b.canonical_bytes),'hex') FROM platform.tenant_release_artifact_links l
    JOIN platform.release_artifact_blobs b USING(content_hash,artifact_kind) WHERE l.release_id=$1 AND l.artifact_kind='projectionChunk'`, [id]);
        strict_1.default.ok(result.rows.length > 3);
        return result.rows.map((r) => r.hash);
    }
    await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)(preceding, async (run) => {
        // ADR-0066 supplies a synthetic base without retired PO storage. The
        // archived binary must decode the actual compatible release bytes.
        await assertPersisted(pool, input.firstPartyId, input.firstPartyRelease);
        const hashes = await fingerprints(input.compatibleId);
        let activated;
        const moved = (0, node_http_1.createServer)((_request, response) => {
            void (async () => {
                activated = await input.declare();
                return { releaseId: activated, hashes: await fingerprints(activated) };
            })().then((body) => response.end(JSON.stringify(body)), (err) => response.end(JSON.stringify({ error: String(err) })));
        });
        moved.listen(0, '127.0.0.1');
        await (0, node_events_1.once)(moved, 'listening');
        try {
            const result = (await run(probe, {
                databaseUrl: input.databaseUrl,
                identity: input.identity,
                hashes,
                patch: input.patch,
                queryId: input.queryId,
                args: input.args,
                recordId: input.recordId,
                signal: 'http://127.0.0.1:' + String(moved.address().port),
            }));
            strict_1.default.deepEqual(result.rows, [input.recordId]);
            strict_1.default.equal(result.oldPatch.status, 'unsupported');
            strict_1.default.equal(result.oldPatch.missingCapability, 'addRecordTemplateBindingRevision');
            strict_1.default.ok(activated);
            strict_1.default.equal(result.releaseId, activated);
            strict_1.default.equal(result.hot.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
            strict_1.default.equal(result.hot.decoded, 0);
            strict_1.default.equal(result.cold.decoded, 0);
            strict_1.default.equal(result.loaderRefusal.releaseId, activated);
            for (const refusal of [result.loaderRefusal, result.cold]) {
                strict_1.default.equal(refusal.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.match(refusal.message, new RegExp('capability\\.(operation-catalog requires version ' +
                    String(record_template_js_1.RECORD_TEMPLATE_OPERATION_READER) +
                    '|surface-manifest requires version ' +
                    String(record_template_js_1.RECORD_TEMPLATE_READER) +
                    ')'));
            }
            strict_1.default.ok(result.cold.message.includes(activated));
        }
        finally {
            moved.close();
            await (0, node_events_1.once)(moved, 'close');
        }
    });
}
