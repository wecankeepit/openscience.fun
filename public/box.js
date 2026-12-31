// The shared prompt box at the foot of the page. build.mjs puts in the address of its function.
import { startSite } from './wikiware/site.js';
import { BLOOMWINNOW } from './wikiware/account.js';

startSite({
  name: 'openscience.fun',
  server: '@SERVER@',
  apart: true,   // the function is in another Firebase project than the page
  gateway: BLOOMWINNOW,
  tab: BLOOMWINNOW.tab,
  story: '/story.json',
  suggestions: ['What does the notebook do with a case?', 'What do I need before I can start?', 'Make the steps larger'],
});
