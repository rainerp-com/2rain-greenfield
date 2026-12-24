-- SEND-MAIL-1: the outbox of documents a person said may go to the customer by
-- email. The application has no mail service yet; the worker hands each one to
-- a sender, and what the sender answers is written down here.
--
-- ONCE PER YES. A message is written in the commit that spends the person's
-- confirmation. Its events have a fixed place each: number 1 is "handing over"
-- or "stopped", number 2 is what became of it. The first place exists once, so
-- a message is handed over at most once whatever dies in between; one that was
-- handed over and not answered for in time becomes "unknown". Only the holder
-- of that one handing over may still answer late, and that is number 3.
--
-- An end is an end: nothing here is ever handed over a second time, and each
-- message keeps the sender the person was told of. What the fake kept is
-- never handed to a real mail service later.
--
-- PERSONAL DATA. Address, subject and words stand in this table as long as the
-- document is kept. Where people sign in, the passkey decision (0092) keeps
-- them too, in the terms the person signed; and once a document with an Issue
-- was accepted, 0243 keeps the address it went to. The confirmation (0076)
-- keeps only their digest, and the page's own grant (0213) is deleted a day
-- after it expires.
CREATE TABLE platform.document_emails (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  message_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  -- The n-th email of this document, whoever approves it.
  email_no integer NOT NULL CHECK (email_no >= 1),
  company_id uuid NOT NULL,
  operation_id text NOT NULL, record_revision bigint NOT NULL,
  counterparty_entity_id text NOT NULL, counterparty_id uuid NOT NULL,
  to_address text NOT NULL CHECK (char_length(to_address) BETWEEN 3 AND 200),
  -- The customer's field the address was read from; null: a person typed it.
  to_field_id text,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
  words text NOT NULL CHECK (char_length(words) BETWEEN 1 AND 5000),
  version_id uuid NOT NULL, digest text NOT NULL, file_name text NOT NULL,
  -- Which sender it was approved for.
  sender text NOT NULL CHECK (sender ~ '^[a-zA-Z]{1,40}$'),
  -- How many earlier emails of it went or may have gone, when it was read.
  earlier_gone integer NOT NULL CHECK (earlier_gone >= 0),
  -- An accepted email of a document with an Issue also marks it as sent (0243).
  marks_sent boolean NOT NULL,
  -- A reminder: how many days after it was due.
  reminder_days integer CHECK (reminder_days BETWEEN 1 AND 365),
  -- What the words say is still to pay; null: they do not say it.
  owed numeric,
  CHECK (reminder_days IS NULL OR owed IS NOT NULL),
  principal_id uuid NOT NULL, approved_by uuid NOT NULL, approved_by_name text,
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The company's own day, or without its calendar the UTC day.
  approved_on date NOT NULL, own_day boolean NOT NULL,
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,message_id),
  UNIQUE (tenant_id,environment_id,entity_id,record_id,email_no),
  FOREIGN KEY (tenant_id,environment_id,version_id)
    REFERENCES platform.document_versions (tenant_id,environment_id,version_id),
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE platform.document_email_events (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  message_id uuid NOT NULL,
  event_no integer NOT NULL,
  state text NOT NULL,
  reason text CHECK (reason ~ '^[a-zA-Z]{1,40}$'),
  -- What the mail service calls it, never an address or a text.
  reference text CHECK (reference ~ '^[A-Za-z0-9._:@<>-]{1,200}$'),
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  answer_by timestamptz,
  -- Held by the one that hands it over: only it may answer.
  ticket uuid,
  PRIMARY KEY (tenant_id,environment_id,message_id,event_no),
  FOREIGN KEY (tenant_id,environment_id,message_id) REFERENCES platform.document_emails,
  CHECK ((event_no = 1 AND state IN ('handing','stopped')) OR (event_no = 2 AND state IN ('sent','notSent','unknown'))
    OR (event_no = 3 AND state IN ('sent','notSent'))),
  CHECK ((state = 'handing') = (answer_by IS NOT NULL) AND (state = 'handing') = (ticket IS NOT NULL)),
  CHECK (state NOT IN ('stopped','notSent','unknown') OR reason IS NOT NULL)
);
-- Where people sign in, a yes on the page is not enough for what leaves the
-- company (ADR-0088): the same person signs it with a passkey, and only then
-- it waits for the worker. One signature for one email.
CREATE TABLE platform.document_email_signatures (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  message_id uuid NOT NULL,
  proof_id uuid NOT NULL UNIQUE REFERENCES platform.staff_decision_proofs,
  signed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,message_id),
  FOREIGN KEY (tenant_id,environment_id,message_id) REFERENCES platform.document_emails
);
-- What a pass of the worker looks for, however long the history grows: when
-- each message is next due; 'infinity' is an end.
CREATE TABLE platform.document_email_queue (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  message_id uuid NOT NULL,
  due_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,message_id),
  FOREIGN KEY (tenant_id,environment_id,message_id) REFERENCES platform.document_emails
);
CREATE INDEX document_email_queue_due ON platform.document_email_queue (tenant_id,environment_id,due_at)
  WHERE due_at < 'infinity';
ALTER TABLE platform.document_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.document_emails FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.document_email_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.document_email_events FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.document_email_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.document_email_signatures FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.document_email_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.document_email_queue FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_document_emails ON platform.document_emails USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_document_email_events ON platform.document_email_events USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_document_email_signatures ON platform.document_email_signatures USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_document_email_queue ON platform.document_email_queue USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
-- No table grant to anyone: only the functions below touch them.
REVOKE ALL ON platform.document_emails, platform.document_email_events, platform.document_email_signatures,
  platform.document_email_queue FROM PUBLIC;

CREATE FUNCTION north_star_internal.document_email_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'openItem.emailImmutable'; END $$;
CREATE TRIGGER document_emails_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.document_emails
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.document_email_immutable();
CREATE TRIGGER document_email_signatures_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.document_email_signatures
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.document_email_immutable();
CREATE TRIGGER document_email_events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.document_email_events
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.document_email_immutable();
-- Whoever writes the row: a robot is never the person of a yes (0245).
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id,approved_by ON platform.document_emails
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id','approved_by');

-- One address and nothing else (document-email.ts holds the same rule).
CREATE FUNCTION north_star_internal.is_email_address(said text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(char_length(said) <= 200 AND said ~
    '^[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+)*@([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z][A-Za-z0-9-]{0,61}[A-Za-z0-9]$'
    AND said !~ '[\n\r]',false) $$;
-- Nothing a reader would not see: controls, and marks that hide or reorder.
CREATE FUNCTION north_star_internal.is_plain_text(said text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(btrim(said) <> '' AND said !~
    '[\u0001-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufff8\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff]',false) $$;

-- How one release says this action sends a document: its entry, the permission
-- asked and on what, the stored type and the link to the customer. A statement
-- has no stored type of its own (0124): it is issued from an account page.
CREATE FUNCTION north_star_internal.document_email_target(t uuid,e uuid,released uuid,operation text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE catalog jsonb; storage jsonb; email jsonb; op jsonb; spec jsonb; party jsonb; BEGIN
  catalog := north_star_internal.booking_projection(t,e,released,'operationCatalogPayload');
  SELECT value INTO email FROM jsonb_array_elements(coalesce(catalog->'documentEmails','[]'::jsonb))
    WHERE value->>'operationId' = operation;
  IF email IS NULL THEN RETURN NULL; END IF;
  storage := north_star_internal.booking_projection(t,e,released,'storageTargetPayload');
  SELECT jsonb_build_object('table',p->>'physicalTableName','company',p->'legalEntity'->>'column',
      'address',(SELECT c->>'physicalName' FROM jsonb_array_elements(p->'columns') c WHERE c->>'canonicalFieldId' = email->>'addressFieldId'))
    INTO party FROM jsonb_array_elements(storage->'entities') p
    WHERE p->>'entityId' = email->>'counterpartyEntityId' AND p->>'lifecycle' = 'active';
  IF email ? 'statementSurfaceId' THEN
    RETURN jsonb_build_object('email',email,'party',party,'excluded','[]'::jsonb,'resource',email->>'statementSurfaceId',
      'permission',replace(email->>'statementSurfaceId',':surface.',':permission.issue_statement_')); END IF;
  SELECT value INTO op FROM jsonb_array_elements(catalog->'operations')
    WHERE value->>'operationId' = operation AND value->>'lifecycle' = 'active';
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId' = email->>'entityId' AND value->>'lifecycle' = 'active';
  IF op IS NULL OR spec IS NULL OR NOT spec ? 'legalEntity' THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('email',email,'party',party,'permission',op->>'permissionId','resource',email->>'entityId',
    'excluded',coalesce(op->'excludedRoleKeys','[]'::jsonb),
    'table',spec->>'physicalTableName','company',spec->'legalEntity'->>'column',
    'state',(SELECT c->>'physicalName' FROM jsonb_array_elements(spec->'columns') c WHERE c->>'canonicalFieldId' = email->>'stateFieldId'),
    'due',(SELECT c->>'physicalName' FROM jsonb_array_elements(spec->'columns') c WHERE c->>'canonicalFieldId' = email->'reminders'->>'dueDateFieldId'),
    'owed',(SELECT c->>'physicalName' FROM jsonb_array_elements(spec->'columns') c WHERE c->>'canonicalFieldId' = email->'names'->>'owed'),
    'link',(SELECT r->'relationColumn'->>'physicalName' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = email->>'customerRelationId' AND r->>'sourceEntityId' = email->>'entityId')); END $$;

-- The document as it stands, locked: a void, a payment and a second person
-- wait. A statement's edition never changes; it stands until a corrected one.
CREATE FUNCTION north_star_internal.document_email_document(t uuid,e uuid,target jsonb,record uuid,
  OUT company uuid,OUT archived boolean,OUT state text,OUT revision bigint,OUT customer uuid,OUT due date,OUT owed numeric)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF target->'email' ? 'statementSurfaceId' THEN
    SELECT c.company_id,false,1,c.party_id INTO company,archived,revision,customer FROM platform.customer_statement_captures c
      WHERE (c.tenant_id,c.environment_id,c.capture_id)=(t,e,record) AND c.party_type = target->'email'->>'counterpartyEntityId'
        AND c.template #>> '{statementSource,accountSurfaceId}' = target->'email'->>'statementSurfaceId' FOR NO KEY UPDATE;
    state := CASE WHEN EXISTS (SELECT FROM platform.customer_statement_captures c
        WHERE (c.tenant_id,c.environment_id,c.company_id,c.predecessor)=(t,e,company,record))
      THEN 'replaced' ELSE 'northstar.documents:state.statement_issued' END;
    RETURN; END IF;
  IF target->>'state' IS NULL OR target->>'link' IS NULL THEN RAISE EXCEPTION 'openItem.invalidOperation'; END IF;
  EXECUTE format('SELECT %I,archived_at IS NOT NULL,%I,revision,%I,%s,%s FROM north_star_module.%I
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) FOR NO KEY UPDATE',
    target->>'company',target->>'state',target->>'link',
    CASE WHEN target->>'due' IS NULL THEN 'NULL::date' ELSE format('%I::date',target->>'due') END,
    CASE WHEN target->>'owed' IS NULL THEN 'NULL::numeric' ELSE format('%I::numeric',target->>'owed') END,target->>'table')
    INTO company,archived,state,revision,customer,due,owed USING t,e,record; END $$;

-- The customer's own address field now, of a live customer of this company or
-- of all companies. `found` says whether there is such a customer.
CREATE FUNCTION north_star_internal.document_email_customer(t uuid,e uuid,target jsonb,customer uuid,own_company uuid,
  OUT found boolean,OUT address text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE party jsonb := target->'party'; BEGIN
  found := false;
  IF party->>'table' IS NULL OR customer IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT true,%s FROM north_star_module.%I
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL%s',
    CASE WHEN party->>'address' IS NULL THEN 'NULL::text' ELSE format('btrim(%I)',party->>'address') END,
    party->>'table',
    CASE WHEN party->>'company' IS NULL THEN '' ELSE format(' AND %I = $4',party->>'company') END)
    INTO found,address USING t,e,customer,own_company;
  found := coalesce(found,false); END $$;

-- A store people sign in to: there each email needs its passkey.
CREATE FUNCTION north_star_internal.email_needs_signature() RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot') $$;

-- The send that stands on a document now; 0: none.
CREATE FUNCTION north_star_internal.document_standing_send(t uuid,e uuid,entity text,record uuid,
  OUT send_no integer,OUT recorded_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(max(s.send_no),0),max(s.recorded_at) FROM platform.open_item_sends s
    WHERE (s.tenant_id,s.environment_id,s.entity_id,s.record_id)=(t,e,entity,record)
      AND NOT EXISTS (SELECT FROM platform.open_item_send_withdrawals w
        WHERE (w.tenant_id,w.environment_id,w.entity_id,w.record_id,w.send_no)=(t,e,entity,record,s.send_no)) $$;

-- What became of one email so far; null: nothing yet.
CREATE FUNCTION north_star_internal.document_email_state(t uuid,e uuid,message uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.state FROM platform.document_email_events x
    WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,message) ORDER BY x.event_no DESC LIMIT 1 $$;

-- How many emails of a document went or may have gone.
CREATE FUNCTION north_star_internal.document_emails_gone(t uuid,e uuid,entity text,record uuid) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::integer FROM platform.document_emails m WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record)
    AND north_star_internal.document_email_state(t,e,m.message_id) IN ('handing','sent','unknown') $$;

-- THE writer: the yes and the outbox are one commit. It reads the grant that
-- open_item_consume_grant (0076) spent in THIS transaction, so it can write
-- nothing without one and nothing twice, and compares everything the person
-- read with what stands now behind the document's lock. The grant holds the
-- digest of address, subject and words; `said` must have that digest.
--
-- ALWAYS A PERSON. The one who said yes is the one who acts, on the page: an
-- AI employee, an automation and a standing run are refused here, whatever
-- the owner's settings let them do without asking.
CREATE FUNCTION platform.document_email_apply(grant_key uuid,record uuid,said jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; args jsonb; statement boolean; entity text; target jsonb; email jsonb; doc record; party record;
  version platform.document_versions; sent_before integer; company_day date; person text; message uuid := gen_random_uuid(); BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_email'
     OR g.operation_id NOT LIKE '%.send\_email'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  IF g.channel <> 'UI' OR g.principal_id <> g.human_id
     OR EXISTS (SELECT FROM platform.ai_employee_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.principal_id)) THEN
    RAISE EXCEPTION 'openItem.emailPerson'; END IF;
  args := g.input->'arguments';
  target := north_star_internal.document_email_target(t,e,g.release_id,regexp_replace(g.operation_id,'\.send_email$',''));
  IF target IS NULL THEN RAISE EXCEPTION 'openItem.emailNotOffered'; END IF;
  email := target->'email';
  entity := email->>'entityId';
  statement := email ? 'statementSurfaceId';
  SELECT * INTO doc FROM north_star_internal.document_email_document(t,e,target,record);
  IF doc.company IS NULL OR doc.archived THEN RAISE EXCEPTION 'openItem.recordMissing'; END IF;
  -- Who may issue this document, in this document's company, may send it.
  IF NOT north_star_internal.time_holds(t,e,g.principal_id,doc.company,target->>'permission',target->>'resource',target->'excluded') THEN
    RAISE EXCEPTION 'openItem.emailNotPermitted'; END IF;
  IF doc.revision IS DISTINCT FROM (g.input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'openItem.recordChanged'; END IF;
  IF NOT email->'stateIds' ? coalesce(doc.state,'') THEN RAISE EXCEPTION 'openItem.emailStage'; END IF;
  IF NOT north_star_internal.is_email_address(said->>'to')
     OR NOT north_star_internal.is_plain_text(said->>'subject') OR char_length(said->>'subject') > 200
     OR NOT north_star_internal.is_plain_text(replace(said->>'words',E'\n',' ')) OR char_length(said->>'words') > 5000
     OR args->>'saidDigest' IS DISTINCT FROM encode(sha256(convert_to(
       (said->>'to') || E'\n' || (said->>'subject') || E'\n' || (said->>'words'),'UTF8')),'hex') THEN
    RAISE EXCEPTION 'openItem.emailInput'; END IF;
  SELECT * INTO party FROM north_star_internal.document_email_customer(t,e,target,doc.customer,doc.company);
  IF NOT party.found THEN RAISE EXCEPTION 'openItem.emailCustomer'; END IF;
  -- An address said to be the customer's is the customer's, now.
  IF args->>'toFieldId' IS NOT NULL AND (args->>'toFieldId' IS DISTINCT FROM email->>'addressFieldId'
     OR party.address IS DISTINCT FROM said->>'to') THEN RAISE EXCEPTION 'openItem.emailAddressChanged'; END IF;
  -- The file is this document's own PDF, made under this release from exactly
  -- this header, these lines and this company as they stand now: a line that
  -- changed moves no revision of the header, so its rows are compared too.
  SELECT * INTO version FROM platform.document_versions v
    WHERE (v.tenant_id,v.environment_id,v.version_id)=(t,e,(args->>'versionId')::uuid)
      AND (v.owner_scope,v.entity_id,v.record_id,v.record_revision,v.digest)=(doc.company::text,entity,record,doc.revision,args->>'digest')
      AND (statement OR (v.release_id = g.release_id AND v.generated_source->>'templateId' = email->>'templateId'));
  IF NOT FOUND OR platform.document_generated_allowed(version.generated_source,version.release_id,doc.company::text,entity,record,NOT statement)
     IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItem.emailFile'; END IF;
  IF EXISTS (SELECT FROM platform.document_emails m JOIN platform.document_email_queue q USING (tenant_id,environment_id,message_id)
      WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record) AND q.due_at < 'infinity') THEN RAISE EXCEPTION 'openItem.emailWaiting'; END IF;
  SELECT count(*) INTO sent_before FROM platform.document_emails m
    WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record);
  -- How many there were and what became of them: one that waited for its
  -- passkey when the page was read may have gone since.
  IF sent_before IS DISTINCT FROM (args->>'earlier')::integer
     OR north_star_internal.document_emails_gone(t,e,entity,record) IS DISTINCT FROM (args->>'earlierGone')::integer
     OR (SELECT x.send_no FROM north_star_internal.document_standing_send(t,e,entity,record) x) IS DISTINCT FROM (args->>'standingSend')::integer THEN
    RAISE EXCEPTION 'openItem.emailEarlier'; END IF;
  SELECT a.display_name INTO person FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.human_id);
  company_day := north_star_internal.open_item_send_today(t,e,doc.company);
  -- One that may have gone is never sent again as a reminder.
  IF jsonb_typeof(args->'reminder') = 'object' AND EXISTS (SELECT FROM platform.document_emails m
      WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record)
        AND m.reminder_days >= (args->'reminder'->>'days')::integer
        AND north_star_internal.document_email_state(t,e,m.message_id) = 'unknown') THEN
    RAISE EXCEPTION 'openItem.emailReminderUnknown'; END IF;
  -- A reminder is due, for a document still unpaid by exactly the amount the
  -- person read, and not one that was already sent for this day or a later one.
  IF jsonb_typeof(args->'reminder') = 'object' AND (
       NOT coalesce(email->'reminders'->'days' @> (args->'reminder'->'days'),false)
       OR NOT email->'reminders'->'stateIds' ? doc.state
       OR (doc.due + (args->'reminder'->>'days')::integer <= coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date)) IS NOT TRUE
       OR doc.owed IS DISTINCT FROM (args->>'owed')::numeric OR doc.owed <= 0
       OR north_star_internal.document_reminded(t,e,entity,record) >= (args->'reminder'->>'days')::integer) THEN
    RAISE EXCEPTION 'openItem.emailReminder'; END IF;
  -- Any email that says what is still to pay says the amount of now, and an
  -- app whose starting words name it always says which amount was read.
  IF doc.owed IS DISTINCT FROM (args->>'owed')::numeric
     AND (args->>'owed' IS NOT NULL OR strpos(concat(email->>'subject',email->>'words'),'{owed}') > 0) THEN
    RAISE EXCEPTION 'openItem.emailAmount'; END IF;
  INSERT INTO platform.document_emails (tenant_id,environment_id,message_id,entity_id,record_id,email_no,company_id,operation_id,
      record_revision,counterparty_entity_id,counterparty_id,to_address,to_field_id,subject,words,version_id,digest,file_name,sender,earlier_gone,marks_sent,reminder_days,owed,
      principal_id,approved_by,approved_by_name,approved_on,own_day,invocation_id)
    VALUES (t,e,message,entity,record,sent_before+1,doc.company,g.operation_id,
      doc.revision,email->>'counterpartyEntityId',doc.customer,said->>'to',args->>'toFieldId',said->>'subject',said->>'words',
      version.version_id,version.digest,version.file_name,args->>'sender',(args->>'earlierGone')::integer,(email->>'issued')::boolean AND NOT statement,
      (args->'reminder'->>'days')::integer,(args->>'owed')::numeric,
      g.principal_id,g.human_id,person,coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date),company_day IS NOT NULL,g.invocation_id);
  -- Signed first, where people sign in (document_email_consume).
  IF NOT north_star_internal.email_needs_signature() THEN
    INSERT INTO platform.document_email_queue VALUES (t,e,message,clock_timestamp()); END IF;
  RETURN jsonb_build_object('messageId',message,'emailNo',sent_before+1,'revision',doc.revision,
    'versionId',version.version_id); END $$;

-- An approved email that still waits for its passkey: the newest of its
-- document, for an hour. After that the person starts again.
CREATE FUNCTION north_star_internal.document_email_signable(m platform.document_emails) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.email_needs_signature() AND m.approved_at > clock_timestamp() - interval '1 hour'
    AND NOT EXISTS (SELECT FROM platform.document_email_signatures s
      WHERE (s.tenant_id,s.environment_id,s.message_id)=(m.tenant_id,m.environment_id,m.message_id))
    AND NOT EXISTS (SELECT FROM platform.document_emails n
      WHERE (n.tenant_id,n.environment_id,n.entity_id,n.record_id)=(m.tenant_id,m.environment_id,m.entity_id,m.record_id)
        AND n.email_no > m.email_no) $$;

-- The latest reminder that used up its day, in days after it was due; 0: none.
-- It counts when it went, may have gone or still can go: handed over, sent,
-- unknown, waiting for the worker or for its passkey. One that surely sent
-- nothing (stopped, refused by the mail service, not signed in time) does not,
-- so that document is due again. An unknown one is never sent again by itself.
CREATE FUNCTION north_star_internal.document_reminded(t uuid,e uuid,entity text,record uuid) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(max(m.reminder_days),0) FROM platform.document_emails m
    CROSS JOIN LATERAL (SELECT north_star_internal.document_email_state(t,e,m.message_id) AS state) v
    WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record) AND m.reminder_days IS NOT NULL
      AND CASE WHEN v.state IS NOT NULL THEN v.state IN ('handing','sent','unknown')
        ELSE north_star_internal.document_email_signable(m) OR EXISTS (SELECT FROM platform.document_email_queue q
          WHERE (q.tenant_id,q.environment_id,q.message_id)=(m.tenant_id,m.environment_id,m.message_id)) END $$;

-- The passkey decision (0092): only the person who said yes on the page, who
-- may still send this document, signs exactly this address, these words and
-- this file, once. Nothing else about the email can be decided there.
CREATE FUNCTION north_star_internal.document_email_authority(t uuid,e uuid,p uuid,company uuid,kind text,answer text,ids uuid[])
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; live uuid; target jsonb; BEGIN
  SELECT * INTO m FROM platform.document_emails x
    WHERE (x.tenant_id,x.environment_id,x.message_id,x.company_id,x.approved_by)=(t,e,ids[1],company,p);
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT a.release_id INTO live FROM platform.active_release_pointers a WHERE (a.tenant_id,a.environment_id)=(t,e);
  target := north_star_internal.document_email_target(t,e,live,regexp_replace(m.operation_id,'\.send_email$',''));
  RETURN target IS NOT NULL
    AND north_star_internal.time_holds(t,e,p,company,target->>'permission',target->>'resource',target->'excluded'); END $$;
CREATE FUNCTION north_star_internal.document_email_terms(t uuid,e uuid,p uuid,company uuid,kind text,answer text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; BEGIN
  SELECT * INTO m FROM platform.document_emails x
    WHERE (x.tenant_id,x.environment_id,x.message_id,x.company_id,x.approved_by)=(t,e,target,company,p) FOR UPDATE;
  IF NOT FOUND OR NOT north_star_internal.document_email_signable(m) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('label','Send '||m.file_name||' to '||m.to_address,'to',m.to_address,'subject',m.subject,'words',m.words,
    'file',m.file_name,'fileDigest',m.digest,'email',m.message_id,'document',m.record_id,'mailService',m.sender); END $$;
CREATE FUNCTION north_star_internal.document_email_consume(proof platform.staff_decision_proofs,facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; live uuid; BEGIN
  IF proof.outcome IS DISTINCT FROM 'send' THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  -- Behind the document's lock, as a new yes is: either the new one sees that
  -- this one waits for the worker, or this one sees that it was replaced.
  SELECT * INTO STRICT m FROM platform.document_emails x
    WHERE (x.tenant_id,x.environment_id,x.message_id)=(proof.tenant_id,proof.environment_id,proof.target_ids[1]);
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(m.tenant_id,m.environment_id);
  PERFORM FROM north_star_internal.document_email_document(m.tenant_id,m.environment_id,
    north_star_internal.document_email_target(m.tenant_id,m.environment_id,live,regexp_replace(m.operation_id,'\.send_email$','')),m.record_id);
  IF NOT north_star_internal.document_email_signable(m) THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  INSERT INTO platform.document_email_signatures (tenant_id,environment_id,message_id,proof_id)
    VALUES (proof.tenant_id,proof.environment_id,proof.target_ids[1],proof.proof_id);
  INSERT INTO platform.document_email_queue VALUES (proof.tenant_id,proof.environment_id,proof.target_ids[1],clock_timestamp());
  RETURN 'complete'; END $$;
CREATE FUNCTION north_star_internal.document_email_choices(t uuid,e uuid) RETURNS TABLE (id uuid,company uuid,created_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT m.message_id,m.company_id,m.approved_at FROM platform.document_emails m
    WHERE (m.tenant_id,m.environment_id)=(t,e) AND m.approved_at > clock_timestamp() - interval '1 hour'
      AND north_star_internal.document_email_signable(m) ORDER BY m.approved_at DESC,m.message_id LIMIT 64 $$;
CREATE INDEX document_emails_approved ON platform.document_emails (tenant_id,environment_id,approved_at);
INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,max_targets,authority_function,label,display_order,
    terms_reader,consume_function,choices_reader)
  VALUES ('documentEmail','{send}','required',1,'document_email_authority','Send a document by email',20,
    'document_email_terms','document_email_consume','document_email_choices');

-- Decisions names this kind only where the live app sends documents by email.
CREATE FUNCTION platform.document_email_offered(t uuid,e uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e)
    AND north_star_internal.booking_projection(t,e,p.release_id,'operationCatalogPayload') ? 'documentEmails') $$;

-- The worker's one step, on one message of the trusted scope; null: nothing is
-- due. A waiting message is checked again behind the document's lock and then
-- either stopped by name or marked as being handed over, in this commit. Only
-- then does the worker call the sender. One that was handed over and not
-- answered for in time becomes unknown here, and is never returned again.
-- `with_sender` is the sender that asks: a message approved for another one
-- is stopped, so nothing leaves through a service the person was not told of.
CREATE FUNCTION north_star_internal.document_email_hand_over(t uuid,e uuid,due uuid,with_sender text,answer_seconds integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; live uuid; target jsonb; doc record; party record; standing record; blob platform.document_blobs;
  why text; holder uuid := gen_random_uuid(); before text := coalesce(current_setting('north_star.principal_id',true),''); BEGIN
  SELECT * INTO STRICT m FROM platform.document_emails x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,due) FOR UPDATE;
  IF EXISTS (SELECT FROM platform.document_email_events v
      WHERE (v.tenant_id,v.environment_id,v.message_id,v.event_no)=(t,e,due,1)) THEN
    INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,reason)
      VALUES (t,e,due,2,'unknown','interrupted');
    UPDATE platform.document_email_queue q SET due_at = 'infinity' WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
    RETURN jsonb_build_object('messageId',due,'state','unknown','reason','interrupted'); END IF;
  -- The release that is live now, held until this commit: a rollback waits.
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  target := north_star_internal.document_email_target(t,e,live,regexp_replace(m.operation_id,'\.send_email$',''));
  IF north_star_internal.email_needs_signature() AND NOT EXISTS (SELECT FROM platform.document_email_signatures s
      WHERE (s.tenant_id,s.environment_id,s.message_id)=(t,e,due)) THEN why := 'notSigned';
  ELSIF with_sender IS DISTINCT FROM m.sender THEN why := 'senderChanged';
  ELSIF target IS NULL THEN why := 'notOffered';
  ELSE
    SELECT * INTO doc FROM north_star_internal.document_email_document(t,e,target,m.record_id);
    SELECT * INTO party FROM north_star_internal.document_email_customer(t,e,target,doc.customer,m.company_id);
    SELECT * INTO standing FROM north_star_internal.document_standing_send(t,e,m.entity_id,m.record_id);
    SELECT * INTO blob FROM platform.document_blobs b
      WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(t,e,m.company_id::text,m.digest);
    why := CASE
      WHEN doc.company IS DISTINCT FROM m.company_id OR doc.archived THEN 'documentArchived'
      WHEN doc.state = 'replaced' THEN 'statementReplaced'
      -- Words that name what is still to pay are untrue once it was paid,
      -- credited or part paid, in a reminder and in any other email.
      WHEN m.owed IS NOT NULL AND doc.owed IS DISTINCT FROM m.owed THEN 'amountChanged'
      WHEN NOT target->'email'->'stateIds' ? coalesce(doc.state,'') THEN 'documentStage'
      -- An earlier one went after this page was read, or may have gone.
      WHEN north_star_internal.document_emails_gone(t,e,m.entity_id,m.record_id) > m.earlier_gone THEN 'earlierWent'
      -- Somebody recorded that it went another way after this yes.
      WHEN standing.recorded_at > m.approved_at THEN 'markedSent'
      WHEN NOT (target->'email'->>'issued')::boolean AND doc.revision <> m.record_revision THEN 'documentChanged'
      WHEN doc.customer IS DISTINCT FROM m.counterparty_id OR NOT party.found THEN 'customerChanged'
      WHEN m.to_field_id IS NOT NULL AND (target->'email'->>'addressFieldId' IS DISTINCT FROM m.to_field_id
        OR party.address IS DISTINCT FROM m.to_address) THEN 'addressChanged'
      WHEN NOT north_star_internal.time_holds(t,e,m.principal_id,m.company_id,target->>'permission',target->>'resource',target->'excluded') THEN 'notPermitted'
      WHEN blob.digest IS NULL THEN 'fileMissing' END;
    -- A type without an Issue can still change, line by line: its file is
    -- compared with every row it was made from, as the person who said yes.
    IF why IS NULL AND NOT (target->'email'->>'issued')::boolean THEN
      PERFORM set_config('north_star.principal_id',m.principal_id::text,true);
      IF (SELECT platform.document_generated_allowed(v.generated_source,v.release_id,m.company_id::text,m.entity_id,m.record_id,true)
          FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.version_id)=(t,e,m.version_id)) IS DISTINCT FROM true THEN
        why := 'documentChanged'; END IF;
      PERFORM set_config('north_star.principal_id',before,true); END IF; END IF;
  IF why IS NOT NULL THEN
    INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,reason)
      VALUES (t,e,due,1,'stopped',why);
    UPDATE platform.document_email_queue q SET due_at = 'infinity' WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
    RETURN jsonb_build_object('messageId',due,'state','stopped','reason',why); END IF;
  INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,answer_by,ticket)
    VALUES (t,e,due,1,'handing',clock_timestamp() + make_interval(secs => answer_seconds),holder);
  UPDATE platform.document_email_queue q SET due_at = clock_timestamp() + make_interval(secs => answer_seconds)
    WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
  RETURN jsonb_build_object('messageId',due,'state','handing','ticket',holder,'companyId',m.company_id,'to',m.to_address,'subject',m.subject,
    'words',m.words,'fileName',m.file_name,'contentType',blob.content_type,'digest',m.digest,
    'bytes',translate(encode(blob.bytes,'base64'),E'\n','')); END $$;

-- The one that is due first. Where its step raises an error, nothing of the
-- step stands, and it is looked at again in five minutes: the others go on.
CREATE FUNCTION platform.document_email_next(with_sender text,answer_seconds integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); due uuid; BEGIN
  IF answer_seconds IS NULL OR answer_seconds NOT BETWEEN 1 AND 3600 THEN RAISE EXCEPTION 'email.answerSeconds'; END IF;
  SELECT q.message_id INTO due FROM platform.document_email_queue q
    WHERE (q.tenant_id,q.environment_id)=(t,e) AND q.due_at <= clock_timestamp()
    ORDER BY q.due_at,q.message_id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF due IS NULL THEN RETURN NULL; ELSE BEGIN
    RETURN north_star_internal.document_email_hand_over(t,e,due,with_sender,answer_seconds);
  EXCEPTION WHEN OTHERS THEN
    UPDATE platform.document_email_queue q SET due_at = clock_timestamp() + interval '5 minutes'
      WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
    -- The code alone: a message may quote a value.
    RETURN jsonb_build_object('messageId',due,'state','failed','reason',SQLSTATE); END; END IF; END $$;

-- What the sender answered, once, from the holder of the one handing over; also
-- after it was called unknown. Only an acceptance makes the document "sent":
-- the MARK-SENT-1 row (0243), under its own key, with the confirmation and in
-- the name of the person who said yes, unless a send already stands. It is
-- written also when the document was voided meanwhile: the mail has gone.
CREATE FUNCTION platform.document_email_answer(message uuid,holder uuid,answered text,why text,service_reference text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  m platform.document_emails; last_event platform.document_email_events; live uuid; target jsonb; last_no integer; today date; company_day date; BEGIN
  IF answered IS NULL OR answered NOT IN ('sent','notSent') THEN RAISE EXCEPTION 'email.answer'; END IF;
  PERFORM FROM platform.document_email_queue q WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message) FOR UPDATE;
  SELECT * INTO m FROM platform.document_emails x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,message) FOR UPDATE;
  IF NOT EXISTS (SELECT FROM platform.document_email_events v
      WHERE (v.tenant_id,v.environment_id,v.message_id,v.event_no,v.ticket)=(t,e,message,1,holder)) THEN RETURN false; END IF;
  SELECT * INTO last_event FROM platform.document_email_events v
    WHERE (v.tenant_id,v.environment_id,v.message_id)=(t,e,message) ORDER BY v.event_no DESC LIMIT 1;
  IF last_event.state NOT IN ('handing','unknown') THEN RETURN false; END IF;
  INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,reason,reference)
    VALUES (t,e,message,last_event.event_no+1,answered,why,service_reference);
  UPDATE platform.document_email_queue q SET due_at = 'infinity' WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message);
  IF answered <> 'sent' OR NOT m.marks_sent THEN RETURN true; END IF;
  -- Behind the same lock as "Mark as sent", where the live release still has
  -- the type; without it nobody can mark it either.
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  target := north_star_internal.document_email_target(t,e,live,regexp_replace(m.operation_id,'\.send_email$',''));
  IF target IS NOT NULL THEN
    PERFORM FROM north_star_internal.document_email_document(t,e,target,m.record_id); END IF;
  IF (SELECT x.send_no FROM north_star_internal.document_standing_send(t,e,m.entity_id,m.record_id) x) > 0 THEN RETURN true; END IF;
  SELECT max(s.send_no) INTO last_no FROM platform.open_item_sends s
    WHERE (s.tenant_id,s.environment_id,s.entity_id,s.record_id)=(t,e,m.entity_id,m.record_id);
  company_day := north_star_internal.open_item_send_today(t,e,m.company_id);
  today := coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date);
  INSERT INTO platform.open_item_sends
    (tenant_id,environment_id,entity_id,record_id,send_no,company_id,sent_on,way,sent_to,recorded_by,recorded_by_name,recorded_on,own_day,invocation_id)
    VALUES (t,e,m.entity_id,m.record_id,coalesce(last_no,0)+1,m.company_id,today,
      'email',m.to_address,m.approved_by,m.approved_by_name,today,company_day IS NOT NULL,m.invocation_id);
  RETURN true; END $$;

-- The unpaid documents of one company that are due for a reminder today, the
-- longest late first: IDs and days only. It is worked out at each look, so a
-- paid or voided one is not there, and nothing is stored or sent by itself.
-- The caller reads each document under the viewer's own rights.
CREATE FUNCTION platform.document_email_reminders(operation text,company uuid,most integer)
RETURNS TABLE (record_id uuid,days integer,late integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  live uuid; target jsonb; today date; BEGIN
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  target := north_star_internal.document_email_target(t,e,live,operation);
  IF target->>'due' IS NULL OR target->>'owed' IS NULL THEN RETURN; END IF;
  today := coalesce(north_star_internal.open_item_send_today(t,e,company),(clock_timestamp() AT TIME ZONE 'UTC')::date);
  RETURN QUERY EXECUTE format('SELECT x.record_id,x.days,x.late FROM (
      SELECT d.record_id,$4 - d.%1$I::date AS late,
        (SELECT max(n.day::integer) FROM jsonb_array_elements_text($5) n(day) WHERE d.%1$I::date + n.day::integer <= $4) AS days
      FROM north_star_module.%2$I d
      WHERE (d.tenant_id,d.environment_id)=($1,$2) AND d.%3$I = $3 AND d.archived_at IS NULL
        AND $6 ? d.%4$I AND d.%5$I::numeric > 0 AND d.%1$I::date < $4) x
    WHERE x.days IS NOT NULL AND north_star_internal.document_reminded($1,$2,$7,x.record_id) < x.days
    ORDER BY x.late DESC,x.record_id LIMIT $8',target->>'due',target->>'table',target->>'company',target->>'state',target->>'owed')
    USING t,e,company,today,target->'email'->'reminders'->'days',target->'email'->'reminders'->'stateIds',target->'email'->>'entityId',most; END $$;

-- Whose statement an edition is, for the press that sends it: its stored
-- company decides who may, never an input.
CREATE FUNCTION platform.document_email_statement(record uuid) RETURNS TABLE (company uuid,customer uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.company_id,c.party_id FROM platform.customer_statement_captures c
    WHERE (c.tenant_id,c.environment_id,c.capture_id)
         =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),record) $$;

-- The emails of documents a page already shows, in its companies, newest
-- first. The page read each document under the viewer's own rights first.
CREATE FUNCTION platform.document_emails_of(entity text,companies uuid[],records uuid[])
RETURNS TABLE (record_id uuid,message_id uuid,email_no integer,outcome text,reason text,approved_on text,approved_by text,
  reminder integer,file_name text,to_address text,subject text,words text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT m.record_id,m.message_id,m.email_no,coalesce(v.state,CASE
        WHEN EXISTS (SELECT FROM platform.document_email_queue q
          WHERE (q.tenant_id,q.environment_id,q.message_id)=(m.tenant_id,m.environment_id,m.message_id)) THEN 'waiting'
        WHEN north_star_internal.document_email_signable(m) THEN 'signature' ELSE 'lapsed' END),v.reason,
      m.approved_on || CASE WHEN m.own_day THEN '' ELSE ' (UTC)' END,m.approved_by_name,m.reminder_days,m.file_name,m.to_address,m.subject,m.words
    FROM platform.document_emails m
    LEFT JOIN LATERAL (SELECT x.state,x.reason FROM platform.document_email_events x
      WHERE (x.tenant_id,x.environment_id,x.message_id)=(m.tenant_id,m.environment_id,m.message_id)
      ORDER BY x.event_no DESC LIMIT 1) v ON true
    WHERE (m.tenant_id,m.environment_id,m.entity_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND m.company_id = ANY(companies) AND m.record_id = ANY(records)
    ORDER BY m.record_id,m.email_no DESC $$;

REVOKE ALL ON FUNCTION north_star_internal.document_email_immutable() FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.is_email_address(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.is_plain_text(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_target(uuid,uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_document(uuid,uuid,jsonb,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_customer(uuid,uuid,jsonb,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_standing_send(uuid,uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.email_needs_signature() FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_signable(platform.document_emails) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_authority(uuid,uuid,uuid,uuid,text,text,uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_terms(uuid,uuid,uuid,uuid,text,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_consume(platform.staff_decision_proofs,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_choices(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_state(uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_emails_gone(uuid,uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_reminded(uuid,uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.document_email_offered(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.document_email_reminders(text,uuid,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.document_email_apply(uuid,uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.document_email_next(text,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.document_email_hand_over(uuid,uuid,uuid,text,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.document_email_answer(uuid,uuid,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.document_email_statement(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.document_emails_of(text,uuid[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_email_apply(uuid,uuid,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.document_email_offered(uuid,uuid) TO north_star_identity;
GRANT EXECUTE ON FUNCTION platform.document_email_reminders(text,uuid,integer) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.document_email_statement(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.document_emails_of(text,uuid[],uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.document_email_next(text,integer) TO north_star_workflow_worker;
GRANT EXECUTE ON FUNCTION platform.document_email_answer(uuid,uuid,text,text,text) TO north_star_workflow_worker;
