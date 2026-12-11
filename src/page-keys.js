// Runs in the page's own JS world ("world": "MAIN" in the manifest).
//
// Why this file exists: a content script lives in an isolated world. If it
// builds a KeyboardEvent and patches keyCode/which with Object.defineProperty,
// that patch only exists in the isolated world. Gmail's handlers see the
// native keyCode, which is 0 for constructed events, so they ignore the key.
// Building the event here, in the page world, makes the patch visible to Gmail.
//
// The content script asks for a key by dispatching "tidy-gmail:key" on
// document with a JSON string as detail (strings cross worlds safely).

document.addEventListener('tidy-gmail:key', (e) => {
  let k;
  try {
    k = JSON.parse(e.detail);
  } catch {
    return;
  }
  const target = document.activeElement || document.body;
  // keydown + keyup only: adding keypress risks Gmail acting twice.
  for (const type of ['keydown', 'keyup']) {
    const ev = new KeyboardEvent(type, {
      key: k.key,
      code: k.code,
      shiftKey: !!k.shiftKey,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    Object.defineProperty(ev, 'keyCode', { get: () => k.keyCode });
    Object.defineProperty(ev, 'which', { get: () => k.keyCode });
    target.dispatchEvent(ev);
  }
});
