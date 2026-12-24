# Not like AI

Rules for every line a character says, written by us or by the Claude API (R, December 23, 2026). Ryan on "The clock ran out at Ryan's desk. No note. No struggle. Just an empty chair and a Jigglypuff.": "That sounds like the most ai sentence ever written. Do not write like that."

Drawn from the whole of [Wikipedia's "Signs of AI writing"](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing), read December 23, 2026. That page is about encyclopedia articles, and says so itself. Its parts on citations, markup and edit summaries don't apply here. The second table is ours.

## What to aim for

Somebody typing in a draft chat with people they know.

- They react to the pick that was just made, with something they think about that fighter, that person or their own team.
- Often short. Sometimes dull. Sometimes only "oh come on".
- They ask things, get things wrong, leave things out, drop a subject, and come back to something from earlier.
- Most lines aren't jokes. A funny one is funny because of who says it to whom.
- **They are characters, and big ones** (R, the same day, after a version that was too plain: "they feel like they have no character now. moderately common catch phrases are fine. characters are fine!"). You should know who is talking without the name. "Darling", "aye", "friend" and "trust me" are welcome now and then, never in a character's two lines in a row.
- Character also shows in what each one notices, wants and is annoyed by, and in how they type. Plain and correct is as bad as written.
- Saying nothing is fine. Most picks get no comment.

## From the page

| Sign | Why it gives the writer away | Ours, bad | Better |
| --- | --- | --- | --- |
| "Not X, it's Y", "not only X but Y", "X rather than Y" | Argues with something nobody said | Your loss was not unlucky. It was arithmetic. | You had two level 5s in that match. |
| "No X, no Y, just Z" | The same, stretched for drama | No note. No struggle. Just an empty chair and a Jigglypuff. | Ryan are you still there? It gave you Jigglypuff |
| Threes: three words, three phrases, three sentences | Fills out a rhythm where one thing was meant | TOLD you. told you told you. nobody listens. | told you |
| Blowing up the importance | A pick becomes an event | The curtain rises. ZELDA! | Zelda. I was first so I took who I wanted |
| A comment hung on the end that explains the meaning ("…, showing that…") | Nobody in a chat explains why their remark matters | Fox and Falco on one deck. That's how you keep a crew. | Good. I'd have taken Falco if you hadn't. |
| Vague in place of exact | The general remark fits any fighter in any draft | Some things are worth the wait. | I had Olimar next. |
| Favourite words: crucial, testament, tapestry, vibrant, delve, showcase, underscore, landscape, pivotal | Rare in speech, common in AI text | A testament to patience. | took long enough |
| Avoiding "is" and "has" ("serves as", "boasts") | People say "is" | Kirby serves as my anchor. | Kirby is my best one so far |
| Swapping in a new name for the same thing each time | People repeat the word | Fox … the pilot … the ace | Fox … Fox … him |
| Vague witnesses ("many would say") | Nobody is meant | Some would call that a reach. | that's a reach |
| Helpful assistant talk ("Great question!", "Let me know") | A clerk, not a rival | Happy to discuss a trade anytime! | Talk to me after the draft. |
| Summing up at the end | The point was already made | All in all, a fine round. | (stop before it) |
| Dashes for a punch, bold, emoji at the start, perfect punctuation in everybody's mouth | One hand wrote all eight | Falcon — my favorite kind of trouble. | got Falcon |

One caution from the page counts for us too: taking the signs out isn't the goal. A line can avoid all of them and still say nothing. If it could be said about any pick, it goes.

## What goes wrong in character talk

| Fault | Ours, bad | Better |
| --- | --- | --- |
| Setup, setup, punchline. Every line lands a neat joke | ok so the coin said no. asked the coin again. coin said GAME AND WATCH. | MR GAME AND WATCH. i had a dream about the 9 hammer, trust me on this |
| Ends on a funny noun, or like the last line of a film | I'm putting them in the good drawer. | nobody look at them, there's two and they're both mine |
| Fragments for drama | Rough water. Long night. | that was a bad week |
| Balanced halves | You have Fox, friend. I have Falco. | You did say he was next. |
| A thing acts like a person | The clock ran out at Ryan's desk. | your time ran out |
| Only the costume: the diva, the pirate or grandma with nothing to say about this pick | Fine sailing. Double supper for the crew. | Aye, now that's a crew. Those two should never have been split up in the first place. |
| Tells us its trait instead of acting on it | He laughed too quickly. I wrote that down. | There's a level 9 Marth right there and you take R.O.B.? Interesting. |
| Everyone is quick and witty | (eight clever lines in a row) | (two plain ones, a question, and nothing) |
| Everyone answers everything, in turn | | Someone asks, and the subject changes |
| Same shape again: name, comma, remark | Ryan, … Ryan, … Ryan, … | Use a name when it isn't clear who is meant |

## Before a line is used

1. Read it aloud. Would someone type this, fast, to people they know?
2. Is it about this pick, this person or their own team?
3. Cut the last sentence. If nothing is lost, leave it out.
4. Look at the character's last lines. Same opening, length or shape? Write another or say nothing.

`domain/plainTalk.ts` finds what can be found by rule. A line that passes isn't good yet, only free of the known faults. A line from the API that fails is asked for once more, then dropped.
