# Option 1: Strip All Styling and Rebuild from Zero-CSS Baseline

## Overview

This option proposes removing all inherited CSS from both the preview and PDF rendering pipelines, starting each from an explicit zero-CSS baseline (a CSS reset or `all: unset` layer), and then incrementally building shared styles upward through a controlled layer stack.

Concretely, this means:

1. **Preview pipeline (`preview-view.ts`, `buildDocument()`):** Instead of copying every `<style>` element from Obsidian's main window into the iframe (Layer 1 today -- the `getObsidianCss()` call on line 54-63 that dumps all of `document.querySelectorAll("style")` into the iframe), the iframe would start with a CSS reset and receive only explicitly authored Typeset styles.

2. **PDF pipeline (`pdf-exporter.ts`):** Instead of running `printToPDF` against the live Obsidian window (where Obsidian's full CSS cascade is present as the implicit baseline), the PDF content div (`#typeset-print-root`) would need its own isolation layer that neutralizes inherited Obsidian styles before theme CSS is applied.

3. **Shared theme CSS (`built-in/default.css`, user themes):** Would need to become fully self-sufficient -- they could no longer rely on any Obsidian CSS variables (`--callout-color`, `--background-modifier-border`, etc.) or Obsidian's built-in styling for elements like callouts, code highlighting, or embeds.

The end state is a single canonical CSS stack that both pipelines consume identically:
```
Layer 0: CSS Reset (normalize/zero out browser + Obsidian defaults)
Layer 1: Typeset base styles (replaces what Obsidian CSS currently provides)
Layer 2: Theme CSS (default.css or user theme)
Layer 3: Per-note override theme (if assigned via frontmatter)
Layer 4: Pipeline-specific layout (preview chrome OR @page/@media print rules)
```

## Pros

**Eliminates the root cause of preview/PDF drift.** Today the two pipelines start from fundamentally different CSS baselines:
- Preview: Obsidian CSS (captured from `document.head` style elements) + theme CSS, rendered in an isolated iframe
- PDF: Obsidian's live CSS (the entire app's stylesheet cascade) + theme CSS injected into `document.head` with `body` selectors rewritten to `#typeset-print-root`

Any time Obsidian updates its styles, or a community theme changes a CSS variable, the two outputs diverge silently. Stripping both to zero eliminates this class of drift entirely.

**Removes the `body` selector rewriting hack.** The PDF exporter currently does `rawBaseCss.replace(/\bbody\b/g, "#typeset-print-root")` (line 148 of `pdf-exporter.ts`). This regex-based rewriting is fragile -- it would incorrectly rewrite `body` inside property values, comments, or string literals. A zero-baseline approach would allow both pipelines to use `body` selectors naturally.

**Eliminates `!important` escalation.** The current codebase uses `!important` in 15+ declarations across both pipelines, all fighting Obsidian's inherited styles:
- Preview `buildDocument()`: 9 `!important` declarations to override Obsidian's `overflow:hidden`, `height`, body margins, background color, and page content positioning
- PDF `printStyle`: 11 `!important` declarations to hide Obsidian's UI and force print-root visibility

With no inherited styles to fight, these would all become unnecessary.

**Makes theme CSS truly portable.** Themes like `default.css` could be tested in any browser, not just inside Obsidian. This makes development, debugging, and community theme creation much simpler.

**Simplifies the mental model.** Instead of "Obsidian CSS + our overrides + more overrides to fix the first overrides," the stack becomes a clean linear cascade that any CSS author can reason about.

## Cons

**Requires rebuilding all Obsidian rendering features from scratch.** The preview currently inherits Obsidian's styling for:
- Callout icons (SVG data URIs embedded in Obsidian's CSS via `--callout-icon` variable)
- Callout colors (the `--callout-color` CSS variable, referenced on line 727 of `preview-view.ts`)
- Code syntax highlighting (Obsidian's theme-provided token colors)
- Embed styling (transclusion blocks, images)
- Checkbox styling (task lists)
- Tag styling, internal link styling
- Math rendering (MathJax/KaTeX styles)
- Mermaid diagram styles

Each of these would need to be replicated in Typeset's own base styles. This is a significant amount of CSS -- the `getObsidianCss()` capture currently produces thousands of lines.

**Callout rendering is deeply coupled to Obsidian CSS variables.** The current `default.css` only styles 5 callout types (note, warning, danger, tip, info) with hardcoded colors (lines 233-237). Obsidian supports 13+ built-in types and unlimited custom ones. The current system gets all of these for free by inheriting Obsidian's CSS. Rebuilding means either hardcoding every type or building a callout color registry.

**Regression risk is high.** Every visual element that currently "just works" because it inherits from Obsidian becomes a potential regression. Testing coverage would need to include every Markdown feature Obsidian supports: callouts, code blocks, math, embeds, task lists, tables, footnotes, diagrams, and more.

**User community themes may break.** Any user themes that rely on Obsidian CSS variables (which is a natural thing to do when writing CSS inside Obsidian) would silently break after this change. The `--callout-color` reference in the preview pipeline is evidence that this dependency already exists in the codebase itself.

**Development time is substantial.** This is not a refactor of the pipeline logic -- it is a ground-up rebuild of the visual presentation layer. Conservatively: 2-4 weeks of focused work to reach feature parity, plus ongoing maintenance of the base style layer as Obsidian evolves.

## Gaps & Risks

**The two pipelines are architecturally different in ways that shared CSS alone cannot resolve:**

1. **Rendering context.** The preview renders inside an `<iframe>` with `srcdoc` -- a completely isolated DOM. The PDF renders inside the main Obsidian window's DOM, with the app container hidden (`appContainer.style.display = "none"` on line 211 of `pdf-exporter.ts`) and a `#typeset-print-root` div appended to `document.body`. Even with identical CSS, the two DOMs have different element trees, different inherited computed styles on `<html>` and `<body>`, and different font availability (the iframe may not have access to `@font-face` rules loaded by Obsidian's app frame).

2. **Pagination models are fundamentally different.** The preview implements its own JavaScript-based pagination (the `smartBreak()` function, lines 347-387 of `preview-view.ts`) that measures element positions and slices content into page-sized clip regions. The PDF uses Chromium's native `printToPDF` pagination, which respects CSS `page-break-*` / `break-*` properties but uses an entirely different algorithm. No shared CSS can make these two pagination engines agree on line-level break positions.

3. **The `body` selector problem persists even with zero-CSS.** In the PDF pipeline, theme CSS must target `#typeset-print-root` (not `body`) because the content lives inside a div within Obsidian's body. In the preview iframe, theme CSS can target `body` directly. This fundamental DOM structure difference means either (a) the regex rewriting stays, (b) themes must use a Typeset-specific root selector, or (c) the PDF pipeline must also use an iframe. Option (c) is a separate architectural decision.

4. **Font availability.** The preview iframe (with `srcdoc`) inherits no external stylesheets or `@font-face` declarations. The PDF pipeline, running in the main window, has access to all system fonts and any `@font-face` rules loaded by Obsidian or community themes. Stripping Obsidian CSS from the preview does not change this asymmetry. Stripping it from the PDF pipeline (if we moved to an iframe there too) would make fonts a new problem for PDF as well.

5. **`getObsidianCss()` is currently the source of truth for identical rendering.** The explicit purpose of copying Obsidian's styles into the iframe (documented in the code comment on lines 48-52 of `preview-view.ts`) is to make the preview match what the PDF will see. Removing this creates a gap that must be filled by a complete, Obsidian-independent style layer.

**Assumptions this approach relies on:**
- That Typeset can fully replicate all Obsidian rendering features in its own CSS (~1000-3000 lines)
- That users will not expect or rely on Obsidian theme integration (dark mode, accent colors, community theme styles)
- That the JavaScript pagination in preview and Chromium's print pagination in PDF can be made visually consistent through CSS alone (they cannot -- this is a code problem, not a CSS problem)

## Open Questions

1. **Should the PDF pipeline also move to an iframe?** This would eliminate the `body`-to-`#typeset-print-root` rewriting and make both pipelines structurally identical. But it would require using Electron's `webContents.printToPDF` on a `BrowserWindow` or `webview` instead of the current window, which is a significant API change.

2. **How do we handle callout icons?** Obsidian embeds callout icons as SVG data URIs in CSS custom properties. If we strip Obsidian CSS, we need to either (a) bundle our own icon set, (b) extract and inline the SVGs at render time, or (c) accept that callout icons won't appear in output.

3. **What about syntax highlighting in code blocks?** Obsidian uses a theme-specific color scheme for code tokens. Stripping Obsidian CSS means shipping our own syntax highlighting color scheme or integrating a standalone one (e.g., highlight.js themes).

4. **Should we use CSS `@layer` for cascade control?** Modern CSS `@layer` could give us deterministic cascade ordering without relying on source order. But this requires a minimum Electron version check (Chromium 99+), and we need to verify Obsidian's bundled Electron supports it.

5. **What is the minimum viable base style layer?** Before committing to this approach, someone should catalog every HTML element and CSS class that Obsidian's `MarkdownRenderer.render()` produces, and determine which ones require styling beyond browser defaults to look correct. This inventory does not currently exist.

6. **How do we handle Obsidian community themes?** Some users choose Obsidian community themes specifically for their visual style. Should Typeset output reflect the user's chosen Obsidian theme, or should it be completely independent? The current architecture (inheriting Obsidian CSS) implicitly says "yes, reflect it." Stripping says "no."

## Verdict

This option is **conceptually clean but practically expensive, and it does not solve the core divergence problem.**

The main selling point -- eliminating CSS drift between preview and PDF -- is real but overstated. The two pipelines diverge not primarily because of CSS inheritance, but because of **architectural differences in how they render**: one uses an iframe with JavaScript-based pagination, the other injects into the live Obsidian DOM and delegates to Chromium's print engine. No amount of CSS normalization will make `smartBreak()` and `printToPDF` agree on page breaks, handle `break-inside: avoid` identically, or render fonts the same way.

The `!important` escalation and `body` selector rewriting are genuine pain points, but they can be addressed with targeted fixes (CSS `@layer`, iframe-based PDF rendering, or a shared root-class convention) without rebuilding the entire style foundation.

The effort-to-value ratio is poor. Rebuilding Obsidian's rendering features (callout icons, syntax highlighting, all element styles) in a standalone CSS layer is weeks of work that produces something strictly less capable than what we get for free today by copying Obsidian's styles. And it creates a new, permanent maintenance burden: every time Obsidian adds a new Markdown feature or changes its rendering output, Typeset's base styles must be updated to match.

**Recommendation:** Do not pursue a full strip-and-rebuild. Instead, address the specific pain points (body selector rewriting, `!important` escalation, preview/PDF divergence on pagination) with targeted architectural changes. If the decision is made to isolate from Obsidian CSS, do it incrementally -- start with one element type (e.g., callouts), prove the pattern works, and expand gradually.
