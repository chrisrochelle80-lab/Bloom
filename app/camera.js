// A camera that shows your last photo faintly on top, so each new one lines up with it.
import * as U from './util.js';
const { $, esc } = U;

export const hasCamera = () => !!navigator.mediaDevices?.getUserMedia;
// Kept from one photo to the next.
let facing = 'environment', wait = 0, guideOn = .35;
const pause = ms => new Promise(r => setTimeout(r, ms));

// Resolves with a picture (a Blob or File), or null if you close it. o: { label, tip, guide: image url }
export function takePhoto(o) {
  return new Promise(done => {
    const d = document.createElement('dialog');
    let stream = null, shot = null, run = 0, over = false;
    d.id = 'cam'; d.setAttribute('aria-label', `Take ${o.label.toLowerCase()} photo`);
    d.innerHTML = `<header><button type="button" data-c="x">Cancel</button><b>${esc(o.label)}</b><button type="button" data-c="flip">Flip</button></header>
      <div class="frame"><video playsinline muted autoplay></video>${o.guide ? `<img class="ghost" src="${o.guide}" alt="" style="opacity:${guideOn}">` : ''}<img class="still" alt="The photo you just took" hidden><span class="count" role="status"></span><div class="msg" hidden></div></div>
      <p class="tip2" data-live>${esc(o.guide ? 'Line yourself up with the faint photo.' : o.tip)}</p>
      <div class="set" data-live>${o.guide ? `<label class="fade"><span>Last photo</span><input type="range" min="0" max="0.8" step="0.05" value="${guideOn}" aria-label="How clearly your last photo shows"></label>` : ''}
        <div class="times" role="group" aria-label="Timer">${[[0, 'No timer'], [3, '3 s'], [10, '10 s']].map(([s, l]) => `<button type="button" data-c="t" data-s="${s}" aria-pressed="${s === wait}">${l}</button>`).join('')}</div></div>
      <footer data-live><label class="lib">Library<input type="file" accept="image/*" class="vh"></label><button type="button" class="shut" data-c="go" aria-label="Take photo"></button><span></span></footer>
      <footer data-after hidden><button type="button" data-c="again">Retake</button><button type="button" class="btn" data-c="use">Use this photo</button></footer>`;
    const video = $('video', d), count = $('.count', d), still = $('.still', d);
    const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; };
    const end = r => { if (over) return; over = true; run++; stop(); if (still.src) URL.revokeObjectURL(still.src); document.removeEventListener('visibilitychange', vis); if (d.open) d.close(); d.remove(); done(r); };
    const say = html => { $('.msg', d).innerHTML = html; $('.msg', d).hidden = !html; $('.shut', d).disabled = !!html; };
    async function start() {
      stop(); say('');
      const me = ++run;
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } } });
        if (over || me !== run) { s.getTracks().forEach(t => t.stop()); return; }
        stream = s; video.srcObject = s; d.classList.toggle('mirror', facing === 'user');
        await video.play().catch(() => { });
      } catch (e) {
        console.warn(e);
        if (!over && me === run) say(e.name === 'NotAllowedError' ? '<b>Bloom isn\'t allowed to use the camera</b><p>To allow it, open iPhone Settings, then Apps, Safari, Camera. Or tap Library to pick a photo you\'ve already taken.</p>' : '<b>The camera didn\'t start</b><p>Tap Library to pick a photo you\'ve already taken.</p>');
      }
    }
    const show = after => { d.querySelectorAll('[data-live]').forEach(e => { e.hidden = after; }); $('[data-after]', d).hidden = !after; still.hidden = !after; $('[data-c=flip]', d).hidden = after; };
    async function shoot() {
      if (!stream || !video.videoWidth) return;
      const me = run, b = $('.shut', d); b.disabled = true;
      for (let s = wait; s; s--) { count.textContent = s; await pause(1000); if (over || me !== run) { count.textContent = ''; b.disabled = false; return; } }
      count.textContent = '';
      // The same upright 3 by 4 shape as an iPhone photo, cut from the middle of the picture.
      const vw = video.videoWidth, vh = video.videoHeight, w = Math.min(vw, vh * 3 / 4), h = w * 4 / 3, c = document.createElement('canvas');
      c.width = Math.round(w); c.height = Math.round(h);
      c.getContext('2d').drawImage(video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, c.width, c.height);
      shot = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)); b.disabled = false;
      if (over || !shot) return;
      if (still.src) URL.revokeObjectURL(still.src);
      still.src = URL.createObjectURL(shot); show(true); $('[data-c=use]', d).focus({ preventScroll: true });
    }
    const vis = () => { if (document.hidden) { run++; stop(); } else if (still.hidden) start(); };
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      ({
        x: () => end(null), go: shoot, use: () => end(shot),
        flip: () => { facing = facing === 'user' ? 'environment' : 'user'; start(); },
        again: () => { show(false); if (!stream) start(); },
        t: () => { wait = +b.dataset.s; d.querySelectorAll('[data-c=t]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
      })[b.dataset.c]();
    });
    d.addEventListener('input', e => { if (e.target.type === 'range') { guideOn = +e.target.value; $('.ghost', d).style.opacity = guideOn; } });
    d.addEventListener('change', e => { if (e.target.files?.[0]) end(e.target.files[0]); });
    d.addEventListener('close', () => end(null));
    document.addEventListener('visibilitychange', vis);
    document.body.append(d); d.showModal(); start();
  });
}
