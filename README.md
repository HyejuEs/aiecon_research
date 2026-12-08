# Diverging Trajectories

A web version of the classroom wealth-mobility card simulation (Round 1: same start, Round 2: unequal start).
Vite + React + TypeScript for the app, and a small Node server that runs the class sessions.

## Run
```
npm install
npm run dev        # app on http://localhost:5173 + session server on :8787
npm test           # engine, server rules and full game flows (108 tests)
npm start          # build, then serve app + API together on :8787 (use this in class)
```
In class, run `npm start` on the instructor's computer and share `http://<your-ip>:8787`.

## How a class works
1. **Instructor** opens the app, chooses *I'm the instructor*, and creates a session: class size (max 60),
   turns per round, and the redraw rule. The app shows an **access code** (shared with students) and an
   **instructor key** (private; opens the dashboard again from any computer).
2. **Students** need the access code to join. A wrong code, a full class, a locked session and a duplicate
   name each give a clear message. Students wait in a lobby until the instructor starts Round 1.
3. The instructor controls the flow: *Start Round 1* → *Open Round 2* → *End session*. Round 2 hands every
   student an unequal starting amount, spread evenly over the class (see `round2StartingWealths` in
   `server/sessions.ts`). Joining is locked once Round 2 opens; the instructor can also lock/unlock joining
   and remove a student (which frees the seat and the name).
4. **Groups.** When Round 1 opens, students are dealt into random groups of about the chosen size (default 4;
   or "no groups"). Each turn the group moves together: a student can draw turn N only after everyone in the
   group finished turn N-1 (the instructor can switch this off at setup, or remove a student who holds a group
   up; a member who closed the tab, or has not started the round, never holds the group up, and the instructor
   can switch waiting off during the session). Discussion is for the group; the class-wide chart is still one tab away ("My group / Whole class").
5. **Round 2 starts with "Draw starting money"**: each student draws their amount, and group members see each
   other's amount as soon as it is drawn.
6. Each student plays their own round in the browser from a **seed given by the server**, so reloading the
   page replays the same cards (no re-rolling by refreshing). Progress is saved after every action, and the
   instructor sees every line grow live.

## Discard & redraw (the instructor chooses one rule per session)
Free redraws let a player keep redrawing until a card suits them, which erases the luck the game is about.
So redraw is handled in two layers:
- **Prevention (always on)**: *chain rules* in `src/data/cards.json` decide which cards are drawable for a
  player's current life status. A layoff needs a job, graduate school needs a degree, loan forgiveness needs
  loans, disability benefits need an accident, you cannot buy a second home, and so on. Flags:
  `employed, married, ownsHome, hasDegree, hasLoans, ownsBusiness, hasChild, hadAccident`.
- **Safety valve (instructor's choice)**:
  - `approval` *(default)*: the student reports why a card does not fit; the instructor approves or keeps the card. No count limit, because the instructor decides every report. After approval the student presses *Draw a new card* (nothing is redrawn automatically). If the new card is also a bad fit the student can report it again, as often as needed; the dashboard shows how many each student used.
  - `off`: no redraw at all.
  - `oneFree`: one redraw per round, the new card is final, the discarded card is recorded.

Every redraw is logged (`discarded` entries) and shown to the instructor.

## Graphs
The one Wealth Tracker on the play screen shows the student's whole group live: one line per member (same line
style, different colors) up to 5 people, a table above that. Below it: what each of the student's own cards changed. The results and comparison screens show every classmate's path instead of a class mean and range.

**Everyone's trajectories** appear on the results screens (students see the names classmates typed; their
own line says "(you)"; "My group / Whole class" switch) and on the instructor dashboard (live). The view depends on class size (`CHART_MAX_STUDENTS` in
`ClassTrajectories.tsx`):
- **fewer than 10 students**: one line per student with a legend, distinct color + marker + line pattern, end-of-line labels and a dotted $0 line;
- **10 or more**: a ranking table (rank, name, each turn's wealth tinted green/red by what that turn did, and the final amount). The viewer can switch between chart and table.

## Round-wide cards
Some cards keep working after the turn they are drawn (`recurring`, e.g. "+$5,000 per turn", and `multiStage`,
e.g. graduate school). The first time one is drawn, an alert explains it ("↻ Round-wide card: +$5,000 at the
start of each of your next 3 turns"). On every later turn the play screen lists the earlier cards that are
still paying, and the student's own tracker marks it (a "Round-wide cards" column in the table and a "↻ +$5,000"
label under each bar). Class charts do not show it. The data comes from the event log (`ongoing`, `startsOngoing`).

## Discussion & assignment page
Each results screen has one button that opens a separate page: charts, money and cards on the left; on the
right one answer box per question. The shared questions live in `src/data/discussionQuestions.ts` (edit that file
to change them; `{top}`/`{bottom}` are filled with the student's group). Below them come 3 personalized
questions and a short reflection assignment, written by the local model from the student's own cards (or by
the template). Answers are kept in the browser tab and can be downloaded or copied.

## Penny, the guide
Penny (a coin with a red cap, `components/Penny.tsx` and `Guide.tsx`) says what to do in one line with numbered
steps, and walks along the round progress bar one stop per turn.

## Round 3: persona and giving things up
After Round 2 the instructor can open Round 3 (*Open Round 3*). Each student:
1. **Becomes a persona.** Four choices (age, education, family, work) land on one of **five** characters
   (`engine/Persona.ts`: Jessica, Josh, Maya, Omar, Linda), or *Surprise me* builds a one-off persona from the
   same rules and shows the closest character. A persona is decided by rules: it sets the starting money and the
   life-status flags the card rules use (`employed`, `hasChild`, ...), so it changes which cards can come up.
   No AI is involved in the persona. The persona only decides where the player starts: it never removes a card.
   Someone with no partner and no kids can still draw marriage and child cards, unless the player gives up
   "Do not marry" / "Do not have a child" in step 2.
2. **Gives up to three things** (`data/givingUp.ts`: skip college, avoid loans, no regular job, do not marry, ...).
   Their cards leave the deck, and so does every card that needed them (`engine/DeckRestriction.ts`: skip
   college and no card sets `hasDegree`, so graduate school goes too, unless the persona already has a degree).
   Painful surprises (medical bills, accidents, layoffs) are never on the list. A test checks every persona with
   every allowed choice can always draw a card.
3. Plays 4 turns like any round and gets a results page. The server checks the persona against fixed bounds
   (no free money) and allows the choice once.

## Personal questions: how they are chosen
Each student gets exactly three personal questions, and what each one is **about** is fixed by rules from the
student's own results (`studentAnchors` in `server/reflection.ts`): 1) the card that helped most and the card that
hurt most, 2) Round 2 (start vs end) or the final amount vs the class median, 3) Round 3 (persona and what was
given up) or the biggest swing card. The model only phrases them. A model question that does not mention its card
or number is replaced by the template for that slot, so the badge says *Written by*, *Partly written by* (and which
questions are template) or *Template*. They are written once per discussion page and kept until the student presses
*Write new questions*.

## Hosted model instead of Ollama (optional)
If Ollama cannot be installed, point the server at any OpenAI-compatible API. The key stays in the server's
environment and never reaches the browser:
```
$env:AI_API_URL="https://<provider>/v1"; $env:AI_API_KEY="<key>"; $env:AI_MODEL="<model name>"; npm run dev
```
Questions are kept to a fixed size (3 questions of at most 45 words, a short assignment with 3 steps); an
answer that is too long or has the wrong count is replaced by the template.

## Parked: remove one card
The "remove one card" activity was taken out of Rounds 1 and 2. The old screens and server code are saved in
`parked/removal-activity/` (not part of the build). The replay engine `src/engine/Counterfactual.ts` and its
chart are still in `src/`, because the Round 3 "give up a card" idea would reuse them.

## AI reflection (optional, runs locally, no GPU)
On the discussion page (students) and the dashboard (instructor, for the class), the app generates **discussion questions and a
reflection assignment** from the actual results. The app computes all numbers; a small local model only
phrases them.
```
# one time, install https://ollama.com then:
ollama pull qwen2.5:1.5b          # ~1 GB, runs on CPU, handles English and Korean
# smaller / faster:  ollama pull qwen2.5:0.5b   (set OLLAMA_MODEL=qwen2.5:0.5b)
# a bit better:      ollama pull qwen2.5:3b
```
If Ollama is not running, or the model answers badly, built-in templates (English and Korean) are used and the
badge on screen says "Template" instead of "Written by <model>". Settings: `OLLAMA_MODEL`, `OLLAMA_HOST`,
`OLLAMA_TIMEOUT_MS`. Requests are queued one at a time so a laptop CPU is not overloaded.

## Structure
```
server/            Session server (plain Node http, no framework)
  sessions.ts      SessionStore: codes, capacity, locks, rounds, redraw requests. Saved to server/data/
  reflection.ts    Prompt building, Ollama call, template fallback
  index.ts         HTTP routes (+ serves dist/ after a build)
parked/            Code taken out of the app on purpose (remove-one-card activity)
src/
  engine/          Game rules. Plain TypeScript, no React.
    effects/       CardEffect (abstract) + Fixed / Multiplier / Halve / MultiStage / Recurring, EffectFactory
    Card, Deck, Round, PlayerState, EventLog, RedrawPolicy, ClassStatistics, Game ...
  net/SessionApi.ts  Interface + HTTP client for the server (tests plug in an in-memory one)
  shared/          Types shared by app and server (api.ts), money formatting
  data/cards.json  40 approved cards with chain rules (edit or add cards here, no code change needed)
  data/discussionQuestions.ts  the shared discussion questions
  ui/              GameContext, screens, components, charts, view models
  styles/          tokens.css, base.css, components.css, screens.css
```

## OOP used
- **Strategy + Factory**: card effects (`CardEffect` subclasses, `EffectFactory`) and the redraw rule (`RedrawPolicy`).
- **Inheritance**: `RecurringEffect extends MultiStageEffect`.
- **Immutable value object**: `PlayerState`; a redraw restores the turn-start snapshot.
- **Observer**: `Game extends Observable`; React subscribes with `useSyncExternalStore`.
- **Facade**: `Game` is the only thing screens call.
- **Dependency injection**: `createGame()` wires the HTTP API and storage; tests inject an in-memory API.
- **Replayable rounds**: a `Round` records its actions; seed + actions rebuild it exactly.

## Assumptions / open questions
- "Divorce: +2" on the handout is implemented as halving wealth (÷2).
- Halving and ×1.2 apply only to positive wealth.
- "Per round" recurring amounts are paid once per turn.
- Grad school: −$30,000 now, −$10,000 each later turn.
- Round 1 start is $10,000; Round 2 starts come from `[2k, 5k, 10k, 15k, 25k, 40k]`.
- Cards are drawn in each student's browser, so the rules are enforced by the app, not hardened against a
  determined cheater. That is fine for a classroom; a competition would need server-side drawing.
- Session data lives in memory and `server/data/sessions.json` (kept 24 h). There are no accounts.
- A student who closes the tab loses the saved login on that device; the instructor can remove their name and
  they can join again with a new round.
