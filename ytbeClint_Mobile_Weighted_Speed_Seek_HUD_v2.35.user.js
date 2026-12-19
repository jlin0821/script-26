// ==UserScript==
// @name         a ytbeClint Mobile Weighted Speed & Seek HUD
// @namespace    http://tampermonkey.net
// @version      2.35
// @description  Mobile speed/seek HUD with capped stress display, codec readout, buffer estimates and color-coded decode history
// @match        *://*/*
// @grant        none
// ==/UserScript==

(function() {
'use strict';

// ============================================================
// SECTION 1: CONFIGURATION
// ============================================================

const MIN_SPEED = 0.1;
const MAX_SPEED = 16.0;
const STORAGE_KEY = 'vsc_speed:';

const MIN_STAMP_RATIO = 4.00;
const SKEW_SENSITIVITY = 1.8;
const PEAK_STAR_RATIO = 8.50;

// Display cap only. Actual stress remains uncapped.
const MAX_DISPLAY_STRESS = 4.00;

const MAX_RUNWAY_SEC = 120;
const RUNWAY_WIDTH_PX = 180;

const BAR_STOPS = [
    [0.00, 0.10],
    [0.09, 0.25],
    [0.17, 0.50],
    [0.24, 0.75],
    [0.31, 1.50],
    [0.37, 3.00],
    [0.42, 4.00],
    [0.62, 8.00],
    [0.81, 12.00],
    [1.00, 16.00]
];

const TICK_VALUES = [
    0.1, 0.25, 0.5, 0.75,
    1, 2, 3, 4, 5, 6, 7, 8,
    9, 10, 11, 12, 13, 14, 15, 16
];

let pendingVideoBytes = 0;
const videoBuffers = new WeakSet();
const hotspots = [];

let lastSeekThrottleMs = 0;
let lastBufferedEnd = 0;
let lastOverlaySyncMs = 0;
let lastNeedleUpdateMs = 0;
let lastBufSignature = '';
let lastDecodeText = '';
let lastStressRatio = 0;
let lastCodecText = '';

let activeVideoRef = null;
// Reuse the active-video lookup briefly instead of rescanning every video
// element on the page from both visual update functions.
let cachedPrimaryVideo = null;
let lastVideoScanMs = -Infinity;

// Keep a direct HUD reference so the observer can react only to its removal.
let hudElementRef = null;
let hudInitQueued = false;
let hudOpacity = 0.96;
let isHudMinimized = false;

let targetSpeed = 1.0;
let activeBarRatio = 0;
let barMode = 'speed';
let hudOffsetY = 0;
let els = null;
let rafLoopId = 0;

// ============================================================
// SECTION 2: VIDEO BUFFER BYTE TRACKING
// EXPERIMENTAL: Browser/MSE implementation dependent.
// ============================================================

try {
    if (window.MediaSource && window.SourceBuffer) {

        const origAddSourceBuffer =
            MediaSource.prototype.addSourceBuffer;

        const origAppendBuffer =
            SourceBuffer.prototype.appendBuffer;

        MediaSource.prototype.addSourceBuffer = function(mime) {
            const sb = origAddSourceBuffer.apply(this, arguments);

            if (typeof mime === 'string' &&
                mime.startsWith('video/')) {
                videoBuffers.add(sb);
                lastCodecText = mime;
            }

            return sb;
        };

        SourceBuffer.prototype.appendBuffer = function(data) {
            const bytes =
                data && data.byteLength ? data.byteLength : 0;

            if (videoBuffers.has(this) || bytes > 16384) {
                pendingVideoBytes += bytes;
            }

            return origAppendBuffer.apply(this, arguments);
        };
    }
} catch (_) {
    // Experimental MSE interception unavailable.
}

// ============================================================
// SECTION 3: STRESS COLORING
// ============================================================

function getSkewedIntensity(stressRatio) {
    if (stressRatio <= MIN_STAMP_RATIO) return 0;

    const excess = stressRatio - MIN_STAMP_RATIO;

    // Logarithmic curve: fast rise after 4.00, then compresses outliers.
    const t = 1 - Math.exp(
        -excess / (1 / SKEW_SENSITIVITY * 2.5)
    );

    return Math.min(1, Math.max(0, t));
}

function getRainbowStyle(stressRatio) {
    const norm = getSkewedIntensity(stressRatio);

    if (norm === 0) {
        return {
            color: 'hsla(210, 15%, 45%, 0.30)',
            norm: 0
        };
    }

    // Skewed gradient: yellow-gold -> orange -> red -> hot magenta.
    const hue = (50 - norm * 80 + 360) % 360;
    const saturation = 85 + norm * 15;
    const lightness = 56 - norm * 10;

    return {
        color: `hsl(${hue.toFixed(0)}, ${saturation.toFixed(0)}%, ${lightness.toFixed(0)}%)`,
        norm
    };
}

// ============================================================
// SECTION 4: SPEED HELPERS
// ============================================================

function clampSpeed(val) {
    if (!Number.isFinite(val)) return 1.0;

    const clamped = Math.max(
        MIN_SPEED,
        Math.min(MAX_SPEED, val)
    );

    return clamped < 1
        ? Number(clamped.toFixed(2))
        : Number(clamped.toFixed(1));
}

function speedFromBarRatio(t) {
    const clampedT = Math.max(0, Math.min(1, t));

    for (let i = 0; i < BAR_STOPS.length - 1; i++) {

        const [p0, s0] = BAR_STOPS[i];
        const [p1, s1] = BAR_STOPS[i + 1];

        if (clampedT >= p0 && clampedT <= p1) {

            const localT =
                (clampedT - p0) / (p1 - p0 || 1);

            return clampSpeed(
                s0 + (s1 - s0) * localT
            );
        }
    }

    return MAX_SPEED;
}

function barRatioFromSpeed(speed) {
    const s = clampSpeed(speed);

    for (let i = 0; i < BAR_STOPS.length - 1; i++) {

        const [p0, s0] = BAR_STOPS[i];
        const [p1, s1] = BAR_STOPS[i + 1];

        if (s >= s0 && s <= s1) {

            const localT =
                (s - s0) / (s1 - s0 || 1);

            return p0 + (p1 - p0) * localT;
        }
    }

    return s <= MIN_SPEED ? 0 : 1;
}

function loadInitialSpeed() {
    if (typeof window.name === 'string' &&
        window.name.startsWith(STORAGE_KEY)) {

        const parsed = parseFloat(
            window.name.slice(STORAGE_KEY.length)
        );

        if (Number.isFinite(parsed) && parsed > 0) {
            return clampSpeed(parsed);
        }
    }

    return 1.0;
}

targetSpeed = loadInitialSpeed();
activeBarRatio = barRatioFromSpeed(targetSpeed);

// ============================================================
// SECTION 5: TIME AND BUFFER HELPERS
// ============================================================

function formatShortTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';

    const total = Math.floor(sec);
    const mins = Math.floor(total / 60);
    const rem = total % 60;

    return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

function getResolutionTierMBps(videoHeight) {
    const h = Number.isFinite(videoHeight) && videoHeight > 0
        ? videoHeight
        : 720;

    if (h <= 480) return 0.25;
    if (h <= 720) return 0.55;
    if (h <= 1080) return 1.05;
    if (h <= 1440) return 2.10;

    return 3.80;
}

function getStallColor(stallSec) {
    if (!Number.isFinite(stallSec)) return '#e2e8f0';

    const clamped = Math.max(0, Math.min(12, stallSec));
    const norm = clamped / 12;
    const hue = Math.round(norm * 125);

    return `hsl(${hue}, 95%, 62%)`;
}

// ============================================================
// SECTION 6: VIDEO CODEC IDENTIFICATION
// EXPERIMENTAL: Exact codec may not be exposed by the browser.
// ============================================================

function getVideoCodecText(video) {

    if (lastCodecText) {
        return lastCodecText;
    }

    if (!video) return 'codec:?';

    try {
        const quality =
            video.getVideoPlaybackQuality
                ? video.getVideoPlaybackQuality()
                : null;

        if (quality) {
            return 'codec:browser-decoded';
        }

    } catch (_) {}

    return 'codec:unknown';
}

// ============================================================
// SECTION 7: BUFFER METRICS
// ============================================================

function computeBufferMetrics(video) {

    const cur = video && Number.isFinite(video.currentTime)
        ? Math.max(0, video.currentTime)
        : 0;

    const rate = video &&
        Number.isFinite(video.playbackRate) &&
        video.playbackRate > 0
        ? video.playbackRate
        : targetSpeed;

    let totalCachedSec = 0;
    let activeCachedSec = 0;
    let rawHeadroomSec = 0;

    if (video && video.buffered && video.buffered.length > 0) {

        for (let i = 0; i < video.buffered.length; i++) {

            const start = Math.max(0, video.buffered.start(i));
            const end = Math.max(start, video.buffered.end(i));
            const span = end - start;

            if (span <= 0) continue;

            totalCachedSec += span;

            if (cur >= start - 0.5 && cur <= end + 0.5) {

                activeCachedSec = span;
                rawHeadroomSec = Math.max(0, end - cur);
            }
        }
    }

    if (activeCachedSec === 0 && totalCachedSec > 0) {
        activeCachedSec = totalCachedSec;
    }

    const mbps = getResolutionTierMBps(
        video ? video.videoHeight : 720
    );

    const ramEstMB = activeCachedSec * mbps;

    const timeToStallSec =
        rawHeadroomSec / Math.max(0.1, rate);

    return {
        totalCachedSec,
        ramEstMB,
        timeToStallSec,
        rate
    };
}

// ============================================================
// END PART 1/3
// Continue directly with PART 2 inside the same script.
// ============================================================
// ============================================================
// SECTION 8: ACTIVE VIDEO
// ============================================================

function getPrimaryVideo() {
    const nowMs = performance.now();

    // Both sampling and needle updates call this function. Share one lookup
    // for 500 ms, while rescanning immediately if the cached video is removed.
    if (nowMs - lastVideoScanMs < 500 &&
        (!cachedPrimaryVideo || cachedPrimaryVideo.isConnected)) {
        return cachedPrimaryVideo;
    }

    lastVideoScanMs = nowMs;

    let firstVideo = null;
    let playingVideo = null;

    for (const video of document.querySelectorAll('video')) {
        if (!firstVideo) firstVideo = video;

        if (!video.paused && video.readyState > 0) {
            playingVideo = video;
            break;
        }
    }

    const candidate = playingVideo || firstVideo || null;
    cachedPrimaryVideo = candidate;

    if (candidate && candidate !== activeVideoRef) {
        activeVideoRef = candidate;
        clearDecodeHotspots();
        lastBufSignature = '';
        lastCodecText = '';
    }

    return candidate;
}

function getCurrentBufferEnd(video) {
    const t = video && Number.isFinite(video.currentTime)
        ? video.currentTime : 0;

    const dur = video && Number.isFinite(video.duration) &&
        video.duration > 0 ? video.duration : 0;

    let maxEnd = 0;

    if (video && video.buffered && video.buffered.length > 0) {
        for (let i = 0; i < video.buffered.length; i++) {
            const start = video.buffered.start(i);
            const end = video.buffered.end(i);

            if (end > maxEnd) maxEnd = end;

            if (t >= start - 1.5 && t <= end + 1.5) {
                return end;
            }
        }
    }

    if (maxEnd > 0) return maxEnd;
    if (dur > 0 && t > 0) return Math.min(dur, t + 5);

    return Math.max(0, t);
}

// ============================================================
// SECTION 9: BUFFER RANGE DISPLAY
// ============================================================

function renderBufferedRanges(video) {
    if (!els || !els.bufLayer) return;

    const dur = video && Number.isFinite(video.duration) &&
        video.duration > 0 ? video.duration : 0;

    if (!video || dur <= 0 ||
        !video.buffered || video.buffered.length === 0) {

        if (lastBufSignature !== 'empty') {
            lastBufSignature = 'empty';
            els.bufLayer.replaceChildren();
        }

        return;
    }

    const ranges = [];
    let sig = '';

    for (let i = 0; i < video.buffered.length; i++) {
        const start = Math.max(0,
            Math.min(dur, video.buffered.start(i)));

        const end = Math.max(start,
            Math.min(dur, video.buffered.end(i)));

        if (end - start <= 0.02) continue;

        const leftPct = (start / dur) * 100;
        const widthPct = Math.max(
            0.6, ((end - start) / dur) * 100
        );

        const lStr = leftPct.toFixed(1);
        const wStr = widthPct.toFixed(1);

        sig += `${lStr}:${wStr}|`;

        ranges.push({
            left: `${lStr}%`,
            width: `${wStr}%`
        });
    }

    if (sig === lastBufSignature) return;
    lastBufSignature = sig;

    const frag = document.createDocumentFragment();

    for (const range of ranges) {
        const seg = document.createElement('div');
        seg.className = 'vsc-buf-seg';
        seg.style.left = range.left;
        seg.style.width = range.width;
        frag.appendChild(seg);
    }

    els.bufLayer.replaceChildren(frag);
}

// ============================================================
// SECTION 10: BOTTOM READOUT
// ============================================================

function updateBottomReadout(video) {
    if (!els || !els.decodeLabel) return;

    const dur = video && Number.isFinite(video.duration) &&
        video.duration > 0 ? video.duration : 0;

    const totalTimeStr = dur > 0
        ? formatShortTime(dur) : '0:00';

    const metrics = computeBufferMetrics(video);
    const stallColor = getStallColor(metrics.timeToStallSec);

    els.decodeLabel.replaceChildren();

    // Codec and resolution information.
    const codecSpan = document.createElement('span');
    codecSpan.style.color = '#c4b5fd';
    codecSpan.textContent =
        `${getVideoCodecText(video)} `;

    const baseSpan = document.createElement('span');
    baseSpan.style.color = '#ffffff';
    baseSpan.textContent =
        `T:${totalTimeStr} ~${metrics.ramEstMB.toFixed(1)}MB W:${metrics.totalCachedSec.toFixed(1)}s `;

    // Speed-adjusted estimated time remaining in buffer.
    const stallSpan = document.createElement('span');
    stallSpan.style.color = stallColor;
    stallSpan.style.fontWeight = '700';
    stallSpan.textContent =
        `S:${metrics.timeToStallSec.toFixed(1)}s@${metrics.rate}x `;

    // Stress ratio is colored independently.
    const stressSpan = document.createElement('span');
    stressSpan.style.fontWeight = '700';

    const stressValue = Number(
        lastDecodeText.match(/r:([\d.]+)/)?.[1] || 0
    );

    stressSpan.style.color =
        getRainbowStyle(lastStressRatio).color;

    stressSpan.textContent = lastDecodeText
        ? lastDecodeText.replace(/^.*?(r:[\d.]+★?)/, '$1')
        : 'r:--';

    els.decodeLabel.append(
        codecSpan,
        baseSpan,
        stallSpan,
        stressSpan
    );
}

// ============================================================
// SECTION 11: CLEAR HISTORY
// ============================================================

function clearDecodeHotspots() {
    for (let i = 0; i < hotspots.length; i++) {
        try {
            hotspots[i].histEl.remove();
            hotspots[i].moveEl.remove();
        } catch (_) {}
    }

    hotspots.length = 0;
    lastBufferedEnd = 0;
    pendingVideoBytes = 0;
    lastBufSignature = '';
    lastDecodeText = '';
    lastStressRatio = 0;

    if (els && els.bufLayer) {
        els.bufLayer.replaceChildren();
    }
}

// ============================================================
// SECTION 12: DECODE SAMPLING
// EXPERIMENTAL: Byte estimates depend on MSE visibility.
// ============================================================

function sampleDecodeStream(explicitVideo = null, force = false) {
    if (!els) return;

    const nowMs = performance.now();

    if (!force && nowMs - lastOverlaySyncMs < 100) return;
    lastOverlaySyncMs = nowMs;

    const video = explicitVideo || getPrimaryVideo();
    if (!video) return;

    renderBufferedRanges(video);

    const dur = Number.isFinite(video.duration) &&
        video.duration > 0 ? video.duration : 0;

    const cur = Number.isFinite(video.currentTime)
        ? video.currentTime : 0;

    const bufEnd = getCurrentBufferEnd(video);

    if (lastBufferedEnd === 0 && bufEnd > 0) {
        lastBufferedEnd = bufEnd;
        updateBottomReadout(video);
        return;
    }

    let deltaSec = bufEnd - lastBufferedEnd;

    if (deltaSec < -0.5) {
        lastBufferedEnd = bufEnd;
        pendingVideoBytes = 0;
        updateBottomReadout(video);
        return;
    }

    let stampTime = bufEnd;

    if (deltaSec <= 0.05) {
        if (pendingVideoBytes >= 32768 &&
            video.readyState >= 1) {

            deltaSec = 0.5;
            stampTime = Math.max(
                lastBufferedEnd + 0.5,
                cur + 1.5
            );
        } else {
            updateBottomReadout(video);
            return;
        }
    }

    const bytes = pendingVideoBytes;
    pendingVideoBytes = 0;
    lastBufferedEnd = Math.max(bufEnd, stampTime);

    if (bytes <= 0) {
        updateBottomReadout(video);
        return;
    }

    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;

    const mb = bytes / (1024 * 1024);

    const sizeText = mb >= 1
        ? `${mb.toFixed(2)}MB`
        : `${(bytes / 1024).toFixed(0)}KB`;

    const megapixels = Math.max(
        0.25, (w * h) / 1000000
    );

    // Actual stress is NOT capped.
    const stressRatio = (mb / deltaSec) / megapixels;
    lastStressRatio = stressRatio;

    const stamped = stressRatio >= MIN_STAMP_RATIO;

    // Display value is capped at 4.00.
    const displayedStress = Math.min(
        MAX_DISPLAY_STRESS,
        stressRatio
    );

    lastDecodeText =
        `${h}p ${sizeText}/${deltaSec.toFixed(1)}s ` +
        `r:${displayedStress.toFixed(2)}` +
        `${stressRatio > MAX_DISPLAY_STRESS ? '+' : ''}` +
        `${stressRatio >= PEAK_STAR_RATIO ? '★' : ''}`;

    updateBottomReadout(video);

    // Only create markers above the threshold.
    // History is limited to 240 entries.
    if (!stamped || hotspots.length >= 240) return;

    const style = getRainbowStyle(stressRatio);

    const effectiveDur = dur > 0
        ? dur : Math.max(stampTime + 30, 60);

    const leftPct = Math.max(
        0,
        Math.min(99.5, (stampTime / effectiveDur) * 100)
    );

    const widthPct = Math.max(
        0.6,
        Math.min(4, (deltaSec / effectiveDur) * 100)
    );

    const histEl = document.createElement('div');
    histEl.className = 'vsc-history-mark';
    histEl.style.left = `${leftPct.toFixed(2)}%`;
    histEl.style.width = `${widthPct.toFixed(2)}%`;
    histEl.style.background = style.color;

    const moveEl = document.createElement('div');
    moveEl.className = 'vsc-runway-tick';
    moveEl.style.width = `${2 + Math.round(style.norm)}px`;
    moveEl.style.background = style.color;
    moveEl.style.display = 'none';

    els.historyLayer.appendChild(histEl);
    els.runwayLayer.appendChild(moveEl);

    hotspots.push({
        time: stampTime,
        style,
        histEl,
        moveEl
    });
}

// ============================================================
// SECTION 13: RUNWAY
// ============================================================

function computeRunwayX(aheadSec) {
    if (aheadSec <= 10) {
        return (aheadSec / 10) * 55;
    }

    if (aheadSec <= 30) {
        return 55 + ((aheadSec - 10) / 20) * 60;
    }

    const longFrac = Math.min(
        1,
        (aheadSec - 30) / (MAX_RUNWAY_SEC - 30)
    );

    return 115 + longFrac * (RUNWAY_WIDTH_PX - 115);
}

function updateRunwayAndNeedles(
    explicitVideo = null,
    force = false
) {
    if (!els || isHudMinimized) return;

    const nowMs = performance.now();

    if (!force && nowMs - lastNeedleUpdateMs < 90) return;
    lastNeedleUpdateMs = nowMs;

    const video = explicitVideo || getPrimaryVideo();

    const dur = video && Number.isFinite(video.duration) &&
        video.duration > 0 ? video.duration : 0;

    const cur = video && Number.isFinite(video.currentTime)
        ? video.currentTime : 0;

    const pct = dur > 0
        ? Math.max(0, Math.min(100, (cur / dur) * 100))
        : 0;

    els.needle.style.left = `${pct.toFixed(2)}%`;

    els.speedMarker.style.left =
        `${(activeBarRatio * 100).toFixed(2)}%`;

    if (barMode === 'seek' && dur > 0) {
        els.val.textContent =
            `-${formatShortTime(Math.max(0, dur - cur))}`;
    }

    updateBottomReadout(video);

    for (let i = hotspots.length - 1; i >= 0; i--) {
        const h = hotspots[i];
        const ahead = h.time - cur;

        if (ahead <= 0 || ahead > MAX_RUNWAY_SEC) {
            h.moveEl.style.display = 'none';
            continue;
        }

        h.moveEl.style.display = 'block';

        const x = computeRunwayX(ahead);

        h.moveEl.style.transform =
            `translateX(${x.toFixed(1)}px)`;

        if (ahead <= 10) {
            h.moveEl.style.height = '18px';
            h.moveEl.style.top = '11px';
        } else if (ahead <= 30) {
            h.moveEl.style.height = '13px';
            h.moveEl.style.top = '13.5px';
        } else {
            h.moveEl.style.height = '9px';
            h.moveEl.style.top = '15.5px';
        }
    }
}

// ============================================================
// END PART 2/3
// Continue with PART 3 in the same script.
// ============================================================


// ============================================================
// SECTION 14: HUD TRANSFORM
// ============================================================

function applyHudTransform(extraFlash = false) {
    if (!els || !els.hud) return;

    const minOffset = -(window.innerHeight - 64);
    const maxOffset = 0;

    hudOffsetY = Math.max(
        minOffset,
        Math.min(maxOffset, hudOffsetY)
    );

    if (isHudMinimized) {
        els.hud.classList.add('is-minimized');

        els.hud.style.transform =
            `translate3d(0px, ${hudOffsetY}px, 0)`;
    } else {
        els.hud.classList.remove('is-minimized');

        els.hud.style.transform =
            `translate3d(-50%, ${hudOffsetY}px, 0)`;
    }

    els.hud.style.opacity =
        extraFlash ? '0.75' : String(hudOpacity);

    if (extraFlash) {
        requestAnimationFrame(() => {
            if (els && els.hud) {
                els.hud.style.opacity = String(hudOpacity);
            }
        });
    }
}

// ============================================================
// SECTION 15: SPEED ENFORCEMENT
// ============================================================

function rehardenSpeed(newSpeed, ratioOverride = null) {
    targetSpeed = clampSpeed(newSpeed);

    activeBarRatio =
        typeof ratioOverride === 'number'
            ? Math.max(0, Math.min(1, ratioOverride))
            : barRatioFromSpeed(targetSpeed);

    try {
        window.name = `${STORAGE_KEY}${targetSpeed}`;
    } catch (_) {}

    updateHUDDisplay();

    document.querySelectorAll('video').forEach(video => {
        if (video.playbackRate !== targetSpeed) {
            video.playbackRate = targetSpeed;
        }

        if (!video.dataset.vscHardened) {
            video.dataset.vscHardened = 'true';

            const enforce = () => {
                if (video.playbackRate !== targetSpeed) {
                    video.playbackRate = targetSpeed;
                }
            };

            video.addEventListener('ratechange', enforce);
            video.addEventListener('playing', enforce);
        }
    });
}

// ============================================================
// SECTION 16: VOLUME AND HUD OPACITY
// ============================================================

function getPrimaryVolumeRatio(explicitVideo = null) {
    const video = explicitVideo || getPrimaryVideo();

    if (!video) return 1;
    if (video.muted) return 0;

    const vol = Number.isFinite(video.volume)
        ? video.volume : 1;

    return Math.max(0, Math.min(1, vol));
}

function setVideosVolume(ratio) {
    const clamped = Math.max(0, Math.min(1, ratio));

    document.querySelectorAll('video').forEach(video => {
        try {
            video.muted = clamped <= 0.001;
            video.volume = clamped;
        } catch (_) {}
    });

    updateVolumeDisplay();
}

function setHudOpacity(ratio) {
    hudOpacity = Math.max(0.25, Math.min(1.0, ratio));

    if (els && els.hud) {
        els.hud.style.opacity = String(hudOpacity);
    }

    updateVolumeDisplay();
}

// ============================================================
// SECTION 17: PLAY / MINIMIZE CONTROLS
// ============================================================

function toggleMinimizedState(forceState = null) {
    isHudMinimized =
        typeof forceState === 'boolean'
            ? forceState
            : !isHudMinimized;

    updateHUDDisplay();
}

function handleRightButtonAction() {
    if (barMode === 'seek') {
        toggleMinimizedState(!isHudMinimized);
        return;
    }

    const video = getPrimaryVideo();
    if (!video) return;

    const shouldPlay = video.paused || video.ended;

    document.querySelectorAll('video').forEach(v => {
        try {
            if (shouldPlay) {
                const p = v.play();

                if (p && typeof p.catch === 'function') {
                    p.catch(() => {});
                }
            } else {
                v.pause();
            }
        } catch (_) {}
    });

    updatePlayButtonDisplay();
}

function updatePlayButtonDisplay() {
    if (!els || !els.playBtn) return;

    if (barMode === 'seek') {
        els.playBtn.textContent =
            isHudMinimized ? 'FULL' : 'MIN';

        els.playBtn.classList.add('is-min-mode');
        return;
    }

    els.playBtn.classList.remove('is-min-mode');

    const video = getPrimaryVideo();

    const isPlaying =
        Boolean(video && !video.paused && !video.ended);

    els.playBtn.textContent = isPlaying ? 'II' : '▶';
}

function updateVolumeDisplay() {
    if (!els || !els.volFill) return;

    if (barMode === 'seek') {
        const normOp = Math.max(
            0,
            Math.min(1, (hudOpacity - 0.25) / 0.75)
        );

        els.volFill.style.width =
            `${(normOp * 100).toFixed(0)}%`;

        els.volFill.style.background = '#38bdf8';

    } else {
        const ratio = getPrimaryVolumeRatio();

        els.volFill.style.width =
            `${(ratio * 100).toFixed(0)}%`;

        els.volFill.style.background = '#facc15';
    }
}

// ============================================================
// SECTION 18: SEEK CONTROLS
// ============================================================

function seekToRatio(ratio, allowThrottle = true) {
    const now = performance.now();

    if (allowThrottle && now - lastSeekThrottleMs < 55) {
        return;
    }

    lastSeekThrottleMs = now;

    const clampedRatio = Math.max(
        0,
        Math.min(1, ratio)
    );

    document.querySelectorAll('video').forEach(video => {
        if (Number.isFinite(video.duration) &&
            video.duration > 0) {

            video.currentTime =
                clampedRatio * video.duration;
        }
    });

    updateRunwayAndNeedles(null, true);
}

function seekVideos(delta, isMicro = false) {
    document.querySelectorAll('video').forEach(video => {
        if (isMicro && !video.paused) {
            video.pause();
        }

        const maxTime =
            Number.isFinite(video.duration)
                ? video.duration
                : Infinity;

        video.currentTime = Math.max(
            0,
            Math.min(
                maxTime,
                (video.currentTime || 0) + delta
            )
        );
    });

    updateRunwayAndNeedles(null, true);
    updatePlayButtonDisplay();
}

// ============================================================
// SECTION 19: HUD STYLING
// ============================================================

function createStyleElement() {
    const style = document.createElement('style');

    style.textContent = [
        '#vsc-mobile-hud{position:fixed;bottom:8px;left:50%;transform:translate3d(-50%,0px,0);width:98vw;max-width:520px;height:40px;display:flex;align-items:center;background:rgba(18,18,22,0.96);border:1px solid rgba(255,255,255,0.22);border-radius:8px;color:#fff;font-family:monospace,sans-serif;font-size:11px;user-select:none;-webkit-user-select:none;touch-action:none;z-index:2147483647;overflow:visible;box-shadow:0 4px 12px rgba(0,0,0,0.45);}',

        '#vsc-mobile-hud.is-minimized{left:8px;width:auto;max-width:168px;height:44px;justify-content:flex-start;}',

        '#vsc-mobile-hud.is-minimized .vsc-seek-group,#vsc-mobile-hud.is-minimized .vsc-bar-zone,#vsc-mobile-hud.is-minimized .vsc-vol-zone{display:none;}',

        '#vsc-mobile-hud.is-minimized .vsc-left-cluster{flex:0 0 auto;width:auto;}',

        '#vsc-mobile-hud.is-minimized .vsc-speed-badge{min-width:52px;padding:0 8px;height:44px;}',

        '#vsc-mobile-hud.is-minimized .vsc-play-btn{width:64px;height:44px;font-size:12px;letter-spacing:0.4px;}',

        '.vsc-left-cluster{flex:1;min-width:0;height:100%;display:flex;align-items:center;overflow:visible;}',

        '.vsc-speed-badge{min-width:44px;padding:0 4px;height:100%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;color:#4ade80;background:rgba(255,255,255,0.04);border-right:1px solid rgba(255,255,255,0.14);flex-shrink:0;cursor:pointer;}',

        '.vsc-speed-badge.is-seek-mode{color:#38bdf8;background:rgba(56,189,248,0.14);}',

        '.vsc-speed-badge:active{background:rgba(255,255,255,0.2);}',

        '.vsc-seek-group{display:flex;height:100%;flex-shrink:0;border-right:1px solid rgba(255,255,255,0.14);}',

        '.vsc-seek-btn{width:29px;height:100%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:10px;background:rgba(255,255,255,0.03);border-left:1px solid rgba(255,255,255,0.1);cursor:pointer;}',

        '.vsc-seek-btn:first-child{border-left:none;}',

        '.vsc-seek-btn:active{background:rgba(255,255,255,0.22);}',

        '.vsc-bar-zone{flex:1;min-width:48px;height:40px;position:relative;display:flex;align-items:center;padding:0 5px;cursor:pointer;overflow:visible;}',

        '.vsc-bar-track{width:100%;height:8px;background:rgba(10,12,18,0.95);border:1px solid rgba(255,255,255,0.34);border-radius:2px;position:relative;overflow:visible;z-index:2;}',

        '.vsc-buf-layer{position:absolute;top:0;left:0;right:0;height:100%;overflow:hidden;border-radius:1px;z-index:1;pointer-events:none;}',

        '.vsc-buf-seg{position:absolute;top:0;bottom:0;background:rgba(125,211,252,0.34);box-shadow:inset 0 1px 0 rgba(224,242,254,0.65),inset 0 -1px 0 rgba(224,242,254,0.45);pointer-events:none;}',

        '.vsc-history-layer{position:absolute;top:0;left:0;right:0;height:8px;overflow:visible;z-index:2;pointer-events:none;}',

        '.vsc-history-mark{position:absolute;top:-2px;height:12px;pointer-events:none;}',

        '.vsc-speed-overlay{display:block;position:absolute;top:0;left:0;right:0;height:8px;z-index:4;pointer-events:none;overflow:visible;}',

        '.vsc-bar-zone.is-seek-mode .vsc-speed-overlay{display:none;}',

        '.vsc-skew-notch{position:absolute;top:14px;left:0%;width:2px;height:7px;margin-left:-1px;background:#e2e8f0;pointer-events:none;}',

        '.vsc-speed-marker{position:absolute;top:1px;width:3px;height:20px;margin-left:-1.5px;background:#4ade80;border:0.5px solid #000;pointer-events:none;}',

        `.vsc-runway-layer{position:absolute;top:0;left:5px;width:${RUNWAY_WIDTH_PX}px;height:40px;z-index:6;overflow:hidden;pointer-events:none;}`,

        '.vsc-runway-tick{position:absolute;top:0;left:0;will-change:transform;pointer-events:none;}',

        '.vsc-needle{position:absolute;top:11px;left:0%;width:3px;height:18px;margin-left:-1.5px;background:#ffffff;border:1px solid #000;z-index:7;pointer-events:none;}',

        '.vsc-decode-label{position:absolute;top:29px;right:5px;font-size:8px;line-height:1;color:#ffffff;letter-spacing:-0.25px;pointer-events:none;white-space:nowrap;z-index:10;}',

        '.vsc-vol-zone{width:54px;height:100%;padding:0 5px;display:flex;align-items:center;flex-shrink:0;border-left:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.02);cursor:pointer;}',

        '.vsc-vol-track{width:100%;height:7px;background:rgba(255,255,255,0.16);border-radius:3px;overflow:hidden;position:relative;}',

        '.vsc-vol-fill{height:100%;width:100%;background:#facc15;border-radius:3px;pointer-events:none;}',

        '.vsc-play-btn{width:34px;height:100%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:10px;color:#fff;background:rgba(255,255,255,0.06);border-left:1px solid rgba(255,255,255,0.18);flex-shrink:0;cursor:pointer;}',

        '.vsc-play-btn.is-min-mode{color:#4ade80;background:rgba(74,222,128,0.14);}'
    ].join('');

    return style;
}

// ============================================================
// SECTION 20: HUD CREATION
// ============================================================

function createHUD() {
    const hud = document.createElement('div');
    hud.id = 'vsc-mobile-hud';

    const styleEl = createStyleElement();

    const leftClusterEl = document.createElement('div');
    leftClusterEl.className = 'vsc-left-cluster';

    const badgeEl = document.createElement('div');
    badgeEl.className = 'vsc-speed-badge';
    badgeEl.id = 'vsc-val';
    badgeEl.textContent = `${targetSpeed}x`;

    const seekGroupEl = document.createElement('div');
    seekGroupEl.className = 'vsc-seek-group';

    const stepSpec = getActiveStepSpec();

    const minusBtn = document.createElement('div');
    minusBtn.className = 'vsc-seek-btn';
    minusBtn.id = 'vsc-seek-minus';
    minusBtn.textContent = `-${stepSpec.labelMag}`;

    const plusBtn = document.createElement('div');
    plusBtn.className = 'vsc-seek-btn';
    plusBtn.id = 'vsc-seek-plus';
    plusBtn.textContent = `+${stepSpec.labelMag}`;

    seekGroupEl.append(minusBtn, plusBtn);

    const barZoneEl = document.createElement('div');
    barZoneEl.className = 'vsc-bar-zone';
    barZoneEl.id = 'vsc-bar';

    const trackEl = document.createElement('div');
    trackEl.className = 'vsc-bar-track';

    const bufLayerEl = document.createElement('div');
    bufLayerEl.className = 'vsc-buf-layer';

    const historyLayerEl = document.createElement('div');
    historyLayerEl.className = 'vsc-history-layer';

    trackEl.append(bufLayerEl, historyLayerEl);

    const speedOverlayEl = document.createElement('div');
    speedOverlayEl.className = 'vsc-speed-overlay';

    for (let i = 0; i < TICK_VALUES.length; i++) {
        const pct = barRatioFromSpeed(TICK_VALUES[i]) * 100;

        const notch = document.createElement('div');
        notch.className = 'vsc-skew-notch';
        notch.style.left = `${pct.toFixed(2)}%`;

        speedOverlayEl.appendChild(notch);
    }

    const speedMarkerEl = document.createElement('div');
    speedMarkerEl.className = 'vsc-speed-marker';
    speedOverlayEl.appendChild(speedMarkerEl);

    const runwayLayerEl = document.createElement('div');
    runwayLayerEl.className = 'vsc-runway-layer';

    const needleEl = document.createElement('div');
    needleEl.className = 'vsc-needle';

    const decodeLabelEl = document.createElement('div');
    decodeLabelEl.className = 'vsc-decode-label';

    decodeLabelEl.textContent =
        'codec:? T:0:00 ~0.0MB W:0.0s S:0.0s@1x r:--';

    barZoneEl.append(
        trackEl,
        speedOverlayEl,
        runwayLayerEl,
        needleEl,
        decodeLabelEl
    );

    leftClusterEl.append(
        badgeEl,
        seekGroupEl,
        barZoneEl
    );

    const volZoneEl = document.createElement('div');
    volZoneEl.className = 'vsc-vol-zone';
    volZoneEl.id = 'vsc-vol';

    const volTrackEl = document.createElement('div');
    volTrackEl.className = 'vsc-vol-track';

    const volFillEl = document.createElement('div');
    volFillEl.className = 'vsc-vol-fill';
    volFillEl.id = 'vsc-vol-fill';

    volTrackEl.appendChild(volFillEl);
    volZoneEl.appendChild(volTrackEl);

    const playBtnEl = document.createElement('div');
    playBtnEl.className = 'vsc-play-btn';
    playBtnEl.id = 'vsc-play';
    playBtnEl.textContent = '▶';

    hud.append(
        styleEl,
        leftClusterEl,
        volZoneEl,
        playBtnEl
    );

    return {
        hud,
        val: badgeEl,
        bar: barZoneEl,
        track: trackEl,
        bufLayer: bufLayerEl,
        historyLayer: historyLayerEl,
        speedMarker: speedMarkerEl,
        runwayLayer: runwayLayerEl,
        needle: needleEl,
        decodeLabel: decodeLabelEl,
        seekMinus: minusBtn,
        seekPlus: plusBtn,
        volZone: volZoneEl,
        volFill: volFillEl,
        playBtn: playBtnEl
    };
}

// ============================================================
// SECTION 21: HUD DISPLAY UPDATES
// ============================================================

function getActiveStepSpec() {
    return barMode === 'seek'
        ? { mag: 0.2, labelMag: '0.2', isMicro: true }
        : { mag: 6, labelMag: '6', isMicro: false };
}

function updateStepButtonsDisplay() {
    if (!els || !els.seekMinus || !els.seekPlus) return;

    const spec = getActiveStepSpec();

    els.seekMinus.textContent = `-${spec.labelMag}`;
    els.seekPlus.textContent = `+${spec.labelMag}`;
}

function updateHUDDisplay() {
    if (!els) return;

    updateStepButtonsDisplay();
    applyHudTransform(false);

    if (barMode === 'seek') {
        els.val.classList.add('is-seek-mode');
        els.bar.classList.add('is-seek-mode');
    } else {
        els.val.textContent = `${targetSpeed}x`;

        els.val.classList.remove('is-seek-mode');
        els.bar.classList.remove('is-seek-mode');
    }

    updateRunwayAndNeedles(null, true);
    updateVolumeDisplay();
    updatePlayButtonDisplay();
}

function toggleBarMode() {
    if (isHudMinimized) {
        isHudMinimized = false;
    }

    barMode = barMode === 'speed' ? 'seek' : 'speed';

    sampleDecodeStream(null, true);
    updateHUDDisplay();
}

// ============================================================
// SECTION 22: POINTER CONTROLS
// ============================================================

function bindSwapTapAndHold(el, sign) {
    let holdTimer = null;
    let repeatInterval = null;
    let isHolding = false;
    let activePointerId = null;

    const triggerStep = () => {
        const spec = getActiveStepSpec();

        seekVideos(
            sign * spec.mag,
            spec.isMicro
        );
    };

    const stop = (e) => {
        if (activePointerId !== null &&
            e &&
            e.pointerId !== undefined &&
            e.pointerId !== activePointerId) {
            return;
        }

        activePointerId = null;

        clearTimeout(holdTimer);
        clearInterval(repeatInterval);

        holdTimer = null;
        repeatInterval = null;

        if (!isHolding &&
            e &&
            e.type === 'pointerup') {
            triggerStep();
        }

        isHolding = false;
    };

    el.addEventListener('pointerdown', (e) => {
        e.preventDefault();

        activePointerId = e.pointerId;

        try {
            el.setPointerCapture(e.pointerId);
        } catch (_) {}

        isHolding = false;

        holdTimer = setTimeout(() => {
            isHolding = true;
            triggerStep();

            const spec = getActiveStepSpec();

            repeatInterval = setInterval(
                triggerStep,
                spec.isMicro ? 180 : 250
            );

        }, 300);
    });

    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
}

// ============================================================
// SECTION 23: VOLUME / OPACITY POINTER CONTROL
// ============================================================

function bindVolumeOrOpacityBar(volEl) {
    let activePointerId = null;

    const applyValue = (e) => {
        const rect = volEl.getBoundingClientRect();

        if (!rect.width) return;

        const ratio = Math.max(
            0,
            Math.min(
                1,
                (e.clientX - rect.left) / rect.width
            )
        );

        if (barMode === 'seek') {
            setHudOpacity(0.25 + ratio * 0.75);
        } else {
            setVideosVolume(ratio);
        }
    };

    volEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();

        activePointerId = e.pointerId;

        try {
            volEl.setPointerCapture(e.pointerId);
        } catch (_) {}

        applyValue(e);
    });

    volEl.addEventListener('pointermove', (e) => {
        if (activePointerId !== null &&
            e.pointerId !== activePointerId) {
            return;
        }

        if (activePointerId !== null) {
            applyValue(e);
        }
    });

    const release = (e) => {
        if (activePointerId !== null &&
            e &&
            e.pointerId !== undefined &&
            e.pointerId !== activePointerId) {
            return;
        }

        activePointerId = null;
    };

    volEl.addEventListener('pointerup', release);
    volEl.addEventListener('pointercancel', release);
}

// ============================================================
// SECTION 24: BAR SCRUB / HUD DRAG
// ============================================================

function bindBarScrubOrHoldDrag(barEl) {
    let holdTimer = null;
    let mode = 'idle';
    let startY = 0;
    let startOffsetY = 0;
    let activePointerId = null;

    const applyBarPointer = (e, allowThrottle = true) => {
        const rect = (
            els && els.track
                ? els.track
                : barEl
        ).getBoundingClientRect();

        if (!rect.width) return;

        const ratio = Math.max(
            0,
            Math.min(
                1,
                (e.clientX - rect.left) / rect.width
            )
        );

        if (barMode === 'seek') {
            seekToRatio(ratio, allowThrottle);
            return;
        }

        const picked = speedFromBarRatio(ratio);

        if (picked !== targetSpeed ||
            Math.abs(ratio - activeBarRatio) > 0.005) {

            rehardenSpeed(picked, ratio);
        }
    };

    const clearHold = () => {
        if (holdTimer) {
            clearTimeout(holdTimer);
            holdTimer = null;
        }
    };

    barEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();

        activePointerId = e.pointerId;

        try {
            barEl.setPointerCapture(e.pointerId);
        } catch (_) {}

        mode = 'scrub';
        startY = e.clientY;
        startOffsetY = hudOffsetY;

        applyBarPointer(e, false);

        clearHold();

        // Long-press works in both modes: horizontal movement scrubs,
        // while a stationary hold followed by vertical movement repositions HUD.
        holdTimer = setTimeout(() => {
            if (activePointerId === e.pointerId && mode === 'scrub') {
                mode = 'drag-hud';
                startY = e.clientY;
                startOffsetY = hudOffsetY;
                applyHudTransform(true);
            }
        }, 360);
    });

    barEl.addEventListener('pointermove', (e) => {
        if (activePointerId !== null &&
            e.pointerId !== activePointerId) {
            return;
        }

        if (mode === 'drag-hud') {

            const deltaY = e.clientY - startY;

            const minOffset = -(window.innerHeight - 64);
            const maxOffset = 0;

            hudOffsetY = Math.max(
                minOffset,
                Math.min(
                    maxOffset,
                    startOffsetY + deltaY
                )
            );

            applyHudTransform(false);
            return;
        }

        if (mode === 'scrub') {
            if (Math.abs(e.clientY - startY) > 10) {
                clearHold();
            }

            applyBarPointer(e, true);
        }
    });

    const release = (e) => {
        if (activePointerId !== null &&
            e &&
            e.pointerId !== undefined &&
            e.pointerId !== activePointerId) {
            return;
        }

        clearHold();

        mode = 'idle';
        activePointerId = null;
    };

    barEl.addEventListener('pointerup', release);
    barEl.addEventListener('pointercancel', release);
}

// ============================================================
// SECTION 24B: MINIMIZED HUD POSITION DRAG
// ============================================================

function bindMinimizedBadgeDrag(badgeEl) {
    let activePointerId = null;
    let holdTimer = null;
    let dragging = false;
    let startY = 0;
    let startOffsetY = 0;

    const clearHold = () => {
        if (holdTimer) clearTimeout(holdTimer);
        holdTimer = null;
    };

    badgeEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();

        // In full mode, retain the normal tap-to-switch behavior.
        if (!isHudMinimized) {
            toggleBarMode();
            return;
        }

        activePointerId = e.pointerId;
        dragging = false;
        startY = e.clientY;
        startOffsetY = hudOffsetY;

        try {
            badgeEl.setPointerCapture(e.pointerId);
        } catch (_) {}

        holdTimer = setTimeout(() => {
            if (activePointerId === e.pointerId && isHudMinimized) {
                dragging = true;
                applyHudTransform(true);
            }
        }, 360);
    });

    badgeEl.addEventListener('pointermove', (e) => {
        if (activePointerId !== e.pointerId || !dragging) return;

        const minOffset = -(window.innerHeight - 64);
        hudOffsetY = Math.max(
            minOffset,
            Math.min(0, startOffsetY + e.clientY - startY)
        );

        applyHudTransform(false);
    });

    const release = (e) => {
        if (activePointerId !== e.pointerId) return;

        clearHold();

        if (!dragging) {
            // A short tap restores the full HUD and switches bar mode.
            toggleBarMode();
        }

        activePointerId = null;
        dragging = false;
    };

    badgeEl.addEventListener('pointerup', release);
    badgeEl.addEventListener('pointercancel', release);
}

// ============================================================
// SECTION 25: MAIN ANIMATION LOOP
// ============================================================

function startVisualLoop() {
    if (rafLoopId) {
        cancelAnimationFrame(rafLoopId);
    }

    const tick = () => {
        if (els) {
            sampleDecodeStream(null, false);
            updateRunwayAndNeedles(null, false);
        }

        rafLoopId = requestAnimationFrame(tick);
    };

    rafLoopId = requestAnimationFrame(tick);
}

// ============================================================
// SECTION 26: INITIALIZATION
// ============================================================

function init() {
    const parent =
        document.body || document.documentElement;

    if (!parent ||
        document.getElementById('vsc-mobile-hud')) {
        return;
    }

    const built = createHUD();

    parent.appendChild(built.hud);

    hudElementRef = built.hud;
    els = built;

    applyHudTransform(false);

    bindMinimizedBadgeDrag(els.val);

    bindSwapTapAndHold(els.seekMinus, -1);
    bindSwapTapAndHold(els.seekPlus, 1);

    bindBarScrubOrHoldDrag(els.bar);
    bindVolumeOrOpacityBar(els.volZone);

    els.playBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        handleRightButtonAction();
    });

    rehardenSpeed(targetSpeed, activeBarRatio);

    sampleDecodeStream(null, true);

    updateVolumeDisplay();
    updatePlayButtonDisplay();

    startVisualLoop();
}

// ============================================================
// SECTION 27: YOUTUBE SPA NAVIGATION
// ============================================================

function handleSpaNavigation() {
    clearDecodeHotspots();

    if (!document.getElementById('vsc-mobile-hud')) {
        init();
    }

    rehardenSpeed(targetSpeed, activeBarRatio);

    sampleDecodeStream(null, true);

    updateVolumeDisplay();
    updatePlayButtonDisplay();
}

// ============================================================
// SECTION 28: EVENT LISTENERS
// ============================================================

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

window.addEventListener(
    'yt-navigate-finish',
    handleSpaNavigation
);

if (document.documentElement &&
    typeof MutationObserver === 'function') {

    const obs = new MutationObserver((mutations) => {
        const watchedHud = hudElementRef;
        if (!watchedHud) return;

        // Ignore ordinary infinite-scroll additions and unrelated page edits.
        // Only removal of the HUD itself, or an ancestor containing it,
        // schedules a restoration check.
        let hudWasRemoved = false;

        for (const mutation of mutations) {
            for (const node of mutation.removedNodes) {
                if (node === watchedHud ||
                    (node.nodeType === 1 && node.contains(watchedHud))) {
                    hudWasRemoved = true;
                    break;
                }
            }

            if (hudWasRemoved) break;
        }

        if (!hudWasRemoved || hudInitQueued) return;

        hudInitQueued = true;
        queueMicrotask(() => {
            hudInitQueued = false;

            // Another navigation/rebuild may already have supplied a new HUD.
            if (hudElementRef !== watchedHud || watchedHud.isConnected) return;

            // Stop updates against detached elements before rebuilding.
            els = null;
            if (rafLoopId) cancelAnimationFrame(rafLoopId);
            rafLoopId = 0;
            hudElementRef = null;
            init();
        });
    });

    obs.observe(document.documentElement, {
        childList: true,
        subtree: true
    });
}

document.addEventListener('volumechange', (e) => {
    if (e.target &&
        e.target.tagName === 'VIDEO' &&
        barMode !== 'seek') {

        updateVolumeDisplay();
    }
}, true);

document.addEventListener('play', (e) => {
    if (e.target &&
        e.target.tagName === 'VIDEO') {

        lastVideoScanMs = -Infinity;
        rehardenSpeed(targetSpeed, activeBarRatio);
        updatePlayButtonDisplay();
    }
}, true);

document.addEventListener('pause', (e) => {
    if (e.target &&
        e.target.tagName === 'VIDEO') {

        updatePlayButtonDisplay();
    }
}, true);

document.addEventListener('progress', (e) => {
    if (e.target &&
        e.target.tagName === 'VIDEO') {

        renderBufferedRanges(e.target);
    }
}, true);

document.addEventListener('seeked', (e) => {
    if (e.target &&
        e.target.tagName === 'VIDEO') {

        renderBufferedRanges(e.target);
        updateRunwayAndNeedles(e.target, true);
    }
}, true);

document.addEventListener('loadedmetadata', (e) => {
    if (e.target &&
        e.target.tagName === 'VIDEO') {

        lastVideoScanMs = -Infinity;
        cachedPrimaryVideo = e.target;
        clearDecodeHotspots();
        sampleDecodeStream(e.target, true);
        updateHUDDisplay();
    }
}, true);

// ============================================================
// END PART 3/3
// CLOSES THE ORIGINAL SCRIPT
// ============================================================

})();
