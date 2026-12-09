# Test de niveau en ligne — Spécification d'implémentation

> Document destiné à Claude Code. Il décrit tout ce qu'il faut pour implémenter le **test de niveau** de Mael Professional English : parcours, sections chronométrées, banque de questions complète (avec corrigé et scripts audio), calcul du niveau, recommandation de programme, rapport de résultats et données.
> Langue de l'interface : **français** (les questions du test sont en anglais). Identifiants techniques en anglais.
> Stack, charte graphique et table `leads` : identiques à `DIAGNOSTIC_SPEC.md` (sections 2, 9 et 10). Rôle coach : celui de `COACHING_SPEC.md` (section 3). Moteur TTS et enregistrement audio : ceux de `STORY_MODE_SPEC.md`.

## 0. Décisions du 2026-12-08 (elles priment sur la suite du document)

Le test de niveau est un **produit marketing** : il doit donner envie de rejoindre la plateforme en montrant sa fonction phare, Talk with Team Ish.

1. **Conversation de 3 minutes avec Team Ish** (remplace la section 4 « Expression orale » à 3 enregistrements) : après l'email, une conversation vocale avec Anisha de Team Ish (agent ElevenLabs d'un jeu de rôle du Labo étiqueté « placement »), au niveau de difficulté du résultat écrit (Pré-A1/A1 → 1 … C1 → 5). Le débrief (Claude) donne **tout de suite** un niveau oral indicatif et le rapport cite **les phrases de la personne, corrigées**. Le coach peut toujours écouter, noter (1–4 × 4 critères), commenter, ajuster le programme et publier. Une conversation par tentative et par email tous les 30 jours, 3 par IP et par jour.
2. **Lecture à voix haute avec la reconnaissance vocale du navigateur** (gratuite) : 5 phrases, pourcentage de mots compris, recalculé côté serveur ; combiné aux items P pour l'indicateur de prononciation.
3. **Audios voix Team Ish** : les clips d'écoute sont joués par Stacy, Maël et Anisha (et des invités : Mrs Boateng, Mariam, Mark Bell), voix ElevenLabs choisies par personnage dans l'admin.
4. **Rapport qui donne envie** : 2 mots du jour pour le métier de la personne (ceux de The Vocabulary I Need), « Demander mon accès » (demande d'inscription avec le résultat), partage du résultat (texte WhatsApp, sans donnée personnelle).
5. **Partie écrite raccourcie** : **3 questions par niveau** (grammaire 15 en 7 min, vocabulaire 15 en 6 min ; écoute inchangée). Niveau validé à 2/3 ; mention « + » = niveau réussi sans faute et au moins une bonne réponse au niveau supérieur. Items retenus : G01 G03 G05 G06 G07 G08 G11 G12 G13 G16 G17 G18 G21 G23 G25 ; V01 V02 V04 V05 V06 V07 V09 V10 V12 V13 V14 V15 V17 V18 V20.
6. **Programmes** : **MaelEnglish Essentials Beginner** (Pré-A1 → A2+), **Intermediate** (B1, B1+), **Advanced** (B2 → C1), 8 semaines, page `/programmes/essentials` (au lieu de « Niveau 1/2/3 » et 12 semaines).

Mise en œuvre : voir CLAUDE.md « Placement test » et DECISIONS.md. Adaptations techniques : MongoDB (pas de tables SQL), actions serveur (pas de routes REST), banque en TypeScript vérifiée par les tests, vue coach dans l'admin (`/admin/test-de-niveau`).

---

## 1. Objectif

Un test en ligne **chronométré** (~35 min, + 5 min d'oral facultatif) qui :

1. estime le **niveau global** de l'apprenant sur l'échelle CECRL (Pré-A1 → C1) ;
2. donne un niveau **par compétence** : grammaire, vocabulaire, compréhension orale, plus un indicateur de **prononciation** ;
3. recommande le **niveau de programme** adapté (Niveau 1 Débutant, Niveau 2 Intermédiaire, Niveau 3 Avancé — voir `BUSINESS_ENGLISH_SYLLABUS.md`) ;
4. affiche immédiatement un **rapport court** : niveau, points forts, 3 priorités maximum (grammaire, vocabulaire, écoute, prononciation, oral…), programme recommandé, appel à l'action.

Différence avec le diagnostic : le diagnostic porte sur le **parcours et les freins** ; le test de niveau mesure les **compétences**. Les deux sont indépendants mais peuvent être reliés (section 11).

### Public
Professionnels francophones d'Afrique de l'Ouest (ONG, entrepreneurs, banques/entreprises), du grand débutant au niveau avancé. Beaucoup ont un bon niveau écrit et un oral faible : le test doit le faire apparaître.

### Principes
- **Contexte professionnel dès la première question** (personnages fictifs récurrents du programme : Grace Mensah, Koffi Adjei, Aïcha Traoré, Mariam Diallo, Mark Bell…).
- Difficulté **croissante** dans chaque section (A1 → C1).
- Option **« Je ne sais pas »** sur chaque question : réduit le hasard et rend le résultat plus fiable. Comptée comme fausse, mais enregistrée à part.
- Résultat **indicatif** : le test ne remplace pas une certification officielle (TOEIC, IELTS). Le dire dans le rapport.
- Ton bienveillant : jamais « échec », jamais de comparaison avec d'autres personnes.

---

## 2. Vue d'ensemble du test

| # | Section | Contenu | Questions | Temps | Points |
|---|---|---|---|---|---|
| 0 | Auto-évaluation | 3 questions sur la perception de son niveau | 3 | non chronométré | — |
| 1 | Grammaire | QCM, 5 par niveau A1→C1 | 25 | **12 min** (section) | 35 |
| 2 | Vocabulaire | QCM, 4 par niveau A1→C1 | 20 | **8 min** (section) | 25 |
| 3a | Compréhension orale | 5 audios (1 par niveau) × 3 questions | 15 | **par audio** (voir 5.3) | 30 |
| 3b | Prononciation (écoute) | Discrimination de sons, accent de mot, terminaisons | 6 | **par item** (voir 5.3) | 10 |
| 4 | Expression orale (facultatif) | Lecture à voix haute + 2 réponses courtes enregistrées | 3 | ~5 min | analysé par le coach |
| | **Total** | | **66 + 3** | **~35 min** (+5) | **100** |

---

## 3. Parcours utilisateur

1. **Accueil** (`/test-de-niveau`) — titre, promesse (« Découvrez votre niveau d'anglais professionnel en 35 minutes »), ce qui est évalué, durée, conseils : écouteurs, endroit calme, connexion stable, test chronométré par section. Bouton « Commencer le test ».
2. **Vérification technique** — lecture d'un audio test (« Can you hear this clearly? ») + bouton « J'entends bien » / « Je n'entends rien » (aide : volume, écouteurs). Précharge les audios de la section 3 en arrière-plan.
3. **Auto-évaluation** (section 6.1) — 3 questions, non chronométrées.
4. **Écran de transition** avant chaque section : nom, nombre de questions, durée, consigne. Bouton « Je suis prêt(e) » : **le chronomètre démarre au clic**. Les transitions ne sont pas chronométrées (pause possible entre les sections).
5. **Section 1 — Grammaire**, puis transition.
6. **Section 2 — Vocabulaire**, puis transition.
7. **Section 3 — Compréhension orale et prononciation**, puis transition.
8. **Section 4 — Expression orale (facultative)** : « Voulez-vous faire la partie orale (5 min) ? Elle permet à votre coach d'évaluer votre prononciation et votre aisance. » Boutons « Oui, je la fais » / « Passer ». Masquée si `PLACEMENT_SPEAKING_ENABLED=false` ou si le micro est indisponible.
9. **Capture d'email** — mêmes champs et consentements que `DIAGNOSTIC_SPEC.md` section 5, adaptés : « Votre résultat est prêt. Où devons-nous l'envoyer ? »
10. **Écran de calcul** — « Calcul de votre niveau… » (1–3 s, calcul serveur).
11. **Rapport de résultats** (section 8), envoyé aussi par email.

Exigences :
- **Mobile-first** (375px), une question par écran.
- Progression et réponses sauvegardées **côté serveur** à chaque réponse (et en localStorage dans un try/catch en secours). Fermer puis rouvrir la page reprend au bon endroit, **chronomètre compris** (voir 4.2).
- Navigation **avant/arrière libre à l'intérieur d'une section** chronométrée, avec bouton « Marquer pour revoir » ; impossible de revenir à une section terminée.
- Bouton « Terminer la section » : confirmation si des questions sont sans réponse (« 3 questions sans réponse. Terminer quand même ? »).

---

## 4. Chronométrage

### 4.1 Règles
- **Sections 1 et 2** : un chronomètre pour toute la section (12 min, 8 min).
- **Section 3** : un chronomètre **par audio** (compréhension) et **par item** (prononciation), car la durée dépend de l'audio. Formule (5.3).
- Affichage permanent en haut de l'écran (mm:ss). Alerte visuelle à **2 min** (texte corail) et **30 s** (badge corail plein + annonce `aria-live="polite"`).
- À 0 : la section (ou l'audio) est **soumise automatiquement**, message « Temps écoulé — vos réponses ont été enregistrées », passage à la transition suivante. Les questions sans réponse comptent comme fausses (`timed_out: true`).

### 4.2 Chronomètre faisant autorité côté serveur
- Au clic « Je suis prêt(e) », le client appelle `POST /api/placement/sections/:sectionId/start` ; le serveur enregistre `started_at` et `deadline_at` et les renvoie.
- Le client affiche le compte à rebours à partir de `deadline_at` (corrigé du décalage d'horloge client/serveur mesuré à l'appel).
- Toute réponse reçue après `deadline_at + 10 s` (tolérance réseau) est **ignorée** et journalisée.
- Si la page est rechargée, le chronomètre **continue** (il ne se met pas en pause). Si l'apprenant revient après l'échéance, la section est clôturée avec les réponses déjà enregistrées.
- Section 3 : le chronomètre d'un audio ne démarre **qu'une fois l'audio chargé** (indicateur « Chargement de l'audio… »), pour ne pas pénaliser les connexions lentes.

---

## 5. Sections et banque de questions

### 5.0 Format des items (`content/placement/items.v1.json`)

```json
{
  "version": "v1",
  "sections": [
    {
      "id": "grammar",
      "duration_seconds": 720,
      "items": [
        {
          "id": "G01",
          "cefr": "A1",
          "tags": ["be"],
          "type": "mcq",
          "stem_en": "Grace ___ the project manager at Lumen Water Alliance.",
          "options": [
            { "id": "a", "text": "am" },
            { "id": "b", "text": "is" },
            { "id": "c", "text": "are" },
            { "id": "d", "text": "be" }
          ],
          "answer": "b"
        }
      ]
    },
    {
      "id": "listening",
      "clips": [
        {
          "id": "L1",
          "cefr": "A1",
          "audio_file": "placement/v1/L1.mp3",
          "duration_seconds": 25,
          "max_plays": 2,
          "voices": [{ "speaker": "Grace", "accent": "ghanaian", "gender": "female" }],
          "script_en": "…",
          "items": [ { "id": "L1-1", "cefr": "A1", "tags": ["specific_info"], "type": "mcq", "stem_en": "…", "options": [], "answer": "a" } ]
        }
      ]
    }
  ]
}
```

Règles techniques :
- Le fichier de contenu est **côté serveur uniquement** (hors de `public/`, jamais importé dans un composant client). L'API renvoie les items **sans `answer`** ni `script_en`. La correction se fait côté serveur.
- Ordre des items **fixe** (difficulté croissante) ; ordre des options **mélangé** par tentative (graine stockée dans la tentative), sauf « Je ne sais pas » toujours en dernier et les items A/B de prononciation (ordre fixe).
- Validation du fichier par schéma zod (`npm run content:validate`) : identifiants uniques, `answer` présent dans `options`, `cefr` valide, nombre d'items par niveau conforme au tableau de la section 2.
- Champ facultatif `explanation_fr` par item (vide en v1, utile plus tard pour la vue coach).
- Toute modification de la banque = nouvelle version (`items.v2.json`) ; chaque tentative enregistre `item_bank_version`.

### 5.1 Section 1 — Grammaire (25 questions, 12 min)

Consigne (FR) : « Choisissez la réponse correcte pour compléter chaque phrase. »

| ID | CECRL | Tag | Phrase | Options | Réponse |
|---|---|---|---|---|---|
| G01 | A1 | `be` | Grace ___ the project manager at Lumen Water Alliance. | a) am · b) is · c) are · d) be | **b** |
| G02 | A1 | `present_simple` | Ibrahim ___ in Ouagadougou. | a) work · b) works · c) working · d) is work | **b** |
| G03 | A1 | `questions` | "___ do you start work?" — "At 8 o'clock." | a) What time · b) Where · c) Who · d) How much | **a** |
| G04 | A1 | `articles` | Esi is ___ engineer. | a) a · b) an · c) the · d) — (rien) | **b** |
| G05 | A1 | `prepositions` | The meeting is ___ Monday. | a) in · b) at · c) on · d) to | **c** |
| G06 | A2 | `past_simple` | Last week, Koffi ___ to Accra for a meeting. | a) go · b) goes · c) went · d) has gone | **c** |
| G07 | A2 | `present_continuous` | Sorry, Aïcha can't come to the phone. She ___ a presentation right now. | a) gives · b) is giving · c) gave · d) give | **b** |
| G08 | A2 | `comparatives` | This supplier is ___ than the old one. | a) cheap · b) cheaper · c) more cheap · d) cheapest | **b** |
| G09 | A2 | `future_forms` | We ___ the donor next Tuesday. Everything is arranged. | a) have met · b) are meeting · c) met · d) will meeting | **b** |
| G10 | A2 | `quantifiers` | We don't have ___ time before the deadline. | a) many · b) much · c) a few · d) some | **b** |
| G11 | B1 | `present_perfect` | I ___ the report yet. Can I send it this afternoon? | a) didn't finish · b) haven't finished · c) don't finish · d) wasn't finishing | **b** |
| G12 | B1 | `conditionals` | If the bank ___ the loan, we will open a second shop. | a) approves · b) will approve · c) approved · d) would approve | **a** |
| G13 | B1 | `modals` | You ___ wear a suit to the workshop. Casual clothes are fine. | a) mustn't · b) don't have to · c) can't · d) shouldn't | **b** |
| G14 | B1 | `passive` | The new contracts ___ by the director last Friday. | a) signed · b) were signed · c) have signed · d) are signing | **b** |
| G15 | B1 | `gerund_infinitive` | We are looking forward to ___ with your team. | a) work · b) to work · c) working · d) worked | **c** |
| G16 | B2 | `conditionals` | If we ___ the proposal earlier, we would have won the contract. | a) sent · b) had sent · c) would send · d) have sent | **b** |
| G17 | B2 | `reported_speech` | Mark said that the foundation ___ the budget the following month. | a) will review · b) would review · c) reviews · d) is reviewing | **b** |
| G18 | B2 | `relative_clauses` | The consultant ___ report we discussed has left the company. | a) who · b) which · c) whose · d) whom | **c** |
| G19 | B2 | `modals` | Daniel isn't answering. He ___ be in the board meeting. | a) must · b) can't · c) should to · d) has | **a** |
| G20 | B2 | `present_perfect` | We ___ with this partner for six years, and the relationship is excellent. | a) work · b) are working · c) have been working · d) worked | **c** |
| G21 | C1 | `advanced_structures` | Not only ___ the targets, but we also reduced costs. | a) we met · b) did we meet · c) we did meet · d) met we | **b** |
| G22 | C1 | `conditionals` | If she had accepted the job in Accra, she ___ our regional director now. | a) would be · b) would have been · c) will be · d) had been | **a** |
| G23 | C1 | `advanced_structures` | The donor insists that every expense ___ supported by a receipt. | a) is being · b) be · c) will be · d) to be | **b** |
| G24 | C1 | `advanced_structures` | ___ the figures, the committee decided to postpone the launch. | a) Having reviewed · b) Reviewed · c) To have reviewed · d) Have reviewed | **a** |
| G25 | C1 | `advanced_structures` | I wish I ___ more time to prepare for yesterday's negotiation. | a) have · b) had · c) had had · d) would have | **c** |

Groupes de tags (utilisés pour les priorités, section 7.4) :
- `foundations` : be, present_simple, questions, articles, prepositions, quantifiers, comparatives
- `verb_tenses` : past_simple, present_continuous, present_perfect, future_forms, passive
- `complex_structures` : conditionals, modals, reported_speech, relative_clauses, gerund_infinitive, advanced_structures

### 5.2 Section 2 — Vocabulaire professionnel (20 questions, 8 min)

Consigne : « Choisissez le mot ou l'expression qui convient. »

| ID | CECRL | Tag | Phrase | Options | Réponse |
|---|---|---|---|---|---|
| V01 | A1 | `work_basics` | A person at your level who works in the same organisation is your ___. | a) colleague · b) customer · c) visitor · d) boss | **a** |
| V02 | A1 | `email` | Please write your email ___ so I can send you the document. | a) address · b) number · c) desk · d) office | **a** |
| V03 | A1 | `work_basics` | I work in an office. My computer is on my ___. | a) desk · b) chair · c) door · d) floor | **a** |
| V04 | A1 | `meetings` | Can we ___ a meeting on Thursday? | a) make · b) have · c) do · d) take | **b** |
| V05 | A2 | `finance` | The ___ is the money you receive every month for your work. | a) salary · b) price · c) bill · d) receipt | **a** |
| V06 | A2 | `email` | Formal email: "I look forward to hearing from you. ___, Aïcha" | a) Best regards · b) See ya · c) Hello · d) Dear | **a** |
| V07 | A2 | `travel` | I need to ___ a hotel room for my trip to Lagos. | a) book · b) buy · c) take · d) do | **a** |
| V08 | A2 | `phrasal_verbs` | Can you ___ this form and send it back to me? | a) fill in · b) fill up · c) fill on · d) fill to | **a** |
| V09 | B1 | `meetings` | Let's move on to the next item on the ___. | a) agenda · b) minutes · c) diary · d) invoice | **a** |
| V10 | B1 | `projects` | We must finish the report before the ___ on 30 June. | a) deadline · b) timeline · c) headline · d) guideline | **a** |
| V11 | B1 | `finance` | Our sales went up by 20%. In other words, they ___. | a) increased · b) decreased · c) stayed the same · d) fell | **a** |
| V12 | B1 | `phrasal_verbs` | The meeting was ___ because the director was ill. | a) called off · b) called up · c) put on · d) set up | **a** |
| V13 | B2 | `negotiation` | Both sides made ___ to reach an agreement. | a) concessions · b) confessions · c) conclusions · d) conditions | **a** |
| V14 | B2 | `collocations` | Please ___ attention to the deadlines in the contract. | a) pay · b) give · c) take · d) make | **a** |
| V15 | B2 | `finance` | The total value of the sales a company makes in a year is its ___. | a) turnover · b) profit · c) budget · d) margin | **a** |
| V16 | B2 | `formal_register` | Choose the most formal option: "We need to ___ this problem quickly." | a) address · b) sort out · c) fix up · d) deal out | **a** |
| V17 | C1 | `idioms` | The two organisations spent weeks ___ out the details of the partnership. | a) hammering · b) knocking · c) beating · d) striking | **a** |
| V18 | C1 | `formal_register` | The proposal was rejected because it did not ___ with the donor's guidelines. | a) comply · b) agree · c) obey · d) respect | **a** |
| V19 | C1 | `collocations` | A ___ approach means acting before problems happen. | a) proactive · b) reactive · c) productive · d) protective | **a** |
| V20 | C1 | `collocations` | The CEO's speech was intended to ___ confidence among investors. | a) restore · b) repair · c) return · d) recover | **a** |

(Les options sont mélangées à l'affichage : le fait que la bonne réponse soit souvent « a » dans ce tableau n'a pas d'importance.)

Groupes de tags : `core_business` = work_basics, email, meetings, travel, finance, projects ; `advanced_business` = negotiation, collocations, formal_register, idioms, phrasal_verbs (B1+).

### 5.3 Section 3 — Compréhension orale et prononciation

**Règles d'écoute**
- Chaque audio peut être écouté **2 fois maximum** (compteur visible : « Écoutes restantes : 1 »). Pas de barre de défilement, pas de pause/retour arrière pendant la lecture (bouton lecture uniquement).
- Les questions de l'audio sont **visibles avant et pendant l'écoute**.
- Chronomètre par audio (compréhension) : `2 × durée de l'audio + 15 s × nombre de questions + 10 s`. Par item de prononciation : `2 × durée de l'audio + 15 s`. Durées calculées à partir des fichiers réels au moment de la génération (stockées dans le JSON).
- Le script n'est **jamais** affiché à l'apprenant pendant le test.

**Production des audios**
- v1 : générés par TTS (fournisseur configurable, même interface que `STORY_MODE_SPEC.md`) via `scripts/generate-placement-audio.ts`, MP3 mono 64 kbit/s (léger pour les réseaux mobiles), stockés dans le bucket public `audio/placement/v1/`.
- **Variété d'accents** (réalité des apprenants : Ghana, Nigeria, international) : voir la colonne « Voix » ci-dessous. Si le fournisseur n'a pas l'accent demandé, utiliser une voix neutre et le noter dans le JSON.
- Les items P05 et P06 comparent une prononciation correcte et une prononciation fautive : ils doivent être **enregistrés par un humain** (Mael). Tant que les fichiers sont absents, ces items sont **désactivés** automatiquement et la prononciation est notée sur 4 items (règle de proportion, section 7.1).

#### 3a. Compréhension orale (5 audios, 15 questions)

Consigne : « Écoutez l'audio et répondez aux questions. Vous pouvez l'écouter deux fois. »

**L1 — A1 — Message vocal** · Voix : Grace (femme, accent ghanéen), débit lent · ~25 s

> Hello, this is Grace Mensah from Lumen Water Alliance in Accra. I'm calling about our meeting next week. I'm sorry, I can't come on Tuesday. Can we meet on Thursday at ten thirty? Please call me back on 024 553 8190. Thank you. Bye!

| ID | Tag | Question | Options | Réponse |
|---|---|---|---|---|
| L1-1 | `specific_info` | Who is calling? | a) Grace Mensah · b) Mariam Diallo · c) Fatima Bello · d) Esi | **a** |
| L1-2 | `specific_info` | Which day does Grace want to meet? | a) Monday · b) Tuesday · c) Thursday · d) Friday | **c** |
| L1-3 | `numbers` | What time does she suggest? | a) 10:13 · b) 10:30 · c) 2:30 · d) 10:00 | **b** |

**L2 — A2 — Réservation d'hôtel (dialogue)** · Voix : Mrs Boateng (femme, accent ghanéen), Koffi (homme, accent ouest-africain neutre), débit modéré · ~50 s

> **Mrs Boateng:** Good afternoon, Coral Bay Hotel. How can I help you?
> **Koffi:** Hello. I'd like to book a room, please, from the twelfth to the fifteenth of March.
> **Mrs Boateng:** So that's three nights. A single room?
> **Koffi:** Yes, a single room. How much is it per night?
> **Mrs Boateng:** It's ninety-five dollars per night, and breakfast is included.
> **Koffi:** Great. Is there Wi-Fi in the room? I need to work in the evening.
> **Mrs Boateng:** Yes, the Wi-Fi is free. Are you here on business?
> **Koffi:** Yes, I'm coming for the agricultural trade fair.
> **Mrs Boateng:** Perfect. Can I have your name, please?
> **Koffi:** Koffi Adjei. A-D-J-E-I.

| ID | Tag | Question | Options | Réponse |
|---|---|---|---|---|
| L2-1 | `numbers` | How many nights will Koffi stay? | a) two · b) three · c) four · d) five | **b** |
| L2-2 | `specific_info` | What is included in the price? | a) breakfast · b) dinner · c) airport transfer · d) parking | **a** |
| L2-3 | `specific_info` | Why is Koffi travelling? | a) for a holiday · b) for a trade fair · c) for a job interview · d) for a training course | **b** |

**L3 — B1 — Point d'avancement en réunion** · Voix : Aïcha (femme, voix neutre), débit normal · ~55 s

> Good morning, everyone. I'd like to give you a quick update on the community health training project. So far, we have completed the training in four of the six districts. Unfortunately, the work in the last two districts has been delayed because heavy rains damaged some of the roads, and our team couldn't travel safely. We now expect to finish by the end of March instead of the end of February. The other issue is transport. Fuel prices have gone up, so we will need about eight percent more for the transport budget. I'll send you a revised budget by Friday. Are there any questions?

| ID | Tag | Question | Options | Réponse |
|---|---|---|---|---|
| L3-1 | `gist` | What is the main purpose of Aïcha's talk? | a) to give a project update · b) to propose a new project · c) to introduce a new colleague · d) to cancel the training | **a** |
| L3-2 | `specific_info` | Why was the work delayed? | a) There were not enough trainers. · b) Heavy rains damaged roads. · c) The budget was cut. · d) The districts refused the training. | **b** |
| L3-3 | `numbers` | How much more money does the team need for transport? | a) 4% · b) 8% · c) 18% · d) 80% | **b** |

**L4 — B2 — Négociation téléphonique** · Voix : Mariam (femme, accent ouest-africain), Koffi (homme), débit naturel · ~75 s

> **Mariam:** Koffi, I've looked at your loan application. The bank is interested, but we have a few concerns.
> **Koffi:** I understand. What are they?
> **Mariam:** Well, your business is only two years old, and your sales depend heavily on one export client.
> **Koffi:** That's true, but we've signed two new contracts with buyers in Ghana since we applied. And honestly, what we really need is a grace period of six months before we start repaying. The new drying equipment won't be fully productive before then.
> **Mariam:** Six months is difficult. I could probably get approval for three months, but only if you provide some form of guarantee — for example, the equipment itself as collateral.
> **Koffi:** Three months is tight… but if the equipment can be the collateral, I think we can work with that. Could you put that in writing?
> **Mariam:** Of course. I'll send you a draft offer early next week, and we can discuss the details then.

| ID | Tag | Question | Options | Réponse |
|---|---|---|---|---|
| L4-1 | `specific_info` | What does Koffi ask for? | a) a lower interest rate · b) six months before he starts repaying · c) a bigger loan · d) help finding a new client | **b** |
| L4-2 | `specific_info` | What condition does Mariam set for a three-month grace period? | a) more sales in Ghana · b) a guarantee, such as the equipment · c) a second business partner · d) a larger first payment | **b** |
| L4-3 | `inference` | How does Koffi feel about the offer at the end? | a) He rejects it completely. · b) He finds it difficult but acceptable. · c) He is very enthusiastic. · d) He wants to try another bank. | **b** |

**L5 — C1 — Intervention d'un bailleur** · Voix : Mark Bell (homme, accent britannique), débit rapide (vitesse ×1,1) · ~55 s

> Thank you all for coming. Before we open the floor, I want to be candid about where the Foundation is heading. Over the past three funding rounds, we've received a great many proposals that described activities in impressive detail — workshops held, materials distributed, people trained. What they rarely told us was what had actually changed as a result. Going forward, our board has made it clear that we'll be prioritising evidence of measurable outcomes over lists of activities. That doesn't mean smaller organisations are at a disadvantage — quite the opposite, in fact. Some of the most convincing evidence we've seen has come from modest projects that tracked a handful of indicators rigorously. So my advice would be: fewer promises, better data.

| ID | Tag | Question | Options | Réponse |
|---|---|---|---|---|
| L5-1 | `inference` | What does Mark suggest about many past proposals? | a) They were too expensive. · b) They focused on activities rather than results. · c) They came from organisations that were too small. · d) They were submitted late. | **b** |
| L5-2 | `specific_info` | What is Mark's view of smaller organisations? | a) They will find it harder to get funding. · b) They can compete if they measure their results well. · c) They should merge with larger NGOs. · d) They are no longer eligible. | **b** |
| L5-3 | `gist` | What does "fewer promises, better data" mean here? | a) Promise less, but measure your impact carefully. · b) Send shorter proposals with no figures. · c) Avoid making commitments to the donor. · d) Collect data on every single activity. | **a** |

Tous les items L1-x portent le niveau A1, L2-x A2, L3-x B1, L4-x B2, L5-x C1.

#### 3b. Prononciation (6 items, écoute)

Consigne : « Écoutez et choisissez ce que vous entendez. » Ces items ciblent les difficultés fréquentes des francophones. Ils ne portent pas de niveau CECRL : ils alimentent l'**indicateur de prononciation** (7.3). Pas d'option « Je ne sais pas » pour les items à 2 choix.

| ID | Tag | Audio | Question | Options | Réponse |
|---|---|---|---|---|---|
| P01 | `sounds` | "Please don't leave the meeting." | Which word do you hear? | a) leave · b) live | **a** |
| P02 | `sounds` | "We need three copies of the contract." | Which word do you hear? | a) three · b) tree · c) free | **a** |
| P03 | `sounds` | "Can you hear me well?" | Which word do you hear? | a) hear · b) ear | **a** |
| P04 | `word_stress` | "development" (prononciation correcte) | Which syllable is stressed? | a) DE-vel-op-ment · b) de-VEL-op-ment · c) de-vel-OP-ment · d) de-vel-op-MENT | **b** |
| P05 | `endings` | Enregistrement A : "We worked late yesterday" avec *worked* prononcé en une syllabe (/wɜːkt/). Enregistrement B : *work-ed* en deux syllabes. | Which recording is correct? | A · B | **A** |
| P06 | `word_stress` | Enregistrement A : "comfortable" accentué à la française (com-for-TA-ble). Enregistrement B : prononciation correcte (COMF-ta-ble). | Which recording is correct? | A · B | **B** |

Sous-groupes : `sounds` = P01–P03 ; `stress_endings` = P04–P06.

### 5.4 Section 4 — Expression orale (facultative, ~5 min)

Réutilise le composant d'enregistrement du défi oral (`STORY_MODE_SPEC.md` 5.3) : test micro, temps de préparation, enregistrement, réécoute, **1 nouvelle tentative autorisée par tâche**. Transcription automatique (STT) stockée pour le coach.

| ID | Tâche (consigne en français, contenu en anglais) | Préparation | Enregistrement max |
|---|---|---|---|
| S1 | **Lecture à voix haute** du texte ci-dessous | 30 s | 45 s |
| S2 | « Présentez-vous en anglais : votre nom, votre poste, votre organisation et ce que vous faites au quotidien. » | 20 s | 45 s |
| S3 | « Racontez en anglais une difficulté récente au travail et ce que vous avez fait pour la résoudre. » | 30 s | 60 s |

Texte S1 (contient des sons ciblés : *th*, *h* aspiré, terminaisons *-ed*, accent de mot) :

> Thank you for your email. I think we can hold the meeting on Thursday the third of April. Last month, we worked hard and finished the first phase of the project. However, we have had some problems with the budget, and we would like to discuss them with you. I hope this is convenient for your team.

- Aucune note automatique en v1 (pas d'évaluation de prononciation par IA, cohérent avec `COACHING_SPEC.md` section 16).
- Le coach évalue sur 4 critères de 1 à 4 (grille commune de `COACHING_SPEC.md` 5.2) : **prononciation**, **aisance**, **justesse grammaticale**, **richesse du vocabulaire**, plus un commentaire. Il peut **ajuster le programme recommandé** (section 9.3).
- Le rapport affiche « Expression orale : en cours d'analyse par votre coach (sous 48 h ouvrées) ». Quand le coach publie, l'apprenant reçoit un email et le rapport en ligne est mis à jour.

---

## 6. Auto-évaluation (avant le test)

Non chronométrée, non notée. Sert à comparer la perception de l'apprenant à son résultat (souvent révélateur chez les francophones qui se sous-estiment à l'oral).

**sa1** · `single` — À l'oral, en anglais, je peux…
- `A1` me présenter et dire des choses très simples
- `A2` gérer des échanges simples et courants au travail
- `B1` participer à une réunion sur un sujet que je connais, avec des hésitations
- `B2` défendre mon point de vue et négocier avec une certaine aisance
- `C1` m'exprimer avec aisance, même sur des sujets complexes
- `none` je ne parle pas encore anglais (valeur Pré-A1)

**sa2** · `scale` 1–5 — « Quand je parle anglais, on me comprend facilement. »

**sa3** · `scale` 1–5 — « Je comprends un anglophone qui parle à vitesse normale. »

Boutons 1–5 (pas de curseur), 1 = Pas du tout d'accord, 5 = Tout à fait d'accord.

---

## 7. Calcul des résultats (déterministe, côté serveur)

Tout le calcul est dans `lib/placement/scoring.ts`, sans IA, couvert par des tests unitaires.

### 7.1 Score sur 100
- Grammaire : `bonnes / 25 × 35`
- Vocabulaire : `bonnes / 20 × 25`
- Compréhension orale : `bonnes / 15 × 30`
- Prononciation : `bonnes / items actifs × 10` (6 items, ou 4 si P05–P06 désactivés)
- Total arrondi à l'entier. « Je ne sais pas », absence de réponse et temps écoulé = 0.

### 7.2 Niveau CECRL par section (grammaire, vocabulaire, compréhension orale)
Niveaux numérotés : Pré-A1 = 0, A1 = 1, A2 = 2, B1 = 3, B2 = 4, C1 = 5.

1. Pour chaque niveau N (A1…C1), calculer la précision `acc[N]` = bonnes réponses / items du niveau N dans la section.
2. Un niveau est **validé** si `acc[N] ≥ 0,6` (grammaire : 3/5 ; vocabulaire : 3/4 ; écoute : 2/3).
3. **Niveau de la section** = le plus haut niveau validé N tel qu'**au plus un** niveau inférieur à N n'est pas validé (tolère une erreur d'inattention en bas). Si aucun niveau ne remplit la condition → Pré-A1.
4. **Mention « + »** : si le niveau immédiatement supérieur a `acc ≥ 0,4`, le niveau devient « N+ » (ex. A2+). Pas de « + » pour C1. Pré-A1 ne prend pas de « + ».

### 7.3 Indicateur de prononciation
Calculé sur les items P (pas de niveau CECRL) :
- `good` (Bon) : ≥ 80 % de bonnes réponses
- `to_work` (À travailler) : 50–79 %
- `priority` (Priorité) : < 50 %

### 7.4 Niveau global
1. Moyenne pondérée des niveaux numériques des trois sections (sans tenir compte des « + ») : `m = 0,35 × grammaire + 0,25 × vocabulaire + 0,40 × écoute`.
2. Niveau global = `floor(m + 0,2)` (arrondi légèrement prudent).
3. Mention « + » si la partie décimale de `m` est comprise entre 0,5 inclus et 0,8 exclu.
4. Libellés affichés : Pré-A1 « Grand débutant », A1 « Débutant », A2 « Élémentaire », B1 « Intermédiaire », B2 « Intermédiaire avancé », C1 « Avancé ».

### 7.5 Priorités (« ce sur quoi vous concentrer »)
Chaque règle déclenchée produit une priorité avec un **écart** (seuil − précision). On affiche les **3 priorités maximum** avec le plus grand écart ; en cas d'égalité, ordre du tableau. Une règle n'est évaluée que si sa condition de pertinence est vraie.

| id | Déclencheur | Pertinente si | Seuil |
|---|---|---|---|
| `grammar_foundations` | précision grammaire, tags `foundations` | toujours | < 0,7 |
| `verb_tenses` | précision grammaire, tags `verb_tenses` | toujours | < 0,6 |
| `complex_structures` | précision grammaire, tags `complex_structures` | niveau global ≥ B1 | < 0,5 |
| `core_vocabulary` | précision vocabulaire, tags `core_business` | toujours | < 0,7 |
| `advanced_vocabulary` | précision vocabulaire, tags `advanced_business` | niveau global ≥ B1 | < 0,5 |
| `listening_details` | précision écoute, tags `numbers` + `specific_info` | toujours | < 0,6 |
| `listening_gist_inference` | précision écoute, tags `gist` + `inference` | niveau global ≥ A2 | < 0,5 |
| `listening_gap` | niveau écoute ≤ moyenne(grammaire, vocabulaire) − 1 | toujours | écart fixé à 0,5 |
| `pronunciation_sounds` | précision P01–P03 | toujours | < 0,67 |
| `pronunciation_stress` | précision P04–P06 actifs | toujours | < 0,67 |
| `speaking_confidence` | `sa1` < niveau global − 1 **ou** `sa2` ≤ 2 | toujours | écart fixé à 0,4 |

- Si aucune règle n'est déclenchée : une priorité par défaut `next_level` (« Aller plus loin »).
- **Points forts** (1 ou 2 affichés) : section dont le niveau est ≥ niveau global + 1, ou groupe de tags avec précision ≥ 0,8 (au moins 4 items), ou prononciation `good`. Si aucun : « Votre motivation : vous avez fait le test jusqu'au bout. »

### 7.6 Programme recommandé
Basé sur le niveau global (avec « + ») :

| Niveau global | Programme | Note ajoutée |
|---|---|---|
| Pré-A1 | Niveau 1 — Débutant (A1 → A2) | « Nous vous conseillons de commencer avec un accompagnement renforcé sur les bases (appel conseil offert). » |
| A1, A1+, A2 | Niveau 1 — Débutant (A1 → A2) | — |
| A2+ | Niveau 1 — Débutant | « Vous êtes proche du niveau 2 : un court appel permettra de confirmer le bon point de départ. » |
| B1 | Niveau 2 — Intermédiaire (B1 → B1+) | — |
| B1+ | Niveau 2 — Intermédiaire | « Vous êtes proche du niveau 3 : un court appel permettra de confirmer. » |
| B2, B2+ | Niveau 3 — Avancé (B2 → C1) | — |
| C1 | Niveau 3 — Avancé | « Votre niveau est déjà élevé : un coaching individuel ciblé sur vos objectifs peut être plus adapté. » (lien vers l'Espace Coaching) |

Si `listening_gap` ou `speaking_confidence` figure dans les priorités, ajouter sous le programme : « Le coaching individuel est particulièrement utile pour transformer vos connaissances en aisance à l'oral. »

---

## 8. Rapport de résultats

Textes générés à partir de **modèles** (pas d'IA en v1), dans `lib/placement/reportTemplates.ts`. Affichage à l'écran + version email (Resend/Brevo, comme le diagnostic) + bouton « Télécharger en PDF » (feuille de style print).

### 8.1 Ordre des blocs
1. **« {Prénom}, voici votre résultat »** — grand badge du niveau global (ex. « B1 — Intermédiaire »), score sur 100, phrase de description du niveau (8.2).
2. **Détail par compétence** — 3 barres horizontales (Grammaire, Vocabulaire, Compréhension orale) graduées de Pré-A1 à C1, avec le niveau de chaque section ; ligne **Prononciation** avec pastille (Bon / À travailler / Priorité) ; ligne **Expression orale** : « En cours d'analyse par votre coach », « Non passée » ou, après revue, les 4 notes du coach. Suivre le skill `dataviz` pour les barres ; libellés texte toujours visibles (pas seulement la couleur).
3. **Vos points forts** (1–2).
4. **Vos priorités** (1–3 cartes numérotées, style des cartes du site) : titre + explication + ce que le programme fera (8.3).
5. **Votre perception** (seulement si `sa1` diffère du niveau global d'au moins un niveau) :
   - sous-estimation : « Vous situiez votre oral au niveau {sa1}. Vos résultats montrent un niveau {global} : vous en savez plus que vous ne le pensez. L'enjeu est de le transformer en aisance à l'oral. »
   - surestimation : « Vous situiez votre oral au niveau {sa1}. Ce test mesure surtout la grammaire, le vocabulaire et l'écoute : votre oral peut être plus avancé que ces résultats. La partie orale (ou un appel) permettra de le confirmer. »
6. **Programme recommandé** — carte : nom du niveau, objectif CECRL, durée (12 semaines), rythme (1 module par semaine), note éventuelle (7.6).
7. **CTA** — bouton principal « Découvrir le programme {Niveau} » (URL par niveau : `NEXT_PUBLIC_PROGRAM_URL_L1`, `_L2`, `_L3`) ; lien secondaire « Réserver un appel conseil » (WhatsApp ou lien de réservation, configurable) ; lien tertiaire « Faire aussi le diagnostic de parcours » si non fait (section 11).
8. Mention discrète : « Résultat indicatif, calculé automatiquement à partir de vos réponses. Ce test ne remplace pas une certification officielle (TOEIC, IELTS). »

### 8.2 Descriptions des niveaux
| Niveau | Description |
|---|---|
| Pré-A1 | Vous découvrez les bases de l'anglais. Bonne nouvelle : tout reste à construire, avec une méthode adaptée dès le départ. |
| A1 | Vous comprenez et utilisez des expressions très simples du quotidien et du travail. |
| A2 | Vous gérez des échanges simples et courants : vous présenter, parler de votre travail, organiser un rendez-vous. |
| B1 | Vous vous débrouillez dans la plupart des situations professionnelles connues, avec encore des hésitations. |
| B2 | Vous participez à des réunions et défendez vos idées avec une certaine aisance. |
| C1 | Vous vous exprimez avec aisance et précision, même dans des situations complexes. |

### 8.3 Textes des priorités
| id | Titre | Explication | Ce que nous ferons |
|---|---|---|---|
| `grammar_foundations` | Consolider les bases | Certaines structures de base (être, présent, questions, articles, prépositions) ne sont pas encore automatiques. | Des phrases-modèles du monde du travail, répétées à l'oral jusqu'à devenir naturelles. |
| `verb_tenses` | Maîtriser les temps | Passé, présent parfait et futur se mélangent encore : c'est ce qui rend un compte rendu ou une mise à jour difficile. | Des situations réelles (rapport d'activité, point projet) pour pratiquer chaque temps en contexte. |
| `complex_structures` | Gagner en précision | Les conditionnels, le discours rapporté et les structures complexes sont votre prochaine marche. | Des exercices ciblés puis des mises en situation (négociation, propositions) qui les exigent. |
| `core_vocabulary` | Le vocabulaire professionnel essentiel | Il vous manque une partie du vocabulaire courant du travail (réunions, emails, chiffres, voyages). | Un lexique hebdomadaire de 15 à 25 mots clés, réutilisés à l'oral et à l'écrit. |
| `advanced_vocabulary` | Un vocabulaire plus riche et plus formel | Les expressions idiomatiques, les collocations et le registre formel feront la différence face aux partenaires et bailleurs. | Des textes et échanges authentiques (propositions, négociations) et un travail sur les collocations. |
| `listening_details` | Saisir les détails à l'oral | Les chiffres, dates et informations précises vous échappent encore à l'écoute. | Des écoutes courtes et répétées (messages, appels) avec des accents variés. |
| `listening_gist_inference` | Comprendre l'essentiel et l'implicite | Saisir l'idée générale et ce qui est sous-entendu demande encore un effort. | Des écoutes de réunions et d'interventions avec des questions de compréhension globale. |
| `listening_gap` | Votre oreille est en retard sur vos connaissances | Vous comprenez mieux l'anglais écrit que l'anglais parlé : c'est très fréquent quand on a appris surtout par la grammaire. | Beaucoup d'écoute en contexte professionnel, à débit et accents variés (Ghana, Nigeria, international). |
| `pronunciation_sounds` | Les sons de l'anglais | Certains sons absents du français (*th*, *h* aspiré, voyelles longues/courtes) sont encore difficiles à distinguer. | Des exercices courts de discrimination et de répétition, intégrés à chaque semaine. |
| `pronunciation_stress` | L'accent des mots et les terminaisons | L'accent tonique des mots et les terminaisons en *-ed* sont des pièges classiques pour les francophones. | Un point de prononciation par semaine et des enregistrements commentés. |
| `speaking_confidence` | Prendre confiance à l'oral | Vous avez des connaissances, mais vous ne vous sentez pas encore à l'aise pour parler. | Des mises en situation à faible enjeu et des petites victoires régulières. |
| `next_level` | Aller plus loin | Vos résultats sont homogènes : la prochaine étape est de gagner en aisance au niveau supérieur. | Le programme du niveau recommandé, avec des missions de plus en plus exigeantes. |

---

## 9. Vue coach (minimale, v1)

Accès : rôle `coach` (`COACHING_SPEC.md` section 3), pages `/coach/placement`.

### 9.1 Liste des tentatives
Tableau : date, prénom, email, niveau global, score, programme recommandé, statut de l'oral (`not_taken` / `pending_review` / `reviewed`), lien vers le détail. Filtres : statut de l'oral, niveau, période. Export CSV.

### 9.2 Détail d'une tentative
- Auto-évaluation, scores et niveaux par section, précision par niveau et par tag, temps passé par section, nombre de « Je ne sais pas », sections terminées par temps écoulé, changements d'onglet.
- Réponses question par question (bonne réponse, réponse donnée, nombre d'écoutes pour les audios).
- Section orale : lecteur audio des 3 enregistrements + transcription.

### 9.3 Revue de l'oral
- 4 critères notés de 1 à 4 + commentaire (visible par l'apprenant) + note privée (`coach_only`).
- Champ facultatif **« Programme recommandé par le coach »** qui remplace celui du calcul dans le rapport (avec mention « Ajusté par votre coach après écoute de votre oral »). Le calcul initial reste enregistré.
- Bouton « Publier » → mise à jour du rapport + email à l'apprenant.

### 9.4 Statistiques des items (pour améliorer le test)
Page simple : pour chaque item, taux de réussite, taux de « Je ne sais pas », et corrélation item/score total (repère les questions trop faciles, trop difficiles ou ambiguës). À consulter après une cinquantaine de tentatives.

---

## 10. Données

### Table `placement_attempts`
| champ | type |
|---|---|
| id | uuid |
| created_at / completed_at | timestamp (completed nullable) |
| status | text (`in_progress` / `completed` / `abandoned`) |
| item_bank_version | text |
| option_seed | integer |
| lead_id | uuid → `leads`, nullable (rempli à la capture d'email) |
| diagnostic_session_id | uuid → `diagnostic_sessions`, nullable |
| self_assessment | jsonb (`{ sa1, sa2, sa3 }`) |
| sections | jsonb (`{ grammar: { started_at, deadline_at, submitted_at, timed_out }, … }`) |
| scores | jsonb (points et précision par section, par niveau et par tag) |
| section_levels | jsonb (`{ grammar: "B1", vocabulary: "A2+", listening: "A2" }`) |
| pronunciation_indicator | text (`good` / `to_work` / `priority`) |
| overall_level | text |
| overall_score | integer |
| recommended_program | text (`level_1` / `level_2` / `level_3`) |
| program_note | text, nullable |
| focus_areas | text[] |
| strengths | text[] |
| speaking_status | text (`not_taken` / `pending_review` / `reviewed`) |
| coach_review | jsonb, nullable (notes, commentaire, note privée, programme ajusté, reviewed_at) |
| is_retake | boolean |
| tab_switches | integer |
| utm_source / utm_medium / utm_campaign | text, nullable |

### Table `placement_responses`
| champ | type |
|---|---|
| id | uuid |
| attempt_id | uuid → `placement_attempts` |
| item_id | text |
| section | text |
| answer | text, nullable (`dont_know` pour « Je ne sais pas ») |
| is_correct | boolean |
| answered_at | timestamp |
| response_time_ms | integer |
| audio_plays | integer, nullable |
| late | boolean (reçue après l'échéance → ignorée dans le score) |

Une seule ligne par (attempt_id, item_id) : la dernière réponse remplace la précédente (upsert).

### Table `placement_speaking`
| champ | type |
|---|---|
| id | uuid |
| attempt_id | uuid |
| task_id | text (`S1` / `S2` / `S3`) |
| audio_path | text (bucket privé `placement-speaking/`, URL signée) |
| duration_seconds | numeric |
| transcript | text, nullable |
| created_at | timestamp |

### Table `leads` (existante)
Ajouter une colonne `source` (`diagnostic` / `placement`). Réutiliser le lead existant si l'email est déjà connu.

### Routes API
- `POST /api/placement/attempts` — crée une tentative (renvoie id, items sans réponses, durées).
- `POST /api/placement/attempts/:id/self-assessment`
- `POST /api/placement/attempts/:id/sections/:sectionId/start` — démarre le chronomètre (renvoie `deadline_at`, heure serveur).
- `PUT /api/placement/attempts/:id/responses` — enregistre une réponse (upsert) ; rejette après échéance + 10 s.
- `POST /api/placement/attempts/:id/sections/:sectionId/submit`
- `POST /api/placement/attempts/:id/speaking/:taskId` — upload audio.
- `POST /api/placement/attempts/:id/lead` — capture email + consentements.
- `POST /api/placement/attempts/:id/complete` — calcule les résultats ; renvoie le rapport.
- `GET /api/placement/attempts/:id/report` — rapport (accès par jeton aléatoire stocké en cookie httpOnly ; lien email avec jeton signé à durée limitée, jamais l'email dans l'URL).
- Routes coach sous `/api/coach/placement/*` (rôle `coach` vérifié côté serveur + RLS).

### Nouvelles tentatives
Autorisées sans limite, mais marquées `is_retake = true` si le même email a terminé une tentative dans les 30 derniers jours. La vue coach affiche l'historique d'un même email.

---

## 11. Lien avec le diagnostic

- Si un `diagnostic_session_id` est présent dans le navigateur (localStorage), il est rattaché à la tentative, et le prénom/email sont pré-remplis à la capture.
- En fin de rapport, si le diagnostic n'a pas été fait : lien « Faire aussi le diagnostic de parcours (8 min) ».
- Dans l'Espace Coaching, le questionnaire d'accueil pourra afficher le résultat du test de niveau (hors périmètre de ce document, prévoir seulement la clé étrangère).

---

## 12. Charte graphique et interface

Reprendre `DIAGNOSTIC_SPEC.md` section 10, plus :
- **Chronomètre** : pastille en haut à droite, texte bleu marine ; corail à 2 min ; fond corail plein, texte blanc à 30 s.
- **Options de réponse** : grandes cartes cliquables (zone tactile ≥ 48px), sélection = bordure corail + fond corail très léger. « Je ne sais pas » en style secondaire (texte gris, bordure pointillée), séparé des autres options.
- **Lecteur audio** : un gros bouton lecture rond corail, compteur « Écoutes restantes », animation simple pendant la lecture, pas de barre de progression cliquable.
- **Barre de progression** de la section (« Question 7 / 25 ») et indicateur des sections (1 Grammaire · 2 Vocabulaire · 3 Écoute · 4 Oral).
- **Écrans de transition** : carte centrée avec icône, durée en grand, consigne courte, conseil (« Ne restez pas bloqué(e) : utilisez “Je ne sais pas” et passez à la suite »).

---

## 13. Accessibilité, performance, intégrité

- Navigation complète au clavier (touches 1–4 pour choisir une option, Entrée pour valider), labels sur tous les champs, contraste AA, annonces `aria-live` pour le chronomètre.
- Typographie française : espace insécable avant `:`, `?`, `!`, `;` dans les textes français.
- Réseaux lents : audios MP3 64 kbit/s mono préchargés avant chaque audio, pas de grosses images, polices en `font-display: swap`. Si un audio ne se charge pas après 20 s : bouton « Réessayer » et le chronomètre ne démarre pas.
- Intégrité (légère, ce n'est pas un examen surveillé) : changements d'onglet comptés (`visibilitychange`) et affichés au coach uniquement ; sélection de texte désactivée sur les énoncés ; aucune réponse ni script envoyé au client.
- Temps supplémentaire (×1,5) : hors périmètre v1, mais le calcul des échéances doit passer par une fonction `getSectionDuration(attempt, section)` pour l'ajouter facilement.

---

## 14. Confidentialité

- Mentions identiques au diagnostic (`DIAGNOSTIC_SPEC.md` section 12), complétées : enregistrements de l'oral écoutés par le coach, conservés 12 mois puis supprimés (configurable), suppression sur demande.
- Pas de données personnelles dans les URL.
- Les enregistrements sont dans un bucket **privé**, accès par URL signée de courte durée.

---

## 15. Tests

Tests unitaires de `lib/placement/scoring.ts` avec au minimum les cas suivants (« b/n » = bonnes réponses sur nombre d'items du niveau) :

| Cas | Grammaire (A1, A2, B1, B2, C1) | Vocabulaire | Écoute | Résultat attendu |
|---|---|---|---|---|
| A — tout juste | 5,5,5,5,5 | 4,4,4,4,4 | 3,3,3,3,3 ; P 6/6 | sections C1 ; m = 5 → **C1**, 100/100, Niveau 3 + note coaching |
| B — profil intermédiaire | 5,4,3,1,0 | 4,3,2,1,0 | 3,2,1,0,0 ; P 3/6 | grammaire **B1** (B2 = 20 % → pas de +), vocabulaire **A2+** (B1 = 50 %), écoute **A2** (B1 = 33 %) ; m = 0,35×3 + 0,25×2 + 0,4×2 = 2,35 → **A2** (décimale 0,35 → pas de +) ; Niveau 1 ; prononciation `to_work` ; priorité `listening_gap` non déclenchée (écoute 2 > moyenne 2,5 − 1) |
| C — tout « Je ne sais pas » | 0 partout | 0 | 0 ; P 0/6 | toutes sections **Pré-A1**, **Pré-A1**, 0/100, Niveau 1 + note bases |
| D — erreur en bas tolérée | 2,3,3,1,0 | — | — | grammaire **B1** (A1 non validé mais une seule exception tolérée) |
| E — deux trous en bas | 2,2,3,0,0 | — | — | grammaire **Pré-A1** (B1 validé mais deux niveaux inférieurs non validés) |
| F — écart écoute | grammaire B2, vocabulaire B2, écoute A2 | | | m = 0,35×4 + 0,25×4 + 0,4×2 = 3,2 → **B1** ; `listening_gap` déclenchée ; note coaching ajoutée sous le programme |
| G — P05/P06 absents | — | — | P 4/4 actifs | prononciation 10/10, `good` |

Tests aussi pour : rejet des réponses après échéance + 10 s ; reprise après rechargement (chronomètre non réinitialisé) ; aucune clé `answer` ni `script_en` dans les réponses de l'API ; validation du fichier de contenu.

---

## 16. Critères d'acceptation

- [ ] Les 4 sections (+ auto-évaluation) s'enchaînent avec écrans de transition ; la section orale est facultative et masquable par variable d'environnement.
- [ ] Chronomètres conformes (section, audio, item), alertes à 2 min et 30 s, soumission automatique à 0, chronomètre maintenu après rechargement.
- [ ] Le serveur fait autorité sur le temps ; les réponses tardives sont ignorées et journalisées.
- [ ] Chaque audio est limité à 2 écoutes ; le chronomètre d'un audio ne démarre qu'une fois l'audio chargé.
- [ ] « Je ne sais pas » disponible sur chaque QCM (sauf items A/B), compté comme faux, enregistré à part.
- [ ] Les réponses correctes et les scripts ne sont jamais envoyés au navigateur.
- [ ] Calcul du score, des niveaux, des priorités et du programme conforme à la section 7, couvert par les tests de la section 15.
- [ ] Le rapport n'apparaît qu'après saisie de l'email et consentement ; il contient tous les blocs de la section 8 ; il est envoyé par email et imprimable en PDF.
- [ ] Les items P05/P06 sont désactivés automatiquement si leurs fichiers audio manquent.
- [ ] Vue coach : liste, détail, écoute de l'oral, notation 1–4, ajustement du programme, publication avec email à l'apprenant, statistiques des items, export CSV.
- [ ] Rendu correct sur mobile (375px) et desktop ; navigation clavier.
- [ ] Tentatives, réponses, enregistrements et leads enregistrés en base.

## 17. Hors périmètre v1

- Test **adaptatif** (questions choisies selon les réponses précédentes). Le stockage par item et les statistiques de la section 9.4 préparent cette évolution.
- Évaluation **automatique** de la prononciation et de l'oral (`PronunciationProvider`).
- Sections lecture et écrit (présentes dans les tests de mi-niveau et de fin de niveau du programme, pas dans le test d'entrée).
- Rapport personnalisé rédigé par IA (les modèles de texte suffisent en v1).
- Version anglaise de l'interface ; temps supplémentaire pour besoins particuliers.
- Plusieurs versions parallèles du test (formes A/B) pour les nouvelles tentatives.
