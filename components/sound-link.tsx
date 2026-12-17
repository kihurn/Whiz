'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';
import { playSound, type SoundName } from '@/lib/sound';

type SoundLinkProps = ComponentProps<typeof Link> & {
    sound?: SoundName;
};

export function SoundLink({ sound = 'button-thud', onPointerDown, ...props }: SoundLinkProps) {
    return (
        <Link
            {...props}
            onPointerDown={e => {
                playSound(sound);
                onPointerDown?.(e);
            }}
        />
    );
}