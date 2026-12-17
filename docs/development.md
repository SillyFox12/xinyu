# Tests and implementation notes

See the [contributor guide](../CONTRIBUTING.md#test-changes-before-submitting) for the test commands and review process.

## Test coverage

The unit suites use mocked OpenRouter and speech transports. The chunk tests cover sanitization, longest-match highlighting, mastery, duplicate protection, deck mapping and contextual definitions. Playwright starts an isolated development server on port 3127, intercepts chat and checks the lock after a character switch and reload. No paid calls are required. For a live smoke test with your own key, send **我喜欢喝 coffee。** to Lin, play the reply at both speeds and import an audio deck into Anki.

## Where the rules live

- `data/characters.ts` defines the roster, voices, domains and phrase patterns.
- `lib/gameEngine.ts` handles scoring, stage thresholds, locks and mastery. The English token pattern is `[a-zA-Z]+`. Repeated words count against the allowance but only create one entry.
- `lib/chat.ts` builds the stage prompt and validates the exact response, including one translation per distinct English token. Invalid replies leave progress and the draft intact.
- `lib/ankiExport.ts` selects words, escapes fields and formats cards. The Node route uses `anki-apkg-export` 4.0.3.
- `hooks/useGameStore.ts` owns the versioned local save. `lib/practice.ts` provides the scripted alternative.
- `public/sprites/<id>/` contains original vector placeholders. Replace 0, 25, 50, 75 and 100.svg to customize each set. Running `node scripts/art.mjs` regenerates all 15 placeholders and overwrites those SVGs.
