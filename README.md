# openscience.fun

**Paint the target first.** Decide what counts before anyone looks: the same fixed questions go to a person's report and to an AI model's, and the two are compared finding by finding, using open research data.

You pick a case on a small web page, choose a model and open a notebook in Google Colab. The notebook fetches that one scan, has the model read it against a checklist, writes a report with page references to the images, and compares it with the human report. It can also judge each difference against the images and build a combined report from the better parts of both.

**This is a research tool. It is not medical software and must not be used for anyone's care.**

## What's here

| Folder | What it does |
|---|---|
| `public/` | The web page: find a case, choose settings, start a session. Plain HTML, CSS and JavaScript |
| `notebook/` | The Colab notebook: scan to images, images to report, comparison, combined report |
| `functions/` | The server part of the prompt box at the foot of the page |
| `annotations.json`, `story.parts.json` | How the site came to be, shown behind small question marks, and where each mark stands |
| `build.mjs`, `site.json` | Make `dist/`, the folder that goes online |
| `firestore.rules` | Lets a session be opened only by someone who has its token |

## What's not here

No scans, reports, case titles or dataset IDs are included. The data has its own terms, and you need to agree to them yourself.

- **The dataset.** The notebook is written for Stanford's [Merlin abdominal CT dataset](https://stanfordaimi.azurewebsites.net/datasets/60b9c7ff-877b-48ce-96c3-0194c8205c40). Sign its agreement, then paste your own download link into the notebook.
- **The case list.** `public/case_index.json` holds three made-up entries. Replace it with your own list.
- **The checklist.** The notebook has seven sample questions. For a serious run, write your own list in the same format.

Before you use real reports, check that your data agreement lets you send them to the model providers you choose.

## Set it up

1. Create a [Firebase](https://firebase.google.com) project with Hosting and Firestore. Put its ID in `.firebaserc`, and its web settings at the top of `public/app.js`.
2. In `notebook/openscience_fun.ipynb`, replace `your-firebase-web-api-key` and `your-project-id` with the same values.
3. Upload the notebook to Google Drive, share it, and put its ID in `COLAB_NOTEBOOK_URL` in `public/app.js`.
4. For the comparison step, deploy [hilink](https://github.com/wecankeepit/hilink) and put its address in `CONTRASTR_API` in the notebook. Without it, the notebook still writes the AI report.
5. Run `node build.mjs`, then `npx firebase-tools deploy --only hosting,firestore`.

**The prompt box** at the foot of the page is optional; with an empty `server` in `site.json` it is left out. To have it, put your site's address and `https://us-central1-your-project.cloudfunctions.net/openscienceBox` in `site.json`, put `OPENROUTER_SEAL=` and 64 random hexadecimal characters in `functions/.env`, run `npm --prefix functions install` and `node build.mjs`, and deploy everything. It works with a visitor's own OpenRouter account, and with free AI if your own bloomwinnow is named under `gateway`. The case that is chosen and the list of cases are never sent.

You can also skip the web page: set `OS_CASE_ID` in the notebook's second code cell to the dataset's own ID and run it from there.

## Keys

The notebook reads your OpenAI, Google AI and OpenRouter keys from Colab Secrets. The web page never saves a key. The comparison step sends your OpenRouter key and both reports to the hilink address you set, so use one you run yourself.

## Adapting it

The same steps work for other scans: change the download cell, the checklist and the CT windows. The comparison half needs only two pieces of text.

## References

- [doi.org/10.1038/s41586-026-10181-8](https://doi.org/10.1038/s41586-026-10181-8)
- [arXiv:2511.17803](https://arxiv.org/abs/2511.17803)
