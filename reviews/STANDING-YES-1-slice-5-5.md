Verdict: ACCEPT
ab1935e259d944d55005f2d88e9bc3a3e745fc43

# STANDING-YES-1, slice 5, program wishes

Git only. The record is the only difference since 0d485cfe42f3cc1a2fc648ebf79dc61ae1b67f7e. The later review branches were unavailable locally. I checked the earlier musts against the code since a433a4578eb43f942b8ff4efed28501bc5ea192a and read the migration and its callers. No tests run. The previous verdict did not decide this one.

## Musts

None. RULE ZERO holds. The shared form can start afresh when a choice changes. The program's wish alone grants nothing. An owner still reviews and signs, and a change to the wish leaves the signature unchanged.

Stored wishes are parsed before use. Neither workflow review prints an unknown field's text, and each puts the sentence about what a wish allows on its own line. The owner can empty boxes and switch programs. The checks cover two companies, a malformed row, a later signature, an answer by a person and made-up record types. Both controls target one place in 0513.

## Shoulds

Compare the extra amount boxes too when saying that the owner has the maker's figures. The comparison in `standing-yes-engines.ts` only walks boxes the maker requested. A wish naming only a daily count can still be described as matching after an owner adds amounts. The final approval shows the amounts the owner chose.

In `standing-yes-wishes.test.ts` line 138 the check for the number 200 also searches random IDs and timestamps. Test the fields the app receives so an unrelated ID cannot fail it. Move 0513 to a free number at the join and carry the two control paths with it.

## For the owner

One table, `platform.program_wishes`, stores what each connected app asks for. No login has direct access. There is no new login or business right. The existing program login can say or withdraw its own wishes through `program_wishes_say`, under the existing calling guard. Its `program_asks` now tells which requests went through under a yes already in force. It gives no amounts or signer's name.

The page login reads wishes for that company's owner through `standing_yes_askers`. The module login can ask `standing_wishes_open` whether programs and automatic record changes are open. The record names both new functions by purpose. Include the two changed functions above in the owner's batch summary.
