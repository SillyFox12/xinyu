# Setup and privacy

[Download Xinyu.html](https://github.com/SillyFox12/xinyu/releases/latest/download/Xinyu.html) and open it in a browser for free scripted practice. The download omits the optional [soundtrack](../MUSIC.md). For a local server, follow the [source quickstart](../README.md#quickstart).

## Mods and Creator Mode

Use the local server for [character packs and Creator Mode](modding.md). The standalone download has a fixed cast. Copy a pack into `mods/`, restart the server and refresh the page to find it under **Manage packs**.

## Standalone practice

To build your own copy, open a terminal in the project folder. Run `npm install` and then `npm run practice` with Node.js 24. Open the generated **Xinyu.html** in your browser. You can reopen it without starting a server. This version always uses scripted dialogue, even when an API key is configured.

## AI chat on Windows

Use Node.js 24 and an internet connection. Extract the whole source ZIP. If you don't have `.env.local` yet, copy `.env.example` to `.env.local` and enter your OpenRouter key there. Double-click **Start-Xinyu.cmd**. Keep the terminal open and play at [Xinyu](http://127.0.0.1:3177). Press Ctrl+C to stop. Restart after changing the key. Chat and phrase lookups use OpenRouter and may incur charges.

This launcher uses a prebuilt interface and the same API handlers as Next.js. It runs without npm installation. For Edge voices install the Python requirements below. Audio deck export also requires the npm dependencies. Browser speech and TSV are fallback options. To rebuild the launcher's interface after editing React code, install dependencies and run `npm run practice -- --connected`.

## Run the Next.js app

Use Node.js 22.12 or later and npm. Python 3.10+ with pip is optional for Edge speech and audio deck export. Skip the Python command if you only want chat. Run these commands from the project folder in PowerShell.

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

## Privacy and saves

This is a single-user local application with no sign-in or API rate limiting. Keep it private unless you add those controls. AI chat sends your latest message and recent turns to OpenRouter. A provider may charge for that usage. Speech playback and audio export send text to the online Edge speech service. Local storage keeps history, affection, rewards, vocabulary and export flags in the current browser profile. Moving the HTML file, switching to localhost, using a new browser or clearing site data can separate or erase saves. Use one tab per save.

[How to play](playing.md) · [Security policy](../SECURITY.md)
