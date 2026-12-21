// ==UserScript==
// @name         Clint Multi-Probe Guard (Copyable)
// @namespace    http://tampermonkey.net
// @version      1.1-mp
// @description  Same multi-probe as 1.0-mp, with selectable text, Copy button, and inline fallback box.
// @match        *://*/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const TAG = 'mp_' + Math.random().toString(36).slice(2, 6);
    const STATE = {
        booted: false,
        frame: window.top === window.self ? 'TOP' : 'IFRAME',
        clicks: 0,
        links: 0,
        gatedOut: 0,
        mounted: 0,
        lastReason: 'none',
        lastError: 'none'
    };

    function formatHudLine() {
        return `${STATE.frame} c:${STATE.clicks} l:${STATE.links} g:${STATE.gatedOut} m:${STATE.mounted} | ${STATE.lastReason} | err:${STATE.lastError}`;
    }

    function copyFallback(text, host) {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).then(() => {
                setStatus('copied');
            }).catch(() => {
                legacyCopy(text, host);
            });
        } else {
            legacyCopy(text, host);
        }
    }

    function legacyCopy(text, host) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
            (document.body || document.documentElement).appendChild(ta);
            ta.focus();
            ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            if (ok) {
                setStatus('copied');
                return;
            }
        } catch (_) {}
        showInlineCopyBox(text, host);
    }

    function setStatus(msg) {
        const st = document.getElementById(TAG + '_st');
        if (st) st.textContent = msg;
    }

    function showInlineCopyBox(text, host) {
        const id = TAG + '_raw';
        let box = document.getElementById(id);
        if (!box) {
            box = document.createElement('textarea');
            box.id = id;
            box.readOnly = true;
            box.rows = 2;
            box.style.cssText = 'display:block;width:100%;margin-top:4px;font:11px monospace;background:#111;color:#fff;border:1px solid #888;user-select:text;-webkit-user-select:text';
            (host || document.getElementById(TAG) || document.body).appendChild(box);
        }
        box.value = text;
        box.focus();
        box.select();
        setStatus('select/long-press');
    }

    function mountHud() {
        const root = document.body || document.documentElement;
        if (!root) return null;
        let hud = document.getElementById(TAG);
        if (!hud) {
            hud = document.createElement('div');
            hud.id = TAG;
            Object.assign(hud.style, {
                position: 'fixed', left: '6px', top: '6px',
                padding: '4px 7px', background: 'rgba(0,0,0,0.9)',
                color: '#0f0', border: '1px solid #0f0', borderRadius: '6px',
                font: '11px/1.25 monospace', zIndex: '2147483647',
                maxWidth: '95vw', pointerEvents: 'auto',
                userSelect: 'text', webkitUserSelect: 'text'
            });

            const txt = document.createElement('span');
            txt.id = TAG + '_txt';
            txt.style.cssText = 'user-select:text;-webkit-user-select:text;word-break:break-all';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = 'Copy';
            btn.style.cssText = 'margin-left:6px;padding:1px 6px;background:#222;color:#0f0;border:1px solid #0f0;border-radius:4px;font:10px monospace';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                copyFallback(formatHudLine(), hud);
            }, true);

            const st = document.createElement('span');
            st.id = TAG + '_st';
            st.style.cssText = 'margin-left:5px;color:#ff0;font-size:10px';

            hud.append(txt, btn, st);
            root.appendChild(hud);
        }
        const txt = document.getElementById(TAG + '_txt');
        if (txt) txt.textContent = formatHudLine();
        return hud;
    }

    function videoSummary() {
        const vids = Array.from(document.querySelectorAll('video'));
        if (!vids.length) return 'no-video';
        return vids.map((v, i) => {
            const aud = (typeof v.mozHasAudio === 'boolean' ? (v.mozHasAudio ? 'mA1' : 'mA0') : 'mA?') +
                (v.audioTracks ? `:at${v.audioTracks.length}` : '');
            return `v${i}[p=${v.paused ? 1 : 0},m=${v.muted ? 1 : 0},vol=${v.volume},rs=${v.readyState},t=${v.currentTime.toFixed(1)},${aud}]`;
        }).join(',');
    }

    function findLink(ev) {
        if (typeof ev.composedPath === 'function') {
            for (const n of ev.composedPath()) {
                if (n && n.tagName === 'A' && n.hasAttribute('href')) return n;
            }
        }
        return ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    }

    function showProbeMenu(href, x, y) {
        const root = document.body || document.documentElement;
        if (!root) { STATE.lastError = 'no-root'; return; }

        const old = document.getElementById(TAG + '_menu');
        if (old) old.remove();

        const box = document.createElement('div');
        box.id = TAG + '_menu';
        Object.assign(box.style, {
            position: 'fixed',
            left: Math.max(8, Math.min((x || 120) - 90, window.innerWidth - 210)) + 'px',
            top: Math.max(8, Math.min((y || 120) - 60, window.innerHeight - 180)) + 'px',
            width: '200px', padding: '8px', background: '#171717', color: '#fff',
            border: '1px solid #888', borderRadius: '12px', zIndex: '2147483647',
            font: '12px/1.3 sans-serif', userSelect: 'text', webkitUserSelect: 'text'
        });
        box.innerHTML = `<div style="font-size:10px;color:#ccc;word-break:break-all;margin-bottom:6px;user-select:text;-webkit-user-select:text">${href}</div>`;

        const allowBtn = document.createElement('button');
        allowBtn.type = 'button';
        allowBtn.textContent = 'Go (3)';
        allowBtn.style.cssText = 'padding:6px 10px;margin-right:6px;background:#292929;color:#fff;border:1px solid #666';
        allowBtn.onclick = () => { box.remove(); window.location.assign(href); };

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = 'Close';
        closeBtn.style.cssText = 'padding:6px 10px;background:#292929;color:#fff;border:1px solid #666';
        closeBtn.onclick = () => box.remove();

        box.append(allowBtn, closeBtn);
        root.appendChild(box);
        STATE.mounted++;
    }

    try {
        STATE.booted = true;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', mountHud, { once: true });
        } else {
            mountHud();
        }
    } catch (e) {
        STATE.lastError = String(e && e.message || e);
    }

    document.addEventListener('click', (ev) => {
        try {
            const hud = document.getElementById(TAG);
            if (hud && (ev.target === hud || (ev.target.closest && ev.target.closest('#' + TAG)))) {
                return;
            }
            STATE.clicks++;
            const link = findLink(ev);
            if (!link) {
                STATE.lastReason = 'not-a-link';
                mountHud();
                return;
            }
            const href = link.getAttribute('href');
            if (!href || href.startsWith('#') || href.startsWith('javascript:')) {
                STATE.lastReason = 'hash-or-js';
                mountHud();
                return;
            }
            STATE.links++;
            const summary = videoSummary();
            const playing = summary.includes('p=0,m=0');
            if (!playing) {
                STATE.gatedOut++;
                STATE.lastReason = summary.slice(0, 60);
                mountHud();
                return;
            }
            ev.preventDefault();
            ev.stopPropagation();
            if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
            STATE.lastReason = 'GUARDED';
            showProbeMenu(link.href, ev.clientX, ev.clientY);
            mountHud();
        } catch (e) {
            STATE.lastError = String(e && e.message || e);
            mountHud();
        }
    }, true);
})();
