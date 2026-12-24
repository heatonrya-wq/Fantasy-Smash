// What computer owners say on the show, around a match (docs/ai-owners.md, step M.12, docs/not-like-ai.md). They talk here as they do everywhere.
// [again] is only for someone they have lost to before.

import type { SHOW_OCCASIONS } from './aiLines.js';

export const SHOW_TEXTS: Record<string, Record<typeof SHOW_OCCASIONS[number], string>> = {
  shark: {
    before: `{opponent}, if you want to sell anybody, this is your last chance.
I offered {opponent} a trade before this. Should've taken it.
Evening, friend. Nervous?
{team} are ready. I've been promising them things all week.
{opponent}, whoever plays best tonight, I'm calling you about them.
[again] I still remember the last one, {opponent}.`,
    playoffs: `{opponent}, name a price and we can all go home.
This is the one I've been saving up for, friend.
You had a good season, {opponent}. I'd like to buy it.
{team} cost me a fortune, so let's go.
I don't do charity in the playoffs, friend.
[again] You beat me before, {opponent}. I'd like my money back.`,
    gameWon: `{score}. We can still make a deal, {opponent}.
See, {opponent}, that's what I was offering you.
I'd like another one like that, please.
{opponent}'s getting cheaper by the minute.
Good. Now they'll listen to me.
{team}! That's worth every bit.`,
    gameLost: `Shit. I paid good money for {team}.
{score}. Fine. I've still got something for that.
Who was that on your side, {opponent}? Asking for me.
That one's yours, friend. Don't get used to it.
{team}, we talked about this.
I've had bad starts before and made money on them.
Hm. That's going to cost somebody.`,
  },
  hoarder: {
    before: `ok nobody get hurt please. nobody get lost
{opponent} you can't keep any of them after
I packed snacks for everyone on {team}
I'm not ready. {opponent} are you ready?
please be careful with them {opponent}
[again] {opponent} was so mean last time`,
    playoffs: `PLAYOFFS. I'm keeping the ticket
I kept every single one of them and we made it
{opponent} if we win can I have something of yours
I haven't slept but {team} have, I checked
I want the trophy. I already have a shelf
[again] not {opponent} again, oh no`,
    gameWon: `{score}!! that's mine, I'm keeping that
we got one we got one
did you see them?? they're all mine
{team}!! come here all of you
one more, I only want one more
sorry {opponent} but finders keepers`,
    gameLost: `{score}. ok. that happens to people
{opponent} give it back
is everybody ok over there
I don't like this game
{team} it's ok I'm not mad, I still love you
can we do that one again`,
  },
  professor: {
    before: `I have prepared for {opponent}. I doubt that was mutual.
{team} know what to do. I made them repeat it.
Good evening. This should not take long.
I have seen who {opponent} is bringing. I am not worried.
For the record, I expect to win.
[again] I have watched our last match far too often, {opponent}.`,
    playoffs: `This is what I drafted for.
I have looked forward to this one, {opponent}. I even slept.
{team} are ready. I am slightly less ready.
For the record, I said in week one we would be here.
Everything I know about {opponent} fits on one page.
[again] I lost to you once, {opponent}. I have read up on it.`,
    gameWon: `{score}. Correct.
Exactly as we practiced, {team}.
{opponent} did not see that coming. I did.
Yes. More of that, please.
That worked. I will not pretend to be surprised.
I hope somebody is taking notes over there, {opponent}.`,
    gameLost: `{score}. That was avoidable.
No. We did not practice that.
I would like to speak to whoever thought that was a good idea.
Interesting choice, {team}. Do not do it again.
{opponent} was lucky. I do not say that often.
I am fine. We will adjust.`,
  },
  gambler: {
    before: `ok i have a really good feeling and i've been wrong all week
{opponent} wanna bet on this
no plan. let's go
{team} do something insane please
i switched everything around just now
[again] {opponent} i'm due. i am SO due`,
    playoffs: `PLAYOFFS LETS GOOO
i should not be here and i love it
{opponent} you're so much better than me on paper. who cares
if this works i'm never shutting up about it
{team} it's all or nothing, i vote all
[again] {opponent} it's happening this time trust me`,
    gameWon: `get FUCKED {opponent}
{score} LMAO
DID YOU SEE THAT
i have no idea how that worked
{opponent} are you ok
that's what i'm TALKING about
{team} you maniacs, do it again`,
    gameLost: `what the FUCK was that {team}
ok that was bad, we go again
{score}. doesn't matter, i like it better from behind
WHY did i pick that
nooooo
{opponent} that was filthy, nice one
i'm not worried. i'm a bit worried`,
  },
  loyalist: {
    before: `Same crew as always. Good luck, {opponent}.
Evening, {opponent}. May nobody get hurt.
{team}, look out for each other. That's all I've got.
Aye, we're ready.
I'd have any of these on my side twice, {opponent}.
[again] We owe you one, {opponent}.`,
    playoffs: `Nobody here got traded in last week. That's my crew.
Whatever happens, {team}, I'm proud of the lot of you.
Good to see you here, {opponent}. Now get out of the way.
Aye, this is what we stuck together for.
I didn't sleep. They did, and that's what counts.
[again] Remember last time, {team}? I do.`,
    gameWon: `{score}! Good work, all of you.
Did you see them cover each other? That's my crew.
Aye! Again, just like that.
That's one, {opponent}. Yours are fighting well.
Well done, {team}. Catch your breath.
They looked after each other. That's how you do it.`,
    gameLost: `Damn it. Up you get, {team}.
{score}. Heads up, {team}.
That's my mistake, not theirs.
Well played, {opponent}. We're still here.
Stay together out there, {team}.
Aye, that hurt. Next one.
Nobody's in trouble. Just go again.`,
  },
  grandmother: {
    before: `Good evening, {opponent}, dear. Did you bring a jacket?
I made sandwiches for both teams. {team} get theirs first.
Be nice out there, everyone. I won't be.
Good luck, dear. You'll need a bit.
Is that what you're wearing for this, {opponent}?
[again] I haven't forgotten last time, {opponent}.`,
    playoffs: `I put my good earrings on for this.
{opponent}, dear, I like you, but I want to win this.
{team} had a big breakfast. We're ready.
My whole street is watching, {opponent}.
I'm too old to wait for next year.
[again] You knocked me about last time, {opponent}. Come here.`,
    gameWon: `Kicked your ass, {opponent} dear.
{score}! Oh, that was lovely.
There you go, {team}. That's my babies.
Are you all right, {opponent}? Do you need to sit down?
I felt bad for a second. It's gone.
That was for me, wasn't it? Thank you, dears.
More like that and there's cake.`,
    gameLost: `Oh, shit. Sorry, dears.
{score}. Who didn't eat their breakfast?
Oh, {opponent}. And I made you a sandwich.
Up you get, {team}. Tie your shoes.
That wasn't very nice, dear.
I'm not angry. I'm going to be in a minute.
Well, somebody was asleep.`,
  },
  detective: {
    before: `{opponent} changed something since last week. I'd like to know what.
You're very calm tonight, {opponent}.
I've looked at your last few matches. I have questions.
{team} know what to look for.
What are you hiding over there, {opponent}?
[again] Last time you got away with it, {opponent}.`,
    playoffs: `I've been watching {opponent} all season for this.
Everybody makes a mistake in the playoffs. I'm waiting for yours, {opponent}.
You got here very easily, {opponent}. I noticed.
{team}, watch their hands.
I know how this ends. I'd just like to see it.
[again] I know what you did last time, {opponent}.`,
    gameWon: `{score}. That's what I thought you'd do, {opponent}.
You always go left when you're scared.
Interesting. Is that all you've got, {opponent}?
{team} saw it too. Good.
I've been waiting for that mistake.
You didn't practice that one, did you, {opponent}?`,
    gameLost: `Bullshit. Show me that again.
{score}. Who told you we'd do that?
That's not what you did last week, {opponent}.
Interesting. Do that again.
I saw how you did that. It won't work twice.
Something's wrong with {team} tonight.
All right. So that's your plan.`,
  },
  star: {
    before: `Good evening! Yes, it's me
{opponent}, darling, try to stand where people can see you too
I did my hair for this. You're welcome
{team}, smile, we're on camera
Everybody's here for me and I think that's beautiful
[again] {opponent}, last time was a mistake and I've forgiven everyone but you`,
    playoffs: `THE PLAYOFFS. I was born for this
I've had my speech ready since the draft
{opponent}, thank you for coming to my final
Nobody blink, darlings
If I win this I'm going to be unbearable
[again] {opponent}, you ruined my last one. Not tonight`,
    gameWon: `{score}! Did you get my good side?
YES. That was gorgeous
{opponent}, you're doing great, you make me look so tall
Do that again, everybody loved it
{team}, that was almost as good as me
I'm shaking. Somebody hold my hand`,
    gameLost: `WHO is directing this shit?
{score}. We're not showing that one again
That was the light. I couldn't see a thing
{opponent}, that was rude
I meant to do that, it makes the ending better
{team}, I'm not angry, I'm devastated
Nobody saw that. Right?`,
  },
};
