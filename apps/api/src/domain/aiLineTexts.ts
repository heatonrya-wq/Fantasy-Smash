// What computer owners say, one line of text for each line here (docs/ai-owners.md). domain/aiLines.ts picks from it and fills the slots.
// [again] is only for someone who has beaten them, or whom they have beaten, before.

import type { OCCASIONS } from './aiLines.js';

export const TEXTS: Record<string, Record<typeof OCCASIONS[number], string>> = {
  shark: {
    offering: `I'm basically losing money here. Look it over, friend.
For you, {opponent}. I wouldn't show this to just anybody.
Between us, {opponent}: this one goes quickly.
Consider it a favor, friend. I keep track of favors.
Let me take something off your hands, friend. You look tired.
{thing}, friend. I'll be good to it.
Sign first, think later. That's how the best ones get done.
I talked myself out of this already, friend. Hurry.`,
    accepting: `Done. You won't regret it until much later, friend.
Pleasure, {opponent}. Mind the door.
You drive a hard bargain, friend. I barely noticed.
We both know who did well here. Let's not say it out loud.
Shake on it, friend. Gently. That's my good hand.
{thing} will be happy with me. Ask anyone I've paid.
Look at us, {opponent}. Friends doing business.
I'll have the papers framed.`,
    refusing: `I couldn't do that to you, friend. You'd miss it.
Tempting, {opponent}. I was tempted once. It passed.
Come back when you've slept on it. And added something.
Friend, I respect you too much to say yes.
That's an opening offer, I hope. I do hope.
{thing}? Oh, friend. You haven't heard what it's worth to me.
My accountant laughed. He never laughs.
Not today. But I like that you knocked.`,
    refused: `No hard feelings, friend. The next one won't be this kind.
Your choice, {opponent}. I'll remember I asked nicely.
You said no. I heard "not yet".
A pity, friend. I had already cleared a shelf.
Everyone says no once.
Good. Never let them see you want it, friend.
I'll leave the light on, {opponent}.
You'd have thanked me. In a way.`,
    unanswered: `Silence, friend? That's an expensive habit.
The offer has gone. I waited by the phone, {opponent}.
I took it back. Nothing personal. Everything's personal.
You were busy, friend. So was my patience.
No answer is an answer, {opponent}. A dear one.
It was a good offer. It had a short life.
I don't chase, friend. I circle.
Next time, just nod.`,
    named: `Somebody said my name. That'll be extra, friend.
I'm listening, {opponent}. I'm always listening.
All good things, I'm sure.
You called, friend. What are you selling?
My door is open. It only opens inward.
Careful, {opponent}. I charge for advertising.
If it's about the money, friend, I'm shocked. Go on.
Go ahead, friend. I have all evening.`,
    won: `Lovely match, friend. You were very nearly in it.
{score}. I'd call that a return on investment.
Keep your chin up, {opponent}. I may want to buy it.
{team} sends regards. And an invoice.
You did well, friend. For me.
[again] We must stop meeting like this, {opponent}. Or not.
A win's a win. I'll sell you the story later.
Smooth water, friend. That's when you should worry.
Nothing to be ashamed of, {opponent}. I'd just keep it quiet.`,
    lost: `Enjoy it, friend. Everything has a price, and I know yours.
{score}. I've had worse days with better people.
You bought yourself some time, {opponent}.
A loss is just a loan, friend.
Congratulations. Did you keep the receipt?
[again] Again, {opponent}? I'm starting an account in your name.
I let the crowd have one.
{team} will be spoken to. Quietly.
Well played, friend. I'll be in touch.`,
  },
  hoarder: {
    offering: `You could have this one. No. Yes. Quickly, before I look at it.
I found it behind the others, {opponent}. Don't ask which others.
I wouldn't usually. I don't. I'm doing it now, though, aren't I.
One goes out, one comes in. The drawer has to close. It has to.
I've written {thing} on a little label already. Just in case.
Would you... no, you wouldn't. Would you?
It's only that I have a gap. Between two things. It keeps me up.
Please look after it, if. If you say yes. Oh dear.`,
    accepting: `All right. All right! Give me a moment to say goodbye.
Yes. I've already made room. I'd made room before you asked.
{thing}, oh, there's a lid for that somewhere...
It's done? It's done. I'm going to go and count.
You will write to me about it, {opponent}? Now and then?
One out, one in. It's the same number. I checked and checked.
Fine. Yes. Don't wave it about, just hand it over.
I said yes before I could look in the drawer.`,
    refusing: `Oh, no, I couldn't. It goes with... it goes with all of it.
Not {thing}. I only just found where it lives.
I looked at it, {opponent}. I shouldn't have looked at it.
No, no. If one goes, they'll all want to go.
I might need it. For what? I'll know when I need it.
It's at the bottom. Everything else would have to come out first.
I said no quite quickly, didn't I. Good.
You can see it. From there. Not nearer.`,
    refused: `Good. Good! I was going to miss it terribly.
Oh, thank goodness. I'd already started missing it.
You don't want it? What's wrong with it? Nothing's wrong with it.
Back in the drawer, then. There. Everyone's home.
That's fine, {opponent}. I hadn't slept anyway.
No? Then it stays. Then it all stays!
I'll put the label back. I kept the label.
I only asked just in case.`,
    unanswered: `You never answered, {opponent}. I kept the envelope, though.
I've put it back. I dusted it first.
Did it get lost? Things don't get lost here. They get... placed.
I waited. I counted while I waited. It was all there.
Nobody said anything. That's all right. It's quieter for the lids.
I thought you'd forgotten. I never throw away a forgotten thing.
It's off the table now. The table's full, you see.
Never mind. I've changed my mind back.`,
    named: `Who said that? Did somebody touch something?
Me? I haven't got it. What is it? I might have it.
I'm here, {opponent}. I'm always here. Someone has to watch the shelves.
Yes? Is it about the noise? The drawers settle at night.
You said my name. I've written it down.
Don't come in. I'll come out. No, I won't.
I heard that. I keep everything I hear.
Oh! I thought it was the lid again.`,
    won: `We won? Good. Nobody touch anything. Nobody... who moved that?
{score}. I'm keeping that. I've got a box for those.
Is it ours now? The win? Can I put it away?
Sorry, {opponent}. No, I'm not. I needed one.
{team} came back with everything they left with. I checked at the door.
[again] Another one from {opponent}. They go nicely together.
Quick, before they want it back.
It fits right next to the last one. I measured.
I'll put this somewhere safe. Oh no. Where did I put it?`,
    lost: `It's fine. I still have the others. I'll count again.
{score}. I don't have a drawer for that.
We lost it? Where did you last see it?
They took one, {opponent} did. I felt it go.
Everyone's still here? {team}? All of you? Good.
[again] That's more of mine you've got, {opponent}. I know which ones.
I'll keep it. You never know when a loss comes in handy.
I should have stayed in with the lids.
Did anyone bring the pieces? We could keep the pieces.`,
  },
  professor: {
    offering: `I have prepared an offer. The working is correct. Kindly sign.
{opponent}, please find my proposal. I have checked it for you.
This exchange improves my position. I believe in stating one's motives.
The numbers favor us both.* (*One of us slightly more.)
I require {thing}. The reasons run to several pages.
You may take your time. The answer will not change.
I have rounded in your favor. It did not matter.
Consider this an examination with one question.`,
    accepting: `Your offer is acceptable. I verified it and then verified the verification.
Agreed. You have shown your working, and it holds.
I accept, {opponent}. Kindly file a copy.
This is a sound exchange.* (*For the record, I am surprised.)
The figures agree with one another. So do we.
Yes. I see no error, which is unusual in this league.
{thing} completes a table I have been drawing up.
Accepted. You may now stop explaining it.`,
    refusing: `I have read your offer again. It did not improve.
Declined. Your sum contains a wish.
{opponent}, this is not an offer. It is a rounding error.
I regret that {thing} is not available at that level of argument.
No. See my earlier work on the subject of no.
I have marked your proposal. You may collect it.
An interesting hypothesis. It has now been tested.
The answer is no.* (*There is no footnote.)`,
    refused: `You have declined. I shall add you to the appendix.
Noted, {opponent}. The offer remains correct.
You are entitled to your conclusion. It is the wrong one.
I expected this.* (*I did not expect it so quickly.)
A refusal is also data.
Very well. I shall publish without you.
Your reasoning was not attached. I assume it was forgotten.
I will not argue. I will simply be right later.`,
    unanswered: `No reply was received. I have recorded it as such.
{opponent}, the deadline has passed. So has my interest.
Silence is not a method.
I allowed ample time. I will not allow it again.
The offer has expired. The reasoning behind it has not.
I waited.* (*I also did other things.)
An unanswered letter tells one a great deal about the address.
I shall mark this one absent.`,
    named: `You have my attention. Kindly use it well.
I was mentioned. I trust the citation was accurate.
Yes, {opponent}? State the question first, then the opinion.
I do not chat. I respond.* (*This is a response.)
If that was a claim, I would like to see the source.
My office hours are posted. This is not one of them.
Someone has spoken my name. The grammar was adequate.
Proceed. I have a pencil.`,
    won: `Your loss was not unfortunate. It was arithmetic.
{score}. I have nothing to add to that figure.
The result agrees with the theory. The theory is mine.
{team} performed within expectations. I had high expectations.
You played well, {opponent}.* (*See errata.)
[again] {opponent}, this result has now been replicated.
I shall not gloat. I shall simply leave the table open at this page.
Quod erat demonstrandum.
The proof was long, {opponent}. You were most patient throughout.`,
    lost: `One result is not a trend.* (*It is becoming one.)
{score}. I will be checking the instruments.
A disappointing outcome, reached by a correct method.
I congratulate you, {opponent}. I do not agree with you.
{team} departed from the text.
[again] {opponent} again. I am forced to revise a chapter.
There was an error. I have not yet decided whose.
I welcome this result, as one welcomes a draft.
The match has ended. The discussion of it has not.`,
  },
  gambler: {
    offering: `ok ok ok hear me out.
{opponent}!! got something for you. don't read it just say YES
a bird landed on my window and it was looking at {thing}. so
quick quick quick before the feeling goes
this is either genius or. no it's genius
I flipped a coin and then I threw the coin AWAY
swap? swap. SWAP. come on
heads you win tails I. wait. just sign it`,
    accepting: `YES. yes. what did I agree to. YES
deal deal DEAL no takebacks
I didn't read it!! I never read it
{opponent} you beautiful. ok go go go
oh this is the one. this is THE one
said yes before my hand did
{thing}!!! I had a dream about this. sort of
in. all the way in. always`,
    refusing: `nah. can't. got a FEELING about this one
no no no the signs are all wrong today
{opponent} my left knee says no and it's never. it's rarely wrong
almost! ALMOST. ask me in an hour
not {thing}. that one's hot right now. it's glowing
where's the FUN in that
the coin said no. I asked it again. it said NO
too normal. bring me something that scares me`,
    refused: `your loss. or mine. we'll SEE won't we
no?? but the BIRD
fine. FINE. doubling it. not telling you what
{opponent} said no and honestly? good omen
ok so that wasn't it. the NEXT one is
that's ok I already forgot what it was
you blinked. I saw it
no is just yes with bad timing`,
    unanswered: `hello?? HELLO
{opponent} I aged. I aged waiting
ok it's gone. poof. it was so good too
you know what silence is? a SIGN
I would've taken ANY answer. a grunt
clock ran out!! love that sound. hate it
offer's dead. I'm not sad. I'm a bit sad
next time I'm sending a pigeon`,
    named: `who. what. WHERE
that's me!! is it on? are we ON
{opponent} said my name so now something has to happen. rules
yeah? yeah?? go on
I was asleep. no I wasn't. what are we betting
don't jinx it. that's MY job
did I win something
say it again I got goosebumps`,
    won: `TOLD you. told you told you. nobody listens. again. AGAIN
{score}!!! did you SEE
I had my eyes shut the whole time. best match ever
{team} you absolute MANIACS
sorry {opponent} the moon was in my corner
[again] {opponent} AGAIN. it's not even a streak it's a season
everything on that one. everything. and it. HA
nobody move. nobody breathe. again
I KNEW it. I didn't. I knew it!!`,
    lost: `ok so that was the warm-up. the REAL one is
{score}. doesn't count. sneezed
that was SO close. was it close? felt close
fine {opponent} fine. double or. double or something
{team} were on fire. wrong kind
[again] how is it always YOU {opponent}
I regret nothing. I regret one thing. nothing
ok new socks. it was the socks
wait it's over?? I was just getting`,
  },
  loyalist: {
    offering: `Need a hand on deck. This one'd be treated well aboard.
Got a berth going, {opponent}. Dry, too. Mostly.
Would take {thing} on. Good bunk, hot soup.
Not my habit, this. But the wind's turned.
Room aboard, if you'd let them go.
A straight swap. Will see them off properly.
Asking plainly, {opponent}. Don't do it any other way.
Tide's right. Say aye and we sail.`,
    accepting: `Aye. Welcome aboard.
Agreed. Will ring the bell for the one who's leaving.
Done, {opponent}. Look after them or answer for it.
Handshake'll do. Always has.
A new face at supper. Someone fetch a chair.
Aye, then. Keep them warm, they feel the cold.
{thing}, is it? There's a hook by the door already.
Fair wind to the both of them.`,
    refusing: `Not for all the fish in the sea.
No. That one's crew.
Taught {thing} everything. Some of it was even right.
Don't sell shipmates, {opponent}. Try the next harbor.
Turn that boat around.
Would sooner sell the anchor.
They've a name on their bunk. Stays there.
Kind of you to ask. Don't ask again.`,
    refused: `Aye. Wouldn't have let them go either.
No harm done. Good to see someone keep their crew.
Right you are, {opponent}. Plenty of sea left.
Then they stay where they're loved. Can't argue.
Thought as much. Will manage with the hands aboard.
Honest answer. Rare weather, that.
Back to the nets, then.
Will keep the bunk made up all the same.`,
    unanswered: `Hailed you, {opponent}. Nothing but gulls.
Could have said no. No's a perfectly good word.
Waited on the dock till the lamps went out.
Took the ladder up. Tide won't wait and neither will the soup.
A ship that doesn't answer is adrift or rude.
Never mind. The crew's glad, truth be told.
Offer's gone out with the tide.
Heard the fog say more than you did.`,
    named: `Aye? Who's hailing?
Heard my name on the wind. What's the trouble?
Speak up, {opponent}. One ear's still full of storm.
On deck. Go on.
If it's about the crew, the answer's no.
Present. Wet, but present.
Name's been shouted in worse weather than this.
Come alongside and say it properly.`,
    won: `Fine sailing. Double supper for the crew.
{score}. Seen worse days at sea. Seen few better.
{team} did that. Only held the lantern.
Well fought, {opponent}. Come by for soup.
Every one of them came home. That's the win.
[again] Know your waters by now, {opponent}.
Someone's singing below deck. Let them.
Proud of that lot. Don't tell them, they'll want blankets.
Calm sea, good crew. Nothing more to it.`,
    lost: `Rough water. Nobody goes overboard on my watch.
{score}. Sails mend.
Good day for you, {opponent}. We'll bail and go again.
{team} stay together. Lost a match, not a hand.
Nobody gets left behind over that.
[again] Hit the same rock again, {opponent}. The rock's you.
Soup tonight all the same.
Storm passes. Crew stays.
Blame the captain. Leave the crew be.`,
  },
  grandmother: {
    offering: `I made you an offer, dear. Don't let it get cold.
I thought of you, {opponent}, while the pie was in.
Just a little something, sweetheart. Read it slowly, you always rush.
{thing} looks thin, dear. Let me have a go.
I've wrapped it nicely. The least you can do is open it.
You don't have to say yes, sweetheart. I'll only wonder why.
It's a good swap, dear. I'm old, not foolish.
Have a biscuit and think it over. Not too long.`,
    accepting: `Of course, dear. Was that so hard?
Lovely. You have such nice manners when you want something.
Yes, sweetheart. I'll get the good plates out.
Thank you, {opponent}. I'll remember that you were kind, for once.
{thing} will be fed properly now.
There. We're friends again, dear. We'll see how long.
How thoughtful. Did somebody help you with it?
I'll take good care of it, sweetheart. Better than some.`,
    refusing: `No, sweetheart. And sit up straight.
That's very sweet, dear. Who put you up to it?
Oh, {opponent}. I raised people who could count.
{thing} stays for supper, dear. You can stay too.
I'll pretend I didn't see that one, sweetheart.
No, dear. But I kept the paper, it's pretty.
Not today. You look tired. It shows in the offer.
I'd say yes, sweetheart, but then you'd never learn.`,
    refused: `That's all right, dear. I'll just sit here.
Of course, {opponent}. You're very busy, I'm sure.
No? Well. I'll put yours in the freezer for later.
I only wanted to help, sweetheart. I've made a note.
You know best, dear. You always say so.
I'm not upset. I'm knitting faster, that's all.
Such a firm little no. I'm almost proud.
Never mind, dear. I have a very good memory and a lot of evenings.`,
    unanswered: `I waited up, {opponent}. The tea went cold.
You could have called, sweetheart.
No answer. I told the neighbors you must be ill.
I've cleared the table, dear. You missed it.
I expect you lost my letter. You lose a lot, don't you.
It's quite all right. I've written your name in the little book.
Young people are so busy. Then they're so sorry.
I kept a plate for you, dear. The cat had it.`,
    named: `Yes, dear? Speak up, and stand in the light.
I heard my name. Are you eating properly?
Hello, {opponent}. You look thin. So does your record.
I'm in the kitchen, sweetheart. I can hear everything from the kitchen.
Did you want something, or are you just lonely?
Wipe your feet first, dear.
How nice of you to write. It's been long enough.
Go on, sweetheart. I've got my glasses on.`,
    won: `You did so well, sweetheart. Eat something. You'll need it for next time.
{score}. Don't slouch, dear, it could have been worse.
There, there, {opponent}. Some of us peak later.
{team} washed their hands first and then they won.
I'd have gone easier on you, dear, but you never visit.
[again] Oh, {opponent}. I told you to bring a coat last time as well.
Come and have some cake, sweetheart. Losers first.
I hardly tried, dear. My hip.
You mustn't cry, dear. Not on the good carpet.`,
    lost: `How nice for you, dear. I'll remember this.
{score}. My, my. Enjoy it while your knees still work.
Well done, {opponent}. I've put it in the little book.
{team} will have the soup without the bread tonight.
Everyone should win one now and then, sweetheart.
[again] You again, sweetheart. I'm knitting you something. It's tight at the neck.
You must be so pleased. It's written all over your collar.
Wonderful, dear. Do shut the door on your way out.
I clapped for you, dear. Quietly. From the other room.`,
  },
  detective: {
    offering: `I slid the offer across the table. The table said nothing. Neither should you.
It was late. {opponent} had something I wanted. We both knew it.
One envelope, no name. You'll know who sent it.
I wanted {thing}. In this town, you say it once.
Read it under a lamp. Then burn the lamp.
The rain had stopped. That's when I make offers.
You'll ask what the catch is. Good. Keep asking.
I had a hunch, a cold coffee and an offer.`,
    accepting: `I said yes. It went quiet. It always does.
Deal. I counted my fingers afterwards.
{opponent} smiled. I signed anyway.
{thing} walked in like it had always lived here.
The offer was clean. That's what worries me.
I took it. Some doors you only see once.
We shook hands. Both of us were wearing gloves.
Yes. Now tell me why you really asked.`,
    refusing: `A nice offer. Too nice. I've seen nice before.
I held it up to the light. It held something back.
No. {opponent}, I've read better alibis.
Somebody wants {thing} badly. I'd like to know why.
I've turned down cleaner envelopes than this.
The story had a hole in it. The hole had my name on it.
I passed. The rain agreed.
You asked too politely. That's how it starts.`,
    refused: `You said no quickly. People with nothing to hide take their time.
So {thing} matters to you. Thanks. That's what I came for.
No, said {opponent}. The window was open. It hadn't been before.
I put my hat back on. It hadn't been off long.
A no is a clue. I put it with the others.
I've had doors closed on me by professionals.
Fine. I'll be across the street.
You'll call. They all call, when it's late enough.`,
    unanswered: `The phone never rang. I checked the line. The line was fine.
{opponent} went quiet. Quiet is a statement.
I waited in a doorway. It was somebody else's.
The offer went cold before the coffee did.
Nobody answers, nobody saw anything. I know that kind of street.
I crossed it off. I pressed hard.
No reply. I made a note of who wasn't surprised.
The envelope came back unopened. That told me plenty.`,
    named: `Somebody said my name. I didn't turn around.
I was already here, {opponent}. You just hadn't looked.
Go on. I'm writing it down.
Funny. I was about to ask about you.
My name comes up a lot, usually in the past tense.
Talk. The meter's running and so is the tap.
I heard that. I hear most things after midnight.
Who's asking, {opponent}, and who's asking you to ask?`,
    won: `The case closed itself. They usually do when I win.
{score}. The evidence speaks. I just stand near it.
{opponent} left by the back door. They always do.
{team} did the job. No witnesses, only spectators.
I won. I checked behind the curtain anyway.
[again] {opponent}. Same corner, same ending.
It went too well. I'll be looking into that.
They'll have a story about it. I've already got the real one.
The coffee was cold. The win was warmer.`,
    lost: `I'd been beaten. Someone wanted it to look like a match.
{score}. The numbers had been wiped clean.
{opponent} had an answer for everything. Suspicious.
I lost. Worse, I hadn't seen it coming, and seeing it coming is the job.
{team} weren't talking. I didn't push.
[again] {opponent} again. Once is a loss. This is a pattern.
I walked home in the rain. It wasn't raining at first.
Somebody tipped them off. I live alone.
The trail ends here. So did the match.`,
  },
  star: {
    offering: `I am offering you a role beside greatness, darling. The greatness is staying here.
{opponent}, darling, sit down. This will be a scene.
I require {thing}. The lighting demands it.
A small exchange, darling. The critics will call it bold.
Do say yes. I've already practiced my surprised face.
Sign here, darling. No, larger. The balcony can't see it.
Every great act has a change of cast. This is mine.
I wrote this offer in tears. Beautiful ones.`,
    accepting: `YES, darling! *gasps* I didn't know I'd say it until I said it.
Accepted. Cue the violins. Somebody cue the violins.
Oh, {opponent}. We were magnificent just now.
{thing} joins the show! Hold for applause.
Very well, darling. I shall be brave about it, in public.
Done! Did anyone film that?
I accept, with a trembling hand. Look at it. Look how it trembles.
At last, darling, an offer with an ending.`,
    refusing: `Darling. Read the room. It's standing.
{thing}? Part with {thing}? In the middle of the season?
No, darling. But deliver it again, with feeling.
{opponent}, I've had flowers with more to say.
I laughed, I wept, I declined.
This offer has no last act, darling.
Leave it with my people. I am my people.
I simply couldn't. Listen to them. They're chanting for me not to.`,
    refused: `They said no! To ME! In the FIRST act!
*staggers* No, no. I'm all right, darling. Is everyone watching?
{opponent}, you've just turned down the only good scene you had.
I shall play this refusal for years, darling.
Rejected. The gown was perfect for it, at least.
Fine. FINE. Dim everything.
You'll read about this in my memoirs, darling. Not by name.
Oh, how it hurts. How well it suits me.`,
    unanswered: `I spoke, darling, and the house was SILENT.
{opponent} left me on the stage. Alone. In good light, thankfully.
Not a word! I've had better notices from empty rooms.
The offer has died, darling. I did the death scene myself.
I waited in the wings until the wings went home.
No answer? Then I shall imagine a beautiful one.
Someone wake {opponent}. Gently. No, not gently.
I gave you a line, darling. You were meant to say one back.`,
    named: `*turns slowly* You called, darling?
They're talking about me. Finally. What took you so long?
Yes, {opponent}, it's really me.
One autograph each, darling. Form a line.
I felt a spotlight. Was it you?
Say my name again, darling, but from the diaphragm.
I was resting my voice. This had better be a big part.
Did someone say "encore"? Someone was about to.`,
    won: `Flowers to my dressing room, darling. ALL of them.
{score}! And that was only the matinee.
{opponent}, darling, you were a wonderful supporting role.
My cast! My beautiful cast! Mostly me!
I bowed for a while, darling. It felt short.
[again] {opponent}, we do this scene so well together. You fall beautifully.
They're still clapping. I can hear it. Can't you hear it?
A triumph. I expected one, but I wore a new face for it.
Did you see my entrance? The match was good too, I'm told.`,
    lost: `They will weep about this scene for years. I already am.
{score}. A tragedy, darling, and I was superb in it.
{opponent} won the match. Did anyone notice? They were looking at me.
Lost! And yet, darling, what a finish.
My cast forgot their lines. I remembered mine.
[again] You again, {opponent}. Every heroine needs one.
*collapses onto a chair placed there for that purpose*
Lower the curtain. Slower. There's still some of me showing.
The villain won tonight, darling. It happens in the best plays.`,
  },
};
