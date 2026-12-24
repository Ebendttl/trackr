# Trackr

**Did you really go faster, or was it GPS error?**

Trackr races your runs of one route against each other and draws the finish the way a photo-finish camera would. It names a winner only when GPS error can't explain the gap. Otherwise it says "too close to call", and how big a gap would have been enough.

![A simulated race. Sunday in blue and Tuesday in yellow, 9.0 seconds apart.](public/share.png)

[Open Trackr](https://trackrie.vercel.app) · [How it works](https://trackrie.vercel.app/method/) · [Test guide](https://trackrie.vercel.app/guide/)

## Does it work?

**On simulated races, yes. On real laps, nobody knows yet.** That needs recordings made with a stopwatch, and it hasn't been done.

The table is from 3,000 simulated races whose true times are known. The method had never seen them, and the rules for passing were [committed before the exam was run](docs/method-log.md).

| Simulated races | Trackr | Subtracting the recorded times |
|---|---|---|
| Two equal runs, but a winner named | 1.1% | 78% |
| A real gap, but the wrong winner named | 2 of 6,317 | 12.5% |
| A real gap, but no winner named | **45.5%** | 7.8% |

Read the rows together. Subtracting names a winner whenever two recorded times differ at all, so it does very badly on equal runs. Trackr pays for its care in the last row: it calls nearly half of real gaps too close, most of them small.

Its 90% ranges held the true gap 91.9% of the time for separate recordings and 93.3% for laps. The first exam failed on one rule of seven. [What failed, and what was changed](docs/method-log.md), is all written down. The [full results](docs/results) are in the repo.

## The idea

A photo-finish camera looks only at the finish line, and lays each instant beside the one before. So its picture shows time from side to side, not space.

Trackr's strip does the same with GPS:

1. **Clean.** Places nobody could have reached in the time are thrown out. No position is made up.
2. **Find the route.** Every attempt is matched to one shared line, worked out from the attempts themselves. One recording of many laps is split into laps.
3. **Model the error.** GPS error drifts: four metres out now means about four metres out a second later. Treating each point as a fresh measurement would make the answer far too sure of itself. A Kalman smoother follows position, speed and drift together.
4. **Read each recording 500 ways.** Each is a complete run that fits what was recorded. Every one crosses the line at a slightly different moment, and those moments are the streak.
5. **Compare them way by way.** Laps from one recording share some of their error, and what they share cancels out of the gap.

A winner is named when they are ahead in at least 99% of the ways, or 99.5% for gaps under two seconds. "16 of 20" is the same count in smaller numbers.

The strip is calculated. It isn't a photograph, and the page says so.

## Where to look in the code

```
src/engine/    the maths, with no browser in it: start with session.ts and verdict.ts
  clean.ts       impossible positions out
  match.ts       places a recording along a route
  consensus.ts   the shared route, from the attempts
  laps.ts        laps in one recording
  smoother.ts    the Kalman smoother, and the 500 ways
  verdict.ts     the gap, its range, and when to name a winner
src/sim/       the simulator: receivers, streets, pauses, and the judge
src/import/    GPX, TCX and FIT readers that trust nothing
src/app/       the pages. stage.ts draws any instant of the race on one canvas
src/offline/   the service worker
docs/          the log of every rule, failure and change
```

The maths, file readers and drawing are written here. The running code depends on React and [idb](https://github.com/jakearchibald/idb), a small wrapper round the browser's own database.

## Privacy

- Files are read and saved in the browser. Trackr has no server of its own to send them to, and the site is served with a rule that stops its pages contacting any other.
- There is no background map, because asking for map pictures would tell a map service where you ran.
- A shared picture leaves the route out. If you add it, the road near every start and end is hidden unless you turn that off.
- After the first visit it works with no connection.

## Run it

Needs Node 22 or later.

```bash
npm install
npm run dev                          # the app, on this computer
npm test                             # the engine, the readers and the words
npm run build && npm run test:e2e    # the main flows in Chromium, Firefox and WebKit
npm run evaluate -- tune 400         # simulated races, against every rule
npm run check-real -- ../folder      # your own recordings, against a stopwatch
```

`npm run test:e2e` needs browsers: `npx playwright install`. The demo races are worked out in advance by `npm run demo`, and a test fails if they ever stop matching the engine.

## Known limits

- It has only been tested on made-up GPS. Real watches may err in ways the simulator doesn't.
- Of 67 winners named by less than two seconds, three were really equal runs. With so few, the true rate could be higher.
- Lap ranges are a little wider than they need to be, so some laps are called too close that needn't be.
- If a recording stops before the line, the line moves in to ground that everyone covered. Trackr asks for more certainty there and says so.
- Long recordings take a while. Two marathons take about seven seconds on a laptop, and longer on a phone.

## Who made it

Version 2 is by [Ebenezer Akinseinde](https://akinseinde.tech). The original Trackr, a workout map, was made with **Fakolujo Micheal Ayomide**, its co-author. It is all still in this repo's history.
