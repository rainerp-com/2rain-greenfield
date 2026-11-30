-- Installed only for work-matching scenarios, before the fixture pins its release.
CREATE FUNCTION pg_temp.work_matching_payload(family text,payload jsonb,related boolean)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE rule jsonb:=jsonb_build_object('source','candidate','required',true,'workFields',
  jsonb_build_array('example.booking:field.required_value','example.booking:field.alternate_value'),'fieldId','example.booking:field.offered_value');
  field_col jsonb:=jsonb_build_object('canonicalFieldId','example.booking:field.offered_value','physicalName','offered_value');
BEGIN
  IF related THEN rule:=rule||jsonb_build_object('source','related','required',false,
    'queryId','example.booking:query.qualification','relationId','example.booking:relation.candidate'); END IF;
  CASE family WHEN 'operation-catalog' THEN
    SELECT jsonb_set(payload,'{operations}',jsonb_agg(CASE WHEN op#>>'{booking,operation}'='hold'
      AND op#>>'{booking,bindingVersion}'='booking.commitment/v1' THEN jsonb_set(op,'{booking,resourceEligibility}',rule) ELSE op END))
      INTO payload FROM jsonb_array_elements(payload->'operations') op;
  WHEN 'query-catalog' THEN
    payload:=jsonb_set(payload,'{queries}',(payload->'queries')||jsonb_build_array(jsonb_build_object(
      'queryId','example.booking:query.qualification','tier','q0','queryType','list','sourceEntityId','example.booking:entity.qualification',
      'lifecycle','active','permissionId','example.booking:permission.qualification')));
  WHEN 'storage-target' THEN
    payload:=jsonb_set(payload,'{entities,1,columns}',jsonb_build_array(
      jsonb_build_object('canonicalFieldId','example.booking:field.required_value','physicalName','required_value'),
      jsonb_build_object('canonicalFieldId','example.booking:field.alternate_value','physicalName','alternate_value')));
    payload:=jsonb_set(payload,'{entities,2,columns}',(payload#>'{entities,2,columns}')||jsonb_build_array(field_col));
    payload:=jsonb_set(payload,'{entities}',(payload->'entities')||jsonb_build_array(jsonb_build_object('entityId','example.booking:entity.qualification',
      'lifecycle','active','legalEntity',jsonb_build_object('column','legal_entity_id'),'physicalTableName','test_qualifications','columns',jsonb_build_array(field_col))));
    payload:=jsonb_set(payload,'{relations}',(payload->'relations')||jsonb_build_array(jsonb_build_object('relationId','example.booking:relation.candidate',
      'sourceEntityId','example.booking:entity.qualification','targetEntityId','example.booking:entity.asset','ownership','reference',
      'relationColumn',jsonb_build_object('physicalName','candidate_id'))));
  END CASE;
  RETURN payload;
END $$;
