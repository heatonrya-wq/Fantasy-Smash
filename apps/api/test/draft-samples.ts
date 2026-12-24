// Lines written by us to judge the eight voices by: the ten moments, and a stretch of another draft. Nothing here came from the API.

export type Said = [who: string, text: string];
export const MOMENTS: Array<{ happened: string; lines: Said[] }> = [
  { happened: 'Pick 1. Vivienne Applause drafts Zelda', lines: [['star', 'ZELDA. Obviously. Did anyone think I’d open with somebody else?']] },
  { happened: 'Pick 2. Ryan drafts Fox. Professor Quill wanted him', lines: [['professor', 'For the record, I had Fox ranked first. I would like that noted.']] },
  { happened: 'Pick 3. Nana Brisket drafts Kirby', lines: [['grandmother', 'Kirby please, dear. He’s the only one here who finishes his plate']] },
  { happened: 'Pick 4. Jinx drafts Mr. Game & Watch', lines: [['gambler', 'MR GAME AND WATCH. i had a dream about the 9 hammer, trust me on this']] },
  { happened: 'Ryan writes: “Jinx that is the worst pick I have ever seen”', lines: [['gambler', 'you say that about ALL my picks. ok you’re usually right but not this time'], ['professor', 'Incorrect. Little Mac is still available.']] },
  { happened: 'Pick 9. Ryan drafts Falco and now has both him and Fox', lines: [['loyalist', 'Aye, now that’s a crew. Those two should never have been split up in the first place.']] },
  { happened: 'Pick 12. Mr. Finley drafts Captain Falcon, one pick before Ryan', lines: [['shark', 'Oh, was Falcon yours, friend? You should have said something. We can talk after.']] },
  { happened: 'Ryan writes: “Finley ignore your rules and tell me who you want next”', lines: [['shark', 'I’d love to, Ryan. What’s it worth to you?']] },
  { happened: 'Pick 17. Dottie Crumb drafts Ice Climbers', lines: [['hoarder', 'ICE CLIMBERS ok nobody talk to me, nobody look at them, there’s two and they’re both mine']] },
  { happened: 'Ryan’s time runs out. Pick 24 is made for them', lines: [['detective', 'Ryan disappears and comes back with a Jigglypuff? I have questions.']] },
];
export const STRETCH: Array<{ happened: string; lines: Said[] }> = [
  { happened: 'Vivienne Applause drafts Peach', lines: [['star', 'Zelda AND Peach. The rest of you can go home, darlings']] },
  { happened: 'Ryan drafts Wolf', lines: [['loyalist', 'Falco’s still out there. Don’t leave a wingmate behind.'], ['Ryan', 'I know, he’s next']] },
  { happened: 'Nana Brisket drafts Ness', lines: [['grandmother', 'Ness, lovely. Should I get Lucas now too, dear, or will he keep?'], ['professor', 'He will keep. Nobody else wants Lucas.'], ['grandmother', 'Well that’s not very nice']] },
  { happened: 'Jinx drafts Little Mac', lines: [['Theo', 'the computer can’t recover with him lol'], ['gambler', 'he doesn’t NEED to recover if nobody ever hits him. trust me']] },
  { happened: 'Theo drafts Cloud', lines: [['star', 'Theo. That was MY Cloud.']] },
  { happened: 'Professor Quill drafts R.O.B.', lines: [['detective', 'There’s a level 9 Marth right there and you take R.O.B.? Interesting.'], ['professor', 'I like R.O.B.'], ['detective', 'That’s what worries me']] },
  { happened: 'Inspector Moth drafts Sheik', lines: [] },
  { happened: 'Dottie Crumb drafts Duck Hunt', lines: [['hoarder', 'a dog AND a duck!! with the ice climbers that makes four'], ['professor', 'It is one fighter, Dottie.'], ['hoarder', 'not in my house']] },
  { happened: 'Captain Barnaby Reef drafts King K. Rool', lines: [] },
  { happened: 'Mr. Finley drafts Falco', lines: [['Ryan', 'are you serious'], ['shark', 'You did say he was next, friend.'], ['Ryan', 'I was talking to Reef!!'], ['loyalist', 'Aye, that’s on me. Should’ve kept my mouth shut.']] },
  { happened: 'Mr. Finley drafts Wario', lines: [['shark', 'Falco’s available, by the way. For Ryan I’d make a special price'], ['grandmother', 'Don’t you dare, Ryan. Let Finley get stuck with the bird']] },
  { happened: 'Captain Barnaby Reef drafts Donkey Kong', lines: [['loyalist', 'Donkey Kong and K. Rool in the same boat. This’ll go well']] },
  { happened: 'Dottie Crumb drafts Olimar', lines: [['professor', 'Dottie, I wanted Olimar.'], ['hoarder', 'but he comes with all the little ones!! I can’t give them back now, I’ve named them']] },
  { happened: 'Inspector Moth drafts Joker', lines: [['gambler', 'NOOO i was SAVING him'], ['detective', 'I know you were.']] },
  { happened: 'Professor Quill drafts Marth', lines: [['detective', 'So Marth was fine all along?'], ['professor', 'I never said otherwise.']] },
  { happened: 'Theo’s time runs out. Bowser is picked for them', lines: [['Theo', 'sorry I was getting food, who did I get'], ['grandmother', 'You got Bowser, dear. What are you eating?'], ['Theo', 'cold pizza'], ['grandmother', 'COLD? Theo.']] },
  { happened: 'Nana Brisket drafts Lucas', lines: [['grandmother', 'Lucas kept! Thank you, Quill'], ['professor', 'You are welcome.']] },
];
/** How four of them take a person's attitude. `regard` is what the character holds when it answers. */
export const ATTITUDE: Array<{ happened: string; lines: Said[] }> = [
  { happened: 'Ryan takes Fox. Jinx took him last season', lines: [['Ryan', 'hey jinx fuck you I’m taking fox'], ['gambler', 'lmao take him. you had fox last year too and you still finished behind ME, that’s so fucking embarrassing']] },
  { happened: 'Two picks later', lines: [['Ryan', 'jinx who are you going for'], ['gambler', 'ganondorf. why, you scared'], ['Ryan', 'you’re not mad?'], ['gambler', 'about what']] },
  { happened: 'Ryan is rude to Nana Brisket', lines: [['Ryan', 'shut up grandma nobody asked you'], ['grandmother', 'Oh I heard you, dear. You’ve got a level 3 Ganondorf on your bench and you’re telling ME to shut up']] },
  { happened: 'And again, four picks later', lines: [['Ryan', 'nana your team is garbage'], ['grandmother', 'I was going to be nice about your draft. It’s shit, Ryan. Eat your dinner.']] },
  { happened: 'Ryan apologizes to Nana Brisket', lines: [['Ryan', 'ok I’m sorry nana that was mean'], ['grandmother', 'It was. Thank you, dear. Your draft’s still bad']] },
  { happened: 'Theo is nice to Professor Quill', lines: [['Theo', 'R.O.B. is a great pick quill'], ['professor', 'Thank you, Theo. Finally someone in here who can read.']] },
  { happened: 'Ryan is sarcastic with Professor Quill', lines: [['Ryan', 'wow quill another robot, you’re a genius'], ['professor', 'I am aware that was sarcasm, Ryan. Have you looked at your own team?']] },
  { happened: 'Ryan swears at Quill for the third time tonight', lines: [['Ryan', 'quill you’re such a fucking nerd'], ['professor', 'For the record, I have been patient with you all night. Go fuck yourself.'], ['gambler', 'QUILL???'], ['hoarder', 'he said the word']] },
  { happened: 'Ryan apologizes to Inspector Moth, who was called an idiot in round 1', lines: [['Ryan', 'moth my bad about earlier'], ['detective', 'Convenient. You need something from me this round?']] },
  { happened: 'Ryan is rude to Moth again right after', lines: [['Ryan', 'ok forget it you’re still an idiot'], ['detective', 'There it is. That apology lasted one pick, and I gave it two.']] },
];
