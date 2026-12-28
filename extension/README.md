# Specsray - browser extension

Wraps `overlay.js` (the measurement overlay bookmarklet) in a WebExtension.
Click the toolbar icon to inject and toggle the overlay on the active tab.

`overlay.js` in this folder is a generated copy of the root `overlay.js` -
don't edit it directly. Regenerate it with `node extension/build.mjs` (also
runs automatically as part of the root `node build.mjs`).

## Releasing

1. In a pull request, raise `version` in `manifest.json`, then merge it.
2. Tag the merge commit and push the tag:

   ```sh
   git switch main && git pull
   git tag v1.2.3 && git push origin v1.2.3
   ```

The Release workflow runs the tests, builds both zips, adds them to a GitHub
release, and submits them to Firefox Add-ons and the Chrome Web Store. Each
store then reviews the version before users get it.

If one store fails because of something outside the repo, such as a wrong secret
or an outage, fix that and rerun just that job. A rerun uses the tagged commit,
so if the fix needs a commit, release it as a new patch version with a new tag.

To test the Chrome secrets without submitting anything, run the
**Check Chrome access** workflow from the Actions tab.

It needs these repository secrets:

| Secret | Where it comes from |
| --- | --- |
| `WEB_EXT_API_KEY` | "JWT issuer" on the [Firefox Add-ons API keys page](https://addons.mozilla.org/developers/addon/api/key/) |
| `WEB_EXT_API_SECRET` | "JWT secret" on the same page |
| `CHROME_PUBLISHER_ID` | **Publisher > Settings** in the [Chrome developer dashboard](https://chrome.google.com/webstore/devconsole) |
| `CHROME_SERVICE_ACCOUNT_KEY` | The whole JSON key file of a Google Cloud service account ([setup steps](https://developer.chrome.com/docs/webstore/service-accounts)). Its project needs the Chrome Web Store API enabled, and its email must be added under **Account** in the dashboard. |

## Install in Chrome (or any Chromium browser)

1. Go to `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this `extension/` folder.
4. Pin the "Specsray" icon and click it on any page to toggle the overlay.

## Install in Firefox (temporary, for testing)

1. Go to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `manifest.json` inside this `extension/` folder.
4. The extension is removed automatically when Firefox restarts - reload it here again next session.

## Making it permanent in Firefox

Release and Beta Firefox require every add-on to be signed by Mozilla since
Firefox 48; the old `xpinstall.signatures.required` toggle in `about:config`
no longer bypasses this on those channels. Two real options:

- **Firefox Developer Edition or Nightly**: these builds still honor
  `xpinstall.signatures.required = false` in `about:config`, so you can load
  an unsigned build permanently there.
- **Self-distribute a signed build**: run `npx web-ext sign --source-dir extension/`
  (needs a free AMO API key/secret from https://addons.mozilla.org/developers/addon/api/key/).
  This uploads to Mozilla for automated signing and produces a `.xpi` you can
  install permanently in any Firefox channel via drag-and-drop or
  `about:addons`.

For day-to-day development, the temporary-add-on route above is simplest -
just note it needs reloading each time Firefox restarts.
