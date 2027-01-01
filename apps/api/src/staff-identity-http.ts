import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { scoped } from './staff-identity.js';
import type { staffPeopleCheck } from './staff-people-check.js';
import {
  ContactRequestRefused,
  parseContactChoice,
} from './contact-identity.js';
import { verifyContactChannel } from './contact-channel.js';
import { escapeHtml } from '../../web/src/html.js';
import type { StaffIdentity } from './staff-identity.js';
import {
  StaffAccessRefused,
  StaffWaitRequired,
  clientAddress,
  check,
  cookie,
  cookieValue,
  csrf,
  json,
  opaque,
  readJson,
  sameOriginPost,
  secret,
  secureResponse,
  STAFF_STYLE,
  validateRealm,
} from './staff-protocol.js';
import {
  outsideHolderLine,
  selfGivenLine,
  waitSentence,
} from './staff-names.js';

const flowCookie = '__Host-identity-flow',
  idCookie = '__Host-identity-session';
const script = `
const form=document.querySelector('form');
const status=document.querySelector('[role=status]');
let reviewed;
let fragment=new URLSearchParams();
const takeFragment=()=>{
  if(!location.hash)return;
  fragment=new URLSearchParams(location.hash.slice(1));
  history.replaceState(null,'',location.pathname);
  status.replaceChildren();
  reviewed=undefined;
if(form.elements.contactAction){
  for(const key of ['company','definition','record','version','predecessor']){
    const val=fragment.get(key);if(form.elements[key])form.elements[key].value=val||'';
  }
  if(fragment.has('action'))form.elements.contactAction.value=fragment.get('action');
}
};
takeFragment();
window.addEventListener('hashchange',takeFragment);
const post=async(path,body)=>{
  const res=await fetch(path,{method:'POST',credentials:'same-origin',redirect:'error',
    headers:{'content-type':'application/json','x-erp-csrf':document.querySelector('meta[name=csrf]').content},body:JSON.stringify(body)});
  if(res.status===409){const refused=await res.json().catch(()=>null);if(refused&&typeof refused.message==='string')throw new Error(refused.message);}
  // STAFF-PICKERS-1: only the count of requests from this address says "wait".
  if(res.status===403){const refused=await res.json().catch(()=>null);if(refused&&refused.wait===true)throw Object.assign(new Error(refused.message),{wait:true});}
  // Said after every refused sign-in alike, whether or not an account exists.
  if(!res.ok) throw new Error('Unable to verify this request. Open the page again to retry.'+(form.querySelector('button[value="signin"]')?' If you have tried several times, wait 15 minutes first.':''));
  return res.json();
};
// OWNER-SEAT-3: a decision the verifier refused says why, in plain words.
const reasons={'decision target unavailable':'the person can no longer be named or removed this way: their account or approval role changed after you reviewed it',
  'reviewed decision changed':'the terms changed after you reviewed them',
  // ROAD-SIGNED-1: the review was about the version that was live then.
  'another version went live':'something else went live after you reviewed it, so it is about a version that is not live any more',
  'decision authority refused':'you no longer have the authority to make this decision',
  'decision requires a separate approver':'nobody may decide about themself',
  // SOLE-OWNER-APPROVAL-1: a second approver appeared after the press.
  'decision waits for another approver':'someone else can approve changes now, so you cannot approve this alone any more',
  'release approver eligibility event must change current eligibility':'it would not change what this person may approve'};
// An unmapped reason is never shown raw (review F8).
// SIGNIN-YES-1: the same refusals, said about a step of a workflow.
const stepReasons={...reasons,'decision target unavailable':'this step no longer waits for you: it was decided, cancelled or changed, or you may no longer decide it',
  'decision requires a separate approver':'your own entry started this, and someone else can now approve it'};
// ANSWERS-SIGNED-1: the same words would be refused again, so it is sent anew.
const notApplied=(reason,kind)=>{if(reason==='reviewed text differs')
    return 'Not recorded, and nothing was approved or changed: the text you read is not the one that belongs to this change now. Whoever sent the change can withdraw it and send it for review again. If it is a new version of the application, tell whoever runs your application.';
  const known=kind==='workflow'?stepReasons:reasons;
  return 'Not applied, because '+(Object.hasOwn(known,reason||'')?known[reason]:'the decision was refused')+'. Review the decision again.';};
const ranOut='Not applied, because the confirmation expired before it was processed. Review the decision again.';
const recheck=async(proof)=>{
  if(!status.textContent.startsWith('Confirmed. Decision reference '+proof))return;
  const receipt=await post('/receipt',{reference:proof}).catch(()=>null);
  if(receipt&&receipt.refusal==='not-applied'&&status.textContent.startsWith('Confirmed. Decision reference '+proof))
    status.textContent=notApplied(receipt.reason,receipt.decision)+' Decision reference '+proof;
  // ANSWERS-SIGNED-1: nobody took it over while it was valid, and nobody can now.
  else if(receipt&&receipt.expired&&!receipt.decidedAt&&!receipt.refusal&&status.textContent.startsWith('Confirmed. Decision reference '+proof))
    status.textContent=ranOut+' Decision reference '+proof;
};
// OWNER-SEAT-3: pending decisions, then the people the owner may name (by
// name search, a page at a time; the last row says when more match).
const showChoices=async(after)=>{
  const choices=await post('/choices',{search:(form.elements.peopleSearch?.value||'').trim(),after});
  status.replaceChildren();
  if(!choices.length){status.textContent='No decisions available.';return;}
  for(const choice of choices){
    if(choice.kind==='more'){
      const note=document.createElement('p');note.textContent=choice.label;
      const next=document.createElement('button');next.type='button';next.textContent='Next people';
      next.addEventListener('click',()=>showChoices(choice.target).catch(()=>{status.textContent='Unable to list more people. Open the page again to retry.';}));
      status.append(note,next);continue;
    }
    const pick=document.createElement('button');pick.type='button';
    pick.textContent=choice.kind+' · '+choice.label;
    pick.addEventListener('click',()=>{
      // SIGNIN-YES-1: listed only while a signed-in store has the kind opened.
      if(choice.kind==='workflow'&&![...form.elements.kind.options].some(option=>option.value==='workflow'))
        for(const outcome of ['approve','decline']){const option=document.createElement('option');option.value='workflow';
          option.dataset.outcome=outcome;option.textContent='Decide a workflow step · '+outcome;form.elements.kind.append(option);}
      form.elements.kind.value=choice.kind;
      form.elements.targets.value=choice.target;form.elements.company.value=choice.company||'';
      reviewed=undefined;document.querySelector('#terms').replaceChildren();status.replaceChildren();});
    status.append(pick);
  }
};
// STAFF-PICKERS-1: choose the person, the contact and the company by name. A
// choice only fills in the IDs below; the words come back from the server for
// those IDs, and the passkey signs the IDs. The contact and the company are
// chosen in the ERP, so what is already chosen waits in this tab meanwhile.
const named=form.querySelector('[data-named]');
const onStaff=Boolean(form.elements.record&&form.elements.subject&&!form.elements.contactAction);
const store='staff-chosen:'+location.pathname;
let picks={};
const keep=()=>{sessionStorage.setItem(store,JSON.stringify(picks));};
const showPicks=()=>{
  if(!named)return;named.replaceChildren();
  for(const [label,pick] of [['Person',picks.person],[onStaff?'Contact':'Company',picks.record]]){
    if(!pick)continue;const p=document.createElement('p');p.textContent=label+': '+pick.name+' · '+(pick.detail?pick.detail+' · ':'')+(label==='Person'?'Staff ID ':'ID ')+pick.id;named.append(p);
  }
};
const recordField=()=>onStaff?form.elements.record:form.elements.company;
// The vouched name goes along only while the field still holds its ID.
const chosenFor=id=>picks.record&&picks.record.id===id?picks.record.sealed:undefined;
const clearReview=()=>{reviewed=undefined;const terms=document.querySelector('#terms');if(terms)terms.replaceChildren();
  const button=document.querySelector('[value=decision]');if(button)button.disabled=true;};
// A slower answer for an earlier choice never replaces the words on screen.
// Words already asked for the same choice are used once more by the press: the
// server compares them again before a passkey is asked for.
let asked=0,said;
const linkWords=action=>{
  const subject=form.elements.subject.value.trim(),record=form.elements.record.value.trim();
  const body={action,subject,record,chosen:chosenFor(record)},key=JSON.stringify(body);
  if(said&&said.key===key)return said.answer;
  const turn=++asked;said=undefined;
  const terms=document.querySelector('#terms');terms.replaceChildren();
  if(!subject||!record)return Promise.resolve(null);
  const answer=post('/link-review',body).then(result=>{
    if(turn!==asked)throw new Error('The choice changed. Check the words, then press again.');
    const p=document.createElement('p'),strong=document.createElement('strong');strong.textContent=result.words;p.append(strong);terms.replaceChildren(p);
    return {...body,reviewed:result.digest};
  });
  const mine=said={key,answer};answer.catch(()=>{if(said===mine)said=undefined;});
  return answer;
};
const companyRoles=async()=>{
  const company=form.elements.company.value.trim();
  const roles=await post('/company-roles',{company});
  status.replaceChildren();
  if(!roles.length){status.textContent='No staff roles available for this company.';return;}
  for(const role of roles){
    const pick=document.createElement('button');pick.type='button';pick.textContent=role.label;
    pick.addEventListener('click',()=>{
      const staff=form.elements.targets.value.trim().split(/[\\s,]+/)[0];
      form.elements.kind.value='grant';
      form.elements.targets.value=[staff,role.version].join('\\n');
      clearReview();
      status.textContent='Selected '+role.label+'. Review the terms before confirming.';
    });
    status.append(pick);
  }
};
const afterPick=async()=>{
  showPicks();
  if(onStaff){if(picks.person&&picks.record)await linkWords('link-record');return;}
  clearReview();
  if(form.elements.kind.value==='revoke'){status.textContent=picks.person&&picks.record?'Review the terms before confirming.':'';return;}
  if(picks.person&&picks.record)await companyRoles();
};
const showPeople=async after=>{
  const found=await post('/people',{search:form.elements.peopleSearch.value.trim(),after});
  status.replaceChildren();
  if(!found.people.length){status.textContent='Nobody to choose by that name. A person is listed here once they have enrolled their passkey. The owner and full approvers are not listed: type their Staff ID instead.';return;}
  for(const person of found.people){
    const pick=document.createElement('button');pick.type='button';pick.textContent=person.name+' · Staff ID '+person.id;
    pick.addEventListener('click',()=>{
      picks.person=person;keep();status.replaceChildren();
      if(onStaff)form.elements.subject.value=person.id;
      else{if(form.elements.kind.value!=='revoke')form.elements.kind.value='grant';form.elements.targets.value=person.id;}
      afterPick().catch(error=>{status.textContent=error.message;});
    });
    status.append(pick);
  }
  if(found.next){const next=document.createElement('button');next.type='button';next.textContent='Next people';
    next.addEventListener('click',()=>showPeople(found.next).catch(error=>{status.textContent=error.message;}));status.append(next);}
};
const takeChosen=async()=>{
  const sealed=fragment.get('chosen');if(!named)return;
  // Only a trip to the ERP and back keeps a choice; an earlier task's never
  // joins this one.
  if(!sealed){sessionStorage.removeItem(store);return;}
  fragment.delete('chosen');
  try{picks=JSON.parse(sessionStorage.getItem(store)||'{}')||{};}catch{picks={};}
  const name=await post('/chosen',{chosen:sealed});
  if(name.kind!==(onStaff?'contact':'company'))throw new Error('Choose '+(onStaff?'a contact':'a company')+' for this page.');
  picks.record={...name,sealed};keep();
  recordField().value=name.id;
  if(picks.person){if(onStaff)form.elements.subject.value=picks.person.id;
    else{if(picks.kind)form.elements.kind.value=picks.kind;else form.elements.kind.value='grant';form.elements.targets.value=picks.person.id;}}
  await afterPick();
};
const chosenOnLoad=()=>takeChosen().catch(error=>{status.textContent=error.wait?error.message:'That choice can no longer be used. Choose the name again.';});
if(named){
  chosenOnLoad();window.addEventListener('hashchange',chosenOnLoad);
  if(form.elements.kind)form.elements.kind.addEventListener('change',()=>{picks.kind=form.elements.kind.value==='revoke'?'revoke':undefined;keep();});
  if(onStaff)for(const input of [form.elements.subject,form.elements.record])
    input.addEventListener('change',()=>{linkWords('link-record').catch(()=>{});});
}
form.addEventListener('submit',async event=>{
  event.preventDefault();
  takeFragment();status.replaceChildren();
  const button=event.submitter;button.disabled=true;
  try {
    const action=button.value;
    if(action==='signout'||action==='signout-everywhere'){
      await post('/signout',{everywhere:action==='signout-everywhere'});sessionStorage.clear();
      status.textContent='Signed out.';return;
    }
    const fields=Object.fromEntries(new FormData(form));
    if(action==='contact-review'||action==='contact'){
      const fields=Object.fromEntries(new FormData(form));
      const voiding=fields.contactAction==='void-signature';
      const choice={action:fields.contactAction,company:fields.company,record:fields.record,definition:fields.definition,
        version:voiding?null:fields.version||null,predecessor:fields.predecessor||null,...(voiding?{reason:fields.reason.trim()}:{})};
      if(action==='contact-review'){
        reviewed=undefined;const result=await post('/contact-review',{choice});
        const terms=document.querySelector('#terms');terms.replaceChildren();
        for(const [label,value] of Object.entries({Action:result.terms.action,Company:result.terms.company,Recipient:[result.terms.recipientLabel,result.terms.recipient].filter(Boolean).join(' · '),
          Record:[result.terms.recordLabel,result.terms.record].filter(Boolean).join(' · '),Publication:result.terms.file,Version:result.terms.version,Requested:result.terms.request?.join(', '),Signature:result.terms.outcome,Reason:result.terms.receipt?.reason,Expires:new Date(result.deadline*1000).toISOString(),'Still open':result.terms.earlier?.map(e=>'The one sent on '+e.sent+' can still be read until '+e.until+'. Withdraw it if it should not be read.').join(' '),'Can be answered until':result.terms.answerHours==null?null:new Date((result.deadline-(result.terms.hours-result.terms.answerHours)*3600)*1000).toISOString()})){
          if(value==null)continue;const p=document.createElement('p');p.textContent=label+' · '+value;terms.append(p);
        }
        const consent=result.terms.consent;
        reviewed={choice,requestId:result.requestId,reviewed:result.reviewed,deadline:result.deadline,...(consent?{consent:{consentId:consent.consentId,revision:consent.revision}}:{})};document.querySelector('[value=contact]').disabled=false;return;
      }
      if(!reviewed||JSON.stringify(choice)!==JSON.stringify(reviewed.choice))throw new Error('Review the current terms.');
      const options=await post('/begin',{action,...reviewed});
      const credential=await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
      const result=await post('/finish',{credential:credential.toJSON()});reviewed=undefined;
      document.querySelector('[value=contact]').disabled=true;
      if(result.revoked){status.textContent='Customer access revoked.';return;}
      if(result.voided){status.textContent='Signature voided. Void receipt R-'+result.outcome.slice(0,8);return;}
      const out=document.createElement('input');out.readOnly=true;out.value=result.contactEnrollment||result.contactInvitation;
      out.setAttribute('aria-label',result.contactEnrollment?'Attended enrollment link':'Customer invitation');
      status.append(document.createTextNode(result.contactEnrollment?'Enroll the verified person during the attended handoff.':'Hand this invitation to the enrolled contact separately.'),out);
      return;
    }
    if(action==='receipt'){
      const receipt=await post('/receipt',{reference:fields.reference.trim()});
      status.textContent=receipt.refusal==='not-applied'?notApplied(receipt.reason,receipt.decision):receipt.refusal==='role-ceiling-changed'?'You no longer have permission to assign this role. Ask someone with permission to review the assignment.':
        receipt.refusal==='review-required'?'The staff assignment changed. Review the current assignment and confirm again.':
        receipt.decidedAt?'Decision recorded '+receipt.decidedAt+
        (receipt.attempts.length?' · Activation attempts '+receipt.attempts.join(', '):''):receipt.expired?ranOut:'Awaiting decision processing.';
      return;
    }
    if(action==='company-roles'){await companyRoles();return;}
    if(action==='people'){await showPeople('');return;}
    // SOLE-GIVER-1: the database says at the review whether nobody else can.
    if(action==='self'){
      picks.person={id:button.dataset.staff,name:'Yourself'};keep();
      form.elements.kind.value='grant';form.elements.targets.value=picks.person.id;
      await afterPick();
      if(!picks.record&&!form.elements.company.value.trim())status.textContent='Now choose the company by name.';
      else if(!picks.record)await companyRoles();
      return;}
    if(action==='choices'){await showChoices('');return;}
    if(action==='review'||action==='decision'){
      const selected=form.elements.kind.selectedOptions[0];
      const choice={kind:fields.kind,outcome:selected?.dataset.outcome,company:fields.company?.trim()||null,
        targets:fields.targets.trim().split(/[\\s,]+/),chosen:chosenFor(fields.company?.trim())};
      if(action==='review'){
        reviewed=undefined;
        const result=await post('/review',choice);
        const preview=document.querySelector('#terms');
        preview.replaceChildren();
        const terms=result.terms;
        const paragraph=(parent,label,value)=>{
          const title=document.createElement('dt'),detail=document.createElement('dd');
          title.textContent=label;
          detail.textContent=typeof value==='object'?JSON.stringify(value,null,2):String(value);
          parent.append(title,detail);
        };
        if(result.words){const p=document.createElement('p'),strong=document.createElement('strong');p.setAttribute('data-words','');strong.textContent=result.words;p.append(strong);preview.append(p);}
        if(result.links){const p=document.createElement('p');p.setAttribute('data-open-links','');p.textContent=result.links;preview.append(p);}
        if(result.counted){const p=document.createElement('p');p.setAttribute('data-outside-counted','');p.textContent=result.counted;preview.append(p);}
        if(result.off){const p=document.createElement('p');p.setAttribute('data-outside-off','');p.textContent=result.off;preview.append(p);}
        for(const words of result.staffWarnings||[]){const p=document.createElement('p');p.setAttribute('data-staff-warning','');p.textContent=words;preview.append(p);}
        const scope=document.createElement('dl');
        paragraph(scope,'Tenant',terms.tenant);paragraph(scope,'Environment',terms.environment);
        paragraph(scope,'Company',terms.company||'All companies');paragraph(scope,'Outcome',terms.outcome);preview.append(scope);
        let own=0,versions=0,backs=0;
        for(const item of terms.targets){
          const heading=document.createElement('h2'),facts=document.createElement('dl');
          heading.textContent=selected.textContent;
          preview.append(heading);
          // SOLE-OWNER-APPROVAL-1: the sole owner approves their own change.
          if(item.ownApproval){own+=1;if(item.upgrade)versions+=1;if(item.stepBack)backs+=1;
            const note=document.createElement('p');note.setAttribute('data-own-approval','');
            const strong=document.createElement('strong');
            // UPGRADE-REPAIR-1: a design reviewer approves no new version.
            // OWNER-WHEN-STUCK-1: one who made changes is there already.
            const stuck=item.ownApproval.reason==='owner-when-stuck';
            // ROAD-SIGNED-1: nor the way back from one.
            const ours=item.upgrade||(item.stepBack&&item.stepBack.version);
            const way=stuck?'name a second approver who has made no changes':ours?'name a second approver':'name a reviewer';
            strong.textContent=item.ownApproval.sentence.replace(new RegExp(way+'[.]$'),'');
            const link=document.createElement('a');link.href='/staff';link.textContent=way;
            note.append(strong,link,document.createTextNode('.'));
            // Review L8: naming a reviewer starts with inviting the person.
            const help=document.createElement('p');help.setAttribute('data-own-approval-help','');
            help.textContent=ours?'Invite the person on Staff first, then choose “Name second approver” here on Decisions. A design reviewer cannot approve '+(item.stepBack?'the step back from a new version.':'a new version.'):'Invite the person on Staff first, then name them a reviewer here on Decisions.';
            for(const maker of item.ownApproval.makers||[]){const line=document.createElement('span');line.setAttribute('data-own-approval-maker','');
              line.textContent=' '+(maker.name||maker.person)+' can approve new versions too, and made changes that this one carries.';help.append(line);}
            // Ruling 4: everyone who could approve and stopped counting in the last 30 days.
            for(const gone of item.ownApproval.departures||[]){const line=document.createElement('span');line.setAttribute('data-own-approval-departure','');
              line.textContent=' In the last 30 days '+(gone.name||gone.person)+' was '+gone.how+' by '+(gone.byName||gone.by||'an operator')+' at '+gone.at+'.';help.append(line);}
            if(item.ownApproval.draftedBy==='assistant')note.append(document.createTextNode(' The assistant drafted this change for you; it counts as your own.'));
            preview.append(note,help);}
          preview.append(facts);
          if(item.diff)paragraph(facts,'Proposed changes',item.diff);
          for(const [key,value] of Object.entries(item)){
            if(key!=='diff' && key!=='ownApproval' && key!=='stepBack' && value!==null)paragraph(facts,key.replace(/([a-z])([A-Z])/g,'$1 $2'),value);
          }
        }
        reviewed={...choice,reviewed:result.digest};
        const confirmButton=document.querySelector('[value=decision]');
        // Review L6: a batch with someone else's change as well names both.
        confirmButton.textContent=own===0?'Confirm with passkey':own===terms.targets.length?(versions===own?'Approve this new version myself':backs===own?'Approve my own step back':'Approve my own change'):'Approve, including my own change';
        confirmButton.disabled=false;
        return;
      }
      if(!reviewed || JSON.stringify(choice)!==JSON.stringify({kind:reviewed.kind,outcome:reviewed.outcome,company:reviewed.company,targets:reviewed.targets,chosen:reviewed.chosen}))
        throw new Error('Review the selected decisions again.');
      Object.assign(fields,reviewed);
    }
    if(action==='link-record'||action==='unlink-record'){const words=await linkWords(action);said=undefined;Object.assign(fields,words);}
    const invite=action==='decision'?null:fragment.get('invite');
    const options=await post('/begin',{...fields,action,invite,binding:fragment.get('binding')});
    if(options.staffWarnings){
      if(!window.confirm(options.staffWarnings.join('\\n\\n')+'\\n\\nContinue to your passkey?'))return;
      delete options.staffWarnings;
    }
    const credential=invite
      ? await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)})
      : await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
    const result=await post('/finish',{credential:credential.toJSON()});
    if(result.proof||action==='link-record'||action==='unlink-record'){sessionStorage.removeItem(store);picks={};showPicks();}
    if(result.proof){reviewed=undefined;status.textContent='Confirmed. Decision reference '+result.proof;
      // OWNER-SEAT-3: the staff worker applies it later; a refusal replaces this line.
      if(form.elements.reference){form.elements.reference.value=result.proof;
        for(const wait of [35000,95000,310000])setTimeout(()=>recheck(result.proof),wait);}
      return;}
    if(result.handoff){location.replace(document.body.dataset.erp+'/auth/callback#'+result.handoff);return;}
    if(result.enrolled){status.textContent='Passkey enrolled. ';const a=document.createElement('a');a.href=document.body.dataset.erp;a.textContent='Sign in to the ERP';status.append(a);return;}
    status.textContent=result.invite?'Hand this one-use enrollment link to the verified person.':action==='link-record'?'Record linked.':action==='unlink-record'?'Record unlinked.':'Account updated.';
    if(result.invite){const out=document.createElement('input');out.readOnly=true;out.setAttribute('aria-label','Enrollment link');
      out.value=location.origin+'/enroll#invite='+result.invite;status.append(out);}
    if(result.subject) status.append(document.createTextNode(' Staff ID '+result.subject));
  }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
});
const signIn=form.querySelector('button[value="signin"]');
if(signIn)signIn.disabled=false;`;
const pages: Record<string, [string, string]> = {
  '/': [
    'Staff sign-in',
    '<button value="signin" disabled>Sign in with a passkey</button>',
  ],
  '/enroll': [
    'Enroll your passkey',
    '<button value="enroll">Create a passkey</button>',
  ],
  '/customer-links': [
    'Customer access',
    `<label>Action<select name="contactAction"><option value="enroll-start">Enroll a verified contact</option><option value="recover">Recover a contact</option><option value="issue">Issue update</option><option value="reissue">Replace invitation</option><option value="revoke">Revoke access</option><option value="request-signature">Request signature</option><option value="void-signature">Void signature</option></select></label>
    <label>Company ID<input name="company" required></label><label>Record ID<input name="record" required></label><label>Customer link definition<input name="definition" required></label>
    <label>Published version ID<input name="version"></label><label>Previous invitation ID, or the signature receipt ID to void<input name="predecessor"></label><label>Reason for a void<input name="reason" maxlength="500"></label>
    <button value="contact-review">Review</button><section id="terms" aria-live="polite"></section><button value="contact" disabled>Confirm with passkey</button>`,
  ],
  '/decisions': [
    'Review a decision',
    '<section data-named aria-live="polite"></section><button value="review">Review terms</button><section id="terms" aria-live="polite"></section><button value="decision" disabled>Confirm with passkey</button><label>Decision reference<input name="reference"></label><button value="receipt" formnovalidate>Find receipt</button>',
  ],
  '/account': [
    'Manage sign-in',
    '<button value="spare">Enroll a spare passkey</button><label>Lost credential ID<input name="subject"></label><button value="revoke-key">Revoke lost passkey</button><button value="signout">Sign out</button><button value="signout-everywhere">Sign out everywhere</button><a href="/staff">Manage staff</a> <a href="/decisions">Review a decision</a>',
  ],
  '/staff': [
    'Manage staff',
    '<label>Staff name<input name="name" maxlength="120"></label><label>Verified recovery contact<input name="contact" maxlength="200"></label><button value="invite">Invite staff member</button><label>Search people by name<input name="peopleSearch" maxlength="64"></label><button value="people">Find people by name</button><section data-named aria-live="polite"></section><label>Staff ID<input name="subject"></label><label>Reason and attended notice reference<input name="reason" maxlength="200"></label><button value="recover">Recover staff account</button><button value="deactivate">Deactivate staff account</button><label>Record ID to link to this staff ID<input name="record"></label><a href="{erp}/?staff-names=contact">Choose the contact by name</a><section id="terms" aria-live="polite"></section><button value="link-record">Link record</button><button value="unlink-record">Unlink record</button>',
  ],
};

export function identityHandler(
  identity: StaffIdentity,
  trustedIngress: readonly string[] = [],
  contactChannelKey?: Buffer,
  // PEOPLE-1. No reader in staff-main. Only the isolated proof supplies it.
  checkPeople?: ReturnType<typeof staffPeopleCheck>,
) {
  const sourceOf = clientAddress(trustedIngress);
  const r = identity.realm;
  validateRealm(r);
  return async (req: IncomingMessage, res: ServerResponse) => {
    secureResponse(res);
    try {
      check(req.headers.host === new URL(r.identityOrigin).host);
      const url = new URL(req.url ?? '/', r.identityOrigin);
      check(url.origin === r.identityOrigin && !url.search);
      if (req.method === 'GET') {
        if (url.pathname === '/staff.js' || url.pathname === '/staff.css') {
          const js = url.pathname.endsWith('.js');
          res.setHeader('content-type', js ? 'text/javascript' : 'text/css');
          res.end(js ? script : STAFF_STYLE);
          return;
        }
        const page = Object.hasOwn(pages, url.pathname)
          ? pages[url.pathname]
          : undefined;
        if (!page) {
          res.statusCode = 404;
          res.end();
          return;
        }
        let details = '';
        let decisionFields = '';
        if (
          url.pathname === '/customer-links' ||
          url.pathname === '/account' ||
          url.pathname === '/staff' ||
          url.pathname === '/decisions'
        ) {
          const session = cookieValue(req.headers.cookie, idCookie);
          check(session);
          const account = await identity.account(
            session,
            req.headers['sec-fetch-user'] === '?1',
          );
          if (url.pathname === '/customer-links') check(identity.contacts);
          if (url.pathname === '/staff') check(account.owner);
          if (url.pathname === '/decisions') {
            const options = (await identity.decisionKinds()).flatMap(
              ({ kind, label, outcomes }) =>
                outcomes.map(
                  (outcome) =>
                    `<option value="${escapeHtml(kind)}" data-outcome="${escapeHtml(outcome)}">${escapeHtml(outcomes.length === 1 ? label : label + ' · ' + outcome)}</option>`,
                ),
            );
            decisionFields =
              '<label>Search people by name<input name="peopleSearch" maxlength="64"></label>' +
              '<button value="choices" formnovalidate>Find pending decisions</button>' +
              '<button value="people" formnovalidate>Find people for a company role</button><a href="' +
              escapeHtml(r.erpOrigin) +
              '/?staff-names=company">Choose the company by name</a>' +
              '<label>Decision<select name="kind" required>' +
              options.join('') +
              '</select></label>' +
              '<label>Target IDs<textarea name="targets" required></textarea></label><label>Company ID for a company-scoped decision<input name="company"></label><button value="company-roles" formnovalidate>Find company staff roles</button>';
          }
          details =
            '<p>Staff ID ' +
            account.principal +
            '</p><p>Enrolled passkey references: ' +
            account.keys.join(', ') +
            '</p>' +
            account.recovery
              .map(
                (row) =>
                  '<p>Account recovery for ' +
                  row.subject_id +
                  ' on ' +
                  row.occurred_at.toISOString() +
                  '</p>',
              )
              .join('');
          // OUTSIDE-1: said first, on the page that ends an account.
          if (url.pathname === '/staff')
            details += (await identity.outsideHolders())
              .map(
                (one) =>
                  `<p data-outside-holder>${escapeHtml(outsideHolderLine(one))}</p>`,
              )
              .join('');
          // SOLE-GIVER-1: what people gave themselves, and the way to it.
          if (url.pathname === '/staff' || url.pathname === '/decisions') {
            if (account.owner && checkPeople) {
              const warnings = await checkPeople(session, { kind: 'present' });
              details += warnings
                .map(
                  (words) => `<p data-staff-warning>${escapeHtml(words)}</p>`,
                )
                .join('');
            }
            const { offered, given } = await identity.selfGiven(session);
            details += given
              .map(
                (row) =>
                  `<p data-self-given>${escapeHtml(selfGivenLine(row))}</p>`,
              )
              .join('');
            if (offered && url.pathname === '/decisions')
              decisionFields += `<button value="self" formnovalidate data-staff="${account.principal}">Give myself a role to correct time</button>`;
          }
        }
        const flow = secret();
        const cookies = [cookie(flowCookie, flow, 300)];
        const previous = cookieValue(req.headers.cookie, idCookie);
        if (url.pathname === '/' && previous) {
          try {
            await identity.account(previous);
          } catch (error) {
            if (!(error instanceof StaffAccessRefused)) throw error;
            cookies.push(cookie(idCookie, '', 0));
          }
        }
        res.setHeader('set-cookie', cookies);
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="csrf" content="' +
            csrf(flow) +
            '"><title>' +
            page[0] +
            ' · 2rain</title><link rel="stylesheet" href="/staff.css"><script defer src="/staff.js"></script></head><body data-erp="' +
            r.erpOrigin +
            '"><main><h1>' +
            page[0] +
            '</h1>' +
            details +
            '<form>' +
            decisionFields +
            page[1].replace('{erp}', escapeHtml(r.erpOrigin)) +
            '</form><p role="status"></p></main></body></html>',
        );
        return;
      }
      if (
        req.method === 'POST' &&
        ['/exchange', '/end-session', '/seal-names'].includes(url.pathname)
      ) {
        // Backchannel only. The browser verifier stays on the ERP host.
        check(!req.headers.origin && !req.headers['sec-fetch-site']);
        const input = await readJson(req);
        if (url.pathname === '/seal-names') {
          json(res, {
            sealed: await identity.sealNames(
              opaque(input.session),
              input.names,
            ),
          });
          return;
        }
        if (url.pathname === '/end-session') {
          await identity.signout(
            opaque(input.session),
            input.everywhere === true,
            'erp',
          );
          json(res, { done: true });
          return;
        }
        json(res, {
          session: await identity.redeem(
            opaque(input.handoff),
            opaque(input.verifier),
            input.oldErp ? opaque(input.oldErp) : undefined,
          ),
        });
        return;
      }
      if (
        req.method === 'POST' &&
        (url.pathname === '/contact/begin' ||
          url.pathname === '/contact/finish' ||
          url.pathname === '/contact/sign-begin' ||
          url.pathname === '/contact/sign-finish')
      ) {
        check(
          identity.contacts &&
            contactChannelKey &&
            !req.headers.origin &&
            !req.headers['sec-fetch-site'],
        );
        const input = await readJson(req);
        verifyContactChannel(
          contactChannelKey,
          url.pathname,
          input,
          req.headers['x-contact-channel'],
        );
        await identity.spend('contact-source', String(input.source), 30);
        const flow = opaque(input.flow);
        if (url.pathname === '/contact/sign-begin') {
          check(
            Object.keys(input).sort().join(',') ===
              'challenge,flow,handle,source' &&
              typeof input.handle === 'string' &&
              typeof input.challenge === 'string',
          );
          await identity.spend('contact-begin', flow, 4);
          json(
            res,
            await identity.contacts.signBegin(
              flow,
              input.handle,
              input.challenge,
            ),
          );
          return;
        }
        if (url.pathname === '/contact/sign-finish') {
          check(
            Object.keys(input).sort().join(',') ===
              'authentication,credential,flow,source' &&
              typeof input.authentication === 'string' &&
              typeof input.credential === 'object' &&
              input.credential !== null,
          );
          json(
            res,
            await identity.contacts.signFinish(
              flow,
              input.authentication,
              input.credential as AuthenticationResponseJSON,
              identity,
            ),
          );
          return;
        }
        if (url.pathname === '/contact/begin') {
          await identity.spend('contact-begin', flow, 4);
          json(
            res,
            await identity.contacts.begin(
              flow,
              input.token,
              input.enroll === true,
            ),
          );
        } else
          json(
            res,
            await identity.contacts.finish(
              flow,
              input.token,
              input.credential as
                AuthenticationResponseJSON | RegistrationResponseJSON,
              identity,
            ),
          );
        return;
      }
      sameOriginPost(req, r.identityOrigin);
      const flow = cookieValue(req.headers.cookie, flowCookie);
      check(flow && req.headers['x-erp-csrf'] === csrf(flow));
      if (
        [
          '/begin',
          '/finish',
          '/review',
          '/contact-review',
          '/choices',
          '/company-roles',
          '/receipt',
        ].includes(url.pathname)
      ) {
        // BATCH-248: the page asks for a decision's receipt by itself after
        // every confirmation. Receipts have an allowance of the same size, so
        // asking what became of a decision never uses up the one to decide.
        const allowance = url.pathname === '/receipt' ? 'receipt' : 'source';
        await identity.spendByAddress(allowance, sourceOf(req), 30);
      }
      // STAFF-PICKERS-1: reading names decides nothing. Like receipts, it has
      // an allowance of the same size, so choosing never uses up deciding.
      const named = ['/people', '/chosen', '/link-review'].includes(
        url.pathname,
      );
      if (named) await identity.spendByAddress('names', sourceOf(req), 30);
      const input = await readJson(req);
      if (named) {
        const session = cookieValue(req.headers.cookie, idCookie);
        check(session);
        json(
          res,
          url.pathname === '/people'
            ? await identity.people(
                session,
                input.search ?? '',
                input.after ?? '',
              )
            : url.pathname === '/chosen'
              ? await identity.chosen(session, input.chosen)
              : await identity.reviewLink(session, input),
        );
        return;
      }
      if (url.pathname === '/contact-review') {
        const session = cookieValue(req.headers.cookie, idCookie);
        const contacts = identity.contacts;
        check(session && contacts);
        await identity.spend('contact-staff-review', sourceOf(req), 30);
        json(
          res,
          await scoped(identity.pool, r, (c) =>
            contacts.review(c, session, parseContactChoice(input.choice)),
          ),
        );
        return;
      }
      if (url.pathname === '/company-roles') {
        const session = cookieValue(req.headers.cookie, idCookie);
        check(session);
        json(res, await identity.companyRoleChoices(input.company, session));
        return;
      }
      if (url.pathname === '/receipt') {
        const previous = cookieValue(req.headers.cookie, idCookie);
        check(previous);
        json(res, await identity.receipt(input.reference, previous));
        return;
      }
      if (url.pathname === '/review' || url.pathname === '/choices') {
        const identityCookie = cookieValue(req.headers.cookie, idCookie);
        check(identityCookie);
        if (url.pathname === '/choices') {
          json(
            res,
            await identity.choices(
              identityCookie,
              input.search ?? '',
              input.after ?? '',
            ),
          );
        } else {
          const reviewed = await identity.reviewInWords(input, identityCookie);
          const staffWarnings = await checkPeople?.(identityCookie, {
            kind: 'review',
            terms: reviewed.terms,
          });
          json(res, {
            ...reviewed,
            ...(staffWarnings?.length && { staffWarnings }),
          });
        }
        return;
      }
      if (url.pathname === '/begin') {
        const session = cookieValue(req.headers.cookie, idCookie);
        const options = await identity.begin(flow, input, session);
        const staffWarnings =
          input.action === 'deactivate' &&
          !input.invite &&
          session &&
          checkPeople
            ? await checkPeople(session, {
                kind: 'deactivate',
                subject: input.subject,
              })
            : [];
        json(res, {
          ...options,
          ...(staffWarnings.length && { staffWarnings }),
        });
        return;
      }
      const previous = cookieValue(req.headers.cookie, idCookie);
      if (url.pathname === '/finish') {
        const result = await identity.finish(
          flow,
          input.credential as
            AuthenticationResponseJSON | RegistrationResponseJSON,
          previous,
        );
        if ('identity' in result && result.identity) {
          res.setHeader('set-cookie', [
            cookie(idCookie, result.identity, 43200),
            cookie(flowCookie, '', 0),
          ]);
          json(res, { handoff: result.handoff });
          return;
        }
        json(res, result);
        return;
      }
      if (url.pathname === '/signout') {
        check(previous);
        await identity.signout(previous, input.everywhere === true);
        res.setHeader('set-cookie', [
          cookie(idCookie, '', 0),
          cookie(flowCookie, '', 0),
        ]);
        json(res, { done: true });
        return;
      }
      res.statusCode = 404;
      res.end();
    } catch (error) {
      // SOLE-OWNER-APPROVAL-1: a second approver appeared between the review
      // and the press; say so plainly. Nothing else of a database error shows.
      if (
        error instanceof Error &&
        (error as { code?: unknown }).code === 'P0001' &&
        error.message === 'decision requires a separate approver' &&
        [
          'another approver can now decide',
          // OWNER-WHEN-STUCK-1: everybody who can approve made a part of it.
          'the owner can decide',
          'nobody can decide',
        ].includes((error as { detail?: string }).detail ?? '')
      ) {
        res.statusCode = 409;
        // Ruling 3: only people re-enrolling a lost passkey: what to do.
        const hint = (error as { hint?: unknown }).hint;
        json(res, {
          message:
            typeof hint === 'string' && hint !== ''
              ? 'Not approved: ' + hint
              : 'Not approved: someone else can now approve changes, so this change waits for them to approve it on Decisions.',
        });
        return;
      }
      // SOLE-GIVER-1: why a person may not give themself this role, in the
      // database's own sentence, which names nobody.
      if (
        error instanceof Error &&
        (error as { code?: unknown }).code === 'PZ001' &&
        (error as { detail?: unknown }).detail === 'self-given role'
      ) {
        res.statusCode = 409;
        json(res, {
          message: 'Not given. ' + String((error as { hint?: unknown }).hint),
        });
        return;
      }
      // S2: a Request signature refusal names its cause (C12, C13, C13g).
      if (error instanceof ContactRequestRefused) {
        res.statusCode = 409;
        json(res, { message: error.message, refusal: error.refusal });
        return;
      }
      res.statusCode = 403;
      if (error instanceof StaffWaitRequired) {
        res.setHeader('retry-after', String(error.minutes * 60));
        json(res, { message: waitSentence(error.minutes), wait: true });
        return;
      }
      json(res, { message: 'Staff access could not be verified.' });
    }
  };
}
