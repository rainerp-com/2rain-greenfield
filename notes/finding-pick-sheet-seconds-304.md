by BATCH-304, 2026-12-31T17:14Z

pick-sheet-units was slower in 304 than in 303 for its test alone, not for the product: the button "What is to be taken from stock" went live as a change of its own, and each change that goes live is checked with thousands of records. At 2654399549 the list, the button and the lines go live as one change, in pick-sheet-units, shop-stock-pick and owner-clicks-shop-stock: 675 s where it did not end in 900 s before, on the same slow machine. Its tag says 420 s, in a shard of its own (900).
FOR EVERYBODY: a test that ships several designs only to stand on the last one ships them as one changeSet.
