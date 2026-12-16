'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { WhizMascot } from '@/components/whiz-mascot';
import { playSound, preloadSounds, startBgm } from '@/lib/sound';

const LAST_SEEN_KEY = 'whiz:last-seen';
const AWAY_MS = 4 * 60 * 60 * 1000; // 4 hours

type Mode = 'first' | 'back' | null;

export function WelcomeCard() {
    const pathname = usePathname();
    const [mode, setMode] = useState<Mode>(null);

    useEffect(() => {
        if (pathname.startsWith('/quiz')) return;

        const check = () => {
            const raw = localStorage.getItem(LAST_SEEN_KEY);
            if (!raw) {
                setMode('first');
                return;
            }
            const elapsed = Date.now() - Number(raw);
            if (Number.isNaN(elapsed) || elapsed >= AWAY_MS) {
                setMode('back');
            }
        };

        const stamp = () => {
            // Only update the timestamp if the user has already dismissed the card
            if (mode === null && localStorage.getItem(LAST_SEEN_KEY)) {
                localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
            }
        };

        check();

        const onVisibility = () => {
            if (document.visibilityState === 'hidden') stamp();
            else if (document.visibilityState === 'visible') check();
        };

        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, [pathname, mode]);

    useEffect(() => {
        if (mode !== null) return;

        const unlock = () => {
            preloadSounds();
            void startBgm();
        };

        window.addEventListener('pointerdown', unlock, { once: true });
        window.addEventListener('keydown', unlock, { once: true });
        return () => {
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
        };
    }, [mode]);

    if (!mode) return null;

    const isFirst = mode === 'first';

    const handleStart = () => {
        localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
        playSound('intro-sound');
        preloadSounds();
        void startBgm();
        setMode(null);
    };

    return (
        <div
            className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-5 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="welcome-title"
        >
            <div className="card flex w-full max-w-[320px] flex-col items-center gap-3 px-6 py-7 text-center">
                <WhizMascot
                    pose={isFirst ? 'celebrating' : 'encouraging'}
                    prop={isFirst ? 'star' : undefined}
                    size={104}
                />
                <h2
                    id="welcome-title"
                    className="font-[family-name:var(--font-display)] text-[1.4rem] leading-tight"
                >
                    {isFirst ? 'Ready to start?' : 'Welcome back!'}
                </h2>
                <p className="sub text-sm">
                    {isFirst
                        ? 'Your garden is planted. Let\u2019s grow your first stage.'
                        : 'Whiz saved your spot. Ready to pick up where you left off?'}
                </p>
                <button
                    type="button"
                    className="btn primary big mt-2 w-full"
                    onClick={handleStart}
                >
                    {isFirst ? 'Start learning' : "Let's go"}
                </button>
            </div>
        </div>
    );
}