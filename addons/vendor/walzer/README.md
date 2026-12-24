# Walzer (vendored)

[Walzer](https://github.com/DominikScholz/walzer) is Dominik Scholz's music language and sound engine for the web. It is licensed under MIT; see [LICENSE](LICENSE), and [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) for what it builds on. The [Walzer add-on](../../walzer.js) uses it.

| Files | What they are |
| --- | --- |
| `dist-lib/` | The library from the npm package `walzerjs` 0.2.0, unchanged: the compiler, the player, and lists of sounds. |
| `public/engine/` | The sound engine as WebAssembly, with its audio worklet, from the same package. |
| `examples/` | Six example songs from the repository (commit `45fb9de`), unchanged. |

The sounds themselves are not here. The player fetches those that a song names from Walzer's repository.

To update, unpack the new version with `npm pack walzerjs`, replace these files, and run `node --import ./tools/node/import-map.mjs --test test/walzer.test.mjs`. The add-on runs `dist-lib/index.js` in a sandboxed worker and rewrites its `import.meta` and `import()` for that, so also try a song in the editor.
