import { EXAM } from '../exam';
import { Evidence } from '../parts/Evidence';
import { Footer, Header } from '../parts/Page';

export function Method() {
  const { ranges, far, small, real } = EXAM;
  return (
    <>
      <Header title="How it works" />
      <main className="words">
        <section>
          <h2>Two runs, one second apart</h2>
          <p>Your watch says Sunday was a second faster than Tuesday. But GPS puts you a few metres from where you really are, and a few metres is about a second of running. The watch doesn’t know which side of the line you were on.</p>
          <p>Trackr works out how much of the gap GPS error could explain. If that is all of it, nobody wins.</p>
        </section>

        <section>
          <h2>What it does with your files</h2>
          <ol>
            <li>
              <strong>Cleans.</strong> Places you couldn’t have reached in the time are thrown out. No position is ever moved or made up.
            </li>
            <li>
              <strong>Finds the shared route.</strong> No map is involved. The route is the middle line through all your attempts. If one recording goes round and round, it is split into laps.
            </li>
            <li>
              <strong>Models the error.</strong> GPS error drifts. If it is four metres out now, it will be about four metres out a second later. Treating every position as a fresh, separate measurement would make Trackr far too sure of itself, so it doesn’t.
            </li>
            <li>
              <strong>Reads each recording 500 ways.</strong> Each is a complete run that fits what the GPS recorded. Every one crosses the line at a slightly different time, and those times are the streak.
            </li>
            <li>
              <strong>Compares them way by way.</strong> Laps from one recording share some of their error, and what they share cancels out of the gap.
            </li>
          </ol>
          <p>A winner is named only when they are ahead in at least 99% of the ways, or 99.5% when the gap is under two seconds. “16 of 20” is the same count in smaller numbers.</p>
        </section>

        <section>
          <h2>Does it work?</h2>
          <p>On simulated races, yes. On real laps, nobody knows yet. That check needs recordings made with a stopwatch, and it hasn’t been done.</p>
          <p>The simulator gives runs with known true times and spoils them the way GPS does: drift, jumps, silences, tall buildings, pauses and uneven timing. The rules for passing were written down before each exam. The first exam failed on one rule of seven, because one short recording could stop a whole race. The third is the one reported here, on races the method had never seen.</p>
          <Evidence />
          <ul>
            <li>
              Its 90% ranges held the true gap {ranges.separate}% of the time for separate recordings and {ranges.laps}% for laps.
            </li>
            <li>
              When the true gap was ten seconds or more, it named the right winner {far.named}% of the time.
            </li>
            <li>When it says 16 of 20, that should come true about 16 times in 20. The chart shows how close it came.</li>
          </ul>
          <Odds />
        </section>

        <section>
          <h2>Where it’s weak</h2>
          <ul>
            <li>
              <strong>It has only been tested on made-up GPS.</strong> Real watches may err in ways the simulator doesn’t.
            </li>
            <li>
              <strong>Small gaps.</strong> Of {small.of} winners named by less than two seconds, three were really equal runs. That is {small.wrong}%, and with so few the true rate could be higher.
            </li>
            <li>
              <strong>It is careful.</strong> {real.tooClose}% of real gaps were called too close, most of them small.
            </li>
            <li>
              <strong>Jumps near the line.</strong> A receiver that leaps just as you cross leaves more doubt, and the page says so.
            </li>
            <li>
              <strong>Recordings that stop early.</strong> The line moves in to ground that everyone covered. Trackr asks for more certainty there, and says that too.
            </li>
          </ul>
        </section>

        <section>
          <h2>Why it looks like this</h2>
          <p>
            A photo-finish camera doesn’t take a picture of the race. It looks through a narrow slit at the finish line and nothing else, and lays each instant beside the one before. So its picture shows time from side to side, not space, which is why runners in it look stretched. There is more at Wikipedia under <a href="https://en.wikipedia.org/wiki/Photo_finish">photo finish</a> and <a href="https://en.wikipedia.org/wiki/Strip_photography">strip photography</a>.
          </p>
          <p>Trackr’s strip works the same way, but it is calculated from GPS. It is not a photograph. The page stays white in every theme because the white is the gap.</p>
        </section>

        <section id="privacy">
          <h2>Your files</h2>
          <ul>
            <li>They are read and saved in this browser. No part of Trackr sends them anywhere, and the page is served with a rule that stops it contacting any other site.</li>
            <li>There is no background map. Loading one would tell a map service roughly where you ran.</li>
            <li>Shared pictures leave the route out. If you add it, the road near each start and end is hidden unless you choose to show it.</li>
            <li>The company that hosts this site can see that your device opened it, as with any site.</li>
            <li>Clearing this browser’s data deletes your recordings, and some browsers do that by themselves when a site isn’t visited for a while. Keep a backup.</li>
          </ul>
          <p>
            Trackr is built with other people’s open work. <a href="/licences.txt">Their licences are here.</a>
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}

/** What was said against what happened. On the diagonal, the odds are exactly right. */
function Odds() {
  const side = 260;
  const at = (v: number) => ((v - 50) / 50) * side;
  return (
    <figure className="odds">
      <svg viewBox={`-44 -12 ${side + 64} ${side + 56}`} role="img" aria-label={EXAM.odds.map((o) => `Said ${o.said.toFixed(0)}%, happened ${o.happened.toFixed(0)}%`).join('. ')}>
        <path d={`M0 0V${side}H${side}`} fill="none" stroke="#10131c" strokeWidth="2" />
        <path d={`M0 ${side}L${side} 0`} stroke="#9aa2b1" strokeWidth="2" strokeDasharray="5 5" />
        {[50, 75, 100].map((v) => (
          <g key={v} fontSize="13" fontWeight="600" fill="#10131c">
            <text x={at(v)} y={side + 18} textAnchor="middle">
              {v}%
            </text>
            <text x="-8" y={side - at(v) + 4} textAnchor="end">
              {v}%
            </text>
          </g>
        ))}
        {EXAM.odds.map((o) => (
          <circle key={o.said} cx={at(o.said)} cy={side - at(o.happened)} r="7" fill="#1fb4ff" stroke="#10131c" strokeWidth="2" />
        ))}
        <text x={side / 2} y={side + 38} textAnchor="middle" fontSize="13" fontWeight="600">
          How sure Trackr said it was
        </text>
      </svg>
      <figcaption>Up the side: how often that run really was faster. On the dashed line, the odds are exactly right. The furthest point is 4.1 points off it. Simulated races.</figcaption>
    </figure>
  );
}
