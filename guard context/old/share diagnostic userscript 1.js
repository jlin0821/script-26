
// ==UserScript==
// @name         Clint Share Bridge Inspector
// @namespace    clint-share-inspector
// @version      1.1
// @description  Inspect possible native sharing interfaces and display results.
// @match        *://*/*
// @run-at       document-idle
// @grant        unsafeWindow
// ==/UserScript==

(function () {
    'use strict';

    const page = typeof unsafeWindow !== 'undefined'
        ? unsafeWindow
        : window;

    const keywords =
        /share|send|intent|android|bridge|native|clint|browser|external/i;

    const report = [];
    const seen = new WeakSet();

    function add(value) {
        report.push(String(value));
    }

    add('=== CLINT SHARE BRIDGE INSPECTION ===');
    add('Page: ' + location.href);
    add('User agent: ' + navigator.userAgent);
    add('');

    // Compare page globals with a clean iframe.
    let baseline = new Set();

    try {
        const iframe = document.createElement('iframe');
        iframe.style.display = 'none';
        document.documentElement.appendChild(iframe);
        baseline = new Set(
            Object.getOwnPropertyNames(iframe.contentWindow)
        );
        iframe.remove();
    } catch (e) {
        add('Iframe baseline error: ' + e.message);
    }

    const globals = Object.getOwnPropertyNames(page);
    const customGlobals = globals.filter(k => !baseline.has(k));

    add('=== CUSTOM GLOBAL NAMES ===');
    add(customGlobals.join('\n') || 'None detected');
    add('');

    function inspect(name, obj, depth = 0) {
        if (!obj || (typeof obj !== 'object' &&
                     typeof obj !== 'function')) return;

        if (seen.has(obj) || depth > 2) return;
        seen.add(obj);

        let descriptors;

        try {
            descriptors = Object.getOwnPropertyDescriptors(obj);
        } catch (e) {
            add('Cannot inspect ' + name + ': ' + e.message);
            return;
        }

        for (const key of Object.keys(descriptors)) {
            const d = descriptors[key];
            const fullName = name + '.' + key;

            // Avoid invoking getters.
            if (!('value' in d)) {
                if (keywords.test(key)) {
                    add('GETTER: ' + fullName);
                }
                continue;
            }

            const value = d.value;

            if (typeof value === 'function') {
                if (keywords.test(fullName)) {
                    let source = '';
                    try {
                        source = Function.prototype.toString
                            .call(value).slice(0, 700);
                    } catch (e) {}

                    add(
                        '\nMETHOD: ' + fullName +
                        '\nSOURCE: ' + source
                    );
                }
            } else if (
                value &&
                (typeof value === 'object' ||
                 typeof value === 'function') &&
                depth < 2
            ) {
                if (keywords.test(fullName)) {
                    add('\nOBJECT: ' + fullName);
                }
                inspect(fullName, value, depth + 1);
            }
        }
    }

    add('=== POSSIBLE NATIVE SHARE METHODS ===');

    // Inspect custom globals.
    for (const key of customGlobals) {
        try {
            const d = Object.getOwnPropertyDescriptor(page, key);
            if (d && 'value' in d) {
                inspect('window.' + key, d.value);
            }
        } catch (e) {}
    }

    // Inspect relevant standard browser objects.
    inspect('window', page);
    inspect('navigator', page.navigator);

    // Inspect common bridge names.
    for (const key of [
        'Android', 'android', 'Clint', 'clint',
        'Browser', 'browser', 'Native', 'native',
        'JSBridge', 'bridge', 'WebView'
    ]) {
        try {
            const d = Object.getOwnPropertyDescriptor(page, key);
            if (d && 'value' in d) {
                inspect('window.' + key, d.value);
            }
        } catch (e) {}
    }

    add('\n=== END REPORT ===');
    add('Inspection only. No unknown methods were executed.');

    const output = report.join('\n');

    // Build a visible panel.
    const panel = document.createElement('div');
    panel.style.cssText = `
        position:fixed;
        inset:10px;
        z-index:2147483647;
        background:#171717;
        color:white;
        border:2px solid #777;
        border-radius:10px;
        padding:12px;
        display:flex;
        flex-direction:column;
        gap:10px;
        font:14px sans-serif;
    `;

    const heading = document.createElement('div');
    heading.textContent = 'Clint Share Bridge Report';
    heading.style.cssText = 'font-weight:bold;font-size:17px;';

    const textarea = document.createElement('textarea');
    textarea.value = output;
    textarea.readOnly = true;
    textarea.style.cssText = `
        flex:1;
        width:100%;
        min-height:0;
        box-sizing:border-box;
        resize:none;
        background:#090909;
        color:#baffba;
        border:1px solid #666;
        padding:10px;
        font:12px monospace;
        white-space:pre;
    `;

    const buttons = document.createElement('div');
    buttons.style.cssText =
        'display:flex;gap:8px;flex-wrap:wrap;';

    function makeButton(label, action) {
        const button = document.createElement('button');
        button.textContent = label;
        button.style.cssText = `
            padding:12px 16px;
            border:1px solid #888;
            border-radius:6px;
            background:#333;
            color:white;
            font-size:14px;
        `;
        button.addEventListener('click', action);
        buttons.appendChild(button);
    }

    makeButton('Copy report', async () => {
        textarea.focus();
        textarea.select();

        try {
            await navigator.clipboard.writeText(textarea.value);
            alert('Report copied!');
        } catch (e) {
            try {
                document.execCommand('copy');
                alert('Copy attempted. Paste to check.');
            } catch (err) {
                alert('Copy unavailable. Use Select all instead.');
            }
        }
    });

    makeButton('Select all', () => {
        textarea.focus();
        textarea.select();
    });

    makeButton('Close', () => panel.remove());

    panel.append(heading, textarea, buttons);
    (document.body || document.documentElement).appendChild(panel);

    textarea.focus();
})();
