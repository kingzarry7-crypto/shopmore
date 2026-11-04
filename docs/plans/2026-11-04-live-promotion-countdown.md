# Live Promotion Countdown Plan

## Goal
Add a moving ShopMore promotion announcement and a live countdown driven by the campaign end timestamp.

## Tasks
1. Replace the static announcement text with an accessible animated ticker. Respect reduced-motion preferences and keep the layout usable on small screens.
2. Render a days/hours/minutes/seconds countdown from the active promotion `ends_at` value. Refresh the active promotion list after expiry and hide the bar when no active promotion remains.
3. Preserve honest behavior for campaigns without an end date: show an ongoing offer label rather than inventing a countdown.
4. Add focused tests for the ticker, countdown, expiry refresh, and hidden state when no active promotion is returned.

## Verification
Run `node --test test/promotion-banner-visibility.test.js test/live-promotion-countdown.test.js`, then `npm test` and `npm run check`.

## Constraints
Keep the existing dark-and-gold ShopMore styling. Do not merge or deploy without approval. Do not change Vercel.