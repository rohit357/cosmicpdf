# CosmicPDF workspace directions

**Decision requested: approve C, the hybrid workspace, for incremental design and delivery.** It keeps Text, Image and Area highlight visible on a wide screen while reserving full-height panels for the moment someone needs pages or exact values. B is faster for sustained precision work. A gives a first-time user the most explanation. Approval would select a workspace and interaction contract; capability releases have their own evidence gates.

All three proposals use the same document and tools. The underlying distinction is where a user looks to act: a labeled task panel in A, a persistent instrument panel in B, or a short command bar and the selection itself in C. Their precedents are the workflow sets in PDF Expert, the selection inspector in Foxit and PDF-XChange, the Nitro page organizer and Drawboard’s compact presets. [Approved competitor research](COSMICPDF_COMPETITOR_RESEARCH.md) · [Current product constraints](COSMICPDF_PRODUCT_AUDIT.md)

## A · Guided professional workspace

A reviewer opens a contract, chooses a named task and sees a short panel of labeled operations. The task panel stays put while the reviewer works down the document.

| Region | Proposed behavior |
|---|---|
| Document header | 56 px. Open, filename, changes in this tab, history and Export. Quiet white surface with a single primary export button. |
| Task toolbar | 48 px labeled tabs: Insert, Mark up, Pages, File. Each replaces the left panel. Insert shows Text, Image and Signature as labeled rows. Mark up groups area highlight, ink and shapes. Select remains visible between tasks. |
| Left navigation | 232 px open by default, initially Pages with numbered thumbnails. Choosing a task uses this same column; Pages restores the list at its last position. |
| Canvas | One centered page with generous margins. Preview opens a continuous reader. No tools float over body text while reading. |
| Inspector | On selecting an added object, a 288 px panel opens with its name, common style controls and expandable geometry. Explicitly choosing a placement tool shows its defaults. |
| Selection toolbar | A strip inside the inspector header holds Duplicate, Delete and Done. No floating palette. |
| Page and zoom controls | 36 px footer with page entry, previous/next, percentage and fit choices. |
| Devices | Desktop keeps labels and both columns when they fit. Tablet uses one side panel with a back action to return to the task. Phone uses a named task picker and full-width sheet; applying a tool returns to the page. Persistent footer condenses to page and zoom menus. |

**Trade-off:** new users can read the choices before acting, but switching between thumbnails and insertion tools displaces the left panel. Selecting an object also reduces page width.

## B · Precision workbench

A production editor arranging a packet sees the common tools, thumbnails and geometry fields simultaneously. The editor can select an image, change its angle, align it and move to the next page without opening a panel.

| Region | Proposed behavior |
|---|---|
| Document header | 44 px compact bar with filename, File, labeled history controls and Export. |
| Task toolbar | Two 36 px rows. Persistent groups for Select/Pan, Text/Image/Sign, Markup and Pages; lower row exposes group variants or the active selection’s operations. Icons have tooltips, shortcut hints and text group headings. |
| Left navigation | 184 px permanent thumbnail list. Select a thumbnail to target page commands, then drag or use Move before. |
| Canvas | Fixed work area between docks. Selecting content preserves the viewport dimensions. Focus canvas command temporarily hides both docks. |
| Inspector | 264 px permanent property grid. Blank selection shows document/page information; selection replaces this with style, X/Y, W/H, rotation and stacking. |
| Selection toolbar | The second row switches to duplicate, align, arrange and delete for a selection. The inspector keeps numeric fields in a fixed position. |
| Page and zoom controls | 28 px status bar includes direct page entry, zoom percentage and fit presets. Keyboard shortcuts mirror these actions. |
| Devices | Desktop favors fine-pointer density. Tablet uses larger hit boxes and a tabbed dock for Pages or Properties; row two can overflow. Phone becomes a tool drawer with category headings and a separate property sheet. Expert shortcuts remain available with an external keyboard. |

**Trade-off:** efficient for repeated operations and stable during selections. At laptop widths the two docks make a full page harder to read. On touchscreens the dense controls require substantial rearrangement.

## C · Hybrid workspace — recommended

A reviewer can read at full width, add a quick mark from a labeled button, then call up the same numeric inspector a production editor needs. Selection alone never opens a full-height panel.

| Region | Proposed behavior |
|---|---|
| Document header | 52 px. File/Open and filename at left; session status, Undo, Redo and Export at right. |
| Task toolbar | 44 px. Select/Pan, then Text, Image and Area highlight. Insert and Mark up menus expose the full groups, including the direct tools. File utilities live in File. Pages lives on the rail. |
| Left navigation | 56 px rail with Pages and Objects; Find appears when supported. Pages expands in place to a 216 px navigator with thumbnails and Organize. Closing it restores the reading width. |
| Canvas | One interactive page or continuous preview. Fit follows measured available space. Manual zoom preserves scale and the visible page anchor as panels change. |
| Inspector | On-demand 288 px panel, opened by Properties in the selection bar. Can stay pinned while switching objects on wide screens. Starts closed. |
| Selection toolbar | Compact bar outside the selected bounds with quick style, Duplicate, Properties and More. A docked position handles edge collisions. Actions reflect the selected object type. |
| Page and zoom controls | 32 px footer with page entry, previous/next, Edit/Read and zoom/fit. Pages grid handles structural edits and returns to the same page. |
| Devices | Desktop combines rail and optional inspector. Tablet keeps direct tools while reducing the number of open panels. Phone uses a labeled bottom bar and a single sheet. Selection actions replace the bottom tool row, freeing the page from floating controls. |

**Trade-off:** exact values take an extra action on first use. Pinning the inspector removes that cost on subsequent selections. Stable toolbar positions and labeled menus matter more here than a large set of customizable favorites.

## Comparable tasks and canvas budget

These are **predicted interaction counts**, not timings or usability-test results. Start each task independently with a PDF open in default desktop layout, Select active, page 1 visible, no object selected. A starts with Pages open, B with both docks, C with the rail collapsed. Each named button, menu choice, field focus, placement or drag is one action. Exclude typing, Enter and OS file-picker actions equally. Tasks use the target design with their prerequisite capability enabled.

| Task and endpoint | A | B | C |
|---|---|---|---|
| Place editable text and make it bold | 4: Insert → Text → place → Bold | 3: Text → place → Bold | 3: Text → place → Bold |
| Insert image and enter exact width | 4: Insert → Image → place → Width | 3: Image → place → Width | 4: Image → place → Properties → Width |
| Place one area highlight | 3: Mark up → Area highlight → drag | 2: Area highlight → drag | 2: Area highlight → drag |
| Rotate page 3 in the working document | 2: thumbnail → Rotate in Pages panel | 2: thumbnail → Rotate in page group | 3: Pages → thumbnail → Rotate in navigator |
| Download flattened copy, default settings | 2: Export → Download | 2: Export → Download | 2: Export → Download |

At **1440 × 900 CSS px**, subtracting persistent chrome gives the following canvas *viewport*, before internal page margins or scrollbars. A: 1208 × 760 idle, 920 × 760 with selection inspector. B: 992 × 756 idle and selected. C: 1384 × 772 idle and selected; 1096 × 772 with inspector, 936 × 772 with navigator and inspector. These are layout budgets. Actual page size depends on aspect ratio and zoom.

| Criterion | A · Guided | B · Precision | C · Hybrid |
|---|---|---|---|
| Discoverability | Highest for unfamiliar tasks; all group members are labeled | Common tools visible; icon identification requires learning | Common tasks labeled directly; deeper operations have named menus |
| Common task cost | Pays a task switch for most insertions | Fewest actions for precision and page work | Matches B on frequent marks; one extra step for geometry or pages |
| Canvas space | Task column always consumes width | Predictable, smallest idle viewport | Largest idle viewport; precise workspace can be pinned |
| Cognitive load | Low per panel; must remember which panel contains which tool | Highest simultaneous choice count | Small stable set; introduces a distinction between quick and full properties |
| Adding tools | Groups accept labeled rows; long panels eventually scroll | Rows fill quickly; additional groups compete for width | Extend menus and typed inspector sections while keeping direct slots fixed |
| Mobile usability | Understandable sheets, frequent return trips | Biggest mismatch between desktop expertise and touch | Direct common actions and one contextual sheet; must test selection-row transitions |

**Recommendation.** Choose C for the mixed reading, marking and occasional assembly workflow. Choose B instead if observed users spend most of a session adjusting geometry and managing pages with a keyboard. Choose A if first-time users consistently miss the deeper actions in C even after labels are visible. Validate with counterbalanced first-use sessions: insert and resize an image, change an existing mark’s color, rotate a marked page and predict the downloaded result. Record wrong-scope edits, unassisted completion, panel openings and visible-page loss on laptop and phone.

[Selected direction and five walkthroughs](COSMICPDF_EDITOR_UI_SPEC.md) · [Incremental component mapping](COSMICPDF_COMPONENT_MAPPING.md)
