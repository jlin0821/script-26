// ==UserScript==
// @name         Video Playing Link Guard & Context Menu
// @namespace    http://tampermonkey.net
// @version      1.5
// @description  Prevents accidental link clicks while a video is playing and provides separate actions for the clicked link and current page.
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

    // Uses Web Share API. Supported Android browsers normally open the
    // Android system share sheet. This is not a direct Clint-native API.
    function shareLink(url, title) {
        if (typeof navigator.share !== 'function') {
            showNotice('Native sharing is not supported by this browser');
            return;
        }

        try {
            // Call directly from the menu click handler to preserve user activation.
            const result = navigator.share({ title: title || document.title, url: url });
            if (result && typeof result.catch === 'function') {
                result.catch((error) => {
                    if (error && error.name === 'AbortError') return;
                    showNotice('Could not open the share sheet');
                });
            }
        } catch (error) {
            showNotice('Could not open the share sheet');
        }
    }

    function showCustomMenu(targetUrl, targetTitle, x, y) {
        removeMenu();

        const menu = document.createElement('div');
        menu.id = MENU_ID;

        const menuWidth = 250;
        const menuHeight = 360;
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
            fontSize: '14px', overflow: 'hidden', userSelect: 'none'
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
        const currentTitle = document.title;

        const options = [
            {
                label: 'Open in background',
                action: () => {
                    const anchor = document.createElement('a');
                    anchor.href = targetUrl;
                    anchor.target = '_blank';
                    anchor.rel = 'noopener';
                    anchor.dispatchEvent(new MouseEvent('click', {
                        bubbles: true, cancelable: true, ctrlKey: true, metaKey: true
                    }));
                    window.focus();
                }
            },
            { label: 'Open here', action: () => { window.location.href = targetUrl; } },
            { label: 'Copy', action: () => { copyText(targetUrl, 'Copied'); } },
            { label: 'Share', action: () => { shareLink(targetUrl, targetTitle); } },
            { label: 'Copy page', action: () => { copyText(currentUrl, 'Page copied'); } },
            { label: 'Share page', action: () => { shareLink(currentUrl, currentTitle); } },
            { label: 'Cancel', action: () => {} }
        ];

        options.forEach((option, index) => {
            const button = document.createElement('div');
            button.textContent = option.label;
            Object.assign(button.style, {
                padding: '12px 14px', minHeight: '44px', boxSizing: 'border-box',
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
