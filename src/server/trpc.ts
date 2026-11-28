import { TRPCError, initTRPC } from '@trpc/server';
import { z } from 'zod';
import { transformer } from '../shared/transformer';
import type { DashboardModOverrides } from '../shared/dashboard';
import { Context } from './context';
import {
  checkIsCurrentUserModerator,
  getCachedRates,
  getDashboardState,
  getModOverrides,
  getWilayaSnapshot,
  saveModOverrides,
  syncRates,
} from './core/dashboardStore';

const t = initTRPC.context<Context>().create({
  transformer,
});

export const router = t.router;
export const publicProcedure = t.procedure;

const moderatorProcedure = publicProcedure.use(async ({ next }) => {
  const { isModerator, username } = await checkIsCurrentUserModerator();
  if (!isModerator) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Moderator permissions required.',
    });
  }
  return next({ ctx: { modUsername: username } });
});

const overrideRateSchema = z
  .object({
    buy: z.number().positive().max(10000),
    sell: z.number().positive().max(10000),
  })
  .optional();

export const appRouter = t.router({
  dashboard: t.router({
    getState: publicProcedure
      .input(z.object({ wilayaCode: z.string().optional() }).optional())
      .query(async ({ input }) => {
        return await getDashboardState(input?.wilayaCode ?? '16');
      }),
    getWilaya: publicProcedure
      .input(z.object({ wilayaCode: z.string() }))
      .query(async ({ input }) => {
        return await getWilayaSnapshot(input.wilayaCode);
      }),
    refreshRatesIfStale: publicProcedure.mutation(async () => {
      const current = await getCachedRates(false);
      const lastMs = current.lastSyncAt ? Date.parse(current.lastSyncAt) : 0;
      if (
        current.rates.length === 0 ||
        Number.isNaN(lastMs) ||
        Date.now() - lastMs > 2 * 60 * 1000
      ) {
        await syncRates();
      }
      return await getDashboardState('16');
    }),
  }),
  mod: t.router({
    syncRatesNow: moderatorProcedure.mutation(async () => {
      await syncRates();
      return await getDashboardState('16');
    }),
    saveOverrides: moderatorProcedure
      .input(
        z.object({
          note: z.string().trim().max(160),
          rates: z.object({
            EUR: overrideRateSchema,
            USD: overrideRateSchema,
            GBP: overrideRateSchema,
            CAD: overrideRateSchema,
          }),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const nextRates: DashboardModOverrides['rates'] = {};
        if (input.rates.EUR) nextRates.EUR = input.rates.EUR;
        if (input.rates.USD) nextRates.USD = input.rates.USD;
        if (input.rates.GBP) nextRates.GBP = input.rates.GBP;
        if (input.rates.CAD) nextRates.CAD = input.rates.CAD;

        await saveModOverrides({
          note: input.note,
          updatedBy: ctx.modUsername,
          updatedAt: new Date().toISOString(),
          rates: nextRates,
        });
        return await getDashboardState('16');
      }),
    clearOverrides: moderatorProcedure.mutation(async () => {
      const existing = await getModOverrides();
      await saveModOverrides({
        note: '',
        updatedBy: existing.updatedBy,
        updatedAt: null,
        rates: {},
      });
      return await getDashboardState('16');
    }),
  }),
});

export type AppRouter = typeof appRouter;
