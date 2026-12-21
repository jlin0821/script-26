// ==UserScript==
// @name         Clint Browser Diagnostic
// @namespace    local.clint.diagnostic
// @version      1.0.0
// @description  Passive diagnostic for userscript injection, link events, long-press, contextmenu, and video state.
// @match        *://*/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

{
  'use strict';

  const PANEL_ID = 'clint-diagnostic-panel-v1';
  const LOG_LIMIT = 150;
  const records = [];
  let panel;
  let output;
  let holdTimer = null;

  function addRecord(message, details) {
    const stamp = new Date().toLocaleTimeString();
    const extra = details ? ' ' + JSON.stringify(details) : '';
    records.push(`[${stamp}] ${message}${extra}`);
    if (records.length > LOG_LIMIT) records.shift();
    renderLog();
  }

  function renderLog() {
    if (!output) return;
    output.textContent = records.join('\n');
    output.scrollTop = output.scrollHeight;
  }

  function describeTarget(target) {
    const element = target && target.nodeType === 1 ? target : target?.parentElement;
    const link = element?.closest?.('a[href]');
    return {
      tag: element?.tagName || 'unknown',
      link: link?.href || null,
      text: (element?.innerText || element?.textContent || '').trim().slice(0, 70) || null
    };
  }

  function videoSnapshot() {
    return Array.from(document.querySelectorAll('video')).map((video, index) => ({
      index,
      paused: video.paused,
      ended: video.ended,
      muted: video.muted,
      volume: video.volume,
      currentTime: Math.round((video.currentTime || 0) * 10) / 10,
      readyState: video.readyState,
      hasAudioTrackInfo: !!video.audioTracks,
      audioTrackCount: video.audioTracks ? video.audioTracks.length : 'not exposed'
    }));
  }

  function makeButton(label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    Object.assign(button.style, {
      background: '#30363d', color: '#fff', border: '1px solid #66717d',
      borderRadius: '5px', padding: '6px 8px', font: '12px sans-serif'
    });
    button.addEventListener('click', action);
    return button;
  }

  function createPanel() {
    if (document.getElementById(PANEL_ID)) return;
    const host = document.body || document.documentElement;
    if (!host) return;

    panel = document.createElement('section');
    panel.id = PANEL_ID;
    Object.assign(panel.style, {
      position: 'fixed', top: '12px', right: '12px', width: 'min(360px, calc(100vw - 24px))',
      maxHeight: '72vh', zIndex: '2147483647', display: 'flex', flexDirection: 'column',
      gap: '7px', padding: '10px', boxSizing: 'border-box', background: '#15191f',
      color: '#f3f4f6', border: '2px solid #16a085', borderRadius: '9px',
      boxShadow: '0 4px 18px rgba(0,0,0,.55)', font: '13px sans-serif'
    });

    const heading = document.createElement('div');
    heading.textContent = 'CLINT DIAGNOSTIC 1.0';
    heading.style.cssText = 'font-weight:bold;font-size:14px;';

    const status = document.createElement('div');
    status.textContent = `Script running · ${location.hostname}`;
    status.style.cssText = 'color:#80e0bd;overflow-wrap:anywhere;';

    const controls = document.createElement('div');
    controls.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';

    output = document.createElement('pre');
    output.style.cssText = 'margin:0;padding:7px;background:#090c10;color:#d9e2ec;white-space:pre-wrap;overflow:auto;max-height:42vh;font:11px/1.4 monospace;';

    controls.append(
      makeButton('Copy report', async () => {
        const report = makeReport();
        try {
          await navigator.clipboard.writeText(report);
          addRecord('Report copied to clipboard');
        } catch (error) {
          addRecord('Clipboard API unavailable; opening copy box', { error: String(error) });
          window.prompt('Copy diagnostic report:', report);
        }
      }),
      makeButton('Video snapshot', () => addRecord('VIDEO SNAPSHOT', videoSnapshot())),
      makeButton('Clear', () => { records.length = 0; addRecord('Log cleared'); }),
      makeButton('Close', () => panel.remove())
    );

    panel.append(heading, status, controls, output);
    host.appendChild(panel);
    addRecord('PANEL CREATED', { url: location.href, readyState: document.readyState });
    addRecord('INITIAL VIDEO SNAPSHOT', videoSnapshot());
  }

  function makeReport() {
    return [
      'CLINT BROWSER DIAGNOSTIC 1.0',
      `URL: ${location.href}`,
      `User agent: ${navigator.userAgent}`,
      `Touch points: ${navigator.maxTouchPoints}`,
      `Timestamp: ${new Date().toISOString()}`,
      '--- EVENT LOG ---',
      ...records,
      '--- CURRENT VIDEOS ---',
      JSON.stringify(videoSnapshot(), null, 2)
    ].join('\n');
  }

  // Passive listeners only: this script never prevents or stops page events.
  for (const eventName of ['click', 'contextmenu', 'pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend']) {
    document.addEventListener(eventName, event => {
      addRecord(`${eventName.toUpperCase()} capture`, {
        target: describeTarget(event.target),
        pointerType: event.pointerType || undefined,
        defaultPreventedAtCapture: event.defaultPrevented
      });
    }, true);
  }

  document.addEventListener('click', event => {
    // A zero-delay check observes whether another handler later prevented the click.
    setTimeout(() => addRecord('CLICK after handlers', {
      defaultPrevented: event.defaultPrevented,
      target: describeTarget(event.target)
    }), 0);
  }, false);

  document.addEventListener('pointerdown', event => {
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => addRecord('LONG PRESS threshold reached (650ms)', {
      target: describeTarget(event.target), pointerType: event.pointerType
    }), 650);
  }, true);

  for (const eventName of ['pointerup', 'pointercancel']) {
    document.addEventListener(eventName, () => clearTimeout(holdTimer), true);
  }

  document.addEventListener('play', event => {
    if (event.target instanceof HTMLMediaElement) {
      addRecord('MEDIA PLAY', { tag: event.target.tagName, muted: event.target.muted, volume: event.target.volume });
    }
  }, true);
  document.addEventListener('pause', event => {
    if (event.target instanceof HTMLMediaElement) addRecord('MEDIA PAUSE', { tag: event.target.tagName });
  }, true);

  createPanel();
  if (!panel) {
    const observer = new MutationObserver(() => {
      createPanel();
      if (panel) observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  addRecord('EVENT LISTENERS INSTALLED');
}
