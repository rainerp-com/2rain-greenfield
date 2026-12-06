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
let fragment;
const capture=()=>{if(location.hash){fragment=new URLSearchParams(location.hash.slice(1)); history.replaceState(null,'',location.pathname);}};
capture();addEventListener('hashchange',capture);
const form=document.querySelector('form'),status=document.querySelector('[role=status]'),button=form.querySelector('button');
const post=(path,body)=>fetch(path,{method:'POST',credentials:'same-origin',redirect:'error',headers:{'content-type':'application/json','x-contact-csrf':document.querySelector('meta[name=csrf]').content},body:JSON.stringify(body)});
form.addEventListener('submit',async e=>{
  e.preventDefault();capture();button.disabled=true;status.replaceChildren();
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
    const read=await post(location.pathname.replace('/task/','/read/'),{}); if(!read.ok) throw 0;
    const bytes=await read.blob(),url=URL.createObjectURL(bytes),a=document.createElement('a');
    a.href=url;a.download='published-update.pdf';a.textContent='Save this published update';status.append(a);a.click();
    status.append(document.createTextNode(' · Access receipt '+read.headers.get('x-access-receipt')));
  }catch{status.textContent='This request is unavailable. Contact the person who issued it.';}
  finally{button.disabled=false;}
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
        /^\/(task|read)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u.exec(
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
          title = contactTaskHeading(result.rows[0]?.task);
          if (isUploadTask(result.rows[0]?.task)) {
            check(uploads);
            await uploads.page(res, title, handle!, address[2]!);
            return;
          }
          action = 'Read published update';
        }
        res.setHeader('set-cookie', cookie(flowCookie, flow, 600));
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(
          `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="csrf" content="${csrf(task ? handle! : flow)}"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/contact.css"><script src="/contact.js" defer></script></head><body><main data-archetype="task"><h1>${escapeHtml(title)}</h1><p role="status"></p><form><button>${action}</button></form></main></body></html>`,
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
