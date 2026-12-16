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
const buffers = new Map<SoundName, AudioBuffer>();
const loading = new Map<SoundName, Promise<AudioBuffer | null>>();
let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => { });
    }
    return ctx;
}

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