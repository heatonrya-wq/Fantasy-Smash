# Text on screen

Ryan, December 22, 2026: "NOT JUST SHORTER COPY! REMOVE A LOT OF IT". Applies to everything people see on the site, the admin center included, and to text the API sends for display.

## The rule

Labels, values, buttons and headings stay. **Every other sentence is deleted by default.** It stays only if one of these is true:

1. It tells people something about their own choices or data that they would not expect.
2. Someone would make a real mistake without it.

If you are not sure, delete it.

## Delete

- How the site works: "If a week has more matches than times, the site adds later times."
- What the screen already shows or the label already says, an intro line under a heading included.
- Warnings about the obvious: "Its teams, matches, votes and fantasy leagues go with it. This can't be undone."
- Where else to go and what can be changed later: "You can rearrange them in All teams."
- Reassurance, reasons and who did what: "Nothing is lost", "so they never slow this site down".
- Notes about how it was built.

Ryan's example of a sentence that stays: "5 of the 21 chosen characters won't play. The site picks which at random." It is about this admin's choice, and it is a surprise.

## Instead of a sentence

- Unclear control: fix its label. "Loudness (%)" needs no hint.
- A limit, unit or time zone: put it in the label, such as "Starts (ET)".
- A control that can't be used: disable it, and give the reason in one place, not two.
- Do not move cut text into a hover card, a confirm box or the guide.

## Limits

- Error messages say what is wrong, and what to do if that isn't clear. Nothing more.
- Validation messages name the problem with the numbers: "13 teams of 3 need 39 characters. You have 26."
- A confirm box asks one question. Add a consequence only if it is a surprise.
- Empty states are a few words: "No trades yet."
- Hover cards define the word, in one sentence if possible.
- The How to Play guide holds rules a player needs, each said once.

## Where this comes from

Looked up on December 22, 2026. The evidence is opinion pieces, not studies.

- [Simon Willison, December 7, 2026](https://simonwillison.net/2026/Dec/7/), on "LLM UI smells" in work made with Claude: the model puts its own context into the page, such as a note that files are processed locally.
- [The audit list behind it](https://yage.ai/share/llm-ui-smells-two-step-audit-en-20261212.html) calls this context leakage and names Claude, Cursor and v0. Its example is a note explaining that a checkbox stays checked. Only part of this page was read.
- [HackerNoon](https://hackernoon.com/why-ai-agents-keep-designing-interfaces-for-themselves-instead-of-humans) describes the same in screens made by agents, without naming a tool: paragraphs on why a section exists.
- [Apple](https://developer.apple.com/design/human-interface-guidelines/writing.md): explain a setting only if its label is not enough.
- [GOV.UK](https://design-system.service.gov.uk/components/text-input/): hint text only for help most users need, in one short sentence.
