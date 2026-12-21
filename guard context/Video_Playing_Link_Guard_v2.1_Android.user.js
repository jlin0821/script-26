// ==UserScript==
// @name         Video Playing Link Guard & Context Menu (Clint)
// @namespace    http://tampermonkey.net
// @version      2.2
// @description  Guards link clicks only while an audible video is playing; leaves native mobile link previews alone.
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const MENU_ID = 'clint-link-guard-menu';
    const NOTICE_ID = 'clint-link-guard-notice';

    function getMountRoot() {
        return document.body || document.documentElement || null;
    }

    function isVideoPlaying() {
        const videos = document.querySelectorAll('video');
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];

            if (video.muted || video.volume === 0) continue;
            if (typeof video.mozHasAudio === 'boolean' && !video.mozHasAudio) continue;
            if (video.audioTracks && video.audioTracks.length === 0) continue;

            const hasFrames = video.readyState >= 2 || video.currentTime > 0;
            if (!video.paused && !video.ended && hasFrames) return true;
        }
        return false;
    }

    function removeMenu() {
        const existing = document.getElementById(MENU_ID);
        if (existing) existing.remove();
    }

    function showNotice(message) {
        const root = getMountRoot();
        if (!root) return;

        const oldNotice = document.getElementById(NOTICE_ID);
        if (oldNotice) oldNotice.remove();

        const notice = document.createElement('div');
        notice.id = NOTICE_ID;
        notice.textContent = message;
        Object.assign(notice.style, {
            position: 'fixed', left: '50%', bottom: '24px',
            transform: 'translateX(-50%)', maxWidth: 'calc(100vw - 32px)',
            padding: '10px 14px', backgroundColor: '#292929',
            color: '#fff', border: '1px solid #555', borderRadius: '8px',
            boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
            zIndex: '2147483647', fontFamily: 'sans-serif',
            fontSize: '13px', textAlign: 'center', pointerEvents: 'none'
        });
        root.appendChild(notice);
        window.setTimeout(() => {
            if (notice.isConnected) notice.remove();
        }, 2600);
    }

    function findAnchorFromEvent(event) {
        if (typeof event.composedPath === 'function') {
            const path = event.composedPath();
            for (let i = 0; i < path.length; i++) {
                const node = path[i];
                if (node && node.tagName === 'A' && node.hasAttribute('href')) {
                    return node;
                }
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
                if (!settled && typeof fallbackFn === 'function') {
                    fallbackFn();
                } else if (!settled && failMessage) {
                    showNotice(failMessage);
                }
            }, 900);
        } catch (error) {
            if (typeof fallbackFn === 'function') {
                fallbackFn();
            } else if (failMessage) {
                showNotice(failMessage);
            }
        }
    }

    function showCustomMenu(targetUrl, targetTitle, x, y) {
        const root = getMountRoot();
        if (!root) return;

        removeMenu();

        const menu = document.createElement('div');
        menu.id = MENU_ID;

        const menuWidth = Math.min(228, window.innerWidth - 20);
        const estimatedHeight = Math.min(390, window.innerHeight - 20);
        const rawX = Number.isFinite(x) ? x : window.innerWidth / 2;
        const rawY = Number.isFinite(y) ? y : window.innerHeight / 2;
        const posX = Math.min(rawX, window.innerWidth - menuWidth - 10);
        const posY = Math.min(rawY, window.innerHeight - estimatedHeight - 10);

        Object.assign(menu.style, {
            position: 'fixed',
            left: Math.max(10, posX) + 'px',
            top: Math.max(10, posY) + 'px',
            width: menuWidth + 'px',
            backgroundColor: '#171717',
            color: '#fff',
            border: '1px solid #444',
            borderRadius: '16px',
            boxShadow: '0 6px 18px rgba(0,0,0,0.6)',
            zIndex: '2147483647',
            fontFamily: 'sans-serif',
            fontSize: '14px',
            overflowY: 'auto',
            overflowX: 'hidden',
            maxHeight: 'calc(100vh - 20px)',
            userSelect: 'none',
            padding: '10px',
            boxSizing: 'border-box'
        });

        const header = document.createElement('div');
        header.textContent = targetTitle ? `${targetTitle} — ${targetUrl}` : targetUrl;
        Object.assign(header.style, {
            padding: '7px 8px',
            marginBottom: '8px',
            fontSize: '10px',
            color: '#aaa',
            backgroundColor: '#141414',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            borderBottom: '1px solid #333'
        });
        menu.appendChild(header);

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

                tryIntent(intentUrl, () => {
                    window.open(url, '_blank', 'noopener,noreferrer');
                }, 'Could not open in Chrome');
            } catch (error) {
                showNotice('Could not open in Chrome');
            }
        }

        function shareToAndroid(url) {
            if (navigator.share) {
                navigator.share({ url, title: targetTitle || document.title }).catch(() => {});
                return;
            }
            const intentUrl =
                'intent://#Intent;action=android.intent.action.SEND;type=text/plain;' +
                'S.android.intent.extra.TEXT=' + encodeURIComponent(url) + ';end';
            tryIntent(intentUrl, null, 'Share sheet unavailable');
        }

        function shareToApp(packageName, url, appLabel) {
            const intentUrl =
                'intent://#Intent;action=android.intent.action.SEND;type=text/plain;' +
                'S.android.intent.extra.TEXT=' + encodeURIComponent(url) +
                ';package=' + packageName + ';end';
            tryIntent(intentUrl, () => {
                shareToAndroid(url);
            }, 'Could not open ' + appLabel);
        }

        const options = [
            { number: '0', emoji: '📄', action: () => shareToAndroid(currentUrl) },
            { number: '1', emoji: '📸', action: () => shareToApp('com.instagram.android', currentUrl, 'Instagram') },
            { number: '2', emoji: '📤', action: () => shareToAndroid(targetUrl) },
            { number: '3', emoji: '⤵️', action: () => { window.location.assign(targetUrl); } },
            { number: '4', emoji: '🔙', action: () => { window.history.back(); } },
            { number: '5', emoji: '🪢', action: () => shareToApp('com.discord', currentUrl, 'Discord') },
            { number: '6', emoji: '📞', action: () => shareToApp('com.google.android.apps.googlevoice', currentUrl, 'Google Voice') },
            { number: '7', emoji: '📨', action: () => shareToApp('com.facebook.orca', currentUrl, 'Messenger') },
            { number: '8', emoji: '🌐', action: () => openInChrome(targetUrl) },
            { number: '9', emoji: '🌍', action: () => openInChrome(currentUrl) }
        ];

        const keypad = document.createElement('div');
        Object.assign(keypad.style, {
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '8px',
            justifyItems: 'center'
        });

        const keypadOrder = ['1', '2', '3', '4', '5', '6', '7', '8', '9', null, '0', null];
        keypadOrder.forEach((number) => {
            if (number === null) {
                keypad.appendChild(document.createElement('div'));
                return;
            }
            const option = options.find((item) => item.number === number);
            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('aria-label', number);
            button.innerHTML =
                `<span style="font-size:11px;opacity:.7;line-height:1">${number}</span>` +
                `<span style="font-size:25px;line-height:1.2">${option.emoji}</span>`;
            Object.assign(button.style, {
                width: '60px', height: '60px', border: '1px solid #3b3b3b',
                borderRadius: '50%', background: '#292929', color: '#fff',
                display: 'flex', flexDirection: 'column', justifyContent: 'center',
                alignItems: 'center', gap: '2px', cursor: 'pointer',
                touchAction: 'manipulation', padding: '0'
            });
            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                removeMenu();
                option.action();
            });
            keypad.appendChild(button);
        });
        menu.appendChild(keypad);

        root.appendChild(menu);
    }

    document.addEventListener('click', function (event) {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }

        const menu = document.getElementById(MENU_ID);
        if (menu && (event.target === menu || (event.target.closest && event.target.closest('#' + MENU_ID)))) {
            return;
        }

        const hadMenu = Boolean(menu);
        removeMenu();

        if (!isVideoPlaying()) return;

        const link = findAnchorFromEvent(event);
        if (!link) return;

        const href = link.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') {
            event.stopImmediatePropagation();
        }

        if (hadMenu && menu && menu.dataset.lastUrl === link.href) return;

        const linkTitle = (link.innerText || link.getAttribute('title') || '').trim();
        showCustomMenu(link.href, linkTitle, event.clientX, event.clientY);
        const mounted = document.getElementById(MENU_ID);
        if (mounted) mounted.dataset.lastUrl = link.href;
    }, true);

    window.addEventListener('scroll', removeMenu, { passive: true, capture: true });
})();
