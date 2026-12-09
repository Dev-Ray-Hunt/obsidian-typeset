// preview-view.ts — Split-pane print preview Obsidian View
// M4 rework: iframe + srcdoc with live updates (Issues #39, #40, #42, #43)

import { Component, ItemView, MarkdownRenderer, MarkdownView, Notice, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import { VIEW_TYPE_CSS_EDITOR } from "./css-editor-view";
import { ThemePickerModal } from "./theme-picker-modal";
import { applyCalloutClasses, parseBlockClasses } from "./block-class-parser";
import { buildPagedDocument, captureObsidianCss, mergeLayout, resolveThemes } from "./document-builder";
import type TypesetPlugin from "./main";
import pagedJsScript from "pagedjs-source";

export const VIEW_TYPE_PREVIEW = "typeset-preview";

export class TypesetPreviewView extends ItemView {
	private plugin: TypesetPlugin;
	private currentFile: TFile | null = null;
	private lockedFile: TFile | null = null;
	private lockButtonEl: HTMLElement | null = null;
	private exportButtonEl: HTMLElement | null = null;
	private infoBarEl: HTMLElement | null = null;
	private currentThemeName = "";
	private iframeEl: HTMLIFrameElement | null = null;
	private debounceTimer: number | null = null;

	// ── Render cache ──────────────────────────────────────────────────────────
	// Themes and CSS are re-loaded from disk only when the active theme changes,
	// not on every keystroke. This eliminates the main source of render lag.
	private cachedCss = "";
	private cachedCssKey = ""; // "<defaultTheme>|<assignedTheme>" — cache key

	constructor(leaf: WorkspaceLeaf, plugin: TypesetPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string { return VIEW_TYPE_PREVIEW; }
	getDisplayText(): string { return "Print Preview"; }
	getIcon(): string { return "lucide-layout-template"; }

	async onOpen(): Promise<void> {
		const { contentEl } = this;
		contentEl.addClass("typeset-preview-view");

		// ── Lock toggle button in pane header ─────────────────────────────────
		this.lockButtonEl = this.addAction(
			"lucide-lock-open",
			"Lock preview to this note",
			() => this.toggleLock(),
		);

		// ── CSS editor button in pane header ──────────────────────────────────
		this.addAction(
			"lucide-palette",
			"Open CSS editor",
			() => void this.openCssEditor(),
		);

		// ── Export PDF button in pane header ──────────────────────────────────
		this.exportButtonEl = this.addAction(
			"lucide-download",
			"Export PDF",
			() => void this.exportPdf(),
		);

		// ── Info bar — note name + theme name ────────────────────────────────────
		this.infoBarEl = contentEl.createDiv({ cls: "typeset-preview-info-bar" });
		this.infoBarEl.style.cssText =
			"display:flex;align-items:center;gap:12px;padding:4px 12px;" +
			"font-size:11px;color:var(--text-muted);border-bottom:1px solid var(--background-modifier-border);" +
			"background:var(--background-secondary);flex-shrink:0;";

		// Use flex on contentEl so info bar + iframe stack correctly.
		contentEl.style.cssText = "display:flex;flex-direction:column;height:100%;overflow:hidden;padding:0;";

		// The iframe fills remaining height and handles its own scrolling.
		this.iframeEl = contentEl.createEl("iframe", {
			attr: { frameborder: "0" },
		});
		this.iframeEl.style.cssText = "width:100%;flex:1;min-height:0;border:none;display:block;";

		// ── Live update: active note changes ───────────────────────────────────
		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				if (this.lockedFile) return; // locked — ignore navigation
				const file = this.app.workspace.getActiveFile();
				// Only react to markdown files — ignore PDFs, images, etc.
				if (file instanceof TFile && file.extension === "md" && file !== this.currentFile) {
					void this.render(file);
				}
			}),
		);

		// ── Live update: in-editor typing (debounced 300ms) ──────────────────────
		// vault.on("modify") only fires when Obsidian flushes to disk (~1–3s delay).
		// editor-change fires on every keystroke, giving true live preview.
		this.registerEvent(
			this.app.workspace.on("editor-change", () => {
				// When locked, only update if the locked file is being edited.
				const watchFile = this.lockedFile ?? this.currentFile;
				const file = this.app.workspace.getActiveFile();
				if (!(file instanceof TFile) || file !== watchFile) return;
				if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
				this.debounceTimer = window.setTimeout(() => {
					this.debounceTimer = null;
					void this.render(file);
				}, 300);
			}),
		);



		// Initial render.
		// getActiveFile() returns null when the preview pane itself is the active
		// leaf (which it is immediately after opening). Fall back to finding any
		// open MarkdownView in the workspace.
		const activeFile = this.findMarkdownFile();
		if (activeFile instanceof TFile && activeFile.extension === "md") {
			await this.render(activeFile);
		} else {
			this.showPlaceholder();
		}
	}

	async onClose(): Promise<void> {
		if (this.debounceTimer !== null) {
			window.clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
		this.iframeEl = null;
		this.infoBarEl = null;
		this.currentFile = null;
		this.lockedFile = null;
		this.lockButtonEl = null;
		this.exportButtonEl = null;
		this.contentEl.empty();
	}

	// ── Public API ────────────────────────────────────────────────────────────

	/** Force a full re-render (e.g. after settings change). */
	refresh(): void {
		const file = this.lockedFile ?? this.currentFile;
		if (!file) return;
		this.cachedCssKey = ""; // invalidate CSS cache
		void this.render(file);
	}

	/**
	 * Renders the given file through the full pipeline and updates the iframe.
	 * Called by onOpen() and by the live-update event listeners.
	 *
	 * Paged.js handles all pagination inside the iframe — it reads @page CSS
	 * rules, chunks the continuous content flow into page-sized divs, and
	 * respects break-inside/break-after hints for callouts, tables, etc.
	 */
	async render(file: TFile): Promise<void> {
		if (!this.iframeEl) return;
		this.currentFile = file;

		// ── Step 1: Read markdown (from Obsidian's in-memory cache) ──────────────
		const markdown = await this.app.vault.cachedRead(file);

		// ── Step 2: Resolve themes and effective layout ───────────────────────
		const themes = await this.plugin.cssManager.getAvailableThemes();
		if (themes.length === 0) {
			console.error("[Typeset] render(): no themes found — check built-in/ folder in plugin directory");
			this.showPlaceholder("No themes found — check built-in/ folder");
			return;
		}

		const { defaultTheme, assignedTheme } = await resolveThemes(
			this.app, file, this.plugin.settings, this.plugin.cssManager,
		);

		// Update the info bar now that we have the file and theme names.
		const displayTheme = assignedTheme ?? defaultTheme;
		this.currentThemeName = displayTheme.name;
		this.updateInfoBar(file, this.currentThemeName);

		const effectiveLayout = mergeLayout(
			this.plugin.settings.defaultLayout,
			defaultTheme.layoutOverrides,
			assignedTheme?.layoutOverrides,
		);

		// ── Step 3: Build CSS string (cached) ────────────────────────────────
		const cssKey = `${defaultTheme.filename}|${assignedTheme?.filename ?? ""}`;
		if (cssKey !== this.cachedCssKey) {
			const baseCss = await this.plugin.cssManager.loadThemeCss(defaultTheme);
			let themeCss = baseCss;
			if (assignedTheme) {
				themeCss += "\n" + await this.plugin.cssManager.loadThemeCss(assignedTheme);
			}
			this.cachedCss = themeCss;
			this.cachedCssKey = cssKey;
		}
		const themeCss = this.cachedCss;

		// ── Step 4: Render markdown → HTML ───────────────────────────────────
		// MarkdownRenderer requires the container to be in the live document tree
		// for async renderers (callouts, embeds, etc.) to fully paint.
		const tempContainer = document.body.createDiv({ cls: "typeset-temp-render" });
		tempContainer.style.cssText =
			"position:absolute;left:-9999px;top:0;" +
			"width:800px;visibility:hidden;pointer-events:none;";

		const component = new Component();
		component.load();
		await MarkdownRenderer.render(this.app, markdown, tempContainer, file.path, component);

		await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
		await new Promise<void>(resolve => setTimeout(resolve, 50));

		const renderedHtml = parseBlockClasses(applyCalloutClasses(tempContainer.innerHTML));
		component.unload();
		tempContainer.remove();

		// ── Step 5: Build document with Paged.js and set srcdoc ──────────────
		const iframe = this.iframeEl;

		// Save scroll position before re-rendering so we can restore it.
		const prevScroll = iframe.contentDocument?.documentElement?.scrollTop
			?? iframe.contentDocument?.body?.scrollTop ?? 0;

		iframe.onload = () => {
			const doc = iframe.contentDocument;
			if (!doc) return;

			// Paged.js pagination is async — poll for completion via the
			// class we set in window.PagedConfig.after callback.
			const waitForPaged = () => {
				if (doc.documentElement.classList.contains("pagedjs-ready")) {
						// ── Pagination complete — apply zoom-to-fit ──────────────
					const pagesEl = doc.querySelector(".pagedjs_pages") as HTMLElement | null;
					const firstPage = doc.querySelector(".pagedjs_page") as HTMLElement | null;
					if (pagesEl && firstPage) {
						const pageWidth = firstPage.getBoundingClientRect().width;
						const available = doc.documentElement.clientWidth - 64;
						const scale = Math.min(1, available / pageWidth);
						pagesEl.style.zoom = String(scale);
					}

					// Restore scroll position after re-render.
					if (prevScroll > 0) {
						doc.documentElement.scrollTop = prevScroll;
					}
				} else {
					requestAnimationFrame(waitForPaged);
				}
			};
			requestAnimationFrame(waitForPaged);
		};

		iframe.srcdoc = buildPagedDocument({
			layout: effectiveLayout,
			obsidianCss: captureObsidianCss(),
			themeCss,
			bodyHtml: renderedHtml,
			pagedJsScript,
			isPreview: true,
		});
	}

	// ── Private helpers ───────────────────────────────────────────────────────

	private updateInfoBar(file: TFile, themeName: string): void {
		if (!this.infoBarEl) return;
		this.infoBarEl.empty();

		const chipCss =
			"display:flex;align-items:center;gap:4px;cursor:pointer;" +
			"padding:2px 6px;border-radius:4px;transition:background 0.1s;" +
			"color:var(--text-muted);";

		// Note chip — click opens the note in the editor
		const noteChip = this.infoBarEl.createSpan();
		noteChip.style.cssText = chipCss;
		noteChip.setAttribute("aria-label", "Open note in editor");
		const noteIcon = noteChip.createSpan();
		setIcon(noteIcon, this.lockedFile ? "lucide-lock" : "lucide-file-text");
		noteIcon.style.cssText = "display:flex;align-items:center;width:12px;height:12px;";
		noteChip.createSpan({ text: file.basename });
		noteChip.addEventListener("mouseenter", () => noteChip.style.background = "var(--background-modifier-hover)");
		noteChip.addEventListener("mouseleave", () => noteChip.style.background = "");
		noteChip.addEventListener("click", () => void this.openNoteInEditor(file));

		// Separator
		this.infoBarEl.createSpan({ text: "·", attr: { style: "opacity:0.4;" } });

		// Theme chip — click opens the theme picker modal
		const themeChip = this.infoBarEl.createSpan();
		themeChip.style.cssText = chipCss;
		themeChip.setAttribute("aria-label", "Change theme");
		const themeIcon = themeChip.createSpan();
		setIcon(themeIcon, "lucide-palette");
		themeIcon.style.cssText = "display:flex;align-items:center;width:12px;height:12px;";
		themeChip.createSpan({ text: themeName });
		themeChip.addEventListener("mouseenter", () => themeChip.style.background = "var(--background-modifier-hover)");
		themeChip.addEventListener("mouseleave", () => themeChip.style.background = "");
		themeChip.addEventListener("click", () => this.openThemePicker());
	}

	private async exportPdf(): Promise<void> {
		const file = this.lockedFile ?? this.currentFile;
		if (!file || !this.exportButtonEl) return;

		// Show loading state.
		const btn = this.exportButtonEl;
		setIcon(btn, "lucide-loader-2");
		btn.addClass("is-loading");
		btn.setAttribute("aria-disabled", "true");

		try {
			const { PdfExporter } = await import("./pdf-exporter");
			const exporter = new PdfExporter(this.app, this.plugin.settings);
			await exporter.export(file);

			// Brief "saved" feedback.
			setIcon(btn, "lucide-check");
			setTimeout(() => {
				setIcon(btn, "lucide-download");
				btn.removeClass("is-loading");
				btn.removeAttribute("aria-disabled");
			}, 1500);
		} catch (err) {
			console.error("[Typeset] Export failed:", err);
			new Notice(`Typeset: export failed — ${(err as Error).message}`);
			setIcon(btn, "lucide-download");
			btn.removeClass("is-loading");
			btn.removeAttribute("aria-disabled");
		}
	}

	private openThemePicker(): void {
		const file = this.lockedFile ?? this.currentFile;
		if (!file) return;
		const modal = new ThemePickerModal(this.app, file);
		// After the modal closes, processFrontMatter has updated the file.
		// In locked mode the editor-change event won't fire (the locked file
		// may not be the active editor), so force a re-render.
		const origClose = modal.onClose.bind(modal);
		modal.onClose = () => {
			origClose();
			this.cachedCssKey = ""; // invalidate CSS cache
			void this.render(file);
		};
		modal.open();
	}

	private async openNoteInEditor(file: TFile): Promise<void> {
		// Reveal the file if already open in a leaf, otherwise open to the LEFT.
		const leaves = this.app.workspace.getLeavesOfType("markdown");
		const existing = leaves.find(l => (l.view as MarkdownView).file === file);
		if (existing) {
			this.app.workspace.revealLeaf(existing);
			return;
		}
		// createLeafBySplit(leaf, direction, before=true) inserts to the LEFT.
		const leaf = (this.app.workspace as any).createLeafBySplit(this.leaf, "vertical", true);
		await leaf.openFile(file);
		this.app.workspace.revealLeaf(leaf);
	}

	private async openCssEditor(): Promise<void> {
		// Reveal if already open.
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_CSS_EDITOR);
		if (existing.length > 0) {
			this.app.workspace.revealLeaf(existing[0]);
			return;
		}
		// Open in a horizontal split BELOW this preview pane.
		const leaf = (this.app.workspace as any).createLeafBySplit(this.leaf, "horizontal", false);
		await leaf.setViewState({ type: VIEW_TYPE_CSS_EDITOR, active: true });
		this.app.workspace.revealLeaf(leaf);
	}

	private toggleLock(): void {
		if (this.lockedFile) {
			// Unlock — resume following active note
			this.lockedFile = null;
			if (this.lockButtonEl) {
				setIcon(this.lockButtonEl, "lucide-lock-open");
				this.lockButtonEl.setAttribute("aria-label", "Lock preview to this note");
				this.lockButtonEl.removeClass("typeset-lock-active");
			}
			const file = this.findMarkdownFile();
			if (file) void this.render(file); // render() will refresh the info bar
		} else {
			// Lock to the note currently shown
			if (!this.currentFile) return;
			this.lockedFile = this.currentFile;
			if (this.lockButtonEl) {
				setIcon(this.lockButtonEl, "lucide-lock");
				this.lockButtonEl.setAttribute("aria-label", `Locked to: ${this.lockedFile.basename} — click to unlock`);
				this.lockButtonEl.addClass("typeset-lock-active");
			}
			// Refresh info bar immediately so the lock icon updates without a re-render.
			if (this.currentFile) {
				this.updateInfoBar(this.currentFile, this.currentThemeName);
			}
		}
	}

	/**
	 * Returns the active file if one is available, otherwise finds the most
	 * recently active MarkdownView in the workspace. Needed because when the
	 * preview pane opens as the active leaf, getActiveFile() returns null.
	 */
	private findMarkdownFile(): TFile | null {
		const direct = this.app.workspace.getActiveFile();
		if (direct?.extension === "md") return direct;
		// Preview is the active leaf — find any open markdown view.
		const mdView = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (mdView?.file?.extension === "md") return mdView.file;
		// Last resort: iterate all leaves for any open markdown file.
		let found: TFile | null = null;
		this.app.workspace.iterateAllLeaves(leaf => {
			if (!found && leaf.view instanceof MarkdownView && leaf.view.file?.extension === "md") {
				found = leaf.view.file;
			}
		});
		return found;
	}

	private showPlaceholder(message = "Open a note to preview"): void {
		if (!this.iframeEl) return;
		this.iframeEl.srcdoc =
			`<!DOCTYPE html><html><body style="font-family:sans-serif;` +
			`color:#666;padding:48px;background:#f5f5f5;">${message}</body></html>`;
	}
}

