# Releasing VORTAX (free auto-updates via GitHub Releases)

VORTAX already has the updater built in. Turning it on is just hosting the files
on GitHub Releases, which is free. electron-updater reads `latest.yml` from the
newest release and updates every installed copy.

## One-time setup
1. Create a **public** GitHub repo named `vortax-browser` (any name works; match it below).
2. In `package.json` → `build.publish`, replace `YOUR_GITHUB_USERNAME` with your
   GitHub username (and `repo` if you used another name).
3. Create a token at https://github.com/settings/tokens → "Generate new token
   (classic)" → tick **repo** → copy it.

## Each release
1. Bump `version` in `package.json` (e.g. 1.0.1). The number must go **up** every time.
   The installer fetches VORTAX Downloader from `DL_URL` in `build/installer.nsh`. Keep that release online, or point it at a newer one.
2. Build and publish in one step (PowerShell):

   ```powershell
   $env:GH_TOKEN = "your-token-here"
   npm run release
   ```

   This builds the installer and uploads `VORTAX-Setup-<version>.exe`,
   `latest.yml` and the `.blockmap` to a GitHub release automatically.

   No token / prefer manual? Run `npm run dist`, then on the repo's Releases page
   create a release tagged `v<version>` and upload those three files from `dist/`
   by hand. (`latest.yml` is the important one — it's how installed copies find the update.)

## What users see
Installed copies check a few hours after launch and every 4 hours. When a newer
version is found it downloads in the background (through the hidden route too),
then offers "Restart now" / "When I close VORTAX". Settings → Updates has a
"Check now" button and shows progress.

Notes
- Keep releases **public** so the updater can read them without a login.
- The installer is unsigned, so the very first install shows a SmartScreen warning
  (More info → Run anyway). Updates after that are silent.
- Don't delete old releases that people may still be updating from in a chain; just
  keep publishing newer ones.

## Account server

`server/index.php` is the whole server (PHP 8 with pdo_sqlite, HTTPS only). Upload it as `index.php` of its own site; it makes `vortax-data/` beside the public folder, never inside it. Put its address in `ACCOUNTS` in `src/main.js`. While that is empty, the account button is hidden. Back up `vortax-data/accounts.db`: it holds every account, locked.
