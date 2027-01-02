-- CHANGE-RIGHTS-DB-1. A staff change which ends an earlier one is still
-- closed. If admitted later, the earlier forms have to pass their own gates
-- and the author has to hold what the resulting design gives back. Neither
-- names on the page nor the worker's (possibly packed) difference are grants.

-- Use the same verified chain as an upgrade. The last upgrade also tells us
-- which answers replaced a member, and after how many changes. Follow parents
-- and fences, never an arbitrary draft with the same resulting release.
CREATE FUNCTION north_star_internal.staff_live_history(t uuid,e uuid,source uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE back(release,before,upgrade) AS (
    SELECT source,NULL::bigint,NULL::uuid
    UNION ALL
    SELECT f.previous_release_id,f.fence,f.customization_upgrade_id
      FROM back b
      JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id)=(t,e,b.release)
      JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
      JOIN LATERAL (SELECT s.previous_release_id,s.fence,a.customization_upgrade_id
          FROM platform.release_activation_swap_receipts s
          JOIN platform.release_activation_verification_receipts c
            USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
          JOIN platform.release_approvals a USING (tenant_id,environment_id,approval_id)
          JOIN platform.tenant_releases earlier
            ON (earlier.tenant_id,earlier.environment_id,earlier.release_id)=(s.tenant_id,s.environment_id,s.previous_release_id)
         WHERE (s.tenant_id,s.environment_id,s.activated_release_id)=(t,e,b.release) AND c.status='SWAPPED_VERIFIED'
           AND earlier.app_package_revision_id=v.parent_revision_id AND (b.before IS NULL OR s.fence<b.before)
         ORDER BY s.fence DESC LIMIT 1) f ON true
     WHERE v.provenance='tenantAuthored' AND b.upgrade IS NULL
  ), kept AS MATERIALIZED (SELECT north_star_internal.live_changes(t,e,source) AS listed),
  resolved AS (
    SELECT jsonb_agg(jsonb_build_object('patch',k.patch_id,'change',convert_from(k.payload,'UTF8')::jsonb)
      ORDER BY place) AS chain,count(DISTINCT k.patch_id) AS found
      FROM kept,jsonb_array_elements(listed) WITH ORDINALITY selected(one,place)
      JOIN platform.customization_patches k ON (k.tenant_id,k.environment_id,k.patch_id)=(t,e,(one->>'patch')::uuid)
        AND encode(sha256(k.payload),'hex')=one->>'digest')
  SELECT jsonb_build_object('chain',chain,'answers',coalesce((
    SELECT convert_from(u.payload,'UTF8')::jsonb->'answers' FROM back b
      JOIN platform.customization_upgrades u ON (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,b.upgrade)),'[]'))
    FROM kept,resolved WHERE found>0 AND found=jsonb_array_length(listed)
$$;

-- Counterpart of whatStands for admission only. Number the members from
-- zero. A place holds [] when gone, [form] while standing and [form,finish]
-- where values are retained by a finishing change. The worker alone replays
-- the edits and their names. An edit of a page does not change its kind.
CREATE FUNCTION north_star_internal.staff_live_places(chain jsonb,answers jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  off_ids jsonb:='{}'; recorded jsonb:='{}'; forms jsonb:='{}';
  at_index integer; row_ jsonb; id text; entry jsonb; part jsonb; parts jsonb;
  said jsonb; place text; number integer; earlier jsonb; left_by jsonb; finished integer;
  named text; active_form jsonb; saw integer; step record; BEGIN
  IF jsonb_typeof(chain) IS DISTINCT FROM 'array' OR jsonb_typeof(answers) IS DISTINCT FROM 'array'
    OR jsonb_array_length(chain)=0 THEN RETURN NULL; END IF;
  -- A later ending can itself have ended. Only a standing ending speaks.
  FOR at_index IN REVERSE jsonb_array_length(chain)-1..0 LOOP
    row_:=chain->at_index; entry:=row_->'change'; id:=row_->>'patch';
    IF id IS NULL OR entry->>'kind' IS NULL OR recorded ? id THEN RETURN NULL; END IF;
    parts:=CASE WHEN entry->>'kind'='changeSet' THEN entry->'patches' ELSE jsonb_build_array(entry) END;
    IF jsonb_typeof(parts) IS DISTINCT FROM 'array' OR jsonb_array_length(parts) NOT BETWEEN 1 AND 256
      THEN RETURN NULL; END IF;
    recorded:=recorded||jsonb_build_object(id,jsonb_build_object('at',at_index,'parts',parts));
    IF entry->>'kind'='declareLiveChange' AND NOT off_ids ? id THEN
      IF entry->>'of' IS NULL OR recorded ? (entry->>'of') THEN RETURN NULL; END IF;
      off_ids:=off_ids||jsonb_build_object(entry->>'of',true); END IF;
    FOR number IN 0..jsonb_array_length(parts)-1 LOOP
      part:=parts->number;
      IF part->>'kind' IS NULL OR part->>'kind'='changeSet'
        OR (entry->>'kind'='changeSet' AND part->>'kind'='declareLiveChange') THEN RETURN NULL; END IF;
      forms:=forms||jsonb_build_object(id||'/'||number,CASE
        WHEN part->>'kind'='declareLiveChange' AND off_ids ? id THEN '[]'::jsonb ELSE jsonb_build_array(part) END); END LOOP; END LOOP;
  -- Answers follow the last change before the upgrade. A later ending, or
  -- another answer at a later upgrade, therefore has the last word.
  FOR step IN
    SELECT n AS moment,0 AS kind,one AS item FROM jsonb_array_elements(chain) WITH ORDINALITY x(one,n)
       WHERE one#>>'{change,kind}'='declareLiveChange' AND NOT off_ids ? (one->>'patch')
    UNION ALL SELECT coalesce((a->>'changes')::integer,jsonb_array_length(chain)),1,a
      FROM jsonb_array_elements(answers) a WHERE NOT a ? 'edit'
    UNION ALL SELECT coalesce((old->>'changes')::integer,0),2,
      jsonb_build_object('patchId',a->'patchId','member',a->'member','answer',jsonb_build_object('do','change','to',old->'to'))
      FROM jsonb_array_elements(answers) a,jsonb_array_elements(a->'earlier') old WHERE NOT a ? 'edit'
    ORDER BY 1,2
  LOOP
    IF step.kind<>0 THEN
      entry:=step.item; place:=entry->>'patchId'||'/'||(entry->>'member');
      part:=recorded#>ARRAY[entry->>'patchId','parts',entry->>'member'];
      IF NOT forms ? place OR part->>'kind'='declareLiveChange' OR step.moment NOT BETWEEN 0 AND jsonb_array_length(chain)
        OR (entry#>>'{answer,do}'='change' AND entry#>>'{answer,to,kind}' IS DISTINCT FROM part->>'kind')
        OR (entry#>>'{answer,do}' IN ('change','leaveOut')) IS NOT TRUE THEN RETURN NULL; END IF;
      forms:=jsonb_set(forms,ARRAY[place],CASE WHEN entry#>>'{answer,do}'='change'
        THEN jsonb_build_array(entry#>'{answer,to}') ELSE '[]'::jsonb END);
      CONTINUE; END IF;
    entry:=step.item->'change'; finished:=0;
    FOR said IN SELECT jsonb_build_array(entry,true) UNION ALL
      SELECT jsonb_build_array(one,false) FROM jsonb_array_elements(entry->'with') one
    LOOP
      named:=said#>>'{0,of}'; earlier:=recorded->named;
      IF earlier IS NULL OR (earlier->>'at')::integer>=step.moment-1
        OR (said->0 ? 'member' AND jsonb_typeof(said#>'{0,member}') IS DISTINCT FROM 'number')
        OR (NOT said->0 ? 'member' AND (said->1='false'::jsonb OR
          (said->0 ? 'instead' AND jsonb_array_length(earlier->'parts')<>1))) THEN RETURN NULL; END IF;
      saw:=0;
      FOR number IN 0..jsonb_array_length(earlier->'parts')-1 LOOP
        IF said->0 ? 'member' AND said#>>'{0,member}'<>number::text THEN CONTINUE; END IF;
        place:=named||'/'||number;
        part:=earlier->'parts'->number; active_form:=forms->place;
        IF part->>'kind'='declareLiveChange' THEN
          IF said->1='false'::jsonb OR said->0 ? 'instead' THEN RETURN NULL; END IF;
          saw:=saw+1; CONTINUE; END IF;
        IF said->0 ? 'instead' THEN
          IF said#>>'{0,instead,kind}' IS DISTINCT FROM part->>'kind' THEN RETURN NULL; END IF;
          forms:=jsonb_set(forms,ARRAY[place],jsonb_build_array(said#>'{0,instead}'));
        ELSIF jsonb_array_length(active_form)=1 THEN
          left_by:=(SELECT x->'change' FROM jsonb_array_elements(entry->'leaves') x
            WHERE x->>'member'=number::text AND said->1='true'::jsonb);
          IF left_by IS NOT NULL THEN
            IF left_by->>'kind' IS NULL OR left_by->>'kind' IN ('changeSet','declareLiveChange') THEN RETURN NULL; END IF;
            finished:=finished+1; END IF;
          forms:=jsonb_set(forms,ARRAY[place],CASE WHEN left_by IS NULL THEN '[]'::jsonb
            ELSE active_form||jsonb_build_array(left_by) END); END IF;
        saw:=saw+1; END LOOP;
      IF saw=0 THEN RETURN NULL; END IF; END LOOP;
    IF finished<>coalesce(jsonb_array_length(entry->'leaves'),0) THEN RETURN NULL; END IF; END LOOP;
  -- A leave-out answer can also name dependent members. Do not turn
  -- those back on merely because the original changes are still recorded.
  FOR entry IN SELECT a FROM jsonb_array_elements(answers) a WHERE a#>>'{answer,do}'='leaveOut' LOOP
    IF entry ? 'edit' OR forms->(entry->>'patchId'||'/'||(entry->>'member'))='[]'::jsonb THEN
      FOR said IN SELECT x FROM jsonb_array_elements(entry#>'{answer,with}') x WHERE NOT x ? 'edit' LOOP
        place:=said->>'patchId'||'/'||(said->>'member');
        IF NOT forms ? place OR forms#>>ARRAY[place,'0','kind']='declareLiveChange' THEN RETURN NULL; END IF;
        forms:=jsonb_set(forms,ARRAY[place],'[]'); END LOOP; END IF; END LOOP;
  RETURN forms; END $$;

-- Extract only the affected forms. If an ending ends, its previous effects
-- (including dependent forms) stand or fall with it. A set containing a
-- live change is not an admission route.
CREATE FUNCTION north_star_internal.staff_live_forms(history jsonb,patch uuid,change jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE prior jsonb; later jsonb; named jsonb; forms jsonb; BEGIN
  IF history IS NULL OR patch IS NULL OR change->>'kind' IS DISTINCT FROM 'declareLiveChange'
     OR NOT (change ? 'difference') THEN RETURN NULL; END IF;
  prior:=north_star_internal.staff_live_places(history->'chain',history->'answers');
  later:=north_star_internal.staff_live_places((history->'chain')||jsonb_build_array(
    jsonb_build_object('patch',patch,'change',change)),history->'answers');
  IF prior IS NULL OR later IS NULL THEN RETURN NULL; END IF;
  FOR named IN SELECT change UNION ALL SELECT one FROM jsonb_array_elements(change->'with') one LOOP
    IF NOT EXISTS (SELECT FROM jsonb_each(prior) p
      WHERE split_part(p.key,'/',1)=named->>'of'
        AND (NOT named ? 'member' OR split_part(p.key,'/',2)=named->>'member')
        AND jsonb_array_length(p.value)=1 AND p.value IS DISTINCT FROM later->p.key)
      THEN RETURN NULL; END IF; END LOOP;
  -- Admission sees both sides. The rule about adding another route
  -- around an approval concerns only a route the ending puts in force.
  SELECT jsonb_build_object('examined',jsonb_agg(DISTINCT member),
    'applied',coalesce(jsonb_agg(DISTINCT member) FILTER (
      WHERE EXISTS (SELECT FROM jsonb_array_elements(later->p.key) after_ WHERE after_=member)
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(p.value) before_ WHERE before_=member)),'[]'))
    INTO forms FROM jsonb_each(prior) p
    CROSS JOIN LATERAL jsonb_array_elements(p.value||(later->p.key)) member
    WHERE p.value IS DISTINCT FROM later->p.key AND member->>'kind'<>'declareLiveChange' HAVING count(*)>0;
  RETURN forms; END $$;

-- Check each chosen permission and tick on its own resource. Ordinary role
-- editing is unchanged. For an ending even the owner must hold the grants.
-- A grant from another company cannot complete a partial selection.
CREATE FUNCTION north_star_internal.staff_live_holds(t uuid,e uuid,author uuid,needs jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH held AS MATERIALIZED (
    SELECT m.legal_entity_id AS company,r.role_id,g.permission_id,g.resource_id
      FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author)
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL)
  SELECT needs IS NOT NULL AND EXISTS (
    SELECT FROM (SELECT NULL::uuid AS company UNION SELECT company FROM held) scope
     WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(needs) need
       WHERE nullif(btrim(need->>0),'') IS NULL OR nullif(btrim(need->>1),'') IS NULL
         OR NOT EXISTS (SELECT FROM held h
         WHERE (h.company IS NULL OR h.company=scope.company) AND h.permission_id=need->>0
           AND h.resource_id=need->>1
           AND (need->2 IS DISTINCT FROM 'true'::jsonb OR h.company IS NULL
             OR north_star_internal.staff_role_sees_shared_names(t,e,h.role_id)))))
$$;

-- Normalized designs, never a claim made by the wrapper. A removed
-- narrowing matters for the operation that remains. The permission comes
-- from that operation, not the spelling of its ID. Ownership, hidden values
-- and exceptions to a mask concern reads on the resulting entity.
CREATE FUNCTION north_star_internal.staff_live_needs(t uuid,e uuid,author uuid,prior jsonb,later jsonb)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  -- A retired operation still reserves its permission. Match both
  -- catalogues to staff_selected_grants before comparing role selections.
  WITH designs AS (SELECT * FROM (VALUES (1,prior),(2,later)) d(side,definition)),
  explicit AS MATERIALIZED (
    SELECT d.side,x.id FROM designs d CROSS JOIN LATERAL (
      SELECT op#>>'{permission,targetId}' AS id FROM jsonb_array_elements(d.definition->'operations') op
        JOIN platform.capability_engine_grants g ON g.explicit_only AND g.binding=''
          AND g.capability_id=op#>>'{effect,capability,targetId}'
       WHERE op#>>'{effect,kind}'='registeredCapabilityEffect'
      UNION SELECT north_star_internal.booking_explicit_permissions(d.definition)) x),
  permissions AS MATERIALIZED (
    SELECT d.side,p->>'permissionId' AS id,p#>>'{resource,targetId}' AS resource,p->>'action' AS action,
      p->>'lifecycle' IS DISTINCT FROM 'retired' AS live,
      p->'byNameOnly' IS NOT DISTINCT FROM 'true'::jsonb AS named,
      EXISTS (SELECT FROM explicit x WHERE x.side=d.side AND x.id=p->>'permissionId') AS reserved
      FROM designs d,jsonb_array_elements(d.definition->'permissions') p),
  active AS MATERIALIZED (SELECT * FROM permissions WHERE side=2 AND live),
  previous_all AS (
    SELECT coalesce(jsonb_agg(p.id),'[]') AS included FROM active p
      JOIN permissions was ON was.side=1 AND was.id=p.id AND was.resource=p.resource
     WHERE was.live AND NOT was.named AND NOT was.reserved),
  present AS (
    SELECT x->>'entityId' AS id FROM jsonb_array_elements(prior->'entities') x
     WHERE x->>'lifecycle' IS DISTINCT FROM 'retired'),
  moves AS (
    SELECT jsonb_path_query(m,'$.** ? (@.type() == "string")') AS value
      FROM jsonb_array_elements(later->'stateMachines') m WHERE m->>'lifecycle' IS DISTINCT FROM 'retired'),
  opened AS (
    SELECT p.id FROM active p LEFT JOIN permissions was ON was.side=1 AND was.id=p.id
    WHERE (NOT p.named AND was.named)
       OR (was.live AND was.resource IS DISTINCT FROM p.resource)
       OR (was.live AND was.reserved AND NOT p.reserved AND NOT p.named)
       OR (was.live IS NOT TRUE AND (
         (p.resource IN (SELECT id FROM present) AND NOT EXISTS (SELECT FROM moves WHERE value=to_jsonb(p.id)))
         OR EXISTS (SELECT FROM jsonb_array_elements(later->'staffRoles') role
            WHERE jsonb_typeof(role->'applicationPermissions')='array' AND role->'applicationPermissions' ? p.id)))),
  acts AS (
    SELECT op#>>'{permission,targetId}' AS id FROM jsonb_array_elements(prior->'operationRoleNarrowings') was
      JOIN jsonb_array_elements(later->'operations') op ON op->>'operationId'=was->>'operationId'
        AND op->>'lifecycle' IS DISTINCT FROM 'retired'
     WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(later->'operationRoleNarrowings') still
       WHERE still=was)
    UNION SELECT op#>>'{permission,targetId}' FROM jsonb_array_elements(later->'operations') op
      LEFT JOIN jsonb_array_elements(prior->'operations') old ON old->>'operationId'=op->>'operationId'
        AND old->>'lifecycle' IS DISTINCT FROM 'retired'
     WHERE op->>'lifecycle' IS DISTINCT FROM 'retired' AND (
       (old IS NOT NULL AND old#>>'{permission,targetId}' IS DISTINCT FROM op#>>'{permission,targetId}')
       OR (old IS NULL AND op#>>'{effect,kind}' IS DISTINCT FROM 'transitionStateEffect'
         AND op#>>'{effect,entity,targetId}' IN (SELECT id FROM present)))),
  masks AS (
    SELECT coalesce(was->>'entityId',now->>'entityId') AS entity
      FROM jsonb_array_elements(prior->'roleReads') was FULL JOIN jsonb_array_elements(later->'roleReads') now
        ON (now->>'roleKey',now->>'entityId')=(was->>'roleKey',was->>'entityId')
     WHERE NOT coalesce(was->'hiddenFieldIds','[]') <@ coalesce(now->'hiddenFieldIds','[]')
        OR NOT coalesce(now->'shownFieldIds','[]') <@ coalesce(was->'shownFieldIds','[]')
        OR (was ? 'ownRelationId' AND was->'ownRelationId' IS DISTINCT FROM now->'ownRelationId')
        OR (was ? 'ownTreeId' AND was->'ownTreeId' IS DISTINCT FROM now->'ownTreeId')),
  outside AS (
    SELECT FROM (VALUES ('customerLinks','definitionId'),('outsideViews','viewId'),('outsidePages','pageId'),
        ('outsideForms','formId'),('documentEmails','entityId'),('documentCategories','categoryId')) rule(section,identity)
      CROSS JOIN LATERAL jsonb_array_elements(later->rule.section) now
     WHERE now->>'lifecycle' IS DISTINCT FROM 'retired'
       AND (rule.section<>'documentCategories' OR now->>'visibility'='customer')
       AND NOT EXISTS (SELECT FROM jsonb_array_elements(prior->rule.section) was
         WHERE was->>rule.identity=now->>rule.identity AND was=now)),
  -- Bind who says yes to the action that survives. Its question fields
  -- are kept separately, as in whoSaysYes. A different binding can change
  -- the approval even when the previous transition itself still exists.
  asks AS MATERIALIZED (
    SELECT side,op->>'operationId' AS id,coalesce(op->'changeApproval',op#>'{effect,approval}',
      CASE WHEN op#>>'{effect,kind}'='transitionStateEffect' THEN (
        SELECT (m->'approval')-'argumentFields' FROM jsonb_array_elements(design->'stateMachines') machine
          CROSS JOIN LATERAL jsonb_array_elements(machine->'transitions') m
         WHERE m->>'transitionId'=op#>>'{effect,transition,targetId}' AND m ? 'approval') END) AS approval
      FROM (VALUES (1,prior),(2,later)) d(side,design),jsonb_array_elements(design->'operations') op
     WHERE op->>'lifecycle' IS DISTINCT FROM 'retired'),
  approvals AS (
    SELECT FROM asks was JOIN asks now USING (id)
     WHERE was.side=1 AND now.side=2 AND was.approval IS NOT NULL AND was.approval IS DISTINCT FROM now.approval),
  roles AS MATERIALIZED (
    SELECT was,now,north_star_internal.staff_choice_grants(later,now) AS ticks,
      now->'applicationPermissions'='"all"'::jsonb AS full_role,
      now->'sharedNames' IS NOT DISTINCT FROM 'true'::jsonb AS shared
      FROM jsonb_array_elements(later->'staffRoles') now LEFT JOIN jsonb_array_elements(prior->'staffRoles') was
        ON now->>'roleKey'=was->>'roleKey'),
  wider AS MATERIALIZED (
    SELECT *, (full_role OR now->'choices' ? 'app' OR now->'manageStaff'='true'::jsonb
        OR (shared AND was->'sharedNames' IS DISTINCT FROM 'true'::jsonb)) AS owners
      FROM roles WHERE
        was IS NULL OR (was->'applicationPermissions' IS DISTINCT FROM '"all"'::jsonb
          AND (full_role OR NOT now->'applicationPermissions' <@ coalesce(was->'applicationPermissions','[]')))
        OR (was->'applicationPermissions'='"all"'::jsonb AND NOT full_role
          AND NOT now->'applicationPermissions' <@ (SELECT included FROM previous_all))
        OR (shared AND was->'sharedNames' IS DISTINCT FROM 'true'::jsonb)
        OR (now->'manageStaff'='true'::jsonb AND was->'manageStaff' IS DISTINCT FROM 'true'::jsonb)
        OR now->'choices' IS DISTINCT FROM was->'choices'
        OR NOT ticks <@ north_star_internal.staff_choice_grants(prior,was)),
  unread AS (
    SELECT FROM wider w CROSS JOIN jsonb_array_elements(later->'operations') op
      JOIN jsonb_array_elements(later->'queries') q ON q->>'queryId'=op#>>'{readBack,targetId}'
     WHERE NOT w.full_role AND op->>'lifecycle' IS DISTINCT FROM 'retired'
       AND op#>>'{effect,kind}' IS DISTINCT FROM 'registeredCapabilityEffect'
       AND split_part(split_part(op#>>'{effect,entity,targetId}',':',2),'.',2) ^@ 'custom_'
       AND w.now->'applicationPermissions' ? (op#>>'{permission,targetId}')
       AND NOT w.now->'applicationPermissions' ? (q#>>'{permission,targetId}')),
  selected AS (
    SELECT id,false AS shared FROM opened
    UNION ALL SELECT id,false FROM acts
    UNION ALL SELECT p.id,false FROM masks LEFT JOIN active p ON p.resource=masks.entity AND p.action='read'
    UNION ALL SELECT p.id,w.shared FROM wider w CROSS JOIN active p WHERE w.full_role AND NOT p.named AND NOT p.reserved
    UNION ALL SELECT id,w.shared FROM wider w CROSS JOIN LATERAL jsonb_array_elements_text(
      CASE WHEN w.full_role THEN '[]'::jsonb ELSE w.now->'applicationPermissions' END) id),
  needs AS (
    SELECT jsonb_build_array(p.id,p.resource,s.shared) AS pair FROM selected s LEFT JOIN active p ON p.id=s.id
    UNION SELECT tick FROM wider w CROSS JOIN LATERAL jsonb_array_elements(w.ticks) tick)
  SELECT CASE
    WHEN prior IS NULL OR later IS NULL OR jsonb_typeof(later->'permissions') IS DISTINCT FROM 'array'
      OR jsonb_typeof(prior->'permissions') IS DISTINCT FROM 'array' THEN 'RIGHT_COMES_BACK'
    WHEN (EXISTS (SELECT FROM approvals) OR EXISTS (SELECT FROM masks)
       OR EXISTS (SELECT FROM outside) OR EXISTS (SELECT FROM wider WHERE owners))
      AND platform.staff_has_role(t,e,author,'staff-owner') IS NOT TRUE THEN 'OWNER_SEAT_REQUIRED'
    WHEN EXISTS (SELECT FROM unread)
      OR NOT north_star_internal.staff_live_holds(t,e,author,coalesce((SELECT jsonb_agg(pair) FROM needs),'[]'))
      THEN 'RIGHT_COMES_BACK' END
$$;

-- Ending the second save of a role can expose a tick on the first save.
-- That first member did not move. The same is true for earlier revisions,
-- approvals and rules. Compare effective rows, preserving the owning object
-- and translating stored names back to the names the existing gates ask.
-- These projections are for admission only, never for replay or grants.
CREATE FUNCTION north_star_internal.staff_live_returns(t uuid,e uuid,channel text,prior jsonb,later jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH forms AS MATERIALIZED (
    SELECT d.side,r.content||jsonb_build_object('kind',r.kind) AS member
      FROM (VALUES (1,prior),(2,later)) d(side,design)
      CROSS JOIN LATERAL (
        SELECT 'saveStaffRole' AS kind,jsonb_build_object('role',v) AS content
          FROM jsonb_array_elements(design->'staffRoles') v WHERE v ? 'choices'
        UNION ALL SELECT 'declareRoleReads',v||jsonb_build_object('ownUnder',v->'ownTreeId')
          FROM jsonb_array_elements(design->'roleReads') v WHERE v ? 'ownTreeId'
        UNION ALL SELECT 'requireApproval',(v->'approval')||jsonb_build_object('transition',v->'transitionId')
          FROM jsonb_array_elements(design->'stateMachines') m,jsonb_array_elements(m->'transitions') v
         WHERE m->>'lifecycle' IS DISTINCT FROM 'retired' AND v ? 'approval'
        UNION ALL SELECT 'requireApproval',jsonb_build_object('operation',v->'operationId','changes',v->'changeApproval')
          FROM jsonb_array_elements(design->'operations') v
         WHERE v->>'lifecycle' IS DISTINCT FROM 'retired' AND v ? 'changeApproval'
        UNION ALL SELECT 'addPopupActionRevision',v||jsonb_build_object('surface',s->'surfaceId')
          FROM jsonb_array_elements(design->'surfaces') s,jsonb_array_elements(s->'popupActions') v
         WHERE s->>'lifecycle' IS DISTINCT FROM 'retired' AND v->>'status' IS DISTINCT FROM 'retired'
        UNION ALL SELECT kind,s->field FROM jsonb_array_elements(design->'surfaces') s
          CROSS JOIN (VALUES ('report','addReportRevision'),('measure','addMeasureRevision')) x(field,kind)
         WHERE s->>'lifecycle' IS DISTINCT FROM 'retired' AND s ? field
        UNION ALL SELECT 'addDocumentTemplateRevision',v
          FROM jsonb_array_elements(design->'documentTemplatePointers') p
          LEFT JOIN jsonb_array_elements(design->'documentTemplateRevisions') v
            ON (p->'templateId',p->'activeRevisionId')=(v->'templateId',v->'revisionId')
         WHERE p->>'activeRevisionId' IS NOT NULL
        UNION ALL SELECT 'declareMatching',v||jsonb_build_object('byItself',v->'itself')
          FROM jsonb_array_elements(design->'amountMatching') v WHERE v ? 'itself'
        UNION ALL SELECT 'declareRowRule',v FROM jsonb_array_elements(design->'rowRules') v WHERE v ? 'alone'
        UNION ALL SELECT 'declareStartingValue',v FROM jsonb_array_elements(design->'resolvedValues') v
         WHERE v#>'{remembers,guess}' IS NOT NULL
        UNION ALL SELECT 'declareRecordCodes',v FROM jsonb_array_elements(design->'recordCodes') v WHERE v ? 'camera'
        UNION ALL SELECT 'declareNumbering',jsonb_build_object('fieldId',v->'fieldId','numbering',v->'numbering')
          FROM jsonb_array_elements(design->'fields') v
         WHERE v->>'lifecycle' IS DISTINCT FROM 'retired' AND v#>'{numbering,onMoves}' IS NOT NULL
        UNION ALL SELECT 'declareFollower',v FROM jsonb_array_elements(design->'recordFollowers') v
         WHERE v#>'{date,stopOf}' IS NOT NULL
        UNION ALL SELECT 'declareFirstPage',jsonb_build_object('page',v->'pageId','asks',a)
          FROM jsonb_array_elements(design->'ownPages') v,jsonb_array_elements(v->'parts') a
         WHERE a->>'kind'='try'
        UNION ALL SELECT 'declareFileImport',v FROM jsonb_array_elements(design->'fileImports') v WHERE v ? 'step'
        UNION ALL SELECT 'addWorkPlan',jsonb_build_object('surfaceId',s->'surfaceId','source',v)
          FROM jsonb_array_elements(design->'surfaces') s,
               jsonb_array_elements(s#>'{calendarResourceRows,body,sources}') v
         WHERE s->>'lifecycle' IS DISTINCT FROM 'retired' AND v->>'kind'='plannedWork'
      ) r),
  restored AS (
    SELECT member FROM forms WHERE side=2 EXCEPT SELECT member FROM forms WHERE side=1)
  SELECT prior IS NOT NULL AND later IS NOT NULL AND NOT EXISTS (
    SELECT FROM restored WHERE member IS NULL
      OR north_star_internal.staff_change_admitted(t,e,channel,member) IS NOT TRUE
      OR north_star_internal.staff_member_closed_part(member) IS NOT FALSE)
$$;

-- One check for the review and the decision. No worker-supplied grant,
-- app, account or list of effective members reaches this interface.
CREATE FUNCTION north_star_internal.staff_live_refusal(t uuid,e uuid,source uuid,k platform.customization_patches)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE change jsonb:=convert_from(k.payload,'UTF8')::jsonb; forms jsonb; members jsonb; whole jsonb;
  prior jsonb; later jsonb; BEGIN
  IF change->>'kind'='changeSet' AND EXISTS (SELECT FROM jsonb_array_elements(change->'patches') member
    WHERE member->>'kind'='declareLiveChange') THEN RETURN 'KIND_NOT_ADMITTED'; END IF;
  IF change->>'kind' IS DISTINCT FROM 'declareLiveChange' AND k.patch_kind IS DISTINCT FROM 'declareLiveChange'
    THEN RETURN NULL; END IF;
  IF (k.tenant_id,k.environment_id,k.patch_kind) IS DISTINCT FROM (t,e,'declareLiveChange'::text)
    OR change->>'kind' IS DISTINCT FROM 'declareLiveChange'
    OR north_star_internal.staff_change_admitted(t,e,k.channel,change) IS NOT TRUE THEN RETURN 'KIND_NOT_ADMITTED'; END IF;
  IF NOT EXISTS (SELECT FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id,
       r.app_package_revision_id)=(t,e,source,k.parent_revision_id))
    OR EXISTS (SELECT FROM platform.customization_patches other WHERE (other.tenant_id,other.environment_id,
       other.resulting_release_id)=(t,e,k.resulting_release_id) AND other.patch_id<>k.patch_id)
    THEN RETURN 'STALE'; END IF;
  IF NOT EXISTS (SELECT FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,k.authored_by) AND a.status='active')
    OR north_star_internal.staff_holds_customize_author(t,e,k.authored_by) IS NOT TRUE THEN RETURN 'GRANT_LOST'; END IF;
  forms:=north_star_internal.staff_live_forms(north_star_internal.staff_live_history(t,e,source),k.patch_id,change);
  members:=forms->'examined';
  whole:=jsonb_build_object('kind','changeSet','patches',members);
  IF members IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(members) m
      WHERE north_star_internal.staff_change_admitted(t,e,k.channel,m) IS NOT TRUE
        OR north_star_internal.staff_member_closed_part(m) IS NOT FALSE)
    OR north_star_internal.staff_part_waits(t,e,whole) IS NOT FALSE
    OR north_star_internal.staff_set_approvals_told(whole) IS NOT TRUE THEN RETURN 'KIND_NOT_ADMITTED'; END IF;
  IF north_star_internal.staff_approvals_kept(t,e,source,
       jsonb_build_object('kind','changeSet','patches',forms->'applied'),k.authored_by) IS NOT TRUE
    THEN RETURN 'OWNER_SEAT_REQUIRED'; END IF;
  prior:=platform.document_app(t,e,source);
  later:=platform.document_app(t,e,k.resulting_release_id);
  IF north_star_internal.staff_live_returns(t,e,k.channel,prior,later) IS NOT TRUE
    THEN RETURN 'KIND_NOT_ADMITTED'; END IF;
  RETURN north_star_internal.staff_live_needs(t,e,k.authored_by,prior,later); END $$;

-- Count people, not grants. Use the candidate selections and tick pairs
-- exactly as the live catalogue does. A reopened ending may change more
-- than one role. Re-counting makes a changed impact invalidate a signature.
CREATE FUNCTION north_star_internal.staff_live_holders(t uuid,e uuid,target uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH app AS MATERIALIZED (SELECT platform.document_app(t,e,target) AS design),
  roles AS MATERIALIZED (
    SELECT role->>'roleKey' AS name,north_star_internal.staff_grants_with(
      CASE WHEN role->'sharedNames'='true'::jsonb AND jsonb_typeof(role->'applicationPermissions')='array'
        THEN north_star_internal.staff_shared_names_grants(selected.grants) ELSE selected.grants END,
      north_star_internal.staff_choice_grants(design,role)) AS grants
      FROM app,jsonb_array_elements(design->'staffRoles') role
      CROSS JOIN LATERAL (SELECT north_star_internal.staff_selected_grants(design,
        north_star_internal.program_role_selection(t,e,target,design,role),role->'manageStaff'='true'::jsonb) AS grants) selected
     WHERE (role->'manageStaff'='false'::jsonb AND jsonb_typeof(role->'applicationPermissions')='array')
        OR role->'applicationPermissions'='"all"'::jsonb)
  SELECT jsonb_build_object('roleHolders',CASE count(DISTINCT m.principal_id)
      WHEN 0 THEN 'Nobody loses a right through their role when this goes live.'
      WHEN 1 THEN '1 person loses a right through their role when this goes live.'
      ELSE count(DISTINCT m.principal_id)::text||' people lose rights through their roles when this goes live.' END)
    FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    JOIN roles ON r.role_key='staff-business:'||roles.name||':'||r.role_id::text
   WHERE (m.tenant_id,m.environment_id)=(t,e) AND m.staff_company_assignment AND m.revoked_at IS NULL
     AND r.staff_role_version AND r.revoked_at IS NULL AND g.revoked_at IS NULL
     AND NOT roles.grants @> jsonb_build_array(jsonb_build_array(g.permission_id,g.resource_id))
$$;

-- The staff activation service asks this again inside the swap transaction.
-- Hold account and policy epoch through the swap. A replay of a committed
-- decision must remain readable after the author's membership changes.
CREATE FUNCTION north_star_internal.staff_live_current(a platform.release_approvals)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE p platform.release_activation_preparations; k platform.customization_patches; BEGIN
  IF (a.tenant_id,a.environment_id) IS DISTINCT FROM (nullif(current_setting('north_star.tenant_id',true),'')::uuid,
       nullif(current_setting('north_star.environment_id',true),'')::uuid) THEN RETURN false; END IF;
  SELECT x.* INTO STRICT p FROM platform.release_activation_preparations x
    WHERE (x.tenant_id,x.environment_id,x.preparation_id)=(a.tenant_id,a.environment_id,a.preparation_id);
  IF p.staff_review_patch_id IS NULL THEN RETURN true; END IF;
  SELECT x.* INTO STRICT k FROM platform.customization_patches x
    WHERE (x.tenant_id,x.environment_id,x.patch_id)=(p.tenant_id,p.environment_id,p.staff_review_patch_id);
  IF k.patch_kind<>'declareLiveChange' THEN RETURN true; END IF;
  IF EXISTS (SELECT FROM platform.release_activation_swap_receipts s
        WHERE (s.tenant_id,s.environment_id,s.approval_id)=(a.tenant_id,a.environment_id,a.approval_id))
     OR EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
        WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id)
          AND o.terminal) THEN RETURN true; END IF;
  PERFORM FROM platform.staff_accounts s
    WHERE (s.tenant_id,s.environment_id,s.principal_id)=(p.tenant_id,p.environment_id,k.authored_by)
      AND s.status='active' FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM FROM platform.current_policy_epochs x
    WHERE (x.tenant_id,x.environment_id)=(p.tenant_id,p.environment_id) FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  RETURN north_star_internal.staff_live_refusal(p.tenant_id,p.environment_id,p.expected_release_id,k) IS NULL; END $$;

REVOKE ALL ON FUNCTION north_star_internal.staff_live_current(platform.release_approvals),
  north_star_internal.staff_live_history(uuid,uuid,uuid),
  north_star_internal.staff_live_places(jsonb,jsonb),
  north_star_internal.staff_live_forms(jsonb,uuid,jsonb),
  north_star_internal.staff_live_holds(uuid,uuid,uuid,jsonb),
  north_star_internal.staff_live_needs(uuid,uuid,uuid,jsonb,jsonb),
  north_star_internal.staff_live_returns(uuid,uuid,text,jsonb,jsonb),
  north_star_internal.staff_live_refusal(uuid,uuid,uuid,platform.customization_patches),
  north_star_internal.staff_live_holders(uuid,uuid,uuid) FROM PUBLIC;

-- Retain every existing condition. Each predecessor must occur once, as
-- in 0509 and 0511. The upgrade and step-back roads keep their own checks.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    (1,'north_star_internal','staff_review_refusal',
      $a$  RETURN refusal; END $a$,
      $b$  IF refusal IS NULL THEN refusal:=north_star_internal.staff_live_refusal(t,e,live.release_id,k); END IF;
  RETURN refusal; END $b$),
    (2,'north_star_internal','staff_release_terms',
      $a$    || CASE WHEN p.staff_step_back_by IS NOT NULL THEN jsonb_build_object('stepBack',$a$,
      $b$    || CASE WHEN u.upgrade_id IS NULL AND x.terms#>>'{0,change,kind}'='declareLiveChange'
        THEN north_star_internal.staff_live_holders(t,e,r.release_id) ELSE '{}'::jsonb END
    || CASE WHEN p.staff_step_back_by IS NOT NULL THEN jsonb_build_object('stepBack',$b$),
    (3,'north_star_internal','staff_release_terms',
      $a$    -- STAFF-DRAFTS-1: a review its author withdrew is never offered again.$a$,
      $b$    -- A live change never goes by the older path with no reviewed patch.
    AND (u.upgrade_id IS NOT NULL OR NOT EXISTS (
      SELECT FROM jsonb_array_elements(x.terms) term
       WHERE (term#>>'{change,kind}'='declareLiveChange'
           OR jsonb_path_exists(term,'$.change.patches[*] ? (@.kind == "declareLiveChange")'))
         AND (p.staff_review_patch_id IS DISTINCT FROM (term->>'patch')::uuid OR NOT EXISTS (
           SELECT FROM platform.customization_patches k
            WHERE (k.tenant_id,k.environment_id,k.patch_id)=(t,e,p.staff_review_patch_id)
              AND north_star_internal.staff_live_refusal(t,e,a.release_id,k) IS NULL))))
    -- STAFF-DRAFTS-1: a review its author withdrew is never offered again.$b$),
    (4,'platform','staff_activation_approved',
      $a$    AND t=nullif(current_setting('north_star.tenant_id',true),'')::uuid AND e=nullif(current_setting('north_star.environment_id',true),'')::uuid)$a$,
      $b$    AND t=nullif(current_setting('north_star.tenant_id',true),'')::uuid AND e=nullif(current_setting('north_star.environment_id',true),'')::uuid
    AND north_star_internal.staff_live_current(a))$b$)
  ) v(n,place,name,was,becomes) ORDER BY n LOOP
    SELECT pg_catalog.pg_get_functiondef(f.oid) INTO STRICT said FROM pg_catalog.pg_proc f
      WHERE f.pronamespace=x.place::regnamespace AND f.proname=x.name;
    IF length(said)-length(replace(said,x.was,'')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'CHANGE-RIGHTS-DB-1: % predecessor % changed',x.name,x.n; END IF;
    EXECUTE replace(said,x.was,x.becomes); END LOOP; END $$;
ALTER FUNCTION platform.staff_activation_approved(uuid,uuid,uuid) VOLATILE;
