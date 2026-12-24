// What computer owners say, one line of text for each line here (docs/ai-owners.md, docs/not-like-ai.md). domain/aiLines.ts picks from it and fills the slots.
// [again] is only for someone who has beaten them, or whom they have beaten, before. A line that swears is never used on the show.

import type { OCCASIONS } from './aiLines.js';

export const TEXTS: Record<string, Record<typeof OCCASIONS[number], string>> = {
  shark: {
    offering: `Take a look at this one, {opponent}. I think you'll hate how fair it is.
I want {thing}, friend, and I'm asking nicely the first time.
You weren't using {thing} anyway, {opponent}.
This is a good offer. The next one won't be.
{opponent}, be honest, when did you last even look at {thing}?
I wouldn't sleep on this, friend. Other people here want to trade too.
Somebody told me you're worried about your team. This helps.`,
    accepting: `Done. Nice doing business with you, {opponent}.
I'd have paid more, friend. Just so you know.
Deal. Don't read it again, you'll only get upset.
Yes to {thing}. You should have asked for more.
Good trade, {opponent}. For one of us, anyway.
Sold. Same time next week?`,
    refusing: `For {thing}? Come on, friend, I have eyes.
You're going to have to do better than that, {opponent}.
Is that a real offer or did you sit on your keyboard?
No. But I like that you know what's good.
{opponent}, I'd be robbing myself, and I only rob other people.
Try again with somebody I'd actually play.`,
    refused: `All right, {opponent}. It'll cost more next time.
Your loss, friend. I'll ask again when you've lost a few.
You'll think about {thing} tonight, and then you'll write to me.
I offered you a good price and you got emotional.
Fine. Somebody else is getting that deal.
No? With your record?`,
    unanswered: `{opponent}, I know you saw it.
You could have just said no, friend. I'd have tried again anyway.
Too late now, {opponent}. I spent it on somebody else.
I waited the whole time for an answer from you, {opponent}. Rude.
It's gone. The next one's worse, {opponent}.
Did you forget, or were you hoping I'd add something?`,
    named: `You called, {opponent}? What are you selling?
I'm here, friend. Is this about a trade?
Whatever they told you about me, I got a good price for it.
Yes, {opponent}? Make it worth my time.
That's me. Who wants what?
Talking about me is free, {opponent}. For now.`,
    won: `Thanks for the win, {opponent}. I'd have paid for that.
{score}. Do you want to sell me somebody before it gets worse?
{opponent}, your team's cheaper than it was this morning.
Good match, friend. Well, I enjoyed it.
{team} did what I pay them for.
[again] Again, {opponent}. You should start charging me for these.
Call me if you want to talk about that team of yours.`,
    lost: `Fine, {opponent}, you're up one. I'm still buying.
{score}. Somebody on {team} is getting traded for this.
Enjoy it, friend. I'll remember it when you need something.
Well, that was fucking embarrassing.
{opponent}, who was that who beat me? What do you want for them?
[again] You again. All right, what does it cost to make you stop?
I've lost before. I usually end up owning whoever did it.`,
  },
  hoarder: {
    offering: `ok I can't believe I'm doing this but look at it. quickly
can I have {thing}. please. I have a spot
{opponent} I'd be so good to {thing}
I don't even want to give this one away I just want {thing} MORE
I've been thinking about {thing} all week {opponent}
if you say no I'm going to pretend I never asked`,
    accepting: `ok. ok yes. take it before I change my mind
{thing} is MINE now, I already moved the others over
yes!! but can I visit
deal. oh no what did I do
you promise you'll be careful with that one, {opponent}
yes!! sorry I'm yelling`,
    refusing: `no that's mine
{thing}?? {opponent} why would you even ask me that
I got a stomach ache just reading that
can't. I'd notice it was gone
you can't have {thing}, but do you have any others lying around
no!! and stop looking at {thing}`,
    refused: `ok but can you keep {thing} somewhere safe until you say yes
that's fine. I'm fine. I had already picked out a name
{opponent} you don't even need {thing}
so that's a no for now
I'll just go look at the ones I have
aw, but I asked so nicely`,
    unanswered: `{opponent}? did you see it? hello?
I took it back. I missed it already
I checked every hour and you never answered
ok it's gone now and honestly I'm relieved
{opponent} I couldn't sleep because of that offer
you could've said no. I'm used to no`,
    named: `who wants something? it's mine
hi {opponent}. are you going to ask for one
I didn't take it. what is it
you said my name and I got nervous
yes? I'm in the middle of something with my things
no trades today {opponent}. ok maybe. what do you have`,
    won: `we won?? WE WON. can I keep something of yours
{score}!! I'm printing that out and putting it with the others
{team} you're all getting the good blanket tonight
sorry {opponent}. no I'm not
I didn't trade any of them and LOOK
[again] I beat you again {opponent}, I'm collecting these
that one's mine {opponent}. you can't have it back`,
    lost: `it's ok it's ok nobody's leaving {team}
{score}. I'm not keeping that one
{opponent} you were so mean to them
fuck. sorry. they tried so hard
I'm still not trading anybody so don't ask
[again] {opponent} can you go beat somebody else for once
I need to go sit with my fighters for a bit`,
  },
  professor: {
    offering: `This is fair, {opponent}. I checked it for you.
You are not using {thing} correctly. I would.
I have read your roster, {opponent}. You need this more than I do.
You may take your time, but the answer is yes.
I would like {thing}. I am told one should say please.
For the record, this improves both of our teams. Yours needed it.`,
    accepting: `Yes. This is a sensible offer. I am surprised, {opponent}.
Agreed. You could have asked for slightly more.
{thing} for that is fine with me.
Accepted. Please do not trade like this with Finley.
Correct, {opponent}. That is what it is worth.
Yes. I had already prepared for this one.`,
    refusing: `No. Have you seen what {thing} does in a week?
Incorrect.
I assume this was sent by accident, {opponent}.
I would have to explain this trade to myself every Sunday.
No, {opponent}. Try it on Jinx.
You are asking for {thing} and offering me homework.`,
    refused: `That was a good offer, {opponent}. You will see it by week five.
You read it wrong. That happens.
Very well. Keep {thing} on the bench, then.
For the record, I offered.
I do not understand you, {opponent}, and I did try.
Then we will both have worse teams. Well done.`,
    unanswered: `{opponent}, a yes or a no would have been enough.
I waited. I had other things to do, and I did not do them.
The offer has ended. I will assume you could not read it.
Did you not know the answer, {opponent}? You could have asked me.
For the record, I gave you plenty of time.
I have withdrawn it. It was generous, too.`,
    named: `Yes, {opponent}? Is this a question?
I am here. I was reading.
If this is about my last pick, I stand by it.
Whatever you were told, {opponent}, it was simplified.
Speaking. Please be brief.
I saw that, {opponent}.`,
    won: `{score}. As expected.
You chose the wrong fighters, {opponent}. I would have told you.
{team} played well. I am allowed to say that.
Thank you, {opponent}. That was easy to prepare for.
For the record, I called this one before the draft.
[again] The same result as last time, {opponent}. Did you change anything?
I hope you learned something, {opponent}. I did not have to.`,
    lost: `That should not have happened. I am going to watch it again.
{score}. I had us winning that.
Congratulations, {opponent}. I do not know how you did it, and neither do you.
I picked the right fighters. They fought like idiots.
{team} will hear from me.
[again] Again. What am I missing about you, {opponent}?
Well, shit.`,
  },
  gambler: {
    offering: `ok hear me out {opponent}
{opponent} this trade is stupid and we should do it
gimme {thing}. trust me
don't think about it just click yes
i had a dream you said yes to this {opponent}
i need {thing} so fucking bad`,
    accepting: `LETS GO
yes. didn't even read it
deal {opponent}. this is either genius or i'm fucked
{thing} for that?? take it, quick
sure why not
yessss {opponent} you're the only fun one here`,
    refusing: `nah {opponent} that's boring
for {thing}?? get the fuck out of here
no. make it weirder and i'll think about it
lol no
{opponent} i'm dumb but i'm not THAT dumb
{thing} is my whole season, no way`,
    refused: `BOOOO
{opponent} you're so scared it's crazy
ok but what if i just ask again tomorrow
you're gonna watch {thing} do nothing for you and think about me
fine. didn't want {thing} anyway. yes i did
you're a coward {opponent}`,
    unanswered: `{opponent} HELLO
did you die
i sat here refreshing like an idiot, thanks {opponent}
ok it's gone. you blew it
{opponent} just say no next time, i can take it
bro how long does it take to click a button`,
    named: `WHAT did i do
{opponent} you rang
if this is about the bet i don't have it
yo
whatever {opponent} said about me is probably true
i'm up. what are we doing`,
    won: `HAHAHA {opponent}
{score} baby. TOLD you
i had no plan at all and it worked
{team} you beautiful fucking idiots
trust me i was more surprised than you {opponent}
[again] again?? {opponent} just give me the points next time
who said that team was bad. was it you {opponent}`,
    lost: `WHAT. how
{score}?? i want a recount
ok that was fucking terrible, moving on
{opponent} you got so lucky and i respect it
next week i'm winning everything trust me
[again] {opponent} i swear to god, every time
i bet on that. a lot. anyway good game`,
  },
  loyalist: {
    offering: `Got something for you, {opponent}. Straight trade, no tricks.
I've got a mate of {thing}'s over here. That's why I'm asking.
Have a look, {opponent}. If it's no, it's no.
Took me all week to offer this. Don't laugh at it.
{thing}'d have friends on my crew.
I don't do this much, {opponent}, so you know I mean it.`,
    accepting: `Aye. Deal.
Fair enough, {opponent}. Look after them for me.
{thing}'s coming with me, then. Good.
Right. I'll say goodbye tonight and send them over.
Done, and thanks for asking straight.
Aye, that's fair on everybody.`,
    refusing: `No. That one stays with me.
{thing}? Not a chance, {opponent}.
I'd have to split two of them up for that. No.
You wouldn't ask that if you'd seen them together, {opponent}.
Sorry, {opponent}. Not selling my crew.
Go ask Finley. That's more his kind of thing.`,
    refused: `Fair enough. You stuck with yours, I'd do the same.
All right, {opponent}. Glad somebody else hangs on to them.
Right. Won't ask twice.
Shame. {thing} would've liked it here.
Aye, no harm done.
Your call, {opponent}. I think you're wrong, mind.`,
    unanswered: `You could've said no to my face, {opponent}.
Right, I've taken it back.
I don't mind a no. I mind being left standing there, {opponent}.
Never heard back, so that's that.
Did you even see it, {opponent}?
Bloody rude, that.`,
    named: `Aye, {opponent}?
What've I done now?
Here. What is it, {opponent}?
If one of mine's in trouble, tell me who.
Aye, listening.
You want something carried, {opponent}, or just a chat?`,
    won: `Good lads, {team}. All of them.
{score}. That's what you get when nobody's been traded away.
Well fought, {opponent}. Yours didn't quit either.
Aye! Drinks are on me.
Same crew as the first week, {opponent}. That's all it is.
[again] Twice now, {opponent}. I'm starting to like you.
Nobody carried that one. They all did their bit.`,
    lost: `That's on me. {team} did what I asked.
{score}. Hell.
Good win, {opponent}. You earned it.
Nobody's getting traded over one bad night, so don't ask.
We'll be back, same crew.
[again] You've got our number, {opponent}. For now.
Heads up, {team}. I've had worse, and so have you.`,
  },
  grandmother: {
    offering: `I put something together for you, dear. Have a look when you've eaten.
{opponent}, would {thing} like to come and stay with me?
You look like you could use some help with that team, {opponent}.
It's a good trade, dear, I wouldn't do that to you.
I've been wanting {thing} since the draft and I'm too old to wait.
Say yes, {opponent}. Then go to bed, it's late.`,
    accepting: `Of course, dear. Take them.
Oh, that's fair. Finley could learn from you, {opponent}.
Yes please! I'll make up a bed for them.
Yes, {opponent}. But you call me if they're any trouble.
Deal, dear. You drive a hard bargain for somebody so thin.
{thing}? Take good care of that one or I'll hear about it.`,
    refusing: `No, dear. And I think you knew that.
{thing}? Over my dead body, {opponent}.
Did Finley write this for you?
That's a terrible offer, {opponent}. Who raised you?
No thank you. Ask me something nicer.
Oh, honey. No.`,
    refused: `All right, dear. I'll just think a little less of you.
That's fine, {opponent}. I only asked for {thing}, not for a kidney.
No? After everything I've cooked?
You keep {thing}, then. I hope you're both very happy.
Suit yourself, {opponent}.
I wasn't upset until you said it like that.`,
    unanswered: `{opponent}? Are you all right, dear? You never answered.
I kept looking at my phone like a teenager.
Nobody taught you to answer when somebody asks you something, {opponent}?
I've put it away again. It got cold.
You were busy, I'm sure. Too busy for me.
Next time I'm calling your house, {opponent}.`,
    named: `Yes, dear? I was in the kitchen.
Did somebody say my name? Are you hungry?
What is it, {opponent}? Is it Finley again?
I'm here. What did you break?
Hello, {opponent}. Have you eaten?
I heard that. What did I do?`,
    won: `Oh, we won! Don't look so sad, {opponent}, have some soup.
{score}, dear. I did warn you.
{team} were lovely. I'm so proud of them.
You played nicely, {opponent}. It was never going to be enough.
I'm an old woman, {opponent}. How did you let that happen?
[again] That's twice now, dear. Maybe try something else.
I feel terrible. No, I don't, that was fun.`,
    lost: `Well, that was a load of crap.
{score}. Go on, be happy, {opponent}. I'm not looking.
You beat an old lady, {opponent}. Did that feel good?
{team}, come inside, all of you. It's over.
Good for you, dear. I'll see you next time, and I won't be nice.
[again] Again, {opponent}? I'm not sending you a card this year.
I blame myself. And whoever was asleep in that last game.`,
  },
  detective: {
    offering: `I know what {thing} is to you, {opponent}. This is what it's worth to me.
Take it or don't. I'll learn something either way.
Why do you still have {thing}, {opponent}? You never play that one.
Here's an offer. I'd like to see how long you take to answer.
You've been asking about my team, {opponent}. So here's part of it.
It's a normal trade. Why, what have you heard?`,
    accepting: `Yes. Now tell me why you wanted to get rid of that.
Accepted. You answered every question I had by asking, {opponent}.
Fine, {opponent}. I've looked at it all day and I can't find the catch.
Deal. If something's wrong with it, I know where to find you in this chat.
Take {thing}. I was done with that one.
Yes. That was suspiciously fair.`,
    refusing: `Why do you want {thing} all of a sudden?
No. What's wrong with yours, {opponent}?
Interesting. No.
Who put you up to this, {opponent}? Finley?
You want {thing} right now? I have questions.
That's too good, so no.`,
    refused: `So {thing} matters to you. Good to know.
You said no very quickly, {opponent}.
Interesting. Who else is asking for {thing}?
I figured. I wanted to hear you say it.
All right. What are you planning with {thing}, {opponent}?
That's fine. You told me more than you meant to.`,
    unanswered: `You saw it and didn't answer, {opponent}. Why?
Convenient, how you're never here when I ask something.
Where were you all this time, {opponent}?
I've taken it back. I'd still like to know what you were waiting for.
Did somebody tell you not to answer me?
You had plenty of time, {opponent}. Who were you talking to?`,
    named: `Who wants to know?
What have you heard, {opponent}?
I was already reading this.
You said my name, {opponent}. Go on.
Yes? Where have you been, {opponent}?
Interesting time to bring me up.`,
    won: `{score}. You looked nervous before it started, {opponent}.
I knew who you'd send, {opponent}. You always do that.
{team} did fine. I'm more interested in what happened to yours.
That was too easy. What are you up to, {opponent}?
You should have changed something, {opponent}. I kept waiting for it.
[again] The same mistake as last time, {opponent}. Is it on purpose?
I had a feeling about this one.`,
    lost: `Who told you what I was bringing, {opponent}?
{score}. Something's off about that.
Good win, {opponent}. I have questions.
Somebody on {team} isn't telling me something.
That was bullshit and I'll find out how you did it.
[again] Twice, {opponent}. I don't believe in twice.
I missed something. Give me a day.`,
  },
  star: {
    offering: `{opponent}, I'm offering you a chance to be part of something. You're welcome
{thing} is wasted over there and everybody can see it
Look at this trade. Isn't it gorgeous?
I want {thing}, darling, and I usually get what I want
Please say yes, I've already told people
{opponent}, nobody comes to see {thing} on YOUR team`,
    accepting: `YES. Finally somebody who understands me
Fine, take them. I was bored of that one
Deal, {opponent}. We're going to look amazing
{thing}? Take it, I've moved on
I said yes, did everyone see that I said yes
Of course, darling. I'm very generous`,
    refusing: `{thing}?? Do you know who that IS
Absolutely not, {opponent}. I'm offended
No. Were you trying to be funny?
I gasped, {opponent}. I actually gasped
You want MY {thing} for THAT
Darling, no. Look at it again and then apologize`,
    refused: `You said no. To ME
Fine! {thing} would've clashed with everybody anyway
{opponent}, I'm not speaking to you until at least tomorrow
I never wanted {thing}. Who said I did? I didn't
Wow, okay, enjoy your boring little team
I've been turned down by better than you, darling`,
    unanswered: `{opponent}, did you just IGNORE me?
I waited all day. I didn't even eat
Nobody leaves me hanging like that, {opponent}
It's over. You had your chance and you missed it
Hello?? I was being so generous
I've taken it back and I'd like you to feel bad about it`,
    named: `Yes, what about me? Go on
Somebody said my name. Say more
{opponent}, darling, was it something nice?
I'm here, I'm listening, start again from the beginning
Were you talking about my last match? Wasn't I wonderful?
Finally. I thought you'd all forgotten me`,
    won: `Did you SEE that? Tell me you saw that
{score}, darlings. I'll be signing things later
{team} were good. I was better
Thank you, {opponent}, you made me look incredible
I'd like to thank myself
[again] {opponent}, sweetie, you keep coming back and I keep winning
Somebody please tell me you recorded it`,
    lost: `I don't want to talk about it. {opponent} CHEATED
{score}. Everybody look away
That was a disaster and I looked fantastic
Who even IS {opponent}?
I'm firing everybody and then hiring them back
[again] {opponent} AGAIN? Are you obsessed with me?
Fuck this, I'm going to bed`,
  },
};
