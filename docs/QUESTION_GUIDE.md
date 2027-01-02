# Writing questions for Impossible Online

This is how to write questions and grids that feel right in this game. It's for anyone adding to the bank, person or agent. The rules come from review feedback on the real bank, so the examples are real.

After any change, run `npm run check-questions`. It catches the mechanical mistakes (missing parts, giveaway formatting, duplicates). It can't tell whether a question is fun, fair or true: that's this guide, the reviewer, and the players' flags.

## The idea

Every question has three answers: one **right**, one **wrong**, and one **impossible**. The wrong answer is a mistake a player could make. The impossible answer can *never* be right, whatever the facts turn out to be, and spotting it is the fun.

**The impossible answer is the wrong *kind* of thing, from the same family as the right answer.** It should sound like it belongs, at a glance, and then fall apart when you think about what the question is asking.

| Question | Right | Wrong | Impossible | Why it works |
|---|---|---|---|---|
| Which planet is closest to the Sun? | Mercury | Venus | The Moon | A space object, but a moon, not a planet |
| The 'Doge' meme features which breed of dog? | Shiba Inu | Akita | Maine Coon | A breed, but of cat |
| What is the capital city of Australia? | Canberra | Sydney | New South Wales | An Australian place, but a state, not a city |
| What is the main ingredient of an omelette? | Eggs | Milk | Frying pan | In the kitchen, but what you cook it in |
| In Among Us, what are the traitor players called? | Impostors | Saboteurs | Werewolves | A traitor role, but from the party game Werewolf |

## Rules for the impossible answer

1. **Same family, wrong kind.** It must fit the topic well enough to be tempting. If a player laughs it off instantly, it's too far away.
   - *Rejected:* "Scooby-Doo" as a dog breed. A cartoon character is a gimmick, not a near miss. It became "Maine Coon".
   - *Rejected:* "Cyan" as a name for the Among Us traitors. It's meaningless there. It became "Werewolves".
   - *Rejected:* "Lord Lamington" for what a lamington is coated in. He's the cake's namesake, not a coating, so there's nothing to be tempted by, and "Lord" gives it away. It became "Coconut water": the same family as the right answer (desiccated coconut), but a drink you can't coat a cake in.
   - **Match what the question asks for.** The impossible answer must be the same kind of thing as the *answer* (here, a coating), not just something connected to the question's *subject*. Something named after the subject doesn't count.
2. **Impossible by its nature, not by fact.** A real person for a question about a real person is just *wrong*, a second wrong answer. The impossible one must fail because of what it *is*.
3. **People questions** need one of these:
   - **A namesake that isn't a person:** "Columbus, Ohio" for the explorer who reached the Americas in 1492.
   - **A clash with the question itself:** "Pierre Curie" for the *first woman* to win a Nobel Prize.
   - **An actor and character swap:** the actor when the question asks for the character, or the other way round.
4. **Namesakes are good; glued-on answers and tricks aren't.** "Waterloo Station" for where Napoleon was defeated works, because it's the same name on the wrong kind of thing.
   - *Rejected:* "Subreddit" when the answer is "Reddit". The right answer glued inside a word is confusing rather than impossible.
   - **Reusing a word from the question is fine when it names a different kind of thing:** "Moby Dick" for Captain Ahab's *ship* (Moby Dick is the whale), or "Big Ben" for the *tower* (Big Ben is the bell).
   - *Rejected:* "Spock" for what Spock smashes in Rock-Paper-Scissors-Lizard-Spock (the same throw is a tie). Repeating the question's word as a logic trick is lame, not a near miss.
5. **No gimmicks.** No cartoon characters, memes or joke answers as shortcuts. The impossible answer should be something real, just the wrong kind.
6. **Every impossible answer needs a "why":** one short sentence shown at the reveal, saying what it actually is. For example: "The Moon is a moon, not a planet."

## Rules for the wrong answer

- **Plausible:** it should be something a player might genuinely pick.
- **The same kind of thing as the right answer,** in the same format: if the answer is a city, so is the wrong one.
- **Not the impossible answer in disguise.** If it's also impossible, it isn't a wrong answer.

## Grids (Round 2)

A grid is a two-part question.
- **Part 1, the lead:** players see only the lead ("Which term used in the game of chess…") and 9 tiles, and hunt the **5 impossible** ones.
- **Part 2, the ask:** the rest is revealed ("…refers to one piece attacking two or more opposing pieces at the same time?"), and they pick the **one correct** tile from the 4 possible ones.

| | Tiles |
|---|---|
| Correct | Fork |
| Possible (3 more) | En passant, Stalemate, En prise |
| Impossible (5) | Huff (draughts), Trump (cards), Box out (basketball), Bear off (backgammon), En garde (fencing) |

1. **Impossible tiles are the same kind of thing, from outside the category, and fail the lead.** Above, they're all game or sport terms, just not chess. They don't need to relate to the show or the topic beyond that, but they mustn't be outlandish.
   - *Rejected:* "This question is fun but the impossible answers are crap": tiles so far from the lead that there's nothing to hunt.
2. **All 4 possible tiles must fit the lead,** so every one is a real option for part 2.
3. **Part 2 shouldn't be obvious.** Aim for something fans would know and casual viewers might.
   - *Rejected:* a Star Wars ask that anyone could answer without seeing the films.
4. **The lead ends with "…" and the ask starts with "…".** Together they read as one question, ending in "?".

## No giveaways in the formatting

Players spot patterns fast. If the impossible answers *look* different, the question is solved without thinking.

- **No shared prefix on one side:** "House Stark, House Lannister…" or "Princess Peach, Princess Zelda…" among plain names.
  - *Rejected:* "Remove the 'House' prefix on the impossible answers."
  - *Rejected:* "Get rid of the princess before all the impossible answers."
- **No title on one answer only:** "Lord Lamington" among toppings, or "King George VI" among Prime Ministers, is spotted by its title alone. Drop it ("George VI"), or give every answer one ("Queen Elizabeth II / Queen Victoria / Queen Mary 2").
- **The same shape of name on both sides:** don't give surnames to one group only.
  - *Rejected:* full names on the impossible tiles when the possible Friends characters were first names only.
- **Not the only number:** if one answer is a number and the rest are words, it gives itself away.
  - *Rejected:* "only a single answer is numerical so it's really obvious."
- **"The" on one group only** (in grids) is a giveaway too.
- **Similar lengths:** one very long answer among short ones stands out.

## No giveaways in the question's wording

The question itself can give the game away, too.

- **No hints that point at the answer or rule out the wrong one.**
  - *Rejected:* "Which band took its name, *with an odd spelling*, from a gym teacher?" The spelling hint points straight at Lynyrd Skynyrd.
  - *Rejected:* "What is the *one-word* Latin motto of Harvard?" It rules out the wrong answer, Yale's "Lux et veritas", which was meant to be the trap.
- **Name the kind of thing the answer is,** so the impossible answer clearly fails it.
  - *Changed:* "Botanically speaking, which of these is a berry?" became "which of these *fruits* is a berry?", so "Rhubarb" (a leaf stalk, not a fruit) is clearly impossible, not just a wrong answer.

## Difficulty

- Mark a question `"hard": true` if most casual players wouldn't know it. Round 1 gets harder as it goes (its last 40% are hard questions), and the Final and the jackpot prefer hard ones, so there should always be a good supply.
- The impossible answer should be spottable by thinking, even when the right answer is hard. That's what makes a hard question fair.
- Avoid gimmes, where the answer is in the question or everyone has known it since school. Players flag these as "Too easy".

## Topics

Tag each new question and grid with a `topic` from `impossible-online-backend/data/topics.json`, for example `"topic": "science"`. Existing questions don't have one yet; tag them when you touch them.

- **Audience:** players are mainly in the **US and UK**. Most questions should be about things people there know well: their TV, films, music, sport, history and places. Questions from other countries are welcome as occasional flavour, around one in five, as long as a US or UK player could still get there by thinking.
- **`modern`:** current-ish events go stale, so give each one a `"year"`: the year it was true, like `"year": 2026`. They'll be reviewed as they age.
- **`everyday-quirks`:** surprising trivia about ordinary things. Write it fresh; never copy questions from other games or shows.
- **`religion`, `gods` and `criminals`:** stay respectful and factual. Ask about beliefs and stories, never mock them. With real crimes, focus on the curious story, never on victims.
- **`astrology`:** ask about it as a tradition (signs, symbols, dates), never as if it predicts anything.

## Facts

- **Only write what you're confident is true.** If you're not sure of a fact, don't guess: mark it for the reviewer to check, or leave that question out.
- **Prefer facts that won't change.** Records get broken and people change jobs. If a fact might change, tag it `modern` with a `year`.
- **Stay factual about real people.** Use well-documented facts, and no claims about someone's private life.
- **Original questions only.** Facts are free to use, but other quizzes' questions, and other shows' and games' impossible answers, are their own creative work. Don't copy or reword them.

## File format

Questions go in `impossible-online-backend/data/questions.json`, one question per line:

```json
  { "q": "Which planet is closest to the Sun?", "correct": "Mercury", "wrong": "Venus", "impossible": "The Moon", "why": "The Moon is a moon, not a planet.", "topic": "science" },
```

Optional fields: `"hard": true`, `"topic"`, and `"year"` (for `modern`).

Grids go in `impossible-online-backend/data/grids.json`, one impossible tile per line:

```json
  {
    "lead": "Which term used in the game of chess…",
    "ask": "…refers to one piece attacking two or more opposing pieces at the same time?",
    "correct": "Fork",
    "possible": ["En passant", "Stalemate", "En prise"],
    "impossible": {
      "Huff": "A draughts term, not chess",
      "Trump": "A card-game term, not chess",
      "Box out": "A basketball term, not chess",
      "Bear off": "A backgammon term, not chess",
      "En garde": "A fencing term, not chess"
    },
    "topic": "sport"
  },
```

**Lengths:** answers and tiles must fit on a small phone. The checker warns when a tile or an answer is over 28 characters.

## Checklist

For every question or grid:

- [ ] The impossible answer is the wrong *kind* of thing, from the same family, and tempting at a glance.
- [ ] It has a short "why".
- [ ] The wrong answer is plausible and the same kind of thing as the right one.
- [ ] Nothing about the formatting gives the impossible answers away.
- [ ] For grids: all 4 possible tiles fit the lead, the 5 impossible ones fail it, and part 2 isn't obvious.
- [ ] Every fact is one you're confident of, or it's marked for checking.
- [ ] It has a `topic` (and a `year` if it's `modern`).
- [ ] `npm run check-questions` shows no errors, and every warning is fixed or has a good reason.
