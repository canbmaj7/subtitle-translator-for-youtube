# Firefox Add-ons (AMO) — Submission Guide

**Status (2026-12-30):** v0.9.1 submitted (v0.9.0 live) on [Firefox Add-ons (AMO)](https://addons.mozilla.org/addon/subtitle-translator-youtube/).

- Account: https://addons.mozilla.org/developers/ (free, requires a Firefox account)
- Package: `node scripts/build-firefox.cjs` → `dist/subtitle-translator-<version>-firefox.zip` (Firefox 140+)

## Submission / Update Steps
1. Developer Hub → Select the add-on (or "Submit a New Add-on" → **On this site** for new submission) → "Upload New Version" → upload `dist/subtitle-translator-<version>-firefox.zip`. Automated validation must pass without errors.
2. "Do you need to submit source code?" → **No** (the code is plain, unbundled, unminified JavaScript; package matches the open-source repository directly).
3. Name, summary (≤250 characters), detailed description: Copy from `docs/store/listing.md`.
4. Category: Language Support (alternative: Photos, Music & Videos). Tags: `youtube, subtitles, translate`.
5. Privacy policy: https://github.com/canbmaj7/subtitle-translator-for-youtube/blob/main/PRIVACY.md
6. License: MIT. Support site: https://github.com/canbmaj7/subtitle-translator-for-youtube
7. Notes for reviewers: Paste the testing instructions from `docs/store/edge.md` ("Notes for certification").
8. Screenshots: `docs/store/assets/edge-*.png`.

## Notes
- Extension ID: `subtitle-translator@canbmaj7.github.io` (defined in the Firefox manifest; cannot be changed).

## What Changed in 0.9.1 (Release Notes)
- Fixed: with AI translation, some sentences were split in two and partly repeated. The extension now detects these sentences and translates them again as a whole.
- Google Translate works as before.

## What Changed in 0.9.0 (Release Notes)
- More natural AI translations (Gemini, Groq or a custom provider): the AI now sees the whole passage, finds the real sentence boundaries even when captions have no punctuation, and splits the translation into subtitle lines itself.
- Each translated line now matches the words being spoken more closely.
- Key terms of a video are translated the same way from start to end. Your own glossary still comes first.
- Google Translate works as before.

## What Changed in 0.8.0 (Release Notes)
- New language learning mode: click any word of the original subtitle to see its meaning. Keys A / S / D jump to the previous, current and next sentence.
- Drag the subtitle up or down on the video to move it. Reset the position on the Appearance page.
- Redesigned panel and settings: cleaner look, language search, and the subtitle stays visible while you change its appearance.
- Fixed: the translation no longer switches off when YouTube shows its own dual captions or CC is toggled.
- Fixed: subtitles no longer disappear after rewinding a few seconds.
- Fixed: when Google Translate limited requests, the extension reported a connection error and gave up. It now waits and tries again on its own, also after a lost connection.
- If the browser blocks access to the translation service, the message now says so.
- The option to show the original line above or below the translation is now on the main panel page.
- Fixed: opening the language list or following the transcript could scroll the YouTube page.

## What Changed in 0.7.0 (Release Notes)
- Fixed Groq translation: the previous Groq model was retired; the extension now uses current models with an automatic fallback.
- New "Translate all" button in the Transcript page: translates the whole video, so downloaded `.srt` / `.txt` files are complete. With "Show original text" on, exports contain both languages.
- New "Retranslate" button: translates the video again when you are not happy with a cached translation.
- Turning captions off with YouTube's CC button now hides the translation too.
- Short caption lines that stay on screen for a long time are no longer cut in the middle of a sentence.
- Language per channel fixed: the player button, panel and popup show the language actually in use, and picking a language always takes effect.
- Changing the engine, Gemini quality or glossary re-translates the current video right away.
- Translation starts faster with AI engines (the video summary no longer delays the first lines).
- More reliable: retries wait for rate limits to clear, and a mismatched AI response is split and retried instead of failing.
- Subtitles are hidden during ads, no requests are sent while translation is off, and "Wait for translation" no longer leaves the video paused.
- Videos without captions now show a note in the panel.
- Simpler panel: the Advanced page is replaced by a one-line footer.

## What changed in 0.6.0 (Release Notes)
- Context-aware AI translation: with a Gemini, Groq or custom key, a one-time video summary (topic, domain, key terms), the title, channel and nearby sentences help the AI pick the right terminology.
- Glossary: keep terms untranslated or force a specific translation (AI engines).
- New engines: Gemini quality tiers (Fast / Balanced / Best) and a custom OpenAI-compatible endpoint (access granted per address).
- Google Translate path hardened: request queue with rate limiting, smarter handling of line mismatches, automatic cooldown after HTTP 429/5xx.
- Better sentence merging for song lyrics and unpunctuated speech.
- Translation cache: already translated caption chunks are reused from local storage, so reopening a video costs no extra API calls.
- Redesigned player button: left-click toggles translation on/off with an on-screen toast; right-click or Shift+click opens the settings panel. New keyboard shortcut: Alt+Shift+T.
- Remembers the target language per channel.
- Interface now available in 8 languages: English, Turkish, German, Spanish, French, Brazilian Portuguese, Russian and Arabic.
- YouTube gear-style settings menu with sub-pages: Language, Translation engine, Transcript, Appearance, and Advanced.
- Translation engine selection with clear error reporting (no silent fallback when a specific engine fails) and real-time API key validation.
- Built-in Transcript viewer: real-time search, click-to-seek, clipboard copy, and `.srt` / `.txt` download without extra network requests.
- New icon and a redesigned popup.
