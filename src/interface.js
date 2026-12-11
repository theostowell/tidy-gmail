// Applies prefs to the page: booleans become "tg-<key>" classes on <html>,
// numbers become CSS custom properties. The stylesheet does the rest.

const tgInterface = {
  prefs: null,

  apply(prefs) {
    this.prefs = prefs;
    const html = document.documentElement;
    const all = [...TG_PREFS.interface, ...TG_PREFS.shortcuts];
    for (const { key } of all) html.classList.toggle(`tg-${key}`, !!prefs[key]);
    html.style.setProperty('--tg-list-width', `${prefs.listWidth}px`);
    html.style.setProperty('--tg-msg-width', `${prefs.msgWidth}px`);
    this.syncView();
  },

  // View classes let CSS treat the list and conversation differently.
  syncView() {
    const v = gmail.view();
    const html = document.documentElement;
    html.classList.toggle('tg-view-list', v.list);
    html.classList.toggle('tg-view-conversation', v.conversation);
    html.classList.toggle('tg-view-inbox', v.inbox);
  },

  // Flip a boolean pref from a shortcut, persist it, and re-apply.
  async toggle(key) {
    const next = !this.prefs[key];
    this.prefs[key] = next;
    this.apply(this.prefs);
    await tgSavePref(key, next);
    const label = key === 'enabled' ? 'Tidy Gmail' : TG_PREFS.interface.find((p) => p.key === key)?.label || key;
    tgOverlay.toast(`${label}: ${next ? 'on' : 'off'}`);
  },
};
