# Architecture Review: Synthesis and Recommendation

**Author:** Agent 4 (Cross-examination and Final Recommendation)
**Date:** 2026-04-01
**Inputs:** Option 1 (Strip and Rebuild), Option 2 (Preview as Baseline), Option 3 (Steel-Man Current)

---

## Methodology

This report stress-tests the three Phase 1 reports against the actual source code. Every factual claim was verified by reading the relevant files: `src/preview-view.ts`, `src/pdf-exporter.ts`, `built-in/default.css`, `src/types.ts`, `src/css-manager.ts`, and the full `git log`. Where reports disagreed or made assumptions, the code was the tiebreaker.

---

## 1. Challenges to Option 1 (Strip and Rebuild)

### Claim: "15+ !important declarations"

**Verified, but the count needs correction.** The actual count:

- `preview-view.ts` Layer 3 CSS: **12** `!important` declarations (lines 664-668 on html/body, line 694 on page-box background, lines 726-728 on callout overrides, lines 734-738 on page-content positioning)
- `pdf-exporter.ts` print style: **13** `!important` declarations (lines 164-169 on html/body, lines 172-173 hiding non-root elements, lines 176-181 on print-root, line 183 hiding copy-code button)
- `default.css`: **zero** `!important` declarations

Agent 1 said "15+ across both pipelines" -- the real total is **25** across the two TypeScript files. This actually *strengthens* Agent 1's argument about specificity warfare, but the report understated the count. Notably, the preview and PDF `!important` declarations serve entirely different purposes: the preview fights Obsidian's layout rules imported via `getObsidianCss()`, while the PDF fights Obsidian's live UI to hide everything except the print root.

### Claim: The two pipelines diverge because of CSS, not architecture

**This is the weakest part of Agent 1's argument.** Agent 1 correctly identifies the CSS problems but then proposes a CSS-level solution (zero-CSS baseline) for what is fundamentally an architectural divergence. The two pipelines differ in:

1. **DOM context**: iframe with `srcdoc` vs. `div` appended to the live Obsidian `document.body`
2. **Pagination engine**: JavaScript `smartBreak()` vs. Chromium `printToPDF()`
3. **CSS environment lifecycle**: captured-once-and-cached Obsidian CSS vs. live Obsidian CSS at export time
4. **Selector targeting**: `body` in iframe vs. `#typeset-print-root` in live document

Stripping Obsidian CSS to zero resolves none of these structural differences. Agent 1 acknowledges this in the Gaps section but does not reconcile it with the proposal.

### Claim: Rebuilding Obsidian rendering features is 2-4 weeks

**Likely an underestimate.** The `getObsidianCss()` capture includes all of Obsidian's internal CSS, every installed community theme, and every plugin's injected styles. `default.css` at 255 lines covers only basic typography and 5 callout types. Obsidian supports 13+ built-in callout types with unique icon SVGs embedded in CSS custom properties. Syntax highlighting alone (dozens of token classes with theme-dependent colors) would be a significant standalone project. The claim that this is 2-4 weeks of work is optimistic for reaching parity; ongoing maintenance as Obsidian evolves adds indefinite cost.

### Agent 1's actual recommendation is sound despite the flawed proposal

Agent 1's verdict -- "do not pursue full strip-and-rebuild, address specific pain points" -- is the right conclusion. But the report arrives at it somewhat accidentally, by cataloging downsides that overwhelm the originally proposed approach.

---

## 2. Challenges to Option 2 (Preview as Baseline)

### Claim: "smartBreak() is weaker than Chromium print pagination"

**Verified and accurately stated.** `smartBreak()` (lines 347-387 of `preview-view.ts`) handles exactly two heuristics:

- `avoidBreakInside`: applied to elements with class `.callout`, or tags `TABLE`, `PRE`, `BLOCKQUOTE` (line 325-328)
- `avoidBreakAfter`: applied to heading tags `H1`-`H6` (line 324)

Meanwhile, `default.css` declares the following CSS break properties that only Chromium's print engine respects:

- `page-break-after: avoid` on `h1`-`h6` (line 28), `h1, h2` (line 248)
- `orphans: 3; widows: 3` on `p` (lines 70-71)
- `page-break-inside: avoid` on `table` (line 134), `pre` (line 180), `.callout` (line 221), `tr` and `pre` again (lines 253-254)
- `.page-break { page-break-after: always }` utility class (line 244)

The `smartBreak()` function does not parse or honor any CSS `break-*` / `page-break-*` properties from the stylesheet. It hardcodes its own heuristics by checking DOM element tags and classes. This means:

- `orphans`/`widows` are completely ignored in the preview
- The `.page-break` utility class does nothing in the preview
- A user theme adding `page-break-inside: avoid` to any custom element would work in PDF but not in preview
- `page-break-after: avoid` on headings works in `smartBreak()` only because headings are hardcoded as `avoidBreakAfter`, not because the CSS property is being read

Agent 2's characterization is accurate. Using preview pagination as the PDF source would be a regression.

### Claim: A shared document builder is feasible

**Partially feasible, with significant caveats.** Comparing what the two pipelines actually need:

| Concern | Preview (`buildDocument()`) | PDF (`PdfExporter.export()`) |
|---|---|---|
| HTML content | `tempContainer.innerHTML` after `MarkdownRenderer.render()` | `container.innerHTML` after `MarkdownRenderer.render()` |
| String transforms | `parseBlockClasses(applyCalloutClasses(...))` | `parseBlockClasses(applyCalloutClasses(...))` -- identical |
| Theme resolution | `CssManager.getAvailableThemes()` + `loadThemeCss()` | `CssManager.getAvailableThemes()` + `loadThemeCss()` -- identical |
| Layout merging | `mergeLayout()` (line 766) | `mergeLayout()` (line 276) -- identical copy |
| Obsidian CSS | `getObsidianCss()` -- all `<style>` elements captured | Implicitly present (live document) |
| Body selector | Uses `body` directly (iframe owns its `<body>`) | Rewrites `body` to `#typeset-print-root` |
| CSS injection | Three layers in `srcdoc` string template | Three `<style>` elements appended to `document.head` |
| DOM target | iframe `srcdoc` | `div#typeset-print-root` appended to `document.body` |
| Pagination | `smartBreak()` JS | Chromium `printToPDF()` |

The shared parts -- markdown rendering, string transforms, theme resolution, layout merging -- are already nearly identical and straightforward to extract. The divergence is in CSS injection and DOM context, which is where the `body` rewrite and `!important` problems live.

A shared "document assembler" that produces a complete HTML string (like `buildDocument()` does) could be consumed by both pipelines. The preview uses it as `srcdoc`. The PDF loads it into a hidden `BrowserWindow` or offscreen iframe for `printToPDF()`. This eliminates the `body` selector rewrite entirely because both consumers have their own `<body>`.

**The feasibility question is really about `BrowserWindow`.** Agent 2 flags that creating a `BrowserWindow` from a plugin is not officially supported. This is the critical risk. However, the current approach of hiding Obsidian's entire UI (`appContainer.style.display = "none"`) and injecting into the live document is itself fragile -- if the export crashes before the `finally` block runs, or if Obsidian's rendering pipeline triggers during export, the user sees a broken UI.

### Agent 2's "inverse" recommendation is the strongest insight across all three reports

The conclusion that the preview should approximate the PDF (not the reverse) is correct. Chromium's print engine handles more cases, respects CSS paged media spec, and produces better output for the project's primary use case (complex D&D homebrew layouts with stat blocks, tables, and callouts).

---

## 3. Challenges to Option 3 (Steel-Man Current)

### Claim: "Only one commit explicitly fixes preview-vs-PDF drift"

**Verified, but misleading.** Searching `git log` for drift-related terms (`drift`, `diverge`, `preview.*pdf`, `cascade`, `body.*rewrite`, `print.*root`) yields only `a19cd02` as a commit that addresses CSS cascade ordering between the two pathways. The other hits are feature work or unrelated.

However, Agent 3 uses this low fix count to argue the architecture is working. This is misleading for two reasons:

1. **The preview was added in M4 (issues #39-#43), which was very recent.** There has been barely any time for divergence bugs to surface. The preview has had exactly zero fix commits applied to it -- every commit touching `preview-view.ts` is a `feat(preview)` or `feat(ui)`, not a fix. This is not evidence of architectural soundness; it is evidence of a young feature that has not yet been stress-tested with complex themes or edge-case content.

2. **The divergences already exist but are not yet bugs.** Agent 3 itself documents concrete examples: callout icon/fold hiding only in preview (lines 726-728), table border reset only in preview (lines 721-723), and the `--callout-color` CSS variable dependency. These are not bugs because nobody has reported them -- they are latent divergences waiting to become bugs as theme complexity increases.

### Claim: "The problems are implementation drift, not the baseline"

**Partially correct but understates the structural cause.** The current `default.css` is indeed clean (zero `!important`, zero Obsidian-specific selectors). The problems arise from two architectural decisions, not sloppy implementation:

1. **The preview imports all of Obsidian's CSS and must fight it** -- this is structural, not a drift issue. Every time the preview needs to override an Obsidian style (body overflow, height, callout icons), it needs `!important`. This pressure will only increase.

2. **The PDF injects into the live document and must scope its CSS** -- this is also structural. The `body` regex rewrite exists because the PDF content is a `div` inside Obsidian's `body`, not its own document. No amount of incremental cleanup changes this fundamental constraint.

Agent 3's proposed cleanup (trim Obsidian CSS blob, replace `body` regex, extract shared module, remove preview-only patches) is sensible but undersells the difficulty of items 1 and 2. "Trimming the Obsidian CSS blob" means figuring out exactly which of the thousands of lines are needed for callout rendering fidelity, code highlighting, and CSS variable resolution -- and maintaining that filter as Obsidian evolves. "Replacing the `body` regex with a proper scoping mechanism" either means CSS `@scope` (not yet widely supported in Electron's Chromium) or restructuring the PDF pipeline to use its own document context, which is the core of Option 2's approach.

### The "good enough" framing

Agent 3 asserts the architecture works if the team accepts "good enough fidelity rather than pixel-perfect match." This is a valid stance, but it dodges the question of trajectory. Today the divergences are small. Each new feature -- dark mode, multi-column layouts, CSS variables in themes, complex selectors -- adds another patch to one or both pipelines. The question is not "is it good enough today?" but "will the maintenance cost of keeping it good enough grow faster than the feature set?"

---

## 4. Synthesis

All three reports converge on the same set of real problems, disagreeing mainly on severity and solution scope:

### Problems everyone agrees on

1. **The `body` selector regex rewrite is fragile.** `rawBaseCss.replace(/\bbody\b/g, "#typeset-print-root")` rewrites all occurrences of `body` anywhere in the CSS string, changes specificity from (0,0,1) to (1,0,0), and breaks compound selectors. Today this affects only one line in `default.css` (the `body { ... }` rule on line 9), so the damage is minimal. But any user theme with `body > .container`, `body::before`, or even CSS comments containing "body" will be silently corrupted.

2. **The preview imports too much Obsidian CSS.** `getObsidianCss()` dumps every `<style>` element from `document.head` into the iframe, creating thousands of lines of unwanted specificity that must then be fought with `!important`. This makes the preview's CSS environment unpredictable and dependent on the user's installed plugins and community theme.

3. **The two pipelines have duplicated logic.** `mergeLayout()` is copy-pasted. Theme resolution is duplicated. The markdown-to-HTML pipeline is nearly identical but written independently in both files. This is a concrete maintenance risk -- if the pipeline needs to change, it must be changed in two places.

4. **Preview-only CSS patches are accumulating.** Callout icon hiding (lines 726-728), table border reset (lines 721-723), and the `--callout-color` variable reference exist only in the preview. These are symptoms of the two CSS environments requiring different fixups to produce similar output.

5. **The PDF export mutates the live Obsidian DOM.** Hiding `.app-container`, injecting three `<style>` elements and a `div` into the live document, then cleaning up in a `finally` block is inherently risky. A crash or unhandled rejection during export leaves Obsidian in a broken state.

### What the reports disagree on

- **Option 1** says the root cause is CSS inheritance and proposes eliminating it. The code shows this addresses a symptom, not the cause.
- **Option 2** says the root cause is dual rendering paths and proposes unifying them. The code shows the preview's pagination is weaker than Chromium's, so the unification direction matters.
- **Option 3** says the root cause is implementation drift and proposes targeted cleanup. The code shows some of the "drift" is actually structural -- certain problems cannot be cleaned up without changing the architecture.

---

## 5. Recommendation

### Direction: Unified Document Assembly + Isolated PDF Rendering

The right path is a hybrid that all three reports gesture toward but none fully articulates:

1. **Extract a shared document builder** that produces a complete, self-contained HTML document (like `buildDocument()` already does for the preview). Both pipelines consume this.

2. **Run `printToPDF()` against an isolated document context** -- either an offscreen iframe whose `webContents` can be targeted, or a hidden `BrowserWindow` -- rather than the live Obsidian window. This eliminates the `body` regex rewrite, the `!important` print isolation rules, and the destructive DOM mutation during export.

3. **Keep Chromium's print engine for PDF pagination.** Do not replace `printToPDF()` with screenshot-based or JS-paginated output.

4. **Keep `smartBreak()` for the preview** as a visual approximation. Accept that the preview will not be pixel-identical to the PDF on page breaks. Improve it incrementally (honor `.page-break` class, read `break-inside: avoid` from computed styles).

5. **Trim the Obsidian CSS blob selectively.** Rather than importing all of Obsidian's CSS or none of it, build a capture function that extracts only what is needed: CSS custom property definitions (for `--callout-color`, `--background-modifier-border`, etc.) and targeted rule blocks (callout base styles, code highlighting token colors). This reduces the `!important` pressure in the preview without losing rendering fidelity.

### Concrete Implementation Steps

**Phase A: Extract shared module (low risk, high value)**

1. Create `src/document-builder.ts` containing:
   - `mergeLayout()` (currently duplicated in both files)
   - `renderMarkdownToHtml()` -- the shared markdown render + `applyCalloutClasses` + `parseBlockClasses` pipeline
   - `resolveThemes()` -- theme discovery, default/assigned resolution, CSS loading
   - `buildDocumentHtml()` -- produces the complete self-contained HTML string

2. Refactor `preview-view.ts` to call the shared module instead of inlining these steps.

3. Refactor `pdf-exporter.ts` to call the shared module for theme resolution and layout merging. (Do not yet change the CSS injection or DOM approach.)

4. Delete the duplicated `mergeLayout()` from both files.

**Phase B: Isolate PDF rendering (medium risk, eliminates body rewrite)**

1. Modify `PdfExporter.export()` to:
   - Call `buildDocumentHtml()` to get the same self-contained HTML the preview uses
   - Add a `@page` rule and `@media print` overrides as an additional CSS layer in the document (not injected into Obsidian's `document.head`)
   - Load this HTML into a hidden `BrowserWindow` (or explore using an offscreen `<webview>` element, which Obsidian may tolerate better than a raw `BrowserWindow`)
   - Call `printToPDF()` on that isolated context

2. This eliminates:
   - The `body` -> `#typeset-print-root` regex rewrite
   - The `appContainer.style.display = "none"` mutation
   - All 13 `!important` declarations in the PDF print style
   - The risk of leaving Obsidian in a broken state on crash

3. Theme CSS uses `body` selectors naturally in both pipelines (both have their own document context).

**Phase C: Trim Obsidian CSS capture (medium risk, reduces !important count)**

1. Replace `getObsidianCss()` (which captures everything) with a targeted extraction:
   - CSS custom properties from `:root` / `body` (for `--callout-color`, `--callout-icon`, accent colors, etc.)
   - Code highlighting token styles (`.cm-*` and `.token-*` classes)
   - Callout base styles (`.callout`, `.callout-title`, `.callout-icon` from Obsidian's CSS)

2. This reduces the imported CSS from thousands of lines to hundreds, eliminating most specificity conflicts and allowing the preview's Layer 3 to use fewer `!important` declarations.

3. Validate by testing with multiple Obsidian themes (default, popular community themes) to ensure callouts, code blocks, and CSS variables still render correctly.

### Risk Mitigation

- **`BrowserWindow` compatibility:** If Obsidian restricts `BrowserWindow` creation in a future version, the fallback is to use the current approach (inject into live DOM) but with the shared document builder providing the CSS. This still eliminates the duplicated code even if the DOM mutation stays.

- **Obsidian CSS trimming regressions:** Implement the trimmed capture behind a feature flag. If users report rendering issues, they can toggle back to the full capture while specific missing rules are identified and added.

- **Incremental delivery:** Phase A can be merged independently and immediately improves maintainability. Phase B is the high-value change. Phase C is an optimization that can wait.

---

## 6. Alternative Direction: CSS @layer for Cascade Control

None of the three reports fully explored CSS `@layer` as a solution to the specificity warfare problem. Modern CSS `@layer` (supported in Chromium 99+; Obsidian's Electron ships Chromium 114+) provides deterministic cascade ordering without relying on source order or `!important`:

```css
@layer obsidian, theme, layout;

@layer obsidian { /* Obsidian's captured CSS */ }
@layer theme { /* default.css + assigned theme */ }
@layer layout { /* Preview chrome OR print isolation */ }
```

Rules in later-declared layers always win over earlier layers regardless of specificity. This means:

- Theme rules in `@layer theme` would override Obsidian rules in `@layer obsidian` without needing `!important`
- Preview layout rules in `@layer layout` would override both without needing `!important`
- A `body { overflow: hidden }` in Obsidian's CSS would be cleanly overridden by `body { overflow: auto }` in the layout layer

This does not solve the `body` selector rewrite problem (which is a DOM structure issue, not a cascade issue) or the duplicated code problem. But it could be applied in Phase A alongside the shared module extraction, immediately reducing the `!important` count in the preview from 12 to near-zero without any architectural changes. It is a low-risk, high-clarity improvement that complements the main recommendation.

**Limitation:** `@layer` does not help with the PDF pipeline's current approach, because the PDF injects into Obsidian's live `document.head` where layer ordering relative to Obsidian's existing (non-layered) CSS is complex. However, if Phase B moves PDF rendering to an isolated context, `@layer` works cleanly there too.

---

## Summary Table

| Problem | Phase A (shared module) | Phase B (isolated PDF) | Phase C (trimmed CSS) | @layer |
|---|---|---|---|---|
| Duplicated `mergeLayout()` | Fixes | -- | -- | -- |
| Duplicated theme resolution | Fixes | -- | -- | -- |
| `body` regex rewrite | -- | Eliminates | -- | -- |
| DOM mutation during export | -- | Eliminates | -- | -- |
| Preview `!important` (12) | -- | -- | Reduces | Eliminates most |
| PDF `!important` (13) | -- | Eliminates | -- | -- |
| Preview-only CSS patches | Consolidates | -- | Reduces need | Reduces need |
| Maintenance burden | Reduces | Reduces | Neutral | Neutral |

**Bottom line:** Do not strip and rebuild (Option 1). Do not replace `printToPDF()` with preview-based rendering (Option 2's naive form). Do not leave the architecture as-is hoping drift stays manageable (Option 3's optimistic read). Instead, extract the shared code that already wants to be shared, then give the PDF pipeline its own isolated document context so both pipelines are structurally parallel: each owns its own `<body>`, each receives the same CSS layers, and Chromium's print engine handles PDF pagination.
