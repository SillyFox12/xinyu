# Xinyu v0.1.0 — First Encounters

You know how to say “I like drinking…” in Mandarin, but you’re missing the word for coffee. In Xinyu, you can send **我喜欢喝 coffee。** and keep talking. The game saves **咖啡** (*kāfēi*) in your notebook. Next time, even with a different character, you’ll need to use the Mandarin word.

Welcome to the first public release of Xinyu (心语), an open-source language-learning game. We’re starting with Mandarin.

![Lin Xiaoyu asks if you would like cake after you order coffee at Raindrop Café.](https://raw.githubusercontent.com/SillyFox12/xinyu/v0.1.0/docs/screenshots/cafe.png)

## Three places to start

| Partner | Setting | Level | English words per message |
| --- | --- | --- | --- |
| Lin Xiaoyu 林小雨 | Raindrop Café | Beginner · HSK 1–2 | 3 |
| Su Fei 苏菲 | Rehearsal Studio | Lower intermediate · HSK 2–3 | 2 |
| Ye Lan 夜阑 | Midnight Lounge | Intermediate · HSK 3–4 | 1 |

Each character has a separate story. Your vocabulary notebook travels with you. Try a phrase from the stage briefing, make plans or comment on your surroundings to complete quests and unlock new stages.

## Try your first conversation

Choose Lin in Practice mode and send the coffee sentence above. Then try these two messages.

1. **我喜欢喝咖啡很** — Open the grammar tip to see why 很 moves before 喜欢. Type **我很喜欢喝咖啡** in the practice box to earn an extra affection point. Each correction earns the bonus once.
2. **你觉得我怎么样？** — Select **说实话** (*shuō shíhuà*, “to be honest”) in Lin’s reply and choose **+ Save Chunk**. The phrase appears in amber. Use it in three separate messages and it turns green.

![A Coach’s Note compares the original sentence with 我很喜欢喝咖啡 and opens a practice box.](https://raw.githubusercontent.com/SillyFox12/xinyu/v0.1.0/docs/screenshots/lesson.png)

## Listen and review

- Toggle pinyin, reveal a translation or play a line at normal speed or 0.75×.
- Save phrases with their original sentence, reading, meaning and scene thumbnail. Unlike an English word you use as a placeholder, a saved phrase leaves its English translation available.
- Export your notebook as a TSV file for Anki. The full app also supports audio decks with Edge TTS and the Anki dependencies installed.
- Add your own [background music](https://github.com/SillyFox12/xinyu/blob/v0.1.0/MUSIC.md). The playlist shuffles and softens while a character speaks.

![The notebook shows 说实话 with its original dialogue and 咖啡 with its use count.](https://raw.githubusercontent.com/SillyFox12/xinyu/v0.1.0/docs/screenshots/collection.png)

## How to play

Download **Source code (zip)** from this release and extract it. The screenshots above show scripted Practice mode with optional music installed.

- **Practice without an API key.** Install Node.js 24, open a terminal in the extracted folder, run `npm install`, then `npm run practice`. Open the generated `Xinyu.html`. Practice mode uses a small dictionary, scripted replies and a limited set of grammar tips.
- **AI chat on Windows.** With Node.js 24 installed, copy `.env.example` to `.env.local`, enter your own OpenRouter key there and double-click `Start-Xinyu.cmd`. Keep the terminal open while playing. OpenRouter usage may cost money.
- **Other platforms and audio exports.** Follow the [full setup guide](https://github.com/SillyFox12/xinyu/blob/v0.1.0/README.md).

Progress stays in your browser. The standalone HTML and local server have separate saves. AI chat sends recent dialogue to OpenRouter, and online speech services receive the text they read aloud. Keep the local server private. AI explanations can be wrong.

## Help shape the next release

What conversation would you like to practice? Share a few lines of dialogue, suggest a language or build a character in your own fork. [Contributions](https://github.com/SillyFox12/xinyu/blob/v0.1.0/CONTRIBUTING.md) are welcome from learners, teachers, artists and developers.

Thanks to everyone trying the first version. If a phrase sounds off, tell us what you would say instead and where you’d use it.
