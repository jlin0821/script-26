
// ==UserScript==
// @name         Clint Browser Link Guard Diagnostic
// @namespace    clint-diagnostic
// @version      1.0
// @description  Diagnose userscript injection, video detection and link events.
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const START = Date.now();
    const report = [];
    const MAX_LOGS = 150;

    function log(category, details) {
        const entry = {
            time: new Date().toISOString(),
            elapsed: Date.now() - START + 'ms',
            category,
            details
        };

        report.push(entry);
        if (report.length > MAX_LOGS) report.shift();

        console.log('[Clint Diagnostic]', entry);
        updatePanel();
    }

    function getLink(target) {
        if (!(target instanceof Element)) return null;
        return target.closest('a[href]');
    }

    function videoReport() {
        const videos = [...document.querySelectorAll('video')];

        return videos.map((v, i) => ({
            index: i,
            paused: v.paused,
            ended: v.ended,
            readyState: v.readyState,
            currentTime: v.currentTime,
            muted: v.muted,
            volume: v.volume,
            mozHasAudio: v.mozHasAudio,
            audioTracksAvailable: !!v.audioTracks,
            audioTrackCount: v.audioTracks
                ? v.audioTracks.length : 'unsupported',
            webkitAudioDecodedByteCount:
                v.webkitAudioDecodedByteCount ?? 'unsupported',
            matchesV17Detection:
                !v.muted &&
                v.volume !== 0 &&
                !(typeof v.mozHasAudio === 'boolean' &&
                  !v.mozHasAudio) &&
                !(v.audioTracks &&
                  v.audioTracks.length === 0) &&
                !v.paused &&
                !v.ended &&
                v.readyState > 2
        }));
    }

    function updatePanel() {
        const status = document.getElementById(
            'clint-diagnostic-status'
        );

        if (status) {
            status.textContent =
                'Events recorded: ' + report.length +
                ' | Last: ' +
                (report.length
                    ? report[report.length - 1].category
                    : 'None');
        }
    }

    function createPanel() {
        if (document.getElementById('clint-diagnostic-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'clint-diagnostic-panel';

        Object.assign(panel.style, {
            position: 'fixed',
            bottom: '10px',
            left: '10px',
            width: 'min(340px, calc(100vw - 20px))',
            background: '#202020',
            color: '#fff',
            border: '2px solid #777',
            borderRadius: '10px',
            padding: '12px',
            zIndex: '2147483647',
            font: '13px sans-serif',
            boxSizing: 'border-box'
        });

        panel.innerHTML = `
            <div style="font-weight:bold;margin-bottom:8px">
                Clint Diagnostic v1.0
            </div>

            <div id="clint-diagnostic-status"
                 style="font-size:11px;margin-bottom:10px">
                Waiting for tests...
            </div>

            <button id="clint-test-video">Test video</button>
            <button id="clint-copy-report">Copy report</button>
            <button id="clint-clear-report">Clear</button>
            <button id="clint-close-panel">Close</button>

            <div style="font-size:10px;margin-top:8px;color:#aaa">
                Diagnostic only. Does not block navigation.
            </div>
        `;

        document.body.appendChild(panel);

        panel.querySelector('#clint-test-video')
            .addEventListener('click', () => {
                log('VIDEO TEST', {
                    count: document.querySelectorAll('video').length,
                    videos: videoReport()
                });
            });

        panel.querySelector('#clint-copy-report')
            .addEventListener('click', async () => {
                const output = JSON.stringify({
                    url: location.href,
                    userAgent: navigator.userAgent,
                    documentReadyState: document.readyState,
                    userscriptStarted: true,
                    report
                }, null, 2);

                try {
                    if (navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(output);
                    } else {
                        throw new Error('Clipboard unavailable');
                    }
                    alert('Diagnostic report copied.');
                } catch (e) {
                    const area = document.createElement('textarea');
                    area.value = output;
                    Object.assign(area.style, {
                        position: 'fixed',
                        top: '5px',
                        left: '5px',
                        width: '90%',
                        height: '70%',
                        zIndex: '2147483647'
                    });
                    document.body.appendChild(area);
                    area.select();

                    const button = document.createElement('button');
                    button.textContent = 'Select report and copy';
                    button.style.cssText =
                        'position:fixed;top:75%;left:10px;z-index:2147483647';
                    document.body.appendChild(button);

                    button.onclick = () => {
                        area.select();
                        document.execCommand('copy');
                    };
                }
            });

        panel.querySelector('#clint-clear-report')
            .addEventListener('click', () => {
                report.length = 0;
                log('REPORT CLEARED', 'New diagnostic session');
            });

        panel.querySelector('#clint-close-panel')
            .addEventListener('click', () => panel.remove());

        log('PANEL CREATED', 'Diagnostic interface available');
    }

    // Capture phase: observes events before most page handlers.
    document.addEventListener('click', event => {
        if (getLink(event.target)?.closest(
            '#clint-diagnostic-panel'
        )) return;

        const link = getLink(event.target);

        log('CLICK CAPTURE', {
            target: event.target?.tagName,
            linkFound: !!link,
            href: link?.href || null,
            defaultPrevented: event.defaultPrevented,
            isTrusted: event.isTrusted,
            x: event.clientX,
            y: event.clientY
        });
    }, true);

    // Bubble phase: may not run if another handler stops propagation.
    document.addEventListener('click', event => {
        if (event.target?.closest?.('#clint-diagnostic-panel')) return;

        log('CLICK BUBBLE', {
            target: event.target?.tagName,
            defaultPrevented: event.defaultPrevented
        });
    }, false);

    document.addEventListener('contextmenu', event => {
        log('CONTEXTMENU', {
            target: event.target?.tagName,
            linkFound: !!getLink(event.target),
            href: getLink(event.target)?.href || null,
            defaultPrevented: event.defaultPrevented
        });
    }, true);

    document.addEventListener('pointerdown', event => {
        log('POINTER DOWN', {
            pointerType: event.pointerType,
            target: event.target?.tagName,
            linkFound: !!getLink(event.target)
        });
    }, true);

    document.addEventListener('pointerup', event => {
        log('POINTER UP', {
            pointerType: event.pointerType,
            target: event.target?.tagName,
            linkFound: !!getLink(event.target)
        });
    }, true);

    document.addEventListener('DOMContentLoaded', () => {
        log('DOM READY', {
            bodyExists: !!document.body,
            videoCount: document.querySelectorAll('video').length
        });
        createPanel();
    });

    log('SCRIPT STARTED', {
        url: location.href,
        readyState: document.readyState,
        userAgent: navigator.userAgent,
        bodyExists: !!document.body
    });

    if (document.body) createPanel();

    window.addEventListener('load', () => {
        log('WINDOW LOAD', {
            videoCount: document.querySelectorAll('video').length
        });
    });

})();
