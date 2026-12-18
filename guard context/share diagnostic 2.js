
// ==UserScript==
// @name         Clint Native Bridge Deep Inspector
// @namespace    clint-share-inspector
// @version      1.2
// @match        *://*/*
// @run-at       document-idle
// @grant        unsafeWindow
// ==/UserScript==

(function () {
    'use strict';

    const w = typeof unsafeWindow !== 'undefined'
        ? unsafeWindow : window;

    const lines = [];
    const targets = [
        'android',
        'Android',
        'ClintClipboardBridge',
        'ClintUserScriptBridge',
        'ClintVideoBridge',
        'ClintMediaBridge',
        'ClintBackgroundPlaybackBridge',
        'BottomNavBridge',
        'BlobDownloadBridge'
    ];

    lines.push('=== CLINT DEEP BRIDGE REPORT ===');
    lines.push('URL: ' + location.href);
    lines.push('navigator.share: ' + typeof navigator.share);

    function inspect(name, obj) {
        if (!obj) {
            lines.push('\n' + name + ': NOT FOUND');
            return;
        }

        lines.push('\n=== ' + name + ' ===');

        let current = obj;
        let depth = 0;

        while (current && depth < 4) {
            let keys;

            try {
                keys = Object.getOwnPropertyNames(current);
            } catch (e) {
                lines.push('Inspection error: ' + e.message);
                break;
            }

            lines.push('-- Prototype level ' + depth + ' --');

            for (const key of keys) {
                try {
                    const d = Object.getOwnPropertyDescriptor(
                        current, key
                    );

                    if (!d) continue;

                    if ('value' in d) {
                        const value = d.value;

                        if (typeof value === 'function') {
                            let source = '';

                            try {
                                source = Function.prototype.toString
                                    .call(value).slice(0, 500);
                            } catch (e) {}

                            lines.push(
                                'METHOD: ' + key +
                                '\nSOURCE: ' + source
                            );
                        } else {
                            lines.push(
                                'PROPERTY: ' + key +
                                ' (' + typeof value + ')'
                            );
                        }
                    } else {
                        lines.push(
                            'ACCESSOR: ' + key +
                            ' [getter=' + !!d.get +
                            ', setter=' + !!d.set + ']'
                        );
                    }
                } catch (e) {
                    lines.push(key + ': ' + e.message);
                }
            }

            try {
                current = Object.getPrototypeOf(current);
            } catch (e) {
                break;
            }

            depth++;
        }
    }

    for (const name of targets) {
        try {
            const d = Object.getOwnPropertyDescriptor(w, name);

            if (d && 'value' in d) {
                inspect('window.' + name, d.value);
            } else {
                lines.push('\nwindow.' + name + ': NOT FOUND');
            }
        } catch (e) {
            lines.push(name + ': ' + e.message);
        }
    }

    lines.push('\n=== END REPORT ===');
    lines.push('No native methods were executed.');

    const panel = document.createElement('div');
    panel.style.cssText =
        'position:fixed;inset:8px;z-index:2147483647;' +
        'background:#171717;color:white;padding:12px;' +
        'display:flex;flex-direction:column;gap:8px;';

    const area = document.createElement('textarea');
    area.value = lines.join('\n');
    area.readOnly = true;
    area.style.cssText =
        'flex:1;width:100%;background:#080808;color:#baffba;' +
        'font:12px monospace;';

    const copy = document.createElement('button');
    copy.textContent = 'Copy report';
    copy.style.padding = '14px';

    copy.onclick = async function () {
        area.select();

        try {
            await navigator.clipboard.writeText(area.value);
            alert('Copied!');
        } catch (e) {
            document.execCommand('copy');
            alert('Copy attempted. Check clipboard.');
        }
    };

    const select = document.createElement('button');
    select.textContent = 'Select all';
    select.style.padding = '14px';
    select.onclick = () => {
        area.focus();
        area.select();
    };

    const close = document.createElement('button');
    close.textContent = 'Close';
    close.style.padding = '14px';
    close.onclick = () => panel.remove();

    panel.append(area, copy, select, close);
    document.documentElement.appendChild(panel);
})();
