# Security

Coastwise runs entirely in your browser. It has no server, no accounts and no network requests, and it keeps your saves only in this browser's storage and in files you download.

## Reporting a problem

Please report anything that could harm a player privately, through **Security › Report a vulnerability** on this repository's GitHub page, rather than in a public issue. Examples are a save code or file that runs script, changes the page, or damages another save.

Say what you did, what happened, and which version and browser you used, and attach the save code or file if one is involved. You will get a reply when the report has been read, and again when a fix is released.

## What is in place

- The page loads nothing from anywhere else. A Content-Security-Policy allows only its own scripts and the one inline line by its hash.
- Every save code and file is checked before it replaces anything:
  - its size, packed and unpacked;
  - the kind and range of every value the game works on;
  - the agreements between them that the design notes list: ids, things on the map, ships listed at terminals and locks, land owned and bought, cargo kinds, and endings, wins and scenario results against the date and the play behind them.
  The save is then played for a full month on a copy. A save that fails any check is refused with the reason, and the company on screen is left as it was. These checks cover what the game relies on; they cannot prove that every number in a save was earned in play, so local scores are the player's own.
- Names from a save lose markup characters, and colours must be plain hex.
- A company is replaced only after a copy of it has been opened again by the game and kept by storage, or when the player chooses to go on without one. Restore checks slot ownership and cancels if the records change during verification. It keeps a temporary recovery copy of the original records until all writes have been checked. An interrupted recovery blocks normal saves until it can finish. After a crash, nothing is saved over the last save from before it until the player chooses to.
- The workflows pin every action to a commit. Write access is granted per job, only where it is needed: the Pages deploy job, the release job that publishes, and the lockfile workflow's commit job, which runs nothing from npm. CI and releases install only the exact dependency versions in `package-lock.json`. The only dependencies are ESLint and Playwright, used for tests. Lint must pass with no warnings.
