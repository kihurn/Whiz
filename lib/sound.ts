'use client';

export type SoundName =
    | 'button-thud'
    | 'chapter-clear'
    | 'correct'
    | 'flip-back'
    | 'flip-front'
    | 'intro-sound'
    | 'stage-clear'
    | 'wrong';

export type BgmPeriod = 'morning' | 'afternoon' | 'night';

const DEFAULT_VOLUMES: Record<SoundName, number> = {
    'button-thud': 0.45,
    'chapter-clear': 0.65,
    correct: 0.35,
    'flip-back': 0.6,
    'flip-front': 0.6,
    'intro-sound': 0.3,
    'stage-clear': 0.65,
    wrong: 0.55,
};

const MUTE_KEY = 'whiz:sound-muted';
const BGM_VOLUME = 0.22;
const BGM_MUTE_KEY = 'whiz:bgm-muted';
const CROSSFADE_SEC = 4;

const buffers = new Map<SoundName, AudioBuffer>();
const loading = new Map<SoundName, Promise<AudioBuffer | null>>();
let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
        const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
    }
    if (ctx.state !== 'running' && ctx.state !== 'closed') { // suspended, or interrupted by a call on iOS
        void ctx.resume().catch(() => { });
    }
    return ctx;
}

// --- SFX ---

async function loadBuffer(name: SoundName): Promise<AudioBuffer | null> {
    const existing = buffers.get(name);
    if (existing) return existing;

    const inflight = loading.get(name);
    if (inflight) return inflight;

    const audioCtx = getContext();
    if (!audioCtx) return null;

    const promise = fetch(`/sounds/${name}.mp3`)
        .then(res => (res.ok ? res.arrayBuffer() : null))
        .then(data => (data ? audioCtx.decodeAudioData(data) : null))
        .then(decoded => {
            if (decoded) buffers.set(name, decoded);
            loading.delete(name);
            return decoded;
        })
        .catch(() => {
            loading.delete(name);
            return null;
        });

    loading.set(name, promise);
    return promise;
}

export function isSoundMuted(): boolean {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(MUTE_KEY) === '1';
}

export function setSoundMuted(muted: boolean) {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
}

export function preloadSounds() {
    if (typeof window === 'undefined' || isSoundMuted()) return;
    (Object.keys(DEFAULT_VOLUMES) as SoundName[]).forEach(name => {
        void loadBuffer(name);
    });
}

export function playSound(name: SoundName, volume?: number) {
    if (typeof window === 'undefined' || isSoundMuted()) return;

    const audioCtx = getContext();
    if (!audioCtx) return;

    const targetVolume = volume ?? DEFAULT_VOLUMES[name];

    const trigger = (buffer: AudioBuffer) => {
        const source = audioCtx.createBufferSource();
        const gain = audioCtx.createGain();
        source.buffer = buffer;
        gain.gain.value = targetVolume;
        source.connect(gain);
        gain.connect(audioCtx.destination);
        source.start(0);
    };

    const cached = buffers.get(name);
    if (cached) {
        trigger(cached);
        return;
    }

    void loadBuffer(name).then(decoded => {
        if (decoded) trigger(decoded);
    });
}

// --- BGM (Morning / Afternoon / Night) ---

const bgmBuffers = new Map<BgmPeriod, AudioBuffer>();
let currentPeriod: BgmPeriod | null = null;
let bgmSource: AudioBufferSourceNode | null = null;
let bgmGain: GainNode | null = null;
let bgmTimer: ReturnType<typeof setInterval> | null = null;
let bgmSwitching = false;
let visibilityBound = false;

function handleVisibilityChange() {
    if (!ctx || !bgmSource) return;
    if (document.visibilityState === 'hidden') {
        if (ctx.state === 'running') {
            void ctx.suspend().catch(() => { });
        }
        return;
    }
    if (document.visibilityState === 'visible' && !isBgmMuted()) {
        if (ctx.state !== 'running' && ctx.state !== 'closed') {
            void ctx.resume().catch(() => { });
        }
        if (bgmGain) {
            bgmGain.gain.setTargetAtTime(BGM_VOLUME, ctx.currentTime, 0.2);
        }
    }
}

export function getBgmPeriod(date = new Date()): BgmPeriod {
    const hour = date.getHours();
    if (hour >= 5 && hour < 12) return 'morning';    // 5:00 AM – 11:59 AM
    if (hour >= 12 && hour < 18) return 'afternoon'; // 12:00 PM – 5:59 PM
    return 'night';                                  // 6:00 PM – 4:59 AM
}

export function isBgmMuted(): boolean {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(BGM_MUTE_KEY) === '1';
}

export function setBgmMuted(muted: boolean) {
    if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BGM_MUTE_KEY, muted ? '1' : '0');
    }
    const audioCtx = getContext();
    if (bgmGain && audioCtx) {
        const level = bgmGain.gain.value;
        bgmGain.gain.cancelScheduledValues(audioCtx.currentTime); // a fade still running would win
        bgmGain.gain.setValueAtTime(level, audioCtx.currentTime);
        bgmGain.gain.setTargetAtTime(muted ? 0 : BGM_VOLUME, audioCtx.currentTime, 0.2);
    }
}

async function loadBgmBuffer(period: BgmPeriod, audioCtx: AudioContext): Promise<AudioBuffer | null> {
    const cached = bgmBuffers.get(period);
    if (cached) return cached;

    const res = await fetch(`/sounds/${period}-bgm.mp3`);
    if (!res.ok) return null;
    const decoded = await audioCtx.decodeAudioData(await res.arrayBuffer());
    bgmBuffers.set(period, decoded);
    return decoded;
}

async function transitionToPeriod(target: BgmPeriod) {
    if (bgmSwitching || currentPeriod === target || isBgmMuted()) return; // muted: over 1 MB nobody would hear
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const audioCtx = getContext();
    if (!audioCtx) return;

    bgmSwitching = true;
    try {
        const buffer = await loadBgmBuffer(target, audioCtx);
        if (!buffer) return;

        if (!bgmTimer) return; // stopped while loading

        const now = audioCtx.currentTime;
        const oldSource = bgmSource;
        const oldGain = bgmGain;

        const nextSource = audioCtx.createBufferSource();
        const nextGain = audioCtx.createGain();
        nextSource.buffer = buffer;
        nextSource.loop = true;
        nextGain.gain.setValueAtTime(0.0001, now);
        nextGain.gain.linearRampToValueAtTime(
            isBgmMuted() ? 0.0001 : BGM_VOLUME,
            now + (oldSource ? CROSSFADE_SEC : 1.2),
        );

        nextSource.connect(nextGain);
        nextGain.connect(audioCtx.destination);
        nextSource.start(now);

        if (oldSource && oldGain) {
            oldGain.gain.cancelScheduledValues(now);
            oldGain.gain.setValueAtTime(Math.max(oldGain.gain.value, 0.0001), now);
            oldGain.gain.linearRampToValueAtTime(0.0001, now + CROSSFADE_SEC);
            oldSource.stop(now + CROSSFADE_SEC + 0.1);
        }

        bgmSource = nextSource;
        bgmGain = nextGain;
        currentPeriod = target;

        if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && audioCtx.state === 'running') {
            void audioCtx.suspend().catch(() => { });
        }
    } catch {
        // offline or undecodable: the timer tries again
    } finally {
        bgmSwitching = false;
    }
}

export async function startBgm() {
    if (typeof window === 'undefined') return;
    if (typeof document !== 'undefined' && !visibilityBound) {
        document.addEventListener('visibilitychange', handleVisibilityChange);
        visibilityBound = true;
    }
    if (!bgmTimer) {
        bgmTimer = setInterval(() => {
            void transitionToPeriod(getBgmPeriod());
        }, 60_000);
    }
    await transitionToPeriod(getBgmPeriod());
}

export function stopBgm() {
    if (bgmTimer) {
        clearInterval(bgmTimer);
        bgmTimer = null;
    }
    if (bgmSource) {
        try {
            bgmSource.stop();
        } catch { }
    }
    bgmSource = null;
    bgmGain = null;
    currentPeriod = null;
}