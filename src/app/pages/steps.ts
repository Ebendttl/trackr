/** The test guide's steps. tests/e2e/guide.spec.ts does every one of them in a real browser. */
export interface Step {
  id: string;
  do: string;
  expect: string;
  link?: { to: string; name: string };
  files?: boolean;
}

export const FILES = [
  { file: 'park-1-dec.gpx', name: 'Park, 1 December' },
  { file: 'park-3-dec.gpx', name: 'Park, 3 December' },
  { file: 'park-6-dec.gpx', name: 'Park, 6 December' },
  { file: 'ten-laps.gpx', name: 'Ten laps' },
  { file: 'broken.gpx', name: 'A broken file' },
] as const;

export const STEPS: Step[] = [
  { id: 'race', do: 'Open the race and watch it to the end.', expect: 'Three runners go round a loop. The road straightens, the line sweeps the page, and each runner stretches into a streak. It ends with “Sunday beat Tuesday by 9.0 seconds”.', link: { to: '/', name: 'Open the race' } },
  { id: 'close', do: 'Under “Sunday against”, choose Thursday.', expect: 'Blue and yellow mix to green. The page says “Too close to call”, how big a gap would have been enough, and that Sunday wins 16 of 20.' },
  { id: 'line', do: 'Drag the line control to the middle of the route.', expect: 'The strip changes as you drag. The words say who was ahead at that point, not who won.' },
  { id: 'keys', do: 'Select the line control and press the left arrow key, then End.', expect: 'The line moves 10 metres back, then returns to the finish.' },
  { id: 'laps', do: 'Choose “Ten laps”, then pick any lap from the list.', expect: 'Only the two laps being compared have colour. The rest stay grey beside the clock.', link: { to: '/?race=ten', name: 'Open ten laps' } },
  { id: 'share', do: 'Choose Share, then save the picture.', expect: 'A picture with the strip and the verdict in words. It is marked “Simulated race” and shows no route.' },
  { id: 'files', do: 'Save the three park files below, then add them all together on “Your runs”.', expect: 'They are found to share one route and race straight away. The race is still marked as simulated, because the files say so.', link: { to: '/runs/', name: 'Open your runs' }, files: true },
  { id: 'broken', do: 'Add the broken file.', expect: 'It is refused with a reason you can act on. Nothing else changes.' },
  { id: 'reload', do: 'Close the page, then open “Your runs” again.', expect: 'Your recordings are still there.', link: { to: '/runs/', name: 'Open your runs' } },
  { id: 'offline', do: 'Turn on flight mode and open the race again.', expect: 'Everything still works, including races between your own files.', link: { to: '/', name: 'Open the race' } },
  { id: 'delete', do: 'On “Your runs”, delete everything.', expect: 'It asks first. Afterwards the list is empty, and stays empty when you reload.', link: { to: '/runs/', name: 'Open your runs' } },
];
