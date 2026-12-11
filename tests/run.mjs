import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EXT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MOCK = fs.readFileSync(new URL('./mock.html', import.meta.url), 'utf8');
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'tg-')), {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: MOCK }));

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`); };

async function fresh(hash = '#inbox') {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await page.goto('https://mail.google.com/mail/u/0/' + hash);
  await page.waitForTimeout(400); // extension boot (async storage)
  await page.click('body', { position: { x: 5, y: 5 } }); // focus page, mouse parked away
  return page;
}
const log = (p) => p.evaluate(() => window.log);
const checked = (p) => p.evaluate(() => [...document.querySelectorAll('tr.zA')].filter(r => r.querySelector('[role=checkbox]').getAttribute('aria-checked') === 'true').map(r => r.id));

// 1. Backspace in list, nothing ticked → trashes the j/k cursor row (r2) via toolbar.
{
  const p = await fresh();
  await p.hover('#r4'); // mouse over a DIFFERENT row: must be ignored
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(300);
  const l = await log(p);
  check('Backspace trashes cursor row, not hovered row', l.includes('trash:r2:button') && !l.some(x => x.includes('r4')), JSON.stringify(l));
  check('Backspace never uses the row hover button', !l.includes('HOVER-DELETE-USED'));
  await p.close();
}
// 2. Backspace with ticked rows → trashes exactly those.
{
  const p = await fresh();
  await p.click('#r0 [role=checkbox]');
  await p.click('#r3 [role=checkbox]');
  await p.click('body', { position: { x: 5, y: 5 } });
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(300);
  const l = (await log(p)).filter(x => x.startsWith('trash'));
  check('Backspace trashes the ticked rows only', JSON.stringify(l) === JSON.stringify(['trash:r0:button', 'trash:r3:button']), JSON.stringify(l));
  await p.close();
}
// 3. Held Backspace (auto-repeat) trashes only one.
{
  const p = await fresh();
  await p.keyboard.down('Backspace');
  await p.evaluate(() => {
    for (let i = 0; i < 5; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', repeat: true, bubbles: true }));
  });
  await p.keyboard.up('Backspace');
  await p.waitForTimeout(300);
  const l = (await log(p)).filter(x => x.startsWith('trash'));
  check('Held Backspace trashes one email', l.length === 1, JSON.stringify(l));
  await p.close();
}
// 4. Backspace in an open conversation → trashes it and returns to the list
//    it came from, whatever Gmail does next (stay, go to list, auto-advance).
const CONV = 'FMfcgzQXJWDsKmVdpqrstuvwxyz12345';
async function openConversation(hash, afterTrash) {
  const p = await fresh(hash);
  await p.evaluate((a) => {
    window.afterTrash = a;
    document.getElementById('rows').style.display = 'none';
    document.getElementById('conv').style.display = '';
    document.getElementById('convtb').style.display = '';
  }, afterTrash);
  return p;
}
for (const [hash, afterTrash, back] of [
  [`#inbox/${CONV}`, 'stay', '#inbox'],
  [`#inbox/${CONV}`, 'list', '#inbox'],
  [`#inbox/${CONV}`, 'advance', '#inbox'],
  [`#search/invoice/${CONV}`, 'stay', '#search/invoice'],
  [`#label/Work/${CONV}`, 'advance', '#label/Work'],
]) {
  const p = await openConversation(hash, afterTrash);
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(400);
  const l = await log(p);
  const h = await p.evaluate(() => location.hash);
  check(`Backspace in conversation (${hash.split('/')[0]}, Gmail ${afterTrash}) trashes it and returns to ${back}`,
    l.includes('trash:conversation:button') && h === back, JSON.stringify({ l, h }));
  await p.close();
}
// 4b. Trash didn't happen → stay on the conversation, don't pretend.
{
  const p = await openConversation(`#inbox/${CONV}`, 'nothing');
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(2400);
  const h = await p.evaluate(() => location.hash);
  check('Failed trash in conversation stays put', h === `#inbox/${CONV}`, h);
  await p.close();
}
// 4c. No toolbar button at all → "#" replay still trashes and returns to list.
{
  const p = await openConversation(`#inbox/${CONV}`, 'stay');
  await p.evaluate(() => document.getElementById('convtb').remove());
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(800);
  const l = await log(p);
  const h = await p.evaluate(() => location.hash);
  check('Conversation key fallback trashes and returns to list', l.includes('trash:conversation:key') && h === '#inbox', JSON.stringify({ l, h }));
  await p.close();
}
// 5. Backspace in Trash folder does nothing.
{
  const p = await fresh('#trash');
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(300);
  const l = (await log(p)).filter(x => x.startsWith('trash'));
  check('Backspace in Trash folder does nothing', l.length === 0, JSON.stringify(l));
  await p.close();
}
// 6. Fallback: no toolbar button → replayed "#" reaches the page with keyCode 51.
{
  const p = await fresh();
  await p.evaluate(() => document.getElementById('tbdelete').remove());
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(700);
  const l = await log(p);
  check('Key replay reaches Gmail with real keyCode (the 0.1.0 bug)', l.includes('key:#:51') && l.includes('trash:r2:key'), JSON.stringify(l));
  await p.close();
}
// 7. One-key action "s" with nothing ticked → acts on cursor row, tick given back.
{
  const p = await fresh();
  await p.hover('#r0');
  await p.keyboard.press('s');
  await p.waitForTimeout(50);
  const l = await log(p);
  check('"s" acts on cursor row via selection', l.includes('star:r2:selected') && !l.some(x => x.includes('r0')), JSON.stringify(l));
  await p.waitForTimeout(500);
  check('Borrowed tick is given back afterwards', (await checked(p)).length === 0, JSON.stringify(await checked(p)));
  await p.close();
}
// 8. One-key action with rows ticked → selection untouched, stays ticked.
{
  const p = await fresh();
  await p.click('#r1 [role=checkbox]');
  await p.click('body', { position: { x: 5, y: 5 } });
  await p.keyboard.press('s');
  await p.waitForTimeout(500);
  const l = await log(p);
  check('"s" with a selection acts on the selection only', l.includes('star:r1:selected') && !l.includes('star:r2:selected'), JSON.stringify(l));
  check('User selection is kept', JSON.stringify(await checked(p)) === '["r1"]', JSON.stringify(await checked(p)));
  await p.close();
}
// 9. One-key action in an open conversation passes straight through to Gmail.
{
  const p = await fresh('#inbox/FMfcgzQXJWDsKmVdpqrstuvwxyz12345');
  await p.keyboard.press('e');
  await p.waitForTimeout(100);
  const l = await log(p);
  check('"e" in conversation reaches Gmail untouched', l.includes('key:e:69') && (await checked(p)).length === 0, JSON.stringify(l));
  await p.close();
}
// 10. Space ticks the cursor row, ignoring the mouse.
{
  const p = await fresh();
  await p.hover('#r4');
  await p.keyboard.press(' ');
  await p.waitForTimeout(100);
  check('Space ticks cursor row, not hovered row', JSON.stringify(await checked(p)) === '["r2"]', JSON.stringify(await checked(p)));
  await p.close();
}
// 11. Shift+J extends the selection downwards (needs j replay to work).
{
  const p = await fresh();
  await p.keyboard.press('Shift+J');
  await p.waitForTimeout(150);
  check('Shift+J ticks r2 and r3', JSON.stringify(await checked(p)) === '["r2","r3"]', JSON.stringify(await checked(p)));
  await p.close();
}
// 12. Typing in an input is never intercepted.
{
  const p = await fresh();
  await p.evaluate(() => { const i = document.createElement('input'); i.id = 'q'; document.body.append(i); });
  await p.click('#q');
  await p.keyboard.type('hi');
  await p.keyboard.press('Backspace');
  const v = await p.inputValue('#q');
  const l = (await log(p)).filter(x => x.startsWith('trash'));
  check('Backspace in a text field just deletes text', v === 'h' && l.length === 0, v + JSON.stringify(l));
  await p.close();
}

// 13. Two quick Backspace taps trash two emails, in order (cursor moves down).
{
  const p = await fresh();
  // Like Gmail: after a trash, the cursor moves to the next row.
  await p.evaluate(() => new MutationObserver(() => {
    if (!document.querySelector('tr.zA.btb')) document.querySelector('tr.zA:nth-child(3)')?.classList.add('btb');
  }).observe(document.getElementById('rows'), { childList: true }));
  await p.keyboard.press('Backspace');
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(600);
  const l = (await log(p)).filter(x => x.startsWith('trash'));
  check('Two quick Backspaces trash two emails', JSON.stringify(l) === '["trash:r2:button","trash:r3:button"]', JSON.stringify(l));
  await p.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
await ctx.close();
process.exit(fail ? 1 : 0);
