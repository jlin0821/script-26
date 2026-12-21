// ==UserScript==
// @name         Video Playing Link Guard & Context Menu
// @namespace    http://tampermonkey.net
// @version      2.0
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

        const menuWidth = 250;
        const menuHeight = 520;
        const posX = Math.min(x, window.innerWidth - menuWidth - 15);
        const posY = Math.min(y, window.innerHeight - menuHeight - 15);

        Object.assign(menu.style, {
            position: 'fixed',
            left: Math.max(10, posX) + 'px',
            top: Math.max(10, posY) + 'px',
            width: menuWidth + 'px', backgroundColor: '#1e1e1e',
            color: '#fff', border: '1px solid #444', borderRadius: '10px',
            boxShadow: '0 6px 18px rgba(0,0,0,0.6)',
            zIndex: '2147483647', fontFamily: 'sans-serif',
            fontSize: '14px', overflowY: 'auto', overflowX: 'hidden', maxHeight: 'calc(100vh - 20px)', userSelect: 'none'
        });

        const header = document.createElement('div');
        header.textContent = targetUrl;
        Object.assign(header.style, {
            padding: '8px 12px', fontSize: '11px', color: '#aaa',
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
            { label: '0  📄  Copy page', action: () => { shareToAndroid(currentUrl); } },
            { label: '1  📸  Instagram page', action: () => { shareToApp('com.instagram.android', currentUrl, 'Instagram'); } },
            { label: '2  🔙  Back', action: () => { window.history.back(); } },
            { label: '3  ⤵️  Here', action: () => { window.location.href = targetUrl; } },
            { label: '4  ©️  Copy', action: () => { copyText(targetUrl, 'Copied'); } },
            { label: '5  🪢  Discord page', action: () => { shareToApp('com.discord', currentUrl, 'Discord'); } },
            { label: '6  📞  Voice page', action: () => { shareToApp('com.google.android.apps.googlevoice', currentUrl, 'Google Voice'); } },
            { label: '7  📨  FB Messenger page', action: () => { shareToApp('com.facebook.orca', currentUrl, 'Messenger'); } },
            { label: '8  🌐  Chrome', action: () => { openInChrome(targetUrl); } },
            { label: '9  🌍  Chrome page', action: () => { openInChrome(currentUrl); } }
        ];

        options.forEach((option, index) => {
            const button = document.createElement('div');
            button.textContent = option.label;
            Object.assign(button.style, {
                padding: '13px 14px', minHeight: '48px', boxSizing: 'border-box',
                display: 'flex', alignItems: 'center', cursor: 'pointer',
                borderBottom: index < options.length - 1 ? '1px solid #2c2c2c' : 'none',
                color: option.label === 'Cancel' ? '#ff6b6b' : '#fff',
                touchAction: 'manipulation'
            });
            button.addEventListener('click', (event) => {
                event.stopPropagation();
                option.action();
                removeMenu();
            });
            menu.appendChild(button);
        });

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
