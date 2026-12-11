(async () => {
  const prefs = await tgLoadPrefs();

  const toggle = (p) => {
    const label = document.createElement('label');
    label.className = 'toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!prefs[p.key];
    input.addEventListener('change', () => tgSavePref(p.key, input.checked));
    const text = document.createElement('span');
    text.textContent = p.label;
    label.append(input, text);
    return label;
  };

  const number = (p) => {
    const label = document.createElement('label');
    label.className = 'number';
    const text = document.createElement('span');
    text.textContent = p.label;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = 500;
    input.max = 2400;
    input.step = 50;
    input.value = prefs[p.key];
    input.addEventListener('change', () => {
      const v = Math.min(2400, Math.max(500, Number(input.value) || p.default));
      input.value = v;
      tgSavePref(p.key, v);
    });
    label.append(text, input);
    return label;
  };

  document.getElementById('interface').append(...TG_PREFS.interface.map(toggle));
  document.getElementById('numbers').append(...TG_PREFS.numbers.map(number));
  document.getElementById('shortcuts').append(...TG_PREFS.shortcuts.map(toggle));
})();
