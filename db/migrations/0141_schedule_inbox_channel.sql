-- SCHED-4a: the scheduler's channel on the one personal inbox (0066; ADR-0088
-- "the inbox is a scoped List per signed-in person"). A scheduled result or a
-- draft waiting for a person lands here as one row per (schedule, occurrence,
-- recipient, kind). No second inbox, no text: a row holds a template code and a
-- subject locator; the subject's own channel decides, live, who may read it.
-- Existing staffDiscussion/v1 rows, writers and readers are unchanged.
ALTER TABLE platform.personal_inbox
  ALTER COLUMN thread_id DROP NOT NULL, ALTER COLUMN message_id DROP NOT NULL,
  ADD COLUMN schedule_id uuid, ADD COLUMN occurrence_key date,
  ADD COLUMN subject_kind text, ADD COLUMN subject_id uuid, ADD COLUMN template text;
ALTER TABLE platform.personal_inbox DROP CONSTRAINT personal_inbox_channel_check;
-- A discussion entry still needs its thread and message; a schedule entry has
-- neither and needs all of its own locator. Nothing else is a channel.
ALTER TABLE platform.personal_inbox ADD CONSTRAINT personal_inbox_channel_shape CHECK (
  (channel='staffDiscussion/v1' AND thread_id IS NOT NULL AND message_id IS NOT NULL
    AND schedule_id IS NULL AND occurrence_key IS NULL AND subject_kind IS NULL
    AND subject_id IS NULL AND template IS NULL)
  OR (channel='schedule/v1' AND thread_id IS NULL AND message_id IS NULL
    AND schedule_id IS NOT NULL AND occurrence_key IS NOT NULL AND subject_id IS NOT NULL
    AND subject_kind IS NOT NULL AND template IS NOT NULL
    AND subject_kind IN ('notice','delivery','record')
    AND template ~ '^[a-z]+\.[a-zA-Z]+$'
    AND length(template)<=64 AND reasons='{scheduled}'));

-- The schedule channel's visibility line: an active member of the company, and
-- the subject's owner says this person may read it now. Each subject kind's
-- consumer installs its own reader (SCHED-4b notice, RB-10 delivery, RECUR-1
-- record); an absent reader withholds, exactly as an absent discussion channel.
CREATE FUNCTION north_star_internal.schedule_inbox_readable(c uuid, kind text, subject uuid, person uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.inbox_member(c,person) THEN RETURN false; END IF;
  IF kind='notice' THEN
    IF to_regprocedure('north_star_internal.schedule_notice_readable_v1(uuid,uuid,uuid,uuid,uuid)') IS NULL THEN RETURN false; END IF;
    RETURN north_star_internal.schedule_notice_readable_v1(t,e,c,subject,person) IS TRUE;
  ELSIF kind='delivery' THEN
    IF to_regprocedure('north_star_internal.schedule_delivery_readable_v1(uuid,uuid,uuid,uuid,uuid)') IS NULL THEN RETURN false; END IF;
    RETURN north_star_internal.schedule_delivery_readable_v1(t,e,c,subject,person) IS TRUE;
  ELSIF kind='record' THEN
    IF to_regprocedure('north_star_internal.schedule_record_readable_v1(uuid,uuid,uuid,uuid,uuid)') IS NULL THEN RETURN false; END IF;
    RETURN north_star_internal.schedule_record_readable_v1(t,e,c,subject,person) IS TRUE; END IF;
  RETURN false; END $$;

-- Never twice: one entry per occurrence, recipient and kind, whatever the
-- replay. A holder's notice and their delivery for the same run both land
-- (design 4.3, amendment 32).
CREATE UNIQUE INDEX personal_inbox_schedule_once ON platform.personal_inbox
  (tenant_id,environment_id,company_id,schedule_id,occurrence_key,recipient_id,subject_kind) WHERE channel='schedule/v1';
-- The worker's one write. A replay returns the stored outcome ('delivered')
-- without re-checking access: access is checked at read, never by rewriting the
-- outcome. A different subject or template for that key is refused. A new entry
-- is refused before any row when the recipient may not see the subject
-- ('withheld'), and fan-out per occurrence is bounded.
CREATE FUNCTION platform.deliver_schedule_inbox_entry(c uuid, schedule uuid, occurrence date,
  kind text, subject uuid, template_code text, recipient uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  prior record; BEGIN
  PERFORM north_star_internal.inbox_require_writer();
  -- Serialize one occurrence's fan-out so the replay and the bound below are exact.
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.schedule-inbox/v1:'||t||'/'||e||'/'||schedule||'/'||occurrence,0));
  SELECT i.subject_id,i.template INTO prior FROM platform.personal_inbox i
    WHERE (i.tenant_id,i.environment_id,i.company_id,i.channel,i.schedule_id,i.occurrence_key,i.recipient_id,i.subject_kind)=
      (t,e,c,'schedule/v1',schedule,occurrence,recipient,kind);
  IF FOUND THEN
    IF (prior.subject_id,prior.template) IS DISTINCT FROM (subject,template_code) THEN
      RAISE EXCEPTION 'inbox.occurrenceConflict'; END IF;
    RETURN 'delivered'; END IF;
  IF NOT north_star_internal.schedule_inbox_readable(c,kind,subject,recipient) THEN RETURN 'withheld'; END IF;
  IF (SELECT count(DISTINCT recipient_id) FROM platform.personal_inbox WHERE (tenant_id,environment_id,company_id,channel,schedule_id,occurrence_key)=
      (t,e,c,'schedule/v1',schedule,occurrence) AND recipient_id<>recipient)>=25 THEN
    RAISE EXCEPTION 'inbox.recipientLimit'; END IF;
  INSERT INTO platform.personal_inbox(tenant_id,environment_id,company_id,channel,recipient_id,reasons,
      schedule_id,occurrence_key,subject_kind,subject_id,template)
    VALUES(t,e,c,'schedule/v1',recipient,'{scheduled}',schedule,occurrence,kind,subject,template_code);
  RETURN 'delivered'; END $$;

-- Every read, including a copied ID and the count, is the caller's own row in
-- this company, re-checked against the subject's reader now. The cursor is the
-- caller's own row by ID alone: an entry archived or hidden since the last page
-- still marks the place, and it is never itself returned.
CREATE FUNCTION north_star_internal.schedule_inbox_rows(c uuid, before_id uuid, exact_id uuid, unread_only boolean, row_limit integer)
RETURNS TABLE(entry_id uuid,schedule_id uuid,occurrence_key date,subject_kind text,subject_id uuid,template text,unread boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH cursor_entry AS MATERIALIZED (
    SELECT b.entry_number FROM platform.personal_inbox b
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.recipient_id,b.channel,b.entry_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,north_star_internal.address_principal(),'schedule/v1',before_id)
  )
  SELECT n.entry_id,n.schedule_id,n.occurrence_key,n.subject_kind,n.subject_id,n.template,n.read_at IS NULL
  FROM platform.personal_inbox n
  WHERE (n.tenant_id,n.environment_id,n.channel)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),'schedule/v1')
    AND n.company_id=c
    AND n.recipient_id=north_star_internal.address_principal()
    AND (before_id IS NULL OR n.entry_number<(SELECT entry_number FROM cursor_entry)) AND (exact_id IS NULL OR n.entry_id=exact_id)
    AND (NOT unread_only OR n.read_at IS NULL) AND n.archived_at IS NULL
    AND north_star_internal.schedule_inbox_readable(c,n.subject_kind,n.subject_id,n.recipient_id) -- live
  ORDER BY n.entry_number DESC LIMIT row_limit
$$;
CREATE FUNCTION platform.schedule_inbox_page(c uuid, before_id uuid DEFAULT NULL)
RETURNS TABLE(entry_id uuid,schedule_id uuid,occurrence_key date,subject_kind text,subject_id uuid,template text,unread boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM north_star_internal.schedule_inbox_rows(c,before_id,NULL,false,25)
$$;
CREATE FUNCTION platform.schedule_inbox_entry(c uuid, id uuid)
RETURNS TABLE(entry_id uuid,schedule_id uuid,occurrence_key date,subject_kind text,subject_id uuid,template text,unread boolean)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM north_star_internal.schedule_inbox_rows(c,NULL,id,false,1)
$$;
CREATE FUNCTION platform.schedule_inbox_unread(c uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::integer FROM north_star_internal.schedule_inbox_rows(c,NULL,NULL,true,100)
$$;
-- Only the recipient, and only while the entry is still visible to them.
CREATE FUNCTION platform.schedule_inbox_mark(c uuid, id uuid, action text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  person uuid:=north_star_internal.address_principal(); BEGIN
  PERFORM north_star_internal.inbox_require_writer();
  IF action NOT IN ('read','archive') OR action IS NULL THEN RAISE EXCEPTION 'inbox.invalidAction'; END IF;
  PERFORM FROM platform.personal_inbox WHERE (tenant_id,environment_id,company_id,recipient_id,channel,entry_id)=
    (t,e,c,person,'schedule/v1',id) FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT FROM platform.schedule_inbox_entry(c,id)) THEN RETURN false; END IF;
  UPDATE platform.personal_inbox SET
    read_at=CASE WHEN action='read' THEN coalesce(read_at,clock_timestamp()) ELSE read_at END,
    archived_at=CASE WHEN action='archive' THEN coalesce(archived_at,clock_timestamp()) ELSE archived_at END
    WHERE (tenant_id,environment_id,company_id,recipient_id,channel,entry_id)=(t,e,c,person,'schedule/v1',id);
  RETURN FOUND; END $$;

REVOKE ALL ON FUNCTION north_star_internal.schedule_inbox_readable(uuid,text,uuid,uuid),
  north_star_internal.schedule_inbox_rows(uuid,uuid,uuid,boolean,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.deliver_schedule_inbox_entry(uuid,uuid,date,text,uuid,text,uuid),
  platform.schedule_inbox_page(uuid,uuid),platform.schedule_inbox_entry(uuid,uuid),
  platform.schedule_inbox_unread(uuid),platform.schedule_inbox_mark(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.deliver_schedule_inbox_entry(uuid,uuid,date,text,uuid,text,uuid) TO north_star_workflow_worker;
GRANT EXECUTE ON FUNCTION platform.schedule_inbox_page(uuid,uuid),platform.schedule_inbox_entry(uuid,uuid),
  platform.schedule_inbox_unread(uuid),platform.schedule_inbox_mark(uuid,uuid,text) TO north_star_runtime;
