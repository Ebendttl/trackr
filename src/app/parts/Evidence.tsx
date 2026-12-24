import { EXAM } from '../exam';

/** The comparison, always with what it cost to be careful, and always marked as simulated. */
export function Evidence() {
  const { equal, real, races } = EXAM;
  return (
    <div className="evidence">
      <div className="scroll">
        <table>
          <caption>Results from {races.toLocaleString('en-GB')} simulated races, where the true times are known. No real laps have been checked yet.</caption>
          <thead>
            <tr>
              <td />
              <th scope="col">Trackr</th>
              <th scope="col">Subtracting the times</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Two equal runs, but a winner named</th>
              <td>{equal.trackr}%</td>
              <td>{equal.simple.toFixed(0)}%</td>
            </tr>
            <tr>
              <th scope="row">A real gap, but the wrong winner named</th>
              <td>
                {real.trackrWrong} in {real.pairs.toLocaleString('en-GB')}
              </td>
              <td>{real.simpleWrong}%</td>
            </tr>
            <tr>
              <th scope="row">A real gap, but no winner named</th>
              <td>{real.tooClose}%</td>
              <td>{real.simpleNone}%</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Subtracting names a winner whenever two recorded times differ at all, so it does badly on equal runs. Trackr pays for its care in the last row: it calls nearly half of real gaps too close.
      </p>
    </div>
  );
}
