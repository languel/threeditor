# threeditor scripting, animation, devices, and publishing

[Back to threeditor](../README.md) · [Editor reference](editor-reference.md)

## Code, scripts, and animation

Open the **Scripting** workspace or select **Script Window** from the editor picker to see the generated scene. Script Window opens beside the viewport. Use **Close editor area** to return to the previous layout. Scene changes regenerate the code. Edit the section between `// @key Scene contents` and `// @/key`, then choose **Apply**, press **Ctrl/Cmd+Enter**, or enable **Auto** to apply after a pause. Auto is off by default. A dot beside the document's name means it has edits that are not applied. The buttons at the far end of the header format the code and turn line numbers and line wrapping on or off. The Script Window also opens object scripts and material shader editors. In the outliner, an object’s `<>` glyph toggles its script editor; clicking another object’s glyph switches to that script. Use **Browse code documents** to search scene source, scripts, and material shaders by name or object path. Turn on **Pin code document** to keep it open while selecting other objects in 3D. With the pin off, opening an object document selects its owner and the Script Window follows scene selection. The Script Window remembers each script and shader draft, cursor, and undo history when you switch documents in the current project. Valid source saves as you type. **Ctrl/Cmd+Enter** saves the current script or shader immediately, or applies the generated scene when it is open. Invalid JavaScript and GLSL that fails WebGL compilation keep the working source active. Opening or clearing a project starts a new set of documents.

A comment in an object script makes a control. It appears under that script in Properties, and in the control stack while the project plays. The quickest way is a comment beside a value at the top level of the script:

```js
let speed = 1; /* 0..5 */
let size = 1; /* 0.2..2 step:0.1 */
let spin = true; /* toggle */
let tint = '#4488ff'; /* color */
let shape = 'box'; /* box|ball|cone */

// @button hop = "Hop"
function hop() { this.position.y = 2; }

function update( { delta } ) {
  if ( spin ) this.rotation.y += speed * delta / 1000;
}
```

`/* number */` gives a number without a range, and `/* text */` gives a text field.

Read the values directly. They change while the script runs, without starting it again. A color may also be a number such as `0x4488ff`. A button calls a function of the script. The **Controls** starter in **Add Component** has an example of each kind, and so does the lesson **Controls from comments**.

`@param` comments declare the same controls apart from the code. Read them from `params`, as in `params.speed`:

```js
// @param speed = 1 (0..5 step:0.1)
// @param enabled = true
// @param tint = "#4488ff" (color)
// @param shape = "box" (box|ball|cone)
// @label speed = "Turns each second"
```

In Properties, drag a number to change it, Shift-drag for finer adjustments, and Shift-double-click to restore the declared default. Click and type to enter a value outside the range. The project stores your values separately from the source. `@param` values can be keyed on the timeline. `@label` names any control.

### Lay out the controls

**Laying out the controls.** Controls appear in the order of the source. These comments arrange them:

```js
// @section Motion            a folder for the controls that follow
// @section More (closed)     a folder that starts closed
// @section                   ends the folder
// @separator                 a line
// @note Drag to look around. a line of words
// @watch energy              shows a top-level variable of the script as it changes
// @graph energy (0..1)       draws its last few seconds; leave the range out to fit what it sees
```

The lesson **Every control** has one of each.

**The control stack.** Star a control (☆) in **Script** to show it in the stack. A `// @panel` line in a script stars all of its controls, and clicking a filled star takes one out. Notes, lines, watched values and graphs need the `// @panel` line. The stack lays itself out, with a folder for each object when there are several. It appears during Play, in the phone view and on published pages, so your audience gets the same controls. `// @panel hidden` starts it closed, and `// @panel off` keeps a script out of it. **Shift+P** or the ★ at the top right of the viewport hides and shows the stack. It starts hidden in presentation mode and in pages published as an installation. While you edit, the ★ and **Shift+P** open the same controls as a list, without the buttons.

### Pieces with a clock of their own

**Music and other pieces with a clock of their own.** A script that plays music can hand its transport to the player. The timeline then shows the piece as a bar, plays, pauses, scrubs and loops it, and keyed animation follows the music. The control stack gets a play button and a slider, also on published pages and in the phone view.

```js
function start() {
  player.setTransport?.( {
    get name() { return 'My piece'; },
    get time() { return audio.currentTime; },
    get duration() { return audio.duration || 0; },
    get playing() { return ! audio.paused; },
    play() { audio.play(); },
    pause() { audio.pause(); },
    seek( time ) { audio.currentTime = time; }
  } );
}
```

`update()` runs while the music plays. Add `still( delta )` to keep drawing while it rests. In such a scene the timeline's play button also starts Play. **File → Examples → Music → Balkan band** works this way.

To write music as code, turn on the [Walzer add-on](addons.md#walzer). Its songs lie on the timeline and play while you edit.

### Scripts and their settings

What you set during Play stays in the project. Visitors to a published page change only what they see.

Audio and video expose playback, mute, loop, volume, seek, and speed in the Script panel. Favorite the controls you want to use during playback.

The stock GLB mixer provides one global **Speed** slider, a **Mix** slider for every clip, and a slider for every blendshape. The global speed can be negative for reverse playback. Resetting a blendshape slider to its imported value returns control to the animation.

In **Settings → Code editor**, choose the font, size, ligatures, completion, diagnostics, line numbers, block folding and wrapping. In the code panel, **Cmd/Ctrl + or −** changes font size, **Alt+Z** toggles wrapping, **Alt+Shift+F** formats JavaScript, and **Alt+Shift+M** minimizes the selection or the whole JavaScript document. Formatting respects a selection. A local TypeScript language service supplies JavaScript and three.js r187 completions and selected diagnostics; press **Ctrl+Shift+Space** to request suggestions. GLSL has syntax highlighting and keyword completion. Formatting and minimization currently apply to JavaScript, not GLSL or JSON.

For object behavior, select an object and open **Add Component** from Properties or the **F3** command palette. Search for **Add Script** to open a blank JavaScript component in Code, choose a starter behavior such as **Spin**, or copy a component already in the scene. Copies start with the source’s parameter values and have their own timeline identity. Rename or enable a component in its header and edit exposed parameters directly below. **Alt+Shift+P** runs Play in the Blender keymap, and **Alt+P** runs Play in the Basic keymap. **Command+Option+P** enters presentation mode and hides the editor chrome. The generated `scene.js` entry on the Scene mirrors the scene source in the Script Window. Object scripts run in Play and in the playable exports.

```js
function update(event) {
  this.rotation.y += (event.delta / 1000) * Math.PI / 2;
}
```

The script player binds `this` to the script's object. It provides `THREE`, `scene`, `camera`, `renderer`, and `player`. Frame time and delta are in milliseconds. Other handlers include `init`, `start`, `stop`, `keydown`, `keyup`, and the pointer events.

### The timeline

The **bottom timeline** arranges parameter clips and imported animation clips on a shared clock. The **Search** field at the head of the channel column opens the channels for the selection. Type a few letters to find one (`posx` finds `position x`), or fold and unfold the groups; several selected objects are grouped by name. The **‹** tab beside it folds the whole column away, and **›** brings it back. Channels include transforms, camera and light settings, materials, texture settings, morph weights, shader uniforms, and declared Script parameters. Scene channels include background, fog, Bloom, and Focus.

Click the glyph at the start of the timeline's header to switch between **Timeline**, **Dope Sheet**, **Curve Editor**, **Nonlinear Animation**, and **Drivers**. They use the same clips and playhead. The Dope Sheet shows every key, as described below. The Curve Editor shows how values change between keys, also described below.

### Dope Sheet

The **Dope Sheet** lists strips, objects, bones and channels under a summary row. Click a triangle to open a row, and click a name to select all its keys. **Filter channels** and **View → Only Show Selected** narrow the list.

- Click a key to select it, Shift-click to add, or drag from empty space to select with a box. **A** selects all, **Alt+A** none, and **Ctrl+I** inverts.
- Drag a selected key to move the whole selection. **Alt+drag** stretches it away from its far end. Keys replace others they land on.
- **Ctrl+C** and **Ctrl+V** copy keys and paste them at the playhead. **Shift+D** duplicates and **X** deletes. The **Key** menu also sets interpolation and key type, and scales from the playhead.
- Captured motion shows as gray keys that can't be edited. Select its strip, then choose **Key → Bake Strip to Keys**. Baking drops samples that interpolation recreates within 0.25° for each bone. Strips baked together from one capture share their keys.

### Curve Editor

The **Curve Editor** draws the channels picked in the list on its left. Click a channel to show it, Shift-click to show several, and use **X**, **Y** and **Z** to lock parts: a locked curve turns faint, loses its points and can't be selected or edited. **Alt+click** a letter to hide or show its curve. The parts of a key share its time, so while one is locked its keys keep their times. Rotations show in degrees.

- Drag a point to change its time and value, and hold Shift while dragging to change only one. Box select, copy, paste and the other Dope Sheet shortcuts work here too. **Ctrl+click** a curve to add a key.
- **Key → Interpolation** sets linear, Bézier or hold. **Easing** has Blender's curves, such as Back, Bounce and Elastic, with **Ease In**, **Ease Out** or both.
- Selected Bézier keys show handles. **Auto** handles follow the keys around them without overshooting. Dragging one makes it **Aligned**; **Free** turns each side on its own. Handles set the slope, and their length is fixed. Quaternion rotations have easing but no Bézier handles.
- The **Modifiers** menu (the wrench) changes the shown channels without touching their keys. **Cycles** repeats past the first and last keys, and **Offset** carries on from where each cycle ended. **Noise** adds random motion that is the same on every playback. **Stepped** holds each value for a number of frames.
- **Alt+wheel** zooms values, a two-finger swipe pans, and **Home** fits everything.

**Sculpt animation curves** with the scene's own brushes. Turn on **Sculpt brush** in the Curve Editor's header, or pick a brush from the tool menu (**Shift+Space**) with the pointer over the curves. When the scene's Sculpt brush is on, it works here too. **Grab**, **Push**, **Smooth**, **Pinch**, **Twist** and **Jitter** move the values of the keys under the brush, and never their times. **Simplify** removes keys the curves don't need and makes the curve smooth beside each gap. **Resample** adds keys, on frames. As in the scene, **Shift** smooths, **Ctrl/⌘** does the opposite, **[** and **]** set the radius, **Shift+[** and **Shift+]** set the strength, and **Esc** cancels the stroke. The brush touches every curve it passes over. Click a channel's **X**, **Y** or **Z** to lock that part and leave it alone. Each stroke is one undo step. Simplify gives the keys beside a gap free handles, so the curve keeps its direction there.

### Nonlinear Animation

**Nonlinear Animation** shows a row for each track, with the top track lying over the ones below. **Add Strip** places a stored action or captured motion at the playhead. Drag a strip to move it, or drop it on another track. Drag an end to trim it, and hold **Alt** while dragging an end to stretch it. **Scale**, **Repeat**, **Influence** and the fades sit in the bar above the tracks. The **Strip** menu sets blending, what the strip holds outside its time, reversed and mirrored playback, and muting. **M** and **S** on a track mute or solo it, and a double-click renames it. Over the timeline, **Shift+D** duplicates the selected strips, **Alt+D** duplicates them so that they share keys, **Y** splits at the playhead, **H** mutes and **X** deletes.

To build a sequence from phrases, select strips of the same figure and choose **Place End to End** in the **Strip** menu. Each strip cross-fades from the one before it, over the time in **Blend Between**, and is moved and turned so that the figure carries on from where it was. **Move X**, **Move Z** and **Turn** in the same menu place a whole phrase on the floor without changing its keys.

**Redraw animation curves** with the Pencil. Turn on **Pencil** in the Curve Editor's header, or press **D** with the pointer over the curves. The curve nearest the pointer is highlighted. Draw over it to replace that stretch of time. Press **B** to hold the highlighted curve, so you can start anywhere, and **B** again to let it go. Going back over the line draws it again, and **Escape** cancels. The other curves keep their shape. Stabilize, Smoothing and Simplify are the scene Pencil's own settings, and Shift stabilizes while you draw.

### Refine motion

**Plant Feet** keeps a figure's feet from sliding while they are on the floor. It finds the steps in each phrase and writes the leg corrections on a **Planted feet** strip above, so the phrases stay as they are, and you can mute or delete the strip. **Place End to End** does it too when **Plant Feet** is on in the **Strip** menu. Choose it again after you move or edit the phrases. A foot that the phrases put more than a quarter of a leg apart still slides the rest of the way, and so does a deliberate fast slide. A slow, deliberate slide is held still, so mute the strip there.

**Right-click keys** in the timeline, or a motion curve in the scene, for a menu of operations. They work on the selected keys, or with none selected on every key of the clip or curve, and the menu's title says which. The **Key** menu has the same ones with their settings.

- **Smooth** pulls keys toward the average around them, and **Exaggerate** pushes them away from it.
- **Relax** evens the speed. Keys slide along the path they are on, and their times and the ends stay.
- **Simplify** removes keys that a smooth curve through the others can do without. Rotations stored as quaternions keep straight steps.
- **Loop Seamlessly** makes the whole clip end as it begins, on every channel it has: position, rotation, scale, color or any other parameter. **End Meets Start** changes the end, **Start Meets End** the start, and **Meet in the Middle** both. Recorded motion bends over the last second to arrive in the right place at the right speed; **Blend Over** in the Key menu sets how long. Where a channel has only a few keys, just the first or last one changes. **Back and Forth** adds the motion again backwards and doubles the clip's length.

### Edit motion in the scene

**Edit motion in the scene.** Select an object with position keys, and its whole motion shows in the viewport as a curve, gray before the playhead and blue after it, with a dot for each frame. It is the same curve as X, Y and Z in the Curve Editor, so a change in one shows in the other as you make it, and pointing at a key in one rings it in the other.

- Click a key to select it and go to its time. Drag it to move it in the plane of the view. **Shift** adds to the selection.
- Drag along the line to move the playhead. Recorded motion has keys on every frame, so there a drag moves the playhead unless the key is already selected.
- **Cmd+drag** (or **Ctrl**) a key to slide it along the curve in time. The path keeps close to its course and the speed on either side changes. To keep a key's place and change its time instead, drag it sideways in the Curve Editor.
- The **Sculpt** brush in Object Mode shapes the curve under it. Key times stay as they are. **Relax** evens the speed, and **Simplify** turns a recorded gesture into a few keys.
- **Redraw curves** in the Pencil replaces the stretch you draw over. The object takes as long as before, with the same changes of speed. Hold **Cmd** (or **Ctrl**) to take the timing from your hand as well.

**B** holds a curve for the brush or the Pencil. Parts locked in the Curve Editor don't change. Viewport Overlays has **Motion Curves** to hide them and **Motion Curves of All Objects** to show every animated object. Bones, single-axis tracks and strips that blend by adding have no motion curve.

To see a phrase's shape while you edit it, turn on **Motion Paths** or **Ghosts** in the Viewport Overlays menu and select a figure or its bones. A motion path runs through the time around the playhead, gray before it and blue after it, with a dot for each frame, so that dots far apart mean fast movement. A selected figure shows the path of its hips. Ghosts draw the figure's skeleton in the poses before and after the playhead. Both follow the timeline's strips and keys, but leave out constraints, IK, drivers and physics.

To correct captured motion, add a clip on a higher track, set its blending to **Combine**, pose the figure and insert a key. Only the difference from the motion below is stored. **Marker → Loop Between Markers** plays the section around the playhead. **Drivers** accepts a math expression on a numeric parameter. Use `x` for seconds, `y` for frame, and `z` for the value from the underlying animation or property. For example, `z + sin(x * tau)` adds a one-Hz oscillation. Play Scene and playable exports evaluate the same drivers. [Blender Animation Editors](https://docs.blender.org/manual/en/latest/animation/animation_editors.html)

### Movie Editor and tracking

Choose **Movie Editor** to import video, audio, and still images into one sequence. Drag strips to move them in time and use **Channel** to layer them. Higher channels draw over lower ones and overlapping audio mixes together. Select a strip to edit its source offset, length, speed, volume, opacity, or fades. Use **Split** and **Trim** at the playhead. **Export Movie** records the sequence in real time using the format available in the browser. Keep the editor visible during export. The sequence and its imported files are retained in the editor session and Editable HTML. WebMCP reads or replaces the strip list with `threeditor_movie_get` and `threeditor_movie_set`.

Select a video strip and choose **Track Motion** to see its source footage. Click **New Marker**, click a textured feature, then track forward or backward. Open **Tracking Settings** to adjust the pattern, search radius, minimum match, and run limit. The default run limit is 300 frames. Step or scrub to a frame and use **Set Marker** to correct the selected track. Clear earlier or later samples before retracking a section. Manual markers anchor later tracking passes. Marker times are stored in source seconds, so they follow a strip through moves, trims, and speed changes. [Blender tracking controls](https://docs.blender.org/manual/en/latest/movie_clip/tracking/clip/toolbar/track.html)

Enable **Use Track for Stabilization** on a fixed feature and set an anchor with **Set Anchor Here**. Enable **Stabilize**, then choose position correction or use two or more features for rotation and scale. **Auto Zoom** crops the stabilized strip within the zoom limit. Select **Back to Sequence** to see the result in the layered preview and movie export. WebMCP exposes `threeditor_movie_track_feature`, `threeditor_movie_sample_track`, and `threeditor_movie_set_stabilization`. [Blender 2D stabilization](https://docs.blender.org/manual/en/4.0/movie_clip/tracking/clip/sidebar/stabilization/panel.html)

Add **Movie Track** in the Compositor, Geometry Nodes, or Logic Nodes to use a saved feature. **Source X/Y** use normalized coordinates from the top left of the footage. **Offset X/Y** are relative to the image center, with positive Y upward. Connect them to a compositor **Transform** to follow a feature. Logic can branch on **Found** before using the point. The Compositor and Logic sample at the current timeline or playback time unless **Sequence Time** is connected. In Geometry Nodes, set **Sequence Time** explicitly or connect a simulation clock. Playable exports include the marker data.

For a planar surface, track four distinct features on the same surface and open **Plane Tracking**. Assign the features in top-left, top-right, bottom-right, bottom-left order and create a plane at the current source frame. The features can sit away from the target corners. Use **Set Surface Corner** to move any surface corner to the desired position on the current frame. [Blender plane tracking](https://docs.blender.org/manual/en/5.0/movie_clip/tracking/clip/editing/track.html#create-plane-track)

In the compositor, **Plane Track Deform** wraps an input image to a saved plane at the current sequence time. **Corner Pin** accepts four coordinates directly. Both nodes also output a **Plane Mask**. An unavailable plane produces a transparent image and a black mask. WebMCP provides `threeditor_movie_add_plane` and `threeditor_movie_sample_plane`. [Blender Plane Track Deform](https://docs.blender.org/manual/en/4.1/compositing/types/tracking/plane_track_deform.html)

To replace a screen in the Movie Editor, put a still image or video overlay on a channel above the tracked video. Select the overlay and choose its **Attach to Plane** target. The overlay fills the tracked surface and follows the underlying video’s crop and 2D stabilization. Splitting the tracked video also splits any overlapping overlays and connects their second halves to the new strip. Plane attachments are included in Movie Editor exports. WebMCP exposes `threeditor_movie_attach_plane`.

To match a 3D camera to recorded footage, select a tracked rectangular surface and open **Camera Solve**. Set the rectangle’s width and height in scene units and enter the lens’s **Vertical FOV**. **Estimate Lens** can use oblique views of the rectangle to estimate that angle. Use footage with a centered, undistorted image. The solved rectangle is centered at the world origin in the XY plane, with its top edge along positive Y. [OpenCV planar pose estimation](https://github.com/opencv/opencv/blob/4.x/doc/tutorials/features2d/homography/homography.markdown#demo-1-pose-estimation-from-coplanar-points)

**Create Solved Camera** adds a perspective camera and timeline clips to the scene in one undo step. Select **Add Surface Guide** to mark the solved rectangle in the editing viewport. **Use for Output** makes the solved camera the main render and playback camera. **View Solved Camera** opens the camera at its first solved frame. The solve reports RMS reprojection error as a percentage of the footage height and leaves separate clips around rejected ranges. The camera preserves the source aspect ratio in preview and output. WebMCP exposes `threeditor_movie_solve_camera`. [Blender camera solve and reprojection error](https://docs.blender.org/manual/en/5.0/movie_clip/tracking/clip/editing/track.html#solve-camera-object-motion)

For general camera motion, open **Track Motion → 3D Camera Solve** and track at least eight features on static objects at different depths. Clear **Use Track for 3D Solve** for moving or unreliable features. Enter the calibrated **Vertical FOV** and the distance between the two seed camera positions in scene units. Leave both seed times blank to let the solver choose, or set A and B on frames with substantial parallax and at least eight shared markers. **Seed Frames and Lens** accepts optical-center offsets and known Brown–Conrady coefficients in the same normalized coordinates as the compositor’s **Lens Distortion** node. [Blender camera motion solve](https://docs.blender.org/manual/en/5.0/movie_clip/tracking/clip/editing/track.html#solve-camera-object-motion)

**Reconstruct Camera** adds an animated camera and optional landmark empties inside one Reconstruction group. Move, rotate, or scale the group to align the reconstruction while keeping the camera and landmarks together. Inspect the camera with **View Solved Camera**. The solve uses a fixed field of view and needs camera translation. Use the rectangular plane solve when features lie on one plane. RMS reprojection error is measured on the undistorted image as a percentage of its height. To composite against the original distorted footage, apply the matching **Lens Distortion → Distort** settings to the rendered camera image. WebMCP exposes `threeditor_movie_reconstruct_camera`.

Use **Align Reconstruction** to put a landmark at the origin, place another on positive X, and place a third on the floor toward positive Z. Enter the origin-to-X distance to set scale, or leave it blank to keep the current scale. The camera animation and landmarks move together. The alignment is relative to the reconstruction’s parent, normally the scene. WebMCP exposes `threeditor_movie_get_reconstruction` and `threeditor_movie_align_reconstruction`.

**Movie Landmark** reads a reconstructed Empty in Geometry Nodes, Logic Nodes, and the Compositor. It outputs position, inlier sample count, reprojection error, and **Found**. Geometry Nodes returns the point in the graph host’s local space. Logic Nodes and the Compositor use world space.

### Navigate and play the timeline

- The timeline header follows Blender's:
  - **View**, **Marker** and **Playback** menus on the left. In the Compact interface style they are glyphs.
  - **Auto Keying** and the **Keyframing** popover. The popover holds the Keying Set (our armed parameters), the **New Keyframes** type, and the Auto Keying mode: **Replace** keys only properties that are already animated.
  - The transport: jump to start, step back, previous keyframe, play reverse, play, next keyframe, step forward, jump to end. Its menu sets the step unit (frames or seconds), the step size and **Wrap Timeline Navigation**.
  - **Snap** and its menu: snap distance and targets (frames, seconds, markers, keyframes, clips) for dragged keys, clips and markers.
  - The current frame, the **Loop Region** switch, and **Start** and **End**. Without an End frame, the range ends with the last clip. While the loop region is on, Start and End turn blue and edit the loop, and playback stays inside it.
- Navigate the timeline, Dope Sheet and Nonlinear Animation like the node editors: the mouse wheel, a trackpad pinch or Ctrl/⌘+wheel zooms at the pointer; a two-finger swipe or Shift+wheel pans; the middle button drags (Ctrl+middle drag zooms). **View → Frame All** (**Home** over the timeline) fits everything again. A pinch anywhere in the editor zooms the panel under it, never the page.
- **Playback** sets the sync (**Play Every Frame**, or **Frame Dropping** to keep real time), **Limit to Frame Range** for scrubbing, and the loop: **Infinite**, **Ping-Pong** or **Once**. **Set Start Frame** and **Set End Frame** use the playhead.
- **Speed** in the same menu slows playback down or speeds it up, from 0.1 to 4 times. What you perform or record at 0.25× plays back four times as fast at 1×, so a hard move can be done slowly. The menu's button shows the speed when it isn't 1×. Songs slow down with it and keep their pitch. A MIDI clock, the music a script brings, and published pages keep their own time. **Slower Playback**, **Faster Playback** and **Normal Playback Speed** are commands that you can give a shortcut or a MIDI control.
- The **Loop Region** is the strip along the ruler, filled while it is on and an outline while it is off. It is what Blender calls the preview range. With the pointer over the timeline:
  - **Shift**+drag the ruler to mark a loop. Drag the strip to move it, or an end to change it. It falls on the beats when the ruler shows bars, and **Alt** frees it.
  - **Shift+I** is **Set Loop Start** and **Shift+O** is **Set Loop End**, at the playhead, also while it plays.
  - **Shift+L** turns the loop on and off, and **Alt+Shift+L** is **Clear Loop**.
  - **Alt+L** is **Loop Selection**: the selected markers, keyframes or clips.
  - **L** is **Frame Loop**, which fits the loop in the view. Double-click the ruler to fit everything.
  - Right-click the ruler for all of these, and for **Loop Between Markers**, **Loop Start to End** and **Start and End to the Loop**.
- As in Blender:
  - **Space** plays and **Ctrl+Shift+Space** plays in reverse.
  - **Left/Right** step a frame, **Up/Down** jump between keyframes of the selected objects, and **Shift+Left/Right** jump to the start or end.
  - Over the timeline, **M** adds a marker, **F2** renames it, **X** deletes the selected markers, **Shift+D** duplicates them, and **Ctrl+T** shows seconds.
- **Bind Camera to Markers** (**Ctrl+B** over the timeline) binds the selected camera to a marker at the playhead. Playback, Play Scene and exports cut to each marker's camera, and the main camera returns when you stop.
- The label on the playhead shows the frame, the seconds, or the bar, beat and quarter, in the units of the ruler. Set the playhead by clicking or dragging the ruler, or enter a **Frame**. Change the value and click its inspector diamond to add a key at that frame. A filled gold diamond marks a key at the current frame. Click it again to remove the key. Hover the field and press **I** to insert or update its key. With no field under the pointer, **I** keys the armed parameters, or else the selected objects' location, rotation and scale. Add a second key at another frame to animate between the two. Use **Add clip** to start a separate section.
- Move clips by dragging their bars or editing **Start**. Edit **Length** to trim or extend the clip. Drag a keyframe diamond to move it, or select it to edit its time, value, or interpolation. Click a clip or keyframe to select it. **Shift**-click adds or removes one, and **Ctrl/⌘**-click removes it. Drag from empty space to select with a box, with **Shift** to add and **Ctrl/⌘** to remove, or press **B** first to start the box anywhere. A box from a channel row selects keyframes, and one from elsewhere selects clips. Click empty space to deselect. With the pointer over the timeline, **A** selects all clips, and again all their keyframes, **Alt+A** selects none and **Ctrl+I** inverts. Drag any selected item to move them all. **X**, **Delete** or **Backspace** deletes the selected keyframes, or the selected clips when no keyframe is selected. **Shift+D** duplicates and **Ctrl+C**/**Ctrl+V** copies and pastes at the playhead in the same way. When overlapping clips address the same parameter, the last clip in the list supplies the value.
- Find GLB clips under **Properties → Animations**. Preview or scrub a clip there, or choose **Add to timeline** to schedule it at the current frame. Try the bundled [spinner model](../test-models/spinner.glb).

### Record and key

- Turn on **Auto Key** in the timeline to insert or update keys at the playhead when you change supported properties. This works with object transforms, numeric and color material settings, shader uniforms, Script parameters, and scene effects. One undo reverses the edit and its keys. Its toggle is remembered across sessions.
- Record a gesture, as in Blender: turn on **Auto Key**, press play so the timeline loops (choose a slower **Speed** in the **Playback** menu for a hard move), then grab an object (**G**, **R** or **S**, or the gizmo) and move it. Every frame gets a key while you hold the object, and each pass of the loop writes over the last. Click or press **Enter** to keep the take as one undo step, or **Esc** to discard it. Only the transform you perform is recorded, so you can record the position on one take and the rotation on the next. Without Auto Key, an object can still be moved during playback, but its keys take over again when you let go.
- Shift-click an inspector diamond or use **Arm parameter** beside the search field to build a set. The timeline lists the armed properties by object. **Record** captures changes to the armed set, or to the chosen parameter when the set is empty. Click an armed property in the timeline to disarm it. Edit values in the inspector, with a gizmo, or through a routed stream, then stop recording to commit the take as one undoable edit.

### Music and tempo

- The metronome in the timeline's header turns on **Bars and Beats**, which counts the ruler and the playhead in bars. The position reads bar.beat.quarter, and you can type one, such as `3.2`. **Tempo** and its menu set the beats a minute and the time signature. They follow the first song on the timeline until you set them; **Follow the Song's Tempo** goes back. Snap and Jump can use beats and bars too.
- **Start and Stop on the Beat** (the play glyph with bar lines) is like Ableton Live's launch quantization. Pausing, stopping and rewinding wait for the next bar, and the play button blinks until then. The Tempo menu sets the step, from half a beat to 8 bars. Playing from the middle of a step begins at its start. Ask again while it waits to stop or start at once. Recording and reverse playback don't wait.
- **MIDI Clock** in the Tempo menu keeps time with Ableton Live, a drum machine or another app. **Follow Clock** lets the other side start and stop the timeline and set its tempo, also for songs; **Offset** makes up for a delay. **Send Clock** makes the timeline the leader. See [MIDI clock and controllers](editor-reference.md#midi-clock-and-controllers).

### Play and export the timeline

Play and playable exports run the saved timeline. While Play runs, drag the playhead or press the timeline's play button and the playing scene follows it, with its scripts, simulations and add-ons. Keys and strips you change show at once. Other scene edits show the next time you start Play. In a split view, play one pane to edit beside it. Script parameters attached to live asset behaviors can also be previewed while editing.

## Streams and devices

Open **Streams** to connect MIDI or Web Serial. Add live devices or upload images, movies, and audio in **Assets**, then use **Streams → Assign asset…** to choose an input. Pause releases live capture and keeps the asset assigned. Webcam planes update in the editor and hold the last frame when paused. Choose a named input in MediaPipe and turn on **Enable MediaPipe**. Holistic tracks pose, hands, and face together. The MediaPipe preview overlays landmarks on the selected input, including irises when available. Routes map scalar topics to scene properties, derived topics, MIDI, or serial. Connect and arm hardware output explicitly before using output routes.

**File → Examples → streams** includes Arduino A0, MIDI and audio, video pinboard, pose reach, laser harp, body drum, strings in the air, humanoid pose capture, and a one-line portrait. All nine have previews that run without devices. See the [Streams example guide](../editor/examples/streams/README.md) for setup and topic names.

## Publish

| File → Publish | Contents and use |
| --- | --- |
| **Editable HTML (esbuild)** | One file with the editor, scene, and packaged dependencies. Opens from disk in presentation mode. |
| **Playable HTML (esbuild)** | One file with the scene player and enabled object scripts. Opens from disk for playback. |
| **Source project (.zip)** | Readable `main.js`, an HTML entry point, and the local modules, models, textures, and decoders used by the generated scene. |
| **Playable scene (.zip)** | The serialized scene in `app.json`, object scripts, and the local player runtime. |

In **Editable HTML**, hover near the top-right corner to reveal the stack icon and click it to open the editor. **Esc** also opens the editor. On touch, tap the corner once to reveal the icon and again to open it. Set **Project → App → Always show edit icon** before publishing to keep it visible. From the downloaded editor, choose **File → Publish → Editable HTML** to save a new copy with your changes. Use the hosted editor to build the other publish formats.

Serve extracted ZIPs over HTTP. For example, run `python3 -m http.server 8000` in the extracted folder and open `http://localhost:8000`.

Import asset files and their companion files together. Use literal asset paths such as `assets/texture.png` and relative module imports such as `./assets/helper.js` from `main.js`. The publisher checks supported static dependencies before writing the file. For assets or modules loaded through custom runtime code, keep the dependencies local and use paths the publisher can resolve.

### Rigid bodies and sensors

Physics runs on the timeline while you edit, in Play Scene and in published pages, with the same Rapier engine. To make things fall, select meshes or Pencil strokes and choose **Physics → Make Dynamic** from the right-click menu, then press play. The first dynamic object also turns on **Physics Ground** in the Scene tab, an endless floor at height 0, next to **Physics Gravity**.

The **Rigid Body** setting in the Object tab says how a mesh takes part. **Dynamic** bodies respond to gravity, joints, impulses and contacts. **Kinematic** bodies follow their keyframes and push what is dynamic. **Fixed** bodies stay in place. **Collider Shape** starts as the one that fits the mesh: a box, sphere, capsule or cylinder, **Convex Hull** for other solids, **Solid Parts** for hollow and drawn shapes, or **Exact Mesh** for scenery. **Release Frame** lets a dynamic object follow its keyframes up to that frame and fly on from there with the speed it has. **Sensor** detects overlaps without pushing bodies away.

#### Physics on the timeline

A simulation is recorded as it runs. The green line on the ruler shows how far. Scrubbing over it is instant and always shows the same motion. Changing an object, a joint or a keyframe that the simulation depends on records it again from the first frame. Your scene keeps the pose that everything starts from: rewind to edit it.

While the timeline plays, drag a dynamic object with the Select tool to pull it, and let go to throw it. The pull is recorded too, so the throw is still there when you scrub back. Pull again on the next loop to replace it. While the timeline is paused, moving a simulated object with **G** or the gizmo puts it there from that frame on. A throw lasts as long as the setup stays the same and is not saved in the project. **Bake to Keyframes** in the same menu keeps it: the motion becomes an ordinary strip that you can edit as curves, and the object turns Kinematic. Undo brings the simulation back.

#### Draw joints

Choose the **Joint Pen** in the viewport toolbar and draw on the objects:

| Draw | You get |
| --- | --- |
| A tap or a circle | A hinge that pins the object to what is right behind it, or to the world |
| Two circles or more | A hinge with a motor that turns the way you drew |
| A scribble in place | A weld |
| A zigzag or a coil from one object to another | A spring |
| A loose line | A rope, as long as you drew it |
| A straight line to another object | A weld that keeps their distance |
| A straight line into free space | A slider along that line |

Springs and ropes that end in free space hang from that point. Objects that had no Rigid Body become dynamic, except what a hinge pins them to. **What I draw** reads the shape. The glyphs next to it, **Hinge**, **Weld**, **Ball Joint**, **Slider**, **Spring** and **Rope**, make every stroke that kind instead. **Physics → Join with Hinge** and its siblings in the right-click menu join the selected objects without drawing.

A joint is an object in the Outliner, so you can move, turn, duplicate and delete it. The Object tab shows its **Joint Type** and what it connects, **Joined Object** and **Joined To**. Hinges and sliders have a **Motor** with **Motor Speed** or **Motor Position** and **Motor Strength**, which can be keyframed, and **Joint Limits** with **Lowest** and **Highest**. Springs have **Stiffness** and **Spring Damping**, ropes a **Rope Length**. **Collide Together** lets the two objects hit each other. Hinges are measured in degrees, sliders in meters.

Agents use `threeditor_physics_joint_add` and `threeditor_physics_bake`. For a machine to take apart, open **File → Examples → lessons → A machine of joints**.

In Logic Nodes, use **On Physics Contact** to route Enter or Exit into an interaction. The target defaults to the graph’s host and the other collider is optional. **Apply Impulse**, **Set Linear Velocity**, and **Linear Velocity** work with the physics world. Connect keyboard, gamepad, MIDI, serial, or other stream values using the existing input nodes. WebMCP exposes `threeditor_rigid_body_get` and `threeditor_rigid_body_set`.
