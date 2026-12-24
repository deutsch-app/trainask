# Rules for everyone working on the rebuild

The goal: the same TrainAsk, every feature, no new bugs, in code that is easy to maintain. Branch: `rebuild`.

- The old app (`public/`, `src/`, `tests/`, `server.js` in the branch `old-approach`) is the reference for behaviour. When in doubt, read it and do the same.
- Never read, print or commit `.env`. Never use the AI key in tests: fake the AI. Never write a person's name, email or key anywhere, or send one to an outside service.
- Transitous (the timetable service) is free and run by volunteers: use recorded or faked answers. A real call only when nothing else can answer, one at a time.
- No git commit, push, branch switch, stash, reset or checkout: the main department does that. Change only the files your department owns.
- Stop only processes you started yourself, by id. Each department uses its own port.
- Everything the user reads exists in German and English, in plain words.
- No notifications except the two people can switch on: platform changed, get off now.
- Reports are short: what is done, what is not, what was not checked. Never call something tested that wasn't.
