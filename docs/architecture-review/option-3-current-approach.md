# Option 3: Steel-Man the Current Architecture

**Author:** Agent 3 (Architecture Review)
**Date:** 2026-04-01
**Scope:** Evaluate `default.css`-as-baseline + dual-pathway rendering as-is

---

## Overview

The current Obsidian Typeset architecture uses a single set of theme CSS files (stored in `built-in/` and user `themes/`) that are injected into two fundamentally different rendering contexts:

1. **Preview pathway** (`src/preview-view.ts`): Renders markdown to HTML via `MarkdownRenderer`, then builds a self-contained HTML document inside an `<iframe>` using `srcdoc`. CSS is assembled in three explicit layers:
   - Layer 1: Obsidian's full base CSS (captured once from `document.head` style elements)
   - Layer 2: Theme CSS (loaded from `CssManager`)
   - Layer 3: Preview layout CSS (page boxes, grey surround, content clipping -- hardcoded in `buildDocument()`)

2. **PDF pathway** (`src/pdf-exporter.ts`): Renders the same markdown to HTML, then injects a `<div id="typeset-print-root">` and theme `<style>` elements directly into Obsidian's live document. Calls Electron's `printToPDF()` against the current window. CSS is assembled as:
   - Obsidian's CSS is already present (it is the live window)
   - `typeset-base-theme-style`: default theme CSS with `body` rewritten to `#typeset-print-root`
   - `typeset-print-style`: `@page` margins + `@media print` isolation rules
   - `typeset-override-theme-style` (optional): assigned per-note theme, also body-rewritten

Both pathways share the same markdown-to-HTML transform (`MarkdownRenderer.render()` + `applyCalloutClasses()` + `parseBlockClasses()`), the same theme resolution logic (default + optional per-note override), and the same `mergeLayout()` helper (duplicated in both files).

**Why it was likely designed this way:** The PDF pathway predates the preview pathway. The PDF exporter was built first (M1, issues #18-#22), injecting into the live Obsidian window because that was the simplest way to get `printToPDF()` working without standing up a hidden BrowserWindow. The preview was added later (M4, issues #39-#43) and needed an iframe because it runs persistently alongside the editor. The theme files are shared between both, which is a deliberate design goal -- one CSS file should control both what you see and what you export.

---

## Pros

### 1. Single source of truth for theme CSS

The `CssManager` loads theme CSS identically for both pathways. A user edits one `.css` file and it affects both preview and PDF. There is no theme duplication, no separate "preview theme" vs "print theme." This is the plugin's strongest architectural property and directly serves the core design philosophy from REQUIREMENTS.md: "CSS is the layout engine."

### 2. Shared HTML pipeline

Both pathways call `MarkdownRenderer.render()` followed by the same string transforms (`applyCalloutClasses`, `parseBlockClasses`). The preview explicitly comments that it uses "the same string-based transforms as PdfExporter -- single source of truth" (preview-view.ts line 288). This means the HTML structure entering both CSS environments is identical.

### 3. Clean CSS layering in the preview

The `buildDocument()` function in `preview-view.ts` assembles CSS in a well-documented three-layer stack with clear comments (lines 641-660). Because the preview renders in an isolated iframe, there is zero risk of theme CSS leaking into or being affected by the Obsidian editor UI. The iframe is a clean sandbox.

### 4. Theme system is genuinely extensible

The `CssManager` auto-discovers CSS files, parses metadata comments (`typeset-name`, `typeset-layout`), and supports layout overrides per theme. Adding a new built-in theme is a file drop with no code changes. User themes work identically. This is a well-designed extension point.

### 5. The `default.css` baseline is intentionally minimal

At 255 lines, `default.css` is a straightforward print stylesheet. It uses zero CSS variables, zero `!important` declarations, and zero Obsidian-specific selectors. It targets only standard HTML elements (`body`, `h1`-`h6`, `p`, `table`, `pre`, `.callout`, etc.). This means it is portable -- it would work in any HTML rendering context, not just Obsidian. This is a healthy foundation.

### 6. Layout merging is correct

The `mergeLayout()` helper correctly cascades settings -> default theme overrides -> assigned theme overrides. The effective layout determines page dimensions, margins, and orientation consistently in both pathways.

### 7. Low historical fix count for preview/PDF drift

The git history shows only one commit (`a19cd02`) that explicitly addresses CSS cascade ordering between the two pathways. Most fix commits target the CSS editor UI or parser, not preview-vs-PDF reconciliation. This suggests the dual pathway has not been a major source of bugs so far.

---

## Cons

### 1. The `body` selector rewrite is fragile

The PDF exporter rewrites `body` selectors to `#typeset-print-root` via a regex replace (`rawBaseCss.replace(/\bbody\b/g, "#typeset-print-root")`). This is a blunt instrument:
- It rewrites ALL occurrences of the word `body` in the CSS, including inside comments, string literals in `content:` properties, or compound selectors like `body.dark-mode`.
- It changes specificity: `body { ... }` has specificity (0,0,1) while `#typeset-print-root { ... }` has specificity (1,0,0). This means PDF theme rules are 100x more specific than the same rules in the preview iframe (where `body` stays as `body`). A user who writes `h1 { color: red }` in their theme will find it works identically in both, but `body h1 { color: red }` will have different specificity weights in preview vs PDF.

### 2. The preview injects ALL of Obsidian's CSS

`getObsidianCss()` captures every `<style>` element from `document.head` and dumps it into the iframe. This is potentially thousands of lines of Obsidian's internal CSS including:
- Theme CSS from the user's Obsidian appearance theme
- Plugin CSS from every other installed plugin
- Obsidian's own app layout CSS (flex containers, pane management, etc.)

This means the preview inherits the user's Obsidian colour scheme, which is good for callout rendering fidelity, but also inherits CSS rules that may conflict with the theme's print-focused styling. The PDF pathway does NOT have this problem because it runs in `@media print` where many of Obsidian's rules do not apply.

### 3. `!important` count signals cascade pressure

There are 15 `!important` declarations in `preview-view.ts` and 13 in `pdf-exporter.ts`. In the preview, these are concentrated in Layer 3 (the layout chrome) and callout overrides. The comments explicitly explain why: "Obsidian's CSS sets overflow:hidden / height on body for its own pane management -- those break iframe scrolling." Each `!important` exists to win a specificity battle against Obsidian's base CSS that was injected in Layer 1. This is a direct consequence of importing all of Obsidian's CSS.

### 4. Duplicated `mergeLayout()` function

The `mergeLayout()` helper is copy-pasted between `preview-view.ts` (line 766) and `pdf-exporter.ts` (line 276). The preview file even has a comment: "Mirrors the private mergeLayout in pdf-exporter.ts." This is a minor but real maintenance risk -- if the merge logic needs to change, it must be updated in two places.

### 5. Hardcoded callout overrides in preview-view.ts

Lines 726-730 of `preview-view.ts` hardcode callout styling:
```css
.callout-icon { display: none !important; }
.callout-title { color: rgb(var(--callout-color, 68, 138, 255)) !important; }
.callout-fold { display: none !important; }
```
These exist only in the preview pathway, not in the PDF pathway (where Obsidian's own callout rendering handles it). This is a small but concrete example of the two pathways requiring different CSS patches to produce similar output.

### 6. Table border reset only in preview

Lines 721-723 of `preview-view.ts` reset table borders:
```css
table { border-collapse: collapse; }
th, td { border: none; }
td { border-bottom: 1px solid var(--background-modifier-border, #ddd); }
```
These are not present in the PDF pathway. This means table rendering could differ between preview and PDF if the user's Obsidian theme applies border styles that the preview must override but the PDF (running in `@media print`) does not encounter.

---

## Gaps & Risks

### Is the root problem the baseline itself, or implementation drift?

**It is implementation drift, not the baseline.** `default.css` itself is clean and well-structured. The problems arise from the different CSS environments the two pathways create:

- The preview iframe starts with Obsidian's full CSS, then layers the theme on top, then fights specificity battles with `!important`.
- The PDF exporter starts with Obsidian's full CSS (inherently present), rewrites selectors to change their target, wraps everything in `@media print`, and relies on Chromium's print stylesheet behaviour to suppress irrelevant UI rules.

These are two different CSS cascade environments. The theme CSS is shared, but it resolves differently in each context. Today the drift is small (callout patches, table resets, `!important` overrides). But as themes grow more complex -- especially with CSS variables, `@media` queries, or selectors that depend on document structure -- the gap between what the preview shows and what the PDF produces will widen.

### Specific risks going forward

1. **User Obsidian themes will cause divergence.** If a user runs a dark Obsidian theme, the preview iframe inherits it (via `getObsidianCss()`). The PDF also inherits it but `@media print` and `printBackground: true` may render differently. The preview shows the dark theme's colours; the PDF may or may not, depending on Chromium's print stylesheet handling.

2. **CSS variable resolution differs.** The preview uses `var(--callout-color)` and `var(--background-modifier-border)` which resolve against Obsidian's CSS variables injected in Layer 1. The PDF resolves these against the live document's computed styles. If the variable values differ (e.g., because a plugin modifies them at runtime), output diverges.

3. **Complex user themes will hit the `body` rewrite bug.** Any user theme that uses `body` in compound selectors (`body.dark`, `body > .container`, `body::before`) will be silently broken in the PDF pathway by the regex replace.

4. **The Obsidian CSS blob is captured once and cached forever.** `getObsidianCss()` sets `this.obsidianCss` on first call and never refreshes it. If the user changes their Obsidian theme mid-session, the preview iframe keeps using the old CSS until Obsidian restarts. This is noted as an optimization but is also a correctness gap.

---

## Open Questions

For the current approach to be the right answer going forward, the following would need to be true:

1. **Theme CSS remains simple.** If themes stay limited to element selectors, flat colours, and font choices -- without CSS variables, complex selectors, or media queries -- the dual-pathway divergence stays manageable.

2. **The `body` rewrite can be replaced.** A more robust CSS scoping mechanism (CSS `@scope`, `@layer`, or a proper AST-based rewrite) would eliminate the fragile regex. If this is done, the PDF pathway becomes significantly more robust.

3. **The preview can shed Obsidian's full CSS.** If the preview stopped injecting all of Obsidian's CSS and instead injected only what it actually needs (CSS variable definitions, callout styles, code highlighting), the `!important` overrides in Layer 3 would become unnecessary. The preview would be a cleaner sandbox.

4. **Duplicated logic gets extracted.** Moving `mergeLayout()` (and potentially the entire theme-resolution + HTML-rendering pipeline) into a shared module would reduce the surface area for drift.

5. **The team is comfortable with "good enough" fidelity rather than pixel-perfect match.** The current architecture produces output that is close but not identical between preview and PDF. If the standard is "close enough to be useful" rather than "pixel-perfect WYSIWYG," this architecture can work.

---

## Verdict

The current architecture is **sound in its fundamentals but accumulating incidental complexity.** The core design decisions -- shared theme CSS, shared HTML pipeline, CssManager as the single theme source -- are correct and should be preserved regardless of what changes.

The problems are not in `default.css` or the theme system. They are in how the two rendering contexts handle the same CSS differently:
- The preview over-imports Obsidian's CSS and then fights it with `!important`.
- The PDF exporter uses a fragile regex to remap selectors.
- Small one-off patches (callout icons, table borders) have started appearing only in one pathway.

**This architecture can work if cleaned up.** The cleanup would involve: (1) trimming the Obsidian CSS blob to only what is needed for rendering fidelity, (2) replacing the `body` regex with a proper scoping mechanism, (3) extracting the shared pipeline into a common module, and (4) removing the preview-only CSS patches by ensuring `default.css` handles those cases. None of these require a fundamental redesign -- they are refactoring within the existing architecture.

**The risk of NOT cleaning up** is that each new feature (dark mode support, complex multi-column themes, CSS variable-based theming) will add more one-off patches, more `!important` overrides, and more divergence between the two pathways until the codebase becomes difficult to reason about.

**Bottom line:** The current approach is the right starting point. Whether it remains the right answer depends on whether the accumulated drift is addressed before it compounds further. The architecture is not broken -- it is overdue for a focused refactoring pass.
