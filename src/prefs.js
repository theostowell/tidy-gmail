// Shared by the content script and the popup.
// Every boolean pref becomes a class on <html> (prefixed "tg-") when true,
// so the stylesheet can switch features on and off with plain selectors.

const TG_PREFS = {
  interface: [
    { key: 'enabled', label: 'Tidy Gmail on', default: true },
    { key: 'hideAppRail', label: 'Hide Chat & Meet', default: true },
    { key: 'hideHeaderClutter', label: 'Hide support, Gemini & app grid buttons', default: true },
    { key: 'hideAds', label: 'Hide ads in the inbox', default: true },
    { key: 'hideSearchChips', label: 'Hide search filter chips', default: true },
    { key: 'hideNavCounts', label: 'Hide unread counts in the sidebar', default: false },
    { key: 'hideFooter', label: 'Hide footer (storage, terms, activity)', default: true },
    { key: 'hidePageCount', label: 'Hide "1–50 of 1,234"', default: true },
    { key: 'narrowWidth', label: 'Limit list & message width', default: true },
    { key: 'roomyRows', label: 'Roomier inbox rows', default: false },
    { key: 'largerText', label: 'Larger message text', default: false },
    { key: 'darkMode', label: 'Dark mode (Alt+D)', default: false },
    { key: 'inboxHidden', label: 'Blur inbox until hovered (Alt+H)', default: false },
  ],
  shortcuts: [
    { key: 'kbs', label: 'Extra keyboard shortcuts', default: true },
    { key: 'kbsEscape', label: 'Esc closes / goes back', default: true },
    { key: 'kbsEnter', label: 'Enter opens / replies', default: true },
    { key: 'kbsBackspace', label: 'Backspace / Delete moves to Trash', default: true },
    { key: 'kbsUnarchive', label: 'Shift+E moves back to inbox', default: true },
    { key: 'kbsAutoSelect', label: 'One-key actions (e, #, l, v, s …) act on the j/k row', default: true },
    { key: 'kbsSelect', label: 'Space / Shift+J/K select rows', default: true },
    { key: 'kbsCmd', label: 'Cmd shortcuts (undo, refresh, print, copy link, select all)', default: true },
    { key: 'kbsArrows', label: '←/→ older / newer conversation', default: true },
  ],
  numbers: [
    { key: 'listWidth', label: 'List width (px)', default: 1100 },
    { key: 'msgWidth', label: 'Message width (px)', default: 850 },
  ],
};

const tgDefaults = () => {
  const out = {};
  for (const group of Object.values(TG_PREFS)) {
    for (const p of group) out[p.key] = p.default;
  }
  return out;
};

const tgLoadPrefs = () =>
  new Promise((resolve) => {
    chrome.storage.sync.get(tgDefaults(), (stored) => resolve(stored));
  });

const tgSavePref = (key, value) =>
  new Promise((resolve) => chrome.storage.sync.set({ [key]: value }, resolve));
