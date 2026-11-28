import { context, reddit } from '@devvit/web/server';

export const createPost = async () => {
  const subredditName = context.subredditName || 'Algeria_213';
  return await reddit.submitCustomPost({
    subredditName,
    title: `r/${subredditName} Daily Utility Dashboard (DZD, Weather, Prayers)`,
    textFallback: {
      text: `Daily Utility Dashboard for r/${subredditName}. Open this post on Reddit or the mobile app for official and Square DZD exchange rates, wilaya weather, and prayer times.`,
    },
  });
};
