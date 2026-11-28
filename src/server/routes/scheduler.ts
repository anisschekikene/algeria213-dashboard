import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { getWilayaSnapshot, syncRates } from '../core/dashboardStore';

export const scheduler = new Hono();

scheduler.post('/sync-rates', async (c) => {
  try {
    const [rates] = await Promise.all([syncRates(), getWilayaSnapshot('16')]);
    console.log(
      `Dashboard synced ${rates.rates.length} currency rates at ${rates.lastSyncAt ?? 'now'}`
    );
    return c.json<TaskResponse>({}, 200);
  } catch (error) {
    console.error(`Scheduled dashboard sync failed: ${String(error)}`);
    return c.json<TaskResponse>({}, 500);
  }
});
