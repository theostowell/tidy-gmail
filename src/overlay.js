// Our own cheat sheet (Alt+/; plain "?" stays Gmail's) and a small toast for feedback.

const TG_SHORTCUT_SHEET = [
  ['Anywhere', [
    ['Alt S', 'Turn Tidy Gmail on / off'],
    ['Alt D', 'Dark mode'],
    ['Alt H', 'Blur inbox until hovered'],
    ['Alt M', 'Open / close the sidebar'],
    ['Alt /', 'This cheat sheet'],
    ['Esc', 'Close menu → close conversation → clear selection → back to inbox'],
    ['Cmd Z', 'Undo last action'],
  ]],
  ['Thread list', [
    ['Enter', 'Open the focused conversation'],
    ['Space', 'Select / deselect the focused row'],
    ['Shift J / K', 'Extend the selection down / up'],
    ['Cmd A', 'Select every conversation on the page'],
    ['Cmd Shift A', '…and every conversation that matches'],
    ['Cmd R', 'Refresh the list'],
    ['Backspace', 'Move to Trash'],
    ['e # l v s b m', 'Act on the j/k row when nothing is ticked'],
  ]],
  ['Conversation', [
    ['Enter', 'Reply'],
    ['← / →', 'Older / newer conversation'],
    ['Shift E', 'Move back to inbox'],
    ['Backspace', 'Move to Trash'],
    ['e # l v s b m', 'Gmail\'s own actions, on this conversation'],
    ['Cmd P', 'Print the conversation'],
    ['Cmd Shift C', 'Copy a link to the conversation'],
    ['Cmd U', 'Unsubscribe'],
  ]],
];

const tgOverlay = {
  el: null,

  isOpen() {
    return !!this.el && this.el.isConnected;
  },

  open() {
    if (this.isOpen()) return;
    const wrap = document.createElement('div');
    wrap.id = 'tg-overlay';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Tidy Gmail keyboard shortcuts');

    const card = document.createElement('div');
    card.className = 'tg-card';
    const h = document.createElement('h2');
    h.textContent = 'Tidy Gmail shortcuts';
    card.append(h);

    const cols = document.createElement('div');
    cols.className = 'tg-cols';
    for (const [title, rows] of TG_SHORTCUT_SHEET) {
      const section = document.createElement('section');
      const h3 = document.createElement('h3');
      h3.textContent = title;
      section.append(h3);
      for (const [keys, what] of rows) {
        const row = document.createElement('div');
        row.className = 'tg-row';
        const k = document.createElement('span');
        k.className = 'tg-keys';
        for (const part of keys.split(' ')) {
          const kbd = document.createElement('kbd');
          kbd.textContent = part;
          k.append(kbd);
        }
        const d = document.createElement('span');
        d.textContent = what;
        row.append(k, d);
        section.append(row);
      }
      cols.append(section);
    }
    card.append(cols);

    const foot = document.createElement('p');
    foot.className = 'tg-foot';
    foot.textContent = "Gmail's own shortcuts (j/k, e, #, r, a, f, g i…) still work. Press ? for Gmail's list.";
    card.append(foot);

    wrap.append(card);
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) this.close();
    });
    document.body.append(wrap);
    this.el = wrap;
  },

  close() {
    this.el?.remove();
    this.el = null;
  },

  toast(text) {
    let t = document.getElementById('tg-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'tg-toast';
      document.body.append(t);
    }
    t.textContent = text;
    t.classList.add('tg-show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('tg-show'), 1600);
  },
};
