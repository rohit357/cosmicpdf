# CosmicPDF redesign roadmap

**Approval gate.** This is a proposed sequence. Phase 0 delivers the audit and design decisions for review. Implementation begins after explicit approval. Complexity estimates are relative engineering and validation costs. They exclude procurement and make no calendar or staffing assumption.

## Release sequence

### Phase 0 · Agree on the product contract · Low · Essential

- **Goal and scope.** Agree on a local editor for markup, assembly and faithful output. Review the distinction between original content, added objects, form values and flattened pixels. Choose the first exportable marks and target reader/device matrix.
- **Systems and dependencies.** The three companion documents, AGENT_NOTES, CHANGELOG and M2.6 reports. Require a product decision on export wording, supported file types and document replacement before design sign-off.
- **Risk.** A wireframe can make an unsupported native operation look complete. Keep a capability matrix for source, overlay and output throughout design.
- **Acceptance and tests.** Walk through annotate → rotate → undo → export, open A → open B and edit a scan. For each action record the expected active page, revision, visible change and downloaded content. Approve those expectations and the essential scope.

### Phase 1 · Make document changes and downloads trustworthy · High · Essential

- **Goal and scope.** Introduce a document session with immutable source bytes, unique session ID, revision, source page count and stable page IDs. Cancel or ignore results from old jobs. Reset history, page cache and selection on replacement. Implement before/after or inverse commands with page identity; coalesce drags and typing. Route clear, duplicate and style through the same transaction path.
- **Systems and dependencies.** pdfStore, historyStore, editorStore, renderer, Canvas, Toolbar, SelectionContextBar and app/editor/page. Reuse compositePage’s offscreen pattern for flattened export. Depend on the Phase 0 output contract. Keep original-file utilities labeled as such until they can process the working revision.
- **Risk.** Double commits from Fabric events and UI handlers, stale worker completions and partial exports. Flush active edits, snapshot the revision and isolate export from the live canvas. Use a disposable page compositor and incremental embedding to avoid holding every base64 PNG.
- **Acceptance and tests.** First undo restores a blank page, redo restores one mark, and undo after editing two pages restores the correct page. Open B while A renders and assert B’s bytes, marks, name, thumbnails and history agree. Inject a render failure and export failure. Export must include the entire intended document or report a recoverable failure. Reopen mixed-size outputs and compare page count, dimensions and marked-page appearance. Rename Redact to Cover area and show output scope before file utilities run.

### Phase 2 · Reorganize the workspace around tasks · Medium · Essential

- **Goal and scope.** Introduce a shared command catalog with label, scope, availability, shortcut and responsive placement. Rehouse all existing tools under Insert, Mark up, Pages or File. Keep standalone utility routes. Link signature entry to the chosen capture tab. Measure the canvas container for fit, independent of panel width.
- **Systems and dependencies.** Toolbar, Sidebar, BottomToolbar, PageStrip, ScrollView, SignaturePad, ImageStamp, toolPanels, uiStore, globals.css and UI primitives. Build on the session and scoped commands from Phase 1. Preserve the current mobile sheet’s one-panel rule.
- **Risk.** Separate phone and desktop catalogs drift, or a tablet-width shell leaves too little document space. Make layout depend on remaining canvas space. Keep focus and current page stable when panels dock or collapse.
- **Acceptance and tests.** A newcomer can open a document, add text, find a signature, reach page controls and export without coaching. Test desktop, narrow tablet, 375 px portrait and phone landscape with a keyboard. Verify each legacy tool has a reachable entry and an exit. Fit page and fit width produce distinct, measured results where aspect ratios differ. Opening a second panel keeps the selected page visible.

### Phase 3 · Selection, precise editing and faithful export · High · Essential

- **Goal and scope.** Create a selection adapter with stable object IDs and capability-specific fields. Inspector edits selected objects, shows mixed values and labels tool defaults. Add geometry in points, lock ratio, nudge, z-order, alignment, directional arrows and text width. Link the same model to quick actions and touch sheets. Introduce source-preserving export for a documented subset of overlays.
- **Systems and dependencies.** Canvas, elements, fabricManager, canvasRegistry, PropertiesPanel, editorStore, composite and engine. Require session transactions and explicit page geometry. Define transforms between source page space, PDF.js viewport, Fabric scene and display pixels; include crop origin, rotations and user units. CSS zoom is display-only. [PDF.js viewport examples](https://mozilla.github.io/pdf.js/examples/)
- **Risk.** A simple scale/Y inversion drifts on rotated or cropped pages. Missing fonts, blend modes and Fabric groups complicate vector writing. First allow drawing a transparent overlay over an existing PDF page. Never include the source bitmap in that overlay. Add native primitives and embedded fonts where tests demonstrate equivalent appearance. Flag any unsupported mark in preflight.
- **Acceptance and tests.** Change a selected object’s color, reopen its inspector, switch pages and undo. Test mixed selection, negative-direction arrows and keyboard nudge. Export a rotated mixed-size document with an untouched linked page, searchable source text, signature image and translucent highlight. Check placement in two independent readers and extract the expected text. Keep unsupported features explicit. Repeat during inline text editing and after failed export.

### Phase 4 · Assemble the active document and navigate its content · High · Essential

- **Goal and scope.** Page grid supports range/multi-select, move, rotate, delete, insert blank/imported pages and extract. Update working state transactionally and invalidate affected previews. Add direct page entry and incremental text search; share text geometry with selection for highlight and underline. Add crop/resize only after page transforms pass.
- **Systems and dependencies.** PageStrip, ScrollView, FileToolsPanel, PDF.js renderer/text extraction, pdfStore, engine page-copy helpers and standalone utility adapters. Stable IDs, transforms and revision export from earlier phases are prerequisites.
- **Risk.** Copying pages can strand annotations or document-level references such as outlines, widgets and named destinations. Preserve original document structures where feasible, and disclose or block unsupported transformations before applying. Render priority should favor the current page and visible thumbnails.
- **Acceptance and tests.** Mark page B of A/B/C, rotate it, move it first, extract it, undo twice and verify the mark follows B in the editor and both outputs. Check page selection by keyboard and touch. Find repeated phrases on different pages, cancel indexing and switch documents with no stale hits. Test mixed Latin/RTL, rotated text, scans with no text and an outline/form fixture.

### Phase 5 · Add interoperable professional workflows · High · Prioritized extensions

- **Goal and scope.** Ship tested AcroForm filling first. Then implement anchored review notes, text markup export and open/resolve navigation. Add numbering, headers/footers and watermark ranges. Keep certificate signing, cloud collaboration and secure redaction outside the initial release.
- **Systems and dependencies.** Dedicated widget, annotation and appearance adapters over PDF.js/pdf-lib, exported page geometry, command history and review panel. Require Phase 3 export and Phase 4 anchors. Add font embedding support such as fontkit only when measured glyph coverage requires it; verify font rights.
- **Risk.** Field appearances differ across readers, imported annotation references break, scripts/XFA may be present, and modifying an already signed PDF may invalidate signatures. Preflight supported forms and signatures. Treat PDF-supplied text as data and keep embedded scripts inactive.
- **Acceptance and tests.** Fill text, checkbox and choice widgets, save and verify values and visible appearances in independent readers. Identify unsupported XFA or signed input before modification. Add and reopen a page-anchored note, resolve it and verify the promised interchange behavior. Check numbering and watermark range on rotated pages and font fallback for unsupported glyphs.

### Phase 6 · Scale and validate releases on real devices · High · Essential release gate

- **Goal and scope.** Begin baselines in Phase 0 and run regression checks in every phase. Window full-resolution renders and thumbnails, bound caches by decoded pixel cost, release revoked URLs, deduplicate image assets and prioritize visible content. Provide accessible page/object lists, focus recovery and progress announcements.
- **Systems and dependencies.** renderer, composite, ScrollView, PageStrip, Canvas, pdfStore, historyStore, export jobs, viewport and sheet components. Needs representative fixtures, hardware and a specified browser matrix.
- **Risk.** The 100 MB upload limit cannot predict decoded size. A single 1224 × 1584 RGBA surface consumes about 7.4 MiB before Fabric layers, thumbnails or encoding. Mobile Safari canvas limits, browser download handling, software keyboards and dynamic viewport changes need device evidence.
- **Acceptance and tests.** Baseline time to first usable page, page-switch latency, peak memory and export duration for short, 100-page text-heavy and image-heavy fixtures. Record device/browser and compare under identical conditions. Set numeric budgets from the baseline before rollout. Require bounded full-size cache occupancy as page count increases, responsive cancellation, no incomplete downloads and recovery after unsupported large pages. Verify keyboard-only and screen-reader tasks on desktop, Android Chrome and iOS Safari; test pinch during ink, zoomed page edges, soft keyboard, tablet stylus and landscape. Compare visual and extracted output as well as screenshots.

### Phase 7 · Validate optional differentiators · High · Optional

- **Goal and scope.** Pilot local OCR for a selected range, visual/text comparison and batch page recipes independently. Form authoring follows proven form filling. Evaluate page-cited AI retrieval only if users repeatedly need it.
- **Systems and dependencies.** Worker job queue, bounded caches, document text index, page mapper and export preflight. OCR requires a model/runtime and language assets. Compare can start with existing renders. Batch uses existing operation adapters.
- **Risk.** Model download size, false OCR confidence, misleading diffs and batch memory spikes can outweigh benefit. A remote service would materially change the privacy contract. Require explicit scope, cancellation and retention choices before any remote pilot.
- **Acceptance and tests.** Benchmark OCR against a labeled multilingual scan set, compare against known edits and intentional page insertions, and rerun a batch with one invalid input. Each pilot needs a task-time improvement, acceptable error rate agreed with users, bounded resource use and a clear failure state before general release.

## Architectural invariants and release checks

- **One authoritative working revision.** Derived images, thumbnails and file downloads carry session and revision IDs. User-visible changes go through one command path. Export reads a consistent revision. Preserve current source-only utilities as explicitly labeled entry points during migration.
- **One coordinate contract.** Persist overlay geometry relative to a specific source page and its transform. Keep a versioned adapter for existing Fabric JSON so an in-flight or future saved draft can still render. Reuse Fabric handles and PDF.js viewport transforms.
- **One product promise per output.** Source-preserving, interactive field/annotation, and flattened outputs have different acceptance tests. Copying a page does not guarantee document-wide tags, attachments, links or signatures survive. Inventory these features and disclose tested limits before export.
- **Local processing remains observable.** Test network traffic during open, annotate, export and optional background removal. Separate model/font downloads from document transmission. Scope a future IndexedDB draft to opt-in retention, explicit deletion and storage-quota handling. Avoid logging document contents and filenames in telemetry.
- **Test at three boundaries.** Unit checks for page transformations, command inversion, defaults and selection; integration checks for session replacement, progressive cancellation, unsupported formats and export readback; user/device checks for discoverability, focus, gesture conflicts and physical keyboard behavior. The existing reports supply fixtures and historical baselines, not current release approval.

## Eight decisions for review

1. **Realistic ceiling.** Local precision markup, page assembly, source-preserving overlays, searchable navigation, AcroForm filling and interoperable review are credible. General-purpose native content rewriting is a separate investment.
2. **Acrobat-like experience.** Yes for interaction quality within that scope. Keep the current libraries and add document, selection, coordinate and export layers. Full engine parity requires capabilities this stack does not supply.
3. **Five UX priorities.** Task-based tools with visible mode; a selection-aware inspector; page management inside the workspace; predictable history and shortcuts; export choices that describe retained content.
4. **Five new capabilities.** Source-preserving annotated export; integrated multi-page assembly; source text search and range markup; precision object arrangement; interactive AcroForm filling.
5. **Preserve.** The PDF.js worker and progressive pipeline, pdf-lib operations, Fabric interaction/factories, Zustand domain separation and local byte handling, plus the shared responsive controls and offscreen compositor.
6. **First redesign.** Fix session identity, undo and export scope. Then redesign the open → mark → move page → export journey as one vertical slice. A new toolbar cannot repair the wrong document appearing in a download.
7. **Deliberately defer.** Arbitrary original-text reflow, certificate signing, guaranteed sanitizing redaction, Office conversion parity and default cloud AI. Revisit only with demonstrated demand, specialized implementation and independent validation.
8. **Distinctive promise.** A private, browser-local workspace in which every mark follows its page, every command has an intelligible scope and each download explains what it preserves. Demonstrate it by reopening the returned PDF in another reader.
