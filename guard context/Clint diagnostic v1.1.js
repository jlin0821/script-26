// ==UserScript==
// @name         Clint Browser Diagnostic v1.1 (Combined)
// @namespace    local.clint.diagnostic
// @version      1.1.0
// @description  Passive diagnostics for click/touch events, video state, DOM menu creation, visibility, stacking and viewport position.
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const PANEL_ID = 'clint-diagnostic-v11';
  if (window.__clintDiagnosticV11) return;
  window.__clintDiagnosticV11 = true;

  const startedAt = Date.now();
  const lines = [];
  let panel, output, observer, lastClickAt = 0;
  let mutationCount = 0;
  const addedSinceClick = [];
  const MAX_LINES = 500;

  const stamp = () => new Date().toLocaleTimeString();
  const safe = (fn, fallback = 'unavailable') => {
    try { return fn(); } catch (e) { return fallback + ': ' + e.message; }
  };
  const clip = (s, n = 180) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

  function log(label, data) {
    const suffix = data === undefined ? '' : ' ' + safe(() => JSON.stringify(data));
    lines.push(`[${stamp()}] ${label}${suffix}`);
    if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
    render();
  }

  function render() {
    if (!output) return;
    output.textContent = lines.slice(-100).join('\n');
    output.scrollTop = output.scrollHeight;
  }

  function videoSnapshot() {
    return Array.from(document.querySelectorAll('video')).map((v, i) => ({
      index: i,
      paused: v.paused,
      ended: v.ended,
      muted: v.muted,
      volume: v.volume,
      currentTime: Math.round((v.currentTime || 0) * 10) / 10,
      readyState: v.readyState,
      networkState: v.networkState,
      hasAudioTrackInfo: !!v.audioTracks,
      audioTrackCount: v.audioTracks ? v.audioTracks.length : 'not exposed',
      rect: rectInfo(v.getBoundingClientRect())
    }));
  }

  function rectInfo(r) {
    return {
      x: Math.round(r.x), y: Math.round(r.y),
      width: Math.round(r.width), height: Math.round(r.height),
      right: Math.round(r.right), bottom: Math.round(r.bottom),
      inViewport: r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight
    };
  }

  function describeTarget(target) {
    const el = target && (target.nodeType === 1 ? target : target.parentElement);
    if (!el) return null;
    const a = el.closest && el.closest('a[href]');
    return {
      tag: el.tagName,
      id: el.id || '',
      class: clip(typeof el.className === 'string' ? el.className : ''),
      text: clip(el.innerText || el.textContent, 100),
      link: a ? a.href : null
    };
  }

  function styleInfo(el) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName,
      id: el.id || '',
      class: clip(typeof el.className === 'string' ? el.className : ''),
      role: el.getAttribute('role'),
      ariaLabel: el.getAttribute('aria-label'),
      text: clip(el.innerText || el.textContent, 100),
      display: cs.display,
      visibility: cs.visibility,
      opacity: cs.opacity,
      position: cs.position,
      zIndex: cs.zIndex,
      pointerEvents: cs.pointerEvents,
      overflow: cs.overflow,
      rect: rectInfo(r)
    };
  }

  function isMenuCandidate(el) {
    if (!el || el.nodeType !== 1 || el.id === PANEL_ID || panel?.contains(el)) return false;
    const s = [el.id, el.className, el.getAttribute('role'), el.getAttribute('aria-label')]
      .map(x => typeof x === 'string' ? x : '').join(' ').toLowerCase();
    return /menu|context|popup|popover|dialog|dropdown|sheet|action/.test(s) ||
      (el.getAttribute('role') && /menu|dialog|listbox/.test(el.getAttribute('role')));
  }

  function inspectCandidates(reason) {
    const all = Array.from(document.querySelectorAll('body *'))
      .filter(isMenuCandidate)
      .slice(-35)
      .map(styleInfo);
    log('MENU CANDIDATE SNAPSHOT: ' + reason, all);
  }

  function inspectClickAftermath(clickId) {
    [0, 60, 250, 700].forEach(delay => setTimeout(() => {
      log(`CLICK ${clickId} DOM AFTERMATH +${delay}ms`, {
        url: location.href,
        viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY },
        bodyChildCount: document.body ? document.body.children.length : null,
        recentAdded: addedSinceClick.slice(-20),
        candidates: Array.from(document.querySelectorAll('body *')).filter(isMenuCandidate).slice(-15).map(styleInfo)
      });
    }, delay));
  }

  function installEventLogging() {
    const types = ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'click', 'contextmenu'];
    types.forEach(type => {
      document.addEventListener(type, e => {
        const info = {
          target: describeTarget(e.target),
          pointerType: e.pointerType || undefined,
          button: e.button,
          buttons: e.buttons,
          defaultPrevented: e.defaultPrevented,
          trusted: e.isTrusted
        };
        log(type.toUpperCase() + ' CAPTURE', info);
        if (type === 'click') {
          const id = ++lastClickAt;
          addedSinceClick.length = 0;
          inspectCandidates('immediately at click');
          inspectClickAftermath(id);
        }
      }, { capture: true, passive: true });

      document.addEventListener(type, e => {
        log(type.toUpperCase() + ' BUBBLE', {
          target: describeTarget(e.target),
          defaultPrevented: e.defaultPrevented,
          cancelable: e.cancelable
        });
      }, { capture: false, passive: true });
    });

    let holdTimer;
    document.addEventListener('pointerdown', e => {
      clearTimeout(holdTimer);
      const target = describeTarget(e.target);
      holdTimer = setTimeout(() => log('LONG PRESS TIMER (650ms)', { target }), 650);
    }, { capture: true, passive: true });
    ['pointerup', 'pointercancel'].forEach(type => document.addEventListener(type, () => clearTimeout(holdTimer), true));
  }

  function installMediaLogging() {
    ['play', 'playing', 'pause', 'ended', 'volumechange', 'loadedmetadata', 'canplay'].forEach(type => {
      document.addEventListener(type, e => {
        if (e.target && e.target.tagName === 'VIDEO') {
          const v = e.target;
          log('MEDIA ' + type.toUpperCase(), {
            paused: v.paused, muted: v.muted, volume: v.volume,
            currentTime: Math.round(v.currentTime * 10) / 10,
            readyState: v.readyState,
            hasAudioTrackInfo: !!v.audioTracks,
            audioTrackCount: v.audioTracks ? v.audioTracks.length : 'not exposed'
          });
        }
      }, true);
    });
  }

  function installMutationLogging() {
    const start = () => {
      if (!document.documentElement || observer) return;
      observer = new MutationObserver(records => {
        records.forEach(record => {
          record.addedNodes.forEach(node => {
            if (node.nodeType !== 1 || node.id === PANEL_ID || panel?.contains(node)) return;
            mutationCount++;
            const entry = {
              tag: node.tagName,
              id: node.id || '',
              class: clip(typeof node.className === 'string' ? node.className : ''),
              role: node.getAttribute('role'),
              text: clip(node.innerText || node.textContent, 90)
            };
            if (Date.now() - startedAt < 15000 || Date.now() - (lastClickAt ? lastClickAt : startedAt) < 1800) {
              addedSinceClick.push(entry);
              if (addedSinceClick.length > 60) addedSinceClick.shift();
              if (isMenuCandidate(node)) log('POSSIBLE MENU ELEMENT ADDED', { ...entry, style: styleInfo(node) });
            }
          });
          if (record.type === 'attributes' && record.target && record.target.nodeType === 1 && isMenuCandidate(record.target)) {
            log('MENU CANDIDATE ATTRIBUTE CHANGED', { attribute: record.attributeName, element: styleInfo(record.target) });
          }
        });
      });
      observer.observe(document.documentElement, {
        subtree: true, childList: true, attributes: true,
        attributeFilter: ['style', 'class', 'hidden', 'aria-hidden', 'aria-expanded']
      });
      log('DOM MUTATION OBSERVER INSTALLED');
    };
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  }

  function createPanel() {
    if (!document.documentElement || document.getElementById(PANEL_ID)) return;
    panel = document.createElement('section');
    panel.id = PANEL_ID;
    Object.assign(panel.style, {
      position: 'fixed', top: '8px', left: '8px', width: 'min(360px, calc(100vw - 16px))',
      maxHeight: '58vh', zIndex: '2147483647', background: '#15191f', color: '#f5f7fa',
      border: '2px solid #00c98b', borderRadius: '9px', padding: '9px',
      boxSizing: 'border-box', font: '12px/1.35 monospace', boxShadow: '0 3px 18px #0009'
    });
    const header = document.createElement('div');
    header.textContent = 'CLINT DIAGNOSTIC 1.1 — COMBINED';
    header.style.cssText = 'font-weight:bold;margin-bottom:7px';
    const buttons = document.createElement('div');
    buttons.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:7px';
    const copy = document.createElement('button'); copy.textContent = 'Copy full report';
    const snapshot = document.createElement('button'); snapshot.textContent = 'Snapshot now';
    const clear = document.createElement('button'); clear.textContent = 'Clear log';
    [copy, snapshot, clear].forEach(b => {
      b.style.cssText = 'padding:6px 8px;border:0;border-radius:5px;background:#e7edf3;color:#111;font:12px sans-serif';
      buttons.appendChild(b);
    });
    output = document.createElement('pre');
    output.style.cssText = 'white-space:pre-wrap;overflow:auto;max-height:43vh;margin:0;font:11px/1.35 monospace;overflow-wrap:anywhere';
    panel.append(header, buttons, output);
    document.documentElement.appendChild(panel);

    copy.addEventListener('click', async () => {
      const report = buildReport();
      try { await navigator.clipboard.writeText(report); log('FULL REPORT COPIED'); }
      catch (e) { log('CLIPBOARD FAILED; opening manual copy prompt', { error: e.message }); window.prompt('Copy full diagnostic report:', report); }
    });
    snapshot.addEventListener('click', () => takeSnapshot('manual button'));
    clear.addEventListener('click', () => { lines.length = 0; log('LOG CLEARED'); });
    log('PANEL CREATED', { url: location.href, readyState: document.readyState });
  }

  function takeSnapshot(reason) {
    log('FULL SNAPSHOT: ' + reason, {
      url: location.href,
      readyState: document.readyState,
      userAgent: navigator.userAgent,
      touchPoints: navigator.maxTouchPoints,
      viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY },
      videos: videoSnapshot(),
      menuCandidates: document.body ? Array.from(document.querySelectorAll('body *')).filter(isMenuCandidate).slice(-30).map(styleInfo) : [],
      mutationCount
    });
    inspectCandidates(reason);
  }

  function buildReport() {
    return [
      'CLINT BROWSER DIAGNOSTIC 1.1 (COMBINED)',
      'URL: ' + location.href,
      'User agent: ' + navigator.userAgent,
      'Touch points: ' + navigator.maxTouchPoints,
      'Timestamp: ' + new Date().toISOString(),
      '--- CURRENT SNAPSHOT ---',
      JSON.stringify({ viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY }, videos: videoSnapshot(), mutationCount }, null, 2),
      '--- EVENT / DOM LOG ---',
      ...lines
    ].join('\n');
  }

  function boot() {
    createPanel();
    installEventLogging();
    installMediaLogging();
    installMutationLogging();
    log('EVENT LISTENERS INSTALLED (passive; does not cancel events)');
    takeSnapshot('initial');
  }

  if (document.documentElement) boot();
  else {
    const timer = setInterval(() => {
      if (document.documentElement) { clearInterval(timer); boot(); }
    }, 25);
    setTimeout(() => clearInterval(timer), 10000);
  }
})();
