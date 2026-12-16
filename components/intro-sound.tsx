'use client';

import { useEffect } from 'react';
import { playIntroOnce } from '@/lib/sound';

export function IntroSound() {
    useEffect(() => {
        playIntroOnce();
    }, []);

    return null;
}