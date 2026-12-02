# Goal stories in the Shop — feature plan

Owner idea (2026-11-30): the Shop is the right place to sell **stories**. A learner buys a story built
around **one concrete work goal** (« How to lead a meeting »): the lessons that teach it plus the
conversations that prove it. Buying AI minutes on their own is no longer pushed (the « Buy minutes »
buttons were removed from Talk with Team Ish; minute packs stay in the Shop for now).

Status: **plan, not built.** Open questions at the end need the owner's answers before building.

## 1. What a goal story is

A short Story Mode season with a goal in its name:

| | Season today | Goal story |
|---|---|---|
| Promise | A city and a cast, a level, one learning goal | « After this story you can lead a meeting in English » |
| Length | Many episodes over chapters | **3 to 5 episodes**, about 1–2 hours in total |
| Content | Video → unit (lessons + Lab activities) → role-play | Same: each episode = situation video → lessons & activities → conversation with a character |
| Minutes | `aiMinutesIncluded` | Included, sized for the episodes (≈ 7.5 min each) + one retry |
| End | Recap scene, next-season hook | **Final conversation** on the whole goal + a « goal achieved » card |

Each episode is one step towards the goal. Example, « How to lead a meeting »:

1. **Open the meeting**: greet, state the purpose, set the agenda → conversation: start a team meeting.
2. **Give the floor and keep time**: invite people, move on politely → conversation: a talkative colleague.
3. **Handle disagreement**: rephrase, find common ground → conversation: two people disagree.
4. **Close with actions**: sum up decisions, who does what by when → conversation: wrap up.
5. **Final**: lead a whole short meeting → debrief on all the goals.

Other goals to start with (from the coaching goals and the programmes): job interview, presenting
results, negotiating with a supplier, professional phone calls, handling an unhappy client, small talk
with international partners.

## 2. What already exists (reuse)

Most of the engine is built. A goal story **is** a `StorySeason`:

- Seasons, episodes, characters, places, the episode flow (video → learn → conversation) and the
  debrief score as proof of mastery (`src/lib/story/`, `/histoire`).
- Lessons and Lab activities played by the course players; role-plays with the character's voice.
- Selling a season in the Shop with CinetPay (`StorySeason.priceFcfa`, `StoryEntitlement` source
  « purchase »), price suggestion from conversation minutes (`src/lib/story/pricing.ts`), free preview
  episodes (`freeEpisodes`), minutes per season (`aiMinutesIncluded` + `extraMinutes`).
- JSON import of a season (`npm run story:import`) with role-play drafts.

## 3. What is new

### 3.1 Content model (small changes)

- `StorySeason.format`: `season` (today) | `goal` (new). Goal stories are shown and sold differently.
- `StorySeason.goal`: a short **promise** in English (« Lead a meeting in English ») + `goalSkills[]`
  (3–6 « can do » lines shown before buying and ticked at the end) + a `category` (Meetings, Interviews,
  Presentations, Negotiation, Phone & email, Clients).
- `StorySeason.finalEpisodeId`: the episode whose debrief decides « goal achieved ».
- `StoryProgress` (existing learner state) gets `goalAchievedAt` and the final debrief score.

### 3.2 Shop & discovery

- Shop: a **« Stories »** section first, grouped by category: cover, promise, level, number of episodes,
  « ≈ N h », price, minutes included, « Try the first episode free » when `freeEpisodes` > 0.
- Story page before buying: the promise, the can-do list, the episodes (titles), the cast, a sample
  of the situation video, price and Buy (the existing `BuyButton`).
- Suggestions: on My Learning Space (« A story for your goal »), after a diagnostic (profile → goal),
  and on a coaching (the coach can assign a story as a task — later).

### 3.3 Learner experience

- Same episode player; the story home shows the **goal progress**: can-do lines ticked as episodes are
  passed.
- End: final conversation → « Goal achieved » screen (score, what they can now do, the phrases saved to
  the notebook), a badge per category, and a shareable certificate image (optional, see questions).
- Minutes: the story's own pot (as seasons today); when it runs out the learner can still finish the
  lessons; extra minutes = buy a small top-up **for this story** (reuse `AiTopUp` with a `storyId`).

### 3.4 Admin

- Season editor: a « Goal story » switch showing the goal fields, category, final episode, can-do list.
- A **goal-story template** for the import JSON (5 episodes, characters, role-play drafts per step) so a
  new story can be drafted quickly; optionally an AI first draft of the outline from the goal (Claude),
  checked and finished by staff.
- Sales per story on Admin → Payments (already by item) + completion rate (« goal achieved » / buyers).

## 4. Steps

1. Model fields + checks (`format`, `goal`, `goalSkills`, `category`, `finalEpisodeId`), tests.
2. Admin editor fields + import template; write the first story (« How to lead a meeting »).
3. Shop « Stories » section + story sales page.
4. Goal progress on the story home + « Goal achieved » screen + badges.
5. Story minute top-ups (if wanted).
6. Suggestions (My Learning Space, diagnostic, coaching tasks).

## 5. Open questions for the owner

1. **Price range**: one price for all goal stories (e.g. 10 000 FCFA) or per story?
2. **Free preview**: is the first episode free for every story?
3. **Minutes**: are the story's minutes enough on their own, or can learners buy more for a story?
4. **Minute packs**: keep the general minute packs in the Shop, or remove them once stories are on sale?
5. **Certificate**: a downloadable « goal achieved » certificate, or only the in-app card and badge?
6. **Who writes stories**: staff only, or a first draft by AI from the goal?
7. **First three goals** to build.
8. **Learners without a course**: can someone buy only a story (no course enrolment)? Today Story Mode
   needs a signed-in learner; accounts are still created by staff.
