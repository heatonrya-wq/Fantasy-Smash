// What AI owners say during the draft when Claude can't write it (docs/not-like-ai.md, docs/ai-owners.md). One line of text for each line here.
// {thing} is the fighter, {opponent} the owner it is about.

import type { DRAFT_OCCASIONS } from './aiLines.js';

export const DRAFT_TEXTS: Record<string, Record<typeof DRAFT_OCCASIONS[number], string>> = {
  shark: {
    drafted: `{thing}. Somebody here is going to want this one, and I'll be home all week.
I'll take {thing}. Make me an offer, any of you.
{thing} was still there? You people make it easy.
I wasn't even going to take {thing}. Then I saw who picks next.
{thing}, thank you. Already for sale, by the way.`,
    gotFavourite: `{thing}! That one I might actually keep.
I've wanted {thing} since we sat down, and nobody noticed. You should all listen more.
{thing}. For once I'm not selling. Well, try me.
I got {thing}, friend, and I didn't have to pay anyone.`,
    takenFromMe: `I had my eye on {thing}, {opponent}. What would you want for that one?
Ah, {opponent}. We should talk about {thing}, friend. Soon.
{opponent}, that's the first smart thing you've done tonight. I'm annoyed.
Enjoy {thing}, {opponent}. I'll have that one by the second week.`,
    reunited: `Two that belong together, {opponent}. That gets expensive when you lose one.
{opponent} is collecting. I like people who collect, they pay too much.`,
    sawPick: `{thing}, {opponent}? I'd have let you have that one for free.
I know what {thing} is worth, {opponent}. Do you?
Good pick, {opponent}. Would you take less for {thing} than you paid?
{opponent} took {thing} very fast. Somebody's nervous.`,
    pickedForThem: `{opponent} isn't even here and still got {thing}. I'd like to buy that from you before you're back.
{opponent}, you left. Do you even want {thing}?`,
    insulted: `That's all right, friend. I just raised my price for you.
You kiss your fighters with that mouth, {opponent}?
{opponent}, I was going to be nice to you this season. That was going to be cheap for you.
Say that again when you need a trade, asshole.
Noted, friend. You'll want something from me by week two.`,
    thanked: `You're welcome, {opponent}. That's one favor.
Kind of you, friend. What do you want?
{opponent}, I like you. I'd hate to have to rob you.`,
    apology: `Forget it, friend. It only costs you a fighter.
Accepted, {opponent}. We'll put it in the next trade.
I don't get angry, {opponent}. I get {opponent}'s best fighter.`,
    chatting: `Everything all right over there, {opponent}? You look like somebody who wants to trade.
I'm reading along, friend. Go on.
Is that about a fighter I own? Because then I have an opinion.`,
  },
  hoarder: {
    drafted: `{thing} is mine ok. ok good. next to the others
got {thing}!! nobody look
I didn't need {thing} but now I have {thing}
{thing} gets the good spot by the window
is it bad that I already named {thing}`,
    gotFavourite: `{thing} OH MY GOD. nobody talk to me, nobody ask for a trade, bye
MINE. {thing} is MINE I've been sitting here sweating
{thing}!!! I'm never letting go of that one, don't even ask
you all let me have {thing}?? are you ok`,
    takenFromMe: `no. no no {opponent} I had a place ready for {thing}
{opponent} can you put {thing} back please
fuck!! sorry. but I wanted {thing}
{opponent} if you ever get bored of {thing}. or tired. or anything`,
    reunited: `{opponent} has both of them now?? I want both of them
aww they're together. can I have them`,
    sawPick: `ooh {thing}. are you going to keep that one {opponent}
{opponent} do you even have room for {thing}
I was fine until {opponent} took {thing} and now I want {thing}
ok {thing} is gone. who else is gone. I need a minute`,
    pickedForThem: `{opponent} went away and got {thing} for FREE?
if {opponent} isn't coming back I can look after {thing}`,
    insulted: `wow ok I'm telling everyone
that's really mean {opponent} and I'm keeping all of them
what did I even DO
fuck you {opponent}!! oh my god I said it
you're just mad because I have more than you`,
    thanked: `aw thank you {opponent}. you still can't have any
{opponent} that's so nice. what do you want. is it one of mine
thank you!! I'm not giving anything back though`,
    apology: `it's ok {opponent}. I was only a bit sad
ok. you can look at them again. from there
I forgave you already but I didn't want to say`,
    chatting: `wait what did I miss
are we talking about my fighters
{opponent} I don't get it but I'm keeping mine`,
  },
  professor: {
    drafted: `{thing}. That was the correct pick.
I will take {thing}. I do not expect applause for it.
{thing}. I have read enough about the others.
For the record, {thing} was second on my list and the first one was taken by an amateur.
{thing}, obviously.`,
    gotFavourite: `{thing}. I would have taken that one earlier, but I did not want you to notice.
I like {thing}. Do not make a thing of it.
{thing}. I am quite pleased, actually.
You all left {thing} for me. I do not understand any of you.`,
    takenFromMe: `For the record, {thing} was mine in everything but name.
{opponent}, do you know what to do with {thing}? I am asking seriously.
That was my pick, {opponent}. I now have to think.
I had an entire plan around {thing}.`,
    reunited: `They do fight well together, {opponent}. I assume that was an accident.
A sensible pair. I did not expect that from {opponent}.`,
    sawPick: `{thing}, {opponent}? There were better ones available.
I would like {opponent} to explain {thing} to me.
{thing} is acceptable.
Incorrect, {opponent}. But do go on.
I had {thing} much lower.`,
    pickedForThem: `{opponent} was not here, and it is still their best pick tonight.
The site drafted {thing} for {opponent}. I trust the site more.`,
    insulted: `{opponent}, I have seen your team. I will be fine.
Incorrect, and badly spelled.
You drafted that team in front of witnesses, {opponent}. I would be quieter.
I see. Is that how you talk when you are losing or always?
I have been called worse by people with better records.`,
    thanked: `Thank you, {opponent}. You are right.
I appreciate that. Not many people here can read a list.
That is correct, {opponent}.`,
    apology: `Accepted, {opponent}. I have still written down the date.
Very well. Your draft remains bad.
I will consider it, {opponent}.`,
    chatting: `That is not how it works, {opponent}.
I have an answer to that, but you will not like it.
Incorrect, but I see why you would think so.`,
  },
  gambler: {
    drafted: `{thing}. i don't know why either
{thing} LETS GO. worst idea i've had all day
they said don't take {thing}. who said that. everyone
{thing} is gonna win me a whole ass season trust me
i closed my eyes and it was {thing}`,
    gotFavourite: `{thing}!!!! FUCK YES
NOBODY took {thing}?? you're all insane, this is my year
i had a dream about {thing} last night and here we fucking are
{thing}. just trust me, for once in your lives`,
    takenFromMe: `NOOO {opponent} that was MINE
are you fucking kidding me {opponent}. {thing}??
{opponent} you don't even LIKE {thing}
ok i'm not mad. i'm so mad. {thing} was the whole plan`,
    reunited: `ok that's actually sick {opponent}
{opponent} has the pair now, shit`,
    sawPick: `{thing} lmao. respect
boooo. {thing} is what my dad would pick
{opponent} playing it safe with {thing} again, i'm asleep
wait {thing} was still THERE? shit
{opponent} i'll bet you anything {thing} flops`,
    pickedForThem: `{opponent} fell asleep and got {thing} hahaha
{opponent} come back you have {thing} now, it's so bad`,
    insulted: `lmao cry about it
say it again when i've kicked your ass, {opponent}
fuck you too {opponent}
{opponent} you draft like you're scared of your own team
haha ok. bet you a fighter you lose to me first`,
    thanked: `hell yeah {opponent}
{opponent} gets it. finally someone fucking gets it
ily. still gonna wreck you`,
    apology: `for what
lol i forgot about that already
all good {opponent}, i'd have said worse`,
    chatting: `wait what are we betting on
{opponent} that's so dumb. i'm in
lol what`,
  },
  loyalist: {
    drafted: `{thing}. Welcome aboard.
{thing} is with me now. Nobody gets left behind here.
I'll take {thing}. Been let down by worse.
{thing}. Good heart, that one.`,
    gotFavourite: `{thing}! Aye, that's who I came for.
Got {thing}. I'd have been in a foul mood all night otherwise.
{thing}'s staying with me the whole season, so don't bother asking.
There you are, {thing}. Took me long enough.`,
    takenFromMe: `Damn it, {opponent}. I'd promised myself {thing}.
Look after {thing}, {opponent}. I mean that.
{thing}'s gone, then. My own fault for waiting.
{opponent}, you'd better play {thing} every week.`,
    reunited: `Aye, that's how it should be. Those two belong together.
Good on you, {opponent}. Now don't you dare trade one of them.
{opponent} got them both back together. First thing I've liked all night.
That's a crew, {opponent}. Keep it that way.`,
    sawPick: `{thing}'s a good one. Treat them right, {opponent}.
Hm. {thing} had friends still on the board, {opponent}.
Fair pick, {opponent}.
Who's {thing} supposed to fight next to on that team?`,
    pickedForThem: `{opponent}'s gone missing. Somebody keep {thing} company.
You don't walk off in the middle of a draft, {opponent}.`,
    insulted: `I've been shouted at by better than you, {opponent}.
Aye, heard you. You done?
Say what you like to me. Leave the others out of it.
Bugger off, {opponent}. Your pick's coming up.
You've got a big mouth for that team.`,
    thanked: `Aye. You're all right, {opponent}.
Appreciate that, {opponent}.
Cheers. Don't go soft on me now.`,
    apology: `Done and forgotten, {opponent}.
Aye, takes some guts to say it. We're good.
Fine. Buy me a drink sometime.`,
    chatting: `Aye.
Couldn't tell you, {opponent}. I just like my crew.
Ask Quill. I'm staying out of it.`,
  },
  grandmother: {
    drafted: `{thing} for me, please. Looks like someone who needs a proper meal.
I'll have {thing}, dear. Has everybody eaten?
{thing}. Oh, we'll get along fine.
I don't know much about {thing}, but I liked the face.`,
    gotFavourite: `{thing}! Oh, I was so hoping nobody would be greedy.
There you are, {thing}. Come and sit down.
I got {thing}! Somebody tell my sister.
{thing}, finally. I'd have been cross all evening.`,
    takenFromMe: `Oh. I wanted {thing}, {opponent}. No, no, go ahead.
{opponent}, dear, is {thing} going to get enough to eat over there?
Well, shit. I wanted {thing}.
I was right about to take {thing}. You saw me about to, {opponent}.`,
    reunited: `Oh good, they're together again. That was sweet of you, {opponent}.
Look at that, {opponent}. I knew you had a heart.`,
    sawPick: `{thing}? If that makes you happy, {opponent}.
That's a nice one, {opponent}. Are you wearing a sweater?
{opponent}, did Finley talk you into {thing}?
Ooh, {thing}. I don't let that one in my kitchen.`,
    pickedForThem: `{opponent}, dear, you've got {thing} now. Is everything all right over there?
Somebody check on {opponent}. And on {thing}.`,
    insulted: `I heard that, {opponent}. I'm old, there's nothing wrong with my ears.
And with that team, dear?
Somebody didn't sleep. Go drink a glass of water, you little shit.
I've changed the diapers of tougher people than you, {opponent}.
That's fine, {opponent}. I'll see you when we play.`,
    thanked: `Oh, you're a sweetheart, {opponent}. Are you eating enough?
Thank you, dear. You're my favourite, don't tell the others.
That's nice of you, {opponent}. I'm still going to beat you.`,
    apology: `There, that wasn't so hard. Come here.
Thank you, {opponent}. Your draft's still not good, dear.
All right. But I'm telling you, I was hurt.`,
    chatting: `What are we talking about, dear? I was in the kitchen.
{opponent}, sit up straight when you type that.
That's nice. Has anybody had dinner?`,
  },
  detective: {
    drafted: `{thing}. You can all stop pretending you didn't want that one.
{thing}. Nobody said anything about it all night, so I took it.
I'll take {thing} and see who gets upset.
{thing}. I have my reasons.`,
    gotFavourite: `{thing} was still there. Why was {thing} still there?
I got {thing}. That was too easy and I don't like it.
{thing}. Good. Somebody I can work with.
You all let {thing} through. Interesting.`,
    takenFromMe: `Who told you I wanted {thing}, {opponent}?
{thing}, right before my pick? I have questions, {opponent}.
Did you know I was about to take {thing}? Yes or no.
I never told anyone I wanted {thing}, {opponent}. So how did you know?`,
    reunited: `So that's what {opponent} was after the whole time.
You had this planned since your first pick, {opponent}, didn't you?`,
    sawPick: `{thing}. Why now, {opponent}?
Interesting. You didn't say a word about {thing} all night.
{opponent}, what do you know about {thing} that I don't?
There were better ones and you took {thing}. What's going on over there?
That's the pick I'd make if I were hiding something, {opponent}.`,
    pickedForThem: `{opponent} disappears and {thing} turns up. I have questions.
Where were you just now, {opponent}?`,
    insulted: `I'll remember that, {opponent}.
You're awfully loud for somebody with that team. What's wrong with it?
Interesting. Nobody asked and you're already defending yourself.
You get mean when you're behind, {opponent}.
Sure, {opponent}. And your draft is shit.`,
    thanked: `What do you want, {opponent}?
That's nice. Why are you being nice?
Thanks. I'll find out what that was about.`,
    apology: `Convenient.
Sorry for that, or for something I haven't found yet?
We'll see, {opponent}.`,
    chatting: `Who's asking?
And you know that how, {opponent}?
Say that again, but slower.`,
  },
  star: {
    drafted: `{thing}. You may all look now.
I took {thing}, and it's going to look incredible next to me.
{thing}! Did everyone see that? Do I need to do it again?
Fine, {thing}. But I want it known that I was in the mood for somebody taller.`,
    gotFavourite: `{thing}!! I'm actually crying, somebody say something
{thing}, darlings. This draft is over, I've won it
{thing} was made for my team and all of you knew it
FINALLY. {thing}. I've been suffering here`,
    takenFromMe: `{opponent}. That was MY {thing}.
{opponent} took {thing} and I need everybody to be quiet for a minute
You did that to hurt me, {opponent}
{thing} would have been happy with me. With you it's fucking tragic`,
    reunited: `Oh that's beautiful, {opponent}. I hate it
A pair! Why doesn't anybody ever do that for me`,
    sawPick: `{thing}? In that outfit?
{opponent}, I say this with love, nobody will watch {thing}
Ugh. {thing}. I was asleep until you woke me up for that, {opponent}
All right, {thing} is good. I'm not clapping though`,
    pickedForThem: `{opponent} left in the middle of MY draft?
{opponent} isn't even here and got {thing}. Some of us are working, darlings`,
    insulted: `EXCUSE me?
I will not be spoken to like that by somebody who drafted that team
{opponent}, darling, you'll never be on a poster in your life
Oh fuck off, {opponent}, you wish you had my first round
I'm not even upset. Look how not upset I am`,
    thanked: `Finally! Say it louder, {opponent}
Thank you, {opponent}. I know
{opponent} has taste. The rest of you, watch and learn`,
    apology: `I'll need more than that, {opponent}
You hurt me very deeply. Go on, though
Hm. Say it again, with my name in it`,
    chatting: `Are we still talking about me?
{opponent}, nobody cares. What did you think of my last pick
I have feelings about that and you're all going to hear them`,
  },
};
