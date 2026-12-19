# Fantasy Smash UI
Open index.html directly in a modern browser. No install or API required.
Use the arrow keys and Enter on the main menu, Escape to return. Sound is optional.
This demo uses a fixed snapshot at 6:30 PM ET on Friday of Week 5. The reserve has already played and is locked.
Practices, votes, claims, offers and chat are stored in the current browser only. Practice picks do not change the season.
The included prototype directory replaces the original prototype directory. Keep the original backend separately.
Edit shell.html, arcade.css, season.js, guide.js and app.js, then run node build.cjs and node test.cjs from this directory with Node 20.
The build embeds data.json and all scripts and styles into index.html. Rebuild after changing demo data.

The How to Play guide starts at #about. Its selectable sections have direct links such as #about-scoring and #about-voting. guide.js contains the public explanations, with scoring weights read from data.json. Keep league-size defaults aligned with apps/api/src/domain/leagueRules.ts and other rules aligned with docs/design-spec.md and the decisions in the project README.
