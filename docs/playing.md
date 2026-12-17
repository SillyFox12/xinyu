# Playing Xinyu

The first language is Mandarin. Meet Lin Xiaoyu at a café, Su Fei at a dance studio, or Ye Lan at a lounge. Each has a separate story. All three share your vocabulary notebook.

## Your first conversation

1. Start with Lin. Try **我喜欢喝 coffee。** She allows three English words per message.
2. Open the notebook. You’ll see **coffee → 咖啡 (kāfēi)**. Try typing coffee again, even with a different partner.
3. Use 咖啡 in three later messages to master it. Try **周末一起喝咖啡吗？** to make plans.
4. Use **Need a hint?** to fill the message box. You can edit before sending. Enter sends and Shift+Enter adds a line. Confirming a Chinese IME choice with Enter does not submit it.
5. Open the phrasebook to see the active stage’s patterns. Use one for +3 affection once per message. Complete all five micro-quests and reach 30 affection to unlock Stage 2. Stage 3 starts at 65. Gallery rewards at 25, 50, 75 and 100 stay unlocked.

Practice mode has scripted responses, keyword scoring and a small dictionary. Try coffee, tea, music, guitar, physics, dance, student, weekend or weather. Unsupported English words show a prompt. When the built-in reading list cannot transliterate a whole practice sentence, the practice card contains only the isolated word. The standalone file uses browser speech if a Mandarin voice is available and exports text-only TSV. Use the full app for contextual translation, AI feedback, neural audio and audio decks.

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

## Export to Anki

Open the notebook, choose new words or the full deck, and click **Export to Anki**. Import the downloaded .apkg in Anki. The server uses the original character’s Edge voice for each card. English-lock cards play the sentence. Phrase cards play the selected expression and include the captured scene on the back. The .apkg contains the image itself, so the game server need not be running when you review it. The front shows Hanzi and its source sentence. The back contains the reading, English, context and sentence pinyin. When Edge speech is unavailable, use the TSV option. In Anki select a Basic note type, tab separator, HTML enabled, and map the two columns to Front and Back. Exports track download initiation. If you cancel a browser download, choose the full deck to repeat it. Search only filters the displayed list.

## Background music

Click anywhere in the game to start your shuffled playlist. The player sits beside the character switcher. On narrow screens, tap the music note for controls. Hover over the desktop controls for the current title. Pausing keeps your place, skipping advances the queue, and muting silences playback. The browser remembers volume and mute across reloads. The default level is 35%. During a spoken line the music fades to one quarter of the selected volume, then returns to the selected level.

Add MP3, WAV or OGG files directly to `public/sfx/`. Reload the game to discover changes. The server scans that folder on each request to `GET /api/sfx-tracks`. It returns an object with a `tracks` array of URL-encoded paths. The controls disappear if there are no tracks. Each shuffle plays all tracks once. When more than one song is available the last song never repeats at the start of the next cycle.

See [MUSIC.md](../MUSIC.md) for the seven original track links, artist credits and setup instructions. To rebuild standalone practice after changing the playlist, use `npm run practice` to embed your music or `npm run practice -- --linked` to load it from the adjacent `public/sfx/` folder.

[Setup and privacy](setup.md) · [Back to Xinyu](../README.md)
