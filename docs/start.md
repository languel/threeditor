# Getting started

## What threeditor is

threeditor is an editor for three.js scenes that runs in the browser. You can build and animate by hand, write code, make music, or mix all of them in one project. What you make plays in a web page.

Most things here are points, curves and surfaces, and the same tools work on all of them. The **Pencil** redraws a line in the scene and an animation curve in the timeline. The **Sculpt brush** pushes a mesh, a stroke or a curve of motion. Learn a tool once and try it elsewhere.

What is selected is orange, in the scene and in the timeline.

## Get help anywhere

- Point at any button, setting, node or editor and press **F1**. The help opens at what the guides say about it.
- Right-click a button or menu item and choose **Help**. The same menu gives it a shortcut, a MIDI control, or a place in Quick Favorites.
- Right-click the name or the value of a parameter to key it, link it to another one, or give it a MIDI control.
- Press **F3** and type what you want to do. Commands come first, and pages of the help are under **Help**.
- In the help, a dotted name is a real command. Click it to run it or to see where it is on screen.
- While you write code, put the cursor in a word and press **F1**.

## A first scene

1. Press **Shift+A** over the 3D view and add a cube, a light, or anything else in the menu.
2. Press **G** to move it, **R** to turn it and **S** to scale it. Move the pointer, then click to keep the change or press **Esc** to cancel. **X**, **Y** or **Z** holds one axis.
3. Middle-drag looks around the scene, Shift+middle-drag slides the view, and the wheel zooms. On a trackpad, two fingers look around, Shift with two fingers slides, and a pinch zooms.
4. The **Outliner** at the top right lists every object. **Properties** below it shows the settings of the selected one.
5. **Ctrl/Cmd+Z** undoes any step.

## A first animation

1. Select an object, go to the first frame and press **I**. That keeps its place, turn and size as keys.
2. Drag the playhead to a later frame, move the object and press **I** again.
3. Press **Space** to play.
4. The path of the motion is drawn in the scene. Drag its points, or shape it with the **Sculpt brush** and the **Pencil**.

To record a gesture instead, turn on **Auto Key**, press **Space** so that the timeline loops, then grab the object with **G** and move it while it plays. See [Record and key](interactive-scenes.md#record-and-key).

## First physics

1. Add a box and a sphere above the ground, select both, right-click and choose **Physics → Make Dynamic**.
2. Press play on the timeline. They fall. Drag one while it plays to throw it.
3. Rewind, choose the **Joint Pen** in the toolbar and draw a loose line from one to the other. That is a rope. A tap pins an object, a zigzag is a spring. [More about physics](interactive-scenes.md#rigid-bodies-and-sensors)

## First code

1. Select an object and open the **Scripting** workspace.
2. Add a script to the object and write what happens on every frame:

```js
let speed = 1; /* 0..5 */

function update( { delta } ) {
  this.rotation.y += speed * delta / 1000;
}
```

3. The comment after `speed` makes a slider for it in Properties.
4. Choose **Play Scene** to run it. **Ctrl/Cmd+Enter** updates the code while it runs, and **Ctrl/Cmd+.** pauses. Press it again to go back to the start.

The lesson **Every control** shows every kind of control a comment can make. See [Controls from comments](interactive-scenes.md#code-scripts-and-animation).

## First music

1. Open **File → Examples → Music** and choose **First song**.
2. Press play in the code's header. The notes light up as they sound.
3. Change a note and press **Ctrl/Cmd+Enter**. The change comes in at the next bar.
4. Turn on **Start and Stop on the Beat** in the timeline to finish phrases before they stop.

See [Walzer](addons.md#walzer) for writing songs and [Music and tempo](interactive-scenes.md#music-and-tempo) for bars, beats and MIDI.

## Save and share

- **File → Save** keeps the project in this browser and downloads a copy.
- **File → Publish** makes a page that anyone can open. See [Publish](interactive-scenes.md#publish).
