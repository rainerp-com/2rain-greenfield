# Reading the words on scans and photos

The process that reads the words of files also reads what is printed on scans and photos, if this server has
the program for it: **Tesseract**, free, from the packages of the system. It runs on this server alone. Each
picture gets a closed room of its own, without network, login or any file but the program and its languages.
Without the program everything else works, and a scan stays "not read" with the reason `noProgram`.

## Set it up (as root, once)

1. Ubuntu 24.04: `apt-get install --no-install-recommends tesseract-ocr tesseract-ocr-eng tesseract-ocr-osd`
   (tried with 5.3.4-1build5 and 1:4.1.0-2). `osd` tells which way up a page stands; without it nothing is read.
2. The process that reads files must be allowed to make rooms, as [the room for programs](code-room.md) must:
   Linux 5.14 or later, not inside a standard container. On Ubuntu 23.10 and later load
   [the profile](code-room/erp-code-room.apparmor) as step 4 there says, and put the line
   `AppArmorProfile=erp-code-room` into the unit of the service that reads files.
3. **That unit must have** `MemoryMax=4G`, `MemorySwapMax=0`, `TasksMax=400` and `OOMPolicy=continue`, and an account that is not root.
   Where one is missing no picture is read, and the log names it: only a limit around the whole service holds what a
   hostile picture could take. Without
   the last one systemd stops the whole service when one picture takes too much. One PDF at a time takes up to 3 GB to open, one picture up to 1.25 GB.
4. Start it. At its first look it writes one line: `FILE_PICTURES read by tesseract 5.3.4 (eng)`, or
   `FILE_PICTURES not read: …` with the reason. All files that waited are then read by themselves, scans first, with every fourth turn
   for the photos. What was missing and is there now is found within five minutes, without a restart.

## Another language

There is English. German, for example, takes one package, `apt-get install tesseract-ocr-deu`, and a restart; the
line then says `(eng, deu)`. At most four, for each makes every picture slower. Pictures that were read before are
not read again for it.

## Watch it

`SELECT pictures_why, count(*) FROM platform.file_text_reads GROUP BY 1` as the administrator: `waiting` (in line),
`noProgram`, `noWords`, `unsupported`, `tooLarge`, `damaged`, `failed`; empty where nothing is missing.
