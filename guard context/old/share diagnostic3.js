
// ==UserScript==
// @name         Clint WebView Getter Probe
// @version      1.0
// @match        *://*/*
// @run-at       document-idle
// @grant        unsafeWindow
// ==/UserScript==

(function () {
    const w = typeof unsafeWindow !== 'undefined'
        ? unsafeWindow : window;

    const out = [];

    function inspect(name, obj) {
        out.push('\n=== ' + name + ' ===');

        if (obj == null) {
            out.push('NULL');
            return;
        }

        out.push('Type: ' + typeof obj);

        let current = obj;
        let depth = 0;

        while (current && depth < 4) {
            let keys;

            try {
                keys = Object.getOwnPropertyNames(current);
            } catch (e) {
                out.push('Error: ' + e.message);
                break;
            }

            out.push('\nPrototype level ' + depth);

            for (const key of keys) {
                try {
                    const d = Object.getOwnPropertyDescriptor(
                        current, key
                    );

                    if (!d) continue;

                    if ('value' in d) {
                        out.push(
                            key + ': ' + typeof d.value
                        );
                    } else {
                        out.push(key + ': accessor');
                    }
                } catch (e) {}
            }

            try {
                current = Object.getPrototypeOf(current);
            } catch (e) {
                break;
            }

            depth++;
        }
    }

    try {
        // This reads the native getter but does not call returned methods.
        const result = w.android.webview;
        inspect('android.webview result', result);
    } catch (e) {
        out.push('Getter error: ' + e.message);
    }

    const panel = document.createElement('div');
    panel.style.cssText =
        'position:fixed;inset:10px;z-index:2147483647;' +
        'background:#171717;color:white;padding:12px;' +
        'display:flex;flex-direction:column;gap:8px;';

    const area = document.createElement('textarea');
    area.value = out.join('\n');
    area.readOnly = true;
    area.style.cssText =
        'flex:1;width:100%;background:#080808;color:#baffba;';

    const copy = document.createElement('button');
    copy.textContent = 'Select all report';
    copy.onclick = () => {
        area.focus();
        area.select();
    };

    const close = document.createElement('button');
    close.textContent = 'Close';
    close.onclick = () => panel.remove();

    panel.append(area, copy, close);
    document.documentElement.appendChild(panel);
})();
