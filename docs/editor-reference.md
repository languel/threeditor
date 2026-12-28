# threeditor editor and modeling reference

[Back to threeditor](../README.md) · [Projection mapping](projection-mapping.md) · [Interactive scenes](interactive-scenes.md)

## Workspaces

The top bar opens Layout, Modeling, Sculpting, UV Editing, Image & Vector, Paint, Geometry Nodes, Shading, Shader Graph, Animation, Scripting, Logic Nodes, and Projection views of the same project. **Layout** gives the viewport more room with a compact timeline. **Animation** expands the timeline for clips and keyframes. **Scripting** opens the Script Window editor area, and **Projection** opens a split light view when a projector or spotlight is selected. Compact mode uses workspace glyphs with tooltips. Clean and Default modes show workspace names.

Use the viewport mode picker for **Object**, **Edit**, **Sculpt**, and **Paint**. Workspace tabs arrange tools and editors for a task.

## Examples, lessons, and saved projects

Open **File → Examples** for a searchable folder tree:

- **threejs** keeps the original Arkanoid, Camera, Particles, Pong, and Shaders demos.
- **lessons** contains six editable projects: spinning cube, scene anatomy, recorded body landmarks, Triadic costumes, paint marks in space, and the Fox woodland loop last. The first five adapt scenes from [threejslessons](https://github.com/languel/threejslessons). Body and costume motion replays the supplied recording; no webcam or tracking-model download is required. Use **Play Scene** in the top bar and open object scripts to edit their exposed parameters.
- **Lighting** shows one blue cube, yellow sphere and red cone in four setups: **Pool of light** (a spot light in a dark room), **Soft horizon** (fog that matches the background), **Dark studio stage** (a dark floor fading into fog, with key, fill and rim lights), and **Sculpture on a sweep** (a curved backdrop lit as a gradient). [Lighting notes](../editor/examples/lighting/README.md)
- **User** contains projects saved in this browser. **File → Save** or **Ctrl/Cmd+S** asks for a name, downloads project JSON, and stores a separate browser copy with the imported source files. A name such as `Studies/Fox` creates nested folders; saving the same path updates that copy. Opening a built-in lesson creates a fresh workspace, so its first save does not replace an earlier User project.

Named projects use IndexedDB independently of the current workspace autosave. **File → New → Empty** does not erase the User folder. The collection belongs to this browser and site address; localhost and GitHub Pages have separate collections. Clearing the site's browser storage removes its local collection. Downloaded JSON retains the serialized scene; use the browser copy or Editable HTML to retain original source assets for later publishing.

### Asset browser

The **Assets** sidebar tab (also available from the folder button in the top bar) has three sources: **Project** for files already retained with the scene, **My assets** for a reusable browser library, and **Mediatheque** for the full public catalog at [languel/mediatheque](https://github.com/languel/mediatheque). Search words or exact `#tags`, filter by type and collection, and inspect credits, rights, originals and BVH links. **Catalog connection** accepts another CORS-enabled catalog host.

Select an asset to see its preview and actions in the sidebar, or right-click it for a context menu. Drag an asset onto **Project** to retain its file in the project without adding an object, or onto **My assets** to save a reusable local copy. Drag an image or video onto a scene object to choose a material map; hold **Option/Alt** while dropping to create a plane instead.

Shift-click a folder or asset label, or focus it and press **F2**, to rename it in place. Project labels preserve the original file paths used by scripts and companion files.

Select an asset to preview it in the sidebar. Images show their full frame; video and audio have playback controls; GLB/glTF and math objects have orbitable previews. The model preview lets you play a clip before importing it. Imported files without catalog posters get thumbnails when they can be decoded.

Drag into the viewport to place an asset, or use its **Add** action to place it at the origin. Each format gets an editor object:

- **GLB/glTF:** the original hierarchy, rig, clips, and companion files, with viewer cameras and lights removed. The attached **Model viewer** script exposes two animation clips, blend, speed, time, loop, play, and wireframe controls. The selected model has controls in the editor viewport; they also appear in Play and exports.
- **Images, movies, and webcams:** double-click to assign the default color map to the selected material, or add a plane if no material is selected. Use **Apply to selection…** or drop onto a viewport object or outliner row to choose the map. An empty viewport drop adds a plane. **Add webcam…** and **Add microphone…** create reusable input assets. **Use as input stream** assigns an asset as a named stream.
- **SDF and parametric JSON:** editable code objects built from the mathematical definition, without the archive's viewer scene. Raymarched SDFs use the WebGL renderer.
- **Audio:** playback objects with editable controls.
- **Scans:** Gaussian PLY, SPZ, SOG, RAD and raw SPLAT use the Gaussian renderer. PCD, XYZ and vertex-only PLY become point clouds with editable point size and color. PLY with faces opens as a mesh. Import through **File → Import**, drop files into the editor, or place them from **Assets**.

Use **Edit attached behavior** or the object's **Script** tab to change the script or its parameters. Placement and parameter edits support undo/redo.

**Keep link** stores a lightweight catalog reference; **Save local copy** retains the file and its glTF companions in IndexedDB. Assets used in a scene are copied into that project's source files, preserving attribution and URLs for named User saves and Editable HTML. **My assets** supports folders, moving cards to folders, multi-selection with Ctrl/Cmd/Shift, editable titles/tags, ratings and deletion. Removing a folder moves its assets to the parent; removing a library item does not remove copies already used in projects. Browser collections are specific to the site address and are removed by clearing site storage.


Regenerate the five adapted lesson projects with `node tools/build-lessons.mjs`. The builder and its vendored source modules/recording are in `tools/`; provenance and the adaptation scope are documented in [the lesson notes](../editor/examples/lessons/README.md).

### Labels and scans

**Settings → General → Show object names** overlays names in each viewport pane, including in split view. Press **Alt+Shift+L** in the Blender preset or **Shift+L** in the Basic preset to toggle the overlay, or rebind it in **Settings → Shortcuts**. **Settings → General → Transform gizmo size** changes the size of the move, rotate, and scale handles across projects. It defaults to 75%. **Auto-hide top menu** lets the viewport fill the space up to the top edge, where you can reveal the menu.

Select a Gaussian scan and open **Components → Gaussian Splat** to turn on **Points only** or adjust point size in pixels. This shows one colored point at each Gaussian center. In the Gaussian view, **SH degree** sets how much view-dependent color to use from the file. Degree 0 uses the base color from every angle. Higher degrees can preserve effects such as changes in reflections as you move around, up to the degree stored in the scan.

Use **Min. opacity** to cut low-opacity splats as a confidence proxy. **Min. splat size** and **Max. splat size** compare the longest Gaussian standard-deviation axis in scan-local units. A zero threshold disables that filter. These reversible filters apply in both Gaussian and Points only views and leave the imported scan data intact.

The outliner uses distinct icons for cameras, projectors, lights, models, groups, meshes, curves, shapes, points, and scans. Click the `<>` icon next to a scripted object to open its code.

## Empties and modeling references

Use **Add → Empty** to place an axes, arrow, circle, cube, sphere, or cone handle at the 3D cursor. Empties can parent objects and drive ordinary transforms. Change their shape and size in **Object → Empty Display**. The display handles are editor guides.

**Add → Image → Reference** places an image at its scene depth. **Background** puts the image behind scene geometry. **Empty Image** creates a placeholder with a **Choose image** button in Object properties. Image references have an opacity control. For an image that should render in Play or export, use **Mesh Plane**. [Blender empty display reference](https://docs.blender.org/manual/en/5.0/modeling/empties.html)

**Add → Modeling Reference** imports point clouds, Gaussian splats, or OpenVDB files as editing guides. Imported scalar VDBs use an extracted surface. Level sets use the zero crossing and density grids use a fraction of their sampled density range. Large grids use a coarser sampling step. The guide preserves the grid's transform. [OpenVDB sample volumes](https://www.openvdb.org/download/)

In **Build mesh** or **Polybuild**, choose **Surface / reference** as the placement. New points use the closest visible mesh, point-cloud sample, or splat hit under the cursor. **Face project** also uses those hits when snapping an existing selection. Keep the reference visible with viewport overlays and hide any object covering the surface you want to use. Reference guides are excluded from scene playback.

## Quick rigs, blend shapes, and vertex poses

Select an unbound mesh and open **Armature → Quick Rig**. **Humanoid (T-pose)** fits the bones to the local bounds of a Y-up character with arms extended along X. Choose **Pose Rig** and move a **Hand IK** or **Foot IK** bone. Use the **IK Controls** bone collection to isolate those handles. **Four-bone chain** follows the mesh’s longest local axis. Both presets bind automatic weights. Switch to Armature Edit Mode to adjust the joints.

Select the bound mesh and choose **Paint Weights** to draw, smooth, or mirror a correction. **Clean Weights** removes influences below **Threshold** and normalizes each affected rest position. If every influence falls below the threshold, the strongest receives the full weight. Undo restores the previous weighting.

In **Geometry**, enter a blend shape name and choose **New Shape**. An editable copy appears beside the original. Move or sculpt its vertices, then choose **Apply Shape**. Adjust the named influence on the original and click its keyframe diamond to animate it. **Edit** reopens that target. Shape drafts use the viewport’s 20,000-position edit limit and require matching topology. Apply any modifier stack before authoring shapes.

For frame-by-frame vertex deformation, move the playhead and choose **Geometry → Edit Vertex Pose**. Edit the copy and click **Key Frame**. Repeat at another frame and scrub between them. Inserting an in-between starts from the interpolated pose. These keys appear in the mesh’s **Vertex Poses** timeline clip. Blend shapes and vertex poses deform the mesh before the authored armature poses it.

## Armatures

Choose **Add → Armature** to create a rig with one root bone at the 3D cursor. With the armature selected, press **Tab** to enter **Armature Edit Mode**. Move a head, tail, or whole bone to edit its rest shape. Connected joints move together. The inspector shows endpoints in armature space in Edit Mode and parent-local space in Object Mode. **Shift+A** adds a bone at the cursor, and **E** extrudes a child from the selected tip with the Blender keymap.

Select whole bones and press **X** or **Delete**, then choose **Bones**. Surviving children and rigid attachments move to the closest surviving parent and retain their authored world transforms. Surviving bones retain their rest endpoints. To split a chain, set **Subdivision cuts** and choose **Subdivide Bones**. Subdivision keeps the original head bone's UUID, connects the new segments, and redistributes automatic and painted weights along them. Connected children follow the last segment. Remove Rapier body settings before subdividing a bone with a body. Both edits support undo and redo after saving the project with history enabled. [Blender Delete Bones](https://docs.blender.org/manual/en/4.5/animation/armatures/bones/editing/delete.html) · [Blender Subdivide](https://docs.blender.org/manual/en/4.5/animation/armatures/bones/editing/subdivide.html)

Select bones with side names such as `Arm.L`, `Forearm.L.001`, or `LeftHand` and choose **Symmetrize Bones** in Armature Edit Mode. The tool reflects rest joints, roll, and the authored pose across the armature's local X plane. It creates missing opposite bones and updates existing counterparts in place. If both partners are selected, the right bone is the source. IK and constraint targets look for an opposite named bone or scene sibling and otherwise use the shared target. Local limits and Rapier hinge ranges mirror with the bones. World-axis limits use the mirrored bounds for an axis-aligned plane and their authored world values on a tilted plane. Use `threeditor_bone_symmetrize` through the editor API or WebMCP. [Blender Symmetrize](https://docs.blender.org/manual/en/4.5/animation/armatures/bones/editing/symmetrize.html)

Enable **X-Axis Mirror** in Armature Edit Mode to move, rotate, scale, or edit the roll of paired bones together. The active bone drives the pair if both partners are selected. Shared center joints stay on the local X plane. Each gesture is one undo step. For scripted joint edits, pass `mirror: true` to `threeditor_bone_edit_joints`. [Blender X-Axis Mirror](https://docs.blender.org/manual/en/latest/animation/armatures/posing/tool_settings.html)

Choose **Pose Mode** in the viewport mode menu or press **Ctrl+Tab** with the Blender keymap. Pose transforms are offsets from rest. Use **Alt+G**, **Alt+R**, and **Alt+S** to clear location, rotation, and scale. **Reset Pose** clears all channels on the selected bone or the whole armature. [Blender armature and rest pose reference](https://docs.blender.org/manual/en/2.81/animation/armatures/introduction.html)

In the **Armature** tab, use **Bone Collections** to organize a rig. Add top-level collections or subcollections, choose their parents, and reorder their siblings with the arrows. **Assign** adds the selected bones to the active collection, **Unassign** removes that membership, and **Move Here** makes it their only collection. In Armature Edit or Pose Mode, **M** opens Move to Bone Collection and **Shift+M** opens the membership menu. **Select** and **Deselect** work on the active collection’s direct members. Removing a collection promotes its subcollections and keeps its bones.

The circle controls viewport guide visibility. A bone shows if any of its collections and all of that collection’s ancestors are visible. With one or more stars active, only explicitly soloed collections show, including any soloed collection under a hidden parent. Unassigned bones show when solo is off. Attachments and deformation continue to evaluate. Extruded and subdivided bones inherit membership. New symmetrized bones use the opposite named collection when it exists, or share the source collection otherwise. [Blender Bone Collections](https://docs.blender.org/manual/en/latest/animation/armatures/properties/bone_collections.html)

The **Bone Collection** Logic Node resolves a collection by name or ID and reads a bone by zero-based hierarchy index. It can include subcollections, counts each bone once, and reads members regardless of their guide visibility. The editor API and WebMCP expose `threeditor_bone_collection_list`, `threeditor_bone_collection_set`, `threeditor_bone_collection_assign`, and `threeditor_bone_collection_remove`.

To keep an object rigid as the rig moves, select it and then add the desired bone to the selection so the bone is active. Press **Ctrl+P** and choose **Bone (Keep Transform)**. This also works for curves, pencil strokes, lights, cameras, and empties. For weighted deformation, select a mesh, stroke, curve, or point cloud, choose a rig in its **Armature** tab, and click **Bind Automatic Weights**. The binding blends one to four bones by distance to their rest segments. Edit Mode shows the original geometry, and Play uses the deformed geometry.

Select an armature in Object Mode and press **Ctrl+A** to apply its location, rotation, or positive uniform scale. The bake preserves rest and posed bone placement, attachments, painted weights, and Rapier capsule dimensions. It rebases compatible position and scale tracks in the Timeline. Applying a rotation to a rig with Euler rotation keys on its root bones requires rebaking those keys first. The editor API and WebMCP expose the same command as `threeditor_object_apply_transforms`.

In Logic Nodes, **Armature Bone** finds a bone by name, UUID, or zero-based hierarchy index. It exposes world-space head and tail, parent, rest length, connection status, the rig's bone count, and the **Mirrored Bone** with the opposite name. Connect either bone socket to a transform action or **Reset Bone Pose**. The editor API and WebMCP expose rig editing through `threeditor_armature_create`, `threeditor_armature_get`, `threeditor_bone_add`, `threeditor_bone_edit_rest`, `threeditor_bone_subdivide`, `threeditor_bone_delete`, `threeditor_armature_reset_pose`, `threeditor_bone_attach`, and `threeditor_armature_bind`. [Bending signal flag tutorial](../editor/examples/lessons/README.md#rig-a-bending-signal-flag)

### Grab a joint to pose

In **Pose Mode**, drag a joint in the viewport and the body follows. A hand or foot bends its limb, and the shoulder and back lean in once the arm is straight. The hips carry the body over feet that are on the floor. The chest, neck, and head bend the back as a curve. An elbow or knee swings while its hand or foot is held. Hold **Alt** during the drag to move toward or away from you, and press **Escape** to cancel. Each drag is one undo step and works with Auto Key.

To keep a hand or foot in place, select it and click **Pin or Unpin Hand or Foot** in the tool options. Pinned bones are green and are saved with the project. A drag stops where a pin would have to give. **Joint Limits** stops shoulders, hips, wrists, ankles, and the head at the range of a body. Captured poses already past that range are not snapped back. Turn off **Grab Joints** to box-select over a figure.

Whole-body dragging needs a humanoid with recognizable hand and foot names. Other armatures turn or move the bone you drag.

The editor API and WebMCP expose `threeditor_armature_grab_joint` and `threeditor_armature_set_pins`.

### Correct a motion

Over captured or keyed motion, a drag becomes a correction. It goes on a **Combine** strip above the motion, and the motion itself is not changed. **Correction Reach** in the tool options sets how many seconds the correction eases in and out. Enter 0 to shift the whole take. More drags add to the same strip. Mute that strip to compare with the original, or edit its keys in the timeline. If you move the motion strip, move its corrections strip with it.

**Save Corrected Motion as Clip** records the result as a new clip on the figure. The new clip replaces the old strips in the timeline, which stay there muted. Constraints and IK are not recorded.

Turn off **Correct Motion** to pose without a correction. The motion then takes over again when the playhead moves, unless you key the pose.

Agents use `threeditor_armature_grab_joint` with `reach`, then `threeditor_armature_save_motion`.

### Motion capture

Import a `.bvh` file, or drop it on the viewport, to add the performer's skeleton as an armature. Its take appears on the timeline at the playhead. The scale is detected from the performer's height, so files in centimetres, inches, or metres all arrive at life size.

To give the motion to another figure, select that figure and open its **Armature** tab. Choose a take under **Motion** and click **Apply Motion**, or click **Apply BVH File…** to skip the performer's skeleton. The figure needs hands, feet, and a head with recognizable names, such as those from Mixamo, VRM, SOMA, or Quick Rig. Proportions and rest poses can differ. Turn off **Travel across the floor** to keep the figure in place. The status line counts the bones that had no match. Those hold their rest pose. IK controls on a Quick Rig follow the hands and feet.

An imported GLB, VRM, or FBX character has a native skeleton. Select the model and click **Convert to Armature** to pose, key, and constrain its own bones, or to give it motion. The mesh, skin weights, and clips are kept. Convert before adding timeline keys to the model's bones, since those keys use the old bone axes.

The editor API and WebMCP expose `threeditor_armature_import_motion`, `threeditor_armature_motion_list`, `threeditor_armature_apply_motion`, `threeditor_armature_convert_skeleton`, and `threeditor_armature_sample_motion`. Each change is one undo step.

### Bone attachments

In Logic Nodes, connect a game event to **Attach to Bone**, and choose the scene object and bone. The object follows the evaluated bone, including IK or Rapier motion. **Detach from Bone** moves a directly attached object back to the scene root. Both nodes keep the object’s world transform by default. Turn off **Keep World Transform** to reuse its local coordinates under the new parent. Attach a group to carry its meshes, strokes, curves, lights, or cameras together. If a light uses a separate target object, keep that target in the same group to carry its aim. [Blender object-to-bone parenting](https://docs.blender.org/manual/en/3.0/scene_layout/object/editing/parent.html#bone-parenting)

**Bone Attachment** reports the closest ancestor bone and whether it is the direct parent. Use `threeditor_bone_attach` for undoable scene edits and `threeditor_bone_attachment_get` to inspect direct or inherited attachments. Attachments that would break IK or introduce a constraint cycle are rejected. Keeping the world transform requires a local transform representable by position, rotation, and scale.

### Pose Library

In Object or Pose Mode, open **Armature → Pose Library**. **Save Pose** captures the authored pose of the whole rig. Enable **Selected bones only** to capture or apply part of a pose. Edit **Name** to rename it and use **Update Pose** to replace its stored transforms. **Apply Pose** blends from the current pose using **Factor** from 0 to 1. **Apply Flipped** mirrors across the rig’s local X axis and swaps side names such as `Arm.L` and `Arm.R`. The operation is one undo step and honors Timeline Auto Key. [Blender Pose Library](https://docs.blender.org/manual/en/4.0/animation/armatures/posing/editing/pose_library.html)

In Pose Mode, **Ctrl+C** copies the selected bone poses into the editor session clipboard. **Ctrl+V** pastes by bone name on the active rig, and **Ctrl+Shift+V** pastes flipped. Saved poses stay with the rig in the project and track bones by ID when they are renamed. Across rigs, names match compatible bones. Both capture paths store rest-relative transforms before IK and constraints. [Blender Copy/Paste Pose](https://docs.blender.org/manual/en/latest/animation/armatures/posing/editing/copy_paste.html)

Use **Apply Armature Pose** in Logic Nodes to respond to an event. It can read a pose from another armature, blend or flip it, and optionally restrict it to a bone collection and its children. Dynamic Rapier bodies keep their simulated pose during Play. **Armature Pose Asset** checks for a saved pose and reports how many bone channels it contains. In the editor API and WebMCP, use `threeditor_armature_pose_list`, `threeditor_armature_pose_save`, `threeditor_armature_pose_apply`, and `threeditor_armature_pose_remove`.

### Object and bone constraints

Open **Constraints** on an object or **Armature → Bone Constraints** on an authored bone. Add Copy Location, Copy Rotation, Copy Scale, Copy Transforms, Limit Location, Limit Rotation, Limit Scale, Limit Distance, Damped Track, Stretch To, or Child Of. Choose an entry to set its target, influence, and available axes or bounds. Use the arrows to reorder the stack. The stack evaluates top to bottom, then IK runs on its affected bones. [Blender constraint stack](https://docs.blender.org/manual/en/4.1/animation/constraints/interface/stack.html)

Copy constraints can target a scene object or another bone. Use **Head / Tail** to select a point along a target bone when the constraint uses a position. **World Space** uses scene coordinates, **Local Space** uses rest-relative transforms for bones, and **Pose Space** uses each bone’s armature coordinates. Limit Distance uses world units, and Damped Track aims the selected local axis at the target. Limits affect the evaluated pose while the inspector and transform gizmo edit the authored values. A missing target leaves its constraint inactive. Tools reject dependencies that would make a bone follow its own evaluated result.

Click the diamond next to **Influence** to keyframe it on the Timeline. **Constraint State**, **Set Constraint Influence**, and **Set Constraint Target** work on objects and bones by constraint name or ID. **Evaluated Transform** reads world-space location, rotation, and scale. **Bone Pose** reads rest-relative offsets. WebMCP tools `threeditor_constraint_get_stack` and `threeditor_constraint_set_stack` inspect or replace an ordered stack. Use radians for API rotation limits and degrees in the inspector. [Tracking boom tutorial](../editor/examples/lessons/README.md#constrain-a-tracking-boom)

### Stretch To

Add **Stretch To** to a bone or scene object and choose a target. The constraint aims along local Y and scales that axis as the target moves. With **Original Length** blank, a bone uses its rest length and an object uses one local unit. **Capture Length** stores the current target distance before this constraint and later stack entries, with the owner’s Y scale factored out. For a bone target, use **Head / Tail** to choose where along it to reach.

**Swing** aims with the smallest rotation. **Keep X** and **Keep Z** use the selected local axis to control twist. **Maintain Stretch Volume** can adjust both transverse axes, one axis, or neither. **Bulge** controls the amount of squash, and the optional limits and smoothness control how it tapers. [Blender Stretch To reference](https://docs.blender.org/manual/en/latest/animation/constraints/tracking/stretch_to.html)

In Logic Nodes, **Stretch To State** reads the current unscaled target distance, original length, and stretch ratio. **Set Stretch To** changes length, captures it, or adjusts volume and rotation. Use the existing constraint nodes to change the target and influence. WebMCP can configure `stretchTo` via `threeditor_constraint_set_stack` and capture length with `threeditor_constraint_capture_stretch_length`.

### Child Of and parent switching

Add **Child Of** and choose a target bone or scene object. **Set Inverse** captures the target's current transform so its motion starts from there. Capture each inverse with the other Child Of entries inactive. **Clear Inverse** resets that offset. The owner keeps its original Outliner parent. A constrained group can carry a mesh, Pencil strokes, curves, lamps, and cameras together. If a spot or directional light uses a separate target object, place that target under the same group to carry its aim too. [Blender Child Of reference](https://docs.blender.org/manual/en/latest/animation/constraints/relationship/child_of.html)

Select a destination Child Of entry and choose **Switch Parent**. The destination takes over at full influence, the other Child Of entries turn off, and the owner's current world pose becomes the new offset. Stack Child Of entries after other transform constraints for predictable switching. Full influence preserves the affine transform, including shear from rotated nonuniform scales. Partial influence blends location, quaternion rotation, and scale.

Use **Switch Constraint Parent** in Logic Nodes for handoffs triggered by gameplay, a stream, or input events. WebMCP exposes the same operations through `threeditor_constraint_set_inverse` and `threeditor_constraint_switch_parent`. A Child Of target can be a Rapier-driven dynamic bone. [Prop handoff tutorial](../editor/examples/lessons/README.md#switch-a-prop-between-two-bones)

### Inverse kinematics

Select the end bone and choose **Add IK Target** in the **Armature** tab to place an Empty at its tip. **Shift+I** also adds IK, using another selected object as the target when available. Move the target to pose the chain. Assign a **Pole Target** to control the bend direction, such as which way an elbow points. **Chain Length** starts at the endpoint and walks up the hierarchy. Zero includes every available ancestor. **Use Bone Tail** switches the endpoint between the selected bone’s tail and head. [Blender IK reference](https://docs.blender.org/manual/en/5.0/animation/constraints/tracking/ik_solver.html)

**IK Influence** blends the solved and authored rotations. Chains preserve their lengths and reach toward distant targets as far as they can. Targets belong outside the solved chain and its descendants. Kinematic Rapier bodies can follow the solved pose, and dynamic bones get their pose from Rapier.

Logic Nodes can move the target with object actions, change the blend with **Set IK Influence**, or read the result with **Armature Bone**. WebMCP exposes `threeditor_bone_set_ik` and `threeditor_bone_create_ik_target`. The armature inspection tool returns evaluated world heads and tails alongside the saved local transforms. [Reach-controlled arm tutorial](../editor/examples/lessons/README.md#pose-a-reach-controlled-arm)

### Bone deformation and envelopes

Select a bone in **Armature** and turn off **Deform** to use it as a control bone. That bone can still drive IK, constraints, children, and rigid attachments. Its painted weights remain stored for when Deform is enabled again.

On bindable geometry, set **Weights** to **Bone Envelopes** and choose **Bind Envelope Weights**. In the bone inspector, set **Head Radius**, **Tail Radius**, **Envelope Distance**, and **Envelope Weight**. Radii taper along the rest bone and use spherical ends. Distance adds a quadratic falloff outside the inner envelope, and Weight changes the balance where influences overlap. Changes apply live. Vertices outside every envelope stay in place unless you paint weights on them. Existing bindings use automatic distance-based weights. Enable **Show Bone Envelopes** to see the inner radius and falloff guides for selected bones. [Blender bone deformation reference](https://docs.blender.org/manual/en/5.0/animation/armatures/bones/properties/deform.html)

Use **Bone Envelope** in Logic Nodes to inspect settings and sample a world point against the evaluated pose. **Set Bone Deform** changes one setting, and **Bind Armature** and **Armature Binding** manage and inspect a geometry binding. For the editor API and WebMCP, use `threeditor_bone_set_deform`, inspect `deform` in `threeditor_armature_get`, and pass `mode: "envelope"` to `threeditor_armature_bind`.

### Bendy Bones

Select a bone in Armature Edit Mode and set **Bendy Bones → Segments** to a value from 2 to 32. Weighted geometry follows the curved segments. Connected neighboring bones guide the start and end tangents. **Ease In** and **Ease Out** change the handle lengths. **Curve In/Out X/Z** shift the handles across the bone, and **Roll In/Out** twist the curve. With the bone selected, the viewport shows its sampled centerline.

Choose **Start Handle** or **End Handle** to use a different bone in the same armature. **Automatic** follows the connected parent or first connected child. **Absolute** aims from the start control’s head or toward the end control’s tail. **Relative** uses the control’s displacement from rest inside the rig, and **Tangent** uses its local Y orientation. A custom type with no assigned bone gives a straight tangent. You can use nondeforming control bones as handles.

In Pose Mode, the same controls add offsets to the rest curve. They support Timeline keyframes, Auto Key, and the Pose Library. The bone still has one transform for rigid attachments, IK, and Rapier. Set Segments to one before subdividing the actual bone hierarchy. [Blender Bendy Bones](https://docs.blender.org/manual/en/latest/animation/armatures/bones/properties/bendy_bones.html)

**Bendy Bone** in Logic Nodes reports the pose offsets and samples a world-space point and tangent. **Set Bendy Bone Pose** sets one offset. Roll uses degrees in the inspector and Logic. The editor API and WebMCP expose `threeditor_bone_set_bend` and `threeditor_bone_sample_bend`. The setter takes roll in radians.

Use **Bendy Bone Handle** to read the configured type and effective handle bone. **Set Bendy Bone Handle** changes a handle at runtime, and `threeditor_bone_set_bend_handle` edits it with undo. Duplicating or symmetrizing a rig remaps handle bones along with the rig. Deleting a handle clears its assignment, and subdivision preserves Absolute end handles at the original tail.

### Weight Paint

Select bound geometry and choose **Armature → Paint Weights** or **Weight Paint** from the viewport mode menu. Pick a **Weight Bone** to see its influence from blue at zero to red at full weight. Set the brush radius, strength, and weight, then drag over the rest geometry. **Shift+drag** reduces the active bone’s weight. **Smooth** blends weights across adjacent mesh or curve vertices. **Paint Through** includes back-facing mesh vertices. Each stroke can be undone, or cancelled with **Esc** before release. [Blender weight-paint reference](https://docs.blender.org/manual/en/5.0/sculpt_paint/weight_paint/introduction.html)

Other bones share the remaining influence so the weights stay normalized. The binding’s influence count limits how many bones affect each vertex. Painted weights are saved by rest position, so vertices at the same point share their weights across seams. New or repositioned rest points use automatic weights. **Reset Painted Weights** restores automatic weighting on the entire object.

Enable **X-Axis Mirror** in Weight Paint to paint matched rest vertices across the armature's bind-space X plane. A stroke on `Arm.L` paints `Arm.R` on the opposite side. A bone without a named partner paints its own influence on both sides. The brush pairs vertices by position, including coincident seams. **Set Bone Weight** has the same option in Logic Nodes, and `threeditor_armature_set_weights` takes `mirror: true`. [Blender Weight Paint symmetry](https://docs.blender.org/manual/en/latest/sculpt_paint/weight_paint/tool_settings/symmetry.html)

Use **Bone Weight** and **Set Bone Weight** in Logic Nodes to read or change a vertex’s weight in Play. The editor API and WebMCP expose inspection, undoable assignments, and reset through `threeditor_armature_get_weights`, `threeditor_armature_set_weights`, and `threeditor_armature_clear_weights`.

### Bone physics

On a bone’s **Armature** tab, set **Bone Physics** to **Kinematic capsule** to follow the evaluated pose or **Dynamic capsule** to respond to gravity, contacts, and impulses, on the timeline and in Play Scene. Dynamic child bones can use ball, hinge, or fixed parent joints. Hinges have a local axis and optional angle limits measured from the pose at the start of playback. A dynamic root can move freely or use **Anchor Root** to joint it to its armature. Set **Rig Collider** on a scene mesh to use its bounds as a fixed or moving box. [Rapier joint reference](https://rapier.rs/javascript3d/classes/JointData.html)

Use **Apply Bone Impulse** with a dynamic bone and a world-space impulse. **Bone Velocity** reads its speed and velocity vector. **On Bone Contact** fires when contact starts or ends and can filter by collider. **Reset Bone Pose** also resets a simulated bone’s velocity. The editor API and WebMCP expose configuration through `threeditor_bone_set_physics` and `threeditor_armature_set_collider`. Playable exports include the Rapier WebAssembly when a project has a physics rig. [Pendulum tutorial](../editor/examples/lessons/README.md#simulate-a-rapier-pendulum)

## Stock material looks

Choose **Material → Stock look** on a mesh or group. On a mesh, select the material slot first if there is more than one. On a group, the look applies to every existing mesh slot in its enabled hierarchy. Switch to **Preview** to see the shader. Look parameters appear below the selector and include fill color, ink color, and outline width. Click a diamond to keyframe a parameter. On a group with a common look, edits and keys apply to all its mesh material slots.

- **Line drawing** exposes the shade threshold for the ink-and-paper effect.
- **Blueprint** exposes grid frequency and line width.
- **Sketch** exposes hatch frequency and width.
- **Neon** exposes glow intensity, falloff, and rim intensity. Enable **Bloom** to spread the glow.

Choose **Disable look** to restore the material from before the stock look was applied. Older scenes without a saved original restore a standard material. You can undo either operation.

In WebGL, select a mesh and choose **New shader** to open a starter GLSL fragment shader. Open **Material → Program** for the vertex shader or program info. A custom float such as `uniform float gain;` can be added to Program Info as `"gain": { "value": 1 }` under `uniforms`. Use a hex value such as `"#83a9e1"` for a color uniform declared as `vec3`. Numeric, color, and toggle uniforms appear under Material with keyframe diamonds. The shader and its uniforms save with the scene.

## Editing node graphs

### Node graph components

Select a scene object or Empty and choose **Components → Add Component** to attach Geometry Nodes, Shader Graph, or Logic Nodes. **Geometry Nodes** starts with the host mesh connected when the object has an editable mesh. **Blank Geometry Nodes** starts with only Mesh Output. Connect a primitive or another geometry source to generate a mesh. Add **Host Geometry** whenever you want to use the host mesh as an input.

Geometry on an Empty or other non-mesh host produces a mesh that follows the host's transform. A **Shader Graph** component shades Standard and Physical materials on the host and its children, including generated geometry. Mesh material graphs can still be edited per material slot. In Logic Nodes, **Self** targets the host and **Host Object** exposes it as a typed socket. [Generative Empty tutorial](../editor/examples/lessons/README.md#generate-a-mesh-from-an-empty)

### Shortcuts

These shortcuts apply in **Geometry Nodes**, **Shader Graph**, and **Logic Nodes**. Hover the graph canvas, or focus it with Tab. **Shift+A** and **F3** open the compact Add Node catalog. Search by node name or browse by category, then choose a result. Move the node into place and click or press Enter to confirm.

| Shortcut or gesture | Action |
| --- | --- |
| **A**, **Alt+A**, **B**, **Shift+click** | Select all, clear selection, box select, or toggle one node |
| **G**, **Shift+D** | Move or duplicate the selection. Click or press Enter to place it, or press Esc to cancel |
| **Shift+S** | Swap the selected node for another type and reconnect compatible sockets |
| **Ctrl/Cmd+C**, **Ctrl/Cmd+V** | Copy or paste nodes and their internal links |
| **J**, **Shift+J** | Connect compatible sockets from left to right. Hold Shift to replace existing links |
| **X**, **Delete**, **Ctrl+X** | Delete nodes. Use Ctrl+X to reconnect compatible links through the deleted nodes |
| **M** | Mute selected nodes and bypass matching connected sockets |
| **Ctrl+right-drag**, **Ctrl+Alt+right-drag** | Cut or mute the links crossed by the stroke |
| **Alt+drag** a node title | Detach its links and move it |
| **Home**, **Numpad Decimal** | Frame all nodes or frame the selection |
| **Ctrl/Cmd+G**, **Ctrl/Cmd+Alt+G** | Group the selection or ungroup the selected instance |
| **Tab**, **Ctrl+Tab** | Edit the selected group or return to the parent graph from the canvas |

Drag an existing input link away to disconnect it. Drag an unused socket into empty space to open the catalog filtered by socket type. Move an unconnected compatible node onto a link to insert it. [Blender node editing reference](https://docs.blender.org/manual/en/5.0/interface/controls/nodes/editing.html)

All three catalogs include scalar math, remapping, and vector operations. **Math Expression** accepts X, Y, Z, constants such as `pi`, arithmetic, and functions such as `sin`, `clamp`, and `maprange`. For example, `0.5 + sin(x * 2) * 0.5` oscillates between zero and one. **Math Expression Field** evaluates the formula separately at each geometry sample.

### Reusable node groups

Select nodes and press **Ctrl/Cmd+G**. The shared editor moves them into a group and turns wires that cross its boundary into **Group Input** and **Group Output** sockets. Rename the group in its header. Select an unlinked input or an output on a node inside the group and click **Expose socket** to add a control to the interface. Rename exposed sockets on the Group Input or Group Output card. Select an interface socket and click **Remove socket** to remove it and its wires from each instance.

Find existing definitions under **Groups** in **Shift+A**. Instances share the internal graph and each instance can supply its own input values. Copy and paste an instance into a graph of the same kind to bring along its definition. Use **Ctrl/Cmd+Alt+G** to expand the selected instance into ordinary nodes and preserve its connections. The definition remains in the catalog. Logic groups can expose event sockets, and each instance tracks its own event state. [Blender node groups](https://docs.blender.org/manual/en/5.0/interface/controls/nodes/groups.html) · [Reusable ripples tutorial](../editor/examples/lessons/README.md#reuse-a-node-group)

### Curves in Geometry Nodes

**Curve Line**, **Curve Circle**, **Bézier Segment**, and **Spiral** generate curves. **Join Curves** combines splines into one socket. **Reverse Curve** flips each spline's direction, **Trim Curve** keeps an interval defined by factor or distance, and **Resample Curve** spaces the points by count or approximate distance. **Curve Length** measures the combined length of the splines. **Sample Curve** retrieves position, tangent, and normal at a factor or distance along that combined length.

Use **Curve to Points** with **Instance on Points** to arrange objects along a curve. Point Orientation can align your instances with the tangent or the curve normal. **Curve to Mesh** sweeps a supplied profile along the path. Profile coordinates use X and Z, with Y as the editor's up axis. Connect a field to **Scale** to vary the cross-section along the path. **Fill Caps** closes open paths whose profile is a loop. [Blender curve nodes](https://docs.blender.org/manual/en/5.1/modeling/geometry_nodes/curve/index.html) · [Tapered curve tutorial](../editor/examples/lessons/README.md#sweep-a-tapered-curve)

## Shader Graph

Select a mesh with a Standard or Physical material, choose the **Shader Graph** workspace, and click **New shader graph**. Select a material slot in the header when the mesh has more than one. Use **Use WebGPU** to enable the project's node-capable renderer. **Material Preview** and **Preview** show the graph alongside the editor, and **Play Scene** and playable exports use the same material.

The **Material Output** node accepts base color, roughness, metalness, emission, opacity, normal, and vertex position. Unconnected inputs use the material's existing settings. Use **Checker** or **Perlin Noise** to drive **Mix Color**, or use **Base Color Texture** to sample the map assigned in the Material tab. **Transform UV** sets the pattern scale and offset. **Time** can drive an offset or another numeric socket.

Graphs save with the material, so meshes sharing that material also share its graph. Graph edits and removal support undo. In a WebGL project, the authored material supplies the fallback appearance. [Animated TSL glaze tutorial](../editor/examples/lessons/README.md#animate-a-tsl-glaze)

**Gradient**, **Wave**, **Voronoi**, **White Noise**, and **Fractal Noise** produce procedural patterns. Use **Color Ramp** to map a pattern to two color stops. **Bump** takes a height signal, and **Normal Map** samples the material's assigned normal texture. **Fresnel** and **Layer Facing** respond to the viewing angle. [Blender shader node reference](https://docs.blender.org/manual/en/5.0/render/shader_nodes/)

## Logic Nodes

Select an object or the Scene, open **Logic Nodes**, and choose **New logic graph**. Connect the orange **Then** socket of an event to an action's **Run** socket, then choose **Play Scene**. Use the action's **Target** picker to choose another object. **Self** refers to the object that owns the graph.

Events can fire on start, every frame, at an interval, or in response to keyboard, pointer, or overlap input. **On Overlap** compares the objects' bounding boxes and emits separate **Enter** and **Exit** events. A key input uses a physical key code such as `Space` or `ArrowRight`. Use **Scene Time → Delta Seconds** to make movement independent of frame rate.

Use **Branch** with a Boolean condition or **Sequence** to run two chains in order. **Delay** schedules work for a future frame and allows feedback through **Merge Events**. **Send Event** and **Receive Event** pass named events between graphs and the Streams event bus. **Event Value** reads the numeric payload of the current event. **Set Variable** and **Get Variable** store numbers in the graph's playback instance.

Graph changes save with the project and support undo. In Play, the graphs act on the playback scene. Stop and play again to restart from the authored scene. [Keyboard-controlled gate tutorial](../editor/examples/lessons/README.md#control-a-gate-with-logic-nodes)

### Pointer and controller input

**Pointer Over Object** sends Enter, Over, and Exit events. Over runs each frame while the target or one of its children is the closest visible mesh under the pointer. **On Object Press** uses the same hit test for the selected pointer button. **Pointer Position** reports normalized view coordinates, with 0,0 at the top left. **Pointer Ray** gives the hit object, world-space point, surface normal, and distance. When used on a press or release path, its outputs describe that event's hit, including through a Delay. Connect the point to **Set Position by Vector** in World Space to place an object there. In Play Scene and playable exports, these hit tests follow the active camera’s panoramic lens and attached UV calibration. Uncovered pixels produce a miss. [UPBGE mouse input](https://upbge.org/docs/latest/manual/manual/logic_nodes/input/mouse/mouse_over.html)

**Raycast** makes the same kind of query from a world-space origin and direction. Set **Max Distance**, narrow **Search In** to an object and its children, or use **Ignore** to exclude a hierarchy. Before acting on an optional hit, use **Branch** with the **Hit** output as its condition.

With the Play view or published experience focused, move a stick or press a controller button so the browser can detect it. **Gamepad Button** can fire on Press, Held, or Release. **Gamepad Button Value** also reads analog strength. **Gamepad Stick** reads either stick on a standard controller and supports a radial dead zone and axis inversion. Use **Gamepad Axis** for a raw axis index. **Gamepad Connection** reports when a controller becomes available or disconnects, and **Gamepad Vibrate** runs a short effect on supported devices. Controller and button indices start at zero. [UPBGE gamepad inputs](https://upbge.org/docs/latest/manual/manual/logic_nodes/input/index.html) · [W3C Gamepad specification](https://www.w3.org/TR/gamepad/) · [Interactive control deck tutorial](../editor/examples/lessons/README.md#build-a-pointer-and-gamepad-control-deck)

### Streams and devices

In **Streams**, connect Web MIDI or Web Serial, or enable MediaPipe tracking on an input. In the Logic Nodes **Streams** category, use **On Stream Sample**, **On Stream Change**, or **Stream Threshold** and click **Browse stream topics**. Read the current event with **Event Value** or **Event Text**. Use **MIDI Control**, **MIDI Note**, **Serial Value**, and **MediaPipe Landmark** to read device data directly. Landmark outputs include X, Y, Z, a vector, and whether coordinates are available.

#### MIDI clock and controllers

- Web MIDI works in Chrome, Edge and Firefox on a computer, and in Chrome on Android. Safari doesn't have it. The browser asks for permission once, and the editor then reconnects by itself.
- To turn a parameter with a controller, right-click its name or its value and choose **Assign MIDI Control…**, then move a knob or press a pad. This works for the values in Properties, the parameters of scripts and the constants of songs. **Min** and **Max** set what the ends of the knob mean. The name of a vector offers X, Y and Z, and its value offers the axis under the pointer. A knob sweeps a color through its hues and a menu through its choices, and a pad switches a checkbox on and off. Text fields can't be assigned.
- The same menu then shows the control's number, and has **Change MIDI Control…** and **Remove MIDI Control**. A turn of a knob is one undo step, and one key with Auto Key. These assignments are saved with the project as routes in **Streams**, and work in Play and in published pages too. What a knob changes during Play is not kept.
- To run any command from a controller, right-click its button or its entry in a command menu and choose **Assign MIDI Control…**, then press a pad, key, knob or button. A knob counts when it passes the middle. The same menu removes it. Assignments are kept in the browser, not in the project.
- To sync with Ableton Live on a Mac, turn on the **IAC Driver** in Audio MIDI Setup. In Live's MIDI settings turn on **Sync** for the IAC output, then choose that port under **Follow Clock** in the timeline's Tempo menu. For the other direction, turn on **Sync** for the IAC input, use **Send Clock**, and turn on **Ext** in Live. Use one direction at a time.
- A web page can't join Ableton Link, because Link needs the local network directly. Live can be in a Link session and send its MIDI clock to the editor, which then follows the session.

**Publish Stream Value** shares values through `map.*` topics. In the editor, **Send MIDI Control**, **Send MIDI Note**, and **Send Serial Value** use the existing device connections and the **Arm routed hardware output** switch. Preview samples can animate the scene, and routed hardware output requires a live signal. [Stream-reactive sculpture tutorial](../editor/examples/lessons/README.md#drive-a-sculpture-from-a-stream)

Playable HTML and ZIP exports include a **Live inputs** panel when the scene's Logic Nodes or Streams routes refer to a device. Open the export in a supported browser on HTTPS or localhost and connect MIDI or serial there. For MIDI, select the port. For serial, enter your device's baud rate before connecting. Start the camera or microphone from the panel. For MediaPipe, the player selects a tracker based on the graph, and you can change it before starting the camera. Tracking downloads the model and runtime when first enabled. Device connections and permissions are selected again in the published player. Enable **Arm hardware output** in that player to send MIDI or serial commands. [Web Serial requirements](https://developer.chrome.com/docs/capabilities/serial/) · [Web MIDI specification](https://www.w3.org/TR/webmidi/)

## 2D and 3D areas

Opening **UV Editing**, **Image & Vector**, **Geometry Nodes**, or **Scripting** from the workspace bar puts that editor beside the 3D view. Mask and Warp also open in split panes. Switching between editor workspaces keeps the split direction and divider position. Each pane has its own editor-type picker, so you can use two different editors side by side or switch either back to a 3D viewport. Changing the 3D interaction mode keeps the companion pane open.

Drag the divider or use its arrow keys to resize. Right-click an editor header and choose **Close Area** to give the other pane the full space. The **Split View** dropdown and divider menus also let you change the split direction, swap panes, or choose which area to keep. Focus a divider and press **Shift+F10** to open the menu with the keyboard. Switching to **Layout** collapses an editor split when both remaining panes would show the same Director view.

The UV editor follows the selected editable mesh while its current layout is clean. An unapplied UV draft stays attached to its current mesh, named in the editor header. Apply the draft before selecting another mesh to continue. Click inside the 3D area to select mesh elements and use modeling shortcuts there. Edit Mode draws selected vertices as small orange dots, selected edges in orange, and selected faces with an orange tint.

Turn on **Sync UV and mesh selection** in the UV toolbar to share selection with the 3D pane for the active mesh in Edit Mode. The 3D vertex, edge, or face mode determines what UV selection sends back to the mesh. Select both UV endpoints to select an edge, or all its corners to select a face. Selecting an element in 3D highlights its UV copies across seams.

## Geometry Nodes

Select a mesh, open **Geometry Nodes**, and choose **New graph**. The starter graph passes **Mesh Input** to **Mesh Output**. Insert **Transform Geometry** between them or connect a **Box**, **Sphere**, **Grid**, or **Cylinder** directly to **Mesh Output**. **Join Geometry** combines two meshes, and **Set Material Index** assigns a branch to one of the object's material slots. **Number**, **Add**, and **Multiply** can drive sockets such as translation and radius.

Drag between sockets or click a socket at each end. A new link replaces the existing link at that input. Use the × beside a linked input to disconnect it. Drag a node by its title, drag empty space to pan, scroll to zoom, and use **Frame all** to bring the nodes into view.

The graph runs at its position in the mesh’s **Modifiers** stack. A disconnected output shows the geometry going into the modifier. Undo restores graph edits and node positions. Project JSON and Editable HTML retain the editable graph, and Play uses the evaluated mesh. Use the modifier’s apply action to bake the graph into the mesh.

### Fields and named attributes

**Position**, **Normal**, **Index**, and **Random Field** vary per vertex. Connect them through field math to **Set Position** for a deformation, or use **Greater Than Field** to select which vertices move. Field sockets also accept constant numbers, and **Constant Field** converts a linked Number or math result into a field.

**Store Named Attribute** writes a scalar field to the mesh. **Read Named Attribute** reads it in a later geometry step. The Shader Graph's **Named Attribute** can use the same value to drive color, roughness, or another numeric socket. [Field-colored wave tutorial](../editor/examples/lessons/README.md#color-a-wave-with-a-geometry-field)

**Geometry Proximity** measures distance and finds the closest X, Y, and Z on a target mesh's faces, edges, or vertices. It samples the position of the current vertex or point. **Distribute Points on Faces** uses seeded, area-weighted sampling. **Instance on Points** can align copies to the surface normal and lets fields drive their scale and rotation. Connect **Realize Instances** to **Mesh Output** to produce the final mesh. [Blender Geometry Proximity reference](https://docs.blender.org/manual/en/5.1/modeling/geometry_nodes/geometry/sample/geometry_proximity.html)

### Armature Curves

In Geometry Nodes, add **Armature Curves** and choose a rig or an individual bone. **Host Armature** uses the graph object’s bound rig, its attached bone, or the rig itself when the graph is on an armature. An optional **Bone Name or UUID** or **Bone Collection** filters the output. Each bone produces a separate spline in the graph host’s local coordinates, including the sampled centerline of a Bendy Bone.

### Armature Deform

Connect **Armature Deform** between any mesh-producing node and **Mesh Output**. Pick an armature or bone, choose **Automatic** or **Bone Envelopes**, and use **Influence** to blend the deformation per vertex. The node follows the evaluated pose, including bend, constraints, and playback. Use either a host armature binding or the node for a single deformation pass. The API and WebMCP tool `threeditor_geometry_add_armature_deform` create an editable modifier with the connections in place.

Connect the output to **Curve to Mesh** with a **Curve Circle** profile to build tubes that follow the rig. **Curve to Points** can place instances along a bone instead. The output follows the evaluated pose, including constraints, IK, and playback physics. Turn on **Rest Pose** to read the authored shape. The editor API and WebMCP expose the same points through `threeditor_armature_sample_curves`.

### Repeat and Simulation

**Repeat** runs its body for the number of **Iterations** you set. Open the body on the node card. **Repeat Input** provides the geometry and numeric value carried from the previous iteration, plus a zero-based **Iteration** count. Connect the updated state to **Repeat Output**. The node returns the final state to the parent graph. Zero iterations pass through the starting state, and a Repeat body can contain another Repeat.

**Simulation** carries geometry and a numeric value between fixed steps during **Play Scene**, video rendering, and playable exports. **Simulation Input** supplies the previous state, **Delta Seconds**, elapsed time, and the step number. **Simulation Output** becomes the state for the next step. The editor shows the authored starting state, and restarting Play starts the simulation from that state. Simulation zones live in the main geometry graph and can contain Repeat nodes in their bodies.

Open **File → Examples → lessons → Stairs with Repeat** or **A simulated pinwheel** to inspect complete graphs. [Node lessons](../editor/examples/lessons/README.md#node-tutorials)

## Split views

In the 3D viewport, open the command palette with **F3**. **Vertical Split** places two areas side by side. **Horizontal Split** stacks them. Drag the divider to resize the areas, or focus it and use the arrow keys. Right-click a 3D pane and choose **Close Pane** to expand the other pane. You can also hover a pane and run **Close Area** from the command palette.

Both areas share object and mesh selection. Each pane has its own Director angle, projection, and orbit point. A pane using a scene camera, light, or projector shows the shared selection from that source. Select a source in the viewport camera menu to compare it with the Director. The split direction, divider position, and camera choices are saved with the project.

Hover the pane you want to control before pressing **Backtick**. The View Navigation pie applies Camera, axis views, Frame Selected, and the center projection toggle to the pane that opened it. Camera switches between the pane's Director view and its remembered scene camera. To assign a scene camera, select it in the Outliner, then hover the pane and press **Ctrl+Numpad 0**. In the Blender keymap, **Shift+Backtick** flies the hovered Director, scene camera, light, or projector view. **Option/Alt+Shift+P** plays the scene from the hovered pane and leaves the other pane visible. Press it again to stop. Presentation mode fills the window.

## Outliner and Properties

The Outliner stays above Properties, with a divider you can drag or resize with the arrow keys. Search filters the hierarchy and includes parents of matching objects. The vertical icon rail below the Outliner contains Scene and the property tabs that apply to the selection. Assets, Streams, Project, and Settings sit below the divider in the same rail. Open **Scene** for Background, Environment, Fog, Bloom, and Focus. Each setting has its own row under its group, and only settings that apply show: Linear fog shows Color, Start and End, Exponential fog shows Color and Density, and Bloom and Focus settings appear when they are on. Click a group's chevron to fold its settings; the editor remembers which groups are folded. The keyframe diamond after each label keys that setting on the Timeline. Environment **Intensity** scales the environment lighting, and **Rotation** turns it, except when Default follows a texture background, which follows the background's rotation. A Default environment with a Color background lights the scene with that color; with no background it uses a bright studio room, which can wash out projectors.

Use the editor-type glyph at the top left of the main view, Outliner, Properties, or Timeline to change what that pane hosts. Choosing a docked editor moves its live panel. **Close Area** at the bottom of the same menu closes the pane. The Outliner and Properties give their room to each other, and the sidebar and timeline buttons in the top bar bring closed panes back. The 3D view can't be closed when it is the only pane there. Script and 2D editing share one live editor and open alongside the viewport.

**Console** under **Scripting** shows recent editor and Play Scene messages. Filter by level or search by message and source. Warnings, errors, uncaught exceptions, and promise rejections appear alongside normal logs. **Clear** empties the current session’s history. WebMCP can read the same messages with `threeditor_console_get`.

**Shader & Texture Nodes** contains material graphs and procedural texture nodes such as Checker, Perlin Noise, Voronoi, Wave, and Gradient. Use **Image & Vector** for image and vector editing.

Under **Data**, **Project Files** browses, searches, imports, and downloads the files stored with the project. Select a supported model or scene file and click **Open in Scene** to load it. **Asset Browser** and **Streams** remain available from the same picker.

**Spreadsheet** shows paged buffer attributes, triangles, and instance transforms for the selection, including Geometry Nodes output. Choose **Evaluated** for scene-dependent modifiers and armature deformation or **Authored** for the stored geometry. Pin an object to keep its rows visible as you select other objects. WebMCP exposes `threeditor_spreadsheet_get`.

### Compositor

Choose **Compositor** under **Nodes**, then click **New Compositor**. **Render Layers** supplies the rendered scene image. Connect RGB, Color Grade, Invert, Blur, Vignette, RGB to BW, Luminance Threshold, Mix, and Alpha Over nodes, then connect the result to **Composite**. **Material Preview**, **Preview**, Play Scene, and raster image renders in Preview mode use the graph on WebGL and WebGPU. WebGPU also evaluates Shader & Texture Nodes in the rendered scene. An enabled, connected graph takes over from the scene’s Bloom and Focus settings. Disable or remove it in the compositor toolbar to return to those effects. The graph saves with the scene and is included in playable exports. WebMCP exposes `threeditor_compositor_get` and `threeditor_compositor_set`. [Blender Render Layers](https://docs.blender.org/manual/en/4.5/compositing/types/input/scene/render_layers.html)

To overlay a logo or background, use **Import Image**, add an **Image** node, and choose the file in the node. **Fit** preserves the aspect ratio when set to Contain or Cover. Use **Transform** to position, rotate, and scale the image in the output, then combine it with **Alpha Over** or **Mix**. The X and Y offsets are fractions of the output width and height, with positive Y moving upward. Playable exports include the image files used by the connected graph. [Blender Compositor System](https://docs.blender.org/manual/en/5.2/compositing/compositor_system.html)

Use **Set Alpha** with an **Ellipse Mask** or another image to control transparency. The mask uses luminance multiplied by its own alpha. **Chroma Key** makes pixels near the chosen color transparent, and **Alpha to BW** exposes an image’s alpha as grayscale. **Levels** controls the black point, white point, and gamma. Mix supports Add, Subtract, Multiply, Screen, and Difference. [Blender Set Alpha](https://docs.blender.org/manual/en/5.0/compositing/types/color/set_alpha.html)

**Render Layers** also provides a **Depth** socket for raster renders. Connect it to **Depth Range** to convert the camera distance to an image between two distances, or use it with the scene image in **Depth Fog**. Each viewport pane uses its own camera for depth.

**Render Layers → UV** records the UV coordinates of the closest mesh surface and follows the camera’s panoramic lens and UV calibration. To replace a logo or texture in post, set an **Image** node to **Stretch** and connect it and **Render Layers → UV** to **Map UV**. Connect **UV to Image** to a Viewer to inspect the coordinates. **Object Mask** takes **Render Layers → Object Index** and an object selection, then outputs a black-and-white mask for that object and its children. Use it with **Set Alpha** and **Alpha Over** to limit a texture replacement to one object. The surface passes use the primary UV channel, honor material alpha cutouts, and treat partially transparent meshes as solid surfaces. [Blender Map UV](https://docs.blender.org/manual/en/latest/compositing/types/transform/map_uv.html)

For lens maps made in another application, import an RGB or RGBA OpenEXR or a PNG using **Import Image**, then connect **UV Map Image (STMap)** to **Map UV**. Red and green give normalized source U and V for each output pixel. Choose the source origin and whether map alpha controls coverage. Use **Clip** for transparent overscan, **Repeat** for tiled coordinates, or **Extend** for edge pixels. OpenEXR retains floating-point coordinates and is included with the map in playable exports. [Foundry’s STMap format](https://learn.foundry.com/nuke/13.2v4/content/reference_guide/transform_nodes/stmap.html)

Connect an intermediate image to a named **Viewer** and choose it in the compositor toolbar to inspect that branch in the viewport. Play Scene and exports use **Composite**. Connect **Scene Time** to math or **Math Expression** nodes to animate opacity, color grading, transform, or other numeric inputs. The editor uses the Timeline playhead. Playback and video rendering use the time of each rendered frame. WebMCP can select a Viewer with `threeditor_compositor_preview`.

**Lens Distortion** applies or removes radial and tangential distortion on an image. Use the center shifts for the optical axis and enter Brown–Conrady coefficients in coordinates normalized to half the image height. The **Undistort** mode samples distorted input through the calibration map. **Distort** inverts that map and leaves pixels transparent where an inverse cannot be found.

Use **Panorama Reprojection** with a full equirectangular image. If it comes from an **Image** node, set **Fit** to **Stretch** so the panorama fills its input. Choose perspective, equirectangular, central cylindrical, equidistant, equisolid, stereographic or orthographic fisheye, mirror ball, or a polynomial fisheye. Use yaw, pitch, and roll to aim the view and the FOV controls to set coverage. Polynomial coefficients give the ray angle in degrees as a function of normalized radius, where 1 is the edge of the fisheye circle. [Blender panoramic cameras](https://docs.blender.org/manual/en/latest/render/cycles/object_settings/cameras.html) · [Bourke’s fisheye mappings](https://paulbourke.net/dome/2fish/)

Select a perspective camera and open **Object → Lens Projection** to render the scene directly through one of these projections. Material Preview, Preview, Play Scene, playable exports, and raster image output use the lens. Use **Perspective** for the ordinary camera. Panoramic output uses six views from the camera origin. Scene clicks in Material Preview, Preview, and Rendered follow the camera lens. Compositor depth uses the ordinary camera projection. WebMCP exposes `threeditor_camera_lens_get` and `threeditor_camera_lens_set`.

Choose a fisheye marked **(Blender)** in **Lens Projection**, or use the **Blender Fisheye** compositor node with a full equirectangular source. Equisolid uses focal length and the effective sensor width and height in millimeters. Polynomial uses the same sensor units and accepts Blender’s signed K0–K4 coefficients in radians per corresponding power of millimeters. Enter the effective sensor size after Blender’s sensor fit. The original fisheye choices retain their normalized image-radius controls. **Equiangular Cubemap Face** renders a 90° × 90° face. Use square output and aim each face with yaw and pitch for cubemap assembly. [Cycles camera projections](https://github.com/blender/blender/blob/main/intern/cycles/kernel/camera/projection.h) · [Bourke fisheye projections](https://www.paulbourke.net/dome/fisheyetypes/)

**UV Calibration Warp** applies a saved mesh to an image. Import from the Compositor’s **UV Calibration** panel, add the node under **Distort**, and select the calibration. Coverage outside the mesh is transparent. Select **None** to pass the source through.

A camera can use the same calibration in **Object → UV Calibration**. The warp runs after the camera’s lens projection and before the compositor. Assign it in the compositor instead when you need other image processing before the warp. The camera warp applies to raster preview, playback, and exports. Scene clicks and Logic Nodes pointer hits follow the camera’s UV calibration. Box, lasso, and circle object selection use the warped positions of object origins. Editing guides, element selection, and compositor depth use the unwarped view. Compositor nodes can rearrange or replace the rendered image independently of scene picking. [Warp file format and projector setup](projection-mapping.md#shared-uv-calibrations)

## Paths, shapes, and meshes

Selection uses an orange silhouette outline by default in WebGL and WebGPU, including for Pencil strokes and sculpted meshes. Under **Settings → General → Selection highlight**, choose **Outline + bounds** or **Bounds** when you need a bounding box. Outlines appear in the Director editing view and its split companion. Preview and Play hide the 3D cursor and selection guides.

Press **Tab** or click **Edit mode**. The single-column Edit shelf holds drawing tools, **Polybuild (6)**, and **Knife (K)**. Sculpt has a brush shelf with radius and strength in the viewport header. Each mode remembers its active tool where it applies. Press **T** to toggle the shelf. The active tool has an accent highlight and a tooltip. Mode controls stay at the top-left, transforms and grid settings are centered, and view controls stay at the top-right. Narrow viewports move transforms onto their own centered row. Open the **Mesh and point operations** menu (three dots) for fill, split, weld, extrusion, and deletion. The top toolbar holds transforms, snapping, placement, view, and the **Editor Type** picker. New profiles start on a plane facing the view. Choose **Ground plane** or **Mesh surface** under **Placement** before placing the first point to draw on those planes.

Use **Shift+A** to add mesh primitives at the 3D cursor. In Object Mode this creates an object. In mesh Edit Mode the primitive joins the current mesh and its new elements become the selection. Cube and Plane have editable quad faces, and Cube has a separate UV island for each face. In the Blender keymap, Plane lies on the ground plane.

1. Choose **Build mesh** for a polygon or **Draw path** for a smooth curve. Click to place the points, then double-click the first point or press **F** to close it. A closed mesh profile becomes a selected face.
2. Press **E** or choose **Extrude face** or **Extrude outline**. Move the pointer to pull the geometry. **N** toggles free movement and the face normal, **X/Y/Z** constrains it to a world axis, and typing a distance sets an exact amount. Click or press **Enter** to confirm, or **Esc** to cancel the whole operation.
3. Click a mesh face to select it. Shift-click the two ends of a boundary edge and press **E** to pull a connected strip. The new cap or edge remains selected for another pull. Extruding a curve creates a separate mesh and keeps the source curve.

Use **Add → Mesh** for an editable mesh with starter points, or **Add → Curve** for an editable path or shape. **Shift+A** opens the same categories in the viewport. Hover a category or press **Right Arrow** to open it. Search finds items across all categories.

Shift-click point handles to extend the selection, or enter coordinates in **Modeling**. In split view use the Director pane. Press **Tab** to return to Object mode. Extrusion and placement commit together as one undo step.

In Edit Mode, double-click a path or shape edge to insert a point. The same gesture works in the Image & Vector and Mask editors with the point editing tool. In the 3D view, **F3 → Insert outline point** inserts after the selected point, and **F3 → Toggle outline smoothing** switches between straight segments and a smooth curve. These edits can be undone.

Right-click with an outline selected to close it, convert a planar path to a shape, or convert a shape back to a path. Conversion creates a separate object. **Fit outline to mask** normalizes the outline for the chosen projector or spotlight. Look through a light and choose **Project outline as mask** to use the outline’s actual position in the light frame.

### Object selection

Choose **Box Select** (**B**), **Lasso Select**, or **Circle Select** (**C**) from the left shelf, right-click menu, or **F3**. In Object Mode, drag over object origins in either viewport pane. Hidden, disabled, and selection-restricted objects are skipped. Hold **Shift** to extend, **Ctrl** to subtract, or use the selection operation in the viewport header. **[** and **]** resize Circle Select. **Esc** cancels an active selection, and **Numpad Decimal** frames the selected objects.

**Numpad /** toggles **Local View** for the selection. On keyboards without a numpad, use **F3 → Toggle Local View** or the viewport context menu. In Object Mode, **H** temporarily hides selected objects, **Shift+H** hides the rest, and **Alt+H** restores temporary hides. Use the **Local View** and **Reveal** buttons in the viewport to exit isolation or restore hidden objects. These controls affect Director panes during editing. Scene cameras, projector views, Play, and saved projects use the authored visibility. Realistic shading uses raster preview in a temporarily filtered Director pane.

### 3D Cursor

In Object or Edit Mode, **Shift+right-click** in a Director pane to place the 3D Cursor. You can also choose **Place 3D Cursor** on the shelf and click. A surface hit places the cursor on the visible mesh. In empty space, placement uses a plane facing the view at the cursor's current depth.

New objects from **Add** are placed at the cursor. Lights and projectors keep their starting offsets relative to it. Press **period** and choose **3D Cursor** to rotate or scale around it. The Blender preset assigns **Shift+S** to the cursor snap menu. Use it to snap the cursor to the grid, selected objects or points, or world origin, or to move the selection to the cursor while keeping its offsets. Planar outlines stay on their drawing plane. The cursor position is saved with the project.

### Topology pen and sculpting

Select a mesh and press **Tab** to enter Edit mode. Switch on **Polybuild** with **6** or its left-shelf glyph. Closing a **Build mesh** profile activates it automatically. Click empty space to start a new face in the same mesh, click corners or existing vertices, then click its first vertex or press **F** to fill it. Click an edge to start a face draft attached to that edge; endpoint hits reuse the existing vertex. Drag a boundary edge to pull out a connected quad. Drag the center of an interior quad edge for a loop cut, or drag off-center to move it. Click or Ctrl-click a face to insert a vertex. Cmd-click toggles element selection inside Polybuild; **M** welds selected vertices. Shift-click deletes an element; Shift-drag relaxes the mesh. **Esc** cancels the active drag or draft; otherwise it clears selected elements and keeps the tool active.

**Draw freehand** samples each drag into a separate editable path using the current Placement setting. The tool stays active until you switch tools. Blender shortcuts are the default. **A** selects all in the current mode: objects in Object mode, every visible Pencil stroke in Pencil mode (including strokes drawn on other objects), and points in Edit mode. **Alt+A** deselects. In Edit mode, **X** removes selected authored points. Choose **Sculpt brushes** to sculpt an editable mesh, path, or shape. Pick **Grab**, **Push**, **Smooth**, **Relax**, **Pinch**, or **Twist**. Hold **Shift** to smooth during another brush stroke, and **Ctrl** to reverse Pinch and Twist. Relax slides points along the local surface or path to even out spacing. Use **[** and **]** to change the brush radius. Sculpting moves existing points, so denser geometry gives finer detail. Each stroke commits one undo step.

- **Paths** can use straight segments or smooth curves, with open or closed ends. Uncheck **Constrain to local XY** for a spatial curve. Close a planar path to turn it into a filled shape.
- **Shapes** can stay flat or use **Extrusion depth** to become solid projection surfaces.
- **Editable meshes** keep their polygon faces. Select vertices in boundary order to fill a face, select two neighboring vertices to split an edge, or select all vertices of a face to extrude or delete it. The toolbar magnet applies to point placement, handle drags, and selection moves. Choose **Increment** for relative steps or **Grid** to align to the lattice. Vertex, edge, midpoint, perpendicular, face, and object-origin targets can align points to visible geometry. Mesh edge and face targets use the triangle under the pointer. Planar shapes and paths stay on their local XY plane. **Modeling** also supports moving existing vertices on ordinary static meshes with up to 20,000 buffer vertices.
- **Projector masks** use one editable outline in the projector’s **Modeling** tab. Click in the projector frame to draw it, or copy a closed path or shape. Choose **Light inside** for an aperture or **Block inside** for a cutout, then click **Apply mask**. The mask applies to the calibration grid, stills, and video.

Open **File → Examples → Projection mapping** for **Yosemite relief**, **Canyon aperture**, and **Gallop triptych**. Each scene includes its source media and credit. [Example notes](../editor/examples/projection/README.md)

Open **File → Examples → Captured spaces** for the DDA gallery survey, the gallery’s pedestal and wall mapping demo, the gallery’s lofted cinema installation, and a Spatial Computing Room alignment study. The scenes bundle the original Mediatheque splats alongside editable reference geometry. [Captured-space examples](../editor/examples/gallery/README.md)

## Workspace

- The icons beside the gear toggle the **sidebar**, **timeline**, and **transform toolbar**. Double-click a resize bar to collapse its panel. Hover at the corresponding edge for a temporary reveal.
- **Ctrl+Space** maximizes the area under the pointer. Press it again or choose **Back to Previous** to restore the layout. The same action is available in **View → Toggle Maximize Area**.
- **N** or the viewport header’s **Viewport Sidebar** button opens the sidebar, laid out like Blender’s: tabs run down its right edge and each holds collapsible panels. The open tab and which panels are collapsed are remembered. The right dock keeps its own toggle in the top bar.
  - **Item › Transform**: the selected object’s local location, rotation, rotation order (changing it keeps the angles, so the object turns), scale, and **Dimensions**, its size along its own axes. Typing a dimension scales the object. In Edit Mode it moves the center of the selected points.
  - **Tool**: the active tool’s settings, with brush previews and pickers: Pencil, Surface Paint, Sculpt, and Measure. Picking a tool shows its tab when the sidebar is open.
    - Pencil's **Stroke smoothing** and **Simplify tolerance** (0–40 screen pixels; 0 is off) clean each stroke. Simplify keeps only the points the line needs to stay within the tolerance of what you drew, and the stroke shows simplified while you draw, so it looks the same after release. A simplified stroke is drawn as a smooth curve through the points it keeps, as in ArtistModelStudio, so it stays round instead of turning into corners. To simplify strokes you already drew, select them and right-click → **Outline › Simplify** → **Lightly**, **Moderately** or **Strongly** (1.5, 4 or 10 screen pixels); it also works on paths and shapes and is one undo step. The Image & Vector editor's pencil works the same way.
  - **View**: the focal length and clipping of the camera you are looking through, and the **3D Cursor** location. Lens changes are undoable.
  - Add-ons add their own tabs, such as **Cloth**. See [Design principles](design.md) for the layout rules.
- **T** toggles the left viewport tool shelf. **Shift+Alt+Z** or the overlapping circles in the viewport header toggles overlays such as the grid, 3D cursor, selection outlines, light and camera guides, and object labels while keeping the current shading mode. Overlays show in every shading mode and also when you look through a scene camera. Turn them off in **Preview** or **Rendered** for the bare picture. **Play** and presentation mode start without overlays. The same shortcut shows the grid and guides there, including those of lights and cameras that scripts made. They can't be dragged during Play. The text in the lower left corner starts with the name of the camera, light or projector the viewport looks through; in a split view it follows the active side.
- The **gear** opens **Settings**, with collapsible General, Theme, Shortcuts, and History sections. General holds language, autosave, and an option to auto-hide the top menu; move to the top edge to reveal it. Theme offers System, Light, Dark, Mono Light, Mono Dark, and Warm Dark presets. Adjust the palette colors, enter a name, and choose **Save theme** to keep a custom theme; select a saved theme to edit or delete it. Themes also color the code editor. Hosted editor preferences and autosaved projects are stored in the browser; editable HTML exports include the saved themes.
- Use the outliner’s power icon to disable an object and its children. They leave the rendered scene and their behaviors stop. Turning them back on restores their existing visibility settings.
- The viewport camera dropdown chooses the editor view. To choose the camera used for Play and publishing, select it and click **Object → Set as main camera**. The outliner marks that camera with a star. The top **Director** camera is the fallback when no scene camera is assigned. Added cameras keep their own transforms and can be parented to objects.
- The transform toolbar sits at the top of the viewport. Use **Shift+G** for Grid, **Shift+.** for Snap target, **Shift+,** for Placement, **comma** for orientation, and **period** for pivot. Choose a pie entry by number or with the arrow keys and Enter. **Alt/Option+G** toggles the grid and **Shift+Tab** toggles the magnet.
- **Shift+right-click** places the 3D Cursor on the visible surface or on a view plane through its previous position. The Cursor tool exposes world X, Y and Z fields. **Shift+S** snaps the cursor or selection in Object and Edit Mode. Choose **3D Cursor** in the pivot pie to rotate or scale around it. Add-menu objects use the cursor as their placement reference. The cursor is saved with the project and is hidden in Preview and Rendered.
- The header's transform controls follow Blender's, in its order:
  - **Transform Orientations:** Global, Local, Normal, Gimbal, View, Cursor and Parent. In Object Mode the gizmo follows the object for Local, Normal and Gimbal. The 3D Cursor has no rotation yet, so Cursor matches Global.
  - **Transform Pivot Point:** Bounding Box Center, 3D Cursor, Individual Origins, Median Point (the default) and Active Element, then our Bounding Box Bottom and World Origin. Individual Origins turns and scales each object about its own origin; in Edit Mode, each connected group of selected points turns about its own center.
  - **Snapping:** the magnet toggles snapping and the menu sets **Snap Base** (Closest, Center, Median, Active: the part of the selection that lands on the target), the **Snap Target** (Increment, Grid, Origin, Vertex, Edge, Face, Volume, Edge Center, Edge Perpendicular, Face Center) and **Face Project** or **Face Nearest**, which place each object or point on a surface by itself. **Absolute Increment Snap** measures increments from the world origin. **Align Rotation to Target** turns a moved object's up axis to the surface it snaps to. **Backface Culling** ignores faces turned away. **Exclude Non-Selectable** ignores unselectable objects. **Affect** chooses whether snapping to geometry applies to Move, Rotate and Scale. **Rotation Increment** sets the rotation step, with the second value used while holding Shift.
  - **Proportional Editing** (**O**): unselected objects or points near the selection follow the transform, less with distance. The menu sets the falloff (Smooth, Sphere, Root, Inverse Square, Sharp, Linear, Constant, Random; **Shift+O** cycles them) and the **Proportional Size**; in Edit Mode it also offers **Connected Only** and **Projected from View**. During **G/R/S** the dashed circle shows the size; the mouse wheel or **Page Up/Down** resizes it.
- Selected objects show an orange dot at their origin, brighter for the active object. When the transform pivot is elsewhere, such as the center of several objects or the 3D Cursor, a white ring marks it. Both follow the **Extras** overlay.
- **Placement** controls where new modeling points land. Choose the object’s local plane, a camera-facing plane, the ground, or a mesh surface. A new planar path or shape takes its plane from the first point. Existing planar outlines keep their plane.
- New workspaces use the Blender Studio theme, labeled menus and Blender mouse navigation. Middle-drag orbits, Shift-middle-drag pans and scrolling zooms. Backtick opens the View Navigation pie and Shift+Backtick starts WASD fly navigation. Both are available from **View**. Settings → General offers Standard mouse navigation and theme preferences.
- The **Director** camera is the main navigation view. In a split, hover the Director pane to orbit or edit the scene. Hover the camera or projector preview to use view commands such as toggling the camera preview. For scene cameras, **Object → Controller** attaches an editable Orbit, Fly, First Person, or Third Person script for Play and playable exports. Fly uses left-drag to look, WASD to move, Q/E to descend or rise, Shift for faster movement, and the wheel to adjust speed. Orbit keeps the world horizon level. Third Person offers a **Follow target**. Use **Components** to edit the controller or adjust speed, sensitivity, zoom, pan, and follow parameters. Scene cameras start with no controller. Source exports retain the controller preset and parameters. Playable exports support custom script behavior.
- Press **Z** for the shading pie, then **1** for Preview. Choose **Rendered** in the viewport shading dropdown. **Shift+Z** toggles Wireframe. **Alt+Z** toggles X-Ray in Solid shading. Surface Paint opens Material Preview so brush colors are visible.
- **Solid** shows neutral shading and scene guides. **Material Preview** shows scene materials under a neutral studio light and leaves out the scene's own lights, environment, and fog, so materials stay readable in a dark scene. The background and post effects stay. **Preview** shows the real-time scene, with its own lights, as Play draws it. Objects can still be moved, and turning overlays off leaves only the picture. **Rendered** progressively samples a still view. It path-traces supported WebGL scenes and accumulates subpixel raster samples for scenes with splats, projectors, custom shaders, or post effects. Split views and moving scenes use real-time raster shading. The viewport reports the sampling mode and count. Drag the axis gizmo in Solid to orbit or click an axis to align the view.

### Built-in help

- **F1** explains what is under the pointer: a button, a setting, a node, or the editor itself. In the code editor it explains the word at the cursor. Press it again over the help to close it. On many Mac keyboards F1 is **Fn+F1**.
- **Shift+?** shows and hides the help. It opens in a split beside the 3D view, like the code editor. When another editor already has one half, the help takes the other half and gives it back when it closes. The editor-type glyph can choose **Help** for an area too. On a phone it opens over the window.
- Search covers these guides, every node, every command with its current shortcut, and the examples. Pages of the help are also in the command palette (**F3**).
- Dotted names in the text are live. A command can run, show where it is on screen, or get a shortcut. The name of an example opens it.
- **Commands and Shortcuts**, **Editors**, the node lists and **Agent tools** are made from the editor itself, so they show your own shortcuts and any installed add-ons.
- **Help → Quick Tour** points at the parts of the window.

### Shortcuts and navigation

In **Settings → Shortcuts**, choose **Blender** (the default) or **Basic (Maya)**, search actions and menu commands, and click a binding to record a combination. The × clears a binding; assigning an existing combination clears its previous action. Each preset keeps its own changes. Reset restores that preset's defaults. Keyboard shortcuts are suspended while typing in fields or the code editor, except the ones below.

Code and transport share their keys with Artist Model Studio. They work from any view, and while you type code:

| Key | Action |
| --- | --- |
| **Ctrl+Enter** | Run or update the open code: apply the scene, play the song, save the script. Without code to run, play the timeline |
| **Ctrl+.** | Pause. Again, back to the beginning |
| **End**, **Alt+Space** | Play or pause the timeline |
| **Home** | Back to the start, without stopping |
| **Shift+Home**, **Alt+Shift+Space** | Stop and go back to the start |

On a Mac laptop, Home is **Fn+Left** and End is **Fn+Right**. **Cmd+Enter** and **Cmd+.** work in the code editor too. In the Blender preset, **Home** still frames everything while the pointer is over the 3D view, the timeline or a node graph, so use **Shift+Home** or **Shift+Left** there. On Windows and Linux, Home and End move the text cursor while you type code. **Left** and **Right** step a frame, and **Up** and **Down** go to the next and previous keyframe, with the pointer over the 3D view or the timeline.

In the Blender preset, **Shift+A** opens a searchable Add menu at the last viewport pointer position. Right-click the viewport for object actions and Add. Both use the same commands as the main menus, so added objects use their usual positions and can be undone. Search, use arrow keys or click an item; Escape closes the menu.

In Object Mode, **H** hides the selection in the editor, **Shift+H** hides other objects, and **Alt+H** reveals viewport-hidden objects. These actions are undoable. The Outliner identifies temporarily hidden rows and its eye button reveals them. Authored visibility still controls the player and exports. Press **/** or **Numpad /** to enter or exit **Local View** for the selection. The Director panes share the isolation. Local View preserves camera framing, shading mode, and scene lights, including projectors. **Shift+Q** opens the interaction mode pie. These controls are also available under **View**.

Press **F3** or **Cmd/Ctrl+K** to open the command palette. Search editor actions and menu commands, then press Enter or use the arrow keys. Both palette bindings can be reassigned in Shortcuts. Right-click a command there, a menu item or a button to **Add to Quick Favorites** or to assign, change or remove its shortcut. **Q** opens Quick Favorites at the pointer. A shortcut on a button works while that button is on screen. Favorites and shortcuts are saved in this browser.

With the Blender preset, **G**, **R**, and **S** start a mouse-driven grab, rotate, or scale; **X/Y/Z** constrains an axis, **Shift+X/Y/Z** constrains the perpendicular plane, and typing a number sets an exact amount. Click or Enter accepts; right-click or Escape cancels. While modeling, these shortcuts transform the selected points and each confirmed transform is one undo step. Press **R** again during rotation for trackball. Press **G/R/S** to switch within the same gesture. During a transform, hold **Alt** and move the pointer to choose an axis. Release Alt to keep the lock, then move along it. Use **Shift+Alt** to choose a plane during move or scale. Middle-mouse drag also chooses a constraint. **Alt+left-drag** chooses a constraint and confirms the transform when you release the button. **Shift** gives finer movement, **Ctrl** temporarily inverts snapping, and **Shift+Tab** toggles snapping. During a grab, press **B** and click anywhere in the active 3D view to place the snap base. The orange ring marks the point that moves with the selection and snaps to the next target. For example, pick a corner as the base to line that corner up with another object. Clicking empty space uses the view plane through the transform pivot. Numpad 1/3/7 set front/right/top views (Ctrl for their opposites), Numpad 5 toggles projection, Numpad 0 toggles the active camera, and Numpad decimal frames the selection. **Emulate Numpad** is on by default in Settings → General. It maps the number row to these controls while retaining 1/2/3 for mesh component selection in Edit Mode.

In Object Mode, **F2** renames the active object. Select children first and the new parent last, then press **Ctrl+P** and choose **Object (Keep Transform)** to retain their world placement. **Alt+P → Clear and Keep Transform** moves them back to the scene root. The Edit menu and F3 search also provide these actions. Keep Transform requires a result representable by editable location, rotation, and scale.

In the Blender keymap, the last-picked member of a multi-selection is active in Properties and the viewport’s Item panel. **Shift-click** a selected object to make it active, then Shift-click the active object to deselect it. The viewport outlines and Outliner highlight show which object is active. Transform shortcuts and **Frame Selected** still act on the selection.

In Object Mode, **Shift+D** duplicates the selected hierarchies under their current parents and starts a move in the 3D viewport. **Esc** cancels the move and leaves the copies in place. The copies have separate geometry, component settings and timeline bindings, and share materials with the originals. Select the complete rig when duplicating a skinned asset. One undo removes the copies and their move.

Middle-drag orbits, Shift+middle-drag pans, and Ctrl+middle-drag zooms. The mouse wheel zooms too. On a trackpad, as in Blender, a two-finger drag orbits, **Shift** with a two-finger drag pans, and a pinch zooms, as does **Ctrl** or **Cmd** with a two-finger drag. The editor tells a trackpad from a mouse wheel by how it scrolls. If it takes one for the other, choose the device in **Settings → General → Scroll input**. The zoom glides to a stop, and orbiting or panning ends it at once. **Settings → General → Zoom speed** makes all of these faster or slower; 100% is the default. Under General, **Emulate 3-button mouse** allows Option/Alt+left-drag with Shift or Ctrl/Command modifiers for the same actions. Outliner eye controls change standard object visibility (including exports); the pointer disables viewport selection and the lock prevents editor transforms.

Hover a viewport and press **Shift+Backtick** to fly its camera or optical source. Move with **WASD**, go down/up with **Q/E**, hold **Shift** for speed, use the wheel to adjust speed, and look with the mouse. In orthographic Fly, **W/S** zooms in and out, **A/D** pans left and right, and **Q/E** pans down and up in the view. Enter or click accepts, and Escape restores the starting pose and zoom. Accepted changes to scene cameras, lights, and projectors are undoable. Flying a spot or directional light adjusts its position and aim target. When pointer lock is unavailable, a notice appears and mouse look uses the free cursor.

In Object Mode with the Blender keymap, press **G**, then **G** again to move the selection vertically until its lowest geometry point touches the ground plane at world Y=0. The drop confirms the grab in one undo step and keeps the spacing between selected objects.

In Object Mode, press **Ctrl+A** with the Blender keymap, or right-click and open **Apply**. Choose **Location**, **Rotation**, **Scale**, **All Transforms**, or **Rotation & Scale**. Applying a transform resets the chosen local fields and keeps the geometry and child objects in place. It works on static meshes, lines, points, groups, armatures, and compatible editable curves and Pencil strokes. A Pencil stroke needs uniform positive bake scale, and planar shapes keep their editing plane. An operation that would require shearing a child's local transform leaves the selection untouched. Each successful operation is one undo step.

The viewport camera dropdown remembers the active scene camera. **Numpad 0** toggles between it and the editor view. **Ctrl+Numpad 0** makes the selected scene camera active. **Ctrl+Alt+Numpad 0** aligns the active scene camera to the current view and looks through it. Orbit, pan, and zoom move the camera you are looking through. In a scene camera's **Object** properties, choose **Orbit**, **Fly**, **First Person**, or **Third Person** under **Controller** for Play and published scenes. For Third Person, choose the object to follow.

## Advanced modeling and selection

Saved measurements are selectable by clicking their lines or choosing them in the outliner. Press **Tab** (Edit mode) to drag endpoints, add points, change units, or close the ruler. Existing ruler edits save on pointer release and support undo/redo. Press **Tab** to return to Object mode; use **New ruler** to start a separate measurement.

In **Edit mode**, use the vertex, edge and face glyphs beside the mode controls, or **1**, **2**, **3**. Click an element to select it; Shift-click adds or removes elements. **G/R/S** and the transform gizmo act on the selected vertices, edges or faces. Primitive/imported static meshes expose their triangles while preserving their UV seams and material groups during transforms; authored meshes retain polygon faces and topology operations. The topology pen remains a separate drawing tool.

Choose **Combined Transform** in the left toolbar to show arrows for translation, rings for rotation, and square handles for axis scaling. Drag a handle to transform the selection. Press **Esc** during a drag to cancel. Toggle **Show transform gizmo** in the **View** menu or **Settings** to hide the handles. **G**, **R**, and **S** still start a transform and show a move, rotate, or scale indicator at the pointer.

Right-click opens actions for the current selection and mode. On a [motion curve](interactive-scenes.md) it opens the menu for keys, with **Object Menu…** as the last entry. **Set origin → Origin to geometry / 3D Cursor / world origin / selected geometry** changes an eligible mesh or group’s origin while keeping its geometry and children in place, with undo. **Transform pivot** chooses any of the header's pivot points for subsequent transforms. The app header’s editor glyph opens the 3D, mask, image/vector, UV and warp workspaces.

**Bounds bottom center** is available in Transform pivot and the selection context menu, using the world-aligned bounds minimum Y and center X/Z. It applies to objects, multiple objects, and selected mesh elements. **Origin to bounds bottom center** permanently relocates an eligible object’s origin with undo while preserving its geometry’s world position.

### Modifier stack

Select a static mesh or curve and open **Modifiers** in Properties. Add Mirror, Array, Offset, Noise, Smooth, Subdivide, Remesh, Decimate or Wave; curves also offer Simplify. Mirror, Array, Remesh and Decimate operate on meshes. Each entry has enable, reorder, Apply and remove controls and exposed parameters. Apply bakes the stack through that entry into the mesh as one undoable step, which preserves evaluation order. All changes support undo/redo. The original geometry is retained as `userData.modifierBase` and the ordered stack as `userData.modifiers`; evaluated buffers are ordinary Three.js geometry, so Play, published pages, projector mapping and exports all show the modified result. Edit mode shows the original cage; exiting shows the evaluated result. Source edits reevaluate the stack. Wave phase is a static parameter. Stroke-only color/thickness/time modifiers are not ported. Apply the stack before changing origins or using tools that replace geometry outside Modeling. Runtime animation of modifier parameters is not implemented.

**Live preview.** While you type a number or Cmd/Ctrl-drag to scrub it, the viewport shows the evaluated stack with the new value. Nothing enters history until the value is committed with Enter, Tab, or the end of the drag. That commit is one undo step and reuses the previewed result. If a value can't be evaluated (for example a voxel size that needs too many voxels), the panel shows why and the committed geometry stays.

- **Subdivide** — **Levels** (0–6) and **Smooth**. With Smooth on it is Catmull–Clark: the mesh is read as polygons (quads and other faces, not just triangles), each face splits into quads, and the surface converges towards a smooth limit. Open edges follow the boundary rule, so a grid stays flat and keeps its outline. With Smooth off it is simple (linear) subdivision: the shape and flat normals stay the same. UVs and other corner attributes interpolate linearly; material groups are kept. Curves use midpoint subdivision.
- **Remesh** — rebuilds the surface on a voxel grid. **Voxel size** sets the spacing and therefore the edge length; **Quads** off splits each quad into two triangles; **Smoothing passes** evens out grid steps without shrinking the shape. The result is a closed, even mesh. It drops UVs and uses the first material slot. Open surfaces with more than a few holes become a thin closed shell half a voxel thick. Remesh refuses sizes that need more than 8 million voxels.
- **Decimate** — **Ratio** is the fraction of triangles to keep. Quadric edge collapse keeps the overall shape. Open boundaries, UV seams and material borders are constrained: their points move only along them, so outlines and texture layout survive.

### Mesh operations

**Subdivide**, **Unsubdivide**, **Remesh** and **Decimate** rewrite a mesh's base geometry as one undoable step. Run them from **F3** (search "Subdivide mesh", "Unsubdivide mesh", "Remesh mesh" or "Decimate mesh"), from the right-click menu (**Mesh** submenu in Object Mode, **Mesh operations** section in Edit Mode), or from the Edit Mode operations dropdown. Each runs with default settings and reports the face counts in the viewport status line. The settings of the last operation, such as Subdivide's level and smooth/simple mode, Remesh's voxel size or Decimate's ratio, are in a panel at the lower left of the viewport. Click its title or press **F9** to open it. Changes apply right away. After **Add → Mesh** the panel also holds the new object's location and rotation. It goes away with the next action. The adjustment replaces the same history entry. A mesh with modifiers keeps its stack, which reevaluates on the new base.

Subdivide and Remesh use the same algorithms as the modifiers above. The operations read primitives and imported meshes as polygons. They weld vertices at the same position (within a millionth of the mesh size), so generated seams like a sphere's meridian join. They also pair adjacent coplanar triangles whose shared edge is their diagonal into quads. Results record their polygons in `geometry.userData.faceTriangles`, so the next operation reads the exact quads back.

**Unsubdivide** reverses regular subdivision. **Levels** is how many steps to remove. With **Reverse smoothing** on it also solves for the original Catmull–Clark positions, so subdividing the result reproduces the mesh; turn it off to undo simple subdivision, which keeps positions. It needs an all-quad mesh in which every quad has an original vertex, an edge point, a face center and another edge point in order. When the mesh isn't one, it reports how many faces aren't quads, or the point near which the pattern breaks, and leaves the mesh unchanged. If you ask for more levels than exist, it stops at the last regular one and says how many it reversed.

Polybuild is exposed as **Polybuild (6)** in the left Edit shelf, previously named Topology pen. **Knife (K)** has its own glyph beside it. Both work on authored polygon meshes. Activating either on a primitive or imported static mesh converts it to editable triangles in an undoable step and retains its UVs and material slots. Knife and loop cuts interpolate UVs across existing faces. Extruded caps keep their UVs, and new walls inherit the material with new planar UVs. Polybuild reports an error when dissolving an edge would erase a material or UV seam.

### Edit selection gestures

Edit selection adapts ThreeGrease’s mesh selection flushing and drag-box rules. Click selects one element, Shift-click toggles it independently, Ctrl-click subtracts. Click the Select glyph in the left shelf to choose Select, Box, Circle, or Lasso in Object or Edit Mode. In the Blender keymap, **W** cycles the tools. **B**, **C**, and **Shift+B** activate Box, Circle, and Lasso directly. Object regions select by projected origin. Move, Rotate, and Scale are below the cursor tool in the left shelf. Region selection uses both edge endpoints and face centers. In Solid, mesh surfaces block selection behind them. Enable **X-Ray** or switch to **Wireframe** to select through the mesh. In those views, click a face center dot to select the face. The overlapping-squares glyph cycles Set, Extend, Subtract, Toggle and Intersect; Shift and Ctrl temporarily extend/subtract. **Alt-click** selects a quad edge loop; **Ctrl+Alt-click** selects a ring across opposite quad edges; add Shift to toggle the resulting loop/ring. Poles, non-manifold junctions and non-quads stop traversal. **Ctrl+I** inverts selection. Hover an island and press **L** or **Shift+L** to select or deselect it. **Ctrl+L** selects geometry connected to the current selection. **Ctrl+Numpad Plus/Minus** grows or shrinks it by one step. These commands are available in **F3** search. Escape clears the element selection and preserves the active region tool and Edit mode. Whole-object silhouette feedback is suppressed in mesh Edit mode so only selected elements show orange; geometry selection takes priority over transform-gizmo planes.

In mesh Edit Mode, press **P** for **Separate**, or find it through **F3** or the right-click menu. **Selection** moves complete selected faces into a new object. **By Material** uses material slots and **By Loose Parts** uses connected surface islands across the whole mesh. The parts share the original material assignments and retain the original transform, UVs and modifier stack. The original keeps its children and script components. Undo restores the original mesh in one step.

In Object Mode, select static meshes and select the destination last. **Ctrl+J** or **Edit → Join** combines their base meshes in that active object's space. The active object's existing material slots keep their indices, and additional materials are appended. The active object's components and modifier stack apply to the result. Attachments from the other meshes move under the active object with their world transforms preserved. To retain a mesh's own animation or components, make it active before joining. Undo restores the separate objects and their selection.

### Context construction and cutting

Choose **Polybuild (6)** after **Tab**. Click existing vertices, split edges, or place points in space to build a face; click its first or last point after at least three corners, or press **F/Enter**, to finish. A line between two existing vertices cuts the intervening faces instead of leaving an unattached chord. Drag a vertex onto another vertex to weld them on release. Hold an edge without moving to dissolve it, or hold a face/vertex to delete it. **Alt-click** runs AutoQuad, adapting ThreeGrease’s U/triangle, bridge and parallelogram inference.

Use **Placement** for Object, View, Ground, Mesh surface, or Surface perpendicular. Mesh surface projects construction points onto other visible meshes; Surface perpendicular starts on the hit surface and grows on a standing plane through it. **X/Y/Z** during construction or a drag locks the corresponding world axis; **Shift+X/Y/Z** locks its perpendicular plane; repeat the axis to unlock. The grid and snap-target controls apply to placement; **Ctrl** bypasses source snapping while using Polybuild. Existing-point and edge attachments in the edited mesh share actual topology. Snapping to another object places a point there; it does not create a live constraint that follows that object.

Choose **Knife (K)** and drag a line across the mesh to split crossed edges and faces. The cutter includes existing vertices that lie on the line and handles perspective interpolation. In Polybuild, holding in empty space for about half a second and then dragging invokes the same cutter. Escape cancels a drag or unfinished face draft without changing the source. Each finished geometry operation is one undo step. Loop cuts require connected quads; imported triangle meshes support Knife but do not acquire quad topology automatically.

### Numeric scrubbing and brush shortcuts

**Cmd-drag** a numeric field to adjust it, including while it is focused. **Shift-drag** uses one tenth the sensitivity. **Ctrl-drag** snaps to the control’s step; combine Shift+Ctrl for finer snap increments. These gestures respect numeric ranges and integer values. Each scrub commits once on release, and Escape cancels it. The same behavior covers native number inputs and unit-bearing sidebar fields. Click/type editing remains available.

### Typed math and drivers

Number fields accept math, as in Blender: type `90/4`, `2*pi` or `sqrt(2)` and the field takes the result once.

Start the text with **#** to drive the field instead. Any field with a keyframe diamond can be driven, including one axis of Position, Rotation or Scale. The expression runs every frame, while playing and while stopped, and the field turns purple. Focus a driven field to see and edit its expression. Type `#` alone, or a plain number, to remove the driver. The **Drivers** view of the Timeline lists every driver.

An expression is one line of JavaScript with a TouchDesigner-like scope:
- `time` (seconds), `frame`, `fps`, and `value`, the field's own value before the driver (after keyframes).
- `op('Name')` finds any object by name or uuid, e.g. `#op('Fox runner').position.x`. `me` is the driven object and `parent` its parent.
- `world('Name')` is an object's world position, and `dist(a, b)` the distance between two objects (names or objects).
- Math without `Math.`: `sin`, `cos`, `abs`, `floor`, `min`, `max`, `pi`, `tau`, plus `clamp`, `fract`, `mix`/`lerp`, `smoothstep`, `step`, `remap(x, a, b, c, d)`, `deg`, `rad`, the period-1 waves `saw`, `tri`, `square` and `pulse`, smooth `noise(x, seed)` in −1…1, and `random(n)`.

Examples: `#sin(time * tau) * 2`, `#value + noise(time) * .2`, `#remap(dist(me, 'Fox'), 0, 10, 4, 0)`, `#frame % 24 < 12`. Rotation drivers return radians, as in Blender. A driver that fails, for example because `op()` names a missing object, keeps the field's value, turns red, and shows the error as its tooltip. Drivers that read objects moved by scripts see the previous frame's position.

`param('Name', { kind, property })` reads parameters with no plain path, such as script parameters or post effects; **Copy Expression** writes it for you.

#### References, drag and drop, and picking

These work like TouchDesigner's references, for students who come from it:
- **Right-click a parameter** (its name or a field) for Insert/Delete Keyframe, Add/Edit/Remove Driver, Show Drivers, **Copy Parameter**, **Paste Value**, **Paste Reference**, **Reference from Scene…** and **Copy Expression**. Copy one parameter, then Paste Reference on another: the second gets a driver such as `#op('Ball').position.x` and follows the first (one-way, like a TouchDesigner reference). Vectors link axis to axis.
- **Drag a parameter's name** onto another parameter and choose **Reference** or **Paste Value**.
- **Drag an Outliner row** onto an object dropdown (a Follow target, the viewport camera, Streams or node object pickers) to set it. Drop it on a number to **Reference** that object's same parameter, drive it by **Distance to** the object, or **Insert op('Name')** into a driver. Dropping onto a field while typing a `#` driver inserts the reference at the cursor.
- **Eyedropper**, as in Blender: hover an object dropdown or a parameter and press **E** (or pick **Pick from Scene** / **Reference from Scene…** in its menu), then click an object in the viewport or the Outliner. Esc cancels. Picking doesn't change the selection.
- Right-click an object dropdown for Pick from Scene, Select, Copy Reference and Clear.

References name objects by name when the name is unique, otherwise by uuid, so renaming a referenced object breaks the reference (the field turns red).

The **Sculpt brush** button in the left tool strip, under Pencil, turns on your last brush without leaving the mode you are in. Click it again, click **Select** or press **Esc** to go back to selecting.
- In **Object Mode** it needs no selection. The brush works on the curve or mesh nearest the pointer, which is highlighted, and leaves the selection alone. A stroke stays on the object it started on. Near a surface, a curve wins while it is within the inner half of the brush. **B** holds the highlighted object, so the brush ignores everything else; **B** or **Esc** lets it go. **Simplify**, **Resample** and **Jitter** look for curves only, and **Stroke thickness** and **Stroke opacity** for Pencil strokes. The brush menu, radius and strength are in the strip along the bottom of the viewport.
- In **Edit Mode** it works on the object being edited, so you can move points and brush without changing mode.
- **Sculpt** in the mode menu is still its own mode. It works on the selected objects and starts on Grab.

**Alt+Q** (Switch to Object Under Pointer) selects the object under the pointer and keeps the mode and tool, like Transfer Mode in Blender. In Edit and Sculpt Mode you move straight on to editing that object, and in Pose Mode to that armature.

**Editing elements after creation.** The settings a Pencil stroke, path or shape was made with stay editable, in the **Object** tab below Render Order and in the **Modeling** tab:
- A **Pencil stroke** has Color, Width, Strength, Hardness, Grain, Grain scale, Grain pattern, Tip aspect, Tip angle, Start and End taper, Smooth curve and Closed path. **Width** scales the whole stroke and keeps its pressure variation. **Apply current Pencil brush style** copies the current brush's style (not its size) onto the stroke.
- A **path** has Smooth curve, Closed path and Constrain to local XY; a **shape** has Smooth curve and Extrusion depth.
- With several elements of the same kind selected, a change applies to all of them. Each change is one undo step.
- In Edit Mode, the Modeling tab shows the selected points' position, as their median when several are selected (a change moves them all by the same amount, as in Blender). For a Pencil stroke it also shows their **Width** and **Opacity**, the average of the selection; a change sets each selected point.

Sculpt brushes for Pencil strokes, paths and shapes (and the Image & Vector editor's outlines) match ArtistModelStudio's:
- **Grab**, **Push**, **Smooth**, **Relax**, **Pinch**, **Twist** and **Jitter** move points.
- **Simplify** removes points under the brush and keeps the shape. The curve stays round: Pencil strokes and other curves without corners are drawn smooth through the points that are left, and a point goes only while that smooth curve stays close to the line as it was when the stroke began. Outlines with real corners, such as a square, keep straight sides. **Resample** adds evenly spaced points under it, which helps before pushing or twisting a sparse stroke.
- Pencil strokes also have **Stroke thickness** and **Stroke opacity**.
- While brushing, hold **Shift** to smooth, or **Cmd** (or Ctrl, Blender's invert key) for the brush's opposite. Where there is a natural pair it switches brush, as in ArtistModelStudio: Simplify ↔ Resample, Smooth ↔ Jitter, Relax → Pinch. Otherwise the brush runs backwards, as in Blender: Pinch inflates, Twist turns back, Thickness thins, Opacity fades. Both can be pressed mid-stroke. Option stays free for orbiting.
- On curves, brushes move points in the **Placement** plane. **Object plane** keeps a curve in its own plane, **Ground plane** moves points parallel to the ground, and **View plane** or the Surface options move them freely; a flat path sculpted out of its plane stops being flat. Shapes and extrusion profiles always stay flat, and meshes move in the view plane. Switch with **Shift+,**.
- Meshes keep their topology: Simplify, Resample and Jitter are offered only for curves.

**[ / ]** changes brush size. **Shift+[ / Shift+]** changes strength by five percentage points, without changing size. Surface Paint uses opacity as strength; sculpt brushes use brush strength. Mask/vector brushes expose their strength beside the radius control and use the same shortcuts. Circle selection also supports size brackets. Physical bracket keys are normalized so Shift produces the intended strength action rather than an unmatched brace character.

**Escape** clears scene-object selection in Object mode and component selection in Edit mode, keeping the active mode and tool. An active transform, scrub, stroke, or unfinished construction draft cancels first. Use Tab to leave Edit mode or choose another tool explicitly.

Ordinary left-drag uses the active selection tool. The regular Select tool uses a box for drags and a single pick for clicks. In **Settings → General → Empty-space drag**, choose **Orbit** to restore left-drag orbit in Object Mode when the regular Select tool is active. Middle-drag orbits, Shift-middle-drag pans, and Ctrl-middle-drag zooms while editing, sculpting, or drawing. With **Emulate 3-button mouse** enabled, Alt-left-drag uses the same bindings.

Enable **Select partially covered edges and faces** in **Settings → General** to include elements that cross or overlap a Box, Circle, or Lasso region. With it off, edges require both endpoints and faces use their centers. Shape and path control edges use these tools too, and a closed shape exposes its profile as a selectable face. If no editable target is active, click an unlocked mesh, shape, or path to choose it.
