# Contributing to Xinyu

Xinyu is a language-learning game built around conversations and stories. Mandarin is our first language. We welcome new languages, characters, artwork, accessibility improvements, teaching ideas and code. You can contribute even if you have never written TypeScript.

## Where to start

- **Found an ordinary bug?** [Open an issue](https://github.com/SillyFox12/xinyu/issues/new) with the steps, expected result, actual result and whether you used practice or AI mode. Use a made-up conversation that reproduces the problem.
- **Spotted a language mistake?** Include the original line, your proposed wording, a translation and a short explanation. Mention regional usage or formality where it matters. For Mandarin, include tone-marked pinyin.
- **Proposing a character or language?** Share a short sample exchange, the learner's level and what they should be able to say afterward. For a new language, explain how pronunciation, word boundaries and corrections should work. Discuss broad changes in an issue before building them.
- **Found a security issue?** Follow the [private reporting instructions](SECURITY.md). Keep sensitive details out of public issues and pull requests.

For example, a café scene could teach a learner to order a drink and ask for less sugar. A useful contribution could be as small as explaining when a customer would say “少糖” and how the barista might respond.

## Run a local copy

Fork the repository, clone your fork and create a branch from the latest upstream `main`. From the project folder, use Node.js 24 and npm.

```sh
git switch -c fix/cafe-order
npm install
npm run dev -- -H 127.0.0.1
```

Open [the local game](http://127.0.0.1:3000). Leave the API key unset for scripted practice. See the [setup guide](docs/setup.md) for optional AI and speech setup. Use the development server to preview source changes. The Windows launcher uses a prebuilt interface.

| If you want to change | Start with |
| --- | --- |
| Your first character pack | [Modding guide](docs/modding.md) and [starter pack](examples/starter) |
| Classic characters, voices and topics | [Classic character files](content/xinyu-classic/characters) |
| Scripted conversations | `lib/practice.ts` |
| AI instructions and response validation | `lib/chat.ts` |
| Scoring, vocabulary and drills | `lib/gameEngine.ts` |
| Saved progress | `hooks/useGameStore.ts` |
| Notebook exports | `lib/ankiExport.ts` |

## Test changes before submitting

For a bug fix or a new feature, write a test that demonstrates the intended behavior. Run it and confirm it fails for the expected reason. Then make the smallest change that passes it.

Use Vitest for rules and API responses. Use Playwright for player interactions. Mock external calls so contributors can run the suite without a paid account. Preserve existing saves and check both practice and AI behavior when changing shared code.

```sh
npm run check
npx vitest run
npx playwright install chromium
npm run e2e
npm run build
```

See [tests and implementation notes](docs/development.md) for test coverage, local services and game rules.

For documentation-only changes, preview the Markdown and check the links instead.

## Open a pull request

- Target `main` and keep the change focused. Explain what players gain and link any related issue.
- List the checks you ran, any you skipped and why. Include a screenshot for a visible change, with personal information removed.
- Identify new dependencies, external services, save migrations and any change to AI usage or cost.
- Credit each asset's creator and include its source and redistribution terms. Follow [MUSIC.md](MUSIC.md) for soundtrack links. Keep private recordings, keys, personal saves and generated downloads out of commits.

Follow our [code of conduct](CODE_OF_CONDUCT.md). Review ideas respectfully. Explain disagreements with examples and make room for different dialects, experience levels and learning goals.

## Forks, releases and contributor support

You are welcome to experiment in an independent fork. Keep the [MIT license](LICENSE) and copyright notice with copies of the software. Mark independent versions clearly so players know who maintains them. The official project focuses on language learning and keeps romantic scenes non-explicit.

By submitting code, you agree that it can be distributed under the project's MIT license. Only submit work you have the right to share. Third-party media keeps its own terms.

The plan is to offer optional paid hosting based on reviewed stable releases while keeping the game free to self-host. Merging a contribution does not guarantee deployment or a share of hosting revenue.

Contributors may include an optional public sponsorship link in their pull request for future creator credits. The goal is for supporters to pay creators directly through their chosen platforms. Xinyu will not hold or divide those payments. Never post banking or tax information.
