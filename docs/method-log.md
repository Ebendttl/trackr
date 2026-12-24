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

## 2026-12-24, entry 2: what tuning changed, before the first exam

All of this was learned on `tune` seeds. The pass rule in entry 1 is unchanged.

### Faults found, largest first

1. **Tidy tracks were taken for accurate ones.** A single noise size was judged
   from second-to-second wobble. GPS can look smooth and sit 3 m off all day. Slow
   and fast error now have sizes of their own, and the draws are shared between
   every size the recording can't rule out.
2. **The athlete took the blame for the GPS.** Sideways scatter was put down to
   changing lanes, which doesn't affect timing. The lane allowance is now 0.5 m,
   smaller than people really stray, because the mistake is safer that way round.
3. **The middle line hugged its own data.** Redrawing the route from the attempts
   followed each one's wobbles, and the closer fit was read as accuracy. The
   corrections are now blended over 30 m. This alone took separate recordings from
   82% to about 90%.
4. **Slowing down was read as GPS error.** Speed is now allowed to change where the
   fixes plainly show it.
5. **Jumps lasting several fixes** dragged the answer along. The engine now keeps
   the longest chain of fixes in which every step is possible.

### Changes to the simulator

Three things were unfair or impossible, and were changed: athletes changed speed
at once at a line; a long stop in a short lap forced a sprint; and some stopped
just short of the line, so there was no true time to compare with.

### An allowance that is not theory

Errors were still 6% to 8% larger than claimed, mostly where a jump met a silence.
Every range is widened by 8% to cover it. That number comes from tuning races.

### Last tuning result

600 races: 90.8% (separate) and 93.1% (laps) of 90% ranges held, 2.2% of equal runs
were given a winner, 0.6% of named winners were wrong, 1.7% were refused.

### The exam

`npx tsx scripts/evaluate.ts exam-1 2100 500`, run once on the commit that adds
this entry. It adds four things tuning never saw: three route shapes (there and
back, nearly straight, figure of eight), a noisier phone, and cycling.

## 2026-12-24, entry 3: exam 1 failed, on one line of seven

Run once, on commit `4d9d51f`. The full output is in
[results/exam-1.txt](results/exam-1.txt).

| # | Measure | Needed | Result | |
|---|---|---|---|---|
| 1 | 90% ranges, separate recordings | 87% to 94% | 90.0% | pass |
| 2 | 90% ranges, laps | 87% to 94% | 90.7% | pass |
| 3 | 90% ranges, each condition | 82% to 97% | 87.4% to 92.6% | pass |
| 4 | Equal pairs given a winner | at most 4%, up to 5% | 2.9%, up to 3.7% | pass |
| 5 | Named winners that are wrong | at most 2% | 0.3% | pass |
| 6 | Gaps of 10 s or more named right | at least 85% | 99.2% | pass |
| 7 | Races refused or miscounted | at most 3% | **4.3%** | **fail** |

The limit stays at 3%. 90 of 2,100 races were lost: 53 had no true crossing near the
line, 17 were split into the wrong number of laps, and 20 were refused for other
reasons. The cause has to be found and fixed in the method.

Exam 1 is now spent. It may be used to find faults, and the next exam uses new seeds.

## 2026-12-24, entry 4: what was fixed, and the second exam

The pass rule in entry 1 is unchanged. Exam 1's lost races had two main causes.

1. **One short recording stopped the whole race.** After a dropout, a recording can
   end 50 m or more before the finish. The engine tried to time everyone there and
   gave up. Now the line moves in to the last stretch that every recording covers,
   by at most a tenth of the race, and the race says how far it moved. A recording
   that falls shorter than that is left out, with the reason. A loop's start line may
   also move, if that saves a lap.
2. **Out-and-back routes lost their finish.** They finish where they start, so when
   the recordings stopped short, the only place matching the finish was the start.
   The route's own end is now used.

**A mistake made on the way.** The first version moved the line up to 25 m past a
recording's last fix. That named 6 wrong winners in 154 pairs. A moved line now stops
10 m inside the recording. On 117 new tuning races with frequent dropouts, 87.3% of
ranges held there and 1 of 108 named winners was wrong. Stopping 25 m or 45 m inside
was no better.

**Is this a way round line 7?** Someone gets a true answer over a slightly shorter
race, and is told so, which is better than no answer. But it does make line 7 easier
to pass. So the report now shows how many races had a line moved, and how well ranges
hold in them. Runs that were equal between the asked lines are not equal between
moved ones, so those pairs are judged as real gaps.

On the first 660 races of exam 1, now spent, 1.2% are refused and 2.4% have a line
moved. Equal runs given a winner went from 3.6% to 3.7% on those same races.

### The exam

`npx tsx scripts/evaluate.ts exam-2 2100 500`, run once on the commit that adds this
entry. The shapes, phone and cycling from exam 1 are no longer new, so it adds two
shapes the engine has never been run on: a lollipop (out, round a loop, and home by
the same road) and hairpins (paths that double back 35 to 60 m apart).

## 2026-12-24, entry 5: exam 2 passed

Run once, on commit `d3081a5`. The full output is in
[results/exam-2.txt](results/exam-2.txt).

| # | Measure | Needed | Result |
|---|---|---|---|
| 1 | 90% ranges, separate recordings | 87% to 94% | 91.4% |
| 2 | 90% ranges, laps | 87% to 94% | 91.2% |
| 3 | 90% ranges, each condition | 82% to 97% | 87.5% to 93.6% |
| 4 | Equal pairs given a winner | at most 4%, up to 5% | 2.7%, up to 3.5% |
| 5 | Named winners that are wrong | at most 2% | 0.7% |
| 6 | Gaps of 10 s or more named right | at least 85% | 99.6% |
| 7 | Races refused or miscounted | at most 3% | 1.3% |

The two shapes the engine had never met both held 91.9% of ranges.

Weak spots, all inside the rule:

- **Cycling** ranges hold 87.5%, so they are slightly too narrow.
- **Moved lines** hold 85.1% (2.3% of races). Those races had something go wrong with
  the recording, and the verdict there deserves less trust.
- **Gaps under a second** are named only 6.5% of the time, and 16.1% of those names are
  wrong. Nearly all such pairs are correctly called too close.

This shows the method works on the simulator's errors. Whether real watches and
phones err the same way is still untested, because there are no real recordings yet.

## 2026-12-24, entry 6: the pass rule for exam 3, before any tuning

Exam 2 passed, but three things were not good enough to launch, and the page will now
say a new kind of sentence ("Sunday wins 16 of 20"), which has never been tested.

### What will be changed after this entry

1. **Signal at the line.** Of exam 2's 19 wrong names, 16 came from recordings with jumps
   or dropouts, and many were confident: one said 5.6 to 12.5 s when the truth was 0.2 s.
   The engine will look at the signal around each line. Where it is poor it will widen
   the range, or decline to name a winner and say why.
2. **More certainty for small gaps.** Of 151 winners named by a stated gap under 2 s in
   exam 2, 24 were wrong or were really equal runs (16%).
3. **Cycling** ranges were too narrow (87.5%).
4. **Moved lines** held 85.1%, and the race didn't say it was less sure there.

### Pass rule for exam 3

Lines 1 to 7 of entry 1 stand as they are. These are added.

| # | Measure | Must be |
|---|---|---|
| 8 | Winners named by a stated gap under 2 s that are wrong, or were equal runs | at most 8% |
| 9 | 90% ranges, cycling | 87% to 95% |
| 10 | 90% ranges, races with a moved line | 85% to 97% |
| 11 | Stated odds against what happened, in each of six bands | within 7 points |

And one stop line, which is not a pass or a fail: if more than **55%** of real gaps are
called too close, work stops and the owner is told before anything else is built.

Why these numbers:

- **8:** half of what exam 2 scored. It uses the gap Trackr *states*, because that is all
  a person can see. Equal runs count against it. If fewer than 40 such winners are named,
  the line is reported as untested, so it can't be passed by never naming one.
- **9:** the same floor as everyone else. The top is a point higher because there are
  fewer rides.
- **10:** there will be only about 150 such pairs, so the figure is good to about 6 points.
- **11:** the bands are 50 to 60%, 60 to 70%, 70 to 80%, 80 to 90%, 90 to 99%, and 99% or
  more, by the odds given to the likelier run. In each, the average odds stated are
  compared with how often that run really was faster. Equal runs are left out, because
  neither was faster. A band holds a few hundred pairs, which come in groups from the same
  race, so it wobbles by about 3 points on its own.

### The exam

3,000 races on seeds beginning `exam-3`, run once on the commit that freezes the engine,
with two route shapes the engine has never been run on. Exams 1 and 2 are spent. They may
be looked at, but tuning uses seeds that begin `practice`.

## 2026-12-24, entry 7: what changed, and the engine frozen for exam 3

All of this was learned on `practice` seeds. The rule in entry 6 is unchanged.

**Where the confident mistakes came from.** Each recording now notes its own faults, and
those were compared with how wrong its line-to-line times were, on 5,209 attempts.

| Signal near either line | 90% ranges held | Errors over 3 times the claimed size |
|---|---|---|
| Clean for 30 s either side | 92.6% | 0.4% |
| A jump thrown out within 3 s | 80.7% | 5.6% |
| 8 or more fixes thrown out within 15 s | 70.4% | 12.3% |
| Silence only | 89% to 93% | 0% to 1.7% |

So silence does no harm, and jumps do nearly all of it.

**Changes**

1. **Doubt near jumps.** The engine usually deals with a jump well and now and then
   believes the wrong half of it. So near one, a few draws are moved a long way and the
   rest not at all. The more fixes were thrown out, and if a silence hides the return,
   the more draws move. The verdict says when a jump was near the line.
2. **A floor on timing** of 0.08 s for every crossing. Receivers trail by a varying amount
   and many clocks are rounded. A runner's position error hides this. A cyclist's didn't,
   which is why cycling ranges were too narrow.
3. **99.5% certainty**, not 99%, for stated gaps under 2 s and for races with a moved line.
   Verdicts also say when a line was moved.
4. **The flat 8% allowance is gone.** It was a guess spread over every race to cover for
   the jumps, which now have doubt of their own.

**Tried and rejected.** Refusing to name gaps below half a second did nothing: all 9 of
exam 2's wrong names were still there. A floor of 0.18 s made lap ranges far too wide
(96.9% held). 0.10 s was still too wide for laps.

**Last practice result**, 1,500 new races: ranges 91.4% (separate) and 91.9% (laps),
cycling 90.5%, moved lines 88.6%, equal runs given a winner 1.5%, none of 49 winners named
by under 2 s was wrong, odds within 4.1 points, 47.3% of real gaps too close to call. That
last figure was 42% in exam 2: being careful has a price, and this is it.

### The exam

`npx tsx scripts/evaluate.ts exam-3 3000 500`, run once on the commit that adds this
entry. The new shapes are a staircase of short blocks and a dumbbell, two loops joined by
a road run both ways.

## 2026-12-24, entry 8: exam 3 passed

All eleven lines pass, on 3,000 races the engine had never seen. The full output is in
[results/exam-3.txt](results/exam-3.txt). Everything here is simulated. No real recording
has been checked yet.

| Line | Result | Needed |
|---|---|---|
| 90% ranges, separate recordings | 91.9% of 3,441 | 87% to 94% |
| 90% ranges, laps | 93.3% of 5,928 | 87% to 94% |
| 90% ranges, each condition | 89.5% to 95.2% | 82% to 97% |
| Equal runs given a winner | 1.1% of 3,052, up to 1.6% | at most 4%, up to 5% |
| Named winners that are wrong | 0.1% of 3,440 | at most 2% |
| Gaps of 10 s or more named right | 97.7% of 1,653 | at least 85% |
| Races refused or miscounted | 1.2% of 3,000 | at most 3% |
| Winners named by under 2 s, wrong or equal | 4.5% of 67 | at most 8% |
| 90% ranges, cycling | 91.5% of 1,844 | 87% to 95% |
| 90% ranges, moved line | 88.6% of 211 | 85% to 97% |
| Stated odds against what happened | worst band 4.1 points out | within 7 |

**Too close to call: 45.5% of real gaps.** It was 42% in exam 2. The point at which to
stop and tell the owner was 55%.

**Against the simple method**, which subtracts recorded times at the nearest point. It
names a winner whenever the two times differ at all, which is 92% of real gaps. It has no
way to be careful, and equal runs are where that costs it most.

| | Trackr | Simple method |
|---|---|---|
| Real gaps given the wrong winner | 2 of 6,317 | 12.5% |
| Real gaps with no winner named | 45.5% | 7.8% |
| Equal runs given a winner | 1.1% | 78.0% |

**What this doesn't show**

- The small-gap line rests on 67 named winners. 3 of them were equal runs, and none
  named the slower run. The true rate could be a few points above the limit, and it would take many more races to rule that out.
- Lap ranges are a little wider than they need to be (93.3% held, close to the upper
  limit), so some laps are called too close that needn't be.
- Races on a simulator say how the engine does against the simulator's idea of GPS error.

## 2026-12-24, entry 9: saying how big a gap would have been enough

"Too close to call" now comes with the gap at which a winner would have been named. This is
the naming rule from entry 7 turned round, and changes no verdict: the possible gaps for that
pair at that line are slid along until the rule names someone, either way. Tests check that a
winner is named just above that gap and not just below it.

It is a **measured** gap. Two runs whose true gap is exactly that size would be named about
half the time, because the measurement itself is off by a second or so either way.

Files from many places are now sorted into routes before a race is set up. That uses the same
matching as before and changes nothing about a race once its recordings are chosen.
