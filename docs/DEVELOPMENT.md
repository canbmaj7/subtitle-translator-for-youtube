# Development

Plain JavaScript, Manifest V3, no build step and no runtime dependencies.

## Source map

- `inject.js` (MAIN world): Intercepts the player's internal `/api/timedtext` requests (as YouTube requires a `pot` token, fetching the caption URL externally returns empty) and enables subtitles if required.
- `sentences.js`: Parses `json3` caption events into word streams, merges them into full sentences using punctuation and pause detection, and calculates display segmentation. `applyParts` maps AI output back onto word timings.
- `transcript.js`: Extracts video metadata and handles transcript exporting (.srt and .txt formatting with timestamps).
- `scheduler.js`: Manages the translation queue, prioritizing chunks near the playback head, scheduling retries, and dispatching progress notifications.
- `background.js`: Coordinates translation providers (Google, Gemini, Groq), enforces request timeouts, validates API keys on input, and handles failover logic in auto mode. API keys are accessed solely by this service worker.
- `ui.js`: Renders the player control button (`TR`), toast notifications, handles keyboard shortcuts, and mounts the floating panel.
- `ui-pages.js`: Manages the YouTube gear-style panel architecture, navigation flow, main page, language selector, and engine selector with status badges.
- `ui-appearance.js`: Controls subtitle appearance options (font size, background opacity, color presets, position reset).
- `ui-transcript.js`: Powers the in-panel transcript viewer with real-time search, click-to-seek, clipboard copy, and download actions.
- `wait.js`: Optional pause-and-wait feature that briefly pauses the video if translation has not completed yet.
- `popup.html`, `popup.js`, `popup.css`: Toolbar popup for entering API keys, automatic key validation, engine preferences, and general settings.
- `languages.js`: Supported language catalog, RTL/CJK directionality rules, and i18n helpers. Localization strings reside in `_locales/` (8 languages).
- `learn.js`: Language learning mode (clickable words, meaning lookup, A / S / D sentence navigation).
- `drag.js`: Dragging the subtitle up and down.
- `cache.js`: On-device translation cache.


## How AI translation works

When captions have word timings, AI engines receive a whole passage and return subtitle parts: `{"parts": [{"src": "…", "tr": "…", "end": false}]}`. `src` repeats the source words the part translates. `parseParts` in `background.js` finds those words in the passage, which gives each part its exact timing and tolerates small copying mistakes; `end` closes a sentence. If the reply does not match the passage, the request falls back to line-by-line translation, which is also what Google Translate uses.

Passages are translated in parallel, so a sentence can be cut at the border between two of them. The model then copies the missing words from the next passage into `rest`; `parseParts` checks them and marks the last part with `end: false`. Once both passages are done, the scheduler sends the two halves again as one small request (a "seam") and replaces them.

A one-time summary request also returns a list of key terms in the target language. Passages more than 30 seconds ahead wait up to 6 seconds for it, so terms stay consistent.

## Tests and packaging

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
node scripts/live-test.cjs groq   # Real Gemini/Groq check; asks for the key, never stores it
node scripts/check-store.cjs    # Manifest, icons, permissions, secrets, and store hygiene
bash scripts/package.sh         # Package for Chrome/Edge (dist/subtitle-translator-<version>.zip)
node scripts/build-firefox.cjs  # Package for Firefox (dist/subtitle-translator-<version>-firefox.zip)
```

CI runs unit tests, store checks, and mock E2E on every push and pull request. A scheduled daily canary workflow runs `node scripts/canary.cjs` against live YouTube to detect upstream DOM or caption API breakages, opening an issue if any contract assumption fails.

Browser testing is conducted with Playwright Chromium using the `--load-extension` flag (standard official Chrome 137+ ignores this flag in automated environments). When making code changes, click the refresh icon on `chrome://extensions` and reload the active YouTube tab.

Store submission guides: [`docs/store/`](store/).
