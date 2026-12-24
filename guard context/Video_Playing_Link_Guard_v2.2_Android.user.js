// ==UserScript==
// @name         Video Playing Link Guard & Context Menu (Clint)
// @namespace    http://tampermonkey.net
// @version      2.11
// @description  TrustedHTML-safe keypad guard for YouTube in Clint Browser; key 4 opens link in background; supports avatar buttons.
// @match        *://*/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const host = location.hostname;
    const isYt =
        host === 'youtube.com' ||
        host.endsWith('.youtube.com') ||
        host === 'youtu.be' ||
        host === 'youtube-nocookie.com';
    if (!isYt) return;

    const GUARD_YT_NON_LINKS = true;
    const RUN_TAG = 'lg_' + Math.random().toString(36).slice(2, 8);
    const POPUP_ID = RUN_TAG + '_popup';
    const TOAST_ID = RUN_TAG + '_toast';
    const URL_ATTR = 'data-' + RUN_TAG + '-url';

    let lastTap = null;

    document.addEventListener('pointerdown', (ev) => {
        if (ev.isPrimary !== false) lastTap = { x: ev.clientX, y: ev.clientY };
    }, { passive: true, capture: true });

    function getRootEl() {
        return document.body || document.documentElement || null;
    }

    function isVideoPlaying() {
        const vids = document.querySelectorAll('video');
        for (let i = 0; i < vids.length; i++) {
            const v = vids[i];
            if (v.muted || v.volume === 0) continue;
            if (typeof v.mozHasAudio === 'boolean' && !v.mozHasAudio) continue;
            if (v.audioTracks && v.audioTracks.length === 0) continue;
            if (!v.paused && !v.ended && (v.readyState >= 1 || v.currentTime > 0)) {
                return true;
            }
        }
        return false;
    }

    function clearPopup() {
        const el = document.getElementById(POPUP_ID);
        if (el) el.remove();
    }

    function showToast(msg) {
        const root = getRootEl();
        if (!root) return;
        const prev = document.getElementById(TOAST_ID);
        if (prev) prev.remove();

        const toast = document.createElement('div');
        toast.id = TOAST_ID;
        toast.textContent = msg;
        Object.assign(toast.style, {
            position: 'fixed', left: '50%', bottom: '20px',
            transform: 'translateX(-50%)', maxWidth: 'calc(100vw - 24px)',
            padding: '8px 12px', backgroundColor: 'rgba(0, 0, 0, 0.85)', color: '#fff',
            border: '1px solid rgba(255, 255, 255, 0.35)', borderRadius: '8px',
            zIndex: '2147483647', fontFamily: 'sans-serif',
            fontSize: '12px', pointerEvents: 'none'
        });
        root.appendChild(toast);
        window.setTimeout(() => { if (toast.isConnected) toast.remove(); }, 2200);
    }

    function normalizeUrl(raw) {
        if (!raw || typeof raw !== 'string') return '';
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('javascript:')) return '';
        try {
            return new URL(trimmed, window.location.href).href;
        } catch (_) {
            return '';
        }
    }

    function findLink(ev) {
        const seen = new Set();
        const queue = [];

        if (typeof ev.composedPath === 'function') {
            for (const node of ev.composedPath()) {
                if (node) queue.push(node);
            }
        }
        if (ev.target) queue.push(ev.target);

        while (queue.length) {
            const node = queue.shift();
            if (!node || seen.has(node)) continue;
            seen.add(node);

            if (node.nodeType !== 1) continue;

            const tag = node.tagName;
            if ((tag === 'A' || tag === 'AREA') && node.hasAttribute('href')) {
                const resolved = normalizeUrl(node.getAttribute('href'));
                if (resolved) return { href: resolved, title: (node.innerText || node.getAttribute('title') || '').trim() };
            }

            if (typeof node.closest === 'function') {
                const anchor = node.closest('a[href], area[href]');
                if (anchor) {
                    const resolved = normalizeUrl(anchor.getAttribute('href'));
                    if (resolved) return { href: resolved, title: (anchor.innerText || anchor.getAttribute('title') || '').trim() };
                }

                const avatar = node.closest('yt-decorated-avatar-view-model, [aria-label^="Go to channel "]');
                if (avatar) {
                    const labelEl = avatar.hasAttribute('aria-label') ? avatar : avatar.querySelector('[aria-label^="Go to channel "]');
                    const label = labelEl ? labelEl.getAttribute('aria-label') : '';
                    const match = label && label.match(/Go to channel (@[^\s]+)/);
                    if (match) {
                        const handleUrl = normalizeUrl('/' + match[1]);
                        if (handleUrl) return { href: handleUrl, title: match[1] };
                    }
                }
            }

            const dataHref = node.getAttribute('data-href') || node.getAttribute('data-url');
            if (dataHref) {
                const resolved = normalizeUrl(dataHref);
                if (resolved) return { href: resolved, title: (node.innerText || node.getAttribute('title') || '').trim() };
            }

            if (GUARD_YT_NON_LINKS && typeof node.closest === 'function') {
                const card = node.closest('ytm-video-with-context-renderer, ytd-rich-item-renderer, ytd-compact-video-renderer, ytm-compact-video-renderer');
                if (card) {
                    const innerA = card.querySelector('a[href*="/watch"], a[href*="/shorts/"]');
                    if (innerA) {
                        const resolved = normalizeUrl(innerA.getAttribute('href'));
                        if (resolved) return { href: resolved, title: (card.innerText || '').split('\n')[0].trim() };
                    }
                }
            }
        }
        return null;
    }

    function openInBackground(url) {
        const root = getRootEl();
        if (!root) {
            window.open(url, '_blank', 'noopener,noreferrer');
            return;
        }
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.style.display = 'none';
        root.appendChild(a);
        a.click();
        a.remove();
        showToast('Opened in background');
    }

    function runIntent(intentUrl, fallbackFn, errMsg) {
        try {
            let leftPage = false;
            const onHide = () => { leftPage = true; };
            document.addEventListener('visibilitychange', onHide, { once: true });
            window.location.assign(intentUrl);
            window.setTimeout(() => {
                document.removeEventListener('visibilitychange', onHide);
                if (!leftPage && typeof fallbackFn === 'function') fallbackFn();
                else if (!leftPage && errMsg) showToast(errMsg);
            }, 900);
        } catch (_) {
            if (typeof fallbackFn === 'function') fallbackFn();
            else if (errMsg) showToast(errMsg);
        }
    }

    function buildKey(cfg, href, title) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', cfg.key);
        Object.assign(btn.style, {
            width: '60px', height: '60px',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            borderRadius: '50%', background: 'rgba(20, 20, 20, 0.85)', color: '#fff',
            display: 'flex', flexDirection: 'column', justifyContent: 'center',
            alignItems: 'center', gap: '2px', cursor: 'pointer',
            touchAction: 'manipulation', padding: '0', flexShrink: '0'
        });

        const numSpan = document.createElement('span');
        numSpan.textContent = cfg.key;
        Object.assign(numSpan.style, { fontSize: '11px', opacity: '0.75', lineHeight: '1' });

        const iconSpan = document.createElement('span');
        iconSpan.textContent = cfg.icon;
        Object.assign(iconSpan.style, { fontSize: '25px', lineHeight: '1.2' });

        btn.append(numSpan, iconSpan);
        btn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            clearPopup();
            cfg.run(href, title);
        });
        return btn;
    }

    function openKeypad(href, title, x, y) {
        const root = getRootEl();
        if (!root) return;
        clearPopup();

        const pageUrl = window.location.href;

        const openChrome = (target) => {
            try {
                const parsed = new URL(target);
                if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                    showToast('Chrome can only open web links');
                    return;
                }
                const intent =
                    'intent://' + parsed.host + parsed.pathname + parsed.search + parsed.hash +
                    '#Intent;scheme=' + parsed.protocol.slice(0, -1) +
                    ';package=com.android.chrome;S.browser_fallback_url=' +
                    encodeURIComponent(target) + ';end';
                runIntent(intent, () => window.open(target, '_blank', 'noopener,noreferrer'), 'Chrome fallback failed');
            } catch (_) {
                showToast('Could not open in Chrome');
            }
        };

        const shareSheet = (target, label) => {
            if (navigator.share) {
                navigator.share({ url: target, title: label || document.title }).catch(() => {});
                return;
            }
            const intent = 'intent://#Intent;action=android.intent.action.SEND;type=text/plain;' +
                'S.android.intent.extra.TEXT=' + encodeURIComponent(target) + ';end';
            runIntent(intent, null, 'Share sheet unavailable');
        };

        const sharePkg = (pkg, target, appName, label) => {
            const intent = 'intent://#Intent;action=android.intent.action.SEND;type=text/plain;' +
                'S.android.intent.extra.TEXT=' + encodeURIComponent(target) +
                ';package=' + pkg + ';end';
            runIntent(intent, () => shareSheet(target, label), 'Could not open ' + appName);
        };

        const actions = {
            '0': { key: '0', icon: '📄', run: (_, t) => shareSheet(pageUrl, t) },
            '1': { key: '1', icon: '📸', run: (_, t) => sharePkg('com.instagram.android', pageUrl, 'Instagram', t) },
            '2': { key: '2', icon: '📤', run: (u, t) => shareSheet(u, t) },
            '3': { key: '3', icon: '⤵️', run: (u) => { window.location.assign(u); } },
            '4': { key: '4', icon: '🗂️', run: (u) => { openInBackground(u); } },
            '5': { key: '5', icon: '🪢', run: (_, t) => sharePkg('com.discord', pageUrl, 'Discord', t) },
            '6': { key: '6', icon: '📞', run: (_, t) => sharePkg('com.google.android.apps.googlevoice', pageUrl, 'Google Voice', t) },
            '7': { key: '7', icon: '📨', run: (_, t) => sharePkg('com.facebook.orca', pageUrl, 'Messenger', t) },
            '8': { key: '8', icon: '🌐', run: (u) => openChrome(u) },
            '9': { key: '9', icon: '🌍', run: () => openChrome(pageUrl) }
        };

        const popup = document.createElement('div');
        popup.id = POPUP_ID;
        popup.setAttribute(URL_ATTR, href);

        const w = Math.min(228, window.innerWidth - 20);
        const h = Math.min(235, window.innerHeight - 20);
        const px = (Number.isFinite(x) && x > 0) ? x : (lastTap ? lastTap.x : window.innerWidth / 2);
        const py = (Number.isFinite(y) && y > 0) ? y : (lastTap ? lastTap.y : window.innerHeight / 2);

        const left = Math.max(10, Math.min(px - w / 2, window.innerWidth - w - 10));
        const top = Math.max(10, Math.min(py - h / 2, window.innerHeight - h - 10));

        Object.assign(popup.style, {
            position: 'fixed', left: left + 'px', top: top + 'px',
            width: w + 'px', height: h + 'px',
            backgroundColor: 'rgba(0, 0, 0, 0.3)', color: '#fff',
            border: '1px solid rgba(255, 255, 255, 0.25)', borderRadius: '16px',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)', zIndex: '2147483647',
            fontFamily: 'sans-serif', fontSize: '14px',
            overflowY: 'auto', overflowX: 'hidden',
            overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch',
            touchAction: 'pan-y', userSelect: 'none',
            padding: '10px', boxSizing: 'border-box'
        });

        popup.addEventListener('touchmove', (ev) => { ev.stopPropagation(); }, { passive: true });

        const hdr = document.createElement('div');
        hdr.textContent = title ? title + ' — ' + href : href;
        Object.assign(hdr.style, {
            padding: '7px 8px', marginBottom: '8px', fontSize: '10px', color: '#ddd',
            backgroundColor: 'rgba(0, 0, 0, 0.35)', whiteSpace: 'nowrap',
            overflow: 'hidden', textOverflow: 'ellipsis', borderBottom: '1px solid rgba(255, 255, 255, 0.2)'
        });
        popup.appendChild(hdr);

        const zeroRow = document.createElement('div');
        Object.assign(zeroRow.style, { display: 'flex', justifyContent: 'center', marginBottom: '8px' });
        zeroRow.appendChild(buildKey(actions['0'], href, title));
        popup.appendChild(zeroRow);

        const grid = document.createElement('div');
        Object.assign(grid.style, {
            display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '8px', justifyItems: 'center'
        });
        for (const n of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) {
            grid.appendChild(buildKey(actions[n], href, title));
        }
        popup.appendChild(grid);

        root.appendChild(popup);

        const scrollToGrid = () => {
            const offset = zeroRow.offsetHeight + 8;
            if (offset > 0) popup.scrollTop = offset;
        };
        requestAnimationFrame(() => {
            scrollToGrid();
            window.setTimeout(scrollToGrid, 50);
        });
    }

    document.addEventListener('click', (ev) => {
        if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;

        const existing = document.getElementById(POPUP_ID);
        if (existing && (ev.target === existing || (ev.target.closest && ev.target.closest('#' + POPUP_ID)))) {
            return;
        }

        const prevUrl = existing ? existing.getAttribute(URL_ATTR) : '';
        clearPopup();

        const link = findLink(ev);
        if (!link) return;

        if (!isVideoPlaying()) return;

        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();

        if (prevUrl && prevUrl === link.href) return;

        openKeypad(link.href, link.title, ev.clientX, ev.clientY);
    }, true);
})();
