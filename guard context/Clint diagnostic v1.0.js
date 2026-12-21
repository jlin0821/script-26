```js
(() => {
  // Clint Browser Diagnostic v1
  const old = document.getElementById('clint-diagnostic');
  if (old) old.remove();

  const panel = document.createElement('div');
  panel.id = 'clint-diagnostic';

  Object.assign(panel.style, {
    position: 'fixed',
    top: '10px',
    left: '10px',
    width: 'min(340px, 90vw)',
    maxHeight: '65vh',
    overflow: 'auto',
    zIndex: '2147483647',
    background: '#171717',
    color: '#fff',
    padding: '12px',
    border: '2px solid #00cc88',
    borderRadius: '10px',
    font: '12px monospace',
    pointerEvents: 'auto'
  });

  panel.innerHTML = `
    <b>CLINT DIAGNOSTIC v1</b>
    <button id="clint-copy">COPY REPORT</button>
    <button id="clint-clear">CLEAR</button>
    <div id="clint-status"></div>
  `;

  document.documentElement.appendChild(panel);

  const status = panel.querySelector('#clint-status');
  const lines = [];

  function log(message) {
    const time = new Date().toLocaleTimeString();
    lines.push(`[${time}] ${message}`);
    status.innerHTML = lines.slice(-45)
      .map(x => {
        const d = document.createElement('div');
        d.textContent = x;
        return d;
      }).reduce((a, b) => {
        a.appendChild(b);
        return a;
      }, document.createDocumentFragment());

    status.scrollTop = status.scrollHeight;
  }

  function videoInfo() {
    const videos = [...document.querySelectorAll('video')];

    return videos.map((v, i) => ({
      index: i,
      paused: v.paused,
      muted: v.muted,
      volume: v.volume,
      readyState: v.readyState,
      audioTracks:
        v.audioTracks ? v.audioTracks.length : 'unsupported',
      currentTime: Math.round(v.currentTime * 10) / 10
    }));
  }

  function targetInfo(e) {
    const el = e.target;
    const link = el?.closest?.('a');

    return {
      tag: el?.tagName,
      link: link?.href || 'none',
      defaultPrevented: e.defaultPrevented
    };
  }

  log('Diagnostic injected successfully');
  log('URL: ' + location.href);
  log('User agent: ' + navigator.userAgent);
  log('Touch support: ' + navigator.maxTouchPoints);
  log('Videos found: ' + document.querySelectorAll('video').length);

  // Event diagnostics: capture and bubble
  ['click', 'contextmenu', 'pointerdown',
   'pointerup', 'touchstart', 'touchend'].forEach(type => {

    document.addEventListener(type, e => {
      log(type + ' CAPTURE: ' +
        JSON.stringify(targetInfo(e)));
    }, true);

    document.addEventListener(type, e => {
      log(type + ' BUBBLE: defaultPrevented=' +
        e.defaultPrevented);
    }, false);
  });

  let holdTimer;

  document.addEventListener('pointerdown', e => {
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      log('LONG PRESS: 600ms detected');
    }, 600);
  }, true);

  ['pointerup', 'pointercancel'].forEach(type => {
    document.addEventListener(type, () => {
      clearTimeout(holdTimer);
    }, true);
  });

  log('Video state: ' + JSON.stringify(videoInfo()));

  panel.querySelector('#clint-clear').onclick = () => {
    lines.length = 0;
    status.innerHTML = '';
    log('Report cleared');
  };

  panel.querySelector('#clint-copy').onclick = async () => {
    const report = lines.join('\n');
    try {
      await navigator.clipboard.writeText(report);
      log('Report copied');
    } catch (err) {
      log('Clipboard failed: ' + err.message);
      prompt('Copy diagnostic report:', report);
    }
  };
})();
```
