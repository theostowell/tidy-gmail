// Everything that knows about Gmail's DOM lives here. Gmail's class names are
// obfuscated and change every so often; when something breaks, this is the
// only file that should need updating. Prefer aria/role/data attributes, and
// fall back to class names only where nothing better exists.

const SEL = {
  main: 'div[role="main"]',
  // Thread list
  row: 'tr.zA',
  cursorRow: 'tr.zA.btb', // Gmail's keyboard cursor (j/k); see gmail.cursorRow()
  rowCheckbox: 'div[role="checkbox"]',
  selectAll: 'div[gh="tm"] span[role="checkbox"]',
  selectAllMatching: '.ya span[role="link"]', // "Select all 1,234 conversations"
  refresh: 'div[gh="tm"] div[act="20"], div[aria-label="Refresh"]',
  // Toolbar "Delete" (act=10 is language-neutral; the labels are fallbacks,
  // "Bin" for UK Gmail). Not scoped to [role="main"]: with a conversation
  // open, Gmail's toolbar (gh="mtb") sits outside it. The row hover buttons
  // also say "Delete"; findButton() skips anything inside a list row.
  toolbarDelete: [
    'div[gh="mtb"] div[act="10"]',
    'div[gh="tm"] div[act="10"]',
    '[role="main"] div[act="10"]',
    '[role="button"][data-tooltip="Delete"]',
    '[role="button"][aria-label="Delete"]',
    '[role="button"][data-tooltip="Bin"]',
    '[role="button"][aria-label="Bin"]',
  ].join(', '),
  primaryTab: 'td.aAy[role="heading"], .aKz[role="tab"]',
  // Conversation view
  conversation: '[role="main"] .iY',
  printAll: '[role="main"] [aria-label="Print all"]',
  newer: '[role="main"] [aria-label="Newer"]',
  older: '[role="main"] [aria-label="Older"]',
  moveToInbox: '[role="main"] [aria-label="Move to Inbox"], [role="main"] [data-tooltip="Move to Inbox"]',
  back: '[role="main"] [aria-label^="Back to"], [role="main"] [data-tooltip^="Back to"]',
  replyButton: '[role="main"] [aria-label="Reply"], [role="main"] [data-tooltip="Reply"]',
  unsubscribe: '[role="main"] .Ca, [role="main"] [aria-label="Unsubscribe"]',
  // Global
  undo: '#link_undo',
  menuButton: 'div[aria-label="Main menu"], header [aria-label="Main menu"]',
  openMenu: '[role="menu"]:not([style*="display: none"]):not([aria-hidden="true"])',
  openDialog:
    '[role="alertdialog"]:not([style*="display: none"]), div[role="dialog"]:not(.nH):not([style*="display: none"]):not([aria-hidden="true"])',
  shortcutHelp: 'body > .wa:not(.aou)', // Gmail's own "?" help overlay
};

// A hash like #inbox/FMfcgzQXJ... means a conversation is open.
const CONV_ID = /\/[A-Za-z0-9]{16,}(\?.*)?$/;

const gmail = {
  view() {
    const h = location.hash || '#inbox';
    const inConversation = CONV_ID.test(h);
    return {
      hash: h,
      conversation: inConversation,
      list: !inConversation,
      inbox: /^#inbox(\/|$)/.test(h) && !inConversation,
      search: /^#(search|advanced-search)/.test(h),
      label: /^#(label|starred|snoozed|sent|drafts|imp|scheduled|spam|trash|category|all)/.test(h),
      settings: /^#settings/.test(h),
      // In these folders Gmail's "delete" means delete forever.
      trashOrSpam: /^#(trash|spam)(\/|$)/.test(h),
    };
  },

  $(sel, root = document) {
    return root.querySelector(sel);
  },
  $$(sel, root = document) {
    return Array.from(root.querySelectorAll(sel));
  },

  visible(el) {
    return !!el && el.getClientRects().length > 0;
  },

  // Gmail's div "buttons" listen for mousedown/mouseup, not just click.
  press(el) {
    if (!el) return false;
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
    return true;
  },

  // Replay a key so Gmail's own shortcut handler runs it. The event has to be
  // built in the page's world (see src/page-keys.js): keyCode patched here, in
  // the isolated world, is invisible to Gmail. Dispatch is synchronous, so
  // `replaying` tells our own listener to ignore the echo.
  replaying: false,
  sendKey(key, { keyCode, code, shiftKey = false } = {}) {
    const kc = keyCode ?? key.toUpperCase().charCodeAt(0);
    this.replaying = true;
    try {
      document.dispatchEvent(
        new CustomEvent('tidy-gmail:key', { detail: JSON.stringify({ key, code, shiftKey, keyCode: kc }) })
      );
    } finally {
      this.replaying = false;
    }
  },

  // First visible element matching sel (optionally inside root).
  find(sel, root = document) {
    return this.$$(sel, root).find((el) => this.visible(el)) || null;
  },

  // A visible toolbar button: never a list row's hover button or a menu item.
  findButton(sel) {
    return this.$$(sel).find((el) => this.visible(el) && !el.closest(`${SEL.row}, [role="menu"]`)) || null;
  },

  // Resolve with fn()'s first truthy result, polling each frame, or null
  // after `ms`. Gmail re-renders the toolbar a frame or two after a tick.
  waitFor(fn, ms = 400) {
    const end = performance.now() + ms;
    return new Promise((resolve) => {
      const tick = () => {
        const v = fn();
        if (v || performance.now() > end) return resolve(v || null);
        requestAnimationFrame(tick);
      };
      tick();
    });
  },

  // ---- List helpers -------------------------------------------------------
  visibleRows() {
    return this.$$(SEL.row).filter((r) => this.visible(r));
  },
  // The row Gmail's j/k cursor is on. Keyboard only: the mouse never
  // decides which conversation is active.
  cursorRow() {
    const focused = document.activeElement?.closest?.(SEL.row);
    if (focused && this.visible(focused)) return focused;
    return this.find(SEL.cursorRow);
  },
  isSelected(row) {
    const box = row && row.querySelector(SEL.rowCheckbox);
    return !!box && box.getAttribute('aria-checked') === 'true';
  },
  // Gmail's row checkbox toggles on click; firing mousedown/mouseup/click
  // as well can toggle it twice (= no change). Click, and only fall back to
  // mousedown/mouseup if the state didn't move.
  toggleRow(row) {
    const box = row && row.querySelector(SEL.rowCheckbox);
    if (!box) return false;
    const before = box.getAttribute('aria-checked');
    box.click();
    if (box.getAttribute('aria-checked') === before) {
      const opts = { bubbles: true, cancelable: true, view: window };
      box.dispatchEvent(new MouseEvent('mousedown', opts));
      box.dispatchEvent(new MouseEvent('mouseup', opts));
    }
    return true;
  },
  selectedRows() {
    return this.visibleRows().filter((r) => this.isSelected(r));
  },
  clearSelection() {
    for (let pass = 0; pass < 3; pass++) {
      const rows = this.selectedRows();
      if (!rows.length) return;
      rows.forEach((r) => this.toggleRow(r));
    }
  },

  // ---- The keyboard target -------------------------------------------
  // Conversation open → that conversation (Gmail's toolbar and keys act on it).
  // List → the ticked rows, else the j/k cursor row, which we tick on the
  // user's behalf ("borrow") so Gmail's action lands on it. A borrowed tick
  // is given back once the action is done, if the row is still there
  // (star, label, important…), so no stray ticks are left behind.
  // Returns false when there is nothing to act on.
  borrowed: null,
  ensureTarget() {
    if (this.view().conversation || this.selectedRows().length) return true;
    const row = this.cursorRow();
    if (!row) return false;
    this.toggleRow(row);
    if (!this.isSelected(row)) return false;
    this.borrowed = row;
    this.returnBorrowedWhenDone(row);
    return true;
  },
  returnBorrowedWhenDone(row, waitedMs = 0) {
    setTimeout(() => {
      if (this.borrowed !== row) return;
      // Row gone (archived, trashed, moved…) or already unticked: done.
      if (!row.isConnected || !this.isSelected(row)) return (this.borrowed = null);
      // A label / move / snooze menu is still open: wait (up to a minute).
      if (this.anyMenuOrDialogOpen() && waitedMs < 60000) {
        return this.returnBorrowedWhenDone(row, waitedMs + 250);
      }
      // Only untick if the user hasn't since built a selection of their own.
      const sel = this.selectedRows();
      if (sel.length === 1 && sel[0] === row) this.toggleRow(row);
      this.borrowed = null;
    }, 250);
  },

  // Run a toolbar action on the keyboard target: click Gmail's own button
  // (works even with Gmail's keyboard shortcuts off), and replay the key only
  // if the button never shows up. Actions run one after another, so two
  // quick Backspaces trash two emails in order instead of colliding.
  // Resolves 'button' | 'key', or false when there was no target.
  // `after(result, viewBefore)` runs inside the queue, so the next queued
  // action waits for it (e.g. for Backspace's return to the list).
  queue: Promise.resolve(),
  act(buttonSel, fallbackKey, after) {
    const run = async () => {
      const before = this.view();
      if (!this.ensureTarget()) return false;
      const btn = await this.waitFor(() => this.findButton(buttonSel));
      let r = false;
      if (btn) r = this.press(btn) && 'button';
      else if (fallbackKey) this.sendKey(...fallbackKey), (r = 'key');
      return after ? after(r, before) : r;
    };
    const result = this.queue.then(run, run);
    this.queue = result.then(() => this.waitFor(() => false, 60)); // let Gmail move its cursor
    return result;
  },

  // Backspace / Delete. Always Trash ("Bin" in UK Gmail): never archive,
  // never delete forever. With a conversation open, it then goes back to the
  // list it was opened from, even if Gmail auto-advanced to the next one.
  // Resolves 'button' | 'key' on success, 'failed' if a conversation was
  // still there with no sign of the trash, false if there was no target.
  moveToTrash() {
    if (this.view().trashOrSpam) return Promise.resolve(false);
    return this.act(SEL.toolbarDelete, ['#', { keyCode: 51, code: 'Digit3', shiftKey: true }], (r, before) =>
      r && before.conversation ? this.backToListAfterTrash(r, before) : r
    );
  },
  async backToListAfterTrash(r, before) {
    const listHash = before.hash.replace(CONV_ID, '') || '#inbox';
    // Gmail answers a trash by leaving the conversation (to the list or the
    // next conversation) and/or showing its "Undo" toast.
    const moved = await this.waitFor(
      () => location.hash !== before.hash || this.visible(this.$(SEL.undo)),
      2000
    );
    if (!moved) return 'failed';
    if (this.view().conversation) location.hash = listHash;
    return r;
  },
  moveToInbox() {
    return this.act(SEL.moveToInbox, null);
  },

  anyMenuOrDialogOpen() {
    return this.$$(`${SEL.openMenu}, ${SEL.openDialog}`).some((el) => this.visible(el));
  },
};
