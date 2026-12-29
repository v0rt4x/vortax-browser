<div align="center">

# VORTAX

**A private, fast, beautiful Windows browser.**

Built on Electron + Chromium. Anonymous browsing with a bundled hidden network, a powerful ad & tracker blocker, a full YouTube enhancement suite, one-click import from any major browser, and automatic updates.

</div>

---

## Why VORTAX

VORTAX is a desktop browser for people who want privacy without the hassle — it hides your connection on demand, blocks ads and trackers out of the box, and brings everything over from your old browser so it feels like you never left. Underneath it's Chromium, so sites, extensions and web apps just work.

## Features

### 🕵️ Privacy & anonymity
- **Hidden mode** — routes all traffic through a **bundled Tor network** (no setup, no separate app). Connects automatically and swaps your exit IP on demand, like a built-in VPN.
- **Fast mode** — direct connection for full speed. Sites see your real IP; WebRTC does not add any other address.
- **Proxy mode** — bring your own SOCKS/HTTP proxy.
- **Anti-fingerprinting** — spoofs timezone, language, user-agent and client-hints so your real location and setup stay hidden.
- **Password manager**: master password with recovery code, auto-lock, passwords, cards, personal details and notes, strong password generator, 6-digit authenticator codes, password health and leak check, fills under the sign-in field, locked backups.
- **WebRTC leak protection**, and **no telemetry**.

### 🛡️ Ad & tracker blocking
- High-performance blocker powered by the Ghostery/uBO engine with cosmetic filtering.
- **Resists anti-adblock** walls, toggleable per your preference (on by default).
- Blocks ads, trackers and annoyances site-wide for a faster, cleaner web.

### ▶️ YouTube enhancement suite
Turn YouTube into a premium experience:
- **Ambient light**: light around the player, drawn in sync with every video frame. An **automatic mode** reads the scene, or set it yourself: four looks, brightness, reach, softness, colour, colour change and pulse with the music.
- **SponsorBlock** — auto-skip sponsors and intros.
- Playback speed, quality lock (up to the highest YouTube offers without Premium), loop & **A–B repeat**, pop-out **picture-in-picture**, **sleep timer**, **audio-only** mode.
- **Volume boost**, **equalizer** (bass / voice / music / night), per-video picture filters.
- **Stable volume**, **voice boost** and **subtitles**.
- Dark theatre mode, focus mode, hide end-cards / Shorts.

### 🎬 Player tools on other sites
A button appears in the address bar when a page plays video: stable volume, voice boost, volume boost, ambient light, subtitles, sleep timer, speed, loop and pop-out. Sound and light choices are remembered per site. Subtitles and quality depend on the player: when it does not offer them to the browser, use its own button. Sound tools are switched off where using them would mute the video.

### 🧩 Extensions
- Install from the **Chrome Web Store** and load local **`.crx`** files — your favourite extensions, just like Chrome.
- **Extensions menu** on the toolbar: open, pin, unpin, change options or remove each one.

### 🧰 PDF, audio and video tools
Everything runs on your PC; no file is uploaded.
- **PDF**: merge, split, organize, compress, repair, OCR (English, French, Arabic), edit, sign, watermark, rotate, crop, page numbers, forms, protect, unlock, redact, compare, summarize, PDF/A, scan with your phone.
- **Convert PDFs** to and from Word, PowerPoint, Excel and pictures, to Markdown, and from web pages. Office files use Microsoft Office when it is installed, and a simpler built-in converter when it is not.
- **Audio and video**: MP4, WebM, MOV, MKV, GIF, MP3, M4A, WAV and OGG, with cutting, resizing and a size limit. AVI, WMV and FLV cannot be read.
- **Workflows**: several tools in a row, saved for next time.

### 👤 VORTAX account (optional)
Your settings, bookmarks, passwords and extensions come back after a reinstall or on another PC. They are locked on your PC before they are sent, so the server cannot read them. Only a name and a password, no email.

### 📥 Bring over your old browser
One-click import from **Opera GX, Opera, Chrome, Edge, Brave, Vivaldi, Chromium and Firefox**:
- Bookmarks & folders, history, pinned tabs, search engine, downloads folder, zoom levels, extensions, saved passwords, and real site icons.
- **Sign-ins too**, from Opera GX, Opera, Firefox and other browsers that do not lock them. Close the other browser first. Recent Chrome and Edge lock sign-ins to themselves, so from those you sign in once to each site.

### 🎨 Design & experience
- Dark, light or same-as-Windows look, with smooth animations and an **opening intro animation**.
- **Modern synthesized interface sounds** for typing, tabs and actions, or **upload your own** for each of them.
- **Mods**: one click changes colours, background and sounds. Save your own look as a mod and share it as a file.
- **Page tweaks**: slim scrollbars, warm evening light, calm pages and your own CSS per website.
- **Settings with search**, in clear sections.
- Built-in **side panel** for your apps (WhatsApp, Telegram, Discord, Instagram, Spotify, ChatGPT, Claude and more) with real logos. Open several at once and drag their edges to resize.
- **New tab page you control**: clock, weather and news for your IP's location or a place you choose, your own shortcuts, and thirteen backgrounds including your own picture or colour.
- **14 themes**, plus your own main, second and window colour.
- **A menu of its own**: the logo opens a tab, your places circle around it, and typing finds any action.
- **Split view your way**: up to six pages at once, side by side, stacked, in a grid or with one large. Choose which tabs, drag them to swap places and drag the edges to resize.
- **Workspaces**: rest the mouse on one to see pictures of its tabs, right-click it to close them all.
- **Screen recorder**: record a tab, a window or the whole screen, with sound and your microphone, at 30 or 60 frames a second. Pause any time; videos go to `Videos\VORTAX`.
- **Search engine of your choice**: Google, Bing, DuckDuckGo, Startpage, Yahoo, Ecosia, Qwant, Yandex or any address you add.
- **Links ready before you click** in Fast mode: resting on a link opens the line to that site.
- Bookmarks bar, downloads manager, per-site zoom.

### 🔄 Automatic updates
- Self-updates in the background from GitHub Releases — see [`RELEASING.md`](RELEASING.md).

## Install

Download the latest **`VORTAX-Setup-x.y.z.exe`** from the [Releases page](https://github.com/v0rt4x/vortax-browser/releases) and run it. The installer also offers [VORTAX Downloader](https://github.com/v0rt4x/vortax-downloader); untick the box if you do not want it.

> The installer is currently unsigned, so Windows SmartScreen shows a warning on first run — click **More info → Run anyway**. Installing to a drive with free space (e.g. `D:`) is recommended.

## Build from source

Requires [Node.js](https://nodejs.org) (LTS) on Windows.

```bash
npm install        # install dependencies
npm start          # run VORTAX in development
npm test           # build + run the test suite
npm run dist       # build the Windows installer into dist/
```

Publishing a new release (version bump + upload) is documented in [`RELEASING.md`](RELEASING.md).

## Privacy note

VORTAX is built for privacy, but no tool is magic:
- **Hidden mode** hides *who* you are, not the fact that you're using a hidden network — public exit nodes are detectable as Tor, and sites may flag or block them. For a hidden-and-undetectable IP, use **Fast mode with a VPN**.
- Google does not allow password sign-in in browsers built on an app framework, and VORTAX is one. Sign in to Google in another browser, close it, then import your sign-ins. Chrome and Edge lock theirs, so this works from Opera GX, Opera or Firefox. Google may still ask you to sign in again later.
- Some services also refuse sign-ins over the hidden network; use Fast mode for those.

**VORTAX account:** used only if you create one. The server (Cloudflare) keeps your account name, the names of your signed-in PCs and one locked parcel, and sees the IP you connect from.

**What the new tab page contacts:** weather comes from Open-Meteo, which gets your place rounded to about 10 km. Headlines come from Google News, or BBC News if that does not answer. Your place is looked up from your IP by ipwho.is. These requests use the same route as your browsing, are skipped in private windows, and weather and news can be turned off under *Customise*.

## License

Third-party components are listed in [`build/licenses/third-party.txt`](build/licenses). This project bundles Tor, the Ghostery adblocker engine, Electron/Chromium and other open-source software, each under its own license.

---

<div align="center">
Made with care. Not affiliated with any other browser or network.
</div>
