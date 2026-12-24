# Method log

Decisions about the engine, written down before the results they judge. Newest
last. Entries are not edited after the fact; corrections are new entries.

## 2026-12-24, entry 1: the pass rule, before any engine exists

### The question

Given two or more recordings of one route, or one recording of many laps, does
Trackr give honest ranges for the time gaps, and does it name a winner only when
it should?

### What counts as the truth

The simulator knows where the runner really was at every moment. The true
crossing time is when that runner crossed the same line on the ground that the
engine drew, so the engine gets no credit or blame for where the line sits.

### Two different bars, on purpose

- **The range** shown to people is a 90% range.
- **A winner** is named only when the engine puts at least 99% on that attempt
  being faster. Otherwise the verdict is "too close to call".

One bar can't do both jobs. A perfect 90% range still leaves out the truth 1 time
in 10, so naming a winner whenever the range excludes zero would give a false
winner to 1 in 10 pairs of equal runs. At 99%, a perfect engine would do so about
1 time in 50.

### The simulated races

- **Equal:** both attempts take exactly the same time.
- **Close:** the true gap is drawn from a bell curve with a spread of 2.5 s.
- **Clear:** the same, with a spread of 15 s.

A third each. Half come from separate recordings and half are laps in one
recording. The errors include drift, jumps, gaps, tall buildings, pauses, uneven
sampling, receiver smoothing and whole-second clocks. **The simulator is
deliberately not the engine's own error model**, otherwise the test would only
show that the engine agrees with itself.

### Tuning and exam are kept apart

- Tuning uses seeds that begin `tune`. Anything may be looked at and changed.
- The exam uses seeds that begin `exam`, with route shapes, a receiver and a sport
  that tuning never sees. It is run once per version of the engine. If the engine
  changes afterwards, the next exam uses new seeds and gets a new entry here.

### Pass rule

Every line must hold on the exam, with at least 2,000 races.

| # | Measure | Must be |
|---|---|---|
| 1 | 90% ranges that contain the true gap, separate recordings | 87% to 94% |
| 2 | The same, laps in one recording | 87% to 94% |
| 3 | The same, in each condition reported on its own | 82% to 97% |
| 4 | Equal pairs given a winner | at most 4%, and the top of its 95% interval at most 5% |
| 5 | Named winners that are wrong, where there was a real winner | at most 2% |
| 6 | Pairs with a true gap of 10 s or more where the right winner is named | at least 85% |
| 7 | Races refused or split into the wrong number of laps | at most 3% |

Why these numbers:

- **1 and 2:** 2,000 races pin the figure to about 2 points either way. The band
  leans high because a range that is too wide only hides a result, while one that
  is too narrow invents one. Above 94% the range would be padding.
- **3:** each condition has fewer races, so it wobbles more. This line stops a
  good average from hiding a condition where the ranges fail.
- **4:** 2% is what a perfect engine would score. 4% allows for error that no
  model catches fully, and is still under half of what a 90% bar would give.
- **5:** a wrong name is the worst thing the app can do.
- **6:** without this, an engine that always said "too close to call" would pass.
- **7:** awkward recordings must not be quietly left out.

### Compared with

The simple method: find the recorded point nearest the start line and the one
nearest the finish line, subtract their times, and the smaller wins. Its wrong
winners are reported next to Trackr's whatever they show.

### Real recordings

They are checked against a stopwatch, never used for tuning. A hand-timed lap has
its own error, taken as a spread of 0.2 s per press.
