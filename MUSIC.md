# Xinyu soundtrack

Background music is optional. The game works without it and hides the player when no songs are available.

## Add music locally

1. Download the tracks you want from the artist pages below, or choose other music you have permission to use.
2. Put the MP3, WAV or OGG files directly in `public/sfx/` inside the project. Create the folder if needed. The player skips subfolders and the separate top-level `sfx/` folder.
3. Reload the running game and click anywhere to start playback. Open the music controls to unmute or skip a track.

To check discovery in the Windows launcher, open [the local playlist](http://127.0.0.1:3177/api/sfx-tracks) while Xinyu is running. The response lists the tracks available to the game.

## Original playlist

These links point to the creators' listings on Pixabay. Two different recordings share the same title.

| Track | Artist | Duration |
| --- | --- | ---: |
| [Cafe - Coffee Shop Music](https://pixabay.com/music/lofi-cafe-coffee-shop-music-579806/) | andriih | 2:22 |
| [Tai Chi Artist](https://pixabay.com/music/fantasy-dreamy-childrens-tai-chi-artist-150617/) | geoffharvey | 1:34 |
| [Asian Chinese Background Music](https://pixabay.com/music/beats-asian-chinese-background-music-330130/) | lNPLUSMUSIC | 2:06 |
| [Inspiring Chinese New Year](https://pixabay.com/music/world-inspiring-chinese-new-year-141358/) | Monument_Music | 1:41 |
| [Japanese Garden](https://pixabay.com/music/beats-japanese-garden-139092/) | moodmode | 2:13 |
| [Chinese Lo-FI Hip Hop](https://pixabay.com/music/beats-chinese-lo-fi-hip-hop-132592/) | NverAvetyanMusic | 2:00 |
| [Asian Chinese Background Music](https://pixabay.com/music/china-asian-chinese-background-music-349936/) | Tunetank | 1:50 |

## Publishing a fork or hosting a game

The project's software license does not cover these recordings. Review each listing and the [Pixabay Content License](https://pixabay.com/service/terms/) before using a track. Retain any license certificates with your private records.

Keep raw recordings out of public source archives and commits. Link to the original listings instead. For hosted playback, supply authorized tracks separately in the deployment's `public/sfx/` directory. Files there are accessible to visitors.

The standalone practice build embeds local tracks into the HTML by default. For a music-free public release, build in a fresh checkout with an empty `public/sfx/` and check the release archive before uploading.
