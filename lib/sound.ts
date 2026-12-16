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

const cache = new Map<SoundName, HTMLAudioElement>();
const MUTE_KEY = 'whiz:sound-muted';
const INTRO_KEY = 'whiz:intro-played';

export function isSoundMuted(): boolean {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(MUTE_KEY) === '1';
}

export function setSoundMuted(muted: boolean) {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
}

export function playSound(name: SoundName, volume = 0.65) {
    if (typeof window === 'undefined' || isSoundMuted()) return;

    let audio = cache.get(name);
    if (!audio) {
        audio = new Audio(`/sounds/${name}.mp3`);
        audio.preload = 'auto';
        cache.set(name, audio);
    }

    audio.volume = volume;
    audio.currentTime = 0;
    void audio.play().catch(() => {
        // Browser blocked autoplay before the first user gesture — ignore silently.
    });
}

/** Plays once per app session. If autoplay is blocked on load, falls back to the first tap. */
export function playIntroOnce() {
    if (typeof window === 'undefined' || isSoundMuted()) return;
    if (sessionStorage.getItem(INTRO_KEY) === '1') return;

    const markDone = () => sessionStorage.setItem(INTRO_KEY, '1');
    const audio = new Audio('/sounds/intro-sound.mp3');
    audio.volume = 0.5;

    audio.play()
        .then(markDone)
        .catch(() => {
            const unlock = () => {
                if (sessionStorage.getItem(INTRO_KEY) === '1') return;
                markDone();
                void audio.play().catch(() => { });
                window.removeEventListener('pointerdown', unlock);
            };
            window.addEventListener('pointerdown', unlock, { once: true, passive: true });
        });
}