# Design principles

[Back to threeditor](../README.md) · [Editor reference](editor-reference.md) · [Add-ons](addons.md)

These are the rules the editor's interface follows. Use them when you change the editor or write an add-on, so that everything reads as one app.

**Contents:** [Principles](#principles) · [Layout](#layout) · [The viewport sidebar](#the-viewport-sidebar) · [Menus and commands](#menus-and-commands) · [Sizes and surfaces](#sizes-and-surfaces) · [Controls](#controls) · [Words](#words) · [Add-ons](#add-ons) · [In the code](#in-the-code)

## Principles

1. **Follow Blender.** When Blender has a convention for something, use it: the **N** sidebar with tabs, the Item, Tool and View panels, the Active Tool panel, collapsible panels, add-on tabs. People already know these patterns, and copying them has repeatedly settled design questions we would otherwise argue about. Depart from Blender only where the web or our own tools need something different, and say why in the code.
2. **Show, don't narrate.** The interface carries no paragraphs. A label is a few words, an action is a glyph or a short verb, and the explanation is in the tooltip. Empty states are a phrase ("Select an object", "No add-ons"), not instructions. No credit lines or marketing copy in panels; that belongs in the docs.
3. **Compact and consistent.** One row height, one inset, one set of corner radii and one popup surface everywhere (see [Sizes and surfaces](#sizes-and-surfaces)). If two things look slightly different, one of them is wrong.
4. **One setting, one home, shown where it helps.** A setting has a single source of truth (the config key or `userData` path) and can appear in several places at once: the toolbar, a sidebar panel, Properties. They read and write the same value, so they never disagree. Don't duplicate a control into a second menu when the toolbar or sidebar already has it.
5. **Everything you can set, you can key.** Numeric and boolean fields on objects and the scene show a key diamond and can be animated or driven. This includes add-on fields.
6. **Quiet until needed.** Panels for rarely changed settings start collapsed. Options that don't apply to the current selection or tool are hidden, not disabled. Pointer focus doesn't draw rings; keyboard focus does.
7. **Points, curves and surfaces share their tools.** A tool belongs to a kind of element, not to an editor. A brush that shapes a Pencil stroke shapes an outline in the 2D editors and an animation curve too, with the same name, glyph, radius, strength and modifier keys. Before building a tool for one editor, look for the one that already works on that kind of element. A new kind of curve needs only an adapter that maps its points to pixels and back; `CurveSculpt.js` is an example. Leave out a tool only where it can't mean anything, and say why in the code.
8. **Orange means selected.** Objects, bones, vertices, clips, keys and markers all turn orange when they are selected, in the scene and in the timeline. The CSS variable is `--theme-selection`; the scene's two shades are in `Viewport.SelectionOutline.js`. Blue (`--theme-accent`) is for the playhead, pressed buttons and focus. Don't use orange for anything else that sits beside a selection.
9. **One bar per view, named by its glyph.** The editor-type glyph says which editor it is, so the header has no label. After it come the document, its actions, and on the far side how it is shown. Give the editor's own toolbar the class `editor-2d-header` and it becomes that bar; don't add a second one. Actions in it are glyphs with tooltips (`glyphButton` in `ModelControls.js`), and only words that name a thing or start something new stay as text.
10. **Everything can explain itself.** **F1** over a control shows the sentences in `docs/` that name it in bold, so a new control needs one: write its name exactly as its label or tooltip has it. Add a page for a new editor to `VIEW_TOPICS` in `editor/js/help/HelpGuides.js`.
11. **No browser popup windows.** Renders, video renders and projector output open in a full layer over the editor (`OutputLayer.js`), closed with Escape or ×, with double-click for fullscreen. Browsers block or hide popups, and the in-app browser hides them entirely.

## Layout

- **Menubar:** File, Edit, Add, View, Render, Help. It holds actions on the whole project and the app, not settings.
- **Viewport header and toolbar:** the current mode, the view, and the transform settings (placement, grid, then Blender's orientation, pivot, snapping and proportional editing) as glyph dropdowns. A toggle sits joined to its dropdown, as the magnet does to the snap target.
- **Tool strip** on the left of the viewport: the tools, then add-on tool buttons at the end.
- **Viewport sidebar** (**N**) on the right of the viewport: settings for what you are doing in the viewport. See below.
- **Outliner and Properties** in the right dock: the scene's structure, and the selected object's data. Add-on sections for an object appear under **Properties → Add-ons**.
- **Timeline** at the bottom: time, keys and drivers.

Tool settings used to sit under the viewport. They moved to the sidebar's Tool tab, where there is room for pickers and previews, as in Blender.

## The viewport sidebar

- **N**, or the header's sidebar button, toggles it. It remembers the open tab and which panels are collapsed.
- **Tabs** run down its right edge, written vertically: **Item**, **Tool**, **View**, then one tab per add-on.
  - The tabs are 15 px wide with 4 px corners, the same as the panels. They sit 2 px from the panels, the same as the gap between tabs, and the first tab starts level with the first panel.
  - The open tab is filled with the panel colour; the others are darker. There is no outline.
- **Panels** inside a tab are collapsible, with a title in their header, as in Blender.
  - **Item › Transform:** location, rotation, rotation order, scale and dimensions; in Edit Mode, the median of the selected points.
  - **Tool › Active Tool:** the tool's glyph and name, then its settings. Select and the transform tools show Gizmo, Drag, Orientation, Pivot and Snapping; brushes show their palette and options.
  - **View › View:** the lens and clipping of the camera you look through. **View › 3D Cursor:** its location.
- Picking a tool with settings switches to the Tool tab when the sidebar is open. It never opens the sidebar by itself.

## Menus and commands

- A menu entry does one thing. Prefer a single entry to a submenu with one item (File → New, not New → Empty).
- Labels are short: **Open Project…**, not "Open Project Folder…". Longer explanations go in the tooltip.
- An ellipsis (…) means the entry asks for something more before it acts: a dialog, a picker, a confirmation.
- Shortcut keys sit at the right edge of their row, vertically centred.
- Every command is in the **command palette** (**F3**). That's where add-on commands go, not a menu of their own.
- A menu is as wide as its longest label, not wider.

## Sizes and surfaces

The values are CSS custom properties at the end of `editor/css/main.css`. Use them rather than new numbers.

| Token | Value | Used for |
| --- | --- | --- |
| `--ui-row` | 24 px | Menu rows, list rows, text fields, sidebar rows |
| `--ui-pad-x` | 8 px | Where text starts inside a row or field |
| `--ui-font` | 12 px | Menus, panels, fields |
| `--ui-radius` | 3 px | Rows, fields, hover highlights |
| (panels) | 4 px | Sidebar panels and tabs, cards |
| `--ui-popup-radius` | 6 px | Menus and dropdowns |
| (dialogs) | 8 px | Dialogs and popovers |
| `--ui-popup-pad` | 4 px | Inset inside a menu or dropdown |
| `--ui-popup-shadow` | shadow, no border | Every menu, popover and dialog |
| `--ui-hover` | accent tint | Hovered or focused rows |
| `--ui-field`, `--ui-field-focus` | filled | Text fields, and their focused state |

- **Popups have a shadow, not a border.** Menus, the Add menu, right-click menus, popovers and dialogs all share it.
- **Text fields are filled and borderless.** Focus lifts the fill slightly. There is no blue focus ring.
- **Alignment:** a menu's title, its search field's text and its items all start at the same x.
- **Gaps match.** When two things sit side by side (tabs and panels, rows in a list), the gap between them is the same everywhere in that group.

## Controls

- **Glyph buttons** for actions that repeat in rows or toolbars (reload, remove, mark as cloth). The label is the tooltip and the `aria-label`.
- **Segmented buttons** for a few mutually exclusive choices that you switch often, such as an object's cloth role. The active one is filled with the accent colour.
- **Dropdowns** for longer lists, such as the gizmo, orientation and pivot.
- **Number fields** scrub: **Cmd-drag** to change, **Shift** for fine steps, **Ctrl** to snap.
- **Checkboxes** for on/off settings.

## Words

- They are **add-ons**, as in Blender. In code and paths they are `addons`, without the dash: the `addons/` folder, `editor.addons`, `Addons.js`, `ctx.addon`, `tools/create-addon.mjs`.
- They used to be called plugins. The old names still work, so older projects and add-ons keep loading (see [Add-ons](addons.md#older-projects)).
- Panel and field labels use Title Case, as Blender does ("Focal Length", "Clip Start").
- Status text is a short phrase. Errors say what failed, not what to feel about it.

## Add-ons

An add-on uses the same parts as the editor, through `ctx` (see [Add-ons](addons.md#add-on-ui)):

- **A sidebar tab** made of panels (`addPanel`). Lay it out like a Blender add-on: the selected object first, then the actions that aren't about one object, then scene-wide settings, with rarely changed panels collapsed.
- **Fields** (`ui.field`, or `fields` in `addObjectSection`) for settings, so they get key diamonds and match Properties.
- **Properties sections** for per-object data, **toolbar buttons**, **right-click menu items**, **Outliner badges** and **commands** in the palette.
- No paragraphs, no credits, no menu of its own.

The **Add-on Manager** (**File → Add-on Manager…**) copies Blender's Add-ons preferences. It has a search field, **Enabled Only**, and a **+** menu (From URL…, From File…, New…, and where new add-ons are saved). Below that is one collapsible line per add-on: a chevron, a checkbox, the name, and **Built-in**, **Project** or **Browser**. Expanding a line shows the add-on's own `description`, its details, its preferences and glyph actions. The add-ons that ship with threeditor are always listed; ticking one adds it. The (?) next to the title explains add-ons on hover.

- **(?)** is how to give extra words without a paragraph: a small round glyph whose tooltip holds the explanation.
- Every add-on should set `description` in its definition. It is the text shown when its line is expanded.
- The manager shows only add-on-wide preferences: options marked `preference: true`, such as a source URL or an engine. Scene settings (a material, wind, a default pin) belong in the add-on's own sidebar panels, never in the manager.

## In the code

- **Shared styles first.** Add a rule to the cohesion block at the end of `main.css`, using the tokens, before you style one component.
- **`.Button` is added to every button** by the UI library, and the theme's `.Button` rules are specific. Scope a component's button rules under an id or a more specific selector, or they will lose.
- **Sidebar API:** `editor.viewportSidebar.addSection( { tab, tabTitle, id, title, width, open, render } )` adds a collapsible panel, `show( tab )` opens the sidebar on a tab, and `removeSection( tab, id )` removes a panel and its tab once the tab is empty.
- **Cache keys:** editor modules are imported with `?v=` keys. Bump the key on a changed file and on every importer up to `EditorApp.js`, whose key must be the same in `index.html`, `editor/index.html` and `EditorHtml.js`.
