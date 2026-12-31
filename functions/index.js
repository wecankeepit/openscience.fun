/** The site's one function: the prompt box at the foot of the page. */
const { onRequest } = require('firebase-functions/v2/https');
require('firebase-admin').initializeApp();

const site = require('./wikiware/site');
exports.openscienceBox = onRequest(site.options, site.handler);
