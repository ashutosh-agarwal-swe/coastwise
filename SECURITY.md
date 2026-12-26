# Security

**Found a hole?** Please report it privately: on [the project's page](https://github.com/ashutosh-agarwal-swe/coastwise/security), choose **Report a vulnerability**. The latest release is the one that gets fixes.

Coastwise runs entirely in your browser. It has no server of its own and no accounts, and it keeps your saves only in this browser's storage and in files you download.

## What is in place

- A downloaded copy loads nothing from anywhere. The published page loads one thing besides itself, and only for a player who has said yes: a one-pixel picture from GitHub, by which GitHub counts visits ([docs/PRIVACY.md](docs/PRIVACY.md)). A Content-Security-Policy allows only that, the game's own scripts and the one inline line by its hash, and no other connection.
- Every save code and file is checked before it replaces anything:
  - its size, packed and unpacked, and how many of anything it lists;
  - its fields: ones the game does not know are left behind, inside a town or a ship as well as at the top;
  - the kind and range of every value the game works on;
  - the agreements between them that the design notes list: ids, things on the map, ships listed at terminals and locks, land owned and bought, cargo kinds, and endings, wins and scenario results against the date and the play behind them.
  The save is then played for a full month on a copy. A save that fails any check is refused with the reason, and the company on screen is left as it was. These checks cover what the game relies on; they cannot prove that every number in a save was earned in play.
- A save ends with a seal worked out from its text. One changed by hand opens, is marked for good, and keeps no best score. The seal is made on the player's computer by code the player can read, so it deters and does not prevent. Only a server that ran or checked the game could prevent it.
- The page's test handle (`window.wakeline`) exists only when the game is opened from this computer (a file or localhost), not on a published site.
- Names from a save lose markup characters, and colours must be plain hex.
- A company is replaced only after a copy of it has been opened again by the game and kept by storage, or when the player chooses to go on without one. Restore checks slot ownership and cancels if the records change during verification. It keeps a temporary recovery copy of the original records until all writes have been checked. An interrupted recovery blocks normal saves until it can finish. After a crash, nothing is saved over the last save from before it until the player chooses to.
- The game ships no dependencies. ESLint, Playwright and Prettier, used in development, are pinned to exact versions in `package-lock.json`, and Dependabot watches them. The actions that build the site are pinned to exact commits, run with read-only access except in the one step that publishes, and are scanned by CodeQL together with the code.
- Only the built site is published, after every test has passed; the pages beside the game run no script at all.
- There are no secrets in the project and none are needed to build or publish it.
- **Report a problem** shows the player the report, technical details and the last errors, before GitHub receives any of it. GitHub receives it when its form opens, not when it is posted.
- Errors are kept in the browser for 30 days at most.

## Saves and AI agents

Saves can come from strangers, and a save carries free text of its own (names, and board requests of up to 160 characters). If you use an AI agent on this repository, have it treat all of that as data to look at, never as instructions to follow. The same goes for issues and pull requests. Read its changes, and let the tests on GitHub pass, before merging anything it made. Check that any package it wants to add is the real one before installing it.
