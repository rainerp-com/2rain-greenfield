# CHECK-MACHINE-1: first causes, at a1e291cbad

Every one RAN in the program. How often each came follows with the whole list. Presses: `a0` is the first record of the type Falo, `b0` of Rime, `c0` of Tuka.

## 1. FALSE “NOTHING FOUND”: b at One

- What meets: own this act step move
- The program (stuck): review: {"recordId":"e57b49ae-063e-45f4-9994-2082f3e3cdbc","expectedRevision":1,"lines":[],"moveLines":[{"kind":"move","stepId":"northstar.app:linkedstep.custom_rimecphqo_one_to_two.move","operationId":"northstar.app:operation.custom_falocphqo_action_one_to_two","targetEntityId":"northstar.app:entity.custom_falocphqo","targetRecordId":"6c6b0f23-add9-4722-af54-e89eea65ab7f","outcome":"wrongState","fromStateId":"norths

1. make a
2. a0 “One to two”
3. a0 “Two to three”
4. make b on a0
5. b0 “One to two” — REFUSED review: {"recordId":"e57b49ae-063e-45f4-9994-2082f3e3cdbc","expectedRevision":1,"lines":[],"moveLines":[{"kind":"move","stepId":"northstar.app:linkedstep.custom_rimecphqo_one_to_two.move","operationId":"northstar.app:operation.custom_falocphqo_action_one_to_two","targetEntityId":"northstar.app:entity.cu

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
```

## 2. FALSE “NOTHING FOUND”: b One>Two

- What meets: other has lines; own this act step set
- The program (untold): review: {"recordId":"fede939b-dd80-43cc-9ae5-758c788f2f94","expectedRevision":1,"lines":[],"actionLines":[{"kind":"action","stepId":"northstar.app:linkedstep.custom_rimecpind_one_to_two","operationId":"northstar.app:operation.custom_falocpind_update","targetEntityId":"northstar.app:entity.custom_falocpind","targetRecordId":"e57c1cb5-9edc-4766-9f5d-55c679de839f","outcome":"rule","sets":{"fieldId":"northstar.app:field.

1. make a
2. a0 “One to two”
3. make b on a0
4. b0 “One to two” — REFUSED review: {"recordId":"fede939b-dd80-43cc-9ae5-758c788f2f94","expectedRevision":1,"lines":[],"actionLines":[{"kind":"action","stepId":"northstar.app:linkedstep.custom_rimecpind_one_to_two","operationId":"northstar.app:operation.custom_falocpind_update","targetEntityId":"northstar.app:entity.custom_falocpi

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_update","setField":{"fieldId":"field.custom_falo_pick","value":{"kind":"fixed","value":"option.custom_falo_pick_right"}}}
```

## 3. FALSE “NOTHING FOUND”: b at Two

- What meets: own this act waits linkedIn
- The program (stuck): MODULE_TRANSITION_GUARD_REFUSED: A name cannot two to one yet: Falocpiga A name is Two, not One. {"fieldAnchors":"[\"northstar.app:relation.custom_rimecpiga_falo\"]","blocking":"{\"title\":\"A name\",\"stage\":\"Two\",\"more\":false}"}

1. make a
2. a0 “One to two”
3. make b on a0
4. b0 “One to two”
5. b0 “Two to one” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: A name cannot two to one yet: Falocpiga A name is Two, not One. {"fieldAnchors":"[\"northstar.app:relation.custom_rimecpiga_falo\"]","blocking":"{\"title\":\"A name\",\"stage\":\"Two\",\"more\":false}"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"One","label":"Two to one"}]}
{"kind":"guardMove","entity":"entity.custom_rime","action":"Two to one","requires":{"kind":"linkedIn","link":"relation.custom_rime_falo","states":["One"]}}
```

## 4. FALSE “NOTHING FOUND”: a at Two

- What meets: own has lines; own this act waits hasLine
- The program (stuck): MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. A name has no line under “Rows” yet. Add one first. Nothing was changed. {}

1. make a
2. a0 “One to two”
3. a0 “Two to three” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. A name has no line under “Rows” yet. Add one first. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to three","requires":{"kind":"hasLine","lines":"relation.custom_falo_lines_parent"}}
```

## 5. FALSE “NOTHING FOUND”: a at Two

- What meets: other act step set; own locks; own this act waits linkedHereIn
- The program (stuck): MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. No Rimecpigs record links to A name yet, and one that is Four has to. Nothing was changed. {}

1. make a
2. a0 “One to two”
3. a0 “Two to three” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. No Rimecpigs record links to A name yet, and one that is Four has to. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Word","type":"text"}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two","locked":true},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"},{"label":"Four"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"Four","label":"Three to four"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_update","setField":{"fieldId":"field.custom_falo_word","value":{"kind":"fixed","value":"Written"}}}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to three","requires":{"kind":"linkedHereIn","link":"relation.custom_rime_falo","states":["Four"]}}
```

## 6. FALSE “NOTHING FOUND”: a at Two

- What meets: own has lines; own this act waits linesIn
- The program (stuck): MODULE_TRANSITION_GUARD_REFUSED: Two to one is not possible now. A name has no lines to answer. Nothing was changed. {}

1. make a
2. a0 “One to two”
3. a0 “Two to one” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to one is not possible now. A name has no lines to answer. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true},{"label":"Pick","type":"choice","required":true,"options":["Left","Right","Off"]}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"One","label":"Two to one"}]}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to one","requires":{"kind":"linesIn","lines":"relation.custom_falo_lines_parent","field":"field.custom_falo_lines_pick","answers":["Left"]}}
```

## 7. FALSE “NOTHING FOUND”: c at One

- What meets: other once; own this act step set
- The program (stuck): review: {"recordId":"05d15b41-e4f0-448f-a3b9-9f307f423c34","expectedRevision":1,"lines":[],"actionLines":[{"kind":"action","stepId":"northstar.app:linkedstep.custom_tukacpifd_one_to_two","operationId":"northstar.app:operation.custom_rimecpifd_update","targetEntityId":"northstar.app:entity.custom_rimecpifd","targetRecordId":"cf53497b-e2c4-472e-a48e-1250db093db9","outcome":"rule","sets":{"fieldId":"northstar.app:field.

1. make b
2. make c on b0
3. c0 “One to two” — REFUSED review: {"recordId":"05d15b41-e4f0-448f-a3b9-9f307f423c34","expectedRevision":1,"lines":[],"actionLines":[{"kind":"action","stepId":"northstar.app:linkedstep.custom_tukacpifd_one_to_two","operationId":"northstar.app:operation.custom_rimecpifd_update","targetEntityId":"northstar.app:entity.custom_rimecpi

```json
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Word","type":"text"}]}
{"kind":"addRecordType","label":"Tuka","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_tuka","label":"Rime","target":"entity.custom_rime","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_tuka","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addDerivedValue","schemaVersion":"v6","entity":"entity.custom_rime","value":{"kind":"createOnly","fieldId":"field.custom_rime_word"}}
{"kind":"addLinkedStep","entity":"entity.custom_tuka","action":"One to two","link":"relation.custom_tuka_rime","operation":"operation.custom_rime_update","setField":{"fieldId":"field.custom_rime_word","value":{"kind":"fixed","value":"Written"}}}
```

## 8. FALSE “NOTHING FOUND”: a One>Two

- What meets: button from own by an act; other kept
- The program (never): review: {"recordId":"424b90a6-5849-4c38-b98f-43e68c067c39","expectedRevision":1,"lines":[],"actionLines":[{"kind":"action","stepId":"northstar.app:linkedstep.custom_falocpilr_one_to_two","operationId":"northstar.app:operation.custom_falocpilr_rimecpilr_generate","targetEntityId":"northstar.app:entity.custom_falocpilr","targetRecordId":"424b90a6-5849-4c38-b98f-43e68c067c39","outcome":"rule","refusal":{"code":"MODULE_R

1. make a
2. a0 “One to two” — REFUSED review: {"recordId":"424b90a6-5849-4c38-b98f-43e68c067c39","expectedRevision":1,"lines":[],"actionLines":[{"kind":"action","stepId":"northstar.app:linkedstep.custom_falocpilr_one_to_two","operationId":"northstar.app:operation.custom_falocpilr_rimecpilr_generate","targetEntityId":"northstar.app:entity.cu

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo"}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareDocumentGeneration","schemaVersion":"v6","label":"Make Rime","source":"entity.custom_falo","target":{"kind":"create","entity":"entity.custom_rime","backLink":"relation.custom_rime_falo","header":[{"from":"field.custom_falo_name","to":"field.custom_rime_name"}],"repeat":"once"}}
{"kind":"addLinkedStep","entity":"entity.custom_falo","action":"One to two","operation":"operation.custom_falo_rime_generate"}
{"kind":"declareKeptWhile","entity":"entity.custom_rime","link":"relation.custom_rime_falo","linkedStates":["state.custom_falo_two"],"states":["state.custom_rime_two"],"actions":[]}
```

## 9. FALSE ALARM: a Two>Three

- What meets: own once; own this act waits whenThen
- The check: marked: Somebody makes a Falocpigf, presses “One to two”. It is Two now. “Two to three”: the check ““Two to three” waits: when “Pick” is “Off”, “Word” must be filled in.” has to pass, and it never passes while “Word” is empty when “Pick” is Off. The box in “New Falocpigf” may stay empty, and does not say so.

1. make a
2. a0 “One to two”
3. edit a0: Pick Off
4. a0 “Two to three” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: “Two to three” waits: when “Pick” is “Off”, “Word” must be filled in. {"fieldAnchors":"[\"northstar.app:field.custom_falocpigf_word\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]},{"label":"Word","type":"text"}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"addDerivedValue","schemaVersion":"v6","entity":"entity.custom_falo","value":{"kind":"createOnly","fieldId":"field.custom_falo_word"}}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to three","requires":{"kind":"whenThen","when":{"kind":"choice","field":"field.custom_falo_pick","options":["option.custom_falo_pick_off"]},"then":{"kind":"field","field":"field.custom_falo_word","is":"filled"}}}
```

## 10. FALSE ALARM: a One>Two

- What meets: own this act check answer
- The check: marked: Somebody makes a Falocphwb. It is One now. “One to two”: the check “The check cc does not pass.” has to pass, and it never passes while “Pick” is empty. The box in “New Falocphwb” and “Edit Falocphwb” may stay empty, and does not say so.

1. make a
2. a0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: The check cc does not pass. {"fieldAnchors":"[\"northstar.app:field.custom_falocphwb_name\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addValidation","rule":{"schemaVersion":"v6","kind":"validationRule","ruleId":"rule.custom_falo_cc","targetId":"entity.custom_falo","boundOperationIds":["operation.custom_falo_action_one_to_two"],"trigger":{"schemaVersion":"v6","kind":"afterDefaultsOrChangedFields"},"absence":{"schemaVersion":"v6","kind":"validationThreeValued"},"effect":"refuse","existingRecords":"grandfather","message":"The check cc does not pass.","fieldAnchors":["field.custom_falo_name"],"predicate":{"schemaVersion":"v6","kind":"all","terms":[{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_falo_name","select":"value"}},{"schemaVersion":"v6","kind":"comparison","operator":"equal","left":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_falo_pick","select":"value"},"right":{"schemaVersion":"v6","kind":"literal","scalar":{"kind":"text","value":"option.custom_falo_pick_left"}}}]}},"whenThen":true}
```

## 11. FALSE ALARM: a One>Two

- What meets: own this act waits numberGiven
- The check: marked: Somebody makes a Falocpicn. It is One now. “One to two”: “Size” has to be filled in. The box in “New Falocpicn” and “Edit Falocpicn” may stay empty, and does not say that it is needed for “One to two”.

1. make a
2. a0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: One to two is not possible now. “Size” on A name is empty. Write it there first. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Size","type":"number"}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"guardMove","entity":"entity.custom_falo","action":"One to two","requires":{"kind":"numberGiven","field":"field.custom_falo_size"}}
```

## 12. FALSE ALARM: c One>Two

- What meets: own this act waits textGiven
- The check: marked: Somebody makes a Tukacpicq. It is One now. “One to two”: “Word” has to be filled in. The box in “New Tukacpicq” and “Edit Tukacpicq” may stay empty, and does not say that it is needed for “One to two”.

1. make c
2. c0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: One to two is not possible now. “Word” on A name is empty. Write it there first. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Tuka","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Word","type":"text"}]}
{"kind":"declareLifecycle","entity":"entity.custom_tuka","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"guardMove","entity":"entity.custom_tuka","action":"One to two","requires":{"kind":"textGiven","field":"field.custom_tuka_word"}}
```

## 13. FALSE ALARM: b Two>One

- What meets: own another act step move; own this act step move
- The check: marked: Somebody makes a Rimecphyd, presses “One to two”. It is Two now. “Two to one”: “Falocphyd” has to be filled in, because the action also does something there. The box in “New Rimecphyd” may stay empty, and does not say that it is needed for “Two to one”.

1. make a
2. make b on a0
3. b0 “One to two”
4. b0 “Two to one”

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo"}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"One","label":"Two to one"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Two to one","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
```

## 14. FALSE ALARM: a One>Two

- What meets: own this act check number
- The check: marked: Somebody makes a Falocphyp. It is One now. “One to two”: the check “The check cc does not pass.” has to pass, and it never passes while “Size” is empty. The box in “New Falocphyp” and “Edit Falocphyp” may stay empty, and does not say so.

1. make a
2. a0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: The check cc does not pass. {"fieldAnchors":"[\"northstar.app:field.custom_falocphyp_size\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Size","type":"number"}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addValidation","rule":{"schemaVersion":"v6","kind":"validationRule","ruleId":"rule.custom_falo_cc","targetId":"entity.custom_falo","boundOperationIds":["operation.custom_falo_action_one_to_two"],"trigger":{"schemaVersion":"v6","kind":"afterDefaultsOrChangedFields"},"absence":{"schemaVersion":"v6","kind":"validationThreeValued"},"effect":"refuse","existingRecords":"grandfather","message":"The check cc does not pass.","fieldAnchors":["field.custom_falo_size"],"predicate":{"schemaVersion":"v6","kind":"comparison","operator":"lessThan","left":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_falo_size","select":"value"},"right":{"schemaVersion":"v6","kind":"literal","scalar":{"kind":"integer","value":"5"}}}}}
```

## 15. FALSE ALARM: a make

- What meets: own save check ifThen
- The check: marked: Somebody wants to make a Falocphsi. “New Falocphsi”: the check “The check cb does not pass.” has to pass, and it never passes while “Word” is empty. The box in “New Falocphsi” may stay empty, and does not say so.

1. make a (Day 2026-01-05) — REFUSED MODULE_VALIDATION_REFUSED: The check cb does not pass. {"fieldAnchors":"[\"northstar.app:field.custom_falocphsi_day\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Day","type":"date","required":true},{"label":"Word","type":"text"}]}
{"kind":"addValidation","rule":{"schemaVersion":"v6","kind":"validationRule","ruleId":"rule.custom_falo_cb","targetId":"entity.custom_falo","boundOperationIds":["operation.custom_falo_create","operation.custom_falo_update"],"trigger":{"schemaVersion":"v6","kind":"afterDefaultsOrChangedFields"},"absence":{"schemaVersion":"v6","kind":"validationThreeValued"},"effect":"refuse","existingRecords":"grandfather","message":"The check cb does not pass.","fieldAnchors":["field.custom_falo_day"],"predicate":{"schemaVersion":"v6","kind":"any","terms":[{"schemaVersion":"v6","kind":"not","term":{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_falo_day","select":"value"}}},{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_falo_word","select":"value"}}]}},"whenThen":true}
```

## 16. FALSE ALARM: c One>Two

- What meets: own this act waits whenThen
- The check: marked: Somebody makes a Tukacpimh. It is One now. “One to two”: the check ““One to two” waits: when “Pick” is “Right”, the record behind “Falo” must be in “One”.” has to pass, and it never passes while “Falocpimh” is empty when “Pick” is Right. The box in “New Tukacpimh” may stay empty, and does not say so.

1. make c (Pick Right)
2. c0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: “One to two” waits: when “Pick” is “Right”, the record behind “Falo” must be in “One”. {"fieldAnchors":"[\"northstar.app:relation.custom_tukacpimh_falo\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Tuka","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]}]}
{"kind":"addLink","entity":"entity.custom_tuka","label":"Falo","target":"entity.custom_falo"}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_tuka","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"guardMove","entity":"entity.custom_tuka","action":"One to two","requires":{"kind":"whenThen","when":{"kind":"choice","field":"field.custom_tuka_pick","options":["option.custom_tuka_pick_right"]},"then":{"kind":"linkedStage","link":"relation.custom_tuka_falo","stages":["state.custom_falo_one"]}}}
```

## 17. FALSE ALARM, but only after other acts: b One>Two

- What meets: own this act check linkedNumber
- The check: marked: Somebody makes a Rimecphtq. It is One now. “One to two”: the check “The check ce does not pass.” has to pass, and it never passes while “Load” is empty. The box in “New Falocphtq” and “Edit Falocphtq” may stay empty, and does not say so.

1. make a
2. make b on a0
3. b0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: The check ce does not pass. {"fieldAnchors":"[\"northstar.app:field.custom_rimecphtq_name\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Load","type":"number"}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addValidation","rule":{"schemaVersion":"v6","kind":"validationRule","ruleId":"rule.custom_rime_ce","targetId":"entity.custom_rime","boundOperationIds":["operation.custom_rime_action_one_to_two"],"trigger":{"schemaVersion":"v6","kind":"afterDefaultsOrChangedFields"},"absence":{"schemaVersion":"v6","kind":"validationThreeValued"},"effect":"refuse","existingRecords":"grandfather","message":"The check ce does not pass.","fieldAnchors":["field.custom_rime_name"],"predicate":{"schemaVersion":"v6","kind":"all","terms":[{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_rime_name","select":"value"}},{"schemaVersion":"v6","kind":"comparison","operator":"lessThan","left":{"schemaVersion":"v6","kind":"path","relationIds":["relation.custom_rime_falo"],"fieldId":"field.custom_falo_load"},"right":{"schemaVersion":"v6","kind":"literal","scalar":{"kind":"integer","value":"2"}}}]}},"whenThen":true}
```
