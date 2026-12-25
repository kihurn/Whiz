'use client';

import { useEffect } from 'react';
import { syncDevice } from './push-device';

// Repairs this device's reminders when the app opens, so they do not wait for a visit to Settings.
export function ReminderSync({ userId, vapidKey }: { userId: string; vapidKey: string }) {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    syncDevice(userId, vapidKey).catch(() => {}); // offline: the next opening tries again
  }, [userId, vapidKey]);
  return null;
}
