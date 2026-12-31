# CHECK-MACHINE-1: where the check at a1e291cbad and the program do not say the same

Out of the worlds 20000 to 21249: 1250 made by chance, 1090 walked in the program, 936 with a type that reads “nothing found”. Every world below RAN by itself, as small as the machine could make it. “to look at”: the walk was cut off before all was tried.

`a0` is the first record of the type Falo, `b0` of Rime, `c0` of Tuka; `a_lines0` is a line. The changes are ordinary ones of Customize, sent one after another; each ID there begins with `northstar.app:`, left out here. “In how many worlds” counts those made small and those that hold the same parts and were refused in the same words. Press them again, with any check: `node --import tsx test/postgres/config-machine.proof.ts shown test/fixtures/config-machine-causes.json`

|     | kind                  | cause                                                         | worlds | smallest   |
| --- | --------------------- | ------------------------------------------------------------- | ------ | ---------- |
| 1   | false "nothing found" | its own earlier action moved the linked record on             | 3      | 1a to 1c   |
| 2   | false "nothing found" | a step begins where the linked record does not stand any more | 35     | 2a to 2c   |
| 3   | false "nothing found" | whoever may press the action may not do its step              | 4      | 3a         |
| 4   | false "nothing found" | a step writes into a box that is fixed once                   | 7      | 4a         |
| 5   | false "nothing found" | a step writes on a record that takes no change at that stage  | 18     | 5a to 5c   |
| 6   | false "nothing found" | the action makes a record by a button that works once         | 8      | 6a         |
| 7   | false "nothing found" | what is kept while the linked record is agreed                | 6      | 7a to 7c   |
| 8   | false "nothing found" | lines are asked for where none can be written any more        | 19     | 8a to 8c   |
| 9   | false "nothing found" | waits for a stage of the linked record that has gone by       | 25     | 9a to 9b   |
| 10  | false "nothing found" | waits for all that link here, and nobody can bring that about | 14     | 10a to 10b |
| 11  | false "nothing found" | a refusal that nobody told                                    | 4      | 11a to 11b |
| 12  | to look at            | other ways to be stuck                                        | 3      |            |
| 13  | false alarm           | the box can be filled in there and then                       | 112    | 13a        |
| 14  | false alarm           | an earlier action asks for it already                         | 7      | 14a        |
| 15  | to look at            | and people get through on another record                      | 24     | 15a        |

## 1. FALSE “NOTHING FOUND”: its own earlier action moved the linked record on (3 worlds, RAN)

An action has a step that begins at a stage, or waits for one, that the same record's earlier action has left. The class of T04 and P02.

Numbers: 20144, 20393, 20736. Looks: 3.

### 1a. own another act step move; own this act waits linkedIn

The program (stuck, b at Two): MODULE_TRANSITION_GUARD_REFUSED: A name cannot two to one yet: Faloayelt A name is Two, not One. {"fieldAnchors":"[\"northstar.app:relation.custom_rimeayelt_falo\"]","blocking":"{\"title\":\"A name\",\"stage\":\"Two\",\"more\":false}"}

1. make a
2. make b on a0
3. b0 “One to two”
4. b0 “Two to one” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: A name cannot two to one yet: Faloayelt A name is Two, not One. {"fieldAnchors":"[\"northstar.app:relation.custom_rimeayelt_falo\"]","blocking":"{\"title\":\"A name\",\"stage\":\"Two\",\"more\":false}"

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"One","label":"Two to one"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
{"kind":"guardMove","entity":"entity.custom_rime","action":"Two to one","requires":{"kind":"linkedIn","link":"relation.custom_rime_falo","states":["One"]}}
```

### 1b. own another act step move; own this act step move

The program (stuck, b at Three): the review says no: its step faloayenf_action_one_to_two answers wrongState (it begins at “one”, the record stands at “three”)

1. make a
2. make b on a0
3. b0 “One to two”
4. b0 “Two to three”
5. b0 “Three to one” — REFUSED the review says no: its step faloayenf_action_one_to_two answers wrongState (it begins at “one”, the record stands at “three”)

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"One","to":"Three","label":"One to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"One","label":"Three to one"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Two to three","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_three"}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Three to one","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
```

### 1c. other has lines; own another act step move; own once; own this act step move; own this act step set

The program (stuck, b at Two): the review says no: its step faloayenc_action_three_to_four answers wrongState (it begins at “three”, the record stands at “two”)

1. make a (Size 3, Word Some)
2. make b on a0
3. b0 “One to two”
4. b0 “Two to three” — REFUSED the review says no: its step faloayenc_action_three_to_four answers wrongState (it begins at “three”, the record stands at “two”)

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Size","type":"number","required":true},{"label":"Word","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Note","type":"text"}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true},{"label":"Pick","type":"choice","required":true,"options":["Left","Right","Off"]}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"},{"label":"Four"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"Four","label":"Three to four"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"addDerivedValue","schemaVersion":"v6","entity":"entity.custom_rime","value":{"kind":"createOnly","fieldId":"field.custom_rime_note"}}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Two to three","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_three_to_four"}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Two to three","link":"relation.custom_rime_falo","operation":"operation.custom_falo_update","setField":{"fieldId":"field.custom_falo_word","value":{"kind":"fixed","value":"Written"}}}
```

## 2. FALSE “NOTHING FOUND”: a step begins where the linked record does not stand any more (35 worlds, RAN)

Somebody moved the linked record on by itself. The action is refused for good, and only Archive is left; for a wait on a stage the check says that, for a step it says nothing.

Numbers: 20002, 20045, 20060, 20064, 20066, 20097, 20099, 20141, 20144, 20145, …. Looks: 4.

### 2a. own this act step move

The program (stuck, b at One): the review says no: its step faloayeik_action_one_to_two answers wrongState (it begins at “one”, the record stands at “three”)

1. make a
2. a0 “One to two”
3. a0 “Two to three”
4. make b on a0
5. b0 “One to two” — REFUSED the review says no: its step faloayeik_action_one_to_two answers wrongState (it begins at “one”, the record stands at “three”)

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
```

### 2b. own another act step move; own this act step move

The program (stuck, b at Two): the review says no: its step faloayenf_action_one_to_three answers wrongState (it begins at “one”, the record stands at “two”)

1. make a
2. a0 “One to two”
3. make b on a0
4. b0 “One to two”
5. b0 “Two to three” — REFUSED the review says no: its step faloayenf_action_one_to_three answers wrongState (it begins at “one”, the record stands at “two”)

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"One","to":"Three","label":"One to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"One","label":"Three to one"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Two to three","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_three"}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Three to one","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
```

### 2c. other act check linkedStage; own this act step move

The program (stuck, b at Three): the review says no: its step faloayemw_action_one_to_two answers wrongState (it begins at “one”, the record stands at “three”)

1. make a
2. a0 “One to two”
3. a0 “Two to three”
4. make b on a0
5. b0 “One to two”
6. b0 “Two to three”
7. b0 “Three to two” — REFUSED the review says no: its step faloayemw_action_one_to_two answers wrongState (it begins at “one”, the record stands at “three”)

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Tuka","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"addLink","entity":"entity.custom_tuka","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"addLink","entity":"entity.custom_tuka","label":"Rime","target":"entity.custom_rime","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"Two","label":"Three to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_tuka","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Three to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
{"kind":"addValidation","rule":{"schemaVersion":"v6","kind":"validationRule","ruleId":"rule.custom_tuka_cj","targetId":"entity.custom_tuka","boundOperationIds":["operation.custom_tuka_action_two_to_three"],"trigger":{"schemaVersion":"v6","kind":"afterDefaultsOrChangedFields"},"absence":{"schemaVersion":"v6","kind":"validationThreeValued"},"effect":"refuse","existingRecords":"grandfather","message":"The check cj does not pass.","fieldAnchors":["field.custom_tuka_name"],"predicate":{"schemaVersion":"v6","kind":"all","terms":[{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_tuka_name","select":"value"}},{"schemaVersion":"v6","kind":"comparison","operator":"equal","left":{"schemaVersion":"v6","kind":"path","relationIds":["relation.custom_tuka_falo"],"fieldId":"derived_state_field.machine.custom_falo"},"right":{"schemaVersion":"v6","kind":"literal","scalar":{"kind":"text","value":"state.custom_falo_one"}}}]}},"whenThen":true}
```

## 3. FALSE “NOTHING FOUND”: whoever may press the action may not do its step (4 worlds, RAN)

The step takes a right that the only person with the action does not hold.

Numbers: 20236, 21027, 21045, 21169. Looks: 2.

### 3a. own this act step move; only these people

The program (stuck, b at Two): the review says no: its step faloayene_action_one_to_two answers permission (it begins at “one”, the record stands at “one”)

Who works there: Clerk.

1. Clerk: make a
2. Clerk: make b on a0
3. Clerk: b0 “One to two”
4. Clerk: b0 “Two to three” — REFUSED the review says no: its step faloayene_action_one_to_two answers permission (it begins at “one”, the record stands at “one”)

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Two to three","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two","whenRefused":"goOn"}
{"kind":"saveStaffRole","role":{"roleKey":"clerk-","label":"Clerk ","applicationPermissions":["permission.legal_entity_read","permission.custom_falo_read","permission.custom_falo_create","permission.custom_falo_update","permission.custom_falo_archive","permission.custom_rime_read","permission.custom_rime_create","permission.custom_rime_update","permission.custom_rime_archive","permission.custom_rime_action_one_to_two","permission.custom_rime_action_two_to_three"]}}
```

## 4. FALSE “NOTHING FOUND”: a step writes into a box that is fixed once (7 worlds, RAN)

The class of T18.

Numbers: 20506, 20549, 20704, 20799, 20924, 20950, 21172. Looks: 2.

### 4a. other once; own this act step set

The program (stuck, c at One): the review says no: its step rimeayejr_update answers rule, MODULE_FIELD_UNSUPPORTED

1. make b
2. make c on b0
3. c0 “One to two” — REFUSED the review says no: its step rimeayejr_update answers rule, MODULE_FIELD_UNSUPPORTED

```json
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Word","type":"text"}]}
{"kind":"addRecordType","label":"Tuka","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_tuka","label":"Rime","target":"entity.custom_rime","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_tuka","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addDerivedValue","schemaVersion":"v6","entity":"entity.custom_rime","value":{"kind":"createOnly","fieldId":"field.custom_rime_word"}}
{"kind":"addLinkedStep","entity":"entity.custom_tuka","action":"One to two","link":"relation.custom_tuka_rime","operation":"operation.custom_rime_update","setField":{"fieldId":"field.custom_rime_word","value":{"kind":"fixed","value":"Written"}}}
```

## 5. FALSE “NOTHING FOUND”: a step writes on a record that takes no change at that stage (18 worlds, RAN)

The linked record has lines and has left its first stage, or its stage is locked.

Numbers: 20077, 20078, 20106, 20162, 20174, 20252, 20375, 20382, 20487, 20604, …. Looks: 7.

### 5a. other locks; own this act step set

The program (stuck, b at Three): the review says no: its step faloayemd_update answers rule, MODULE_OPERATION_PRECONDITION_REFUSED

1. make a
2. a0 “One to two”
3. make b on a0
4. b0 “One to two”
5. b0 “Two to three”
6. b0 “Three to one” — REFUSED the review says no: its step faloayemd_update answers rule, MODULE_OPERATION_PRECONDITION_REFUSED

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two","locked":true,"role":"success"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"One","label":"Three to one"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"Three to one","link":"relation.custom_rime_falo","operation":"operation.custom_falo_update","setField":{"fieldId":"field.custom_falo_pick","value":{"kind":"fixed","value":"option.custom_falo_pick_right"}}}
```

### 5b. other has lines; own this act step set

The program (stuck, b at One): the review says no: its step faloayeil_update answers rule, MODULE_OPERATION_PRECONDITION_REFUSED

1. make a
2. a0 “One to two”
3. make b on a0
4. b0 “One to two” — REFUSED the review says no: its step faloayeil_update answers rule, MODULE_OPERATION_PRECONDITION_REFUSED

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_update","setField":{"fieldId":"field.custom_falo_pick","value":{"kind":"fixed","value":"option.custom_falo_pick_right"}}}
```

### 5c. other act waits linkedHereIn; other locks; own this act step set

The program (stuck, b at One): the review says no: its step faloayejj_update answers rule, MODULE_OPERATION_PRECONDITION_REFUSED

1. make a
2. a0 “One to two”
3. make b on a0
4. b0 “One to two” — REFUSED the review says no: its step faloayejj_update answers rule, MODULE_OPERATION_PRECONDITION_REFUSED

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Word","type":"text"}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two","locked":true},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"},{"label":"Four"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"Four","label":"Three to four"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_update","setField":{"fieldId":"field.custom_falo_word","value":{"kind":"fixed","value":"Written"}}}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to three","requires":{"kind":"linkedHereIn","link":"relation.custom_rime_falo","states":["Four"]}}
```

## 6. FALSE “NOTHING FOUND”: the action makes a record by a button that works once (8 worlds, RAN)

The button was pressed by hand, or the action was done before: the action is refused ever after.

Numbers: 20621, 20682, 20690, 20693, 20956, 21080, 21163, 21192. Looks: 2.

### 6a. button from own by an act

The program (stuck, a at One): the review says no: its step faloayenb_tukaayenb_generate answers rule, SEMANTIC_OPERATION_INPUT_INVALID

1. make a
2. a0 “Make c”
3. a0 “One to two” — REFUSED the review says no: its step faloayenb_tukaayenb_generate answers rule, SEMANTIC_OPERATION_INPUT_INVALID

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Tuka","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_tuka","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareDocumentGeneration","schemaVersion":"v6","label":"Make Tuka","source":"entity.custom_falo","target":{"kind":"create","entity":"entity.custom_tuka","backLink":"relation.custom_tuka_falo","header":[{"from":"field.custom_falo_name","to":"field.custom_tuka_name"}],"repeat":"once"}}
{"kind":"addLinkedStep","entity":"entity.custom_falo","action":"One to two","operation":"operation.custom_falo_tuka_generate"}
```

## 7. FALSE “NOTHING FOUND”: what is kept while the linked record is agreed (6 worlds, RAN)

Nothing joins, leaves or moves on while the other record stands there: an action, a button or a wait that needs just that is never done.

Numbers: 20012, 20057, 20326, 20538, 20791, 20882. Looks: 4.

### 7a. button from own by an act; other kept

The program (stuck, a at One): the review says no: its step faloayejx_rimeayejx_generate answers rule, MODULE_RECORD_KEPT

1. make a
2. a0 “One to two” — REFUSED the review says no: its step faloayejx_rimeayejx_generate answers rule, MODULE_RECORD_KEPT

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

### 7b. own another act step move; own kept

The program (never, b Two>Three): MODULE_RECORD_KEPT: This Rimeayekw record is Two. While its Faloayekw is Two it stays as it was agreed, with its lines. Nothing was changed. No action of the Faloayekw leads back from where it is now. {}

1. make a
2. make b on a0
3. b0 “One to two”
4. b0 “Two to three” — REFUSED MODULE_RECORD_KEPT: This Rimeayekw record is Two. While its Faloayekw is Two it stays as it was agreed, with its lines. Nothing was changed. No action of the Faloayekw leads back from where it is now. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
{"kind":"declareKeptWhile","entity":"entity.custom_rime","link":"relation.custom_rime_falo","linkedStates":["state.custom_falo_two"],"states":["state.custom_rime_two"],"actions":[]}
```

### 7c. other kept; own this act waits linkedHereIn

The program (stuck, a at Two): MODULE_TRANSITION_GUARD_REFUSED: Two to one is not possible now. Rimebqmtz Other is Two. Every Rimebqmtz record that links to A name must be Three. Nothing was changed. {}

1. make a
2. make b on a0
3. b0 “One to two”
4. a0 “One to two”
5. a0 “Two to one” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to one is not possible now. Rimebqmtz Other is Two. Every Rimebqmtz record that links to A name must be Three. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo"}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"One","label":"Two to one"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"One","to":"Three","label":"One to three"}]}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to one","requires":{"kind":"linkedHereIn","link":"relation.custom_rime_falo","states":["Three"],"whenNone":"allow"}}
{"kind":"declareKeptWhile","entity":"entity.custom_rime","link":"relation.custom_rime_falo","linkedStates":["state.custom_falo_two"],"states":["state.custom_rime_two"],"actions":[]}
```

## 8. FALSE “NOTHING FOUND”: lines are asked for where none can be written any more (19 worlds, RAN)

The class of T15; also an answer on each line.

Numbers: 20077, 20134, 20204, 20519, 20630, 20634, 20732, 20756, 20820, 20847, …. Looks: 7.

### 8a. own has lines; own this act waits hasLine

The program (stuck, a at Two): MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. A name has no line under “Rows” yet. Add one first. Nothing was changed. {}

1. make a
2. a0 “One to two”
3. a0 “Two to three” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. A name has no line under “Rows” yet. Add one first. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to three","requires":{"kind":"hasLine","lines":"relation.custom_falo_lines_parent"}}
```

### 8b. own has lines; own this act waits linesIn

The program (stuck, a at Two): MODULE_TRANSITION_GUARD_REFUSED: Two to one is not possible now. A name has no lines to answer. Nothing was changed. {}

1. make a
2. a0 “One to two”
3. a0 “Two to one” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to one is not possible now. A name has no lines to answer. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true},{"label":"Pick","type":"choice","required":true,"options":["Left","Right","Off"]}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"One","label":"Two to one"}]}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to one","requires":{"kind":"linesIn","lines":"relation.custom_falo_lines_parent","field":"field.custom_falo_lines_pick","answers":["Left"]}}
```

### 8c. other act step move; other worked; own has lines; own this act waits hasLine

The program (stuck, a at Three): MODULE_TRANSITION_GUARD_REFUSED: Three to one is not possible now. Other has no line under “Rows” yet. Add one first. Nothing was changed. {}

1. make a
2. a0 “One to two”
3. a0 “Two to three”
4. make b (Height 4) on a0
5. b0 “One to two”
6. make b on a0
7. b1 “One to two”
8. a0 “Three to one” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Three to one is not possible now. Other has no line under “Rows” yet. Add one first. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]},{"label":"Height","type":"exactDecimal","precision":18,"scale":2}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"One","label":"Three to one"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addDerivedValue","schemaVersion":"v6","entity":"entity.custom_rime","value":{"kind":"derived","fieldId":"field.custom_rime_pick","expression":{"kind":"conditional","when":{"kind":"compare","operator":"greaterThan","left":{"kind":"field","fieldId":"field.custom_rime_height"},"right":{"kind":"decimalLiteral","value":"5"}},"then":{"kind":"textLiteral","value":"option.custom_rime_pick_left"},"else":{"kind":"textLiteral","value":"option.custom_rime_pick_right"}}}}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_three_to_one","whenRefused":"goOn"}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Three to one","requires":{"kind":"hasLine","lines":"relation.custom_falo_lines_parent"}}
```

## 9. FALSE “NOTHING FOUND”: waits for a stage of the linked record that has gone by (25 worlds, RAN)

The action leads back, or waits by a "when, then": nothing is told, though nothing leads on but Archive.

Numbers: 20036, 20066, 20080, 20107, 20143, 20301, 20311, 20327, 20378, 20561, …. Looks: 2.

### 9a. own this act waits linkedIn

The program (stuck, b at Two): MODULE_TRANSITION_GUARD_REFUSED: A name cannot two to one yet: Faloayein A name is Two, not One. {"fieldAnchors":"[\"northstar.app:relation.custom_rimeayein_falo\"]","blocking":"{\"title\":\"A name\",\"stage\":\"Two\",\"more\":false}"}

1. make a
2. a0 “One to two”
3. make b on a0
4. b0 “One to two”
5. b0 “Two to one” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: A name cannot two to one yet: Faloayein A name is Two, not One. {"fieldAnchors":"[\"northstar.app:relation.custom_rimeayein_falo\"]","blocking":"{\"title\":\"A name\",\"stage\":\"Two\",\"more\":false}"

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"One","label":"Two to one"}]}
{"kind":"guardMove","entity":"entity.custom_rime","action":"Two to one","requires":{"kind":"linkedIn","link":"relation.custom_rime_falo","states":["One"]}}
```

### 9b. own locks; own this act waits whenThen

The program (stuck, b at Three): MODULE_TRANSITION_GUARD_REFUSED: “One to two” waits: when “Pick” is “Left”, the record behind “Falo” must be in “One”. {"fieldAnchors":"[\"northstar.app:relation.custom_rimeayeko_falo\"]"}

1. make a
2. make b (Pick Left) on a0
3. b0 “One to two”
4. a0 “One to two”
5. b0 “Two to three”
6. b0 “Three to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: “One to two” waits: when “Pick” is “Left”, the record behind “Falo” must be in “One”. {"fieldAnchors":"[\"northstar.app:relation.custom_rimeayeko_falo\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three","locked":true}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"Two","label":"Three to two"}]}
{"kind":"guardMove","entity":"entity.custom_rime","action":"One to two","requires":{"kind":"whenThen","when":{"kind":"choice","field":"field.custom_rime_pick","options":["option.custom_rime_pick_left"]},"then":{"kind":"linkedStage","link":"relation.custom_rime_falo","stages":["state.custom_falo_one"]}}}
```

## 10. FALSE “NOTHING FOUND”: waits for all that link here, and nobody can bring that about (14 worlds, RAN)

One of them ended elsewhere, or can never come to that stage.

Numbers: 20228, 20242, 20283, 20487, 20500, 20642, 20653, 20698, 20798, 20923, …. Looks: 5.

### 10a. other has lines; own this act waits linkedHereIn

The program (stuck, a at Two): MODULE_TRANSITION_GUARD_REFUSED: Two to one is not possible now. Tukaayelg A name is Four, Tukaayelg A name is Four. Every Tukaayelg record that links to A name must be Three. Nothing was changed. {}

1. make a
2. a0 “One to two”
3. make c on a0
4. c0 “One to two”
5. c0 “Two to four”
6. make c on a0
7. make c_lines (Item Some) on c1
8. c1 “One to two”
9. c1 “Two to four”
10. a0 “Two to one” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to one is not possible now. Tukaayelg A name is Four, Tukaayelg A name is Four. Every Tukaayelg record that links to A name must be Three. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Tuka","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_tuka","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"addLineTable","entity":"entity.custom_tuka","label":"Rows","fields":[{"label":"Item","type":"text","required":true}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"One","label":"Two to one"}]}
{"kind":"declareLifecycle","entity":"entity.custom_tuka","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"},{"label":"Four"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Two","to":"Four","label":"Two to four"}]}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to one","requires":{"kind":"linkedHereIn","link":"relation.custom_tuka_falo","states":["Three"]}}
```

### 10b. other act step set; own locks; own this act waits linkedHereIn

The program (stuck, a at Two): MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. No Rimeayejj record links to A name yet, and one that is Four has to. Nothing was changed. {}

1. make a
2. a0 “One to two”
3. a0 “Two to three” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. No Rimeayejj record links to A name yet, and one that is Four has to. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Word","type":"text"}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two","locked":true},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"},{"label":"Four"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"},{"from":"Three","to":"Four","label":"Three to four"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_update","setField":{"fieldId":"field.custom_falo_word","value":{"kind":"fixed","value":"Written"}}}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to three","requires":{"kind":"linkedHereIn","link":"relation.custom_rime_falo","states":["Four"]}}
```

## 11. FALSE “NOTHING FOUND”: a refusal that nobody told (4 worlds, RAN)

It can be done elsewhere, but here the program says no and the check has no hint: a yes that holds the record, a link that the check at the save does not take.

Numbers: 20281, 20460, 20677, 21089. Looks: 2.

### 11a. own yes in steps

The program (untold, a edit): MODULE_APPROVED_AMOUNT_KEPT: Approved by Keeper ayelx One and Keeper ayelx Two. This would change what that approval goes by. Take the approval back to change this. No action does that here yet: add one in Customize, or make a new record. {"recordId":"687816d3-adc1-4108-8241-aff69a9a8f45","companyId":"74000000-0000-4000-8000-000

1. make a
2. a0 “One to three”
3. edit a0: Name Other — REFUSED MODULE_APPROVED_AMOUNT_KEPT: Approved by Keeper ayelx One and Keeper ayelx Two. This would change what that approval goes by. Take the approval back to change this. No action does that here yet: add one in Customize, or make a new

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Three"}],"transitions":[{"from":"One","to":"Three","label":"One to three"}]}
{"kind":"saveStaffRole","role":{"roleKey":"keeper-","label":"Keeper ","applicationPermissions":["permission.legal_entity_read","permission.custom_falo_read","permission.custom_falo_create"]}}
{"kind":"requireApproval","entity":"entity.custom_falo","action":"One to three","inOrder":{"steps":[{"approver":{"kind":"role","roleKey":"keeper-"}},{"approver":{"kind":"role","roleKey":"keeper-"},"when":{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_falo_name","select":"value"}}}]}}
{"kind":"saveStaffRole","role":{"roleKey":"keeper-","label":"Keeper ","applicationPermissions":["permission.legal_entity_read","permission.custom_falo_read","permission.custom_falo_create","permission.custom_falo_approve_one_to_three"]}}
```

### 11b. own later; own save check linkedStage

The program (untold, b link a): {"kind":"refused","about":{"record":{"entityId":"northstar.app:entity.custom_rimeayemr","recordId":"e2c6f06c-fb64-472b-96a5-6dd52bb8493b","label":"A name"},"relationId":"northstar.app:relation.custom_rimeayemr_falo","targetEntityId":"northstar.app:entity.custom_faloayemr","required":false,"from":null},"to":{"recordId":"c23ad0ac-

1. make b
2. make a
3. b0 links to a0 — REFUSED {"kind":"refused","about":{"record":{"entityId":"northstar.app:entity.custom_rimeayemr","recordId":"e2c6f06c-fb64-472b-96a5-6dd52bb8493b","label":"A name"},"relationId":"northstar.app:relation.custom_rimeayemr_falo","targetEntityId":"n

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo"}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addValidation","rule":{"schemaVersion":"v6","kind":"validationRule","ruleId":"rule.custom_rime_cf","targetId":"entity.custom_rime","boundOperationIds":["operation.custom_rime_create","operation.custom_rime_update"],"trigger":{"schemaVersion":"v6","kind":"afterDefaultsOrChangedFields"},"absence":{"schemaVersion":"v6","kind":"validationThreeValued"},"effect":"refuse","existingRecords":"grandfather","message":"The check cf does not pass.","fieldAnchors":["field.custom_rime_name"],"predicate":{"schemaVersion":"v6","kind":"all","terms":[{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_rime_name","select":"value"}},{"schemaVersion":"v6","kind":"comparison","operator":"equal","left":{"schemaVersion":"v6","kind":"path","relationIds":["relation.custom_rime_falo"],"fieldId":"derived_state_field.machine.custom_falo"},"right":{"schemaVersion":"v6","kind":"literal","scalar":{"kind":"text","value":"state.custom_falo_two"}}}]}},"whenThen":true}
{"kind":"declareLinkLater","entity":"entity.custom_rime","links":["relation.custom_rime_falo"],"change":"yes"}
```

## 12. FALSE “NOTHING FOUND”: other ways to be stuck (3 worlds, RAN, to look at)

Numbers: 20242, 20730, 21151. Looks: 3.

### 12a. other act waits linesIn; other act waits noOther; other has lines (to look at)

The program (never, a_lines make): MODULE_OPERATION_PRECONDITION_REFUSED: operation precondition does not hold on the parent image {"headerEntityId":"northstar.app:entity.custom_faloayelo","headerOperationId":"northstar.app:operation.custom_faloayelo_update"}

1. make a
2. a0 “One to two”
3. make a_lines (Item Some) on a0 — REFUSED MODULE_OPERATION_PRECONDITION_REFUSED: operation precondition does not hold on the parent image {"headerEntityId":"northstar.app:entity.custom_faloayelo","headerOperationId":"northstar.app:operation.custom_faloayelo_upd

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Note","type":"text"}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo"}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"guardMove","entity":"entity.custom_rime","action":"Two to three","requires":{"kind":"noOther","same":["field.custom_rime_note"],"states":["Three"]}}
{"kind":"guardMove","entity":"entity.custom_falo","action":"Two to three","requires":{"kind":"linesIn","lines":"relation.custom_falo_lines_parent","field":"field.custom_falo_lines_pick","answers":["Off"]}}
```

## 13. FALSE ALARM: the box can be filled in there and then (112 worlds, RAN)

The program refuses, the person fills in the box on the same record in the same stage and presses again. The class of R03: ruled a hint.

Numbers: 20024, 20027, 20043, 20054, 20072, 20073, 20074, 20075, 20076, 20080, …. Looks: 11.

### 13a. own save check ifThen

The check: marked: Somebody wants to make a Faloayejl. “New Faloayejl”: the check “The check cb does not pass.” has to pass, and it never passes while “Word” is empty. The box in “New Faloayejl” may stay empty, and does not say so.

1. make a (Day 2026-01-05) — REFUSED MODULE_VALIDATION_REFUSED: The check cb does not pass. {"fieldAnchors":"[\"northstar.app:field.custom_faloayejl_day\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Day","type":"date","required":true},{"label":"Word","type":"text"}]}
{"kind":"addValidation","rule":{"schemaVersion":"v6","kind":"validationRule","ruleId":"rule.custom_falo_cb","targetId":"entity.custom_falo","boundOperationIds":["operation.custom_falo_create","operation.custom_falo_update"],"trigger":{"schemaVersion":"v6","kind":"afterDefaultsOrChangedFields"},"absence":{"schemaVersion":"v6","kind":"validationThreeValued"},"effect":"refuse","existingRecords":"grandfather","message":"The check cb does not pass.","fieldAnchors":["field.custom_falo_day"],"predicate":{"schemaVersion":"v6","kind":"any","terms":[{"schemaVersion":"v6","kind":"not","term":{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_falo_day","select":"value"}}},{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_falo_word","select":"value"}}]}},"whenThen":true}
```

### 13b. own this act waits textGiven

The check: marked: Somebody makes a Tukaayeiu. It is One now. “One to two”: “Word” has to be filled in. The box in “New Tukaayeiu” and “Edit Tukaayeiu” may stay empty, and does not say that it is needed for “One to two”.

1. make c
2. c0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: One to two is not possible now. “Word” on A name is empty. Write it there first. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Tuka","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Word","type":"text"}]}
{"kind":"declareLifecycle","entity":"entity.custom_tuka","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"guardMove","entity":"entity.custom_tuka","action":"One to two","requires":{"kind":"textGiven","field":"field.custom_tuka_word"}}
```

### 13c. own this act waits numberGiven

The check: marked: Somebody makes a Faloayeis. It is One now. “One to two”: “Size” has to be filled in. The box in “New Faloayeis” and “Edit Faloayeis” may stay empty, and does not say that it is needed for “One to two”.

1. make a
2. a0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: One to two is not possible now. “Size” on A name is empty. Write it there first. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Size","type":"number"}]}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"guardMove","entity":"entity.custom_falo","action":"One to two","requires":{"kind":"numberGiven","field":"field.custom_falo_size"}}
```

## 14. FALSE ALARM: an earlier action asks for it already (7 worlds, RAN)

The link may stay empty at the making, but nobody comes to this stage without it.

Numbers: 20067, 20092, 20146, 20443, 20678, 21161, 21190. Looks: 4.

### 14a. own another act step move; own this act step move

The check: marked: Somebody makes a Rimeayejm, presses “One to two”. It is Two now. “Two to one”: “Faloayejm” has to be filled in, because the action also does something there. The box in “New Rimeayejm” may stay empty, and does not say that it is needed for “Two to one”.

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

## 15. TOLD AS A FAULT, and people get through on another record (24 worlds, RAN)

A line, a value or a yes on the other record is given first, or the action goes at another stage. By the ruling this may stay a fault: the other lane decides.

Numbers: 20068, 20080, 20093, 20416, 20485, 20499, 20565, 20577, 20610, 20635, …. Looks: 7.

### 15a. own this act check linkedNumber

The check: marked: Somebody makes a Rimeayejz. It is One now. “One to two”: the check “The check ce does not pass.” has to pass, and it never passes while “Load” is empty. The box in “New Faloayejz” and “Edit Faloayejz” may stay empty, and does not say so.

1. make a
2. make b on a0
3. b0 “One to two” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: The check ce does not pass. {"fieldAnchors":"[\"northstar.app:field.custom_rimeayejz_name\"]"}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true},{"label":"Load","type":"number"}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addValidation","rule":{"schemaVersion":"v6","kind":"validationRule","ruleId":"rule.custom_rime_ce","targetId":"entity.custom_rime","boundOperationIds":["operation.custom_rime_action_one_to_two"],"trigger":{"schemaVersion":"v6","kind":"afterDefaultsOrChangedFields"},"absence":{"schemaVersion":"v6","kind":"validationThreeValued"},"effect":"refuse","existingRecords":"grandfather","message":"The check ce does not pass.","fieldAnchors":["field.custom_rime_name"],"predicate":{"schemaVersion":"v6","kind":"all","terms":[{"schemaVersion":"v6","kind":"required","operand":{"schemaVersion":"v6","kind":"field","fieldId":"field.custom_rime_name","select":"value"}},{"schemaVersion":"v6","kind":"comparison","operator":"lessThan","left":{"schemaVersion":"v6","kind":"path","relationIds":["relation.custom_rime_falo"],"fieldId":"field.custom_falo_load"},"right":{"schemaVersion":"v6","kind":"literal","scalar":{"kind":"integer","value":"2"}}}]}},"whenThen":true}
```

### 15b. other has lines; own this act waits linkedActive

The check: marked: Somebody makes a Rimeayekz, presses “One to two”. It is Two now. “Two to three”: the linked Faloayekz needs a line with “Left” in “Pick”. That record can be made without one, and nothing there says that it is needed for “Two to three”.

1. make a
2. make b on a0
3. b0 “One to two”
4. b0 “Two to three” — REFUSED MODULE_TRANSITION_GUARD_REFUSED: Two to three is not possible now. Falo A name has no Rows where Pick is Left. Nothing was changed. {}

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"addLineTable","entity":"entity.custom_falo","label":"Rows","fields":[{"label":"Item","type":"text","required":true},{"label":"Pick","type":"choice","options":["Left","Right","Off"]}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"transitions":[{"from":"One","to":"Two","label":"One to two"},{"from":"Two","to":"Three","label":"Two to three"}]}
{"kind":"guardMove","entity":"entity.custom_rime","action":"Two to three","requires":{"kind":"linkedActive","link":"relation.custom_rime_falo","line":{"lines":"relation.custom_falo_lines_parent","answers":[{"field":"field.custom_falo_lines_pick","answer":"Left"}]}}}
```

### 15c. other yes in steps; own this act step move

The check: marked: Somebody makes a Rimeayekg. It is One now. “One to two” also does “One to two” on Faloayekg, and that needs a yes. “One to two” has no place to ask for it, and nothing says that it has to be given there first.

1. make a
2. make b on a0
3. b0 “One to two” — REFUSED the review says no: its step faloayekg_action_one_to_two answers needsApproval (it begins at “one”, the record stands at “one”)

```json
{"kind":"addRecordType","label":"Falo","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addRecordType","label":"Rime","companyOwnership":"entityOwned","fields":[{"label":"Name","type":"text","required":true}]}
{"kind":"addLink","entity":"entity.custom_rime","label":"Falo","target":"entity.custom_falo","required":true}
{"kind":"declareLifecycle","entity":"entity.custom_falo","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"declareLifecycle","entity":"entity.custom_rime","initial":"One","states":[{"label":"One"},{"label":"Two"}],"transitions":[{"from":"One","to":"Two","label":"One to two"}]}
{"kind":"addLinkedStep","entity":"entity.custom_rime","action":"One to two","link":"relation.custom_rime_falo","operation":"operation.custom_falo_action_one_to_two"}
{"kind":"saveStaffRole","role":{"roleKey":"keeper-","label":"Keeper ","applicationPermissions":["permission.legal_entity_read","permission.custom_falo_read","permission.custom_rime_read","permission.custom_falo_update","permission.custom_rime_update"]}}
{"kind":"requireApproval","entity":"entity.custom_falo","action":"One to two","inOrder":{"steps":[{"approver":{"kind":"role","roleKey":"keeper-"}}]}}
{"kind":"saveStaffRole","role":{"roleKey":"keeper-","label":"Keeper ","applicationPermissions":["permission.legal_entity_read","permission.custom_falo_read","permission.custom_rime_read","permission.custom_falo_update","permission.custom_rime_update","permission.custom_falo_approve_one_to_two"]}}
```
