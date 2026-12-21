# Make a Xinyu character

Use the [local game](../README.md#quickstart) for mods. The downloadable single-file edition has its cast built in. You can test your character offline without an API key.

## First conversation

1. Copy the entire [starter folder](../examples/starter) to `mods/my-teahouse` in the repository. Create `mods` if needed. Check that `mods/my-teahouse/manifest.json` sits directly inside the copied folder.
2. Open `mods/my-teahouse/characters/mei/character.json` in a text editor. Change `name` to your character’s display name and `personality` to a short description of how they speak. Replace `greeting` with a matching Mandarin line, Pinyin and English translation. Keep the ID and folder name unchanged.
3. Save as UTF-8. Restart the game server, refresh the page and open **Manage packs**. Choose **Play** next to **Corner Teahouse**.
4. Check the name and greeting, then send **我想喝茶。** (“I’d like some tea.”). Open **Translate** to check the reply. The offline game uses scripted replies. Live AI chat also uses your personality description.

Here’s a complete replacement for `character.json`.

```json
{
  "id": "mei",
  "name": "Teacher Fang",
  "personality": "A patient shopkeeper who explains where teas come from.",
  "greeting": {
    "text": "欢迎光临小茶馆！",
    "pronunciation": "Huānyíng guānglín xiǎo cháguǎn!",
    "translation": "Welcome to the little teahouse!"
  }
}
```

## Test a story without changing your save

While playing a pack, open **Manage packs → Creator Mode**. The preview starts with fresh progress and a temporary notebook. Pick a stage to check its hints or tick a quest to simulate completion. Send actual messages to trigger reactions. **Reset preview** starts over. **Exit Creator Mode** returns to your saved conversation.

Try the [Physics Department](../examples/physics-department) by copying it into `mods` and restarting as above. Select it, then open Creator Mode. Send each line separately to Professor Chen.

| Message | What to look for |
| --- | --- |
| 我可以进门吗？ | Lab access becomes true and Reputation rises from 38 to 44. |
| 我做完实验了。 | Reputation reaches 50. The completed experiment and shared access unlock the research offer. |
| 我愿意加入研究组。 | Open **Switch character** to meet Student Wu. |

## Defaults, limits and troubleshooting

- The starter defaults to beginner level, three English words per message and a placeholder portrait. No stages, quests or media are required.
- Use a unique lowercase pack ID such as `myclub.teahouse` before distributing a copy. Duplicate IDs disable both copies. The `official` namespace is reserved.
- A pack can contain up to 256 files, 16 MiB per file and 64 MiB total. Use pack-relative paths for PNG, JPEG, WebP, MP3, WAV or OGG files. Keep scripts, links to other folders and remote URLs out of the pack.
- If a pack is missing, check **Manage packs** or **Diagnostics** in Creator Mode. Check the named file for a missing quote, extra comma or invalid ID. Save and restart after each fix.
- Put media credits in a `CREDITS.md` file inside your pack. Include each work’s creator, source, license and any required attribution. Only distribute assets you have permission to share. Both examples use the built-in placeholder.
