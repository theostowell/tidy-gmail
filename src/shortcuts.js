// One capture-phase keydown listener. We only stop the event when we handle
// it ourselves; everything else falls through to Gmail's own shortcuts.

const tgShortcuts = {
  awaitingChain: false, // after "g" or "*", the next key belongs to Gmail

  // Gmail's one-key actions: archive (e, y), trash (#), move to (v),
  // label (l), star (s), snooze (b), mute (m), spam (!), important (+ / -),
  // mark read / unread (Shift+I / Shift+U). Exact e.key values.
  ACTION_KEYS: new Set(['e', 'y', '#', 'v', 'l', 's', 'b', 'm', '!', '+', '-', 'I', 'U']),

  init() {
    window.addEventListener('keydown', (e) => this.onKeydown(e), true);
  },

  handled(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  },

  isTyping(e) {
    const t = e.composedPath?.()[0] || e.target;
    if (!t || t.nodeType !== 1) return false;
    if (t.isContentEditable) return true;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return true;
    return !!t.closest('[role="textbox"], [role="combobox"], [contenteditable="true"]');
  },

  onKeydown(e) {
    if (gmail.replaying || e.isComposing) return;
    const prefs = tgInterface.prefs;
    if (!prefs) return;

    const isMac = navigator.platform.toUpperCase().includes('MAC');
    const cmd = isMac ? e.metaKey : e.ctrlKey;
    const otherMod = isMac ? e.ctrlKey : e.metaKey;
    const plain = !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey;
    const shiftOnly = e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey;
    const altOnly = e.altKey && !e.shiftKey && !e.metaKey && !e.ctrlKey;
    const cmdOnly = cmd && !otherMod && !e.altKey && !e.shiftKey;
    const cmdShift = cmd && !otherMod && !e.altKey && e.shiftKey;

    if (this.isTyping(e)) return;

    // Alt+S works even when Tidy Gmail is switched off, so you can turn it back on.
    // Use e.code: on a Mac, Alt+letter types a symbol (Alt+S = "ß").
    if (altOnly && e.code === 'KeyS') {
      this.handled(e);
      return tgInterface.toggle('enabled');
    }
    if (!prefs.enabled || !prefs.kbs) return;

    // Our cheat sheet eats every key while it is open.
    if (tgOverlay.isOpen()) {
      this.handled(e);
      if (e.key === 'Escape' || (altOnly && e.code === 'Slash')) tgOverlay.close();
      return;
    }

    // Leave two-key Gmail sequences (g i, * a …) alone.
    if (this.awaitingChain) {
      this.awaitingChain = false;
      return;
    }
    if ((e.key === 'g' || e.key === '*') && !e.altKey && !e.metaKey && !e.ctrlKey) {
      this.awaitingChain = true;
      return;
    }

    const view = gmail.view();

    // ---- Alt: interface toggles -----------------------------------------
    if (altOnly) {
      const map = { KeyD: 'darkMode', KeyH: 'inboxHidden' };
      if (map[e.code]) {
        this.handled(e);
        return tgInterface.toggle(map[e.code]);
      }
      if (e.code === 'KeyM') {
        this.handled(e);
        return gmail.press(gmail.$(SEL.menuButton));
      }
      if (e.code === 'Slash') {
        this.handled(e);
        return tgOverlay.open();
      }
      return;
    }

    // ---- Cmd shortcuts ---------------------------------------------------
    if (prefs.kbsCmd && (cmdOnly || cmdShift)) {
      const k = e.key.toLowerCase();
      if (cmdOnly && k === 'z') {
        const undo = gmail.$(SEL.undo);
        if (gmail.visible(undo)) {
          this.handled(e);
          gmail.press(undo);
        }
        return;
      }
      if (cmdOnly && k === 'r' && view.list) {
        const btn = gmail.$$(SEL.refresh).find((b) => gmail.visible(b));
        if (btn) {
          this.handled(e);
          gmail.press(btn);
        }
        return;
      }
      if (k === 'a' && view.list) {
        const all = gmail.$$(SEL.selectAll).find((b) => gmail.visible(b));
        if (!all) return;
        this.handled(e);
        if (all.getAttribute('aria-checked') !== 'true') gmail.press(all);
        if (cmdShift) {
          setTimeout(() => gmail.press(gmail.$(SEL.selectAllMatching)), 150);
        }
        return;
      }
      if (cmdOnly && k === 'p' && view.conversation) {
        const btn = gmail.$(SEL.printAll);
        if (btn) {
          this.handled(e);
          gmail.press(btn);
        }
        return;
      }
      if (cmdShift && k === 'c' && view.conversation) {
        if (!window.getSelection().isCollapsed) return;
        this.handled(e);
        return this.copyConversationLink();
      }
      if (cmdOnly && k === 'u' && view.conversation) {
        const link = gmail.$$(SEL.unsubscribe).find((l) => gmail.visible(l));
        this.handled(e);
        if (link) gmail.press(link);
        else tgOverlay.toast('No unsubscribe link in this conversation');
        return;
      }
      return;
    }

    // ---- Esc: step back one level ---------------------------------------
    if (e.key === 'Escape' && plain && prefs.kbsEscape) {
      if (gmail.visible(gmail.$(SEL.shortcutHelp))) return; // Gmail closes its own help
      if (gmail.anyMenuOrDialogOpen()) return; // let Gmail close the menu
      this.handled(e);
      if (view.conversation) return this.closeConversation(view);
      if (gmail.selectedRows().length) return gmail.clearSelection();
      if (view.search || view.label || view.settings) {
        location.hash = '#inbox';
        return;
      }
      if (!view.inbox) {
        location.hash = '#inbox';
        return;
      }
      return gmail.press(gmail.$$(SEL.refresh).find((b) => gmail.visible(b)));
    }

    // ---- Enter in a conversation: reply ---------------------------------
    // (In the list, Gmail already opens the focused thread on Enter.)
    if (e.key === 'Enter' && plain && prefs.kbsEnter && view.conversation) {
      if (document.activeElement?.closest('a, button, [role="button"], [role="link"]')) return;
      this.handled(e);
      const reply = gmail.$$(SEL.replyButton).filter((b) => gmail.visible(b)).pop(); // last message
      if (reply) return gmail.press(reply);
      return gmail.sendKey('r', { code: 'KeyR' });
    }

    // ---- Backspace / Delete: move to Trash --------------------------------
    // Backspace / Delete: move the keyboard target to Trash.
    if ((e.key === 'Backspace' || e.key === 'Delete') && plain && prefs.kbsBackspace) {
      if (gmail.anyMenuOrDialogOpen()) return;
      this.handled(e); // always eat it, so Backspace never navigates back
      if (e.repeat) return; // holding the key must not trash a run of emails
      if (view.trashOrSpam) return tgOverlay.toast('Backspace is off here: in Trash / Spam it would delete forever');
      gmail.moveToTrash().then((r) => {
        if (r === 'failed') tgOverlay.toast("Couldn't move this conversation to Trash");
        else if (!r) tgOverlay.toast('Nothing to move to Trash');
      });
      return;
    }

    // ---- Shift+E: move back to inbox ------------------------------------
    if (e.key === 'E' && shiftOnly && prefs.kbsUnarchive) {
      if (gmail.anyMenuOrDialogOpen()) return;
      this.handled(e);
      if (e.repeat) return;
      gmail.moveToInbox().then((r) => tgOverlay.toast(r ? 'Moved to inbox' : 'Already in the inbox'));
      return;
    }

    // ---- One-key actions: act on the keyboard target -------------------
    // Gmail runs the real key itself, in the list and with a conversation
    // open. In the list with nothing ticked, tick the j/k cursor row first
    // (synchronously, so Gmail sees the selection), and give the tick back
    // afterwards. With a conversation open there is nothing to add: Gmail
    // already acts on it, so the key just passes through.
    if (
      prefs.kbsAutoSelect && this.ACTION_KEYS.has(e.key) &&
      !e.altKey && !e.metaKey && !e.ctrlKey
    ) {
      if (!e.repeat && view.list && !gmail.anyMenuOrDialogOpen()) gmail.ensureTarget();
      return; // not handled: Gmail runs the shortcut
    }

    // ---- Selection in the list ------------------------------------------
    if (view.list && prefs.kbsSelect) {
      if (e.key === ' ' && plain && !e.repeat) {
        const row = gmail.cursorRow();
        if (row) {
          this.handled(e);
          gmail.toggleRow(row);
        }
        return;
      }
      if (shiftOnly && ['J', 'K', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        this.handled(e);
        return this.extendSelection(e.key === 'J' || e.key === 'ArrowDown' ? 'j' : 'k');
      }
    }

    // ---- ←/→ in a conversation: older / newer ---------------------------
    if (view.conversation && plain && prefs.kbsArrows && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const btn = gmail.$(e.key === 'ArrowLeft' ? SEL.older : SEL.newer);
      if (btn && btn.getAttribute('aria-disabled') !== 'true') {
        this.handled(e);
        gmail.press(btn);
      }
    }
  },

  closeConversation(view) {
    const back = gmail.$$(SEL.back).find((b) => gmail.visible(b));
    if (back) return gmail.press(back);
    location.hash = view.hash.replace(/\/[A-Za-z0-9]{16,}.*$/, '') || '#inbox';
  },

  // Select the current row, move Gmail's cursor, select the new row.
  extendSelection(dir) {
    const current = gmail.cursorRow();
    if (current && !gmail.isSelected(current)) gmail.toggleRow(current);
    gmail.sendKey(dir, { code: dir === 'j' ? 'KeyJ' : 'KeyK' });
    setTimeout(() => {
      const next = gmail.cursorRow();
      if (next && next !== current && !gmail.isSelected(next)) gmail.toggleRow(next);
    }, 30);
  },

  async copyConversationLink() {
    const m = location.hash.match(/\/([A-Za-z0-9]{16,})/);
    if (!m) return;
    // #all/<id> opens the thread whatever label or search it was found from.
    const url = `${location.origin}${location.pathname}#all/${m[1]}`;
    try {
      await navigator.clipboard.writeText(url);
      tgOverlay.toast('Link copied');
    } catch {
      tgOverlay.toast('Could not copy the link');
    }
  },
};
