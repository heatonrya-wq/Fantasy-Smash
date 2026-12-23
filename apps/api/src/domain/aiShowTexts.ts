// What computer owners say only on the match-night show, in the same form as aiLineTexts.ts. At most 110 characters each.
// [again] is only for an opponent who has beaten them before this season.

export const SHOW_TEXTS: Record<string, Record<'before' | 'playoffs' | 'gameWon' | 'gameLost', string>> = {
  shark: {
    before: `Good evening, friend. I took the liberty of getting comfortable.
Nervous, {opponent}? You should see the other offers I get.
I like this match. I like what it might be worth.
{team} knows what's owed. So does the other side, soon.
Relax, friend. It only hurts on paper.
I never gamble. I invest, {opponent}.
Nice stage you have here. Shame about the evening.
Smile, {opponent}. This part is still free.
[again] {opponent}. You still owe me for last time.
[again] I haven't forgotten, friend. I had it notarized.`,
    playoffs: `Playoffs, friend. This is where the interest comes due.
Everything's worth more now, {opponent}. Especially losing.
I've waited all season to collect.
The season was a sample, friend. Here's the bill.
Big night. I dressed for the signing.
Win or go home, {opponent}. I own the home.
Now it's business, friend. Before, it was only money.
Nobody walks out of these with everything. I might.`,
    gameWon: `A small deposit, friend.
That one's mine. I'll take the rest in installments.
See, {opponent}? Easy when you cooperate.
Consider that the opening offer.
{score}. The market is moving my way, friend.
Lovely. Same again, {team}. Quietly.
I'd sell now if I were you, {opponent}.
And that's just the handshake.`,
    gameLost: `Keep it, friend. I let the first taste go free.
A little credit never hurt anyone, {opponent}.
{score}. I've been behind before. It's cheaper here.
You're spending it all at once, friend.
Noted, {opponent}. In ink.
I dropped something. I'll be back for it.
Enjoy the view, friend. It's a rental.
Good. Now you have something to lose.`,
  },
  hoarder: {
    before: `Is everybody here? Count again. No, slower.
I packed for this. And for the other thing. Just in case.
Oh, it's {opponent}. Hold on to your things, everyone.
{team} is ready. I labeled them. Twice.
I brought a lid. I don't know what for yet.
Nobody lend anybody anything. Not tonight.
Did I lock the drawer? I locked the drawer. Did I?
We only need to come home with what we came with.
[again] {opponent} took one from me before. I still have the empty box.
[again] Them again. I kept a list. I kept several lists.`,
    playoffs: `The playoffs. I saved my good jar for this.
We can't lose now. I don't lose things. I never lose things.
Everybody hold hands. No, hold everything.
I've been keeping this season in a box. Don't tip it.
Just one more to keep. And then one more.
{opponent}, please don't touch the shelf. Any shelf.
I didn't sleep. I sorted.
If we go out, who waters the drawers?`,
    gameWon: `Got one! Put it with the others. Carefully!
That's ours now. Write it down. Write it down twice.
{score}. I'm keeping that in the good drawer.
Nobody celebrate, you'll knock something over.
One for the collection. It goes... it goes on the left.
Did we win that? Can I keep it?
Oh, lovely. I have just the lid for it.
Don't look at it, {opponent}. It's put away.`,
    gameLost: `Where did it go? It was right here. I had it.
They took one. Check your pockets, everyone.
{score}. No, that's... let me count that again.
It's fine. It's only one. It's one.
I should have brought the bigger bag.
{opponent}, could we have that back? When you're done?
Don't throw that game away. I might need it.
I knew it. I knew we'd need the just-in-case one.`,
  },
  professor: {
    before: `I have studied the opponent. It did not take long.
Good evening. Kindly hold all applause until the proof is complete.
{opponent} relies on hope. I have brought a chart.
{team} is prepared. I have the footnotes to show it.*
My conclusions are written. Only the match is missing.
Please note the time. It will be relevant to the argument.
I do not predict, {opponent}. I calculate.
The method is sound. The opponent is a rounding error.
[again] {opponent} has beaten me before. I have since corrected the error.
[again] A previous result is under review. This is the review.`,
    playoffs: `The regular season was the introduction. This is the thesis.
In the playoffs, one does not resit the examination.
I have reduced the season to its final term.
{opponent}, you have reached the difficult chapter.
Every assumption is now tested. I have very few.
The sample is small and the stakes are not.
I shall require silence, and then a trophy.
This is the final examination. I wrote it.`,
    gameWon: `As shown.
The first principle holds. Kindly turn the page.
{score}. The figures speak, and they are polite about it.
That was not a surprise. It was a result.
{opponent}, you may see me after class.
The evidence is accumulating in the usual direction.
I would explain it, but the match is short.
Correct. Continue, {team}.`,
    gameLost: `An outlier. I have circled it.
Interesting. Incorrect, but interesting.
{score}. I shall want to see the working.
The theory stands. The practice sat down.
A useful error. I collect them in a separate volume.
{opponent} has found the exception. There is only the one.
I am not concerned. I am annotating.
The data disagrees with me. The data is young.`,
  },
  gambler: {
    before: `ok ok ok this is IT this is the one
saw a bird this morning. it LOOKED at me. we're winning
{opponent}!! wanna make it interesting. it's already interesting
don't tell me the odds. don't. ok tell me. no DON'T
{team} tonight. ALL of it. everything on {team}
my left shoe's untied and I'm not fixing it. it's WORKING
can't sit. can't stand. what's the third one
flipped a coin. it landed. that's a SIGN
[again] {opponent} got me before. so I'm DUE. that's how it works. right
[again] lost to them already which means. which MEANS. exactly`,
    playoffs: `PLAYOFFS. nobody breathe. ok breathe
this is what the rest of it was FOR
one bad night and we're out. I LOVE this
haven't eaten since the. since when. doesn't matter. PLAYOFFS
everything in the middle of the table. push it. PUSH IT
{opponent} you feel that?? that's the big one
double or. no. no there's no or. just DOUBLE
if we win this I'm keeping the shoe`,
    gameWon: `YES. again. AGAIN
called it. ask anyone. ask the BIRD
{score}!! don't stop don't stop don't
hot hand. HOT hand. nobody touch the hand
{opponent} you look pale. I feel AMAZING
let it ride let it RIDE
that's one that's one that's ONE
never doubted it. doubted it a bit. not NOW though`,
    gameLost: `fine. FINE. it was bait
that one didn't count. it counted. next one counts MORE
{score} ok so now it's a STORY
nobody panic. I'm panicking. it's FUN
that's the bad one out of the way. out of the WAY
{opponent} had one lucky. one. ONE
new shoe. other shoe. SWAP SHOES
no no no this is where it turns. HERE`,
  },
  loyalist: {
    before: `All hands on deck. Fair winds, {team}.
Crew's fed, crew's rested. Let them come.
Evening, {opponent}. Mind the gangway.
Know every one of them by their boots. They'll do.
Smells like weather tonight. Good.
Told the crew: come home whole. The rest is cargo.
Nobody on this ship fights alone.
Lanterns lit. Anchor's up. Off we go.
[again] {opponent} sank us once. Crew remembers. So does the ship.
[again] Been in these waters before. Know where the rocks are now.`,
    playoffs: `Open sea now. No harbor till it's done.
Same crew that left port in the first week. Proud of every one.
Biggest waves of the year. Best crew for them.
Wouldn't swap a single hand aboard. Not tonight, not ever.
{opponent}'s got a fine ship. This one's got a crew.
Whatever comes, they've earned their supper.
The long haul was for this. Hold fast.
Land's in sight. Nobody lean on the rail.`,
    gameWon: `Aye! That's the crew.
Steady. Steady. Fine work, {team}.
Wind's with us. Keep the sails full.
Did you see that? Taught them that knot.
{score}. Good sailing. Not home yet.
Pat on the back for every one of them.
That's what comes of a crew that sticks together.
Mind the wake, {opponent}.`,
    gameLost: `Took on some water. Bail, and carry on.
Heads up, {team}. Still floating.
{score}. Seen worse from a bathtub.
No blame aboard. Never has been.
A wave's a wave. There's another behind it.
Fair hit, {opponent}. Ship's still here.
Patch it, dry off, back out.
Good crew, bad gust. That's all that was.`,
  },
  grandmother: {
    before: `Everyone's had supper? Good. You'll need it, {opponent}.
Hello, dear. What a brave thing to wear.
I knitted {team} something warm. For the winners' photograph.
Sit up straight, sweetheart. People are watching you lose.
I brought biscuits, dear. They're for afterwards.
Oh, {opponent}. You look tired. I'll make this quick.
Play nicely, everyone. Up to a point.
Such lovely manners you have. Let's see how long they last.
[again] {opponent} beat me once, dear. I've been very calm about it.
[again] I remember last time, sweetheart. I have it on a cushion.`,
    playoffs: `The playoffs! I put on my good cardigan. It hides stains.
I made a cake, dear. It says my name.
It's past my bedtime, {opponent}. Let's not drag this out.
All season I've been sweet, dear. That was the season.
Somebody has to go home tonight. I've packed you a sandwich.
Big evening, sweetheart. Wash behind your ears.
I've buried better than you, dear. In the standings, I mean.
Win or lose, there's soup. There's less for losers.`,
    gameWon: `There we are, dear. Wipe your face.
Very good, {team}. Seconds?
Oh, that looked sore, {opponent}. Blow on it.
{score}, sweetheart. Eat up, it gets worse.
That's how we did it in my day. Harder, though.
Lovely. Now do it again before it cools.
Don't sulk, dear. It gives you lines.
One spoonful at a time, sweetheart.`,
    gameLost: `Well, aren't you clever, dear. For now.
{score}. I'm only getting my glasses, sweetheart.
Enjoy that, {opponent}. I'll fetch the big spoon.
Oh, we're playing like that, are we, dear?
That's going in my little book.
Never mind, {team}. Nana's not cross. Nana's thinking.
You've had your pudding first, dear. Now the vegetables.
How rude, sweetheart. How very rude.`,
  },
  detective: {
    before: `It was raining on the way in. It's always raining on the way in.
{opponent} arrived early. Innocent people are late.
I had cold coffee and a hunch. The coffee was the better of them.
Somebody in this building already knows how it ends.
{team} was waiting in the doorway. They had that look.
I checked the exits. Old habit. Good habit.
{opponent} smiled at me. I wrote it down.
Everybody has a motive tonight. Most of them wear gloves.
[again] {opponent}. We'd met before. I still had the bruise.
[again] The case of {opponent} was never closed. Tonight I open the drawer.`,
    playoffs: `The big case. They always come when you're tired.
All season the trail led here. I didn't like here.
One of us leaves by the back door tonight, {opponent}.
The lights were brighter than usual. Somebody wanted us seen.
I put on the clean coat. It was that kind of evening.
Everyone was a suspect once. Now there are only a few.
{opponent} had come a long way to be asked questions.
It ends soon. Things like this do, one way or the other.`,
    gameWon: `The first clue fell into place. It made a sound.
I'd seen that coming since the rain started.
{score}. The story was starting to hold together.
{opponent} had an alibi. It just got weaker.
{team} did the talking. I leaned on the wall.
That's what happens when you leave fingerprints.
Too easy. I looked behind me.
I lit nothing, said nothing. The board said it.`,
    gameLost: `Something didn't add up. It was the score.
Somebody tipped them off. I'd find out who.
{score}. I'd been in tighter alleys.
I let them think they'd won. They had. It was a good disguise.
{opponent} knew too much. I made a note of it.
The trail went cold. So did the coffee.
A setback. Or a clue wearing a setback's coat.
I took it on the chin. The chin had seen it coming.`,
  },
  star: {
    before: `Lights! Darling, LIGHTS! No, on ME.
Hush, everyone. I am about to be wonderful.
{opponent}, darling! So brave of you to share a stage with me.
*takes a deep breath* They came. They ALL came.
My cast is ready. My cast is always ready. My hair is not.
Tonight I shall give them everything. They may keep the ticket.
{opponent} has a lovely little part in this.
Places, darlings! PLACES!
[again] {opponent}! The villain of my earlier act! The audience GASPS!
[again] We have played this scene before, darling. I have rewritten the ending.`,
    playoffs: `The FINAL ACT, darling! Nobody cough!
I was born for the playoffs. The rest was rehearsal.
Tonight, somebody weeps. I can do it on cue.
They will name a theater after this. After ME.
{opponent}, darling, only one of us gets the curtain.
*clutches pearls* The STAKES! The LIGHTING!
No understudies tonight, darlings.
Every seat is taken. Every eye is mine.`,
    gameWon: `*bows* Thank you. Thank you. Please. More.
And THAT, darling, was only the overture!
{score}! Read it aloud! LOUDER!
My cast! My beautiful, well-directed cast!
{opponent}, darling, you fell so gracefully.
Did you see it? Did you see ME seeing it?
Hold the applause! No. Do not hold it.
A flawless scene. I barely had to look up.`,
    gameLost: `*staggers to the chair* Go on without me. No. WAIT for me.
TRAGEDY! And how well I wear it.
{score}! The critics have been BRIBED!
Every heroine falls in the middle, darling. Look it up.
The lighting was wrong. I said so. I said it in the car.
{opponent}, darling, that was MY scene you were in.
A twist! They adore a twist. I do not.
Dry your eyes, everyone. I am using them.`,
  },
};
