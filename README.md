# Subtitle Translator for YouTube
*(YouTube için Altyazı Çevirmeni)*

Translates YouTube captions into your preferred language and overlays them seamlessly on the video player, even when YouTube's built-in auto-translate option is unavailable. Built for Chrome, Microsoft Edge, and Firefox (Manifest V3).

## Features

### Player Controls & Settings Panel
- **Player button:** A dedicated translation button sits directly next to the `CC` button in the YouTube control bar.
  - **Keyboard shortcut:** `Alt+Shift+T` toggles translation on/off (rebind it at `chrome://extensions/shortcuts`).
  - **Left click:** Toggles translation on/off instantly with an on-screen toast notification.
  - **Right click or Shift + click:** Opens the settings panel.
  - **Keyboard navigation:** Full support for `Esc` (closes menu or goes back), arrow keys, and `Enter`.
- **YouTube gear-style settings panel:** A multi-page floating menu modeled after YouTube's native player settings:
  - **Main menu:** Translation switch, a single status line (progress, errors with retry, active engine), original text and learning mode switches, and links to sub-pages.
  - **Target language:** Searchable list of 30+ languages.
  - **Translation engine:** Turn on "wait for translation" mode, or select your active provider (**Auto**, **Google Translate**, **Google Gemini**, **Groq**, or a **Custom OpenAI-compatible** endpoint). In Auto mode, the extension automatically prioritizes Gemini -> Groq -> Custom -> Google. When an engine is explicitly selected, the extension **does not silently fall back** on failure, giving you clear visibility into provider errors (quota, invalid key, or network issue).
  - **Transcript:** View all captions and their translations side-by-side in real time.
    - Instant text search across original and translated text.
    - Click any sentence to jump the video to that timestamp.
    - One-click copy all text to clipboard.
    - Download full transcript as `.srt` or `.txt` (with timestamps).
    - **Translate all:** Long videos are translated around the playback position to save quota; one click translates the rest, so exports are complete.
    - **Retranslate:** Translates the video again, ignoring the cached result.
    - Exports include the original text too when "Show original text" is on.
  - **Appearance:** Real-time subtitle styling customization:
    - Adjustable font size (60% to 200%).
    - Background box opacity (0% to 100%).
    - Text color presets (White, Yellow, Green, Cyan).
    - Original subtitle position (placed above or below translated text).
  - **Settings page:** API keys, the glossary and general settings open from the toolbar icon, or in a tab from the panel's Translation engine page.
  - The subtitle moves aside while the panel is open, so appearance changes are visible right away.
  - **Footer:** Installed version, keyboard shortcut and repository link.

### Translation & AI Engines
- **Works out of the box:** Default Google Translate endpoint requires no API keys or setup.
- **AI-powered translations:** Add your free **Google Gemini** ([aistudio.google.com/apikey](https://aistudio.google.com/apikey)) or **Groq** ([console.groq.com/keys](https://console.groq.com/keys)) key in the extension popup for higher-quality, natural translations.
- **Translation cache:** Already translated caption chunks are stored on your device and reused, so reopening a video costs no extra API calls or quota. A Google-translated chunk is not reused once you have a working AI key, so quality can improve later.
- **First-use tip:** A one-time hint explains that left click toggles translation and right click opens settings.
- **Context-aware translation (AI engines only):** Video title, channel name, a short description excerpt and neighbouring sentences are passed to Gemini/Groq to pick domain terminology and fix speech-recognition errors; never sent to Google Translate.
- **Gemini quality tiers:** Choose Fast, Balanced or Best for Gemini; if a model is unavailable or out of quota, the next one in the tier is tried.
- **Custom OpenAI-compatible provider:** Point the extension at any HTTPS `/chat/completions` endpoint (your own model server, a gateway, etc.). Chrome/Edge/Firefox ask you to grant access to that one address; nothing else is contacted.
- **Video summary (AI engines only):** Once per video, the AI writes a short summary (topic, domain, tone, key terms) from the title, channel, description and first sentences, and later translation requests carry it so terminology stays consistent. It runs in the background and never delays the first translated lines. The summary is cached on your device.
- **Glossary:** Add your own rules in the popup (`framework` keeps a term untranslated, `framework = Framework` forces a specific translation). Rules apply to AI engines.
- **Language per channel:** The target language you pick for a channel is remembered and applied automatically to that channel's other videos.
- **Automatic key validation:** When you paste an API key into the popup, it is immediately tested against the provider's API. Live status badges indicate `Valid`, `Invalid`, `Quota exceeded`, or `Network error`.

### Performance & Subtitle Engine
- **Sentence merging:** Caption fragments are reconstructed into complete, grammatically sound sentences based on punctuation and pauses before translation, avoiding choppy word-by-word outputs. Song lyrics (`♪` lines) and unpunctuated speech are split at sensible boundaries.
- **Resilient translation pipeline:** Batched requests with a shared Google rate limiter (queue, binary splitting on line-count mismatch, cooldown on HTTP 429/5xx), timeout protection, automatic 3-step retries that respect rate-limit cooldowns, automatic splitting when an AI response does not match the line count, and localized translation around the playback head (−1 min / +10 min) to conserve API quotas on long videos.
- **Language learning mode:** Shows the original line with clickable words. Clicking a word pauses the video and shows its meaning; `A` / `S` / `D` jump to the previous, current and next sentence. Off by default.
- **Movable subtitles:** Drag the subtitle up or down on the video; the position is remembered and can be reset on the Appearance page.
- **Works with YouTube's dual captions:** If YouTube also loads its own auto-translation, the extension keeps its translation and hides YouTube's.
- **Follows the CC button:** Turning captions off with YouTube's CC button (or `C`) hides the translation and pauses requests.
- **Smart idle / sleep mode:** Automatically sleeps when YouTube's native auto-translation is active or when the video's captions are already in the target language.
- **Comprehensive language support:** Over 30 target languages, with full Right-to-Left (Arabic, Hebrew, Persian) and CJK (Chinese, Japanese, Korean) layout, typography, and punctuation handling. Default target language matches your browser's UI language. The extension's own interface is available in English, Turkish, German, Spanish, French, Brazilian Portuguese, Russian and Arabic.
- **Privacy by design:** No server, no user accounts, no analytics, no tracking. API keys remain strictly local in `chrome.storage.local` ([PRIVACY.md](PRIVACY.md)).

## Installation

### Store Installations (Recommended)

| Store | Status | Link |
|---|---|---|
| **Firefox Add-ons (AMO)** | **Live** (v0.6.0) | [Install from Mozilla Add-ons](https://addons.mozilla.org/addon/subtitle-translator-youtube/) |
| **Microsoft Edge Add-ons** | **Live** (v0.5.1), v0.6.0 in review | [Install from Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/ohhflleelfaobkbkajkcbdofhmonokfh) |
| **Chrome Web Store** | Not yet available | Pending registration ($5 fee) |

*Store installations update automatically. Note: v0.6.0 will become available on the stores after the standard store review process.*

### Manual Installation (from GitHub Releases)

Download the latest release (`subtitle-translator-<version>.zip` for Chromium or `subtitle-translator-<version>-firefox.zip` for Firefox) from the [Releases](https://github.com/canbmaj7/subtitle-translator-for-youtube/releases) page.

- **Chrome / Edge / Brave / Opera / Vivaldi:**
  1. Extract the `.zip` file into a folder on your computer.
  2. Navigate to `chrome://extensions` (or `edge://extensions`).
  3. Turn on **Developer mode** (toggle in the top-right corner).
  4. Click **Load unpacked** and select the unzipped directory.

- **Firefox (140+):**
  - For regular daily use, install the official signed package directly from [Firefox Add-ons](https://addons.mozilla.org/addon/subtitle-translator-youtube/).
  - For development and temporary testing: Open `about:debugging` -> click **This Firefox** -> **Load Temporary Add-on...** -> select `subtitle-translator-<version>-firefox.zip`.

*(Manual installations do not update automatically.)*

## How It Works

- `inject.js` (MAIN world): Intercepts the player's internal `/api/timedtext` requests (as YouTube requires a `pot` token, fetching the caption URL externally returns empty) and enables subtitles if required.
- `sentences.js`: Parses `json3` caption events into word streams, merges them into full sentences using punctuation and pause detection, and calculates display segmentation.
- `transcript.js`: Extracts video metadata and handles transcript exporting (.srt and .txt formatting with timestamps).
- `scheduler.js`: Manages the translation queue, prioritizing chunks near the playback head, scheduling retries, and dispatching progress notifications.
- `background.js`: Coordinates translation providers (Google, Gemini, Groq), enforces request timeouts, validates API keys on input, and handles failover logic in auto mode. API keys are accessed solely by this service worker.
- `ui.js`: Renders the player control button (`TR`), toast notifications, handles keyboard shortcuts, and mounts the floating panel.
- `ui-pages.js`: Manages the YouTube gear-style panel architecture, navigation flow, main page, language selector, and engine selector with status badges.
- `ui-appearance.js`: Controls subtitle appearance options (font size range slider, background opacity slider, color presets, original line positioning).
- `ui-transcript.js`: Powers the in-panel transcript viewer with real-time search, click-to-seek, clipboard copy, and download actions.
- `wait.js`: Optional pause-and-wait feature that briefly pauses the video if translation has not completed yet.
- `popup.html`, `popup.js`, `popup.css`: Toolbar popup for entering API keys, automatic key validation, engine preferences, and general settings.
- `languages.js`: Supported language catalog, RTL/CJK directionality rules, and i18n helpers. Localization strings reside in `_locales/en` and `_locales/tr`.

## Development

Run tests and verification scripts:

```bash
node tests/engine.test.cjs      # Translation engines, fallbacks, and timeouts
node tests/sentences.test.cjs   # Sentence merging, alignment, and language heuristics
node tests/transcript.test.cjs  # Transcript parsing, timestamping, SRT/TXT export
node tests/ui.test.cjs          # UI state, badge mapping, appearance clamping, and i18n keys
node tests/scheduler.test.cjs   # Chunking and neighbouring-sentence context
node tests/cache.test.cjs       # Translation cache: keys, LRU eviction, engine quality rules
node tests/wait.test.cjs        # Wait-for-translation pause/resume rules
node tests/learn.test.cjs       # Learning mode and subtitle position helpers
node tests/e2e.cjs              # Real extension in a mock YouTube page (needs Playwright + Chromium)
node scripts/canary.cjs         # Live YouTube contract check (DOM markers, timedtext, extension button)
node scripts/check-store.cjs    # Manifest, icons, permissions, secrets, and store hygiene
bash scripts/package.sh         # Package for Chrome/Edge (dist/subtitle-translator-<version>.zip)
node scripts/build-firefox.cjs  # Package for Firefox (dist/subtitle-translator-<version>-firefox.zip)
```

CI runs unit tests, store checks, and mock E2E on every push and pull request. A scheduled daily canary workflow runs `node scripts/canary.cjs` against live YouTube to detect upstream DOM or caption API breakages, opening an issue if any contract assumption fails.

Browser testing is conducted with Playwright Chromium using the `--load-extension` flag (standard official Chrome 137+ ignores this flag in automated environments). When making code changes, click the refresh icon on `chrome://extensions` and reload the active YouTube tab.

Store submission guides: [`docs/store/`](docs/store/).

## Roadmap

- End-to-end automated testing and live Firefox testing
- Speech recognition (on-the-fly captioning for videos lacking native subtitles)
- Chrome Web Store release

## License

MIT License · [Privacy Policy](PRIVACY.md)
