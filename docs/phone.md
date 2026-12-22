# Phone view

The phone view plays threeditor projects full screen on a phone and lets you adjust them by touch. Open [languel.github.io/threeditor/phone/](https://languel.github.io/threeditor/phone/). Phones that open the main page go there too; **Full editor** leads back to the desktop editor.

## Open a project

- **A file:** a project's `.json`, or a `.zip` of its folder (`app.json`, `addons/`, `assets/`) or of a playable scene.
- **A link:** the address of an `app.json`. The site must allow other sites to read it (CORS). `phone/?project=<address>` opens one directly. The page asks before it runs a project from another site.
- **An example,** or a project saved in this browser. The phone view and the editor share one library per browser, so a project saved on a computer has to travel as a file.

## Play

Touch goes to the piece. The bars hide after a few seconds and return at the next touch.

- **Look around** gives you your own camera. The piece keeps its camera and stops receiving touch until you turn it off.
- **Tune** shows the piece's script parameters while it plays.
- **⋯** has restart, full screen, detail, frame rate, saving, sending a copy, and any errors the piece reported.

Pieces that listen for a camera or microphone show **Live inputs**, where you choose the front or back camera. The camera needs HTTPS.

## Edit

Tap an object, then drag its handles to move, turn or size it. You can also change its visibility, colour, light and script settings. **Undo** and **Redo** cover each change. For anything more, use the editor on a computer.

## For developers

`phone/` uses the engine's `playApp`, `player.look()` and `player.close()`, so a piece behaves as it does on its published page. Of the editor, it uses only the example list and the browser's project library. `phone/project.js` serves a project's files from memory to `fetch`, three.js loaders and scripts.
