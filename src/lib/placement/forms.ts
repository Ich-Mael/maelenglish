import type { Clip, Mcq, Option } from "./bank";

/*
 * The placement test's level versions (owner decision 2026-12-16): the person picks their level and
 * gets the matching test. « general » is the original test (bank.ts, A1 → C1, 3 questions a level);
 * « intermediate » covers A2 → B2 and « upper » B1 → C1, with 5 grammar and 5 vocabulary questions per
 * level and 5 clips. Same format, timers and pronunciation part as the general test. Item ids are
 * unique across versions (IG / IV / IL…, UG / UV / UL…); clip audio keys are « I-L1 »… « U-L1 »…
 * (the units stay L1…L5). Server only, like bank.ts: answers and scripts never reach the browser.
 * Any change to these items = a new BANK_VERSION.
 */

const o = (...texts: string[]): Option[] => texts.map((text, i) => ({ id: "abcd"[i], text }));
const mcq = (id: string, cefr: Mcq["cefr"], tag: string, stem: string, options: Option[], answer: string): Mcq => ({ id, cefr, tags: [tag], stem, options, answer });

// ── Intermediate (A2 → B2) ──────────────────────────────────────────────────

export const INT_GRAMMAR: Mcq[] = [
  mcq("IG01", "A2", "past_simple", "We ___ the contract with the new supplier yesterday.", o("sign", "signed", "have signed", "signing"), "b"),
  mcq("IG02", "A2", "future_forms", "Don't worry, I'm sure the client ___ happy with the new design.", o("will be", "is being", "was", "be"), "a"),
  mcq("IG03", "A2", "quantifiers", "There isn't ___ paper in the printer. Can you order some?", o("many", "any", "some", "a few"), "b"),
  mcq("IG04", "A2", "comparatives", "Our new office is ___ building in the district.", o("the most modern", "the more modern", "most modern", "the modernest"), "a"),
  mcq("IG05", "A2", "questions", "How ___ does the bus to Kumasi cost?", o("many", "much", "long", "often"), "b"),
  mcq("IG06", "B1", "present_perfect", "Fatou ___ for this company since 2019.", o("works", "is working", "has worked", "worked"), "c"),
  mcq("IG07", "B1", "passive", "Our products ___ in our factory in Bobo-Dioulasso.", o("make", "are made", "are making", "made"), "b"),
  mcq("IG08", "B1", "gerund_infinitive", "We decided ___ the meeting until next week.", o("postponing", "to postpone", "postpone", "postponed"), "b"),
  mcq("IG09", "B1", "relative_clauses", "The client ___ called this morning wants a new quote.", o("which", "who", "whose", "what"), "b"),
  mcq("IG10", "B1", "conditionals", "If you ___ the form today, we will process it on Monday.", o("send", "will send", "sent", "would send"), "a"),
  mcq("IG11", "B2", "conditionals", "If we ___ a bigger budget, we would hire two more engineers.", o("have", "had", "would have", "will have"), "b"),
  mcq("IG12", "B2", "reported_speech", "The manager asked me where I ___ the files.", o("put", "had put", "have put", "am putting"), "b"),
  mcq("IG13", "B2", "passive", "The report must ___ before the board meeting.", o("finish", "be finished", "finished", "be finishing"), "b"),
  mcq("IG14", "B2", "modals", "Amadou isn't answering his phone. He ___ be in a meeting.", o("must", "can't", "should to", "has to be"), "a"),
  mcq("IG15", "B2", "gerund_infinitive", "We look forward to ___ with your team next year.", o("work", "working", "worked", "be working"), "b"),
];

export const INT_VOCABULARY: Mcq[] = [
  mcq("IV01", "A2", "travel", "Your flight leaves from ___ 12. Please be there 45 minutes before.", o("gate", "door", "platform", "desk"), "a"),
  mcq("IV02", "A2", "email", "I have ___ the price list to this email.", o("attached", "joined", "added on", "stuck"), "a"),
  mcq("IV03", "A2", "work_basics", "She is on ___ this week; she'll be back at the office on Monday.", o("leave", "vacancy", "absence", "rest day"), "a"),
  mcq("IV04", "A2", "finance", "Can you send me the ___ so I can pay for the order?", o("invoice", "receipt", "salary", "budget"), "a"),
  mcq("IV05", "A2", "meetings", "I'm sorry, I can't ___ the meeting tomorrow.", o("attend", "assist", "follow", "visit"), "a"),
  mcq("IV06", "B1", "projects", "The project is ___ schedule: we will finish two weeks early.", o("ahead of", "in front of", "before", "over"), "a"),
  mcq("IV07", "B1", "phrasal_verbs", "Could you ___ the application form and send it back to us?", o("fill in", "fill up", "fill on", "fill out of"), "a"),
  mcq("IV08", "B1", "meetings", "Who will take the ___? We need a written record of the meeting.", o("minutes", "agenda", "points", "hours"), "a"),
  mcq("IV09", "B1", "finance", "Sales are falling, so we need to cut ___.", o("costs", "benefits", "salaries up", "savings"), "a"),
  mcq("IV10", "B1", "work_basics", "She was ___ to regional manager last year.", o("promoted", "advanced", "raised", "upgraded"), "a"),
  mcq("IV11", "B2", "negotiation", "Their first offer was too low, so we made a ___.", o("counter-offer", "back-offer", "return offer", "second price"), "a"),
  mcq("IV12", "B2", "collocations", "Our team works hard to ___ customers' expectations.", o("meet", "reach up", "answer", "fill"), "a"),
  mcq("IV13", "B2", "formal_register", "We would be grateful if you could ___ receipt of this letter.", o("acknowledge", "recognise", "admit", "accept"), "a"),
  mcq("IV14", "B2", "phrasal_verbs", "We've ___ printer ink. Can someone buy more?", o("run out of", "run off", "run down", "run over"), "a"),
  mcq("IV15", "B2", "idioms", "Let's get the ball ___: who would like to start?", o("rolling", "running", "moving", "turning"), "a"),
];

export const INT_CLIPS: Clip[] = [
  {
    id: "L1",
    audio: "I-L1",
    cefr: "A2",
    title: "A change of plan",
    speed: 0.95,
    lines: [{ speaker: "mael", text: "Hi Stacy, it's Maël. Just a quick message about the delivery for the Ouagadougou office. The truck had a problem near Bobo, so the boxes won't arrive today. They'll arrive tomorrow morning, at about nine. There are twelve boxes in total: ten with computers and two with chairs. Can you ask someone to be at the office to receive them? Thanks, talk later." }],
    items: [
      mcq("IL1-1", "A2", "specific_info", "Why won't the boxes arrive today?", o("The truck had a problem.", "The office is closed.", "Stacy is away.", "The order was wrong."), "a"),
      mcq("IL1-2", "A2", "specific_info", "When will the boxes arrive?", o("tomorrow at about 9", "today at 9", "tomorrow afternoon", "next week"), "a"),
      mcq("IL1-3", "A2", "numbers", "How many boxes contain computers?", o("two", "ten", "twelve", "twenty"), "b"),
    ],
  },
  {
    id: "L2",
    audio: "I-L2",
    cefr: "B1",
    title: "Choosing a venue",
    speed: 1,
    lines: [
      { speaker: "anisha", text: "Maël, have you found a room for the training workshop?" },
      { speaker: "mael", text: "I've looked at two. The conference room at the Silmandé Hotel holds sixty people, but it costs four hundred thousand francs a day." },
      { speaker: "anisha", text: "That's too much. We only expect about thirty-five participants." },
      { speaker: "mael", text: "Then the second option is better. The chamber of commerce has a room for forty, and it's half the price. The only problem is that it's free on the fourteenth and fifteenth, not on the tenth as we planned." },
      { speaker: "anisha", text: "Moving it by a few days is fine, as long as we tell the participants this week." },
      { speaker: "mael", text: "OK. I'll book it today and send the new dates to everyone." },
    ],
    items: [
      mcq("IL2-1", "B1", "numbers", "How many participants do they expect?", o("about 35", "40", "60", "400"), "a"),
      mcq("IL2-2", "B1", "specific_info", "Why do they choose the chamber of commerce?", o("It's cheaper and big enough.", "It's closer to the office.", "It includes lunch.", "It's free on the tenth."), "a"),
      mcq("IL2-3", "B1", "specific_info", "What will Maël do today?", o("book the room and send the new dates", "cancel the workshop", "visit the hotel again", "call each participant"), "a"),
    ],
  },
  {
    id: "L3",
    audio: "I-L3",
    cefr: "B1",
    title: "A message from IT",
    speed: 1,
    lines: [
      {
        speaker: "stacy",
        text: "Good morning, everyone. A quick announcement from the IT team. From Monday, we're moving to a new email system. On Monday morning, you'll receive a text message with a six-digit code. Use this code to log in for the first time, then choose a new password. Your old emails will be copied automatically, so you don't need to save anything. If you have any problems, please call the help desk on extension two one four. And one last thing: never share your code with anyone, even if they say they work for IT.",
      },
    ],
    items: [
      mcq("IL3-1", "B1", "gist", "What is the announcement mainly about?", o("a change to the email system", "a new IT colleague", "a problem with the phones", "a training course next week"), "a"),
      mcq("IL3-2", "B1", "numbers", "What is the help desk's extension?", o("204", "214", "240", "241"), "b"),
      mcq("IL3-3", "B1", "inference", "What does Stacy warn people about?", o("people asking for their code", "losing their old emails", "forgetting their new password", "calling the help desk too often"), "a"),
    ],
  },
  {
    id: "L4",
    audio: "I-L4",
    cefr: "B2",
    title: "A customer complaint",
    speed: 1,
    lines: [
      { speaker: "boateng", text: "Maël, I'm calling about last week's order. Half of the juice bottles arrived damaged, and the rest came two days late. We had a conference with two hundred guests and nothing to serve them at breakfast." },
      { speaker: "mael", text: "I'm really sorry, Mrs Boateng. That's not the service we want to give you. Can you tell me exactly how many bottles were damaged?" },
      { speaker: "boateng", text: "About a hundred and twenty. I've taken photos." },
      { speaker: "mael", text: "Please send them to me. We'll replace all the damaged bottles at no cost, and I'll give you a fifteen percent discount on your next order." },
      { speaker: "boateng", text: "The discount is appreciated, but what I really need is to know that it won't happen again." },
      { speaker: "mael", text: "Understood. From now on, your orders will travel with our own driver, not the transport company we used. And I'll call you personally before each delivery." },
    ],
    items: [
      mcq("IL4-1", "B2", "specific_info", "What went wrong with the order?", o("Bottles were damaged and it arrived late.", "The wrong juice was delivered.", "The invoice was wrong.", "The driver was rude."), "a"),
      mcq("IL4-2", "B2", "numbers", "About how many bottles were damaged?", o("15", "120", "200", "220"), "b"),
      mcq("IL4-3", "B2", "inference", "What matters most to Mrs Boateng?", o("being sure it won't happen again", "getting the discount", "sending the photos", "changing supplier"), "a"),
    ],
  },
  {
    id: "L5",
    audio: "I-L5",
    cefr: "B2",
    title: "Lessons from a business",
    speed: 1,
    lines: [
      {
        speaker: "mael",
        text: "When we started, we thought our biggest challenge would be finding customers. In fact, it was keeping the quality of our shea butter the same from one batch to the next. Each cooperative worked in its own way, so one delivery was excellent and the next was not. Rather than buying from more producers, we chose to work with fewer cooperatives and train them properly. It slowed our growth for a year, but the share of products returned by customers dropped from twelve percent to under two, and two cosmetics companies in Europe signed long-term contracts with us. If I had to give one piece of advice, it would be: don't grow faster than your quality.",
      },
    ],
    items: [
      mcq("IL5-1", "B2", "gist", "What was the company's main challenge?", o("keeping the quality consistent", "finding customers", "recruiting staff in Europe", "getting a bank loan"), "a"),
      mcq("IL5-2", "B2", "numbers", "What share of products are returned now?", o("under 2%", "12%", "20%", "about 10%"), "a"),
      mcq("IL5-3", "B2", "inference", "What does « don't grow faster than your quality » mean?", o("Only expand when you can keep quality high.", "Grow as fast as possible.", "Stop working with cooperatives.", "Spend less on training."), "a"),
    ],
  },
];

// ── Upper-intermediate (B1 → C1) ───────────────────────────────────────────

export const UP_GRAMMAR: Mcq[] = [
  mcq("UG01", "B1", "present_perfect", "How long ___ for this organisation?", o("have you worked", "do you work", "are you working", "did you work"), "a"),
  mcq("UG02", "B1", "passive", "The invitations ___ yesterday, so the guests should receive them soon.", o("were sent", "have sent", "sent", "are sent"), "a"),
  mcq("UG03", "B1", "conditionals", "Unless we ___ the price, we'll lose the client.", o("lower", "will lower", "lowered", "don't lower"), "a"),
  mcq("UG04", "B1", "relative_clauses", "This is the town ___ we opened our first branch.", o("where", "which", "that", "when"), "a"),
  mcq("UG05", "B1", "gerund_infinitive", "Would you mind ___ the window? It's quite cold.", o("closing", "to close", "close", "closed"), "a"),
  mcq("UG06", "B2", "conditionals", "If you had told me earlier, I ___ the documents ready now.", o("would have", "would have had", "had", "will have"), "a"),
  mcq("UG07", "B2", "reported_speech", "She told us that she ___ the client the day before.", o("had called", "has called", "calls", "would call"), "a"),
  mcq("UG08", "B2", "passive", "The new policy is expected ___ next year.", o("to be introduced", "being introduced", "to introduce", "introduced"), "a"),
  mcq("UG09", "B2", "modals", "You ___ told me about the change! Now I have to redo everything.", o("should have", "must have", "could", "would"), "a"),
  mcq("UG10", "B2", "future_forms", "By the time we arrive, the meeting ___.", o("will have started", "will start", "has started", "is starting"), "a"),
  mcq("UG11", "C1", "advanced_structures", "Rarely ___ such a strong set of applications.", o("have we received", "we have received", "did we received", "we received"), "a"),
  mcq("UG12", "C1", "advanced_structures", "Had I known about the strike, I ___ the meeting.", o("would have postponed", "would postpone", "had postponed", "will postpone"), "a"),
  mcq("UG13", "C1", "advanced_structures", "___ worries me most is the lack of reliable data.", o("What", "That", "Which", "It"), "a"),
  mcq("UG14", "C1", "advanced_structures", "It's high time we ___ a decision about the supplier.", o("made", "make", "will make", "have made"), "a"),
  mcq("UG15", "C1", "relative_clauses", "The project, ___ funding ran out in March, has been suspended.", o("whose", "which", "of which", "that its"), "a"),
];

export const UP_VOCABULARY: Mcq[] = [
  mcq("UV01", "B1", "meetings", "Let's ___ a date for the next meeting before we leave.", o("set", "put", "place", "settle"), "a"),
  mcq("UV02", "B1", "projects", "The project went ___ budget: we spent 20% more than planned.", o("over", "above of", "out of", "beyond to"), "a"),
  mcq("UV03", "B1", "phrasal_verbs", "Can you ___ the details with the client before Friday?", o("go over", "go off", "go by", "go out"), "a"),
  mcq("UV04", "B1", "email", "Please find ___ the report you requested.", o("attached", "joined", "here join", "enclosed with"), "a"),
  mcq("UV05", "B1", "finance", "After paying all its costs, the company made a ___ of 3 million francs.", o("profit", "benefit", "gain", "win"), "a"),
  mcq("UV06", "B2", "negotiation", "We can be flexible on the price, but the delivery dates are not ___.", o("negotiable", "discussable", "changeable", "arguable"), "a"),
  mcq("UV07", "B2", "collocations", "The new manager quickly ___ the trust of her team.", o("earned", "made", "did", "took"), "a"),
  mcq("UV08", "B2", "formal_register", "Please do not ___ to contact me if you need further information.", o("hesitate", "doubt", "wait", "stop"), "a"),
  mcq("UV09", "B2", "phrasal_verbs", "The deal fell ___ at the last minute.", o("through", "down", "off", "out"), "a"),
  mcq("UV10", "B2", "collocations", "We need to ___ the risk of delays.", o("minimise", "smallen", "lower down", "reduce down"), "a"),
  mcq("UV11", "C1", "idioms", "Let's not ___ the gun: we don't have the final figures yet.", o("jump", "shoot", "fire", "run"), "a"),
  mcq("UV12", "C1", "formal_register", "The new regulations will ___ significant changes in how we report expenses.", o("entail", "consist", "involve in", "imply on"), "a"),
  mcq("UV13", "C1", "collocations", "The report highlights a ___ need for better training.", o("pressing", "pushing", "squeezing", "forcing"), "a"),
  mcq("UV14", "C1", "idioms", "After months of delays, the project is finally back on ___.", o("track", "line", "road", "rail"), "a"),
  mcq("UV15", "C1", "negotiation", "Both parties agreed to ___ the dispute through mediation.", o("settle", "solve up", "finish", "close"), "a"),
];

export const UP_CLIPS: Clip[] = [
  {
    id: "L1",
    audio: "U-L1",
    cefr: "B1",
    title: "Arranging a site visit",
    speed: 1,
    lines: [
      {
        speaker: "stacy",
        text: "Hi Maël, it's Stacy. I've just spoken to the engineers in Tamale. They can show us the new water points on Wednesday, but not in the morning, because they're testing the pumps. So the visit will start at two. It takes about three hours by road from here, so I suggest we leave at half past ten and have lunch on the way. Could you bring the camera and the survey forms? I'll take care of the car. Call me if that doesn't work for you.",
      },
    ],
    items: [
      mcq("UL1-1", "B1", "specific_info", "Why can't the visit take place in the morning?", o("The engineers are testing the pumps.", "The road is closed.", "Stacy has another meeting.", "The car isn't available."), "a"),
      mcq("UL1-2", "B1", "numbers", "What time does Stacy suggest leaving?", o("10:30", "2:00", "3:00", "10:00"), "a"),
      mcq("UL1-3", "B1", "specific_info", "What should Maël bring?", o("the camera and the survey forms", "the car", "lunch for everyone", "spare parts for the pumps"), "a"),
    ],
  },
  {
    id: "L2",
    audio: "U-L2",
    cefr: "B2",
    title: "Choosing a candidate",
    speed: 1,
    lines: [
      { speaker: "anisha", text: "So, which of the two candidates do you prefer for the finance officer role?" },
      { speaker: "mael", text: "On paper, Kwame is stronger: eight years in a large bank and excellent references. But in the interview, he spoke a lot about procedures and very little about people." },
      { speaker: "anisha", text: "And Fanta?" },
      { speaker: "mael", text: "Less experience — three years in a microfinance institution — but she asked very sharp questions about our field offices, and she clearly understood the challenges of working with small cooperatives." },
      { speaker: "anisha", text: "Our biggest weakness right now is the relationship with the field teams, not our procedures." },
      { speaker: "mael", text: "Exactly. I'd go with Fanta, and maybe ask an external auditor to support her during the first year." },
    ],
    items: [
      mcq("UL2-1", "B2", "numbers", "How many years of experience does Kwame have?", o("three", "five", "eight", "eighteen"), "c"),
      mcq("UL2-2", "B2", "specific_info", "Why does Maël prefer Fanta?", o("She understands the work with field teams.", "She has more experience.", "She worked in a large bank.", "She asked for a lower salary."), "a"),
      mcq("UL2-3", "B2", "inference", "What is Anisha's opinion?", o("She agrees that the team needs someone good with the field.", "She prefers Kwame.", "She wants to interview more people.", "She thinks procedures matter most."), "a"),
    ],
  },
  {
    id: "L3",
    audio: "U-L3",
    cefr: "B2",
    title: "The quarter's figures",
    speed: 1,
    lines: [
      {
        speaker: "mariam",
        text: "Let me summarise the quarter. Revenue was up nine percent compared with the same period last year, mainly thanks to the new branch in Abidjan. However, our operating costs rose faster than expected — by almost fourteen percent — largely because of rent and new staff. So, although we're selling more, our margin is actually shrinking. I'm not suggesting we cut staff. What I'm proposing is a freeze on new hires until June, and a review of all our supplier contracts, some of which haven't been renegotiated in five years.",
      },
    ],
    items: [
      mcq("UL3-1", "B2", "gist", "What is Mariam's main point?", o("Sales are up, but the margin is shrinking.", "The Abidjan branch is losing money.", "The company must cut staff.", "Revenue fell this quarter."), "a"),
      mcq("UL3-2", "B2", "numbers", "By how much did operating costs rise?", o("almost 14%", "9%", "4%", "almost 40%"), "a"),
      mcq("UL3-3", "B2", "specific_info", "What does Mariam propose?", o("no new hires until June and a review of supplier contracts", "closing the Abidjan branch", "cutting staff by June", "raising prices"), "a"),
    ],
  },
  {
    id: "L4",
    audio: "U-L4",
    cefr: "C1",
    title: "A difficult conversation with a donor",
    speed: 1.05,
    lines: [
      { speaker: "mark", text: "Anisha, I'll be frank. The board was disappointed by the mid-term report. Two of the five targets are behind, and the explanations felt somewhat vague." },
      { speaker: "anisha", text: "I appreciate your candour, Mark. I'd argue, though, that the delays reflect conditions on the ground rather than poor management. The security situation in the north forced us to suspend activities for six weeks." },
      { speaker: "mark", text: "Nobody disputes that. The issue is that we heard about it from a newspaper, not from you." },
      { speaker: "anisha", text: "That's fair, and it shouldn't have happened. Going forward, I'll send you a short monthly note on risks, so there are no surprises." },
      { speaker: "mark", text: "That would go a long way towards reassuring the board." },
    ],
    items: [
      mcq("UL4-1", "C1", "inference", "What really upset the board?", o("They learned about the problem from the press.", "The project spent too much money.", "Anisha refused to meet them.", "The targets were too ambitious."), "a"),
      mcq("UL4-2", "C1", "specific_info", "Why were activities suspended?", o("because of the security situation", "because of a lack of funds", "because of poor management", "because of heavy rains"), "a"),
      mcq("UL4-3", "C1", "gist", "What does Anisha propose?", o("a short monthly note on risks", "a new mid-term report", "a visit by the board", "changing the targets"), "a"),
    ],
  },
  {
    id: "L5",
    audio: "U-L5",
    cefr: "C1",
    title: "A talk on mobile money",
    speed: 1.1,
    lines: [
      {
        speaker: "mael",
        text: "There's a tendency to assume that once people have a mobile money account, financial inclusion has been achieved. It hasn't. Opening an account is the easy part; using it for anything beyond receiving transfers is where most programmes stall. In our survey of market traders in Lomé and Cotonou, nearly seventy percent had an account, yet fewer than one in five used it to save or to pay suppliers. The barrier wasn't technology — it was trust, and the fear of fees that nobody had explained clearly. So if we want to move the needle, we should be investing less in sign-up campaigns and far more in transparent pricing and patient, face-to-face support.",
      },
    ],
    items: [
      mcq("UL5-1", "C1", "gist", "What is the speaker's main argument?", o("Having an account isn't enough: people must trust it and use it.", "Mobile money has achieved financial inclusion.", "Traders don't have phones.", "Fees should be higher."), "a"),
      mcq("UL5-2", "C1", "numbers", "How many traders used their account to save or pay suppliers?", o("fewer than one in five", "nearly seventy percent", "about half", "one in seventy"), "a"),
      mcq("UL5-3", "C1", "inference", "What does he recommend?", o("clear prices and face-to-face support rather than sign-up campaigns", "more sign-up campaigns", "new technology for traders", "closing small accounts"), "a"),
    ],
  },
];

// ── Listen and repeat (pronunciation, every version) ───────────────────────
/** Heard first (model audio « R-<id> »), then repeated: the browser's speech recognition, re-scored on the server. */
export type RepeatItem = { id: string; text: string };

export const GEN_REPEAT: RepeatItem[] = [
  { id: "GR1", text: "Good morning. My name is Grace." },
  { id: "GR2", text: "Can you send me the report, please?" },
  { id: "GR3", text: "The meeting starts at ten thirty on Thursday." },
  { id: "GR4", text: "We worked late yesterday to finish the project." },
  { id: "GR5", text: "I think we should discuss the budget with the whole team." },
];

export const INT_REPEAT: RepeatItem[] = [
  { id: "IR1", text: "Could you call me back this afternoon?" },
  { id: "IR2", text: "We've already sent the invoice to the client." },
  { id: "IR3", text: "The workshop has been moved to the fifteenth of March." },
  { id: "IR4", text: "If the delivery is late again, we'll change suppliers." },
  { id: "IR5", text: "I'd like to thank everyone for their hard work this year." },
];

export const UP_REPEAT: RepeatItem[] = [
  { id: "UR1", text: "I'd appreciate it if you could confirm the figures by Thursday." },
  { id: "UR2", text: "The third phase depends on the board's approval." },
  { id: "UR3", text: "Although sales have increased, our margins have actually decreased." },
  { id: "UR4", text: "Had we known about the delay, we would have informed our partners." },
  { id: "UR5", text: "We should be investing far more in transparent pricing and support." },
];
