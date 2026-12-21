// ==UserScript==
// @name         Video Playing Link Guard & Context Menu
// @namespace    http://tampermonkey.net
// @version      2.3
// @description  Guards link clicks only while an audible video is playing; leaves native mobile link previews alone.
// @match        *://*/*
// @run-at       document-start
// @grant        GM_openInTab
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

        const menuWidth = 190;
        const menuHeight = 310;
        const posX = Math.min(x, window.innerWidth - menuWidth - 15);
        const posY = Math.min(y, window.innerHeight - menuHeight - 15);

        Object.assign(menu.style, {
            position: 'fixed',
            left: Math.max(10, posX) + 'px',
            top: Math.max(10, posY) + 'px',
            width: menuWidth + 'px', backgroundColor: 'rgba(23,23,23,0.30)',
            color: '#fff', border: '1px solid rgba(160,160,160,0.5)', borderRadius: '13px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.30)',
            zIndex: '2147483647', fontFamily: 'sans-serif',
            fontSize: '12px', overflowY: 'auto', overflowX: 'hidden', maxHeight: 'min(270px, calc(100vh - 20px))', userSelect: 'none', padding: '7px'
        });

        const header = document.createElement('div');
        header.textContent = targetUrl;
        Object.assign(header.style, {
            padding: '5px 6px', marginBottom: '6px', fontSize: '9px', color: 'rgba(255,255,255,0.5)',
            backgroundColor: 'rgba(20,20,20,0.5)', whiteSpace: 'nowrap',
            overflow: 'hidden', textOverflow: 'ellipsis',
            borderBottom: '1px solid #333'
        });
        menu.appendChild(header);

        const currentUrl = window.location.href;

        // Open a URL in a background tab when the userscript manager supports it.
        // The plain-anchor fallback is best-effort; the browser may choose the tab focus.
        function openInBackground(url) {
            if (!url) return;
            let parsed;
            try {
                parsed = new URL(url, window.location.href);
                if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                    showNotice('Only web links can open in a tab');
                    return;
                }
            } catch (error) {
                showNotice('Invalid link');
                return;
            }

            try {
                if (typeof GM_openInTab === 'function') {
                    GM_openInTab(parsed.href, true); // true = open in background
                    return;
                }
                if (typeof GM !== 'undefined' && GM && typeof GM.openInTab === 'function') {
                    GM.openInTab(parsed.href, { active: false, insert: true });
                    return;
                }
            } catch (error) {
                // Continue to the browser fallback below.
            }

            const anchor = document.createElement('a');
            anchor.href = parsed.href;
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
            anchor.style.display = 'none';
            (document.body || document.documentElement).appendChild(anchor);
            anchor.click();
            anchor.remove();
        }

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
            { number: '4', emoji: '🗂️', action: () => { openInBackground(targetUrl); } },
            { number: '5', emoji: '🪢', action: () => { shareToApp('com.discord', currentUrl, 'Discord'); } },
            { number: '6', emoji: '📞', action: () => { shareToApp('com.google.android.apps.googlevoice', currentUrl, 'Google Voice'); } },
            { number: '7', emoji: '📨', action: () => { shareToApp('com.facebook.orca', currentUrl, 'Messenger'); } },
            { number: '8', emoji: '🌐', action: () => { openInChrome(targetUrl); } },
            { number: '9', emoji: '🌍', action: () => { openInChrome(currentUrl); } }
        ];

        // Compact layout: 0 is centered at the top; scroll down for 1–9.
        const keypad = document.createElement('div');
        Object.assign(keypad.style, {
            display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '5px', justifyItems: 'center'
        });

        const keypadOrder = ['0', null, null, '1', '2', '3', '4', '5', '6', '7', '8', '9'];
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
            // Build button contents with DOM nodes; never parse HTML strings.
            const numberLabel = document.createElement('span');
            numberLabel.textContent = number;
            Object.assign(numberLabel.style, { fontSize: '9px', opacity: '.5', lineHeight: '1' });
            const iconLabel = document.createElement('span');
            iconLabel.textContent = option.emoji;
            Object.assign(iconLabel.style, { fontSize: '21px', lineHeight: '1.1' });
            button.appendChild(numberLabel);
            button.appendChild(iconLabel);
            Object.assign(button.style, {
                width: '48px', height: '48px', border: '1px solid rgba(180,180,180,0.5)',
                borderRadius: '50%', background: 'rgba(55,55,55,0.5)', color: 'rgba(255,255,255,0.95)',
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

        const linkTitle = (link.innerText || link.textContent || '').trim() || link.getAttribute('title') || '';
        showCustomMenu(link.href, linkTitle, event.clientX, event.clientY);
    }, true);

    window.addEventListener('scroll', removeMenu, { passive: true, capture: true });
})();
