// Screen check for the assistant bar: desktop 1440 and phone 390, light and dark, a typed command, a
// typed question and a faked spoken phrase, against the real endpoint on the dev server.
// Needs: `npm run dev -- --port 5302` in app/, and headless Chrome with --remote-debugging-port=9302.
// Usage: node research/assist/screens.mjs [outDir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { openPage, sleep } from './cdp.mjs';

const OUT = process.argv[2] ?? 'private/shots/assist';
mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:5302/';

async function ask(p, text) {
  await p.eval(`document.querySelector('.assist-input').focus()`);
  await p.send('Input.insertText', { text });
  await p.eval(`document.querySelector('.assist-send').click()`);
  await sleep(300);
  await p.waitFor(`!document.querySelector('.assist-status') && !!document.querySelector('.assist-lines, .assist-reply, .assist-error')`, 40000);
  await sleep(2500);
  return p.eval(`document.querySelector('.assist-live')?.innerText ?? ''`);
}

const runs = [
  { name: 'desktop', w: 1440, h: 900, mobile: false },
  { name: 'phone', w: 390, h: 844, mobile: true },
];
const report = [];
let captured = null;

for (const r of runs) {
  for (const scheme of ['light', 'dark']) {
    const p = await openPage();
    p.on((m) => {
      if (!captured && m.method === 'Network.requestWillBeSent' && m.params.request.url.endsWith('/api/assist') && m.params.request.postData) captured = m.params.request.postData;
    });
    await p.viewport(r.w, r.h, r.mobile);
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await p.goto(BASE);
    await p.eval(`localStorage.clear()`);
    await p.goto(BASE);
    await p.waitFor(`!!document.querySelector('.assist-input')`);
    await sleep(3000);
    await p.eval(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Load example')?.click()`);
    await sleep(7000);
    const tag = `${r.name}-${scheme}`;
    await p.shot(`${OUT}/${tag}-0-ready.png`);

    const cmd = await ask(p, 'Make it an office with 3.5 metre floors');
    await p.shot(`${OUT}/${tag}-1-command.png`);
    const q = await ask(p, 'How tall is the building and what limits it?');
    await p.shot(`${OUT}/${tag}-2-question.png`);

    // Speech, faked through the bar's own transcript handler: live words first, then the final phrase.
    await p.eval(`window.__plotAssistTranscript('switch to the two', false)`);
    await sleep(300);
    await p.shot(`${OUT}/${tag}-3-speaking.png`);
    await p.eval(`window.__plotAssistTranscript('switch to the 2D view', true)`);
    await sleep(300);
    await p.waitFor(`!document.querySelector('.assist-status') && !!document.querySelector('.assist-lines, .assist-reply, .assist-error')`, 40000);
    await sleep(2500);
    const spoken = await p.eval(`document.querySelector('.assist-live')?.innerText ?? ''`);
    await p.shot(`${OUT}/${tag}-4-spoken.png`);

    const bad = p.logs.filter((l) => /^(error|warning|exception)/.test(l));
    report.push({ tag, cmd, q, spoken, console: bad });
    await p.close();
  }
}
if (captured) writeFileSync('research/assist/context-example.json', JSON.stringify(JSON.parse(captured).context, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
