# Xinyu 心语

**A moddable language-learning game, starting with Mandarin.**

[Download Xinyu.html](https://github.com/SillyFox12/xinyu/releases/latest/download/Xinyu.html) · [Play with mods](#quickstart) · [Release notes](https://github.com/SillyFox12/xinyu/releases/latest) · [Play online](https://playxinyu.netlify.app/)

Open **Xinyu.html** in your browser and choose **Start chatting**. Play three scripted conversations offline without an installation or API key. For community packs and Creator Mode, [run the full game](#quickstart).

Forgot how to say coffee? Send **我喜欢喝 coffee。** Lin keeps the conversation going, and Xinyu saves **咖啡** (*kāfēi*) in your notebook. Next time, you’ll need it in Mandarin, even if you switch characters.

| Chat at Raindrop Café | Practice a correction |
| --- | --- |
| [![Lin replies to a mixed Mandarin and English message](docs/screenshots/cafe.png)](docs/screenshots/cafe.png) | [![A word-order tip and a sentence to retry](docs/screenshots/lesson.png)](docs/screenshots/lesson.png) |

## Quickstart

With Git and Node.js 24 installed, run these commands from a terminal.

```sh
git clone https://github.com/SillyFox12/xinyu.git
npm --prefix xinyu install
npm --prefix xinyu run dev -- -H 127.0.0.1
```

Open [Xinyu](http://127.0.0.1:3000). For live AI conversations, [set up your own OpenRouter key](docs/setup.md). Usage may cost money.

## Try a mod

Copy [Physics Department](examples/physics-department) to `mods/physics-department`, restart the server and refresh the page. Choose **Manage packs → Physics Department → Play**. Ask Professor Chen for lab access, finish an experiment and join the research group to meet Student Wu.

Want to write your own story? [Create a character](docs/modding.md) with [two JSON files](examples/starter). Use **Manage packs → Creator Mode** to test quests and unlocks without changing your save.

[Player guide](docs/playing.md) · [Make a mod](docs/modding.md) · [Contribute](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
