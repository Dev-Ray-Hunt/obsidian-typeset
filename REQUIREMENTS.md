# Obsidian Typeset — Product Requirements Document
**Version:** 1.1
**Date:** 2026-12-09 — reconciled against GitHub issues and the real `src/` tree
**Status:** Active — Living Document
**Owner:** Brandon Hunt

> This document is the authoritative source of truth for the Obsidian Typeset plugin. Every Claude Code session should begin by reading this file. All implementation decisions must trace back to a requirement defined here.

---

## Table of Contents

1. [Project Vision](#1-project-vision)
2. [Claude Code Collaboration Protocol](#2-claude-code-collaboration-protocol)
3. [Technical Architecture](#3-technical-architecture)
   - 3.6 [Developer Experience & Fast Iteration Loop](#36-developer-experience--fast-iteration-loop)
4. [MVP Requirements](#4-mvp-requirements)
5. [Long-Term Feature Backlog](#5-long-term-feature-backlog)
6. [Development Roadmap](#6-development-roadmap)
7. [GitHub Project Structure](#7-github-project-structure)
8. [Definition of Done](#8-definition-of-done)
9. [Glossary](#9-glossary)

---

## 1. Project Vision

### 1.1 What Is Obsidian Typeset?

**Obsidian Typeset** is an Obsidian community plugin that transforms notes into beautifully formatted PDF documents using CSS-powered layout control. It solves Obsidian's notoriously poor print and export story by giving users full typographic and design control through CSS — the same language that powers the web.

### 1.2 One-Sentence Pitch

> *Obsidian Typeset turns your vault notes into polished, print-ready documents with the full power of CSS — no design software required.*

### 1.3 Target User

A knowledge worker, writer, game designer, or hobbyist who writes in Obsidian and needs to produce professional-looking documents — especially complex layouts like D&D sourcebooks, homebrew content, academic papers, or formal reports — without leaving their vault.

### 1.4 MVP Success Criterion

**The MVP is successful when:** A user can write a D&D document in Obsidian (with stat blocks, styled tables, multi-column layout, and decorative elements) and export it as a polished PDF they would be proud to share at the table.

### 1.5 Core Design Philosophy

- **CSS is the layout engine.** Every aspect of output formatting is controlled by CSS. The plugin is the rendering engine; the user is the designer.
- **No external dependencies.** The plugin works out-of-the-box with no tools to install (Obsidian's Electron/Chromium handles PDF rendering).
- **Progressive disclosure.** Sane defaults work immediately; power users can go deep with custom CSS.
- **Native feel.** Block class syntax, settings UX, and workflow integrate naturally with Obsidian conventions.

---

## 2. Claude Code Collaboration Protocol

### 2.1 Working Model

**Brandon's role:** Product owner, reviewer, approver. Describes desired features or bugs in plain English. Reviews code diffs, tests output in the vault, and gives go/no-go.

**Claude Code's role:** Sole code author. Writes all TypeScript, CSS, tests, and configuration. Commits work to Git. Proposes solutions and explains trade-offs when relevant.

### 2.2 Session Startup Checklist

Every Claude Code session **must** begin with the following steps, in order:

1. **Read this file** (`REQUIREMENTS.md`) in full.
2. **Read `CLAUDE.md`** in the repo root (if it exists — contains session-specific instructions and context).
3. **Run `git status`** to understand the current state of the repo.
4. **Identify the current active milestone** from the roadmap (Section 6).
5. **Ask Brandon which GitHub Issue to work on**, or pick the next open issue on the active milestone if none is specified.

### 2.3 Commit Convention

All commits must follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(scope): short description
fix(scope): short description
refactor(scope): short description
docs(scope): short description
chore(scope): short description
test(scope): short description
```

Example scopes: `pdf-engine`, `css-editor`, `parser`, `preview`, `settings`, `ui`, `scaffold`

### 2.4 Branch Strategy

- `main` — stable, always-working branch. Never commit broken code here.
- `dev` — active development branch. All work happens here.
- Feature branches named `feat/issue-<number>-<short-name>` (e.g., `feat/issue-12-css-editor`).
- Merge to `dev` via PR; merge `dev` to `main` at milestone completion.

### 2.5 Communication Rules

- Claude Code should **explain what it's about to do** before doing it on any task that touches more than one file.
- Claude Code should **flag uncertainty** rather than guess — if something is ambiguous, ask.
- Claude Code should **never delete existing functionality** without explicit approval.
- All new UI strings must be written in clear, friendly English. No jargon in user-facing text.

---

## 3. Technical Architecture

### 3.1 Tech Stack

| Layer | Technology | Rationale |
|---|---|---|
| Language | TypeScript | Obsidian plugin standard |
| Plugin API | Obsidian Plugin API (latest) | Required for vault integration |
| PDF Engine | Electron `BrowserWindow` + `webContents.printToPDF` | Native to Obsidian's Electron shell — pixel-perfect CSS print rendering, `@page` support, no external dependencies |
| CSS Editor | CodeMirror 6 (via Obsidian's built-in instance) | Already bundled with Obsidian; CSS syntax highlighting, autocomplete |
| Preview | Obsidian `ItemView` (custom leaf/pane) | Native split-pane integration |
| Block Parser | Custom lightweight parser (regex + AST walk) | Parse `{.classname}` attributes from rendered markdown |
| Build Tool | esbuild (via official Obsidian plugin template) | Fast, standard for Obsidian plugins |
| Package Manager | npm | Standard |
| Testing | Manual test vault (`test-vault/`) in repo | MVP-phase testing strategy |
| Linting | ESLint + Prettier | Code quality |
| CI | GitHub Actions | Lint + build on every PR |

### 3.2 Rendering Pipeline (Shared)

Both the print preview and PDF export use a **shared document builder** (`src/document-builder.ts`) that produces a complete, self-contained HTML document string. Each consumer loads this HTML into its own isolated document context.

```
User triggers export or opens preview
        │
        ▼
[1] MarkdownRenderer
    Render note to HTML using
    Obsidian's built-in renderer
        │
        ▼
[2] Block Class Injector
    Walk rendered DOM, find {.classname}
    markers, apply CSS classes to elements
        │
        ▼
[3] Document Builder (shared)
    Assemble complete HTML document with
    CSS layers: @layer obsidian, theme, layout
    ├── Obsidian CSS (captured <style> elements)
    ├── Theme CSS (active theme + @page rules)
    └── Layout CSS (preview chrome or print rules)
        │
        ├──────────────────────┐
        ▼                      ▼
[4a] Preview                [4b] PDF Export
     Load HTML into              Load HTML into hidden
     iframe (srcdoc)             BrowserWindow
     JS pagination               │
     via smartBreak()             ▼
                             [5] Electron printToPDF
                                  Chromium print engine
                                  handles pagination
                                  │
                                  ▼
                             [6] File Output
                                  Save PDF to user-specified
                                  location (default: same
                                  folder as source note)
```

**Key architectural decisions:**
- Both pipelines own their own `<body>` element — no selector rewriting needed
- CSS cascade is controlled via `@layer` (Chromium 99+, Obsidian ships 114+) — eliminates `!important` warfare
- PDF export uses an isolated `BrowserWindow` — no mutation of Obsidian's live DOM
- Preview uses `smartBreak()` JS pagination as a visual approximation; PDF uses Chromium's native print engine for pixel-perfect output

### 3.3 Block Class Syntax Specification

#### For Callouts
Callout type maps directly to CSS class. No extra syntax needed.

```markdown
> [!stat-block]
> **Goblin**
> *Small humanoid*
```

This renders with class `callout-stat-block` in the output HTML, which the user styles via CSS.

#### For Tables, Images, Paragraphs, and Other Blocks
Use an **inline attribute tag** on the line immediately following the block:

```markdown
| STR | DEX | CON |
| --- | --- | --- |
| 8   | 14  | 10  |
{.stat-table}

![My Image](image.png)
{.full-width-image}

This is a paragraph of flavour text.
{.read-aloud}
```

**Parser rules:**
- The `{.classname}` token must appear on its own line, immediately after the block it modifies.
- Multiple classes are supported: `{.class-one .class-two}`.
- The token is stripped from the rendered output (invisible in final PDF).
- If a block has both a block ID and a class, both are supported: `{.classname}` and `^block-id` can coexist on the same trailing line.

### 3.4 CSS Architecture

**Theme storage:** User stylesheets live in `<plugin>/themes/` (i.e. `app.vault.configDir + "/plugins/obsidian-typeset/themes/"`). Built-in themes ship in the `built-in/` directory of the plugin source.

**CSS Cascade (via `@layer`):**

The document builder assembles CSS into three deterministic layers using CSS `@layer`. Rules in later-declared layers always override earlier layers regardless of specificity — no `!important` needed.

```css
@layer obsidian, theme, layout;

@layer obsidian {
  /* Captured from Obsidian's <style> elements at render time.
     Provides CSS custom properties, callout base styles,
     code highlighting token colors, etc. */
}

@layer theme {
  /* The active theme CSS (default.css, user theme, or per-note theme)
     + generated @page rules from plugin settings.
     Theme selectors use plain element/class selectors (body, p, h1, .callout, etc.) */
}

@layer layout {
  /* Preview: page chrome, overflow control, smartBreak() positioning
     PDF: @media print overrides, @page rules */
}
```

**CSS file features:**
- Full CSS support including `@page`, `@font-face`, `@media print`, CSS variables, and all modern CSS.
- `@page` rules control margins, page size, headers, and footers.
- CSS classes map directly to the `{.classname}` block syntax.
- Stylesheets are plain `.css` files — editable in the in-plugin CSS editor or any external editor.

**Example CSS for D&D layout:**

```css
@page {
  size: Letter;
  margin: 1in 0.75in;
}

@page :first {
  margin-top: 2in; /* Room for cover art */
}

.stat-block {
  background: #fdf1dc;
  border: 2px solid #9c2b1b;
  padding: 0.5em 1em;
  break-inside: avoid;
  font-family: 'Bookinsanity', serif;
}

.two-column {
  column-count: 2;
  column-gap: 1.5em;
}

.read-aloud {
  background: #e8e8e8;
  border-left: 4px solid #6b8cba;
  padding: 0.5em 1em;
  font-style: italic;
}
```

### 3.5 Plugin File Structure

```
obsidian-typeset/
├── src/
│   ├── main.ts                  ← Plugin entry point
│   ├── settings.ts              ← Settings model, defaults, and Settings Tab UI
│   ├── document-builder.ts      ← Shared document assembly (HTML + CSS layers)
│   ├── pdf-exporter.ts          ← PDF generation (BrowserWindow + printToPDF)
│   ├── preview-view.ts          ← Split-pane print preview (ItemView + iframe)
│   ├── css-editor-view.ts       ← CSS editor (ItemView hosting CodeMirror 6)
│   ├── css-search-query.ts      ← Boolean query parser for the CSS editor search bar
│   ├── css-manager.ts           ← Discover/read/write theme stylesheets
│   ├── block-class-parser.ts    ← {.classname} parser
│   ├── theme-picker-modal.ts    ← Theme picker launched from the preview header
│   ├── new-stylesheet-modal.ts  ← "New Stylesheet" prompt
│   ├── typeset-suggest.ts       ← Frontmatter `typeset-theme` autocomplete
│   ├── types.ts                 ← Shared TypeScript types
│   └── __tests__/               ← Vitest unit tests
│       ├── block-class-parser.test.ts
│       └── css-manager.test.ts
├── built-in/                    ← Built-in themes (read-only by default, auto-discovered)
│   ├── default.css
│   └── dnd-homebrew.css
├── themes/                      ← User stylesheets (created/edited in the CSS editor)
├── styles.css                   ← Plugin UI styles (not print styles)
├── main.js                      ← Build output (gitignored; symlinked into the test vault)
├── test-vault/                  ← Manual test vault (Obsidian-openable)
│   ├── .obsidian/plugins/obsidian-typeset/ ← Symlink → repo root
│   └── notes/
│       ├── basic-markdown.md
│       ├── dnd-stat-block.md
│       ├── academic-paper.md
│       └── edge-cases.md
├── manifest.json
├── package.json
├── esbuild.config.mjs
├── eslint.config.mjs
├── tsconfig.json
├── vitest.config.ts
├── .prettierrc
├── .github/
│   └── workflows/
│       └── ci.yml
├── scripts/
│   └── check-vault.mjs          ← Verify test vault symlink is healthy
├── REQUIREMENTS.md              ← This file
├── CLAUDE.md                    ← Claude Code session notes
└── LICENSE
```

> **Not present yet:** `README.md` (tracked in issue #87), `scripts/dev.mjs` and `scripts/release.mjs` (specified in §3.6.4 and §3.6.5, not yet built).

---

### 3.6 Developer Experience & Fast Iteration Loop

The single most important developer experience goal is **minimising the time between making a code change and seeing it live inside Obsidian.** The target for the full develop → build → deploy → test loop is **under 3 seconds** from file save to a reloaded plugin in the test vault.

Every session with Claude Code should result in a faster, more confident iteration loop — not just more features. If friction is discovered during development, fixing it takes priority.

---

#### 3.6.1 The Target Loop

```
Developer saves a .ts file
        │  < 1 second
        ▼
esbuild detects change, rebuilds main.js
        │  < 0.5 seconds (symlink — no copy needed)
        ▼
Built main.js lands in test-vault plugin folder
        │  < 1 second
        ▼
Obsidian Hot Reload detects main.js change,
reloads the plugin automatically
        │
        ▼
Developer sees the updated plugin live in Obsidian
```

**Total target: under 3 seconds, zero manual steps.**

---

#### 3.6.2 Core Components

**1. esbuild Watch Mode**
- `npm run dev` starts esbuild in `--watch` mode.
- Incremental rebuilds target < 500ms.
- Build output goes directly to `test-vault/.obsidian/plugins/obsidian-typeset/` via the symlink — no copy step needed.
- Each rebuild prints a clear timestamped line to the terminal: `[HH:MM:SS] Rebuilt in Xms ✓` or `[HH:MM:SS] Build failed — see error above ✗`.
- TypeScript type errors are reported but do **not** block the build in watch mode — fast feedback is more important than blocking on types. A separate `npm run typecheck` runs `tsc --noEmit` for clean type validation.

**2. Symlinked Build Output**
- `test-vault/.obsidian/plugins/obsidian-typeset/` is a symlink pointing to the repo's `dist/` folder.
- This means the built `main.js`, `manifest.json`, and `styles.css` are instantly available to Obsidian the moment esbuild writes them — no file copy, no deployment step.
- The `scripts/check-vault.mjs` script verifies the symlink is healthy and repairs it if needed. This runs automatically at the start of `npm run dev`.

**3. Obsidian Hot Reload**
- The test vault ships with the [Obsidian Hot Reload](https://github.com/pjeby/hot-reload) community plugin pre-configured.
- When `main.js` changes on disk, Hot Reload automatically reloads the plugin inside the running Obsidian instance — no manual "Reload Plugin" from settings, no Obsidian restart.
- A `.hotreload` file is committed to `test-vault/.obsidian/plugins/obsidian-typeset/` to register the plugin with Hot Reload.
- **The test vault is committed to the repo** (minus `.obsidian/workspace.json` which is gitignored) so any Claude Code session or contributor can open it immediately.

**4. Source Maps in Dev Builds**
- Dev builds (`npm run dev`) include inline source maps.
- This means stack traces and `console.log` output in Obsidian's DevTools point to the original TypeScript file and line number, not compiled JavaScript.
- Production builds (`npm run build`) strip source maps.

**5. Obsidian DevTools Access**
- Document clearly in `CLAUDE.md` and `README.md` how to open Obsidian's developer tools: `Ctrl+Shift+I` (Windows/Linux) or `Cmd+Option+I` (Mac).
- `console.log`, `console.error`, and `console.warn` calls in plugin code are visible in the Console tab during development.
- All dev-only `console.log` calls must be wrapped with a `DEV` flag so they are stripped from production builds:
  ```typescript
  if (DEV) console.log('[Typeset]', message);
  ```
  `DEV` is a boolean constant injected by esbuild: `true` in watch mode, `false` in production builds.

---

#### 3.6.3 NPM Scripts Reference

All common tasks must be runnable with a single `npm run <command>`. No multi-step manual processes.

| Script | What it does | Built? |
|---|---|---|
| `npm run dev` | Runs `scripts/check-vault.mjs`, then esbuild in watch mode | ✅ (does not open the vault — see below) |
| `npm run build` | Production build: typecheck, then minified build | ✅ |
| `npm run typecheck` | Run `tsc --noEmit` — type validation without emitting files | ✅ |
| `npm run lint` | Run ESLint across `src/` | ✅ |
| `npm run lint:fix` | Run ESLint with `--fix` to auto-correct fixable issues | ✅ |
| `npm run format` | Run Prettier across the source tree | ✅ |
| `npm run format:check` | Run Prettier in check mode (no writes) | ✅ |
| `npm run test` | Run the Vitest unit suite once | ✅ |
| `npm run open-vault` | Open the test vault in Obsidian (cross-platform: `open` / `xdg-open` / `start`) | ⬜ Not built |
| `npm run check-vault` | Run `scripts/check-vault.mjs` on its own (today it only runs via `npm run dev`) | ⬜ Not built |
| `npm run release` | Run `scripts/release.mjs` — bump version, build, tag, prep changelog (see below) | ⬜ Not built |
| `npm run release:patch` | Release with patch version bump (0.1.0 → 0.1.1) | ⬜ Not built |
| `npm run release:minor` | Release with minor version bump (0.1.0 → 0.2.0) | ⬜ Not built |
| `npm run release:major` | Release with major version bump (0.1.0 → 1.0.0) | ⬜ Not built |

> ⬜ rows are **specified but unimplemented**. The release scripts are needed before tagging v0.1.0 — there is no GitHub issue covering them yet.

---

#### 3.6.4 The `scripts/dev.mjs` Startup Script ⬜ Not built yet

**Target behaviour.** Today `npm run dev` runs `check-vault` + esbuild watch only; opening the vault is still manual. The intended one-command flow:

```
1. Run scripts/check-vault.mjs
   → Verify test vault exists and symlink is healthy
   → If symlink is broken, recreate it automatically
   → Print ✓ or ✗ with clear fix instructions if unrecoverable

2. Start esbuild in watch mode
   → Inject DEV=true
   → Enable inline source maps
   → Output to dist/ (picked up by symlink)
   → Print timestamped rebuild notifications

3. Open test vault in Obsidian
   → Use OS-appropriate open command
   → Detect Obsidian install location (standard paths per OS)
   → If Obsidian is already open with this vault, skip (don't open a second window)

4. Print the dev loop summary to terminal:
   "Obsidian Typeset — Dev Mode
    Vault:   ./test-vault
    Output:  ./dist → (symlinked)
    Watching for changes...
    Press Ctrl+C to stop."
```

---

#### 3.6.5 The `scripts/release.mjs` Release Script ⬜ Not built yet

**Target behaviour.** Releasing a new version should be a single command with no manual steps. This script does not exist yet and is a prerequisite for tagging v0.1.0.

```
1. Confirm version bump type (patch / minor / major) from CLI arg or prompt
2. Run npm run typecheck — abort if type errors
3. Run npm run lint — abort if lint errors
4. Run npm run build — abort if build fails
5. Bump version in: manifest.json, package.json, versions.json (Obsidian convention)
6. Update CHANGELOG.md with auto-generated entry (date + git log since last tag)
7. Commit: "chore(release): v0.x.x"
8. Create git tag: v0.x.x
9. Print next steps:
   "Release v0.x.x ready.
    Run: git push && git push --tags
    Then: create GitHub Release from tag v0.x.x"
```

The script deliberately stops before pushing — Brandon reviews and pushes manually.

---

#### 3.6.6 CLAUDE.md — Session Continuity File

`CLAUDE.md` in the repo root is a living file that Claude Code maintains across sessions to preserve context between conversations.

**Claude Code must update `CLAUDE.md` at the end of every session** with:
- What was completed this session (issues closed, PRs merged)
- What is currently in progress (current branch, open PR)
- Any blockers or decisions that were deferred
- Any quirks, gotchas, or lessons learned about the codebase

**Format:**
```markdown
# CLAUDE.md — Obsidian Typeset Session Log

## Current State (updated: YYYY-MM-DD)
- Active milestone: M1 — Core PDF Export
- Current branch: feat/issue-11-pdf-exporter
- Last completed issue: #10 — Settings model implemented

## Open Decisions
- [ ] Decide on exact @page injection order when user CSS conflicts with settings panel

## Gotchas
- Obsidian's MarkdownRenderer is async — always await it before passing HTML to the pipeline
- The test vault symlink breaks on Windows if created with `ln -s`; use `scripts/check-vault.mjs` instead

## Session History
### 2026-03-24
- Completed M0 (issues #1–#8)
- Scaffold, test vault, CI all working
- npm run dev opens Obsidian and watch mode starts cleanly
```

---

#### 3.6.7 Iteration Quality Rules

These rules exist to protect the speed and quality of the iteration loop. Claude Code must follow them:

- **Never leave the build broken.** If a session ends with a failing build, the last commit must be reverted or the build fixed before stopping.
- **Never commit to `main` with TypeScript errors.** The CI workflow blocks this, but Claude Code should not try to bypass it.
- **Dev tools are first-class code.** The `scripts/` directory is maintained with the same care as `src/`. Dev tooling that is flaky, slow, or confusing gets fixed, not worked around.
- **Document every non-obvious dev step.** If setting something up required more than one command or a non-obvious decision, it goes in `CLAUDE.md` or `README.md` so it's never figured out twice.
- **Prefer automation over documentation.** If a task is done more than once manually, it becomes an npm script.

---

## 4. MVP Requirements

The MVP is a single, focused release that proves the core value proposition: **beautiful, CSS-controlled PDF export from a single Obsidian note.**

### 4.1 Feature: Export Current Note to PDF

**ID:** MVP-01
**Priority:** P0 (must-have)

**User Story:** As a user, I can trigger a PDF export of the currently open note, and a PDF file is saved to my vault.

**Acceptance Criteria:**
- A "Export to PDF" command appears in Obsidian's command palette.
- A "Export to PDF" button appears in the ribbon (left sidebar icon).
- Triggering either export option generates a `.pdf` file.
- The PDF is saved to the same folder as the source note by default.
- The user is shown a success notification with the output file path.
- Export errors are shown as a user-friendly notification (not a silent failure).

**Technical Notes:**
- Use `app.workspace.getActiveFile()` to get the current note.
- Use Obsidian's `MarkdownRenderer.renderMarkdown()` to render to HTML.
- Use `webContents.printToPDF()` with user's page settings.

---

### 4.2 Feature: CSS Theme Manager

**ID:** MVP-02
**Priority:** P0 (must-have)

**User Story:** As a user, I can select which CSS stylesheet is applied when I export, choosing from built-in themes or my own custom stylesheets.

**Acceptance Criteria:**
- Plugin ships with two built-in themes: `Default` and `D&D Homebrew`. Built-ins are auto-discovered at runtime from `<plugin>/built-in/` — there is no hardcoded list, so dropping a `.css` file into that folder adds a theme.
- User can select the active theme from the plugin settings panel, from the theme chip in the print preview header, or per-note via `typeset-theme` frontmatter (with autocomplete).
- Built-in themes are read-only by default and can be duplicated. The **Edit built-in themes** setting (`editBuiltInThemes`) unlocks them for direct editing.
- Custom stylesheets stored in `<plugin>/themes/` are automatically discovered and appear in the theme selector. (NOT `<vault>/.typeset/` — see Architecture Decisions in `CLAUDE.md`.)
- Active theme name is persisted in plugin settings across restarts.

---

### 4.3 Feature: In-Plugin CSS Editor

**ID:** MVP-03
**Priority:** P0 (must-have)

**User Story:** As a user, I can open a CSS editor inside Obsidian to create and edit my custom stylesheets, with syntax highlighting.

**Acceptance Criteria:**
- A "Open CSS Editor" command opens the editor as an Obsidian `ItemView` pane.
- The editor uses CodeMirror 6 with CSS syntax highlighting.
- **Note-aware opening:** When opened while a note is active, the editor loads that note's per-note theme (from `typeset-theme` frontmatter). Falls back to the global active theme if none is set.
- A dropdown in the editor header lists all available themes (built-ins first, then user stylesheets). Switching the dropdown loads that stylesheet into the editor and updates the active theme.
- A "New Stylesheet" command creates a new `.css` file in `<plugin>/themes/`.
- Changes are saved automatically (debounced, 500ms after last keystroke).
- Attempting to edit a built-in theme shows a read-only notice.
- **Storage:** User stylesheets live in `<plugin>/themes/` (NOT `<vault>/.typeset/`). See Architecture Decisions in CLAUDE.md.

#### 4.3a Feature: CSS Editor Search & Highlighting

**User Story:** As a user, I can type into a search bar in the CSS editor to instantly find and highlight matching selectors and properties across the stylesheet.

**Query Syntax:**
- Terms are matched against both selector text and property names — no explicit selector/property split required.
- **AND:** `+`, `&`, or `and` (all equivalent)
- **OR:** `|` or `or` (all equivalent)
- **Grouping:** `()` for precedence
- Search is case-insensitive.

**Examples:**
```
h1                       → highlight all h1 selector lines
h1 and font-size         → h1 selector lines + font-size property lines inside h1 blocks
(h1 | h2) and color      → h1/h2 selector lines + color property lines in those blocks
(h1 & h2) or font        → blocks containing both h1 AND h2, OR any block with font
```

**Display Behaviour:**
- **Selector matches** → entire selector line(s) highlighted in Colour A.
- **Property matches** → matching property line(s) highlighted in Colour B.
- Non-matching lines remain visible (no hiding).
- Clearing the search removes all highlights.

**Architecture (four clean layers — each independently testable):**
1. **Query Parser** (`css-search-query.ts`) — parses raw string into a typed boolean expression AST.
2. **CSS Block Extractor** — walks the Lezer syntax tree (already built by `lang-css`) to produce `CssBlock[]`: `{ selectorText, selectorLines, declarations: { property, lineRange }[] }`.
3. **Match Evaluator** — evaluates the boolean AST against each `CssBlock`, returns `{ selectorRanges, propRanges }` per match.
4. **CM6 Decoration Layer** — a `StateField<DecorationSet>` that reacts to document changes and query changes, applying `Decoration.mark()` with two CSS classes: `.typeset-search-selector` (Colour A) and `.typeset-search-property` (Colour B).

---

### 4.4 Feature: Block CSS Class Syntax

**ID:** MVP-04
**Priority:** P0 (must-have)

**User Story:** As a user, I can annotate any block in my note with `{.classname}` and that CSS class will be applied to the corresponding element in the PDF output.

**Acceptance Criteria:**
- Parser correctly identifies `{.classname}` tokens on a standalone line following a block.
- Parser supports multiple classes: `{.class-one .class-two}`.
- The token is removed from the rendered output (does not appear in preview or PDF).
- Works for: paragraphs, tables, images, blockquotes, ordered lists, unordered lists, code blocks, horizontal rules.
- Callout type is automatically mapped to class `callout-<type>` (e.g., `[!stat-block]` → `.callout-stat-block`).
- Does not interfere with Obsidian's native `^block-id` syntax.

---

### 4.5 Feature: Split-Pane Print Preview

**ID:** MVP-05
**Priority:** P0 (must-have)

**User Story:** As a user, I can open a live print preview pane that shows me exactly how my note will look when exported to PDF.

**Acceptance Criteria:**
- A "Toggle Print Preview" command opens a new leaf/pane in Obsidian.
- The preview renders the current note with the active CSS theme applied.
- The preview updates automatically when the note is edited (debounced, 800ms).
- The preview uses the same shared document builder as PDF export (`document-builder.ts`), ensuring the HTML and CSS layers are identical. The only difference is pagination: the preview uses `smartBreak()` JS approximation while the PDF uses Chromium's native print engine.
- The preview includes a visual representation of page boundaries (dashed border or shadow showing page edges).
- A "Export PDF" button is visible in the preview pane header for quick access.
- The preview pane can be closed/toggled without affecting the note.
- The preview pane provides zoom controls: Fit Width, Fit Page, and manual zoom (25%–200%).
- **Note-aware:** The preview always shows the theme for the currently active note (per-note `typeset-theme` frontmatter, falling back to the global active theme).

---

### 4.6 Feature: Page Layout Settings

**ID:** MVP-06
**Priority:** P0 (must-have)

**User Story:** As a user, I can configure global page layout settings that are applied to all exports when no CSS overrides them.

**Acceptance Criteria:**
- Settings available in the plugin settings panel:
  - Page size: A4, Letter, Legal, A5, Custom (dropdown — `Custom` reveals width/height fields)
  - Page orientation: Portrait, Landscape (toggle)
  - Margins: Top, Bottom, Left, Right (number fields, unit selector: mm/in/px)
  - Output folder: where exported PDFs are written (blank = alongside the source note)
- Settings are reflected in a generated `@page` rule that is injected alongside the user's CSS.
- User's CSS `@page` rules always take precedence over settings-panel values.
- Settings persist across Obsidian restarts.

---

### 4.7 Feature: Built-In D&D Homebrew Theme

**ID:** MVP-07
**Priority:** P1 (high-value for MVP success criterion)

**User Story:** As a D&D user, I can select the built-in D&D Homebrew theme and immediately get Homebrewery-inspired formatting for my D&D notes.

**Acceptance Criteria:**
- The `dnd-homebrew.css` theme ships with the plugin and is available in the theme selector.
- Theme includes styles for the following CSS classes (usable with `{.classname}` syntax):
  - `.stat-block` — Monster stat block styling (bordered box, parchment background)
  - `.two-column` — Two-column layout section
  - `.read-aloud` — Boxed read-aloud text (italic, shaded)
  - `.spell-block` — Spell description block
  - `.note-box` — Designer note callout
  - `.chapter-header` — Decorative chapter/section heading
  - `.full-width` — Force element to span full page width (break out of columns)
  - `.img-half-right` — Image floats right, occupying ~half the page width; text wraps around left side
  - `.img-half-left` — Image floats left, occupying ~half the page width; text wraps around right side
  - `.img-full-width` — Image spans the full content width, text does not wrap
- `callout-stat-block`, `callout-read-aloud`, etc. receive the same styles as their class equivalents.
- The theme defines `@page` rules appropriate for D&D documents (Letter size, 0.75in margins).

---

### 4.8 Feature: Automatic Page Flow

**ID:** MVP-08
**Priority:** P0 (must-have)

**User Story:** As a user, content in both the print preview and the exported PDF automatically flows correctly across pages — text reflows naturally, blocks are not awkwardly split, and the layout looks intentional rather than accidental.

**Description:** Automatic page flow means the rendering engine handles multi-page documents gracefully without manual intervention. Text fills one page and continues seamlessly onto the next. Block-level elements respect page boundaries intelligently. This works in both the live preview pane (visual page simulation) and the final PDF output.

**Acceptance Criteria:**

*Text Flow:*
- Body text, headings, and list items automatically reflow across pages with no manual line breaks required.
- Widows and orphans are suppressed: no single line of a paragraph is left alone at the top or bottom of a page. Minimum 2 lines together at page boundaries.

*Block-Level Page Break Handling:*
- Tables: rows do not split across pages. If a table does not fit on the remaining page, the whole table moves to the next page. For very long tables (more than ~15 rows), the table is allowed to split at a row boundary, never mid-row.
- Images: images are never cut by a page break. If an image does not fit in the remaining space on a page, it flows to the next page, and the space above is filled with the following text.
- Callouts and stat blocks: elements with `break-inside: avoid` applied (via CSS) are treated as atomic — they never split across pages.
- Code blocks: treated as `break-inside: avoid` by default in the built-in themes.
- Headings: headings are never orphaned at the bottom of a page (no heading as the last line before a page break). Headings always have at least 2 lines of following content on the same page.

*Multi-Column Flow:*
- Content in `.two-column` sections flows correctly column-to-column before flowing to the next page.
- Column balancing is applied at the end of a multi-column section.

*Preview Accuracy:*
- The split-pane print preview shows page breaks at the correct positions, matching where Chromium's print engine will break the PDF.
- Page boundary indicators in the preview (dashed borders) accurately reflect the real page flow — not an approximation.

*CSS Controllability:*
- All default page-flow behaviours are implemented via CSS properties (`break-before`, `break-after`, `break-inside`, `orphans`, `widows`, `page-break-*`).
- Users can override any default behaviour in their custom stylesheet — e.g., `break-inside: auto` on `.stat-block` to allow splitting if desired.
- The built-in `default.css` and `dnd-homebrew.css` themes include sensible page-flow defaults out of the box.

**Technical Notes:**
- Chromium's print engine (`printToPDF`) handles the actual pagination — the plugin's job is to supply correct CSS hints.
- The preview pane uses a fixed-width, fixed-height page simulation container with `overflow: hidden` per page, re-rendered in JavaScript to simulate where breaks occur.
- Page flow CSS defaults to include in all built-in themes:
  ```css
  p { orphans: 2; widows: 2; }
  h1, h2, h3, h4 { break-after: avoid; }
  table { break-inside: avoid; }
  img { break-inside: avoid; break-before: auto; }
  .stat-block, .read-aloud, .spell-block, .note-box { break-inside: avoid; }
  pre, code { break-inside: avoid; }
  ```

---

## 5. Long-Term Feature Backlog

These features are explicitly **out of scope for MVP** but are planned and should be considered in architectural decisions to avoid blocking future work.

### 5.1 Multi-Note / Book Export (v2)

Combine multiple notes into a single PDF document.

**Planned implementation:**
- A "Collection Note" approach: a master note that uses `![[embed]]` syntax to include other notes in order.
- An "Export Folder as Book" command: exports all notes in a selected folder in alphabetical order (with optional custom order via frontmatter `order:` key).
- Chapter breaks automatically inserted between notes.
- Table of contents auto-generated from H1/H2 headings across all included notes.

---

### 5.2 Word (.docx) Export (v2)

Export a note to a Microsoft Word document for handoff to collaborators.

**Planned implementation:**
- Use `docx` npm library (pure JavaScript, no external dependencies).
- CSS class mappings inform Word styles (e.g., `.read-aloud` → "Read Aloud" paragraph style).
- Images are embedded as base64.
- Tables are converted to native Word tables.

---

### 5.3 HTML Export (v2)

Export a note to a clean, standalone HTML file.

**Planned implementation:**
- Self-contained HTML: CSS inlined in `<style>` tags, images base64-encoded.
- Output is a single `.html` file — no external dependencies.
- Suitable for email, web publishing, or offline sharing.

---

### 5.3b Three-Pane Synchronization — Note + Preview + CSS Editor (v2)

**Vision:** The note editor, print preview, and CSS editor are all linked to the same document context. Changing any one of them updates the others automatically.

**Desired behaviour:**
- Opening the CSS editor while a note is active loads that note's theme (per-note `typeset-theme` frontmatter, or global active theme as fallback). *(Targeted in M3 Issue #36)*
- Switching the active note updates the preview pane to show the new note.
- Switching the active note also reloads the CSS editor to show that note's theme.
- Switching the theme in the CSS editor dropdown updates the preview immediately (no export required).
- Editing CSS in the editor triggers a debounced preview refresh so changes are visible live.

**Implementation notes:**
- Use Obsidian's `workspace.on('active-leaf-change')` and `metadataCache.on('changed')` events to detect note switches.
- The CSS editor should expose a `loadTheme(theme: ThemeInfo)` method that the workspace event handler calls.
- The preview should subscribe to a shared "active theme changed" event (or poll `settings.activeTheme`) to rerender.

---

### 5.4 GUI CSS Inspector — Bidirectional Element Editor (v3)

The **killer long-term differentiator** for Obsidian Typeset.

**Vision:** Click on any element in the print preview pane → the Markdown editor scrolls to and highlights the source block → the CSS editor highlights the CSS rule(s) responsible for that element's styling.

**Planned implementation phases:**
1. **Click-to-highlight in preview:** Click an element in the preview, source block is highlighted in the editor pane.
2. **CSS rule identification:** Identify which CSS class(es) are applied to the clicked element and which rules in the active stylesheet govern it.
3. **CSS editor focus:** Scroll the CSS editor to the first matching rule and highlight it.
4. **Inline CSS overrides:** Allow the user to tweak CSS values directly in a floating inspector panel (like browser DevTools), with changes written back to the active stylesheet.

---

### 5.5 Extended Obsidian Plugin Support (v3)

First-class support for popular Obsidian community plugins in PDF output.

**Priority targets:**
- **Fantasy Statblocks** (`obsidian-5e-statblocks`): Render stat block components correctly in PDF output. Currently the plugin renders custom HTML components that may not survive the print pipeline.
- **Dataview**: Ensure Dataview-generated tables and lists are rendered before PDF export is triggered.
- **Excalidraw**: Embed Excalidraw drawings as images in the PDF output.
- **Admonition** plugin callouts.

**Implementation approach:** A plugin compatibility layer that fires a `typeset:pre-render` event, giving other plugins a chance to finalize their rendered output before the PDF pipeline runs.

---

### 5.6 Theme Marketplace & Presets (v3)

**Vision:** A curated library of built-in CSS themes users can browse and apply, plus a mechanism to share/import themes as `.css` files.

**Planned themes:**
- D&D Homebrew (ships with MVP)
- Academic Paper (Chicago/MLA style)
- Clean Modern (minimal, sans-serif)
- Technical Specification
- Letter / Memo

**Import/Export:** Users can export their theme settings (CSS + plugin config) as a `.typeset-theme` bundle and share it with others.

---

### 5.7 Table of Contents Auto-Generation (v2)

Auto-generate a linked table of contents page inserted at the beginning of the exported document.

**Implementation:** Parse H1/H2/H3 headings from note(s), generate a styled ToC section. Depth configurable in settings.

---

### 5.8 Cover Page Support (v2)

A styled first page with title, author, date, and optional cover image.

**Implementation:**
- A special `[!cover]` callout block in the note defines cover page content.
- Or: a YAML frontmatter block with `typeset-cover: true` triggers cover page generation.
- Cover page layout is fully CSS-controlled via `@page :first` rules.

---

### 5.9 Image Handling Controls (v2)

Fine-grained control over image layout in PDFs, modelled after how images appear in professional D&D sourcebooks — where an illustration might dominate half the page while text flows naturally around it, or where a full-bleed artwork spans the entire width of a page.

**Reference:** The target aesthetic is how Wizards of the Coast lays out art in books like the *Player's Handbook* and *Dungeon Master's Guide* — images are compositional elements, not afterthoughts dropped between paragraphs.

**CSS Classes (all applied via `{.classname}` block syntax):**

| Class | Behaviour |
|---|---|
| `{.img-half-right}` | Image floats right, occupies approximately 45–50% of page width. Body text wraps around the left side. Image may span multiple paragraphs vertically. |
| `{.img-half-left}` | Mirror of above — image floats left, text wraps right. |
| `{.img-full-width}` | Image spans the full content width. Text does not wrap; content resumes below. Useful for chapter banners or wide landscape art. |
| `{.img-full-page}` | Image occupies an entire page. A page break is forced before and after the image. Useful for full-page splash artwork. |
| `{.img-quarter-right}` | Smaller float — approximately 25–30% width. Useful for portrait-style character art or small icons. |
| `{.img-no-break}` | Prevents an image from being cut by a page break. The image moves to the next page if it doesn't fit. Can be combined with other classes. |
| `{.img-caption}` | Applied to a paragraph immediately following an image; renders as a styled caption (smaller font, centred or italicised). |

**Behaviour Requirements:**
- Floating images (`img-half-right`, `img-half-left`, `img-quarter-right`) use CSS `float` with appropriate `shape-outside` support where Chromium allows, so text follows the natural rectangle of the image.
- Text that wraps around a floated image must clear the float before the next heading, stat block, or section separator — no text should overlap a new major section because of an uncleared float.
- Captions are auto-generated from image alt text when the `{.img-caption}` class is used on a following paragraph, or can be written manually.
- All image layout classes work within multi-column layouts (`.two-column`) as well as single-column body text.
- In the print preview, floating images render with the same wrap behaviour as the final PDF.

**Implementation notes:**
- All behaviour is CSS-driven — the plugin injects classes, Chromium handles rendering.
- The built-in `dnd-homebrew.css` theme ships with full definitions for all image classes listed above.
- Users can override or extend image class styles in their custom stylesheets.
- `{.img-full-page}` requires a CSS `page-break-before: always; page-break-after: always;` approach combined with `width: 100%; height: 100%; object-fit: contain` or `cover` (configurable).

---

### 5.10 Plugin Settings Sync (v3)

Export and import the complete plugin configuration (active theme, page settings, custom CSS files) as a single JSON bundle.

Use case: sync settings between multiple vaults, or share a "document style package" with a team.

---

### 5.11 Google Docs Export (v3)

Export a note directly to a Google Docs document, enabling real-time collaboration and editing in Google Workspace.

**Vision:** A user finishes drafting in Obsidian and publishes directly to Google Docs with a single command — no copy-paste, no formatting loss.

**Planned implementation:**
- Authenticate with Google via OAuth 2.0 (stored securely in Obsidian settings).
- Use the Google Docs REST API to create a new document or update an existing one.
- Markdown structure maps to native Google Docs elements: headings → Heading 1/2/3 styles, bold/italic → character styles, tables → native Docs tables, images → inline images.
- CSS class mappings inform named paragraph styles in Google Docs where possible (e.g., `.read-aloud` → "Read Aloud" custom style).
- A "Publish to Google Docs" command in the command palette opens a dialog to: create a new doc (with configurable title and destination folder), or update a previously linked doc (stored in note frontmatter as `typeset-gdoc-id`).
- Two-way consideration: the architecture should not preclude future import-from-Google-Docs, but that is not in scope for this feature.

**Constraints and considerations:**
- Requires internet access and a Google account — clearly documented as an optional cloud feature.
- OAuth token storage must follow Obsidian's secure storage patterns.
- Rate-limit and API error handling must be robust with clear user-facing messages.
- Complex CSS-driven layouts (multi-column, D&D parchment styling) cannot map to Google Docs — the export is semantic/structural only. Users should be informed of this limitation.

---

## 6. Development Roadmap

> **Issue numbers and titles below mirror GitHub** (last reconciled **2026-12-09**). GitHub is the source of truth for issue detail — these tables exist to show milestone shape and status, not to duplicate issue bodies. When they disagree, GitHub wins and this section gets corrected.
>
> **Status at a glance:** M0–M4 complete · **M5 active** (1 of 7 closed) · M6 queued (0 of 17) · v0.2 and beyond not yet scoped into issues.
>
> **Note on numbering:** GitHub milestone *numbers* (used in API URLs) do not match the `M<n>` labels. `M0`–`M5` are GitHub milestones 1–6, `Roadmap & Future Features` is 7, and `M6: Audit Fixes & Release Readiness` is 8.

### Milestone 0: Project Scaffold — ✅ Complete

**Goal:** An empty-but-correct Obsidian plugin project exists on GitHub, with all tooling configured and the test vault ready.

| Issue # | Title |
|---|---|
| #1 | Initialize repo file structure from scratch |
| #2 | Configure TypeScript (tsconfig.json) |
| #3 | Configure esbuild (esbuild.config.mjs) with watch mode |
| #4 | Configure ESLint + Prettier |
| #5 | Create package.json with all npm scripts |
| #6 | Create Obsidian plugin manifest (manifest.json) |
| #7 | Create minimal main.ts that loads and unloads cleanly |
| #8 | Create test-vault/ with symlink to built plugin |
| #9 | Create 4 test notes in test vault |
| #10 | Write npm run dev script (check-vault + esbuild watch) |
| #11 | Write npm run build (production, minified) |
| #12 | Set up GitHub Actions CI (typecheck + lint on PR) |
| #13 | Add CLAUDE.md with session protocol |
| #14 | Verify full dev loop: save file → plugin reloads in Obsidian |

> **Carried debt:** CI is currently failing (#79) and the release tooling specified in §3.6.5 was never built.

---

### Milestone 1: Core PDF Export — ✅ Complete

**Goal:** The plugin can export a basic Obsidian note to a PDF file using the Electron print engine with default settings.

| Issue # | Title |
|---|---|
| #15 | Create types.ts with core TypeScript interfaces |
| #16 | Create settings.ts with plugin settings and Settings Tab UI |
| #17 | Implement page size, orientation, and margin controls in settings |
| #18 | Create pdf-exporter.ts shell with platform detection |
| #19 | Implement Markdown to HTML render using MarkdownRenderer API |
| #20 | Implement Electron printToPDF with page layout options |
| #21 | Add Export to PDF command and ribbon button |
| #22 | Add success and error notices with console logging |
| #23 | Test: export basic markdown note and verify PDF output |

> **Carried debt:** #80, #81, #85, #91 in M6 all land on this pipeline.

---

### Milestone 2: Block Class Parser & CSS Injection — ✅ Complete

**Goal:** `{.classname}` syntax works end-to-end: parsed from note, class applied to DOM element, user CSS is injected, classes take effect in PDF output.

| Issue # | Title |
|---|---|
| #24 | Create block-class-parser.ts — parse {.classname} syntax |
| #25 | Write unit tests for block class parser (Vitest) |
| #26 | Implement callout-type to CSS class auto-mapping |
| #27 | Create css-manager.ts — discover and load stylesheets |
| #28 | Create default.css built-in theme |
| #29 | Implement CSS injection into PDF export pipeline |
| #30 | Allow CSS theme to carry page layout overrides |
| #31 | Test: apply block classes to D&D note and verify PDF output |
| #67 | Per-note theme selection via YAML frontmatter with autocomplete |

> **Carried debt:** #88 (class annotations are parsed inside fenced code blocks).

---

### Milestone 3: In-Plugin CSS Editor — ✅ Complete

**Goal:** User can create, select, and edit CSS stylesheets from inside Obsidian with syntax highlighting.

| Issue # | Title |
|---|---|
| #32 | Set up CodeMirror 6 using Obsidian's bundled CM6 instance |
| #33 | Create css-editor-view.ts — Obsidian View hosting CM6 editor |
| #34 | Implement auto-save on edit (debounced) |
| #35 | Implement New Stylesheet command |
| #36 | Implement theme selector dropdown (lists discovered stylesheets) |
| #37 | Test: create, edit, save, and apply a custom stylesheet |
| #38 | Add CSS syntax highlighting via CM6 lang-css extension |
| #71 | CSS Editor: search & highlight bar (selector + property, boolean logic) |

> **Carried debt:** #92 (no undo/redo history), #82 (baseline rules outrank theme rules).

---

### Milestone 4: Split-Pane Print Preview — ✅ Complete

**Goal:** A live print preview pane shows a real-time WYSIWYG preview of the PDF output, sharing one rendering pipeline with export.

| Issue # | Title |
|---|---|
| #39 | Create preview-view.ts — Obsidian View for print preview |
| #40 | Render active note as paginated HTML in preview pane |
| #41 | Implement lock preview to note toggle |
| #42 | Add page boundary visualization in preview |
| #43 | Implement live preview update when note or theme changes |
| #44 | Add Export PDF button inside preview pane |
| #45 | Test: open preview, edit note, verify live update and export |
| #68 | Add theme picker UI to the preview pane toolbar |
| #72 | Polish: align preview element spacing with PDF output |
| #73 | Ensure preview pane matches PDF output with default theme |
| #74 | Phase A: Extract shared document builder |
| #75 | Phase B: Isolated PDF rendering in BrowserWindow |
| #76 | Phase C: CSS @layer for cascade control |
| #77 | Polish: Preview/PDF visual fine-tuning |

> #74–#77 are the unified rendering pipeline described in §3.2 and in the Architecture Decisions section of `CLAUDE.md`.
>
> **Carried debt:** #86, #89, #90, #93 in M6 are all preview-accuracy bugs.

---

### Milestone 5: D&D Homebrew Theme & MVP Polish — 🔨 **ACTIVE**

**Goal:** The MVP success criterion (§1.4) is achieved. A D&D document can be authored in Obsidian and exported as a beautiful PDF.

| Issue # | Title | Status |
|---|---|---|
| #46 | Create dnd-homebrew.css with two-column layout | ✅ Done |
| #47 | Style stat block callout type | 🔨 **In Progress** — code landed in `3f570f7`, awaiting Brandon's test |
| #48 | Style read-aloud boxed text callout type | Open (P1) |
| #49 | Style spell description table | Open (P1) |
| #50 | Add decorative page border and drop cap support | Open (P2) |
| #51 | End-to-end test: export full D&D document with D&D theme | Open (**P0** — this is the MVP gate) |
| #52 | MVP polish pass: review error messages, edge cases, and UX | Open (P1) |

**Milestone 5 complete when:** `#51` passes — a full D&D document exports to a PDF Brandon would hand to players.

> **Scope note:** README authoring and the v0.1.0 release tag were originally listed in this milestone. They now live in M6 (#87) and in the unbuilt release tooling (§3.6.5).

---

### Milestone 6: Audit Fixes & Release Readiness — 🔜 Queued

**Goal:** Close the findings from the code audit so the plugin is safe to publish: no data loss on export, themes that actually ship with the installed plugin, green CI, and a preview that reflects what the user typed.

| Issue # | Title | Area |
|---|---|---|
| #79 | fix(scaffold): pin obsidian dependency and get CI passing | scaffold |
| #80 | fix(pdf-engine): only export markdown notes and never overwrite other files | pdf-engine |
| #81 | fix(pdf-engine): save PDF next to the note when no output folder is set | pdf-engine |
| #82 | fix(css-editor): move baseline rules into a base layer so themes can override them | css-editor |
| #83 | fix(scaffold): bundle built-in themes into main.js so installed users have themes | scaffold |
| #84 | fix(pdf-engine): decide what the obsidian CSS layer contains and refresh it on css-change | pdf-engine |
| #85 | fix(pdf-engine): use CSS page size for printToPDF so custom sizes work | pdf-engine |
| #86 | fix(preview): render from the editor buffer so live preview is not stale | preview |
| #87 | fix(scaffold): rename plugin id, raise minAppVersion, add versions.json and README | scaffold |
| #88 | fix(parser): ignore class annotations inside code blocks | parser |
| #89 | fix(preview): correct first-page break position and remove blank pages | preview |
| #90 | fix(preview): guard against overlapping renders and re-render on frontmatter change | preview |
| #91 | fix(pdf-engine): report export failures instead of showing success | pdf-engine |
| #92 | feat(css-editor): add undo and redo history and a standard keymap | css-editor |
| #93 | fix(preview): detect columns from computed style and re-fit zoom on resize | preview |
| #94 | refactor(ui): replace inline styles and raw headings with CSS classes and setHeading | ui |
| #95 | fix(settings): convert margin values when the unit changes and handle incomplete custom size | settings |

**Release blockers within M6:** #79 (CI red), #80 (can overwrite non-PDF files), #83 (installed users get no themes), #87 (plugin id / `minAppVersion` / `versions.json` / README), #91 (failures reported as success).

**Milestone 6 complete when:** CI is green, a clean install of the plugin from a release artifact can export a themed PDF without touching the repo, and no export path can destroy a user's file.

---

### Milestone 7: v0.2 — Book Export & Cover Pages (Future)

Multi-note export (§5.1), ToC generation (§5.7), cover page support (§5.8). Detailed issues to be created when Milestone 6 closes.

### Milestone 8: v0.3 — Additional Export Formats (Future)

Word `.docx` (§5.2), HTML (§5.3), and Google Docs (§5.11) export. Detailed issues to be created when Milestone 7 closes.

### Milestone 9: v1.0 — GUI Inspector & Plugin Compatibility (Future)

The bidirectional CSS inspector (§5.4), Fantasy Statblocks support, extended plugin compatibility layer (§5.5). Detailed issues to be created when Milestone 8 closes.

---

### Ongoing: Roadmap & Future Features (not milestone-blocking)

The GitHub milestone `Roadmap & Future Features` is a parking lot for captured ideas. Nothing here blocks a milestone; items get promoted into a real milestone when they're scheduled.

| Issue # | Title |
|---|---|
| #53 | Add PDF versioning for repeated exports of the same note |
| #54 | Compatibility: inline list item attributes (`{ .class}` after list item text) |
| #56 | Compatibility: fenced div syntax (`::: classname ... :::`) for block wrapping |
| #58 | Compatibility: Custom Classes backtick syntax (`` `.classname` `` before block) |
| #62 | Compatibility: inline cell-level attributes for tables |
| #63 | Compatibility: ul/ol list container attributes (line after last list item) |
| #64 | Compatibility: ID attribute injection (`{ id=value }` syntax) |
| #65 | Compatibility: data-* attribute injection (`{ data-key=value }` syntax) |
| #66 | Compatibility: inline heading attributes (`## Heading { .class}` syntax) |
| #69 | Three-pane sync: note editor ↔ print preview ↔ CSS editor (§5.3b) |
| #70 | File watching: reload CSS editor when stylesheet is edited externally |

---

## 7. GitHub Project Structure

### 7.1 Repository

**Name:** `obsidian-typeset`
**Visibility:** Public (open-source, MIT license)
**Primary language:** TypeScript

### 7.2 GitHub Projects Board

**Board name:** Obsidian Typeset Development
**View type:** Board (Kanban)

**Columns:**
- `📋 Backlog` — Issues not yet in an active milestone
- `🎯 Active Milestone` — Issues in the current milestone, not started
- `🔨 In Progress` — Currently being worked on
- `👀 In Review` — Code written, awaiting Brandon's review/approval
- `✅ Done` — Closed issues

### 7.3 Labels

| Label | Color | Usage |
|---|---|---|
| `p0-critical` | Red | Must have for MVP |
| `p1-important` | Orange | High value, important for milestone |
| `p2-nice-to-have` | Yellow | Improvement, not blocking |
| `bug` | Red | Something broken |
| `feat` | Blue | New feature |
| `refactor` | Purple | Code improvement, no behaviour change |
| `docs` | Green | Documentation |
| `test` | Teal | Testing-related |
| `blocked` | Grey | Waiting on something |

### 7.4 Milestones

GitHub Milestones, as they actually exist on the repo:

| GitHub milestone | Roadmap section | State |
|---|---|---|
| `M0: Project Scaffold` | Milestone 0 | ✅ Complete |
| `M1: Core PDF Export` | Milestone 1 | ✅ Complete |
| `M2: Block Class Parser & CSS Injection` | Milestone 2 | ✅ Complete |
| `M3: In-Plugin CSS Editor` | Milestone 3 | ✅ Complete |
| `M4: Split-Pane Print Preview` | Milestone 4 | ✅ Complete |
| `M5: D&D Homebrew Theme & MVP Polish` | Milestone 5 | 🔨 **Active** |
| `M6: Audit Fixes & Release Readiness` | Milestone 6 | 🔜 Queued |
| `Roadmap & Future Features` | §6 "Ongoing" | Parking lot — never blocking |

Milestones for v0.2 (Milestone 7), v0.3 (Milestone 8), and v1.0 (Milestone 9) are **not created on GitHub yet**. Create each one when the preceding milestone closes, and keep the `M<n>:` prefix so the label and the roadmap section stay aligned.

---

## 8. Definition of Done

A feature or issue is **Done** only when ALL of the following are true:

- [ ] Code is written and compiles without TypeScript errors.
- [ ] ESLint passes with no errors (warnings are acceptable).
- [ ] The feature has been manually tested in `test-vault/` and works as described in the acceptance criteria.
- [ ] No existing working features have been broken (regression check).
- [ ] Relevant code has inline comments for non-obvious logic.
- [ ] The PR has been reviewed and approved by Brandon.
- [ ] The commit follows the Conventional Commits format.
- [ ] The GitHub Issue is closed and moved to "Done" on the Projects board.

---

## 9. Glossary

| Term | Definition |
|---|---|
| **Active theme** | The CSS stylesheet currently selected by the user to be applied at export |
| **Block class syntax** | The `{.classname}` marker placed after a Markdown block to apply a CSS class |
| **Callout class mapping** | The automatic mapping of Obsidian callout type (e.g., `[!stat-block]`) to CSS class (`callout-stat-block`) |
| **Collection note** | (Future) A note that embeds other notes via `![[embed]]` syntax, used for multi-note export |
| **Export pipeline** | The sequence of steps: render → parse → inject CSS → print to PDF → save |
| **Print preview** | The split-pane Obsidian view showing a WYSIWYG preview of the PDF output |
| **Theme folder** | `<plugin>/themes/` — where Typeset stores user CSS stylesheets. Built-in themes live in `<plugin>/built-in/`. An earlier `<vault>/.typeset/` location was abandoned; see Architecture Decisions in `CLAUDE.md` |
| **`@page` rule** | CSS at-rule that controls page size, margins, and headers/footers in print output |
| **Homebrewery** | theHomebrewery.naturalcrit.com — a web tool for creating D&D documents; primary visual reference for the D&D theme |
| **WYSIWYG** | What You See Is What You Get — the preview accurately reflects the PDF output |
