by FILE-SEARCH-1, 2026-12-31T05:16Z

A control (test/evidence/*.expected-red.json) whose `replacement` holds `$$`, as the end of a function in a migration does, is put in with one `$` less: test/helpers/expected-red.mjs uses String.replace, where `$$` means `$`. The migration is then broken, EVERY part of the test fails, and the runner names the first one of the alphabet: it looks like a test that is red by chance. Leave `$$` out of both texts. The cure in the runner is one word (a function as replacement); not done here, for the file is not mine.
