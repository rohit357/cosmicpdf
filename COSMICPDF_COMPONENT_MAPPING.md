# CosmicPDF component mapping and incremental delivery

**Implementation boundary.** The proposed hybrid shell can reuse the current Next.js route, React components, Fabric canvas, local PDF.js worker, pdf-lib helpers and Zustand stores. Move controls after establishing reliable session and command ownership. The component names below describe proposed responsibilities; they are not existing files unless linked.

## Current components and proposed ownership

| Existing file | Decision | Responsibility after redesign and dependency |
|---|---|---|
| [Editor route](src/app/editor/page.tsx) | Refactor orchestration | Keep client entry, dynamic imports, guard and edit/read composition. Delegate session replacement, undo/redo and export to session-scoped actions. Route composes the shell. Keep the active Fabric canvas mounted during reading where safe. |
| [Home](src/app/page.tsx), [Toolbar](src/components/editor/Toolbar.tsx) | Reuse open inputs; redesign header | Both pickers enter the same guarded open flow. Split current toolbar by scope: document header gets File, name, status, history and Export; view footer gets navigation/zoom. Replace window-level export handling with scoped command dispatch. |
| [Sidebar](src/components/editor/Sidebar.tsx), [tool panel rules](src/lib/editor/toolPanels.ts), [tool types](src/types/index.ts) | Redesign navigation; extend shared definitions | Move tool groups into one catalog consumed by desktop and touch. Left rail is for Pages, Objects and eventually Find. An active placement tool remains distinct from an open panel or a command that immediately executes. |
| [BottomToolbar](src/components/editor/BottomToolbar.tsx), [UI store](src/store/uiStore.ts) | Reuse sheet mechanics; redesign slots | Implement compact row, selection replacement and one open sheet. Centralize active panel, pin and view state. Breakpoint changes preserve selection and focus; a hidden desktop panel cannot intercept phone input. |
| [Canvas](src/components/editor/Canvas.tsx) | Reuse interaction surface; refactor event boundaries | Keep pointer support, canvas lifecycle and page backgrounds. Publish typed selection and gesture completion. Add measured fit, coordinate conversion, drag-to-highlight and guard pen/pinch. Avoid firing a separate history entry for each move or each UI listener. |
| [Fabric manager](src/lib/canvas/fabricManager.ts), [element factories](src/lib/canvas/elements.ts), [active canvas registry](src/lib/canvas/canvasRegistry.ts) | Reuse helpers | Keep creation, serialization, brushes, duplicate and delete. Adapt live Fabric objects to IDs, type capabilities and document-point values. Registry remains a bridge for the current canvas; commands must verify session and page identity before applying asynchronous results. |
| [PropertiesPanel](src/components/editor/PropertiesPanel.tsx), [editor store](src/store/editorStore.ts) | Redesign binding; reuse inputs | Preserve existing tool default fields. Bind the inspector separately to selected objects, mixed values or page selection. Replace object.toString() selection identity. Keep transient editing and zoom distinct from persisted geometry. |
| [SelectionContextBar](src/components/editor/SelectionContextBar.tsx) | Extend | Reuse selection actions; share one action model between desktop anchored bar and mobile dock. Add scope label, quick style, Properties and collision handling. Send duplicate/delete to transaction owner. |
| [ImageStamp](src/components/tools/ImageStamp.tsx), [SignaturePad](src/components/tools/SignaturePad.tsx), [background remover](src/lib/bg-removal/remover.ts) | Reuse acquisition and processing | Keep local upload, capture and optional background processing. Open the requested signature tab. Return the prepared asset for page placement. Place once, select and restore focus. Cancel frees unplaced resources. |
| [PageStrip](src/components/editor/PageStrip.tsx), [ScrollView](src/components/editor/ScrollView.tsx) | Reuse thumbnails and reading view; redesign navigation | Share current logical page and thumbnail view between navigator and organizer. Keep source thumbnails labeled by page; invalidate derived previews after edits. Preserve scroll-to-edit entry. Scope current thumbnail deletion as a copy operation until integrated deletion ships. |
| [FileToolsPanel](src/components/editor/FileToolsPanel.tsx), [standalone tools](src/app/tools) | Rehouse existing workflows | Preserve routes and reachable operations. Separate original-file downloads from actions on the working revision. Share validators and result descriptions. Integrated operations call the page transaction path once available. |
| [PDF store](src/store/pdfStore.ts), [history store](src/store/historyStore.ts) | Refactor | Scope original bytes, page IDs, overlays, expected page count and job revision to the open session. Preserve URL disposal. Store before/after or inverse transactions, coalesce gestures, clear redo after branching. Undo/redo restore canonical store and visible canvas together. |
| [PDF renderer](src/lib/pdf/renderer.ts), [PDF worker](public/pdf.worker.min.mjs) | Preserve | Keep copied byte buffers, progressive render, cleanup and local worker. Add session cancellation/late-result rejection. Treat authoritative page count independently of rendered cache entries. |
| [Compositor](src/lib/canvas/composite.ts), [PDF engine](src/lib/pdf/engine.ts), [export utilities](src/lib/pdf/exporter.ts) | Reuse within actual contract | Editor export currently lives in the editor route and calls engine.exportAnnotatedPDF. Offscreen composite includes background plus marks and suits flattened output. A source-overlay writer needs a separate marks-only render or translated primitives. The PDF helpers can transform original bytes; attaching them to UI does not update a working revision. |
| [UI primitives](src/components/ui), [global styles](src/app/globals.css), [layout](src/app/layout.tsx) | Reuse, retheme editor scope | Use existing buttons, sheets, dialogs, slider, scroll area, tabs, tooltips and typography. Align toast/status ownership between the current toast components and uiStore. Keep persistent failures and export consequences inside the relevant surface. |

### Placement of the existing tools

| Destination | Actions |
|---|---|
| Select and navigation | Select; proposed Pan; current Edit/Scroll modes become Edit/Read; page movement and fit in footer |
| Insert | Text, Image stamp, Draw/Type/Upload signature. Remove background within image preparation, reachable from its existing entry. |
| Mark up | Area highlight, Pen (pencil, spray, circle), object eraser, rectangle, circle, ellipse, line, arrow, Cover area (current Redact). Underline on inserted text remains a text style. |
| Pages | Current thumbnail navigation. Later gated in-session reorder, rotate, delete, insert and extract. |
| File → Original-file tools | Merge, split, rotate, reorder, delete pages, watermark, compress, increase size, PDF to image and image to PDF. Image to PDF takes separate image inputs; label the input per tool. Retain standalone routes where they exist. |
| Selection / page actions | Duplicate, delete selected object, clear marks on current page. Show scope and a reliable undo path for destructive edits. |

## New components and nonvisual responsibilities

Suggested locations are for later implementation. Small controls may live beside their parent; a component boundary does not require a new package or store.

| Proposed owner | Inputs → outputs | Where it belongs |
|---|---|---|
| DocumentHeader, TaskToolbar, ViewControls | Session status and command availability → open/export/history/tool/view intents. All three use the same catalog as BottomToolbar. | Split existing Toolbar and Sidebar under src/components/editor. |
| PageNavigator and PageOrganizer | Stable page refs, selection set, previews → go to page, move, rotate, extract, finish. Grid/rail share thumbnail rendering and keyboard alternatives. | Extend PageStrip; add organizer alongside it. |
| ObjectsNavigator and contextual inspector | Ordered descriptions and typed selection → select, focus, update common property, reorder. Announce mixed values and unsupported operations. | New navigator beside PropertiesPanel; extend its existing panel/sheet variants. |
| ExportDialog | Immutable revision, supported modes, preflight findings, expected count and job status → explicit mode choice, download, cancel or retry. No writer logic in dialog. | New component using existing dialog/status primitives. |
| Command catalog and selection adapter | Tool definitions, focus context and Fabric selection → consistent labels, enabled actions, typed property bindings and mutations. Pointer, keyboard and menus dispatch the same command. | Extend src/lib/editor/toolPanels.ts or place adjacent modules; selection adapter consumes fabricManager. |
| Session actions and page geometry | Original bytes/page refs, edit intent and viewport transform → one revision, an undo record, transformed geometry and invalidation plan. Render jobs carry session IDs. | Extend current stores and add a small geometry module near the canvas/PDF boundary. Keep React layout out of document state. |
| Export job and format-specific writers | Frozen revision and qualified capabilities → PDF bytes or a recoverable reason. Job owns scratch canvases, cancellation, URL cleanup and download handoff. | Add orchestration beside src/lib/pdf. Reuse engine and offscreen primitives. A future native annotation writer has its own subtype tests. |

## Incremental approval and release gates

| Slice | Visible change | Dependencies, verification and fallback |
|---|---|---|
| 1. Document correctness | Open A or B with a consistent name, canvas and history; accurately scoped copy commands; reliable flattened export. | Verify first undo, cross-page undo, replacement during render, current inline text, mixed page sizes and failed-export retry. Block incomplete output. Current UI can host this slice. |
| 2. Shell and navigation | Hybrid header, named task menus, responsive sheets, Pages navigator and measured fit. | Route every existing action through shared labels/availability. Compare legacy tool reachability; test 320, 375, 768, 1024 and 1440 px, zoomed browser UI and physical keyboard. Keep existing placement/default behavior clearly labeled until slice 3. |
| 3. Object editing | Typed quick bar, selection inspector, Objects list, precision geometry and point placement. | Require stable IDs and single-command edits. Verify duplicate on multi-selection, style isolation, transforms at multiple zooms, focus return and one-finger ink/two-finger pan on real devices. |
| 4. Page assembly | Working-document grid and reversible rotate/reorder. | Require stable page identities and transforms through rotation/crop. Mark page B, rotate and reorder it, undo and export. Compare page order, dimensions and mark coordinates in a second reader. Keep original-file copies explicitly separate. |
| 5. Format qualification | Add a source-preserving visual overlay choice only for qualified cases. A later native annotation choice has a separate gate. | For source overlays test untouched text extraction, overlay appearance, clipping and geometry, and each claimed preserved interactive feature. For native annotations inspect subtype and page references, then list/reopen and edit supported annotations in independent readers. A flattened visual comparison alone cannot qualify either writer. |
| 6. Wider workflows | Optional Find, semantic text markup and review. | Require a text/anchor model for applicable features. Test scans, rotated text and non-Latin text before advertising support. Hide unavailable commands. |

**Design approval checklist.** Agree on direction C and the proposed direct tools; approve the page/object/default scopes, responsive overflow rules and five task outcomes; accept flattened-only launch wording and separate qualification of the two future writers. The first engineering slice then has a concrete exit condition before a shell change is released.

[Workspace comparison](COSMICPDF_DESIGN_DIRECTIONS.md) · [UI behavior and export contract](COSMICPDF_EDITOR_UI_SPEC.md) · [Approved redesign roadmap](COSMICPDF_REDESIGN_ROADMAP.md)
