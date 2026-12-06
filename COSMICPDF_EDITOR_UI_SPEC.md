# CosmicPDF editor UI specification

**Proposed direction C · Hybrid workspace.** The default view gives the document most of the screen. A quick selection bar handles common edits; exact values live in an inspector that opens on request. This is a target interaction specification. The release gates in the [component mapping](COSMICPDF_COMPONENT_MAPPING.md) determine when each action becomes available.

## Component hierarchy and ownership

| Parent | Children in reading order | Owns |
|---|---|---|
| Editor workspace | Skip to document, Document header, Task toolbar, Workspace body, View controls, status announcements | Reading order, layout and active session identity |
| Document header | File/Open, filename, session status, Undo, Redo, Export | Document-level commands. A truncated filename exposes its full accessible name. “Changes in this tab” signals volatile edits. |
| Task toolbar | Select, Pan, Text, Image, Area highlight, Insert, Mark up | Placement intent and its defaults. Insert groups Text, Image and visual Signature. Mark up groups area highlight, pen, shapes, eraser and Cover area. |
| Workspace body | Navigation rail, navigator, document surface, inspector | Panel allocation. Pages and Objects share the navigator; Find is a later, gated destination. |
| Pages navigator | Page number, thumbnail list, page actions, Organize | Current location and explicit page selection. Current page and selected set have distinct indicators. |
| Document surface | Active page or reading preview, overlay objects, selection toolbar, organizer grid when invoked | Coordinates, placement and gestures. Organizer temporarily occupies the center; Done restores the prior view and logical page. |
| Inspector | Scope heading, style section, geometry section, arrangement, pin/close | Selected-object properties or clearly named placement defaults. Example headings: “Text on page 2”, “3 objects”, “New text defaults”. |
| View controls | Previous, page field and total, Next, Read/Edit, zoom %, Fit width, Fit page | View state only. Zoom never changes document dimensions. |
| Transient surfaces | Tool menus, asset picker, one mobile sheet, export dialog, inline error/status | Return focus to opener. Long-running progress stays available after transient notifications disappear. |

### Selection contract

Select placement tools from the same list on every device. A page click places text and opens inline typing; dragging creates a shape or area highlight. Image and visual signature use a placement preview. Escape cancels pending placement. One-shot placement selects the result; ink and eraser remain active for repeated gestures. A pointer press in Select on blank space clears selection. Pan changes the viewport without editing. Clicking source page content does not select it as a Fabric object.

| Scope | Quick controls | Full properties and commit rule |
|---|---|---|
| Added text | Bold, text color, Duplicate, Properties, More | Family, size in pt, style, color, opacity, X/Y, rotation. Width/line spacing only with a tested text-layout adapter. Text edits commit on leaving inline editing; preserve IME composition. |
| Image or visual signature | Aspect lock, Duplicate, Properties, More | X/Y, width, height and angle. Locked resize preserves ratio. Numeric angle is clockwise in the displayed page orientation. |
| Shape or area highlight | Fill/color, opacity, Duplicate, Properties, More | Applicable stroke, dash, geometry and stacking. Suppress border controls for the area highlighter if its type has no editable stroke. |
| Multiple added objects | Selection count, Properties, More | Only shared writable fields. Show “Mixed” for differing values. Changing a mixed field applies it to every selected item as one history step. |
| Page selection | Page count, Rotate, Move, More | Move before/after, extract copy, delete with undo. Changing page selection clears object selection. Gate structural edits on working-document support. |
| Placement defaults | Active tool name and relevant preset | Changes apply to the next placement. Selecting an existing object binds properties to that object. A pinned inspector with no selection shows page information unless a placement tool is active. |

Positions use **points** relative to the displayed crop box, measured from its upper-left corner to the unrotated object frame’s upper-left reference, with clockwise angle about the frame center. Label coordinate units and rotation reference. Round display to 0.1 pt and 0.1°; keep stored precision. Reject non-finite entries and dimensions ≤0 inline. Enter commits a valid numeric field, Escape restores its prior value. A slider previews continuously and commits once on release. Moving the panel or changing zoom never creates a history step.

## Layout geometry

All dimensions are CSS px at normal browser zoom. Breakpoints describe available workspace width, independent of operating system or input device.

| Width | Shell and panels | Responsive rules |
|---|---|---|
| ≥1200 | Header 52 high, tools 44, rail 56 wide, footer 32. Expanded navigator **replaces** rail with 216 wide; inspector 288. Page surround 24 minimum when fitted. | Both docks allowed with ≥640 remaining canvas width. Default rail collapsed, inspector closed. At 1440 the idle canvas is 1384 wide. |
| 768–1199 | Header 52, tools 48, rail 48, footer 36, surround 16. Navigator 200, inspector 272. | At most one dock. If the requested dock would leave <560 canvas width, present it as a dismissible overlay instead. Keep direct Text and Image; move Area highlight into Mark up first if labels will collide. |
| <768 | Header 48, one bottom tool row 56 plus safe-area inset, 8 page surround. No side rail. Compact view controls 36 above tools. | Header keeps filename and Export; File menu includes Open and history when controls cannot fit. Bottom row shows Select, Text, Mark up, Pages, More. More includes Pan, Image, Signature, Objects and File utilities. One sheet up to 70% of the visible viewport with scrollable body. |
| Phone selection or software keyboard | Selection replaces bottom tool row with Done, quick style, Properties, More. Header remains reachable. | While typing, collapse view controls and move formatting above the keyboard if space permits; otherwise expose it through a single Format action. Scroll caret into view. In short landscape use page/zoom menu in header to reclaim the footer height. |

If adding a dock violates the width budget, the most recently requested panel wins; retain the other panel’s selected page and scroll position. On enlargement, restore only explicitly pinned panels. Measure fit from the actual document viewport after chrome and safe areas settle. Fit page takes the smaller of available-width and available-height scales; Fit width uses available width. A manual zoom retains scale around the viewport center or pinch midpoint. Panning must reach every page edge. On touch, delay ink commitment until a two-finger navigation gesture can be distinguished; pointer cancellation discards the uncommitted gesture.

Selection toolbar height 36 on fine pointers; anchor 8 above the selection, flip below on top collision, then dock inside the viewport if both positions overlap content or controls. Hide it while typing or dragging handles. Desktop button hit area ≥32 × 32; coarse pointers ≥44 × 44. Allocate larger touch rows if required at any breakpoint. Overflow actions move to labeled menus in a stable order. At 320 px use five equally sized bottom slots and collapse zoom options behind a single labeled control.

## Visual system

Use the existing application sans family (Plus Jakarta Sans) for chrome, with system fallback. PDF content and authors’ chosen overlay fonts keep their own typography. Numbers in page, zoom and geometry fields use tabular figures when available.

| Role | Size / line height | Weight |
|---|---|---|
| Dialog title | 20 / 28 | 600 |
| Document name, inspector heading | 16 / 24 | 600 |
| Controls, field values, body | 14 / 20 | 400 body, 500 actions |
| Group headings and captions | 12 / 16 | 600 headings, 500 captions |

Spacing scale: 4 between icon and label, 8 between related controls, 12 within compact panels, 16 between property groups, 24 between sections, 32 for spacious empty states. Use 1 px separators, 6 px control radii and 10 px panel radii for floating surfaces. Page edges are square. Use shadows only to distinguish a floating surface from the page.

| Token | Value | Role |
|---|---|---|
| surface / canvas / paper | #FFFFFF / #E8EDF2 / #FFFFFF | Chrome, document surround, blank page |
| text / secondary text | #182431 / #475569 | Labels, values, status |
| divider / control outline | #D6DDE5 / #64748B | Structural rules, identifiable input boundaries |
| accent / hover / pressed | #15599B / #10497F / #0D3A66 | Primary action with white text |
| selected surface / selection line | #E5F1FD / #15599B | Active tool background and object bounds |
| focus | #174EA6 | 2 px outer ring with 2 px contrasting offset |
| danger / warning / success | #A61B26 / #795000 / #17643B | Destructive action, caution, completion with text and icon |
| muted surface / disabled text | #F1F4F7 / #596777 | Inactive controls and explanatory labels |

Default controls have a readable label or accessible name. Hover adds surface tint and a delayed tooltip on fine pointers. Pressed gives immediate visual feedback; active tools also use a persistent indicator and pressed semantics. Selected objects have handles, while a current page has a location indicator and selected pages have checkmarks. Busy actions show a verb and progress; repeated activation cannot launch a second job. Disabled actions explain a temporary precondition inline. Omit unshipped features entirely from the production catalog. Verify contrast on actual surfaces and in forced-colors mode; honor reduced motion.

## Keyboard and focus

Tab traverses header, tool group, navigation, document, inspector and footer; Shift+Tab reverses. Arrow keys navigate enabled items within a toolbar. Enter/Space invokes. A skip link focuses the document. Objects navigator exposes named items such as “Image 2, page 3” with Select, Arrange and Delete. For keyboard placement, Enter on the focused page places the pending item at the visible page center, then arrows nudge 1 pt (Shift 10 pt). Supply keyboard-sized presets or numerical geometry for gestures requiring a drag.

Ctrl/Cmd+Z undoes the last document command and Shift+Ctrl/Cmd+Z redoes; Ctrl+Y is a Windows alternative. Ctrl/Cmd+S opens Export. Do not intercept browser Find until a document Find exists. Shortcuts must yield to input fields, native text undo, IME composition and active dialogs. Escape exits the innermost layer first. Dialogs and modal sheets contain focus, close on Escape where safe and return focus to their trigger or logical successor. Announce changed selection and completed commands once. After page deletion focus the nearest remaining thumbnail. A selection change never steals the typing caret.

## Document and job states

| Situation | Visible response and recovery |
|---|---|
| No document | Home Open PDF/drop target, supported input and current size limit. Returning directly to /editor with no session routes to Open. |
| Opening | Keep filename and “Opening…” consistent across header and canvas. Show indeterminate progress until count is known; then “Preparing page 4 of 18”. Enable local edits on a ready page. Export waits for complete revision availability. |
| Dirty session or replacement | “Changes in this tab”. Open another file offers Export copy, Discard and open, or Keep editing. If exporting as part of replacement fails, retain the old session. |
| Empty selection / empty search | Inspector shows page information. For a supported Find with zero results show query, searched scope and clear action. A scan can still receive area marks. |
| Unsupported/corrupt/protected file | State the identified limitation and offer Choose another file. If the reason is unknown, say “Couldn’t open this PDF”. Offer password entry only after a supported password path exists. |
| Partial render or resource failure | Identify affected page and offer Retry or Open another. Keep valid edits. Never report a partial download as complete. |
| Invalid edit | Keep value and field focus, explain allowed range inline, offer Escape to revert. |
| Exporting, canceled, failed, completed | Show scope and progress when measurable. Cancel discards partial output; failure retains document and offers Retry. After invoking browser download say “Download started”. Never assert a disk write or durable draft. |

## Export contract

| Output | What the reader receives | Availability and proof required |
|---|---|---|
| **Flatten to page images** | Each exported page is a composite bitmap inside a new PDF. Visible source and marks become pixels. Source text selection, links, editable fields and independently editable annotations are lost. | Existing editor path. Completeness, current-edit flushing and failure-safe export require the roadmap integrity fixes. Show filename, all-page count and fidelity summary before Download. |
| **Keep source pages with visual overlays** | For validated inputs, retain original page content and add drawing operations or a transparent image of *only* the marks. Existing source text can remain searchable. Bitmap overlay text has no searchable text layer. Overlays drawn as page content have no independent comment identity. | Proposed writer. Require readback of source text, page boxes and alignment on rotated/cropped fixtures, plus independent reader checks for every advertised retained feature. Gate unsupported documents and object types. |
| **Export native PDF annotations** | Supported marks are encoded as PDF annotation objects with subtype-specific geometry, appearance and metadata. A compatible reader can identify, list or edit them according to subtype and reader support. | Separate future serializer. Verify annotation dictionaries, quadrilaterals for text markup, appearance, page anchor and reader round trip. Qualify editability per subtype. Visual similarity and source-text retention do not demonstrate interoperability. |

Offer only validated outputs. If a future writer cannot represent a selected mark, explain which page and mark are affected and offer an explicitly chosen flattened copy or return to editing. Never silently change modes. Original-byte utilities such as Rotate original or Compress original belong in File with a statement that session marks are excluded. Label a black rectangle “Cover area”. A visual overlay can leave covered source text recoverable. None of these modes carries a secure redaction or signature-validity guarantee.

## Five approval walkthroughs

1. **Add and format text.** On page 2 choose Text, click beside a clause, type “Approved” and leave inline editing. The selected text bar shows Bold; apply it, open Properties and set 12 pt. Confirm “Text on page 2”. Deselect and insert another label: its defaults have not changed. Undo size once, redo, switch pages and return. The current product supports inserted IText; selection-bound styling, point conversion and reliable history are release gates.
2. **Insert and manipulate an image.** Choose Image, select a local PNG, cancel or place the preview at the intended page position. Set width to 72 pt with aspect lock on and rotate 15°. Press Right once to move 1 pt. Verify dimensions survive a page switch and export at the same position. Current image placement is centered; point placement, numeric transforms and lock interaction are proposed.
3. **Highlight and annotate.** Choose Mark up → Area highlight and drag over one row of a scanned table. Add an arrow pointing to the total and a text label “Check subtotal”. Undo the label independently; export a flattened proof and verify the row is marked. Today’s highlighter is a click-placed Fabric rectangle; drag placement is a UI improvement. This flow needs neither OCR nor portable comments. A later text-range highlight or anchored review note requires text geometry and the native annotation gate for interoperable output.
4. **Reorder and rotate.** Start with pages A/B/C and a mark on B. Open Pages → Organize, select B, choose Move before A (or drag), then Rotate clockwise. Done returns to B at its new position. Undo rotation and move separately. Reopen an export and verify B retains its mark, orientation and page size. Until stable IDs, transforms and history pass this test, keep only explicitly scoped original-file copy commands.
5. **Export with a stated promise.** After marking page 2 of a three-page text PDF, open Export via header or shortcut. Read “Flatten to page images”, all three pages and the loss of text selection/links/fields. Choose Download. Reopen independently; verify order, dimensions and visible mark, then confirm source text cannot be selected. Inject an export failure and retry without losing the edit. When a source-overlay writer qualifies, repeat with a searchable source sentence and verify the added visual mark does not become a comment. Enable a native annotation choice only after a reader can enumerate the promised mark subtype.

[Direction comparison](COSMICPDF_DESIGN_DIRECTIONS.md) · [Delivery sequence and component ownership](COSMICPDF_COMPONENT_MAPPING.md)
