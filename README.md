# Tidy Gmail

A Chrome extension (Manifest V3) that gives Gmail a calmer interface and extra
keyboard shortcuts. It does the same kind of thing as Simplify Gmail, but the
code here is all our own (see "Prior art" below).

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.
3. Reload Gmail.
4. In Gmail, go to **Settings → See all settings → General** and turn
   **Keyboard shortcuts on**. Several of our shortcuts replay Gmail's own keys.

## Shortcuts

Press **Alt+/** in Gmail for the cheat sheet.

| Keys | Where | Does |
|---|---|---|
| Alt S | anywhere | Turn Tidy Gmail on / off |
| Alt D | anywhere | Dark mode |
| Alt H | inbox | Blur the inbox until you hover over it |
| Alt M | anywhere | Open / close the sidebar |
| Esc | anywhere | Close menu → close conversation → clear selection → back to inbox → refresh |
| Cmd Z | anywhere | Undo the last action |
| Space | list | Select / deselect the focused row |
| Shift J/K, Shift ↑/↓ | list | Extend the selection |
| Cmd A / Cmd Shift A | list | Select the whole page / everything that matches |
| Cmd R | list | Refresh the list (instead of reloading the page) |
| Backspace / Delete | both | Move to Trash (never archive, never delete forever); in a conversation, then back to the list |
| e # v l s b m ! + - y Shift+I Shift+U | both | Gmail's own action, on the keyboard target (see below) |
| Enter | conversation | Reply |
| ← / → | conversation | Older / newer conversation |
| Shift E | both | Move back to inbox |
| Cmd P | conversation | Print the conversation |
| Cmd Shift C | conversation | Copy a link to the conversation |
| Cmd U | conversation | Unsubscribe |

## How it's built

```
manifest.json        content script runs at document_start on mail.google.com
src/prefs.js         one list of prefs + defaults, shared with the popup
src/page-keys.js     runs in Gmail's page world; replays keys Gmail can see
src/gmail.js         ALL Gmail DOM knowledge: selectors, view detection, clicks, key replay
src/interface.js     prefs → classes on <html> (tg-<key>) and CSS variables
src/shortcuts.js     one capture-phase keydown listener
src/overlay.js       Alt+/ cheat sheet and toast
src/main.js          boot, hashchange, live updates from the popup
styles/interface.css every rule scoped to html.tg-enabled.tg-<pref>
popup/               settings toggles (chrome.storage.sync)
```

How it works:

- **Interface:** each boolean pref becomes a class on `<html>`, and each CSS
  rule needs that class, so turning a pref off restores stock Gmail. Because
  the script runs at `document_start`, the classes are set before Gmail
  paints, so you don't see the clutter flash up first.
- **View detection:** read from the URL hash. A long thread ID at the end
  (`#inbox/FMfcg…`) means a conversation is open; otherwise it's a list.
- **Shortcuts:** the listener runs in the capture phase, so it sees keys
  before Gmail does. It only stops a key it handles itself, so everything else
  still reaches Gmail. Actions run in one of two ways: clicking Gmail's own
  buttons (sending mousedown, mouseup and click, because Gmail's div buttons
  need all three), or replaying a Gmail key (`#` to delete, `r` to reply,
  `j`/`k` to move). Buttons come first; key replay is the fallback.
- **Key replay runs in the page world.** A content script's isolated world
  can't fake `keyCode` for Gmail (the patch isn't visible across worlds, so
  Gmail sees `keyCode 0` and ignores the key; this is why Backspace did
  nothing in 0.1.0). `src/page-keys.js` runs with `"world": "MAIN"` and builds
  the event there; the content script asks for it with a `tidy-gmail:key`
  CustomEvent.
- **The keyboard target.** It's a keyboard plugin: the mouse never decides
  which email is acted on. With a conversation open, the target is that
  conversation. In the list, it's the ticked rows, else the j/k cursor row.
  To act on the cursor row, Tidy ticks it on your behalf, lets Gmail run the
  action, then unticks it if the row is still there (star, label…), so no
  stray ticks are left. Backspace, Shift+E and the one-key actions all go
  through this one path (`gmail.ensureTarget` / `gmail.act`).
- **Backspace is always Trash:** never archive, never delete forever. It is
  switched off in Trash and Spam, where Gmail's delete *is* delete forever.
  Holding the key trashes one email; quick separate taps are queued, so each
  one trashes the next email. With a conversation open it trashes that
  conversation and then returns to the list it was opened from (inbox,
  search, label…), even if Gmail's auto-advance opened the next one. If
  Gmail shows no sign of the trash (no Undo toast, still on the same
  conversation after 2s), it stays put and says so instead.
- **When Gmail changes:** fix `SEL` in `src/gmail.js` and the matching
  selectors in `styles/interface.css`.

## Tests

`tests/run.mjs` loads the real extension into headless Chromium and drives a
small fake Gmail page (`tests/mock.html`) whose key handler, like Gmail's,
reads `keyCode` in the page world. It covers Backspace (cursor row, ticked
rows, conversation, held key, quick double tap, Trash folder, text fields),
the key replay, one-key actions and the borrowed tick, Space and Shift+J.

```
cd tests && npm install && npx playwright install chromium && npm test
```

It can't prove Gmail's real class names are still right: if something works
in the tests but not in Gmail, update `SEL` in `src/gmail.js`.

## Prior art: what we learned from Simplify Gmail 3.6.1

Simplify is proprietary ("All Rights Reserved"). We read its shipped extension
package to learn how it's put together, and copied none of its code or CSS.
What we learned:

- It's one content script, about 30k lines with about 50 modules (`keyboard`,
  `preferences`, `inbox`, `bundles`, `conversation`, `compose`, `theme`…), plus
  about 600KB of CSS. It uses the same "pref → `<html>` class" approach,
  scoped under `html.simplify`.
- Its shortcuts come from one `keydown` listener on `document.body`. It skips
  the key after `g` / `*` so Gmail's two-key shortcuts still work, and it adds
  a 2-second cooldown after `c` / `/` / `r` / `a` so a second key doesn't
  land before the compose window or search box is ready.
- Its Escape steps back through a fixed order: close the avatar zoom → close
  its own alert → close its settings panel → close Gmail's help → close the
  conversation → clear the selection → close a bundle → leave search or a
  label → go to the Primary tab or refresh.
- It adds its own section to Gmail's `?` help overlay. We use a separate
  Alt+/ cheat sheet instead, which is less fragile.
- Ideas we haven't built yet: bundling the inbox by label, grouping by date,
  pausing the inbox, hiding Gemini, tidying the compose toolbar, blocking
  tracking pixels (with declarativeNetRequest), and adding a section to
  Gmail's `?` overlay.
