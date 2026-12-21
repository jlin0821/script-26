// ==UserScript==
// @name         Video Playing Link Guard & Context Menu (Clint)
// @namespace    http://tampermonkey.net
// @version      2.3
// @description  Guards link clicks while an audible video is playing; 0 sits above scroll, anchored near tap.
// @match        *://*/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const MENU_ID = 'clint-link-guard-menu';
    const NOTICE_ID = 'clint-link-guard-notice';
    let lastPoint = null;

    document.addEventListener('pointerdown', (e) => {
        if (e.isPrimary !== false) lastPoint = { x: e.clientX, y: e.clientY };
    }, { passive: true, capture: true });

    function getMountRoot() {
        return document.body || document.documentElement || null;
    }

    function isVideoPlaying() {
        const videos = document.querySelectorAll('video');
        for (let i = 0; i < videos.length; i++) {
            const v = videos[i];
            if (v.muted || v.volume === 0) continue;
            if (typeof v.mozHasAudio === 'boolean' && !v.mozHasAudio) continue;
            if (v.audioTracks && v.audioTracks.length === 0) continue;
            if (!v.paused && !v.ended && (v.readyState >= 2 || v.currentTime > 0)) return true;
        }
        return false;
    }

    function removeMenu() {
        const el = document.getElementById(MENU_ID);
        if (el) el.remove();
    }

    function showNotice(message) {
        const root = getMountRoot();
        if (!root) return;
        const old = document.getElementById(NOTICE_ID);
        if (old) old.remove();

        const notice = document.createElement('div');
        notice.id = NOTICE_ID;
        notice.textContent = message;
        Object.assign(notice.style, {
            position: 'fixed', left: '50%', bottom: '24px',
            transform: 'translateX(-50%)', maxWidth: 'calc(100vw - 32px)',
            padding: '10px 14px', backgroundColor: '#292929', color: '#fff',
            border: '1px solid #555', borderRadius: '8px',
            boxShadow: '0 4px 14px rgba(0,0,0,0.45)', zIndex: '2147483647',
            fontFamily: 'sans-serif', fontSize: '13px', textAlign: 'center',
            pointerEvents: 'none'
        });
        root.appendChild(notice);
        window.setTimeout(() => { if (notice.isConnected) notice.remove(); }, 2600);
    }

    function findAnchorFromEvent(event) {
        if (typeof event.composedPath === 'function') {
            for (const node of event.composedPath()) {
                if (node && node.tagName === 'A' && node.hasAttribute('href')) return node;
            }
        }
        return event.target && event.target.closest ? event.target.closest('a[href]') : null;
    }

    function tryIntent(intentUrl, fallbackFn, failMessage) {
        try {
            let settled = false;
            const onHide = () => { settled = true; };
            document.addEventListener('visibilitychange', onHide, { once: true });
            window.location.assign(intentUrl);
            window.setTimeout(() => {
                document.removeEventListener('visibilitychange', onHide);
                if (!settled && typeof fallbackFn === 'function') fallbackFn();
                else if (!settled && failMessage) showNotice(failMessage);
            }, 900);
        } catch (_) {
            if (typeof fallbackFn === 'function') fallbackFn();
            else if (failMessage) showNotice(failMessage);
        }
    }

    function makeKeyButton(option, targetUrl, targetTitle) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', option.number);
        btn.innerHTML =
            `<span style="font-size:11px;opacity:.7;line-height:1">${option.number}</span>` +
            `<span style="font-size:25px;line-height:1.2">${option.emoji}</span>`;
        Object.assign(btn.style, {
            width: '60px', height: '60px', border: '1px solid #3b3b3b',
            borderRadius: '50%', background: '#292929', color: '#fff',
            display: 'flex', flexDirection: 'column', justifyContent: 'center',
            alignItems: 'center', gap: '2px', cursor: 'pointer',
            touchAction: 'manipulation', padding: '0'
        });
        btn.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            removeMenu();
            option.action(targetUrl, targetTitle);
        });
        return btn;
    }

    function showCustomMenu(targetUrl, targetTitle, x, y) {
        const root = getMountRoot();
        if (!root) return;
        removeMenu();

        const currentUrl = window.location.href;

        function openInChrome(url) {
            try {
                const parsed = new URL(url);
                if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                    showNotice('Chrome can only open web links');
                    return;
                }
                const intentUrl =
                    'intent://' + parsed.host + parsed.pathname + parsed.search + parsed.hash +
                    '#Intent;scheme=' + parsed.protocol.slice(0, -1) +
                    ';package=com.android.chrome;S.browser_fallback_url=' +
                    encodeURIComponent(url) + ';end';
                tryIntent(intentUrl, () => window.open(url, '_blank', 'noopener,noreferrer'), 'Could not open in Chrome');
            } catch (_) {
                showNotice('Could not open in Chrome');
            }
        }

        function shareToAndroid(url, title) {
            if (navigator.share) {
                navigator.share({ url, title: title || document.title }).catch(() => {});
                return;
            }
            const intentUrl = 'intent://#Intent;action=android.intent.action.SEND;type=text/plain;' +
                'S.android.intent.extra.TEXT=' + encodeURIComponent(url) + ';end';
            tryIntent(intentUrl, null, 'Share sheet unavailable');
        }

        function shareToApp(packageName, url, appLabel, title) {
            const intentUrl = 'intent://#Intent;action=android.intent.action.SEND;type=text/plain;' +
                'S.android.intent.extra.TEXT=' + encodeURIComponent(url) +
                ';package=' + packageName + ';end';
            tryIntent(intentUrl, () => shareToAndroid(url, title), 'Could not open ' + appLabel);
        }

        const optionsByKey = {
            '0': { number: '0', emoji: '📄', action: (u, t) => shareToAndroid(currentUrl, t) },
            '1': { number: '1', emoji: '📸', action: (u, t) => shareToApp('com.instagram.android', currentUrl, 'Instagram', t) },
            '2': { number: '2', emoji: '📤', action: (u, t) => shareToAndroid(u, t) },
            '3': { number: '3', emoji: '⤵️', action: (u) => { window.location.assign(u); } },
            '4': { number: '4', emoji: '🔙', action: () => { window.history.back(); } },
            '5': { number: '5', emoji: '🪢', action: (u, t) => shareToApp('com.discord', currentUrl, 'Discord', t) },
            '6': { number: '6', emoji: '📞', action: (u, t) => shareToApp('com.google.android.apps.googlevoice', currentUrl, 'Google Voice', t) },
            '7': { number: '7', emoji: '📨', action: (u, t) => shareToApp('com.facebook.orca', currentUrl, 'Messenger', t) },
            '8': { number: '8', emoji: '🌐', action: (u) => openInChrome(u) },
            '9': { number: '9', emoji: '🌍', action: () => openInChrome(currentUrl) }
        };

        const menu = document.createElement('div');
        menu.id = MENU_ID;

        const menuWidth = Math.min(228, window.innerWidth - 20);
        const visibleHeight = Math.min(265, window.innerHeight - 20);
        const ptX = (Number.isFinite(x) && x > 0) ? x : (lastPoint ? lastPoint.x : window.innerWidth / 2);
        const ptY = (Number.isFinite(y) && y > 0) ? y : (lastPoint ? lastPoint.y : window.innerHeight / 2);

        const posX = Math.max(10, Math.min(ptX - menuWidth / 2, window.innerWidth - menuWidth - 10));
        const posY = Math.max(10, Math.min(ptY - visibleHeight / 2, window.innerHeight - visibleHeight - 10));

        Object.assign(menu.style, {
            position: 'fixed', left: posX + 'px', top: posY + 'px',
            width: menuWidth + 'px', height: visibleHeight + 'px',
            backgroundColor: '#171717', color: '#fff',
            border: '1px solid #444', borderRadius: '16px',
            boxShadow: '0 6px 18px rgba(0,0,0,0.6)', zIndex: '2147483647',
            fontFamily: 'sans-serif', fontSize: '14px',
            overflowY: 'auto', overflowX: 'hidden',
            userSelect: 'none', padding: '10px', boxSizing: 'border-box'
        });

        const header = document.createElement('div');
        header.textContent = targetTitle ? `${targetTitle} — ${targetUrl}` : targetUrl;
        Object.assign(header.style, {
            padding: '7px 8px', marginBottom: '8px', fontSize: '10px', color: '#aaa',
            backgroundColor: '#141414', whiteSpace: 'nowrap',
            overflow: 'hidden', textOverflow: 'ellipsis', borderBottom: '1px solid #333'
        });
        menu.appendChild(header);

        // 0 sits at the top of the scroll container and is scrolled out of view initially.
        const topZeroRow = document.createElement('div');
        Object.assign(topZeroRow.style, {
            display: 'flex', justifyContent: 'center', marginBottom: '8px'
        });
        topZeroRow.appendChild(makeKeyButton(optionsByKey['0'], targetUrl, targetTitle));
        menu.appendChild(topZeroRow);

        const grid = document.createElement('div');
        Object.assign(grid.style, {
            display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '8px', justifyItems: 'center'
        });
        for (const n of ['1','2','3','4','5','6','7','8','9']) {
            grid.appendChild(makeKeyButton(optionsByKey[n], targetUrl, targetTitle));
        }
        menu.appendChild(grid);

        root.appendChild(menu);
        // Hide 0 above the fold until the user scrolls up inside the menu.
        menu.scrollTop = topZeroRow.offsetHeight + 8;
    }

    document.addEventListener('click', function (event) {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        const menu = document.getElementById(MENU_ID);
        if (menu && (event.target === menu || (event.target.closest && event.target.closest('#' + MENU_ID)))) return;

        const hadMenu = Boolean(menu);
        removeMenu();

        if (!isVideoPlaying()) return;

        const link = findAnchorFromEvent(event);
        if (!link) return;

        const href = link.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();

        if (hadMenu && menu && menu.dataset.lastUrl === link.href) return;

        const linkTitle = (link.innerText || link.getAttribute('title') || '').trim();
        showCustomMenu(link.href, linkTitle, event.clientX, event.clientY);
        const mounted = document.getElementById(MENU_ID);
        if (mounted) mounted.dataset.lastUrl = link.href;
    }, true);

    window.addEventListener('scroll', removeMenu, { passive: true, capture: true });
})();
