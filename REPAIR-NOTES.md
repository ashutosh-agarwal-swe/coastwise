# Coastwise 0.3.0 · Repairs to bf01883

The version and format 11 save identifiers are unchanged. The source package includes the project and its tests. The offline package is for playing. Extract the entire offline folder before opening index.html. A browser may keep separate saves for different local file paths. Download the company in the existing game before switching folders and import that file in the new copy.

## Changes and regression coverage

| Audit ID | Change | Check |
|---|---|---|
| 01 | Check the active company and dialog again immediately before storing the prepared backup. | Escape during code generation leaves the previous slot untouched. |
| 02 | Capture the original main save, backup and owner before changing any of them. Verify writes and retain the recovery journal if rollback fails. | Inject initial read failure, rejection of each write and failed rollback. Retry recovery and verify the original bytes. |
| 03 | Compare the owner and both original saves before committing a restore. Refuse a stale or non-owning tab. | Change the owner and saves while verification is pending. |
| 04 | Pause play with a cancellable restore dialog and recheck the outgoing company after asynchronous work. | Borrow during verification. The action survives and the swap is cancelled. |
| 05 | Refresh cached terminal service areas after monthly growth and settlement changes. | Reopen the month-186 checkpoint. Ottery Docks accepts cargo in both runs, including 260 cement on tick 2. Compare states at ticks 2, 8 and 300. |
| 06 | Consider the maximum loan and hidden guide when deciding whether a first-month company needs a backup. | Borrow and repay $100,000, reload and check that the company remains protected. |
| 07 | Check lock tile, coordinates and terrain. Reject duplicate occupancy across docks and queues. | Invalid lock locations, repeated queue entries and double docking are refused. Legitimate pirate queues open. |
| 08 | Check streaks and deadlines against completed months. Check that an empire win precedes or coincides with retirement. | Reject early victories, premature losses, an unresolved deadline and a win after retirement. Keep valid losses and continued play readable. |
| 09 | Save map defaults only after confirmation. | Keep playing leaves settings alone. Confirming a new company saves the chosen settings. |

## Verification

All ten Node suites passed with 742 successful checks. Run `npm test` from the project root. The new recovery suite exercises the actual UI handlers in a simulated browser environment. The original project’s browser suite also includes an Escape regression.

Five free-play runs reached retirement. Two more campaigns reopened the company every month, checked a full trial month and reopened the final retirement save. The matched runs ended as follows.

| Seed | Months | Deliveries | Fleet | Score | Result |
|---|---:|---:|---:|---:|---|
| 7 | 288 | 594,742 | 65 | 11,595 | Both runs match |
| 24 | 118 | 608,814 | 176 | 16,169 | Both runs match |

Nine simulated input runs across seven desktop, tablet and phone viewport profiles completed their scenarios. Browser execution was unavailable despite earlier availability reported by the project owner. The installed Chromium launcher could not find its executable. The five browser suites were blocked before gameplay. Physical-device interaction, live cross-tab scheduling and the pinned lint command remain unverified.

## Recovery behavior

Restore needs temporary storage for the original records. If there is insufficient room to record them, the swap stops. Web Locks serialize commits where supported. Other environments use synchronous checks of the original records. Browser storage cannot guarantee protection against external deletion, such as clearing site data. Keep a downloaded save before changing versions or clearing browser storage.

If recovery is interrupted, keep site data intact. Reload to retry. If the recovery screen remains, download the recovery records and free space without deleting Coastwise data. A recovery download contains the original record strings for repair. It is distinct from a normal game save file.
