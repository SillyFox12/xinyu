# Xinyu security policy

## Report a vulnerability privately

Use [GitHub's private vulnerability form for Xinyu](https://github.com/SillyFox12/xinyu/security/advisories/new) if available. You can also look for **Security → Report a vulnerability** in the repository.

If the form is unavailable, [open a minimal issue](https://github.com/SillyFox12/xinyu/issues/new) titled **Private security contact requested** and ask the maintainer to enable private reporting or provide a private channel. Leave out the affected feature, reproduction steps, screenshots and other details until you have a private channel.

**Never send a live key, account password, full environment file, private conversation or personal notebook, even in a private report.** Use placeholders and synthetic examples.

### What to include privately

- The affected release or commit (`git rev-parse --short HEAD`), operating system, browser and launch method.
- What you expected, what happened and who could be affected.
- Minimal steps to reproduce the problem on a local copy you control, using dummy data and mocked services.
- Any safe workaround you found and whether you want public credit for the report.

Examples include a provider key appearing in a browser response, a web page triggering paid requests without permission, or untrusted text running as code in a chat bubble or exported deck. For ordinary translation errors or repeated dialogue, use the [contribution guide](CONTRIBUTING.md).

## Support and disclosure

Until the first stable release, security fixes target the latest commit on `main`. After that, the latest stable release is the primary supported version. Older builds and third-party forks have no guaranteed backports. Report fork-specific problems to that fork's maintainer.

The maintainer will review reports privately, assess impact and coordinate a fix or workaround with the reporter. Please coordinate publication so players have a chance to update. Reporters can request anonymity. This volunteer project has no guaranteed response time or paid bug bounty.

Test only installations and accounts you own or have explicit permission to assess. Do not access other players' data, disrupt service or incur charges for anyone else. If you encounter someone else's data, stop testing and report the exposure without copying it.

## Protect your installation

- **Keys.** Keep your own OpenRouter key in `.env.local` on the server. Keep `.env.example` free of credentials. Never put a real key in browser code, a public environment variable, an HTML build, a test fixture or a release archive.
- **Local access.** The current game is designed for one trusted player. Keep it bound to `127.0.0.1`. The local server has no player accounts or per-user spending limits. Public deployments need authentication, authorization and usage limits on paid routes before accepting traffic.
- **Personal data.** The game stores progress, conversation history and vocabulary in browser storage. AI chat sends the current message and recent dialogue to OpenRouter. Phrase lookup sends the selection and surrounding sentence. Edge speech and audio deck generation can send text to a speech service. Treat exported decks and screenshots as personal data.
- **Contributions.** Treat player input, model replies and community content as untrusted. Validate responses before changing progress and escape text in exports. Review unfamiliar forks and scripts before running them with credentials. Keep automated tests independent of live secrets.

## If a key is exposed

1. Revoke the exposed key immediately in [OpenRouter settings](https://openrouter.ai/settings/keys). Removing a post or commit alone leaves the key usable.
2. Review recent usage and charges. Create a replacement with an appropriate spending limit, update your private configuration and restart the server.
3. Remove the secret from affected files and builds. If it reached Git history, coordinate cleanup with the maintainer using [GitHub's sensitive data removal guide](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).
4. If Xinyu caused the leak, report the affected version and where the key appeared using the private process above. Omit the key itself.
