-- SIGNIN-KINDS-1: which changes a signed-in person may send for review: one
-- list, two walls. The staff worker (TypeScript) and the functions below read
-- the same rows. The table is EMPTY after this migration, and empty means what
-- a signed-in company could do before it. Only the installer writes it, with
-- `staff open-kinds`, naming the owner's ruling. No grant is widened: the two
-- readers at the end return kind names only.

-- Never through this table, not even by the installer's command: a set is
-- judged by its members, a staff role is reviewed alone, and what the owner
-- keeps closed (2026-12-23, Q4): posting rules, tax, customer links and their
-- signatures, the rest of access, calculations, automations.
-- COMPANY-RULES-1 slice 4: `saveLogicBlock` leaves this list there, for its
-- one shape, asked in staff_member_opened below and in the worker's.
CREATE FUNCTION north_star_internal.staff_kind_never_opened(kind text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (kind=ANY(ARRAY['changeSet','saveStaffRole','saveWorkflow','saveLogicBlock',
    'addPostingRule','endPostingRule','declareOpenItemPosting','declareDocumentTax',
    'declareCustomerLink','amendSignatureConsent','retireSignatureSlot',
    'narrowPermission','unNarrowPermission','declarePermissionByName'])) IS NOT FALSE
$$;

CREATE TABLE north_star_internal.staff_change_admissions (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  -- Every opening and closing is one row; the last one for a kind counts.
  admission_no bigint GENERATED ALWAYS AS IDENTITY,
  change_kind text NOT NULL CONSTRAINT staff_change_admission_kind CHECK (change_kind ~ '^[a-z][A-Za-z]{2,63}$'),
  opened boolean NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The database login that ran the command. The ruling is typed, not verified.
  opened_by name NOT NULL DEFAULT session_user,
  ruling text NOT NULL CONSTRAINT staff_change_admission_ruling CHECK (length(btrim(ruling)) BETWEEN 8 AND 500),
  PRIMARY KEY (tenant_id,environment_id,admission_no),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.staff_relying_parties
);
CREATE INDEX staff_change_admission_latest ON north_star_internal.staff_change_admissions
  (tenant_id,environment_id,change_kind,admission_no DESC);
ALTER TABLE north_star_internal.staff_change_admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.staff_change_admissions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON north_star_internal.staff_change_admissions FROM PUBLIC,north_star_runtime,
  north_star_identity,north_star_activation_verifier,north_star_module_runtime,north_star_module_materializer;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON north_star_internal.staff_change_admissions
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
-- Asked when a row is written, not as a constraint: a kind closed for good by a
-- later version must not stop an older table from being restored.
CREATE FUNCTION north_star_internal.staff_change_admission_written() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF north_star_internal.staff_kind_never_opened(NEW.change_kind) THEN
    RAISE EXCEPTION 'STAFF_KIND_STAYS_CLOSED'; END IF;
  NEW.opened_by := session_user;
  RETURN NEW; END $$;
CREATE TRIGGER kind_may_open BEFORE INSERT ON north_star_internal.staff_change_admissions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.staff_change_admission_written();

-- The kinds opened for this customer now.
CREATE FUNCTION north_star_internal.staff_open_change_kinds(t uuid,e uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(array_agg(latest.change_kind ORDER BY latest.change_kind COLLATE "C"),'{}')
    FROM (SELECT DISTINCT ON (a.change_kind) a.change_kind,a.opened
      FROM north_star_internal.staff_change_admissions a WHERE (a.tenant_id,a.environment_id)=(t,e)
      ORDER BY a.change_kind,a.admission_no DESC) latest
   WHERE latest.opened
$$;

-- A kind is judged by what it contains, not by its name: these parts of an
-- openable kind stay closed whatever is opened. The first group is the owner's
-- Q4 (customer links and signatures, tax, automations) and what a reviewer of
-- an approval is not told; the second is Q3 (money, stock, bookings) inside a
-- kind that is not: closed until a full review of its own. The worker holds the
-- same list (STAFF_PARTS_CLOSED); a unit test compares the two and asks for an
-- answer to every field of every openable kind.
CREATE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- Whether one single change is of a kind opened in the table, holds no closed
-- part, and is not one that is never opened, whatever the table says.
CREATE FUNCTION north_star_internal.staff_member_opened(opened text[],member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(member->>'kind'=ANY(opened)
    AND NOT north_star_internal.staff_kind_never_opened(member->>'kind')
    AND NOT north_star_internal.staff_member_closed_part(member), false)
$$;

-- Whether every kind in a change was opened: never a set with one closed member.
CREATE FUNCTION north_star_internal.staff_change_opened(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT bool_and(north_star_internal.staff_member_opened(o.kinds,member))
    FROM (SELECT north_star_internal.staff_open_change_kinds(t,e) AS kinds) o
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN change->>'kind'='changeSet'
      THEN CASE WHEN jsonb_typeof(change->'patches')='array' THEN change->'patches' ELSE '[]' END
      ELSE jsonb_build_array(change) END) member), false)
$$;

-- What the ready forms emit inside a set today, read from the five matchers of
-- the worker (refund, booked record, price rule, boxes on an existing type,
-- linked document) and proved by every owner-clicks journey. Three kinds only
-- in the shapes those forms write: the move that waits for a signature, the
-- signature slot, and a booking whose hand-over moves stock or whose record may
-- be exchanged.
CREATE FUNCTION north_star_internal.staff_form_set_member(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(CASE member->>'kind'
    WHEN 'guardMove' THEN member->'requires'->>'kind'='signed'
    WHEN 'addDocumentField' THEN member->>'type'='signature'
    WHEN 'addBookingSlotTasks' THEN coalesce(jsonb_typeof(member->'choices'->'exchange')='object',false)
      OR coalesce(jsonb_typeof(member->'choices'->'stock')='object',false)
    ELSE member->>'kind'=ANY(ARRAY['addDateTimeField','addDocumentTemplateRevision','addField','addLineTable',
      'addLink','addRatePlanVersion','addRecordType','addTimeEntries','bindRatePlan','declareBookableResource',
      'declareBookingSlot','declareCustomerLink','declareDocumentGeneration','declareItemFlow',
      'declareJournalCostObject','declareLifecycle','declareLineStock','declareOpenItem',
      'declareOpenItemApplication','declareOpenItemPosting','declareStockCosts','limitBookingStates',
      'requireApproval','setTimeClockRules']) END, false)
$$;

-- The wall. Alone: a staff role, a move's approval, and a field drawn on the
-- screen, as before, or an opened kind. A set: every member one the ready forms
-- write, or every member opened, never some of each; never empty, never a role.
-- NULL is false.
CREATE FUNCTION north_star_internal.staff_change_admitted(t uuid,e uuid,channel text,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(channel IN ('visualBuilder','conversationalAi') AND CASE
    WHEN change->>'kind'='changeSet' THEN jsonb_typeof(change->'patches')='array'
      AND jsonb_array_length(change->'patches')>0
      AND (NOT EXISTS (SELECT FROM jsonb_array_elements(change->'patches') member
          WHERE NOT north_star_internal.staff_form_set_member(member))
        OR north_star_internal.staff_change_opened(t,e,change))
    WHEN change->>'kind' IN ('saveStaffRole','requireApproval') THEN true
    WHEN change->>'kind'='addField' AND channel='visualBuilder' THEN true
    ELSE north_star_internal.staff_member_opened(north_star_internal.staff_open_change_kinds(t,e),change) END, false)
$$;

-- Whether a change may loosen an approval that is live now without its author
-- holding the owner seat: false says it would. Two ways round are asked:
-- 0235's rule for every `requireApproval` of a set (taking it off, or naming who
-- approves; the single change keeps its own clause), and `extendLifecycle`,
-- alone or in a set, on a record type where any action or edit needs an approval: a new
-- action could reach the same stage without it, in one step or through a new
-- stage, and an opened stage lets an approved record be edited. A type the set
-- itself creates has no approval to loosen (the booked record form may name who
-- approves on it, as before).
CREATE FUNCTION north_star_internal.staff_approvals_kept(t uuid,e uuid,live uuid,change jsonb,author uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT FROM jsonb_array_elements(CASE WHEN change->>'kind' IS DISTINCT FROM 'changeSet' THEN jsonb_build_array(change)
      WHEN jsonb_typeof(change->'patches')='array' THEN change->'patches' ELSE '[]' END) member
     WHERE CASE member->>'kind'
      WHEN 'requireApproval' THEN change->>'kind'='changeSet'
        AND (member->'required'='false'::jsonb OR member ? 'approver')
        AND (member->>'entity' IS NULL OR EXISTS (
          SELECT FROM jsonb_array_elements(platform.document_app(t,e,live)->'entities') entity
           WHERE entity->>'entityId'=member->>'entity'))
      WHEN 'extendLifecycle' THEN EXISTS (
        SELECT FROM (SELECT platform.document_app(t,e,live) AS app) now
         CROSS JOIN LATERAL jsonb_array_elements(coalesce(app->'stateMachines','[]')) machine
         WHERE (member->>'entity' IS NULL OR machine->'entity'->>'targetId'=member->>'entity')
           AND (EXISTS (SELECT FROM jsonb_array_elements(coalesce(machine->'transitions','[]')) move
               WHERE jsonb_typeof(move->'approval')='object')
             -- An edit that needs an approval while the record is in a stage of
             -- this type: another stage would be a way round it.
             OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(app->'operations','[]')) edit
               CROSS JOIN LATERAL jsonb_array_elements(coalesce(edit#>'{changeApproval,whileIn}','[]')) held
               JOIN jsonb_array_elements(coalesce(machine->'states','[]')) stage ON stage->>'stateId'=held->>'targetId')))
      ELSE false END)
    OR platform.staff_has_role(t,e,author,'staff-owner')
$$;

-- An approval inside a set has the exact shape its reviewer is told, as alone.
CREATE FUNCTION north_star_internal.staff_set_approvals_told(change jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM jsonb_array_elements(CASE WHEN change->>'kind'='changeSet'
      AND jsonb_typeof(change->'patches')='array' THEN change->'patches' ELSE '[]' END) member
    WHERE member->>'kind'='requireApproval' AND NOT north_star_internal.staff_reviewable_without_storage(member))
$$;

-- The author reads the reason by name.
ALTER TABLE platform.staff_customize_review_requests DROP CONSTRAINT staff_review_request_refusal_code;
ALTER TABLE platform.staff_customize_review_requests ADD CONSTRAINT staff_review_request_refusal_code
  CHECK (refusal_code IS NULL OR refusal_code IN
    ('STALE','GRANT_LOST','SESSION_ENDED','ACCOUNT_INACTIVE','NOT_REPRODUCIBLE','KIND_NOT_ADMITTED',
     'STORAGE_REFUSED','REPORT_INDEX_UNAVAILABLE','ANOTHER_REVIEW_PENDING','ROLE_NOT_DELEGABLE',
     'POSTING_CONFLICT','OWNER_SEAT_REQUIRED','INTERNAL'));

REVOKE ALL ON FUNCTION north_star_internal.staff_kind_never_opened(text),
  north_star_internal.staff_open_change_kinds(uuid,uuid),
  north_star_internal.staff_member_opened(text[],jsonb),
  north_star_internal.staff_change_opened(uuid,uuid,jsonb),
  north_star_internal.staff_form_set_member(jsonb),
  north_star_internal.staff_change_admitted(uuid,uuid,text,jsonb),
  north_star_internal.staff_approvals_kept(uuid,uuid,uuid,jsonb,uuid),
  north_star_internal.staff_set_approvals_told(jsonb),
  north_star_internal.staff_member_closed_part(jsonb),
  north_star_internal.staff_change_admission_written() FROM PUBLIC;

-- The readers: kind names, nothing else. The ERP's is bound to a verified staff
-- session, as its other review functions are; the worker's is the verifier's.
CREATE FUNCTION platform.staff_review_open_kinds(t uuid,e uuid,handle bytea) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.staff_review_session(t,e,handle,false);
  RETURN north_star_internal.staff_open_change_kinds(t,e); END $$;
CREATE FUNCTION platform.staff_worker_open_kinds(t uuid,e uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.staff_open_change_kinds(t,e)
$$;
REVOKE ALL ON FUNCTION platform.staff_review_open_kinds(uuid,uuid,bytea),
  platform.staff_worker_open_kinds(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_review_open_kinds(uuid,uuid,bytea) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.staff_worker_open_kinds(uuid,uuid) TO north_star_activation_verifier;

-- From 0240: the author's own rights, asked when a review is requested, with
-- the clause marked SIGNIN-KINDS-1.
CREATE OR REPLACE FUNCTION north_star_internal.staff_review_refusal(t uuid,e uuid,q platform.staff_customize_review_requests,
  receipt jsonb,preparation jsonb,storage boolean)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE k platform.customization_patches; live platform.active_release_pointers;
  rc platform.transition_preparation_receipts; pr platform.release_activation_preparations;
  refusal text; author uuid := q.principal_id; BEGIN
  PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,author)
    AND a.status='active';
  IF NOT FOUND THEN refusal := 'ACCOUNT_INACTIVE';
  ELSIF EXISTS (SELECT FROM platform.staff_sessions s WHERE s.family_id=q.session_family_id AND s.revoked_at IS NOT NULL)
    THEN refusal := 'SESSION_ENDED';
  ELSIF NOT north_star_internal.staff_holds_customize_author(t,e,author) THEN refusal := 'GRANT_LOST'; END IF;
  IF refusal IS NULL THEN
    SELECT * INTO STRICT k FROM platform.customization_patches c WHERE (c.tenant_id,c.environment_id,c.patch_id)=(t,e,q.patch_id);
    SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e;
    rc := jsonb_populate_record(NULL::platform.transition_preparation_receipts,receipt);
    pr := jsonb_populate_record(NULL::platform.release_activation_preparations,preparation);
    IF k.authored_by IS DISTINCT FROM author OR k.resulting_release_id IS DISTINCT FROM q.candidate_release_id
      OR EXISTS (SELECT FROM platform.customization_patches o WHERE (o.tenant_id,o.environment_id,o.resulting_release_id)
        =(t,e,k.resulting_release_id) AND o.patch_id<>k.patch_id)
      OR EXISTS (SELECT FROM platform.customization_upgrades u WHERE (u.tenant_id,u.environment_id,u.candidate_release_id)
        =(t,e,k.resulting_release_id))
      OR live.pointer_id IS DISTINCT FROM q.expected_pointer_id OR live.release_id IS DISTINCT FROM q.expected_release_id
      OR live.fence IS DISTINCT FROM q.expected_fence OR k.resulting_release_id=live.release_id
      OR k.parent_revision_id IS DISTINCT FROM (SELECT r.app_package_revision_id FROM platform.tenant_releases r
        WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,live.release_id))
      OR north_star_internal.staff_review_candidate_offered(t,e,k.resulting_release_id,k.patch_id)
      THEN refusal := 'STALE';
    ELSIF receipt IS NOT NULL AND ((pr.tenant_id,pr.environment_id,rc.tenant_id,rc.environment_id) IS DISTINCT FROM (t,e,t,e)
      OR (pr.expected_pointer_id,pr.expected_release_id,pr.expected_fence,pr.target_release_id)
        IS DISTINCT FROM (live.pointer_id,live.release_id,live.fence,k.resulting_release_id)
      OR rc.target_release_id IS DISTINCT FROM k.resulting_release_id OR rc.source_release_id IS DISTINCT FROM live.release_id
      OR pr.transition_preparation_receipt_id IS DISTINCT FROM rc.receipt_id OR pr.reviewed_diff IS NULL
      OR pr.diff_binding_kind IS DISTINCT FROM 'RELEASE_DIFF'
      OR NOT EXISTS (SELECT FROM platform.staff_customize_review_requests o
        WHERE (o.tenant_id,o.environment_id,o.candidate_release_id)=(t,e,k.resulting_release_id) AND o.candidate_admitted)
      -- Review L1: the evidence the preparation names is the worker's own.
      OR encode(pr.verification_evidence_digest,'hex') IS DISTINCT FROM (SELECT w.result_set_digest
        FROM platform.staff_worker_evidence_witness w WHERE (w.tenant_id,w.environment_id,w.release_id)=(t,e,k.resulting_release_id))
      OR (rc.generation_id IS NULL) IS DISTINCT FROM (pr.transition_plan_digest IS NULL)
      OR (rc.generation_id IS NOT NULL AND (rc.generation_id IS DISTINCT FROM q.generation_id OR q.generation_released
        OR NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
          WHERE (g.tenant_id,g.environment_id,g.generation_id,g.preparation_id,g.target_release_id,g.source_release_id)
            =(t,e,rc.generation_id,pr.preparation_id,k.resulting_release_id,live.release_id)
            AND g.state='PREPARED' AND g.expires_at>clock_timestamp()))))
      THEN RAISE EXCEPTION 'STAFF_REVIEW_ROWS_MISMATCH';
    -- SIGNIN-KINDS-1: the kind is on the list, with storage or without. Asked
    -- before any storage is staged, and again when the review is inserted.
    ELSIF NOT north_star_internal.staff_change_admitted(t,e,k.channel,convert_from(k.payload,'UTF8')::jsonb)
      OR NOT north_star_internal.staff_set_approvals_told(convert_from(k.payload,'UTF8')::jsonb)
      THEN refusal := 'KIND_NOT_ADMITTED';
    ELSIF NOT north_star_internal.staff_approvals_kept(t,e,live.release_id,convert_from(k.payload,'UTF8')::jsonb,author)
      THEN refusal := 'OWNER_SEAT_REQUIRED';
    -- The 0195 delegation rule for a composed role, for the request's author.
    ELSIF k.patch_kind='saveStaffRole' AND NOT EXISTS (SELECT FROM (SELECT NULL::uuid AS company UNION
          SELECT m.legal_entity_id FROM platform.current_policy_memberships m
           WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author)
             AND m.legal_entity_id IS NOT NULL AND m.revoked_at IS NULL) scope
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements_text(
            convert_from(k.payload,'UTF8')::jsonb->'role'->'applicationPermissions') selected(permission_id)
          WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
            JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
            JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
            WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author)
              AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
              AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
              AND g.permission_id=selected.permission_id
              -- SHARED-NAMES-1: the same rule staff_release_terms asks.
              AND (convert_from(k.payload,'UTF8')::jsonb->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb
                OR m.legal_entity_id IS NULL
                OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id)))))
      THEN refusal := 'ROLE_NOT_DELEGABLE';
    -- Storage is shared by every target of a live generation: one staged review at a time.
    -- Before staging (no rows yet) a storage change asks it of every plan.
    ELSIF (rc.generation_id IS NOT NULL OR (receipt IS NULL AND coalesce(storage,false))) AND EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.source_release_id)=(t,e,live.release_id)
          AND g.generation_id IS DISTINCT FROM rc.generation_id AND north_star_internal.staff_storage_plan_waits(g))
      THEN refusal := 'ANOTHER_REVIEW_PENDING'; END IF; END IF;
  RETURN refusal; END $$;

-- From 0240: the reviewed terms, with the clauses marked SIGNIN-KINDS-1.
CREATE OR REPLACE FUNCTION north_star_internal.staff_release_terms(t uuid,e uuid,target uuid,kind text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('preparation',p.preparation_id,'candidate',r.release_id,'root',r.content_hash,
    'maker',r.created_by,'source',a.release_id,'pointer',a.pointer_id,'fence',a.fence::text,
    'verification',v.verification_evidence_id,'verificationDigest',v.result_set_digest,
    'transition',p.transition_preparation_receipt_id,'diffDigest',encode(p.canonical_diff_digest,'hex'),
    'renderedDiffDigest',encode(p.rendered_diff_evidence_digest,'hex'),'diff',p.reviewed_diff,
    'workflowDefinitions',(SELECT jsonb_object_agg(d.workflow_id, jsonb_build_object('digest',we.binding_digest,
      'eventType',d.event_type,'unattendedOperations',we.unattended_operations)) FROM platform.workflow_verification_evidence we
      JOIN platform.workflow_definitions d ON (d.tenant_id,d.environment_id,d.release_id,d.workflow_id) =
        (we.tenant_id,we.environment_id,we.verified_release_id,we.workflow_id) AND we.binding_digest=platform.workflow_definition_digest(d)
      WHERE (we.tenant_id,we.environment_id,we.verification_evidence_id,we.verified_release_id,we.verified_release_root) =
        (r.tenant_id,r.environment_id,r.verification_evidence_id,r.release_id,r.content_hash)),
    'patches',x.terms,'upgrade',u.upgrade_id,'base',u.base_release_id,'upgradePatchIds',convert_from(u.payload,'UTF8')::jsonb->'patchIds')
    -- Ruling 2: a composed role's reviewer is told how many people who hold
    -- the role now lose what it removes when it goes live, counted now. The
    -- count is part of the reviewed terms, so a changed count needs a new review.
    || CASE WHEN x.terms->0->'change'->>'kind'='saveStaffRole' THEN jsonb_build_object('roleHolders',
      (SELECT CASE count(DISTINCT m.principal_id) WHEN 0 THEN 'Nobody who holds this role now loses anything when this goes live.'
          WHEN 1 THEN '1 person who holds this role now loses what this change removes when it goes live.'
          ELSE count(DISTINCT m.principal_id)::text||' people who hold this role now lose what this change removes when it goes live.' END
         FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id)=(t,e) AND m.staff_company_assignment AND m.revoked_at IS NULL
          AND r.staff_role_version AND r.revoked_at IS NULL AND g.revoked_at IS NULL
          AND r.role_key='staff-business:'||(x.terms->0->'change'->'role'->>'roleKey')||':'||r.role_id::text
          AND (g.permission_id NOT LIKE 'northstar.runtime:%'
            -- SHARED-NAMES-1: whoever loses the shared names is counted too.
            OR (g.permission_id='northstar.runtime:permission.shared_names_read'
              AND x.terms->0->'change'->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb))
          AND NOT (x.terms->0->'change'->'role'->'applicationPermissions' ? g.permission_id)))
      ELSE '{}'::jsonb END
  FROM platform.release_activation_preparations p
  JOIN platform.active_release_pointers a ON (a.tenant_id,a.environment_id,a.pointer_id,a.fence)
    =(p.tenant_id,p.environment_id,p.expected_pointer_id,p.expected_fence) AND a.release_id IS NOT DISTINCT FROM p.expected_release_id
  JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id,r.content_hash,r.verification_evidence_id)
    =(p.tenant_id,p.environment_id,p.target_release_id,encode(p.target_manifest_root,'hex'),p.verification_evidence_id)
  JOIN platform.release_verification_evidence v ON (v.tenant_id,v.environment_id,v.verification_evidence_id,v.release_root,v.result_set_digest)
    =(r.tenant_id,r.environment_id,r.verification_evidence_id,r.content_hash,encode(p.verification_evidence_digest,'hex'))
  LEFT JOIN platform.customization_upgrades u ON (u.tenant_id,u.environment_id,u.source_release_id,u.candidate_release_id)
    =(p.tenant_id,p.environment_id,p.expected_release_id,p.target_release_id)
  CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('patch',k.patch_id,'digest',k.payload_digest,
    'change',convert_from(k.payload,'UTF8')::jsonb,'base',k.base_release_root,'parent',k.parent_revision_id,'author',k.authored_by)
    ORDER BY k.patch_id) AS terms FROM platform.customization_patches k
    WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,p.target_release_id)
      OR ((k.tenant_id,k.environment_id)=(u.tenant_id,u.environment_id) AND
        convert_from(u.payload,'UTF8')::jsonb->'patchIds' ? k.patch_id::text)) x
  WHERE p.tenant_id=t AND p.environment_id=e AND p.preparation_id=target AND p.reviewed_diff IS NOT NULL
    -- Only this new submission path is single-patch. Preserve historical
    -- release decisions and the existing multi-patch upgrade contract.
    AND (p.staff_review_patch_id IS NULL OR (
      u.upgrade_id IS NULL
      AND jsonb_array_length(x.terms)=1
      AND x.terms->0->>'patch'=p.staff_review_patch_id::text
      AND NOT EXISTS (SELECT FROM platform.release_approvals approved
        WHERE (approved.tenant_id,approved.environment_id,approved.preparation_id)=(t,e,target))
      AND (EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(t,e,target)
          AND g.state='PREPARED' AND g.expires_at>clock_timestamp())
        -- ROLE-PUBLISH-SIGNED-1: a listed change whose release has no storage
        -- transition has no generation to keep fresh. Its preparation names no
        -- plan, no generation was ever staged for it, and it stays reviewable
        -- within the same window as a prepared generation. No unlisted patch
        -- kind is admitted without prepared storage.
        -- SIGNIN-KINDS-1: or a change whose every kind this customer opened.
        OR ((north_star_internal.staff_reviewable_without_storage(x.terms->0->'change')
            OR north_star_internal.staff_change_opened(t,e,x.terms->0->'change'))
          AND p.transition_plan_digest IS NULL
          AND NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
            WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(t,e,target))
          AND p.created_at > clock_timestamp() - interval '23 hours'))
      -- SIGNIN-KINDS-1: the kind is on the list, with storage or without,
      -- and no change gets round a live approval without the owner seat. Asked
      -- at review, at signing and when applied, as everything here is.
      AND (SELECT north_star_internal.staff_change_admitted(t,e,k.channel,x.terms->0->'change')
        FROM platform.customization_patches k
        WHERE (k.tenant_id,k.environment_id,k.patch_id)=(t,e,p.staff_review_patch_id))
      AND north_star_internal.staff_set_approvals_told(x.terms->0->'change')
      AND north_star_internal.staff_approvals_kept(t,e,a.release_id,x.terms->0->'change',(x.terms->0->>'author')::uuid)
      -- APPROVAL-FORM-2: the approval of a move is shown only in its exact
      -- shape, with storage or without. Taking it off, or naming who approves,
      -- can give people more to do, so its author must hold the owner seat now:
      -- asked at review, at signing and when applied (this function is all three).
      AND (x.terms->0->'change'->>'kind' IS DISTINCT FROM 'requireApproval'
        OR (north_star_internal.staff_reviewable_without_storage(x.terms->0->'change')
          AND ((x.terms->0->'change'->'required' IS DISTINCT FROM 'false'::jsonb
              AND NOT (x.terms->0->'change' ? 'approver'))
            OR platform.staff_has_role(t,e,(x.terms->0->>'author')::uuid,'staff-owner'))))
      -- A composed role's author must still hold every permission it names,
      -- all within one scope (ruling D3, same-company rule): environment-wide
      -- grants plus those of at most one company the author is a member of.
      AND (x.terms->0->'change'->>'kind' IS DISTINCT FROM 'saveStaffRole'
        OR EXISTS (SELECT FROM (SELECT NULL::uuid AS company UNION
            SELECT m.legal_entity_id FROM platform.current_policy_memberships m
             WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(x.terms->0->>'author')::uuid)
               AND m.legal_entity_id IS NOT NULL AND m.revoked_at IS NULL) scope
          WHERE NOT EXISTS (SELECT FROM jsonb_array_elements_text(x.terms->0->'change'->'role'->'applicationPermissions') selected(permission_id)
            WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
              JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
              JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(x.terms->0->>'author')::uuid)
                AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
                AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
                AND g.permission_id=selected.permission_id
                -- SHARED-NAMES-1: a role that sees shared names is written only
                -- by a person who may read everywhere what it names, or who
                -- holds it in a role that sees those names too.
                AND (x.terms->0->'change'->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb
                  OR m.legal_entity_id IS NULL
                  OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id))))))))
    -- STAFF-DRAFTS-1: a review its author withdrew is never offered again.
    AND NOT EXISTS (SELECT FROM platform.staff_customize_review_requests w
      WHERE (w.tenant_id,w.environment_id,w.preparation_id)=(t,e,target) AND w.status='WITHDRAWN')
    -- STAFF-APPROVAL-MERGE-1 (review N7): nor one whose request lapsed
    -- undecided (it may be sent again, which prepares a new review).
    AND NOT EXISTS (SELECT FROM platform.staff_customize_review_requests l
      WHERE (l.tenant_id,l.environment_id,l.preparation_id)=(t,e,target) AND l.status IN ('PREPARED','EXPIRED')
        AND north_star_internal.staff_review_request_spent(l))
    -- LABOUR-COST-1 (owner ruling 3): only a person who holds a permission
    -- may author the change that stops giving it by name only. Every author
    -- of a patch that removes a mark must hold, through an active membership,
    -- role and grant of their own, every permission that is given by name
    -- only in the live release and is held by every full role in the
    -- candidate (exactly what the change opens). The approver needs none.
    AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(coalesce(x.terms,'[]'::jsonb)) k
       CROSS JOIN LATERAL (
         SELECT DISTINCT opened.value->>'permissionId' AS permission_id
           FROM jsonb_array_elements(coalesce(platform.document_app(t,e,r.release_id)->'permissions','[]')) opened
           JOIN jsonb_array_elements(coalesce(platform.document_app(t,e,a.release_id)->'permissions','[]')) was
             ON was.value->>'permissionId'=opened.value->>'permissionId' AND was.value->'byNameOnly'='true'::jsonb
          WHERE opened.value->>'lifecycle'='active' AND opened.value->'byNameOnly' IS DISTINCT FROM 'true'::jsonb) o
       WHERE EXISTS (SELECT FROM jsonb_array_elements(CASE WHEN k->'change'->>'kind'='changeSet'
           THEN coalesce(k->'change'->'patches','[]'::jsonb) ELSE jsonb_build_array(k->'change') END) member
         WHERE member->>'kind'='declarePermissionByName' AND member->>'mark'='all')
         AND NOT EXISTS (SELECT FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles held_role USING (tenant_id,environment_id,role_id)
           JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
          WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(k->>'author')::uuid)
            AND m.revoked_at IS NULL AND held_role.revoked_at IS NULL AND g.revoked_at IS NULL
            AND g.permission_id=o.permission_id))
    AND ((kind='customize')=(x.terms IS NOT NULL OR u.upgrade_id IS NOT NULL))
$$;
