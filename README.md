# Xinyu 心语

Xinyu is an open-source, AI-powered language-learning game. Download it, modify it, create your own characters, or build something entirely new.

Play scripted practice for free or bring your own OpenRouter API key for live conversations. Your provider may charge for usage. An affordable hosted edition and direct sponsorships for community contributors are planned.

The first language is Mandarin. Meet Lin Xiaoyu at a café, Su Fei at a dance studio, or Ye Lan at a lounge. Each has a separate story. All three share your vocabulary notebook.

## AI chat on Windows

Use Node.js 24 and an internet connection. Extract the whole source ZIP. If you don't have `.env.local` yet, copy `.env.example` to `.env.local` and enter your OpenRouter key there. Double-click **Start-Xinyu.cmd**. Keep the terminal open and play at [Xinyu](http://127.0.0.1:3177). Press Ctrl+C to stop. Restart after changing the key. Chat and phrase lookups use OpenRouter and may incur charges.

This launcher uses a prebuilt interface and the same API handlers as Next.js. It runs without npm installation. For Edge voices install the Python requirements below. Audio deck export also requires the npm dependencies. Browser speech and TSV are fallback options. To rebuild the launcher's interface after editing React code, install dependencies and run `npm run practice -- --connected`.

The standalone HTML runs scripted practice even with a key configured. Its save is separate from the launcher's save.

## Play immediately

Download and open **Xinyu.html** in a modern browser. It runs without a server or API key. If you only have the source code, run `npm install` and `npm run practice` to generate it.

1. Start with Lin. Try **我喜欢喝 coffee。** She allows three English words per message.
2. Open the notebook. You’ll see **coffee → 咖啡 (kāfēi)**. Try typing coffee again, even with a different partner.
3. Use 咖啡 in three later messages to master it. Try **周末一起喝咖啡吗？** to make plans.
4. Use **Need a hint?** to fill the message box. You can edit before sending. Enter sends and Shift+Enter adds a line. Confirming a Chinese IME choice with Enter does not submit it.
5. Open the phrasebook to see the active stage’s patterns. Use one for +3 affection once per message. Complete all five micro-quests and reach 30 affection to unlock Stage 2. Stage 3 starts at 65. Gallery rewards at 25, 50, 75 and 100 stay unlocked.

Practice mode has scripted responses, keyword scoring and a small dictionary. Try coffee, tea, music, guitar, physics, dance, student, weekend or weather. Unsupported English words show a prompt. When the built-in reading list cannot transliterate a whole practice sentence, the practice card contains only the isolated word. The standalone file uses browser speech if a Mandarin voice is available and exports text-only TSV. Use the full app for contextual translation, AI feedback, neural audio and audio decks.

## Background music

Click anywhere in the game to start your shuffled playlist. The player sits beside the character switcher. On narrow screens, tap the music note for controls. Hover over the desktop controls for the current title. Pausing keeps your place, skipping advances the queue, and muting silences playback. The browser remembers volume and mute across reloads. The default level is 35%. During a spoken line the music fades to one quarter of the selected volume, then returns to the selected level.

Add MP3, WAV or OGG files directly to `public/sfx/`. Reload the game to discover changes. The server scans that folder on each request to `GET /api/sfx-tracks`. It returns an object with a `tracks` array of URL-encoded paths. The controls disappear if there are no tracks. Each shuffle plays all tracks once. When more than one song is available the last song never repeats at the start of the next cycle.

See [MUSIC.md](MUSIC.md) for the seven original track links, artist credits and setup instructions. To rebuild standalone practice after changing the playlist, use `npm run practice` to embed your music or `npm run practice -- --linked` to load it from the adjacent `public/sfx/` folder.

## Save a phrase from a reply

In Stage 1 practice mode, send **你觉得我怎么样？**. Select **说实话** in the reply **说实话，我觉得你很有意思。** and click **+ Save Chunk**. Drag across characters with the mouse or long-press and adjust the selection handles on a phone. Choose 1–15 characters within one character reply. The game trims surrounding spaces and Chinese punctuation.

- The notebook keeps the phrase, reading, contextual meaning, usage note, original reply with pinyin, and the active scene thumbnail. Tap the speaker to hear the phrase.
- Saved text turns amber. Hover, focus or tap it to see its meaning and use count. Type it in three subsequent messages to turn it green. Repetitions in one message count once. Longer matches take precedence over overlapping shorter ones.
- Use **Highlight Known Chunks** in the top bar to hide or show the colors. You can still save phrases when highlights are off. This preference and the notebook survive a reload.
- A saved phrase does not lock its English gloss. English words entered through Chinglish still create permanent locks.
- With OpenRouter enabled, saving sends the selection and the full character reply to the definition endpoint. In practice mode, a small built-in dictionary handles common selections, and a form lets you enter unfamiliar ones manually.

## Coach’s notes

Send **我喜欢喝咖啡很**. Open **✎ 1 Grammar Tip (word order)** beneath your sentence. Compare the two versions, listen to the corrected one, and choose **Practice Corrected Sentence**. Enter **我很喜欢喝咖啡** to earn one affection point. Spacing and 。！？，、 are ignored. A mismatch lets you retry. A completed message stays marked **✓ Practiced** after reloading. The score is capped at 100. Drills do not consume English allowance, re-run phrase bonuses, update vocabulary counts or send another chat request.

The AI checks each new message for a genuine error and leaves natural Mandarin and allowed English alone. Standalone practice mode only recognizes four scripted examples, one per error type. Its green badge means no scripted error was detected. The other examples are **我喝一杯蛋糕**, **我有一个书**, and **你喜欢不喜欢喝茶吗**. Older messages without structured corrections have no drill.

## Run the Next.js app

Use Node.js 22.12 or later, npm, and Python 3.10+ with pip. Run these commands from the project folder in PowerShell.

```powershell
npm install
python -m pip install -r requirements.txt
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Open `.env.local` and set `OPENROUTER_API_KEY` to your own key. Keep this file private. Set `OPENROUTER_MODEL` to an OpenRouter model that accepts JSON mode. The default is `deepseek/deepseek-chat`. If needed, set `EDGE_TTS_PYTHON` to the exact Python executable where you installed edge-tts. On macOS or Linux use `cp .env.example .env.local` and your Python 3 executable.

```powershell
npm run dev -- -H 127.0.0.1
```

Open [the game](http://127.0.0.1:3000). Restart the server after changing environment variables. With no key the game starts in practice mode. For production use `npm run build` followed by `npm start`.

**Privacy and access.** This is a single-user local application with no sign-in or API rate limiting. Keep it private unless you add those controls. AI chat sends your latest message and recent turns to OpenRouter. A provider may charge for that usage. Speech playback and audio export send text to the online Edge speech service. Local storage keeps history, affection, rewards, vocabulary and export flags in the current browser profile. Moving the HTML file, switching to localhost, using a new browser or clearing site data can separate or erase saves. Use one tab per save.

## Export to Anki

Open the notebook, choose new words or the full deck, and click **Export to Anki**. Import the downloaded .apkg in Anki. The server uses the original character’s Edge voice for each card. English-lock cards play the sentence. Phrase cards play the selected expression and include the captured scene on the back. The .apkg contains the image itself, so the game server need not be running when you review it. The front shows Hanzi and its source sentence. The back contains the reading, English, context and sentence pinyin. When Edge speech is unavailable, use the TSV option. In Anki select a Basic note type, tab separator, HTML enabled, and map the two columns to Front and Back. Exports track download initiation. If you cancel a browser download, choose the full deck to repeat it. Search only filters the displayed list.

## Get involved

Read our [code of conduct](CODE_OF_CONDUCT.md). See [CONTRIBUTING.md](CONTRIBUTING.md) for language, creative and code contributions. To report a vulnerability privately, follow [SECURITY.md](SECURITY.md).

## Tests and development

```powershell
npm run check
npx vitest run
npx playwright install chromium
npm run e2e
npm run build
```

The unit suites use mocked OpenRouter and speech transports. The chunk tests cover sanitization, longest-match highlighting, mastery, duplicate protection, deck mapping and contextual definitions. Playwright starts an isolated development server on port 3127, intercepts chat and checks the lock after a character switch and reload. No paid calls are required. For a live smoke test with your own key, send the first example above, play the reply at both speeds and import an audio deck into Anki.

- `data/characters.ts` defines the roster, voices, domains and phrase patterns.
- `lib/gameEngine.ts` handles scoring, stage thresholds, locks and mastery. The English token pattern is `[a-zA-Z]+`. Repeated words count against the allowance but only create one entry.
- `lib/chat.ts` builds the stage prompt and validates the exact response, including one translation per distinct English token. Invalid replies leave progress and the draft intact.
- `lib/ankiExport.ts` selects words, escapes fields and formats cards. The Node route uses `anki-apkg-export` 4.0.3.
- `hooks/useGameStore.ts` owns the versioned local save. `lib/practice.ts` provides the scripted alternative.
- `public/sprites/<id>/` contains original vector placeholders. Replace 0, 25, 50, 75 and 100.svg to customize each set. Running `node scripts/art.mjs` regenerates all 15 placeholders and overwrites those SVGs.
