---
name: gra-3859-argon-html-export-gotchas
description: Parsing traps when exporting the GRA-3859 argon HTML report (gra_3859_e2e_traceability_argon*.html) to Excel — reference tables share class="steps", and the HTML's preconditions differ from the argon xlsx
metadata:
  type: project
type: project
tags: [memory, project, xray, gra-3859, excel-export]
last_verified: 2026-11-12
---

Facts found on 2026-11-11 while building the per-test-sheet export `Guideline/GRA-3859-test-cases-argon.xlsx`. It started as a TEST-878 pilot, and all 29 tests were exported the same day. On 2026-11-12 the user asked for the export to follow `Guideline/gra_3859_e2e_traceability_argon_12112026.html` with all 68 cases and the same Excel format. It was regenerated with 69 sheets.

- **Reference tables use `class="steps"` too.** Inside a card's `<details class="xsteps proposed">` block, cards such as TEST-887, 882 and 881 have a reference table (Site / Women / Men…) *before* the real step table, and it has the same class. Pick the step table by its header `# / Action / Data / Expected Result`, not by the first `table.steps`.
- **Steps point at the reference tables.** 10 cards say "table above" in step Data/Expected: TEST-887, 888, 882, 844, 881, 890, 876, 737 and GRA-3424. Dropping the reference table leaves those steps without their data.
- **The HTML and the argon xlsx disagree on preconditions.** For every card, the xlsx text is the HTML text with its trailing italic note removed, plus one run sentence: "Run every step twice: once on Desktop (browser window 1440 × 900) and once on Mobile (iPhone 16 emulation)." or "Run every step on Desktop (browser window 1440 × 900)." The note is "(Refinement note: …)" on most cards and "(Automation note: …)" on TEST-850. TEST-843 has no run sentence. The user chose the xlsx wording on 2026-11-11. The export keeps the HTML formatting, drops the note and appends the xlsx sentence as plain text. It checks that the HTML text is a prefix of the xlsx text, and all 29 cards passed in the 11-11 HTML.
  - **On 2026-11-12 the user switched to HTML text only** for the 12112026 export, and the xlsx run sentence is no longer appended anywhere. A first pass had used a fallback rule: append the xlsx sentence only when the prefix check passed and its Desktop/Mobile wording matched the card's platform tag. That mixed 24 sheets with the run sentence and 41 without, and the user preferred consistency.
  - **Empty-prefix trap** (if the xlsx wording is ever brought back): `startswith("")` is always True, so a card that has no precondition must be caught first. TEST-880, TEST-892 and GRA-3424 have no `Precondition:` paragraph in the 12112026 HTML; their sheets say "None". GRA-3424 had a precondition in the old xlsx, and the new HTML dropped it.
  - `Refinement note` and `Automation note` are still stripped, as the user chose on 11-11. New inline notes such as "(AI Agent Anti-Slop Rule: …)" and "(Note: …)" are kept.
- **TEST-843's label is different.** It reads `Precondition (Manual Run):`, so a regex for `<strong>Precondition:</strong>` misses it.
- **There are 16 reference tables, not 10.** Every card with one has a matching "… reference" tab in the argon xlsx. The export puts each table between the precondition and the steps. Column A is too narrow for text, so a table's first column spans A:B, and tables wider than 3 columns spill into E:F.
- **Rich-text runs ignore the cell's font colour.** A run with no colour set renders black, so `<code>` in a header (TEST-887, TEST-737) would be invisible on a navy fill. Reference-table headers therefore use a light fill.
- **Windows PowerShell 5.1 reads a BOM-less .ps1 as ANSI.** A `•` search string inside it turns into `â€¢` and the Excel `Find` reports NOT FOUND even when the cell is correct. Use ASCII search text or `[char]0x2022`.
- **Summary counts aren't always right.** GRA-383's summary says 5 steps, but its table has 4 rows. In the 12112026 HTML, GRA-382 and GRA-343 also say 5 but have 4. Count rows rather than trusting the `<summary>` text.
- **Drafted and Status are filled on every row (user's choice, 2026-11-12).** Only about a third of the summaries say "not yet in Xray", but every card's "Current Xray steps" block still shows the old 1–3 step version. So Status is the constant "Not yet in Xray" on all rows. It is not the Jira ticket status (To Do / Done / Not Started) from the `meta-line`. Drafted is the first date in the summary. The 25 standalone cards have no date anywhere, so they fall back to the revision date taken from the filename `…_DDMMYYYY.html`. None of them had steps in the 11-11 HTML.
- **The user hand-edits the exported xlsx, so diff it before you regenerate.** At 14:32 on 2026-11-12 the user removed 9 italic Action notes in Excel:
  - TEST-878 `(merges TEST-872)`
  - TEST-888 `(covers TEST-873 landing page check)` and `(merges GRA-2991)`
  - TEST-882 `(covers TEST-895)` and `(merges TEST-903)`
  - TEST-886 `(merges TEST-874 Steps 1–2)` and `(merges TEST-874 Step 4)`
  - TEST-881 `(merges TEST-852)` and `(Quarantine if staging ACCT-005 password policy bug is active)`
  - The user chose to keep only these 9 removals, not to strip all 33 italic step notes. The other 24 stay, e.g. `(calls GRA-3188)`, `(Manual Back-Office Check)` and `(Automated test stops here—do NOT click Place Order)`.
  - The script's `DROP_NOTES` lists them by (card, step number) and strips every italic `(…)` in that Action cell. If a later revision reorders a card's steps, the wrong note could go. Re-check the 9 by their text.
  - Compare the user's saved file against the last export *text-first*, i.e. flattened cell values. Diffing Excel's re-save shows `freeze A27` style differences, but that's only the pane's `topLeftCell` scroll position. Compare `xSplit`/`ySplit` instead.
  - At 17:29 the user also deleted "The recording checks a PayPal order." from GRA-2629's precondition. It was added to `DROP_PRE_TEXT`.
  - At 16:07 on the same day the user also deleted the last sentence of TEST-882's precondition, "AI Coding Agents must read the active default_size_attribute label dynamically…". The script's `DROP_PRE_TEXT` removes it and prints a WARNING if the HTML text changes. The user's standing preference is to keep their Excel edits.
- **Forter cards GRA-2629 and GRA-2623 come from a Magento BO recording, not the Forter portal (user's choice, 2026-11-12).** The user's screen recording `Screen Recording 2026-11-12 163951.mp4` shows Sales > Orders.
  - PayPal order `PLAAUST002011558` has only `Forter (post) Decision` comments, which means out of scope with no pre-auth.
  - Card order `PLANZST000415009` (Visa xxxx-0978) has `Forter (pre) Decision: approve` logged before `Authorized amount…`, with no post comment.
  - The Forter-portal field checks (name on card, BIN, last 4, expiry) were dropped. Both cards' "Gap / note" lines and their `data-search` text now cite the recording instead of the portal and the Forter RCA. The coverage badges are unchanged: GRA-2629 None, GRA-2623 Manual.
- **Reading an .mp4 on this machine:** there is no ffmpeg with decoders; Playwright's bundled ffmpeg is encode-only.
  - Serve the file through a local server via `preview_start`.
  - In the page, load it as a blob, because Python's `http.server` has no Range support and seeking fails without it.
  - Draw frames to a canvas and POST the PNGs back to a small stdlib server.
  - Then `Read` them. The pane's own screenshots are only about 800px wide, too small to read.
- **Live workbook columns added at the user's request (2026-11-12, 18:1x).**
  - The Tests index is now Test key, Title, **Scope**, Steps, Drafted, Status, **Review**, **Review Notes**.
  - Scope defaults to "Desktop and Mobile" on every row. Review is a blank dropdown (To review / Changes requested / Approved), with green and amber fills.
  - Every test sheet has "Open TEST-XXX in Jira ↗" in D2. Row 2 is no longer merged.
  - The three user-filled columns survive regenerates only when the export runs with `--keep-from <current live xlsx>`. Always pass it.
  - The rest of the pilot layout was not adopted.
- **Layout pilot (2026-11-12), only partly adopted (see above).** The proposal is `Guideline/GRA-3859-test-cases-argon-layout-pilot.xlsx`, built by scratch `layout_pilot.py` on top of `export_tc_sheets.load_cards()`.
  - **Index:** an Excel Table, plus AREA / SCOPE / COVERAGE / RELATIONSHIP columns, a REVIEW dropdown and REVIEW NOTES, both carried forward by key.
  - **Test sheets:** a meta line, a Jira link, section labels, and widths of A5 / B42 / C30 / D72 measured from content (Data's p90 line length is 53).
  - **Rows:** step rows have no explicit height. Child sheets ("also merged into") get grey tabs.
- **Excel sizes rows without an explicit height when it opens the file.** Wrapped, unmerged rows written by openpyxl with no `ht` match AutoFit exactly. Only rows with merged cells need an estimated height.
  - officecli's `view issues` measures text more strictly than Windows Excel. Treat its overflow flags as borderline hints, and check against a render.
- **officecli 1.0.161** is at `C:\Users\Lincoln.Pham\AppData\Local\OfficeCLI\officecli.exe`. Refresh PATH from the registry in an existing shell.
  - Its `view screenshot` fails ("No headless browser available"), and headless Edge hangs on this machine.
  - Render through Excel COM `Range.CopyPicture` + `Clipboard.GetImage` instead. That overwrites the user's clipboard, so scratch `snap.ps1` saves and restores text, image or file contents.
- **Labels can contain entities.** TEST-882's label is `Precondition &amp; Critical Rules for AI Coding Agent`, so `pre_label` must be `html.unescape`d or the sheet shows `&AMP;`.
- **Merged cells need their own height check.** The step-row AutoFit check skips the merged precondition (A:D) and the reference-table cells (A:B, E:F). To check those, copy each merged cell's text into a spare column as wide as the merged area, then AutoFit that row. Mixed bold or font returns DBNull through COM, so set Calibri 11 and treat mixed bold as bold.
- **The 12112026 HTML adds `<u>` and `<s>`.** It has 32 `<u>` tags (underlined CTAs such as "Add Membership") and 3 `<s>` tags (the struck-through base points in "Earn 400 ~~200~~"), mostly in the GRA Qantas cards. Before trusting a new HTML revision, run a census of the tags inside `<td>` and the precondition `<p>`. `RunCollector` drops any tag it doesn't know without warning.
- **Checking "format unchanged" against an Excel re-save.** Diffing an Excel-saved copy against fresh openpyxl output shows noise. Colours come back as `FF1F3864` instead of `001F3864`. Columns get grouped as `<col min=5 max=6>`, so openpyxl reports F at its default width of 13. Excel adds autofit heights (18.0 on row 1, 28.8 on wrapped index rows). Normalise all three before calling a diff a real change.
- **openpyxl rich text needs patching for Excel.** If each `<br>` becomes its own `\n` run, openpyxl writes `<t>\n</t>` without `xml:space="preserve"`. Excel then says "We found a problem with some content", and its repair strips every line break and the bold after the first break. Fix it by folding newlines into the run before them and adding `xml:space="preserve"` to every `<t>` after saving. To check the result, open the file through Excel COM with `DisplayAlerts=$false`: a file that needs repair throws "Unable to get the Open property".
- **The count of step tables depends on the HTML revision.** The 11-11 HTML has 68 proposed blocks, but only 29 have step tables. The rest are merged children with only a "Consolidation Note", and the 29 match the argon xlsx Tests sheet in set and order. In the 12112026 HTML all 68 blocks have step tables, and 20 of them also have a reference table. The workbook follows the HTML's card order.

- **Direction reversed on 2026-11-18: the team-approved xlsx is now the source and the 12112026 HTML follows it.** The sync works cell by cell and rewrites a cell only when its flattened text differs. Rich text maps as follows: bold → `<strong>`, italic → `<em>`, Consolas → `<code>`, underline → `<u>`, blue underlined key → `<a href="#KEY">`. 24 cards changed. Two kinds of HTML-only content were kept: report-layer content (CI tag, gap note, Current Xray blocks, TEST-884's Phase 3 paragraph) and the italic "(Refinement/Automation note: …)" after each precondition. The user wasn't asked about keeping those notes. An xlsx precondition of "None" doesn't add a paragraph. The Tests sheet's Steps column is stale: TEST-895 and GRA-3424 say 3 but their sheets have 4 steps. Count the rows on each test sheet instead. bs4 `html.parser` round-trips this HTML byte for byte, so editing it through BeautifulSoup is safe. The scratch scripts were `xl.py`, `render.py`, `update.py` and `diff2.py`.

**Why:** these are easy to get wrong, and a wrong pick exports the reference table as test steps.
**How to apply:** any future export or revision that reads the argon HTML should select tables by their header row, and should check which precondition source the user wants. Related: [[gra-5621-xray-revision-exclusions]].
