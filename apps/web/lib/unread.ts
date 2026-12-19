import { cache } from 'react';
import { need, viewer } from './api';

export const unreadCount = cache(async () => {
  try {
    return await viewer() ? (await need<{ unread: number }>('/v1/me/notifications/count')).unread : 0;
  } catch {
    return 0; // Keep navigation available during API outages.
  }
});
