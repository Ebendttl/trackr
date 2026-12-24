import type { ReactNode } from 'react';
import { Guide } from './Guide';
import { Home } from './Home';
import { Method } from './Method';
import { Missing } from './Missing';
import { Runs } from './Runs';

/** Every page, by the name on its <div id="root">. The build draws each one into its HTML file. */
export const PAGES: Record<string, () => ReactNode> = {
  home: () => <Home />,
  runs: () => <Runs />,
  method: () => <Method />,
  guide: () => <Guide />,
  missing: () => <Missing />,
};
