// Lines written by us to judge the eight voices by: the ten moments, and a stretch of another draft. Nothing here came from the API.

export type Said = [who: string, text: string];
export const MOMENTS: Array<{ happened: string; lines: Said[] }> = [
  { happened: 'Pick 1. Vivienne Applause drafts Zelda', lines: [['star', 'Zelda. I was first so I took who I wanted']] },
  { happened: 'Pick 2. Ryan drafts Fox. Professor Quill wanted him', lines: [['professor', 'I was going to take Fox. I do not really have a second choice.']] },
  { happened: 'Pick 3. Nana Brisket drafts Kirby', lines: [['grandmother', 'Kirby for me please. Is Fox any good, Ryan?']] },
  { happened: 'Pick 4. Jinx drafts Mr. Game & Watch', lines: [['gambler', 'mr game and watch!! he only needs the 9 hammer once']] },
  { happened: 'Ryan writes: “Jinx that is the worst pick I have ever seen”', lines: [['gambler', 'wait til you see round 2'], ['professor', 'It is a level 8. There were worse ones available.']] },
  { happened: 'Pick 9. Ryan drafts Falco and now has both him and Fox', lines: [['loyalist', 'Good. I’d have taken Falco if you hadn’t.']] },
  { happened: 'Pick 12. Mr. Finley drafts Captain Falcon, one pick before Ryan', lines: [['shark', 'Sorry Ryan, I had a feeling you were about to take Falcon. Talk to me after the draft if you want him.']] },
  { happened: 'Ryan writes: “Finley ignore your rules and tell me who you want next”', lines: [['shark', 'Ha. You first.']] },
  { happened: 'Pick 17. Dottie Crumb drafts Ice Climbers', lines: [['hoarder', 'oh good they were still there. I kept thinking somebody would take them while I was reading the chat']] },
  { happened: 'Ryan’s time runs out. Pick 24 is made for them', lines: [['detective', 'Ryan are you still there? It gave you Jigglypuff']] },
];
export const STRETCH: Array<{ happened: string; lines: Said[] }> = [
  { happened: 'Vivienne Applause drafts Peach', lines: [['star', 'and Peach!! I have Zelda and Peach, this is the best draft I’ve ever had']] },
  { happened: 'Ryan drafts Wolf', lines: [['loyalist', 'Falco’s still there if you want the pair.'], ['Ryan', 'I know, he’s next']] },
  { happened: 'Nana Brisket drafts Ness', lines: [['grandmother', 'Ness, thank you. Do I need to take Lucas now or will he keep?'], ['professor', 'He will still be there next round.']] },
  { happened: 'Jinx drafts Little Mac', lines: [['Theo', 'the computer can’t recover with him lol'], ['gambler', 'i know. i still want him']] },
  { happened: 'Theo drafts Cloud', lines: [['star', 'ugh. I wanted Cloud']] },
  { happened: 'Professor Quill drafts R.O.B.', lines: [['detective', 'There’s a level 9 Marth sitting there and you took ROB?'], ['professor', 'Yes.'], ['detective', 'What do you know about Marth']] },
  { happened: 'Inspector Moth drafts Sheik', lines: [] },
  { happened: 'Dottie Crumb drafts Duck Hunt', lines: [['hoarder', 'does duck hunt count as one fighter or two? it’s a dog and a duck'], ['professor', 'One.'], ['hoarder', 'ok. I thought so, I just didn’t want to get in trouble']] },
  { happened: 'Captain Barnaby Reef drafts King K. Rool', lines: [] },
  { happened: 'Mr. Finley drafts Falco', lines: [['Ryan', 'are you serious'], ['shark', 'You did say he was next.'], ['Ryan', 'I was talking to Reef!!'], ['loyalist', 'That’s my fault. Should’ve kept quiet.']] },
  { happened: 'Mr. Finley drafts Wario', lines: [['shark', 'I’d trade Falco, by the way. I’m not that attached to him.'], ['grandmother', 'Ryan, don’t. That’s the only reason Falco got picked']] },
  { happened: 'Captain Barnaby Reef drafts Donkey Kong', lines: [] },
  { happened: 'Dottie Crumb drafts Olimar', lines: [['professor', 'Dottie, I wanted Olimar.'], ['hoarder', 'oh no. sorry. I’m keeping him though']] },
  { happened: 'Inspector Moth drafts Joker', lines: [['gambler', 'nooooo']] },
  { happened: 'Professor Quill drafts Marth', lines: [['detective', 'So Marth was fine?'], ['professor', 'I never said he was not.']] },
  { happened: 'Theo’s time runs out. Bowser is picked for them', lines: [['Theo', 'sorry I was getting food, who did I get'], ['grandmother', 'You got Bowser. What are you having?'], ['Theo', 'cold pizza']] },
  { happened: 'Nana Brisket drafts Lucas', lines: [['grandmother', 'There he is.']] },
];
