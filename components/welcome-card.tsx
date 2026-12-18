'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WhizMascot } from '@/components/whiz-mascot';
import { playSound, preloadSounds, startBgm } from '@/lib/sound';

const LAST_SEEN_KEY = 'whiz:last-seen';
const AWAY_MS = 4 * 60 * 60 * 1000; // 4 hours
const SKIP_WELCOME_PREFIXES = ['/quiz', '/test', '/install'];

type Mode = 'first' | 'back' | null;

export function WelcomeCard() {
    const pathname = usePathname();
    const [mode, setMode] = useState<Mode>(null);
    const modeRef = useRef<Mode>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        modeRef.current = mode;
    }, [mode]);

    useEffect(() => {
        if (SKIP_WELCOME_PREFIXES.some(prefix => pathname.startsWith(prefix))) return;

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
            if (modeRef.current === null && localStorage.getItem(LAST_SEEN_KEY)) {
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
    }, [pathname]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (mode) {
            if (!dialog.open) dialog.showModal();
        } else if (dialog.open) {
            dialog.close();
        }
    }, [mode]);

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

    const handleStart = useCallback(() => {
        localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
        playSound('intro-sound');
        preloadSounds();
        void startBgm();
        setMode(null);
    }, []);

    const isFirst = mode === 'first';

    return (
        <dialog
            ref={dialogRef}
            aria-modal="true"
            aria-labelledby="welcome-title"
            onCancel={event => {
                event.preventDefault();
                handleStart();
            }}
            className="max-w-[320px] px-6 py-7 shadow-[0_2px_0_var(--border-lip),var(--shadow)] backdrop:bg-black/45 backdrop:backdrop-blur-[2px]"
        >
            {mode && (
                <div className="flex flex-col items-center gap-3 text-center">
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
            )}
        </dialog>
    );
}