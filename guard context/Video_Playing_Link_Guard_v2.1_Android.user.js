// ==UserScript==
// @name         Video Playing Link Guard & Context Menu
// @namespace    http://tampermonkey.net
// @version      2.1
// @description  Guards link clicks only while an audible video is playing; leaves native mobile link previews alone.
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const MENU_ID = 'clint-link-guard-menu';
    const NOTICE_ID = 'clint-link-guard-notice';

    function isVideoPlaying() {
        const videos = document.querySelectorAll('video');
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];

            // Muted or zero-volume playback should not activate the link guard.
            if (video.muted || video.volume === 0) continue;

            // Use only explicit browser signals that an audio track is absent.
            // These properties are not supported in every browser/WebView.
            if (typeof video.mozHasAudio === 'boolean' && !video.mozHasAudio) continue;
            if (video.audioTracks && video.audioTracks.length === 0) continue;

            if (!video.paused && !video.ended && video.readyState > 2) return true;
        }
        return false;
    }

    function removeMenu() {
        const existing = document.getElementById(MENU_ID);
        if (existing) existing.remove();
    }

    function showNotice(message) {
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
        document.body.appendChild(notice);
        window.setTimeout(() => notice.remove(), 2600);
    }

    // Copy actions only copy. They never invoke the share interface.
    async function copyText(text, successMessage) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const temp = document.createElement('textarea');
                temp.value = text;
                temp.setAttribute('readonly', '');
                Object.assign(temp.style, { position: 'fixed', left: '-9999px', top: '0' });
                document.body.appendChild(temp);
                temp.select();
                const copied = document.execCommand('copy');
                temp.remove();
                if (!copied) throw new Error('Copy command was unsuccessful');
            }
            showNotice(successMessage || 'Link copied');
        } catch (error) {
            showNotice('Could not copy the link');
        }
    }

    function showCustomMenu(targetUrl, targetTitle, x, y) {
        removeMenu();

        const menu = document.createElement('div');
        menu.id = MENU_ID;

        const menuWidth = 228;
        const menuHeight = 390;
        const posX = Math.min(x, window.innerWidth - menuWidth - 15);
        const posY = Math.min(y, window.innerHeight - menuHeight - 15);

        Object.assign(menu.style, {
            position: 'fixed',
            left: Math.max(10, posX) + 'px',
            top: Math.max(10, posY) + 'px',
            width: menuWidth + 'px', backgroundColor: '#171717',
            color: '#fff', border: '1px solid #444', borderRadius: '16px',
            boxShadow: '0 6px 18px rgba(0,0,0,0.6)',
            zIndex: '2147483647', fontFamily: 'sans-serif',
            fontSize: '14px', overflowY: 'auto', overflowX: 'hidden', maxHeight: 'calc(100vh - 20px)', userSelect: 'none', padding: '10px'
        });

        const header = document.createElement('div');
        header.textContent = targetUrl;
        Object.assign(header.style, {
            padding: '7px 8px', marginBottom: '8px', fontSize: '10px', color: '#aaa',
            backgroundColor: '#141414', whiteSpace: 'nowrap',
            overflow: 'hidden', textOverflow: 'ellipsis',
            borderBottom: '1px solid #333'
        });
        menu.appendChild(header);

        const currentUrl = window.location.href;

        // Page-sharing actions use the current page URL; link actions use the selected link.
        function openInChrome(url) {
            try {
                const parsed = new URL(url);
                if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                    showNotice('Chrome can only open web links');
                    return;
                }
                window.location.href = 'intent://' + parsed.host + parsed.pathname + parsed.search + parsed.hash +
                    '#Intent;scheme=' + parsed.protocol.slice(0, -1) +
                    ';package=com.android.chrome;end';
            } catch (error) {
                showNotice('Could not open in Chrome');
            }
        }

        function shareToAndroid(url) {
            // Opens Android's native share sheet so the user can choose Copy or another app.
            const intentUrl = 'intent://#Intent;action=android.intent.action.SEND;type=text/plain;' +
                'S.android.intent.extra.TEXT=' + encodeURIComponent(url) + ';end';
            window.location.href = intentUrl;
        }

        function shareToApp(packageName, url, appLabel) {
            const intentUrl = 'intent://#Intent;action=android.intent.action.SEND;type=text/plain;' +
                'S.android.intent.extra.TEXT=' + encodeURIComponent(url) +
                ';package=' + packageName + ';end';
            try {
                window.location.href = intentUrl;
            } catch (error) {
                showNotice('Could not open ' + appLabel);
            }
        }

        const options = [
            { number: '0', emoji: '📄', action: () => { shareToAndroid(currentUrl); } },
            { number: '1', emoji: '📸', action: () => { shareToApp('com.instagram.android', currentUrl, 'Instagram'); } },
            { number: '2', emoji: '📤', action: () => { shareToAndroid(targetUrl); } },
            { number: '3', emoji: '⤵️', action: () => { window.location.href = targetUrl; } },
            { number: '4', emoji: '🔙', action: () => { window.history.back(); } },
            { number: '5', emoji: '🪢', action: () => { shareToApp('com.discord', currentUrl, 'Discord'); } },
            { number: '6', emoji: '📞', action: () => { shareToApp('com.google.android.apps.googlevoice', currentUrl, 'Google Voice'); } },
            { number: '7', emoji: '📨', action: () => { shareToApp('com.facebook.orca', currentUrl, 'Messenger'); } },
            { number: '8', emoji: '🌐', action: () => { openInChrome(targetUrl); } },
            { number: '9', emoji: '🌍', action: () => { openInChrome(currentUrl); } }
        ];

        // Phone keypad layout: 1–9 in a 3×3 grid, with 0 centered below.
        const keypad = document.createElement('div');
        Object.assign(keypad.style, {
            display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '8px', justifyItems: 'center'
        });

        const keypadOrder = ['1', '2', '3', '4', '5', '6', '7', '8', '9', null, '0', null];
        keypadOrder.forEach((number) => {
            if (number === null) {
                const spacer = document.createElement('div');
                keypad.appendChild(spacer);
                return;
            }
            const option = options.find((item) => item.number === number);
            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('aria-label', number);
            button.innerHTML = `<span style="font-size:11px;opacity:.7;line-height:1">${number}</span><span style="font-size:25px;line-height:1.2">${option.emoji}</span>`;
            Object.assign(button.style, {
                width: '60px', height: '60px', border: '1px solid #3b3b3b',
                borderRadius: '50%', background: '#292929', color: '#fff',
                display: 'flex', flexDirection: 'column', justifyContent: 'center',
                alignItems: 'center', gap: '2px', cursor: 'pointer',
                touchAction: 'manipulation', padding: '0'
            });
            button.addEventListener('click', (event) => {
                event.stopPropagation();
                removeMenu();
                option.action();
            });
            keypad.appendChild(button);
        });
        menu.appendChild(keypad);

        document.body.appendChild(menu);
    }

    // Handle ordinary click navigation only. Do not intercept touchstart,
    // contextmenu, or long-press gestures: mobile browsers own native link previews.
    document.addEventListener('click', function (event) {
        if (event.target.closest('#' + MENU_ID)) return;
        removeMenu();

        if (!isVideoPlaying()) return;

        const link = event.target.closest('a[href]');
        if (!link) return;

        const href = link.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();

        const linkTitle = link.innerText.trim() || link.getAttribute('title') || '';
        showCustomMenu(link.href, linkTitle, event.clientX, event.clientY);
    }, true);

    window.addEventListener('scroll', removeMenu, { passive: true, capture: true });
})();
