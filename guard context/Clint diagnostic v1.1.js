// ==UserScript==
// @name         Clint Multi-Probe Guard
// @namespace    http://tampermonkey.net
// @version      1.0-mp
// @description  Single-pass multi-probe for Clint Browser: verifies injection, DOM mount, click capture, video state, and frame context.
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

    function mountHud() {
        const root = document.body || document.documentElement;
        if (!root) return null;
        let hud = document.getElementById(TAG);
        if (!hud) {
            hud = document.createElement('div');
            hud.id = TAG;
            Object.assign(hud.style, {
                position: 'fixed', left: '6px', top: '6px',
                padding: '4px 7px', background: 'rgba(0,0,0,0.85)',
                color: '#0f0', border: '1px solid #0f0', borderRadius: '6px',
                font: '11px/1.25 monospace', zIndex: '2147483647',
                maxWidth: '94vw', whiteSpace: 'nowrap', overflow: 'hidden',
                textOverflow: 'ellipsis', pointerEvents: 'none'
            });
            root.appendChild(hud);
        }
        hud.textContent =
            `${STATE.frame} c:${STATE.clicks} l:${STATE.links} g:${STATE.gatedOut} m:${STATE.mounted} | ${STATE.lastReason} | err:${STATE.lastError}`;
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
            font: '12px/1.3 sans-serif'
        });
        box.innerHTML = `<div style="font-size:10px;color:#ccc;word-break:break-all;margin-bottom:6px">${href}</div>`;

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
