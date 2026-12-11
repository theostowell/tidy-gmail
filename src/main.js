// Boot: apply prefs as early as possible (we run at document_start, so the
// tidy styles are in place before Gmail paints), then wire up shortcuts.

(async () => {
  const prefs = await tgLoadPrefs();
  tgInterface.apply(prefs);
  tgShortcuts.init();

  // Gmail is a single-page app: navigation only changes the hash.
  window.addEventListener('hashchange', () => tgInterface.syncView());

  // Popup changes apply live, without reloading Gmail.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    const next = { ...tgInterface.prefs };
    for (const [key, { newValue }] of Object.entries(changes)) next[key] = newValue;
    tgInterface.apply(next);
  });
})();
