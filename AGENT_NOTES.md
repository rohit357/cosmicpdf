# Project

CosmicPDF (`cosmic-pdf`) — fully client-side PDF editor. Next.js 16.2.3 (webpack mode, NOT turbopack), React 19, fabric.js 7, pdfjs-dist 4, pdf-lib, zustand, Tailwind 4. No server processing; all PDF work in browser.

Note: `node_modules/next/dist/docs/` is the authoritative Next.js reference per AGENTS.md (version differs from common training data).

# Architecture

- `src/app/page.tsx` — landing page, file upload → `/editor`
- `src/app/editor/page.tsx` — editor shell; dynamic-imports all editor components (SSR off)
- `src/app/tools/*` — standalone tool pages (merge, split, compress, rotate, watermark, img-to-pdf, pdf-to-img)
- `src/components/editor/` — Canvas (fabric.js host + draw/place/erase handlers), Toolbar, Sidebar, PageStrip, PropertiesPanel, FileToolsPanel
- `src/lib/pdf/renderer.ts` — pdfjs raster (scale 2, exported as `DEFAULT_RENDER_SCALE`); worker at `/public/pdf.worker.min.mjs`
- `src/lib/pdf/engine.ts` — all pdf-lib operations (merge/split/rotate/compress/watermark/inflate/export)
- `src/lib/canvas/fabricManager.ts` — fabric lifecycle helpers; `src/lib/canvas/canvasRegistry.ts` — active canvas ref (module-scoped)
- `src/store/` — zustand: pdfStore (bytes, rendered pages, per-page fabric JSON), editorStore (tool/options/zoom), historyStore (undo/redo stacks), uiStore (panels, toasts)

Data flow: upload → session-scoped bytes in pdfStore → PDF.js progressively renders PNG blob URLs → Fabric displays the active page and saves overlay-only JSON. The export path either composites full page images, embeds transparent overlays on the original pages, or writes supported native review annotations alongside any remaining visual overlays.

# Professional editor tool workflows · 7 December 2026

- [Tool workflow research](COSMICPDF_TOOL_WORKFLOW_RESEARCH.md) maps documented behavior from Acrobat, PDF-XChange, Foxit and PDF Expert to the current editor. Added text, images and drawn objects still use the overlay model and existing export contract.
- Text uses Fabric `Textbox` for new objects and keeps legacy `IText` usable. Tap focuses an empty box synchronously, drag sets wrap width, and text history commits on editing exit. Empty drafts leave no object or history step. Selection properties add spacing and wrap width. Ctrl/Cmd+B, I and U style a selected character range while editing.
- Clipboard events distinguish inline text from object selection. External plain text or raster image clipboard data creates an editable object. Internal copy/cut uses a document-scoped snapshot and an opaque clipboard token. Cross-page paste assigns new IDs and preserve-in-place uses the stored page coordinates. Each cut or paste records one revision.
- Added image flip, quarter turns and in-place replacement with aspect lock, center alignment and single-layer moves. Shift constrains drawn shapes and angles, Cover area can be dragged, and markup can stay active between gestures. Find and review are reachable from Mark up on desktop and phone.
- Production build, TypeScript, ESLint and Git whitespace checks passed. Eleven production Chromium tests covered first-tap editing and emulated keyboard contraction, box reflow and cross-page paste, plain-text and image paste, image rotation and replacement, constrained and repeated markup, page assembly and PDF export readback.

# Redesign Slices 5–6 · PDF formats and document workflows · 7 December 2026

- **Export.** Flattened copies remain the default and follow the working page order. For qualified documents on the original page sequence, visual overlay copies retain the original page content and add transparent image layers. Native review copies write text highlights, underlines and notes as PDF annotations. Other marks remain image layers. Notes record resolution as a `Resolved:` prefix in their exported contents. Any covered source content remains in the file.
- **Qualification.** Source copies require the original, fully loaded page sequence, consistent page boxes, supported page rotations and standard user units. The preflight excludes signature fields, signed PDFs and XFA. Page assembly still exports as flattened. PDF.js verified searchable source text, a retained link, crop and rotation, annotation subtypes and appearance streams. Poppler independently drew the overlays and annotations on cropped, rotated pages.
- **Find and review.** File → Find in PDF or Ctrl/Cmd+F indexes searchable text on original pages still in the working document. It updates incrementally and cancels on request or dialog close. Search results can navigate to a page, highlight a text run or underline it when PDF.js provides usable geometry. Review notes use the active page and support resolve, reopen, navigation and undo. Tests covered Greek, mixed-size pages, rotated text and an image-only scan. Imported pages and editor-added text are outside this search.
- **Forms and decoration.** File → Fill form edits supported single-line text, checkbox and single-choice AcroForm fields in a downloadable interactive copy. Draft field values are dialog-local. PDF.js confirmed the appearance stream and value of the filled text widget. Poppler rendered its text and pdf-lib confirmed the checkbox and dropdown values. Tests covered recovery after a value that the form font cannot display and XFA preflight at 375 px. Header, footer, page number and watermark commands add editable overlays to the specified range in one undo step.
- **Reading performance.** Read view mounts images near the viewport and releases composited preview URLs when pages leave it. The renderer clears temporary decoded canvases after encoding. A 100-page Chromium fixture kept fewer than ten page images mounted, navigated directly to page 99 and canceled indexing. The session still renders and retains a full-size source PNG blob per page. Full-resolution cache budgets, cross-reader annotation editing, physical-device soft keyboard and gesture checks, and screen-reader sign-off remain release work.
- **Verification.** The production build, ESLint and Git whitespace check passed. All nine Chromium tests passed against the production build across `editor-document-workflows`, `editor-page-assembly` and `editor-text`. The single-gesture text regression ran at 375, 720 and 1440 px. The browser ran with emulated touch at mobile widths.

# Redesign Slice 4 · Working-document page assembly · 6 December 2026

The Slice 3 single-tap text and keyboard viewport fix was pushed at `d154228`. Slice 4 was pushed to `origin/main` at `3e630d1`.

- Pages → Organize pages works on the current document. Select pages individually or with Shift for ranges, move them by destination or desktop drag, rotate in either direction, delete, insert a matching-size blank or import a PDF, and extract selected pages. Done restores the current logical page. Edit selected page jumps directly to the chosen page.
- Working pages carry stable IDs, and overlay snapshots use those IDs. Page commands and overlay commands share Zustand history. A quarter-turn rotates both the rendered page and the overlay geometry. Thumbnail previews render marked pages at reduced resolution, and page asset URLs stay available while a history entry can restore them.
- Extract and Export write flattened PDFs with the current page order and visible marks. Original File utilities still read the source bytes and source page order. Working copies and imported pages use the current raster pipeline. Native PDF content preservation remains a separate export milestone.
- The production build, source and test lint, and Git whitespace checks passed. Production Chromium checked PDF dimensions and mark pixels after rotating, moving and extracting a marked page, then confirmed undo, redo, deletion, multi-page drag and drop, failed import recovery, blank and PDF insertion, and original-file isolation. The organizer also passed a 375 px touch check. The single-gesture text regression passed again at 375, 720 and 1440 px.
- Page search, native annotation output and physical-device validation remain separate work.

# Redesign Slice 3 · Object editing · 6 December 2026

Slice 2 was pushed at `c3abdde`, Slice 3 at `0baae49`, and its text/viewport follow-up at `d154228`.

- Fabric overlays carry stable object IDs through serialization, page visits and history. Duplicate assigns new IDs to each copied overlay. The Objects navigator and selection toolbar use the same page-scoped object data.
- The inspector edits selected objects with shared properties and mixed values for multi-selection. Tool defaults stay separate. Geometry uses displayed page points independently of zoom. Image and signature placement waits for a point on the page and supports Enter with the document focused. Image width and height honor aspect lock.
- Nudge, align, stacking, selection style, duplicate and delete use the existing history transaction path. Area highlight accepts a drag or a tap, and arrows follow the drag direction. A second touch cancels the uncommitted ink preview and lets the user pan and zoom.
- Production build, TypeScript, source lint and Git whitespace checks passed. Production Chromium verified style isolation, single-step undo and redo, stable IDs across page changes, position and size at multiple zoom levels, invalid input, directional arrows, drag-sized highlighting, keyboard visual-signature placement, mixed selection, duplication, flattened export and mobile sheet focus return. Emulated touch also verified one-finger ink, two-finger panning and stray-stroke cancellation. Session replacement during rendering and retry with retained edits still passed.
- Physical-device gesture and soft-keyboard validation remain pending. Page assembly belongs to Slice 4. Source-preserving overlays and native PDF annotations remain subject to separate format qualification.
- The pre-push Chromium regression pass exercised Slices 1–3 together against the production build. It covered first and cross-page undo/redo, replacement during rendering, incomplete-export gating, injected render and export failures, mixed-size PDF readback, original-file rotation and page-deletion copies, and export before replacement. It also checked reading navigation, the shared tool catalog, five viewport widths from 320 to 1440 px, keyboard signature placement, selection editing and mobile touch/focus behavior. The external PDF.js readback emitted a standard-font configuration warning while the text-extraction assertion passed.

# Redesign Slice 2 · Hybrid shell and navigation · 6 December 2026

Slice 1 and the approved design documents were pushed at `67a1763`. Slice 2 was pushed at `c3abdde`.

- The document header owns File, undo/redo and Export. Desktop and phone tools share the catalog in `src/lib/editor/toolPanels.ts`. Image and signature preparation still use the existing components, and signature entry opens the requested tab. File utilities still operate on the original PDF and disclose that scope.
- Pages opens a thumbnail rail on desktop and a sheet on phones. The view bar owns page entry, navigation, Read/Edit and zoom. The canvas measures its scroll viewport for Fit width and Fit page. Its layout frame matches the scaled page dimensions so zoomed page edges remain reachable. Phone selection actions take the place of the tool row.
- Wide desktop can dock the navigator and tool options. Tablet allows one dock, with an overlay for tool options when a dock would reduce the canvas below the width budget. Phone sheet state transfers when crossing the desktop breakpoint.
- Source lint, TypeScript, Git whitespace check and the production build passed. Chromium exercised 320, 375, 768, 1024 and 1440 px widths, measured fit, page navigation, keyboard tool movement, signature tab selection, utility discovery, rotation copy, undo/redo and flattened downloads. Injected render interruption and retry coverage also passed on the new shell.
- Physical-device gesture and software keyboard behavior still need validation. Selection-bound properties, precision geometry and the Objects navigator belong to Slice 3. Page organization and additional export formats retain their existing release gates.

# Redesign Slice 1 · Document Correctness · 6 December 2026

Direction C is approved. This slice implements the correctness requirements in [the component mapping](COSMICPDF_COMPONENT_MAPPING.md) within the current interface.

- **Session replacement.** Opening another PDF gives it a new session ID and clears rendered pages, overlays, selection, history and page position. A keyed editor session scopes worker cleanup and rejects late pages and downloads. The source page count comes from PDF.js, independently of rendered thumbnails. Retry resumes at the first missing page and keeps edits on ready pages. The editor picker offers Keep editing, Discard and open, or Export copy when rendered pages are complete. Home confirms before discarding existing marks.
- **History.** The existing Zustand history stack records before and after overlays using the page's index within its session. Page order is fixed within Slice 1, so that index remains stable. Future in-session page assembly needs identities that survive reordering. Undo/redo persists the restored overlay, selects its page and reloads the Fabric host. Inline text commits at edit exit, drags and continuous erasing commit once per gesture, and clear, duplicate and delete use the same history path.
- **Flattened export.** Export flushes inline text, captures the current page and overlay references, waits for a complete page set, and composites each marked page offscreen. It embeds pages at their original displayed dimensions, releases temporary URLs and leaves the live canvas available for retry. The dialog explains the loss of interactive content and reports “Download started” at browser handoff.
- **Output scope.** Original-file tools and thumbnail copy deletion exclude session marks. “Cover area” places a visual rectangle. The current export choice is flattened page images. Source-preserving visual overlays, native PDF annotations and in-session page reordering remain later capabilities.

## Slice 1 verification

- Session and history checks verified first-edit undo, cross-page undo and redo, redo-branch invalidation, no-op deduplication, stale edit rejection, source page count and URL cleanup.
- Desktop Chromium against the production build passed first-text undo/redo, editing and restoring across two pages, dirty replacement and cancellation, replacement during paused rendering, incomplete export gating, injected render failure, resume with retained edits, and injected export failure followed by retry. PDF readback checked page count and mixed point dimensions. Decoding an exported page image confirmed inline text pixels survived. PDF.js independently confirmed the flattened copy had no text layer and the original-file rotation copy still contained source text.
- Source ESLint, TypeScript, Git whitespace check and the production build passed. The build used network access for the existing Plus Jakarta Sans request after the sandboxed build was denied that connection.
- The broader mobile gesture and physical-device checks in the earlier notes still belong to later work. Open the production editor and repeat the five approved walkthroughs as each later capability ships.

# Historical mobile phase

Mobile UX roadmap (approved plan: M0–M4) + **M2.5 (correctness & UX consistency)**, an audit-driven interstitial phase. **M2 and M2.5 both COMPLETE**, awaiting user review/commit (one working tree, not yet committed). M0 (`2f22cc6`) + M1 (`341d17c`) committed.

# Completed

Phase M2.5 (correctness & consistency) — backlog came from the mobile UX audit; **not a feature phase**:
1. **Dead controls wired.**
   - Pen opacity: `enableDrawingMode` ignored `drawingOptions.opacity`, so the slider *and* its live preview were no-ops. Fabric brushes have no opacity property, so the alpha now travels with the colour — new `fabricManager.withAlpha(hex, alpha)` → `rgba()`; `>= 1` returns the colour untouched, so default behavior is byte-identical.
   - Highlight: the panel rendered *text* properties (font family/size/bold/italic) and `createHighlight(x, y)` was called with no options — every control was disconnected. Highlight now has its own colour + opacity block backed by `editorStore.highlightOptions` (defaults `#FBBF24` / `0.3` = `createHighlight`'s own fallbacks, so unchanged until touched). Own marker palette; `renderTextProperties` no longer serves two tools.
2. **State sync.** Delete/Backspace with nothing selected still called `saveState()`, pushing a snapshot identical to the previous one — the next undo then appeared to do nothing. Now returns early when there is no active object. Also `discardActiveObject()` when switching to a draw/place/erase tool (selection handles vanish with `selectable=false`, but fabric still reported an active object, leaving the mobile selection bar acting on something invisible), and `syncSelection` reads back from `canvas.getActiveObject()` rather than the event payload (`selection:updated` fires with an empty `selected` array when a member leaves a multi-selection).
3. **Empty-sheet prevention** (single source of truth: `lib/editor/toolPanels.ts` — `SIGNATURE_TOOLS` / `IMAGE_TOOLS` / `OVERLAY_PANEL_TOOLS` / `FILE_PANEL_TOOLS` / `hasPropertiesContent`; these lists were duplicated across three components and had drifted). The phone properties sheet, its top-bar button and `PropertiesPanel` all gate on the same predicate, so signature/image tools can no longer open an empty sheet.
4. **Scroll-mode dead controls.** The top-bar properties button is hidden in scroll mode (its sheet only opens in edit mode → tap did nothing), and the view toggle clears `activeSheet` (a sheet left open in edit mode popped back on return).
5. **Misleading copy.** Reorder said "Drag pages to reorder" but only chevrons exist → "Move pages with the arrows". PageStrip's per-page red trash button downloads a *copy* without that page and leaves the document untouched; label/title/toast now say exactly that (the real fix — deleting in place — stays Phase 4).
6. **Touch-context copy** in the sheet variant only (desktop untouched): "Tap" vs "Click", Delete-key tips → selection-bar wording, keyboard-shortcut table omitted, "from the sidebar" → "from the bar below".
7. **A11y on touched code.** Accessible names + `aria-pressed` on every colour swatch (text/brush/highlight/shape/signature — screen readers previously heard "button" ten times), labels on the raw `<input type="color">` pickers, labels on reorder chevrons and delete-page grid cells, and `pointer-coarse` sizing for the reorder chevrons (~20px → 44px) and top-bar icon buttons.

Design decisions (M2.5):
- Highlight got a real store slice rather than deleting the controls: `createHighlight` already accepted `color`/`opacity`, so wiring was smaller than removal and keeps the tool useful. `HighlightOptions` follows the existing `textOptions`/`drawingOptions`/`shapeOptions` pattern — no new architecture.
- Brush alpha via `rgba()` colour, not a post-hoc `path.opacity`: the stroke renders semi-transparent *while drawing*, and the alpha serializes with the path (export/undo unaffected).
- PageStrip delete keeps its trash icon; only the wording was corrected. Swapping the icon is a visual redesign and the behavior itself is Phase 4 work.
- **Validated on a real canvas** (throwaway node harness against `fabric/node` 7.2.0, deleted after the run): `duplicateSelectedObject` — 18/18 checks. Single object: +16/+16 offset, original unmoved, copy active. `ActiveSelection`: 2 → 4 objects, copies (not originals) added, active object is a fresh `ActiveSelection` holding the 2 copies, offsets correct, `toJSON` round-trips all 4. Empty selection returns `false` and mutates nothing. The fabric v7 recipe in use (set `clone.canvas`, add members individually, `setCoords()`) is confirmed correct.
- Deliberately NOT done (out of "no redesign / no new features"): unifying the white tool sheets with the dark properties sheet, a close button on the signature/image overlay (the overlay now stops above the bottom nav, so the tool bar is reachable), and the pdf-to-img multi-download behavior on mobile browsers.

Phase M2 (selection context bar + properties sheet) — phone-only chrome, desktop untouched:
1. M2.1 `fabricManager.duplicateSelectedObject`: clone + 16px offset, `ActiveSelection`-aware (members added individually), returns bool. `Canvas.tsx`: added `selection:updated` listener (was only created/cleared — switching selection left stale state); init effect now calls `setSelectedElement(null)` after disposing old canvas (dispose drops listeners, `selection:cleared` never fires).
2. M2.1 `SelectionContextBar.tsx` (new, `md:hidden`): Delete · Duplicate · Done, docked between canvas and BottomToolbar, driven by `editorStore.selectedElementId`. Actions use canvasRegistry + existing helpers; save via same `updateCanvasState`+`pushSnapshot` path. Hidden in scroll mode. **Fixes critical P1 (no touch delete).**
   - **Style action CUT**: PropertiesPanel edits tool defaults, not selected object (same on desktop). Live object styling = new feature, not re-housing → deferred; no dead button shipped.
3. M2.2 `uiStore.ActiveSheet` += `'properties'`. `PropertiesPanel` gains `variant: 'panel' (default) | 'sheet'` — sheet variant renders same content minus fixed-width aside; desktop markup byte-identical. `editor/page.tsx` hosts phone-only bottom Sheet (`md:hidden`, `max-h-[70dvh]`, dark theme, sr-only title for base-ui a11y) with `<PropertiesPanel variant="sheet"/>`.
4. M2.2 wiring: BottomToolbar file/convert/optimize tool tap → `setActiveSheet('properties')` (panel IS those tools' UI — tap otherwise did nothing visible). Toolbar mobile PanelRightOpen button → opens properties sheet (was `togglePropertiesPanel`, which only affected the desktop-hidden panel — dead on phones).

Design decisions (M2):
- Context bar docked (not floating near selection): zero positioning math, no collision with fabric handles (plan D4).
- Duplicate offsets 16px so copy is visibly distinct; multi-select duplicates via ActiveSelection member iteration (fabric v7 clone of ActiveSelection isn't auto-added).
- `togglePropertiesPanel` left in uiStore (API kept, now unused) — removal is churn.
- Signature/Image tools on phones keep existing fixed overlay panels (SignaturePad/ImageStamp) — they already work at <md; re-housing them is not in plan scope.

Phase M1 (mobile chrome) — bottom navigation + sheets, phone-only:
1. M1.1 `uiStore`: `activeSheet: 'draw' | 'shapes' | 'more' | null` + `setActiveSheet`. Single field → at most one sheet open; desktop ignores it.
2. M1.2 `BottomToolbar.tsx` (new, `md:hidden`): slots undo/redo | Select | Text | Draw | Shapes | More. Draw/Shapes/More open bottom sheets (existing `ui/sheet.tsx`, `side="bottom"`, controlled via `activeSheet`). Tool tap → `setActiveTool` + sheet close. Sheet grids 72px touch cells; safe-area padding on bar + sheets; hidden in scroll mode (read-only). Tool lists duplicated from Sidebar as presentation-only data (no behavior duplication — same `setActiveTool` path).
3. M1.3 Top toolbar slimmed on phones: undo/redo + zoom buttons + fit `hidden md:inline-flex` (kebab keeps zoom presets; pinch/double-tap cover zoom); zoom % indicator stays visible (tap = reset). Hamburger removed — bottom bar replaces sidebar as mobile tool surface (drawer unreachable by design; Sidebar component untouched for desktop). `editor/page.tsx` renders `<BottomToolbar onUndo onRedo/>` after canvas area. PageStrip safe-area padding now `md:`-only (BottomToolbar is bottom-most element on phones).

Design decisions (M1):
- Slots chosen: Select + Text top-level (most-used single tools), Draw/Shapes grouped in sheets, everything else in More — 90% actions ≤2 taps, all ≥44px.
- Sheets reuse base-ui Dialog-based `ui/sheet.tsx` — focus trap + backdrop free; no new dependency.
- BottomToolbar inside canvas-column flex (not fixed) → keeps canvas height math simple, no overlap with PageStrip.
- Chrome is presentation-only: zero store changes beyond `activeSheet`; fabric/canvas pipeline untouched → Phase 2/3 perf + M0 behavior hold.
- Sidebar mobile-drawer code left in place (dead on phones) — removing = desktop-risk churn for no gain; M2+ may delete.

Phase M0 (mobile UX quick wins) — per approved plan:
1. M0.1 Safe areas: `export const viewport: Viewport` with `viewportFit: 'cover'` in `layout.tsx`; `pb-[env(safe-area-inset-bottom)]` on PageStrip container.
2. M0.2 Coarse-pointer targets (Tailwind 4 native `pointer-coarse:` variant, verified in dist): Sidebar tool rows `pointer-coarse:py-3`; PageStrip nav buttons `pointer-coarse:h-11 w-11`; PageStrip delete button always visible on touch (`pointer-coarse:opacity-100`) + larger (`pointer-coarse:w-7 h-7`). Top Toolbar sizing deferred to M1 (12 controls × 44px can't fit 375px — needs the M1 restructure).
3. M0.3 Drag-to-erase: eraser fires on `pointermove` while pressed (`e.isPrimary && e.buttons !== 0`) — intentional desktop change too (plan D6.4).
4. M0.4 Double-tap zoom: container pointerdown, touch-only, select-tool-only; 300 ms / 32 px window; toggles `setZoom(zoom < 1.25 ? 1.5 : 1)`; pinch start clears `lastTapRef` so pinch never triggers it.
5. M0.5 A11y sweep: `aria-label` on all icon-only buttons (Toolbar ×12 incl. kebab `aria-expanded`, PageStrip nav/delete, Sidebar close); home page wrapped in `<MotionConfig reducedMotion="user">`; contrast `text-white/40` → `/60` on body/label text.
6. M0.5 Home mobile pass: hero `text-4xl sm:text-6xl md:text-8xl` (was `text-6xl` base — overflowed ≤360px); blur orbs halved (300/250px, blur 60px) on <md, third orb hidden on <md (paint cost on low-end phones).

Design decisions (M0):
- `pointer-coarse:` (capability) over width breakpoints for target sizing — iPad gets desktop layout with finger targets (plan D1).
- Drag-to-erase changes desktop too, deliberately — plan D6.4 judged strictly better.
- Double-tap restricted to select tool: draw tools own single taps; any zoom-on-double-tap while drawing = data loss risk.
- Orb diet uses smaller size + weaker blur rather than removal on <md — keeps brand look, cuts paint area ~75%.

Phase 3 (touch + responsive) — all changes in Canvas.tsx + fabricManager.ts:
1. Pointer events (Task 1). Canvas draw/place/erase overlay converted from mouse events to pointer events (`onPointerDown/Move/Up/Cancel`). `getCanvasCoords` now takes a `{clientX, clientY}` shape (works for mouse, touch, pen). Overlay gets `touchAction: 'none'` so finger-drawing doesn't scroll the page; pointer capture keeps events flowing if the finger leaves the overlay. Only the primary pointer starts a draw (`e.isPrimary`) so a second finger can't hijack an in-progress op. Fabric's own object select/move already worked on touch via its internal handlers.
2. Pinch-zoom + one-finger pan (Task 2). Scroll container tracks touch pointers in a `Map`; when 2 land, captures a pinch baseline (finger distance + current zoom) and scales `editorStore` zoom by the distance ratio (store clamps 0.25–3). Container keeps `touchAction: 'pan-x pan-y'`, so single-finger scroll still pans the page naturally. Draw overlay only appears for draw tools, so pinch and draw don't conflict.
3. Touch targets + responsive (Task 3). Canvas padding `p-8` → `p-2 md:p-8` (more draw area on phones, desktop unchanged). Fabric object handles enlarged for fingers via `FabricObject.ownDefaults.cornerSize=16` + `touchCornerSize=40`.

Design decisions (Phase 3):
- Coordinate math unchanged (still divide by zoom) — pointer events share `clientX/Y` with mouse events, so the existing formula is correct; only the event source changed. Root cause of "no touch" was mouse-only listeners + missing touch-action, not the coord math.
- Eraser kept as press-only (not continuous drag-erase) to preserve exact desktop behavior — no scope creep.
- Pinch scales the existing CSS `transform: scale()` zoom rather than fabric's internal zoom → keeps one zoom source of truth, no change to export/coord paths.
- CSS `hidden` reused for scroll mode (from scroll-view feature) — untouched.

Scroll-view feature (user-requested, between Phase 2.1 and Phase 3). COMPLETE, committed.

# Completed

Scroll-view feature (continuous vertical PDF preview) — fully additive, no existing logic modified:
- `uiStore`: added `viewMode: 'edit' | 'scroll'` + `setViewMode` (default 'edit').
- `lib/canvas/composite.ts` (new): `compositePage(page, json)` flattens page image + saved fabric annotations to a PNG blob URL via an offscreen `StaticCanvas` (never touches live editor canvas). Returns plain page URL when a page has no annotations (no work/memory).
- `components/editor/ScrollView.tsx` (new): read-only vertical stack of all pages. Un-annotated pages use native `<img loading="lazy">`; annotated pages composited on mount, cached in state, blob URLs revoked on unmount/re-run. Click page (or Edit link) → `setCurrentPage(i)` + `setViewMode('edit')`. Auto-scrolls current page into view on mount.
- `Toolbar.tsx`: added Edit/Scroll toggle button (ScrollText/Pencil icon) after zoom cluster.
- `editor/page.tsx`: dynamic-imports ScrollView (ssr:false). Edit canvas stays MOUNTED (CSS-hidden) in scroll mode to preserve fabric state; ScrollView renders over it. Right panel hidden in scroll mode. Progressive render / blob URLs / all prior work untouched.

Design decisions:
- Chose "scroll preview mode" (read-only) over full scroll+edit — user picked it; avoids rewriting single-canvas editor (zero regression risk to Phase 1/2/2.1).
- Edit canvas hidden via `hidden` class, not unmounted → no fabric dispose/re-init cost or lost state when toggling.
- Composite uses StaticCanvas offscreen → live editor canvas + canvasRegistry untouched.

Phase 2.1 (stabilization) — 4 root-cause fixes:
1. Nested-button hydration error (PageStrip). `TooltipTrigger` renders a base-ui `<button>`; the hover delete `<button>` was nested inside it → invalid HTML → hydration error. Fixed: wrapper `<div class="relative group">` owns positioning; `TooltipTrigger` and delete button are now siblings.
2. Detached ArrayBuffer (bug 3). FileToolsPanel pdf-to-img passed store `pdfBytes` directly to `getDocument({ data: pdfBytes })`; pdf.js transfers the buffer to its worker and detaches it, corrupting the shared store bytes used by later compress/inflate/export. Fixed: `.slice()` the bytes (matches every other call site). NOTE: this was the actual detach source; `compressPDF`/`inflatePDF` themselves already sliced.
3. Canvas lifecycle crash "Cannot destructure property 'el' of 'this.lower'". Fabric v7 sets `this.disposed=true` on dispose; the `lowerCanvasEl` getter then destructures undefined `this.lower`. The `init`/`switchPage` async effects mutated the canvas after `await`s even if it had been disposed/recreated meanwhile (page switch disposes+recreates; blob-URL image `onload` is genuinely async, widening the race that progressive rendering's state churn exposes). Fixed: added `isCanvasDisposed(canvas)` helper in fabricManager; both effects now re-check `isCanvasDisposed(canvas) || canvas !== canvasRef.current` after every await; `init` also disposes the canvas if the effect was cleaned up during creation.
4. Progressive-rendering regression review: page-0 object identity stays stable across `addPage` spreads, so the init effect keys on `currentPage?.imageDataUrl` fire once (verified). No new issue found. Pre-existing (NOT Phase 2): opening a second PDF via the Toolbar doesn't clear `pages`/re-render — `setFile` never resets pages; unchanged by our work, left for a later phase.

Phase 2 (perf):
1. Blob URLs replace PNG data URLs. `renderer.ts` `canvasToObjectURL` uses `canvas.toBlob` + `URL.createObjectURL`. `pdfStore` `revokePageURLs` frees blob: URLs on `setPages`/`reset` to prevent leaks; new `addPage` action appends one page.
2. Progressive rendering. `renderPDFProgressive(bytes, { onPage })` opens the pdf.js doc once, renders page-by-page, calls `onPage(page, total)` after each, and `doc.destroy()` in `finally`. `loadAndRenderPDF` kept as a thin collector wrapper (unchanged signature) — `getPDFPageCount`/split page still work.
3. Editor wiring. `editor/page.tsx` streams pages via `addPage`; first page → auto-fit zoom + editor usable immediately; `renderStartedRef` guards effect re-entry (append mutates `pages.length` dep). Non-blocking bottom-right progress pill `Rendering pages… done/total`.
4. pdf.js doc reused within a render pass (was implicitly one doc already, now explicitly opened once and destroyed).

Phase 1 (all tasks):
1. All 42 ESLint warnings fixed (0 errors / 0 warnings now):
   - `engine.ts`: each function destructures only what it uses from pdf-lib (was `{ PDFDocument, rgb, StandardFonts, degrees }` everywhere)
   - Removed unused imports: `GripVertical` (img-to-pdf), `Upload` (ImageStamp), `useCallback`+`ImagePlus` (SignaturePad), unused `i` param (split page)
   - `no-img-element` suppressed per-file with justification comments (previews are local data URLs; next/image inapplicable)
2. FileToolsPanel stale state: `useEffect` on `pageCount` resyncs `splitEnd`, `pageOrder`, clears `selectedForDelete`
3. Export dimensions: `exportAnnotatedPDF(pageImages, pageDimensions?)` takes per-page point sizes; editor passes `page.width/height ÷ DEFAULT_RENDER_SCALE` → exported PDF pages now correct point size (was 2× oversized)
4. `window.__cosmicPdfCanvas` → `src/lib/canvas/canvasRegistry.ts` (`setActiveCanvas`/`getActiveCanvas`); Canvas registers + unregisters on unmount; Toolbar consumes via dynamic import

# Remaining

- Mobile UX plan (approved; see `C:\Users\Admin\.claude\plans\anlayse-the-codebase-important-bubbly-treasure.md`):
  - M3 — pinch focal anchoring, two-finger pan in select mode, keyboard/visualViewport text-editing handling, landscape slim chrome. Audit additions folded in here (all gesture-layer work, deliberately kept out of M2.5): double-tap zoom fires even when the tap lands on an IText, so it zooms *and* enters text editing — guard on the hit target; a pinch started with the pen tool active lays a stray stroke with the first finger; and `transformOrigin: 'top center'` means transform overflow only extends right/bottom, so the left edge of a zoomed page cannot be scrolled to (same scroll math as focal anchoring — fix together)
  - M4 — page-grid virtualization (if needed), haptics, z-order buttons, live object styling (Style action cut from M2), sheet theme unification
- Later work: in-session page deletion and a bounded inflatePDF implementation. Slice 1 addressed history and moved flattened export offscreen.
- Phase 5 — additions: page-numbers tool, export quality option

# Engineering Decisions

- Phase 2: `PDFPageData` field names (`imageDataUrl`/`thumbnailDataUrl`) kept even though they now hold blob URLs — renaming touches ~10 files for no functional gain; documented instead. Both work identically as `<img src>` / `new Image().src`.
- Phase 2: blob URLs are same-origin, so `crossOrigin='anonymous'` background image does NOT taint the canvas — export `toDataURL` still works.
- Phase 2: `loadAndRenderPDF` retained (not deleted) as a wrapper — non-editor callers and future batch use; avoids a wider refactor.
- Phase 2: revoke only strings starting `blob:` — defensive against any residual data URLs; no double-free.
- Phase 2: kept scale-2 PNG raster (not JPEG thumbs) — JPEG thumb switch deferred; PNG→blob already removes the base64 bloat, and JPEG risks visible quality change (behavior-preserving rule).
- `exportAnnotatedPDF` signature changed from `(images, originalWidth?, originalHeight?)` to `(images, pageDimensions?)` — old scalar params were never passed by any caller (verified via grep), so no breakage; per-page array supports mixed page sizes
- `DEFAULT_RENDER_SCALE = 2` exported from renderer.ts as single source of truth for pixel↔point conversion
- canvasRegistry uses module-scoped variable, not zustand — non-serializable fabric instance, no reactivity needed
- Kept `/* eslint-disable @next/next/no-img-element */` pattern (already used in PageStrip/FileToolsPanel) rather than next/image: data-URL previews gain nothing from optimization
- `refactor.js` at repo root is a dev script, untouched
- `next.config.ts` exports the **function form** (`(phase) => NextConfig`, `PHASE_DEVELOPMENT_SERVER` from `next/constants`) so `allowedDevOrigins` exists only in the dev-server phase. Needed for M3 device testing: Next blocks cross-origin requests to dev-only endpoints (`/_next/*`, HMR socket), so a phone hitting `http://<lan-ip>:3000` gets 403s on assets unless its origin is allowed. The LAN IPv4s are read from `os.networkInterfaces()` at config load instead of hardcoded — the two addresses previously pinned there (`192.168.223.129`, `10.47.232.129`) had both gone stale, and the failure mode is a silent 403 on assets. `NEXT_DEV_ORIGINS` (comma-separated) adds tunnel/mDNS hosts. Matching is exact or per-dot-segment wildcard compared right-to-left: `192.168.1.*` matches `192.168.1.57`, `192.168.*` does not; ports are ignored. Verified: LAN origin → 200, foreign origin → 403, production build unaffected.

# Known Issues

(planned in later phases)
- Memory: pages still all held at scale-2 in zustand (now blob URLs, ~33% smaller than base64, but still full doc in memory) — true windowing/lazy eviction not done (would need bigger refactor; out of Phase 2 minimal scope)
- Export rasterizes pages → text layer lost, quality capped at render scale (accepted limitation of canvas-composite export design)
- PageStrip per-thumbnail delete downloads new PDF instead of updating editor (Phase 4; M2.5 corrected the label/toast so the control no longer misrepresents itself)
- `pdf-to-img` fires one programmatic download per page — mobile browsers commonly block all but the first (needs a zip or single-file strategy; left alone in M2.5 as it is behavior change, not a copy fix)
- Mobile sheet theming is split: tool sheets are light, the properties sheet is dark. Unifying is a visual redesign — queued as M4 polish
- `inflatePDF` padding approach unreliable (zeros after IEND) (Phase 4)
- Canvas overlay touch: RESOLVED in Phase 3 (pointer events + touch-action + pinch-zoom)
- `compressPDF` / `pdf-to-img` still re-parse the doc per operation — independent one-shot flows, left as-is (low value, higher risk than editor render path)
- Home page mobile pass: RESOLVED in M0 (hero clamp, orb diet, reduced motion, contrast)

# Validation History

- Baseline (pre-Phase-1): build ✓ (12 static pages), eslint 0 errors / 42 warnings
- Post-Phase-1: build ✓ (12 static pages, TS pass), eslint 0 errors / 0 warnings
- Post-Phase-2: build ✓ (12 static pages, TS pass), eslint 0 errors / 0 warnings
- Post-Phase-2.1: build ✓ (12 static pages, TS pass), eslint 0 errors / 0 warnings; smoke test `/` + `/editor` → 200, no hydration/destructure errors in dev log
- Post-scroll-view: build ✓ (12 static pages, TS pass), eslint 0 errors / 0 warnings; smoke test `/` + `/editor` → 200, no errors in dev log
- Post-Phase-3: build ✓ (12 static pages, TS pass), eslint 0 errors / 0 warnings; smoke test `/` + `/editor` → 200, no errors in dev log
- Post-M0: build ✓ (12 static pages, TS pass), eslint 0 errors / 0 warnings; smoke test `/` + `/editor` → 200, no errors in dev log
- Post-M1: build ✓ (12 static pages, TS pass), eslint 0 errors / 0 warnings; smoke test `/` + `/editor` → 200, no errors in dev log
- Post-M2: build ✓ (12 static pages, TS pass), eslint 0 errors / 0 warnings; smoke test `/` + `/editor` → 200, no errors in dev log
- Post-M2.5: build ✓ (12 static pages, TS pass), `eslint src` 0 errors / 0 warnings; smoke test `/` + `/editor` → 200, clean dev log; `duplicateSelectedObject` validated against real fabric 7.2.0 (18/18 checks, single + ActiveSelection + empty). NOTE: `npm run lint` also covers the repo root and reports 8 errors / 1441 warnings — all from the vendored `public/pdf.worker.min.mjs` and the `refactor.js` dev script, both pre-existing and untouched. `eslint src` is the project's real signal.
- Post-M2.6 Phase 1: build ✓ (12 static pages, TS pass), smoke test `/` + `/editor` → 200. ESLint check in progress.
- Post-M2.6 Phase 2: build ✓ (12 static pages, TS pass), smoke test `/` → 200. ESLint running in background.
- Post-M2.6 Phase 2.5: build ✓ (12 static pages, TS pass), eslint src ✓ (0 errors/warnings), smoke test `/` + `/editor` → 200.
- M2.6 UX Step 2: historical build and source lint passed. Browser validation confirmed the canvas was visible and vertically centered.
- Post-Step 1 rollback: Chrome emulation at 375 x 667 confirmed the PDF opens at scrollLeft=0 and retains Step 2 vertical alignment. The scroller still reports 791px of horizontal extent for a 375px viewport.

# Current Phase

**M2.6 Real-Device Stabilization (in progress)** — fixing critical mobile issues found in real device testing after M2.5.

## M2.6 Phase 1 (COMPLETE)

**Root causes fixed:**
1. **Viewport unit mismatch** — root container used `h-screen` (100vh), which includes browser chrome space on mobile. Bottom UI (156px + safe-area) pushed below visible viewport when address bar present. Mobile Chrome: 100vh ≈ 100px taller than actual visible viewport.
2. **PageStrip missing mobile safe-area** — safe-area padding gated behind `md:` breakpoint. Mobile PageStrip had no bottom padding while BottomToolbar correctly added safe-area, creating unexpected 20-34px extra space.

**Changes:**
- `src/app/editor/page.tsx:285` — `h-screen` → `h-dvh` (dynamic viewport height)
- `src/components/editor/PageStrip.tsx:42` — removed `md:` prefix from `pb-[env(safe-area-inset-bottom)]`, now applies unconditionally

**Impact:** Bottom toolbar + PageStrip now fully visible on mobile devices. Container uses actual visible viewport instead of layout viewport that includes browser chrome.

**Validation:** Build ✓, TypeScript ✓, smoke test ✓ (home + editor both 200). ESLint running in background.

## M2.6 Initial Zoom Issue (IDENTIFIED, NOT YET FIXED)

**Root cause found:** Auto-fit calculation in `page.tsx:95-105` has hardcoded assumption bug:
- Line 99: `const propsW = window.innerWidth >= 768 ? 250 : 0;`
- **Problem:** Assumes properties panel always open on desktop
- **Reality:** Panel controlled by `propertiesPanelOpen` state, often closed on initial load
- **Result:** Calculation subtracts 250px that isn't used → zoom too small (25% instead of fit-to-width)
- **Additional:** Hardcoded `padding = 64` doesn't match actual padding (`p-2` = 16px mobile, `p-8` = 64px desktop from Canvas.tsx:638)

**Fix deferred:** Belongs in Phase 1.5 or separate investigation — needs panel state check or post-render calculation.

## M2.6 Phase 2 (COMPLETE)

**Root cause fixed:**
3. **Transform origin asymmetric overflow** — `transformOrigin: 'top center'` caused zoomed content to overflow right/bottom (scrollable) but left (NOT scrollable, negative coordinate space with no layout backing). Left edge literally unreachable when zoomed >100%.

**Changes:**
- `src/components/editor/Canvas.tsx:649` — `transformOrigin: 'top center'` → `'center center'`

**Impact:** Symmetric overflow → all edges (left/right/top/bottom) now scrollable when zoomed. Content expands equally in all directions from center point.

**Validation:** Build ✓, TypeScript ✓, smoke test ✓ (home 200). ESLint running in background.

**Desktop behavior:** Transform origin change applies to both mobile + desktop. Desktop users may notice zoom pivot point changed from top-center to true-center — this is correct behavior (symmetric overflow). No functional regression.

## M2.6 Phase 2.5 (COMPLETE) — Initial Zoom Fix

**Root cause:**
Auto-fit calculation (`page.tsx:95-105`) had hardcoded assumptions:
1. Properties panel width subtracted only on desktop (`>= 768`), but panel actually renders on mobile too (fixed overlay)
2. Properties panel **always open** assumption — didn't check `propertiesPanelOpen` state
3. Hardcoded `padding = 64` but mobile uses 16px (`p-2` = 8×2), desktop 64px (`md:p-8` = 32×2)

**Result:** Mobile with panel open → subtracted 0px for panel + used 64px padding → massive overestimate of available width → ~25% zoom.

**Changes:**
- `src/app/editor/page.tsx:95-104` — auto-fit calculation now:
  - Checks actual `useUIStore.getState().propertiesPanelOpen` state
  - Uses correct mobile padding (16px) vs desktop (64px)
  - Sidebar logic unchanged (correctly hidden on mobile per M1)

**Implementation:**
```typescript
const isMobile = window.innerWidth < 768;
const sidebarW = isMobile ? 0 : 220;
const propsW = useUIStore.getState().propertiesPanelOpen ? 250 : 0;
const padding = isMobile ? 16 : 64;
```

**Impact:** PDFs now open at correct fit-to-width zoom on mobile. No more artificial 25% zoom when panel closed. Desktop unchanged (already worked when panel open).

**Validation:** Build ✓, TypeScript ✓, ESLint ✓ (0 errors/warnings), smoke test ✓ (/ + /editor both 200).

**Real-device result:** Requires device testing — calculation now uses actual state + correct padding. Expected: fit-to-width zoom on mobile, content no longer clipped/hidden.

## M2.6 Initial Zoom Issue (RESOLVED)

## M2.6 UX Calibration - Step 1 (ATTEMPTED, ROLLED BACK)

- In Chrome at 375 x 667 with dummy.pdf, the scroller measured scrollWidth=791px and clientWidth=375px. Step 1 set scrollLeft=208px, placing the PDF canvas at x=-199.07px to x=158.09px.
- Manually setting scrollLeft=0 moved the PDF to approximately x=9px to x=366px. After removing the one-time scroll adjustment, a fresh upload opened at scrollLeft=0 with canvas bounds x=8.93px to x=366.09px. The scroller still measured 791px wide.
- The flex scroller centers the relative, CSS-scaled page wrapper. Its Fabric canvas-container gives the wrapper a 1190.55px layout width. At scale(0.3), the painted page is 357.16px wide, while the untransformed layout box extends to x=782.78px. Including 8px of right padding explains the 791px scroll width. In browser-only probes, clipping wrapper descendants left the scroll width at 791px and temporarily hiding the Fabric container reduced it to 375px.
- The extra horizontal scroll range at this zoom is accidental. The sizing interaction is confirmed for this fixture. A layout correction and verification that genuinely zoomed pages remain pannable are still pending.

## M2.6 UX Calibration - Step 2 (IMPLEMENTED, BROWSER-VALIDATED)

- Commit 9f881e7 changed the canvas scroller from items-start to items-center to correct vertical placement.
- After the Step 1 rollback, Chrome measured the canvas at y=26.94px to y=532.07px and its scrollport at y=48px to y=511px. Both centers are at y=279.5px. The taller page is clipped vertically by the scrollport in this test.
- Physical Android Chrome validation remains open for BottomToolbar clipping, selection/deselection and the SelectionContextBar, and viewport changes when switching tools, placing Text, or opening and dismissing the keyboard.
- M2.6_DIAGNOSTIC_REPORT.md and M2.6_VALIDATION_REPORT.md record the earlier browser sessions.

## M2.6 UX Calibration Remaining Work

**Step 3 (next):** Real-device validation (Android Chrome)
**Step 4:** Fix any device-specific issues found
**Step 5:** Add visualViewport keyboard handling if needed (RC-6)

# Next Session

M2.6 remains in progress. The next checks are Android Chrome validation and a targeted investigation of the remaining scroll range across zoom levels. After M2.6 complete → **M3 (gesture & input polish)**: pinch focal anchoring (overlaps with M2.6 Phase 3), two-finger pan in select mode, double-tap guard when tap hits fabric object, pinch-suppression while draw tool active, `visualViewport` keyboard handling on `text:editing:entered`, landscape slim chrome. Device testing required — emulation cannot be trusted for pinch or on-screen keyboard.
