-- Additional released slots for the contention fixture, before the catalog is sealed.
DECLARE verb_name text; member_op jsonb; root_op jsonb; member_ids jsonb; slot_ids jsonb; position integer; BEGIN
  FOREACH verb_name IN ARRAY ARRAY['hold','confirm','cancel'] LOOP
    SELECT value INTO STRICT root_op FROM jsonb_array_elements(ops) WHERE value->>'operationId'='example.booking:operation.'||verb_name||'_unit';
    member_ids:='[]'; slot_ids:='[]';
    FOR position IN 1..5 LOOP
      member_op:=jsonb_set(root_op,'{operationId}',to_jsonb('example.booking:operation.'||verb_name||'_'||position));
      member_op:=jsonb_set(member_op,'{booking,slotId}',to_jsonb('example.booking:slot.role_'||position));
      member_op:=jsonb_set(member_op,'{booking,slotRevision}',to_jsonb('example.booking:revision.role_'||position));
      member_ids:=member_ids||jsonb_build_array(member_op->'operationId');
      slot_ids:=slot_ids||jsonb_build_array(member_op#>'{booking,slotId}');
      ops:=ops||jsonb_build_array(member_op);
    END LOOP;
    root_op:=jsonb_set(root_op,'{booking}',(root_op->'booking')||jsonb_build_object(
      'bindingVersion','booking.exactSet/v1','memberOperations',member_ids,'slots',slot_ids,
      'setId','example.booking:set.repair','setRevision','example.booking:revision.repair'));
    ops:=ops||jsonb_build_array(root_op||jsonb_build_object('operationId','example.booking:operation.set_'||verb_name,'confirmation','humanRequired'));
    -- A three-position set verifies a two-member subset still clears the legacy kit minimum.
    ops:=ops||jsonb_build_array(root_op||jsonb_build_object('operationId','example.booking:operation.three_'||verb_name,
      'confirmation','humanRequired','booking',(root_op->'booking')||jsonb_build_object(
      'memberOperations',member_ids-4-3,'slots',slot_ids-4-3,'setId','example.booking:set.three','setRevision','example.booking:revision.three')));
  END LOOP;
  -- A swap declared on one set slot: the replacement must be what every reader sees.
  SELECT value INTO STRICT member_op FROM jsonb_array_elements(ops) WHERE value->>'operationId'='example.booking:operation.swap_unit';
  member_op:=jsonb_set(member_op,'{operationId}','"example.booking:operation.swap_5"');
  member_op:=jsonb_set(member_op,'{booking,slotId}','"example.booking:slot.role_5"');
  member_op:=jsonb_set(member_op,'{booking,slotRevision}','"example.booking:revision.role_5"');
  ops:=ops||jsonb_build_array(member_op);
END;
