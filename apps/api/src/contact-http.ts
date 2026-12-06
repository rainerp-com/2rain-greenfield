import { escapeHtml } from '../../web/src/html.js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { finished } from 'node:stream/promises';
import type pg from 'pg';
import { ContactTaskSchema } from '../../../packages/canonical-model/src/document-template-schema.js';
import {
  check,
  cookie,
  cookieValue,
  csrf,
  digest,
  json,
  opaque,
  readJson,
  sameOriginPost,
  secret,
  secureResponse,
  clientAddress,
} from './staff-protocol.js';
import type { ContactRealm } from './contact-identity.js';
import {
  contactUploadScript,
  isUploadTask,
  type ContactUploads,
} from './contact-upload-http.js';

const flowCookie = '__Host-contact-flow',
  sessionCookie = '__Host-contact-session';
const script = `
let fragment,reviewed,proofs;
const key=crypto.randomUUID();
const capture=()=>{if(location.hash){fragment=new URLSearchParams(location.hash.slice(1)); history.replaceState(null,'',location.pathname);}};
capture();addEventListener('hashchange',capture);
const form=document.querySelector('form'),status=document.querySelector('[role=status]');
const post=(path,body)=>fetch(path,{method:'POST',credentials:'same-origin',redirect:'error',headers:{'content-type':'application/json','x-contact-csrf':document.querySelector('meta[name=csrf]').content},body:JSON.stringify(body)});
const decided=r=>{status.textContent=(r.outcome==='approve'?'Approved':'Declined')+' · Decision receipt '+r.decision+' · '+r.decidedAt;
  form.querySelectorAll('[value=approve],[value=decline]').forEach(b=>b.remove());};
// A lost response or a reload shows the decision already stored for this invitation.
const stored=async()=>{if(!form.querySelector('[value=approve]'))return false;const r=await post(location.pathname.replace('/task/','/receipt/'),{});
  if(!r.ok)return false;decided(await r.json());return true;};
stored().catch(()=>false);
form.addEventListener('submit',async e=>{
  e.preventDefault();capture();form.querySelectorAll('button').forEach(b=>b.disabled=true);status.replaceChildren();
  try {
    const enroll=location.pathname==='/enroll', token=fragment?.get(enroll?'enroll':'invite');
    if(token){
      const start=await post('/begin',{token,enroll}); if(!start.ok) throw 0;
      const options=await start.json();
      const cred=enroll?await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)}):
        await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
      const finish=await post('/finish',{token,credential:cred.toJSON()});if(!finish.ok) throw 0;
      fragment=null;
      if(enroll){status.textContent='Passkey enrolled. Open the separate invitation to read your update.';form.hidden=true;return;}
      location.replace('/task/'+(await finish.json()).grant);return;
    }
    const choice=e.submitter?.value;
    if(choice==='approve'||choice==='decline'){
      if(!reviewed||!proofs?.[choice]){status.textContent='Review the issued version first.';return;}
      const sent=await post(location.pathname.replace('/task/','/decide/'),{choice,reviewed,key,proof:proofs[choice]});
      if(!sent.ok){if(await stored().catch(()=>false))return;
        if(sent.status===409&&(await sent.json()).review){reviewed=proofs=null;
          form.querySelectorAll('[value=approve],[value=decline]').forEach(b=>b.hidden=true);
          status.textContent='This review has expired. Press Review issued version to read it again, then decide.';return;}
        throw 0;}
      decided(await sent.json());return;
    }
    const read=await post(location.pathname.replace('/task/','/read/'),{}); if(!read.ok) throw 0;
    const bytes=await read.blob(),url=URL.createObjectURL(bytes),a=document.createElement('a');
    reviewed=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await bytes.arrayBuffer()))].map(b=>b.toString(16).padStart(2,'0')).join('');
    proofs={approve:read.headers.get('x-decision-approve'),decline:read.headers.get('x-decision-decline')};
    a.href=url;a.download='published-update.pdf';a.textContent='Save this published update';status.append(a);a.click();
    status.append(document.createTextNode(' · Access receipt '+read.headers.get('x-access-receipt')));
    if(proofs.approve&&proofs.decline) form.querySelectorAll('[value=approve],[value=decline]').forEach(b=>b.hidden=false);
  }catch{status.textContent='This request is unavailable. Contact the person who issued it.';}
  finally{form.querySelectorAll('button').forEach(b=>b.disabled=false);}
});`;
const style =
  'body{max-width:32rem;margin:3rem auto;padding:0 1rem;font:1rem/1.5 system-ui}button{min-height:48px;width:100%;font:inherit}form{position:sticky;bottom:1rem}';
export type ContactVerification = (
  path: '/contact/begin' | '/contact/finish',
  input: Record<string, unknown>,
) => Promise<Record<string, unknown>>;

export function contactTaskHeading(descriptor: unknown): string {
  return ContactTaskSchema.parse(descriptor).decision.label;
}

export function contactHandler(
  realm: ContactRealm & { tenantId: string; environmentId: string },
  reader: pg.Pool,
  verification: ContactVerification,
  ingress: readonly string[] = [],
  uploads?: ContactUploads,
) {
  const source = clientAddress(ingress);
  let reads = 0;
  return async (req: IncomingMessage, res: ServerResponse) => {
    secureResponse(res);
    try {
      check(req.headers.host === new URL(realm.origin).host);
      const path = req.url;
      // X14 slice 2: a Submit files grant posts its file bytes, not JSON.
      const upload =
        /^\/upload\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u.exec(
          path ?? '',
        );
      if (upload && uploads) {
        sameOriginPost(req, realm.origin);
        await uploads.upload(req, res, upload[1]!);
        return;
      }
      if (req.method === 'GET' && path === '/contact-upload.js' && uploads) {
        res.setHeader('content-type', 'text/javascript');
        res.end(contactUploadScript);
        return;
      }
      const address =
        /^\/(task|read|decide|receipt)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u.exec(
          path ?? '',
        );
      if (req.method === 'GET') {
        if (path === '/contact.js' || path === '/contact.css') {
          const js = path.endsWith('.js');
          res.setHeader('content-type', js ? 'text/javascript' : 'text/css');
          res.end(js ? script : style);
          return;
        }
        check(path === '/' || path === '/enroll' || address?.[1] === 'task');
        const flow = secret(),
          handle = cookieValue(req.headers.cookie, sessionCookie);
        const task = address?.[1] === 'task';
        check(!task || handle);
        let title =
          path === '/enroll'
            ? 'Enroll your contact passkey'
            : 'Open your published update';
        let action =
          path === '/enroll' ? 'Create passkey' : 'Continue with passkey';
        let decide = false;
        if (task) {
          const result = await reader.query<{ task: unknown }>(
            'SELECT task FROM platform.contact_task($1,$2,$3,$4,$5)',
            [
              realm.tenantId,
              realm.environmentId,
              digest(handle!),
              realm.generation,
              address[2],
            ],
          );
          const descriptor = ContactTaskSchema.parse(result.rows[0]?.task);
          title = descriptor.decision.label;
          if (isUploadTask(descriptor)) {
            check(uploads);
            await uploads.page(res, title, handle!, address[2]!);
            return;
          }
          decide = descriptor.primaryAction.operation === 'decideIssuedVersion';
          action = decide ? 'Review issued version' : 'Read published update';
        }
        res.setHeader('set-cookie', cookie(flowCookie, flow, 600));
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(
          `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="csrf" content="${csrf(task ? handle! : flow)}"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/contact.css"><script src="/contact.js" defer></script></head><body><main data-archetype="task"><h1>${escapeHtml(title)}</h1><p role="status"></p><form><button value="read">${action}</button>${decide ? '<button value="approve" hidden>Approve this version</button><button value="decline" hidden>Decline this version</button>' : ''}</form></main></body></html>`,
        );
        return;
      }
      sameOriginPost(req, realm.origin);
      const flow = cookieValue(req.headers.cookie, flowCookie);
      const input = await readJson(req);
      if (address?.[1] === 'read') {
        const handle = cookieValue(req.headers.cookie, sessionCookie);
        check(
          handle &&
            req.headers['x-contact-csrf'] === csrf(handle) &&
            !Object.keys(input).length,
        );
        if (reads >= 2) {
          res.statusCode = 429;
          res.end();
          return;
        }
        reads++;
        try {
          // One autocommitted statement. PostgreSQL commits the access fact
          // before node-postgres resolves and the first byte can be written.
          const result = await reader.query<{ bytes: Buffer; receipt: string }>(
            'SELECT bytes,receipt FROM platform.contact_read($1,$2,$3,$4,$5)',
            [
              realm.tenantId,
              realm.environmentId,
              digest(handle),
              realm.generation,
              address[2],
            ],
          );
          const row = result.rows[0];
          check(row);
          // X14 Decide: opening a decision issues one single-use challenge
          // per outcome, bound in PostgreSQL to this session, grant, issued
          // version and answer. Only their digests are stored.
          const approve = secret(),
            decline = secret();
          const opened = await reader.query<{ opened: boolean }>(
            'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7) AS opened',
            [
              realm.tenantId,
              realm.environmentId,
              digest(handle),
              realm.generation,
              address[2],
              digest(approve),
              digest(decline),
            ],
          );
          if (opened.rows[0]?.opened === true) {
            res.setHeader('x-decision-approve', approve);
            res.setHeader('x-decision-decline', decline);
          }
          res.setHeader('content-type', 'application/pdf');
          res.setHeader(
            'content-disposition',
            'attachment; filename="published-update.pdf"',
          );
          res.setHeader('x-access-receipt', row.receipt);
          if (res.destroyed) return;
          res.setTimeout(30000, () => res.destroy());
          res.end(row.bytes);
          await finished(res, { cleanup: true });
        } finally {
          reads--;
        }
        return;
      }
      if (address?.[1] === 'decide' || address?.[1] === 'receipt') {
        // X14 Decide: one outcome over the digest of the bytes the browser
        // reviewed, the server-issued challenge for that outcome and a retry
        // key. The grant, record and move are resolved in PostgreSQL from the
        // session alone. `receipt` reloads a stored decision after a lost
        // response or a refused retry.
        const handle = cookieValue(req.headers.cookie, sessionCookie);
        const receipt = address[1] === 'receipt';
        check(
          handle &&
            req.headers['x-contact-csrf'] === csrf(handle) &&
            (receipt
              ? !Object.keys(input).length
              : Object.keys(input).sort().join(',') ===
                  'choice,key,proof,reviewed' &&
                (input.choice === 'approve' || input.choice === 'decline') &&
                typeof input.reviewed === 'string' &&
                /^[0-9a-f]{64}$/u.test(input.reviewed) &&
                typeof input.proof === 'string' &&
                /^[a-zA-Z0-9_-]{43}$/u.test(input.proof) &&
                typeof input.key === 'string' &&
                /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(
                  input.key,
                )),
        );
        const scope = [
          realm.tenantId,
          realm.environmentId,
          digest(handle),
          realm.generation,
          address[2],
        ];
        const result = await reader.query<{
          decision: string;
          outcome: string;
          decided_at: Date;
        }>(
          receipt
            ? 'SELECT decision,outcome,decided_at FROM platform.contact_decision_receipt($1,$2,$3,$4,$5)'
            : 'SELECT decision,outcome,decided_at FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          receipt
            ? scope
            : [
                ...scope,
                input.key,
                input.choice,
                input.reviewed,
                digest(input.proof as string),
              ],
        );
        const row = result.rows[0];
        if (!row && !receipt) {
          // Only this session's own used or expired challenge asks for a new
          // review; every other refusal stays the generic one.
          const spent = await reader.query<{ spent: boolean }>(
            'SELECT platform.contact_decision_challenge_spent($1,$2,$3,$4,$5,$6) AS spent',
            [...scope, digest(input.proof as string)],
          );
          if (spent.rows[0]?.spent) {
            res.statusCode = 409;
            json(res, { review: true });
            return;
          }
        }
        check(row);
        json(res, {
          decision: row.decision,
          outcome: row.outcome,
          decidedAt: row.decided_at.toISOString(),
        });
        return;
      }
      check(flow && req.headers['x-contact-csrf'] === csrf(flow));
      check(path === '/begin' || path === '/finish');
      const keys = Object.keys(input).sort().join(',');
      check(
        path === '/begin'
          ? keys === 'enroll,token' && typeof input.enroll === 'boolean'
          : keys === 'credential,token',
      );
      const result = await verification(
        path === '/begin' ? '/contact/begin' : '/contact/finish',
        { ...input, flow, source: source(req) },
      );
      if (path === '/finish' && 'session' in result) {
        res.setHeader('set-cookie', [
          cookie(sessionCookie, opaque(result.session), 86400),
          cookie(flowCookie, '', 0),
        ]);
        json(res, { grant: result.grant });
        return;
      }
      json(res, result);
    } catch {
      if (!res.headersSent) {
        res.statusCode = 403;
        json(res, { message: 'This request is unavailable.' });
      } else res.destroy();
    }
  };
}
