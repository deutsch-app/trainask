# How a department works

You are the head of one department. Read first: RULES.md, ARCHITECTURE.md, HANDBOOK.md (all in docs/rebuild), then the old files of your part and your lines in docs/rebuild/features/*.md.

1. **Plan** your files and the split. Port behaviour, words, look and numbers of the old app; fix the known old bugs of your part (end of the feature lists), each with a test.
2. **Your team**: up to 2 builders for parts with separate files (only when that is really faster), and always 1 independent checker who built nothing. You review everything they write and you are responsible for it. Your helpers follow the same rules and start no helpers of their own.
3. **Files**: change only the files your department owns. Need something in `shared/`, `core/`, `app/`, `ui/` or another feature? Small, clearly missing thing in `core/i18n/texts` (add a key at the end of the fitting block) or a new small file in `ui/`: do it and note it. Anything else: solve it in your folder if you can, otherwise write it under "Needed from others" in your status file and go on.
4. **Keep the interfaces** of your `index.ts`. Another department's part isn't there yet? Use its stub and the fixtures.
5. **Check yourself**: `npx vitest run <your folder>`, `npx tsc -b`, `npm run lint`. The other departments work in the same folder at the same time, so errors in *their* files are not yours: ignore them, don't fix them, and don't wait for them. Run a full build only at the end.
6. **Look at it**: headless Chrome with your own port and your own profile folder in the temp folder, at 375x740, 320x568 (German) and 1200x740, next to the old app (`npm run old` on your port) with the same faked answers. It has to look the same, or better. No horizontal scrolling, no cut-off text, no console errors.
7. **The checker** goes through every line of your feature list against the new code and the running page, tries to break it (slow or missing answers, answers in the wrong order, offline, language switch in the middle, back button, reload, 5 times open and close), and reports to you. Fix what they find, then have it checked again.
8. **Status file** docs/rebuild/status/<department>.md: every line of your lists as `done file:line`, `changed because`, or `missing because`; then "Needed from others", then "Not checked".
9. **Reply** to the main department in at most 12 lines: what works, what is missing, what you need from others, bugs fixed, what was not checked. No commit.

## Notes from the main department
- Only one Vite dev server can run per project. Use a build instead: `npx vite build --outDir <your temp folder>/dist`, served by your own fake server. If someone's half-written file breaks the build, wait a minute and try again; never look at an old build without noticing.
- Department ids are in `status/heads.txt` (SendMessage), for short questions about an interface.
- Before you hand in: stop your own servers and browsers, and `npx tsc -b` shows no error in your files.
- Work economically: read only what you need, one checker round, then a second one only for what was fixed.
