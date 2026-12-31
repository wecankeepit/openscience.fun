/** Settings of the shared prompt box. What differs per host is in ../site.json, which build.mjs copies here. */
const site = require('./site.json');

module.exports = {
  site: { address: site.address, label: new URL(site.address).host, origins: [site.address, ...(site.also || [])], back: '/', apart: true },
  marks: { ip: 'your-project-id-ip', work: 'openscience.fun', seal: 'your-project-id-seal' },
  secrets: ['OPENROUTER_SEAL'],
  limits: site.limits,
  ...(site.gateway ? { gateway: site.gateway } : {}),
  copilot: { clientId: '' },
  web: { agent: 'your-project-id/1.0 (https://wecankeepit.org)' },
  box: {
    // The sealing words are in functions/.env, not in Secret Manager.
    secrets: [],
    ...(site.database ? { database: site.database } : {}),
    ...(site.report ? { report: site.report } : {}),
    // Only code. No list of cases, and no report, is in the public repository or reaches a model.
    source: { repo: 'wecankeepit/openscience.fun', files: /^(README\.md|firebase\.json|firestore\.rules|notebook\/openscience_fun\.ipynb|public\/(app\.js|index\.html|styles\.css))$/ },
    about: `The site sets up a comparison of how AI models and a radiologist read the same CT scan of the abdomen. A visitor chooses a case and the reports to make; the work itself runs in the \
visitor's own Google Colab notebook, with the visitor's own API keys and their own signed agreement for the scans. The site holds no scan and no original report, and never sees a key. It is \
for research, not for care: nothing here is medical advice. The code is at github.com/wecankeepit/openscience.fun. Contact: ionoff.com@proton.me.

Parts of the page: 1 Select, a field that filters the cases; 2 Configure, which AI models write a report (Closed LMM 1 or 2, and a human/machine hybrid), with advanced settings for slices, planes and \
CT windows; 3 Prerequisites, a Google account, the data provider's research use agreement and the keys the choice needs; 4 Launch notebook, which opens Colab and shows a session token to paste \
into its first cell; 5 References. Steps 2 to 4 are pale until a case is chosen. You don't see which case is chosen, nor the list, and can't press anything for the visitor.`,
    look: 'Colors are variables on :root: --bg, --bg-surface, --bg-elevated, --border, --text, --text-muted, --text-subtle, --accent, --green; typefaces --sans and --mono. A step is .step, its number .step-number; the bar at the top is .app-header.',
  },
};
