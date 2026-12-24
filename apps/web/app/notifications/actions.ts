'use server';
import { send } from '../../lib/api';

export async function saveAlerts(enabled: boolean, subscription: PushSubscriptionJSON) {
  return (await send(enabled ? 'PUT' : 'DELETE', '/v1/me/mobile-push', subscription)).error ?? null;
}
