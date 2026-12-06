# CosmicPDF product audit

6 December 2026 · Repository baseline `5b0457c` · Design review

**The highest-priority defect is document identity.** Open A, annotate it, then open B from the editor. The toolbar replaces the bytes and name. The store retains A’s rendered pages and overlays, and the renderer skips work when pages already exist. A file operation can now use B while the canvas still shows A. Fix this before moving controls or expanding editing.

## Scope and evidence

Reviewed the App Router entry points, all seven standalone tool routes, editor and tool components, stores, types, PDF and canvas libraries, worker wiring, UI primitives, CSS, package/configuration files and project notes. README is brief. AGENT_NOTES and CHANGELOG record implementation decisions. The three M2.6 reports, saved Playwright snapshots and Git separation note describe different stages of a mobile calibration. The centering change survived, the earlier scroll adjustment was rolled back. Generated bundles, vendor internals and design-skill data are outside the application feature inventory.

**Executed checks.** Called the repository’s engine in memory with a generated two-page, mixed-size PDF. Reopening the results confirmed page order/count for merge, range split, single-page extraction, reorder and delete, and the first page’s rotation after rotate-all. Store-level checks reproduced the stale-page replacement and first-undo behavior. These are narrow checks on simple input. Other implementation results below follow UI handlers to the processing or mutation path. Historical browser observations are identified separately. No current end-to-end or physical-device pass was performed.

## How a document moves through the product

| Step | Implementation | Product consequence |
|---|---|---|
| Open | Home drop/picker → MIME and 100 MB checks → arrayBuffer → pdfStore.setFile → /editor. Editor has a second picker. Direct entry without bytes redirects home. | In-memory session. Reload loses work. Filename, history, overlays, page index and render job lack a common replacement boundary. A missing MIME can reject an otherwise valid PDF. |
| Read | renderer.renderPDFProgressive copies bytes for the bundled PDF.js worker, renders at scale 2 and thumbnails at 0.3, cleans each page and destroys the document after the pass. addPage appends two blob URLs and increments pageCount. | First page can appear early. The displayed count grows with rendered pages. All page bitmaps are eventually retained. Source page count and cache occupancy represent different facts. |
| Mark up | Canvas initializes Fabric over a page bitmap. Pointer overlay handles placement, shape drags and erase. Fabric owns paths, editable IText and object handles. Fabric JSON is stored by numeric page index. | Original glyphs, vectors, links and form widgets have no interactive editing surface. A change in page order requires remapping overlays. |
| Inspect | editorStore owns active tool, defaults, zoom and a selection indicator derived from object.toString(). Toolbar, Sidebar, BottomToolbar and PropertiesPanel interpret these separately. | The indicator can show that something is selected. It cannot serve as a persistent object ID or describe mixed properties. |
| Preview | ScrollView overlays the still-mounted editor and composes marked pages offscreen using compositePage. Clicking Edit returns to that page. PageStrip navigates using source thumbnails. | Useful reading mode. Thumbnail appearance can lag edits, and recomposition cost grows with marked pages. |
| Export | EditorPage.handleExport snapshots the current canvas, repurposes it for each rendered page, reapplies stored JSON, collects PNG data URLs and calls engine.exportAnnotatedPDF. It supplies dimensions divided by render scale. | Correctly accounts for per-page nominal sizes. The new image-only PDF loses selectable text, links, live fields, vector detail and document structure. Restoration happens on the success path. |
| Process file | FileToolsPanel and standalone routes feed bytes to engine helpers, then download. PageStrip delete explicitly downloads a copy without that page. | A file command inside an annotated session can exclude every unsaved overlay. The editor still shows the previous page order after the download. |

## Feature inventory

Classes are **1 Working** for a connected implementation within its stated scope, **2 UX** for working behavior that needs interaction changes, **3 Partial** for incomplete or inconsistent behavior, **4 Missing** for absent product functionality and **5 Architecture** for a capability requiring a new subsystem. “Working” below is source-traced unless singled out in executed checks. Rows distinguish visually similar operations with different output semantics.

| Feature | Class | What the reachable workflow does |
|---|---|---|
| Insert and edit new text | 2 | Text Box → tap → IText with selected placeholder and inline editing. Family, size, bold, italic, underline, color and opacity configure placement. No paragraph-width or line-spacing inspector. |
| Edit original text or replace original image | 5 | Source is a background bitmap. No mapping from a selection to PDF operators, embedded font subsets or image resources. |
| Insert image | 2 | Image Stamp reads the upload, places a Fabric image at the viewport center and selects it. Use handles to move, scale and rotate. Precise numeric geometry, cropping and replace-in-place are absent. |
| Remove image background | 2 | ImageStamp and signature upload expose lazy IMG.LY processing, progress and conversion to a transparent image. First-use assets and device memory affect availability. Inference was not exercised here. |
| Select, move, resize, rotate new objects | 2 | Fabric active object and multi-selection handle interaction. Mobile selection strip supplies Delete, Duplicate and Done. CHANGELOG records single and multi-object duplication checks. Original page objects are outside this selection model. |
| Align, distribute, snap, change stacking order | 4 | Overlay draw order exists. No user command for precision arrangement or layer traversal. |
| Rectangle, circle, ellipse, line | 1 | Pointer down creates the shape, move changes geometry, release selects it. Shape defaults include fill, stroke, width, dash and opacity, where applicable. |
| Arrow | 3 | Group creation is wired. Drag update uses absolute horizontal distance for scale and fixes vertical scale, so the gesture does not encode arbitrary arrow direction. |
| Pen and object eraser | 2 | Pencil, spray and circle brushes consume width/color/opacity. Erase hit-tests and removes overlay objects while dragging. It cannot erase pieces of the source page. |
| Highlight region | 2 | Click places a colored translucent rectangle with adjustable defaults. User resizes it to cover a region. |
| Text-range highlight or underline | 4 | No selectable source text layer, range anchor or native markup writer. Underline on newly inserted IText is a font property. |
| Inspector for existing selections | 3 | Tool defaults are implemented. Selection does not populate the panel with the current object’s style, border or opacity. |
| Clear annotations | 3 | Toolbar “Clear All Annotations” clears the active page, writes its JSON and bypasses the history push. Scope and reversibility are unclear. |
| Thumbnails, next/previous, scroll preview | 2 | PageStrip buttons switch page; ScrollView presents a continuous preview with edit entry points. No searchable outline or direct page-number entry found. |
| Zoom and fit | 3 | Desktop steps and reset, mobile presets, pinch/double-tap, initial width estimate. Desktop Fit to Page sets zoom to 1. Initial calculation uses fixed panel estimates. |
| Reorder and delete pages | 3 | File panel arrows and page selection call tested byte helpers. Thumbnail trash also writes a copy. Active document and overlay history do not follow the operation. |
| Rotate | 2 | File tools write page rotation into a download. Standalone route rotates all pages. No integrated rotate-and-continue transaction. |
| Insert blank/imported page at position | 4 | Whole-file merge exists. No insertion point in the active page sequence. |
| Merge | 2 | Standalone accepts ordered files, calls mergePDFs. Editor appends an uploaded file to original bytes. mergeSpecificPages exists in the engine without a corresponding selective merge UI. |
| Split and extract | 2 | Standalone supports a single page, range or every N pages. Editor exposes a range. Multiple results can trigger multiple downloads. |
| Crop pages, resize paper, metadata inspector | 4 | No user actions for page boxes, physical dimensions or document metadata. Resizing an overlay is unrelated. |
| Draw, type, upload signature | 2 | SignaturePad captures ink, renders typed names or accepts an image. Placement adds a movable image. Signature appearance survives flattened export. |
| PDF form filling / form authoring | 4 | Users can overlay text and a signature visually. Widget values, tab order and field creation have no connected workflow. |
| Certificate signatures and validation | 5 | Image placement provides no certificate identity, incremental signing or verification. |
| Comments, replies and review status | 4 | No note model, author, anchor, thread, review list or interoperable comment export. |
| Search and bookmarks | 4 | Page browsing exists. No source-text extraction/indexing UI or outline navigation. |
| Watermark | 2 | Standalone and panel routes draw text with pdf-lib on original pages. Engine embeds Helvetica, so a general font-family option cannot guarantee matching output. |
| Headers, footers and page numbering | 4 | Watermark draws repeated text. No margin-aware layouts, ranges or per-page numbering templates. |
| Black box / secure redaction | 2 / 5 | Redact places a movable dark rectangle. Raster export bakes the visible page, while byte-based actions can export the uncovered source. No apply-and-sanitize workflow or verification across hidden content. |
| Editor PDF export | 3 | Flattened page images are implemented. Export iterates available pages during progressive loading and uses the live canvas. No source-preserving export choice, completeness gate or isolated failure recovery. |
| Compress | 2 | Rasterizes pages to JPEG at selected quality then constructs a PDF. A text-heavy source can grow. Search, vector fidelity and interactivity are lost. |
| Increase size | 3 | Repeatedly embeds padding or extends metadata and saves until near target. Progress depends on growth per iteration. Project notes flag a rewrite. |
| Image → PDF / PDF → image | 2 | Images become one page each. Engine embeds JPEG or PNG; broad image input needs validation or normalization. Standalone PDF-to-image offers format/scale and page download. Editor uses original pages and multiple PNG downloads. |
| Office conversion, OCR | 5 | Neither has a conversion engine or user workflow. Scans can be viewed and marked visually. |
| Undo/redo | 3 | Global 50-entry stack of after-edit JSON. First undo returns the state just pushed. Restoration targets the active canvas with the snapshot’s background without navigating or persisting the restored state for that page. |
| Shortcuts and quick actions | 3 | Window listeners handle Ctrl/Cmd+S export, Z undo, Y redo, Escape select, Delete/Backspace removal. Text editing has a delete guard. Focus in other inputs and platform redo variants need consistent arbitration. |
| Empty, loading, failure and completion states | 3 | Home drop zone, page counters, spinners, transient toasts and export overlay exist. A parse error suggests corruption even for other failures; partial renders and interrupted downloads lack persistent recovery. |
| Responsive workspace and accessibility | 3 | Desktop tool tree/right panel; below md, bottom slots and sheets, separate fixed overlays for signatures/images. Some controls have accessible names, safe-area padding and coarse-pointer sizing. Bitmap content lacks a navigable text/object equivalent. |

## Priorities grounded in failure modes

1. **Document/output integrity.** Atomic document replacement and per-document job tokens first. Block partial exports using actual source count, flush active text edits, build from an immutable revision and restore safely on cancellation. Explain when a tool uses the original. Smoke-test A → B and replacement during render.
2. **Undo is a correctness issue.** Record before and after once per gesture, including clear, text commit and page changes. Apply to a stable page ID, synchronizing store and visible page. Check first undo, cross-page undo, undo then export, redo branch invalidation and history after opening B.
3. **Naming carries a privacy consequence.** Rename the current Redact interaction “Cover area.” A user covering an account number and then using Compress can obtain a PDF from the original, uncovered bytes. Offer a separately validated redaction workflow only after output verification is feasible.
4. **Selection and fit are the first visible faults to fix.** A selected object’s color control should read and change that object. Fit should measure the space left after panels open, and both page edges must remain reachable at high zoom. Hard-coded panel widths and CSS scale complicate this.
5. **Device evidence is incomplete.** Historical emulation found centered pages at small widths with dummy.pdf and research.pdf. HMR interrupted parts of selection/tool-switch testing. AGENT_NOTES calls for Android Chrome, pinch anchoring, keyboard viewport handling, pen/pinch suppression and landscape work. The reports do not establish physical-device success.

## Architectural disposition

Two small details illustrate the cost of disconnected controls. Sidebar offers Draw, Type and Upload Signature separately, yet SignaturePad initializes its tabs to Draw on mount. Choosing Type does not select the matching tab. During first-page loading, the saved 375 px capture shows “dummy.pdf” in the document bar and “Upload a PDF to get started” on the canvas at the same time. That frame establishes an ambiguous loading state; it cannot establish whether the finished page rendered correctly. [Archived mobile capture](.playwright-mcp/mobile-dummy-after-fix.png)

Keep Next.js client routes and dynamic imports, the local PDF.js worker and byte-copy discipline, pdf-lib page operations, Fabric factories and pointer support, the Zustand domains, reusable sheet/dialog controls, and blob URL disposal. Use the existing offscreen compositor as a seam for export. Refactor the editor page’s orchestration, event capture, page-index identity, tool/default/selection bindings and file operations. Add document sessions, transactional history, page-space geometry and export capability checks. These changes target the boundary between the original PDF and the user’s edits.

The home screen uses a glow-heavy dark marketing treatment, while the editor mixes white chrome, dark panels, red controls and legacy teal tokens. Tailwind and existing primitives suffice for a quieter document workspace. A wholesale design-system or rendering-library migration would leave the document identity and export bugs intact.

See the [competitor evidence](COSMICPDF_COMPETITOR_RESEARCH.md), [proposed workspace](COSMICPDF_REDESIGN_VISION.md) and [delivery gates](COSMICPDF_REDESIGN_ROADMAP.md).
