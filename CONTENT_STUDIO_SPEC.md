# Content Studio — Spécification d'implémentation

> Document destiné à Claude Code. Il décrit le **Content Studio** de Mael Professional English : un espace dans l'interface coach où Mael génère avec l'IA, relit, modifie et publie des exercices, des tests et des activités d'écoute, **sans toucher au code**.
> Langue de l'interface : **français** (le contenu d'apprentissage est en anglais). Identifiants techniques en anglais.
> Stack, charte graphique : `DIAGNOSTIC_SPEC.md` (sections 2 et 10). Rôle coach : `COACHING_SPEC.md` (section 3). Moteur TTS : `STORY_MODE_SPEC.md`. Format des items : `PLACEMENT_TEST_SPEC.md` (section 5.0). Modules : `BUSINESS_ENGLISH_SYLLABUS.md`.

---

## 1. Objectif

1. Permettre à Mael de créer en quelques minutes : textes à trous, QCM, tests d'écoute, appariements, remise en ordre de dialogues, tâches d'écriture, scénarios de jeu de rôle, tests de fin de module.
2. Garantir que **tout le contenu reflète la réalité des apprenants** : des professionnels d'Afrique de l'Ouest francophone qui travaillent avec des anglophones (Américains, Britanniques, Australiens, Canadiens, Ghanéens, Nigérians…). Voir la **charte de contexte** (section 2), qui est la pièce centrale de ce document.
3. **Rien n'est publié sans validation humaine.** L'IA rédige des brouillons ; Mael décide.
4. Remplacer le stockage du contenu « en fichiers dans le dépôt » par un stockage en base, versionné et validé, pour les contenus créés dans le Studio.

---

## 2. Charte de contexte

### 2.1 Principe

L'apprenant doit se reconnaître dans chaque exercice. Il apprend l'anglais **pour travailler depuis chez lui avec des anglophones**, et parfois pour voyager. Le contenu part donc de **sa ville, sa nourriture, ses transports, son monnaie, son calendrier, son métier**, et y fait entrer des interlocuteurs anglophones.

Conséquence pédagogique clé : l'apprenant doit savoir **expliquer sa propre réalité en anglais** à un partenaire étranger (« We call it a *woro-woro*, it's a shared taxi »). C'est une compétence à part entière (type d'activité `explain_my_reality`, section 3).

La charte est un fichier de données éditable par Mael dans le Studio (section 2.9). Elle est injectée dans **chaque** prompt de génération et sert de base à la **vérification de contexte** automatique (section 5.3).

### 2.2 Répartition des cadres (`setting`)

Chaque contenu porte un tag `setting` obligatoire :

| `setting` | Description | Part cible |
|---|---|---|
| `local_francophone` | L'apprenant est chez lui (Ouagadougou, Abidjan, Dakar…). Les anglophones viennent à lui : appels, visios, emails, visites de partenaires, missions de bailleurs, clients étrangers. | **~70 %** |
| `regional_anglophone` | Travail avec ou chez les voisins anglophones : Accra, Lagos, Freetown, Monrovia (missions, salons, partenariats transfrontaliers). | **~15 %** |
| `abroad` | Voyage d'affaires aux États-Unis, au Royaume-Uni, en Europe, en Australie : aéroport, hôtel, métro, conférence, dîner d'affaires. | **~15 %** |

- Les parts sont des **paramètres** de la charte (modifiables). Le Studio affiche la répartition réelle du contenu publié par niveau et par module, et la signale si elle s'écarte de plus de 10 points de la cible.
- Au niveau Débutant, privilégier `local_francophone` (≥ 80 %). Le cadre `abroad` augmente avec le niveau.

### 2.3 Pays et villes

**Pays principaux** : Burkina Faso, Côte d'Ivoire, Sénégal, Mali, Togo, Bénin, Niger, Guinée.
**Villes par défaut** : Ouagadougou, Bobo-Dioulasso, Abidjan, Yamoussoukro, Dakar, Bamako, Lomé, Cotonou, Niamey, Conakry.
**Voisins anglophones** : Accra, Kumasi, Lagos, Abuja, Freetown, Monrovia.
**À l'étranger** : New York, Washington DC, Londres, Manchester, Sydney, Toronto, et villes européennes où l'anglais sert de langue de travail (Bruxelles, Genève, Amsterdam).

Varier les pays d'un exercice à l'autre : le programme ne doit pas devenir « burkinabè » ou « ivoirien » uniquement.

### 2.4 Vie quotidienne

**Transports (cadre local et régional)**
- Taxi-moto (zémidjan à Cotonou et Lomé), moto personnelle, taxis partagés (taxis verts à Ouagadougou, woro-woro à Abidjan), minibus (gbaka à Abidjan, Sotrama à Bamako, car rapide à Dakar), bus urbains, taxi brousse et cars interurbains, voiture avec chauffeur (fréquent pour les ONG), applications VTC selon la ville, vols régionaux.
- Le TER de Dakar existe : il peut apparaître dans un contexte dakarois.
- Vocabulaire anglais à enseigner : *motorbike taxi, shared taxi, minibus, bush taxi, intercity bus, driver, ride-hailing app, traffic jam, roadblock, fuel station*.
- **Interdit en cadre local** : tram, métro, ferry de banlieue, vélo en libre-service, neige sur la route. Ces éléments sont **réservés au cadre `abroad`**, où ils sont enseignés comme vocabulaire de voyage.

**Nourriture et restaurants**
- Plats : riz gras, tô, attiéké, alloco, garba, thiéboudienne, yassa, mafé, fonio, brochettes, poulet braisé, poisson braisé, foutou, akassa, pâte.
- Boissons : bissap, jus de gingembre, dêguê, thé (ataya), café Touba, eau en sachet ou en bouteille.
- Lieux : maquis, restaurant d'hôtel, cantine d'entreprise, pause déjeuner au bureau, dîner d'accueil d'une délégation.
- Ne pas centrer les scènes sur l'alcool (public mixte musulman et chrétien) ; une boisson non alcoolisée est le choix par défaut.

**Argent et paiements**
- Franc CFA (FCFA, XOF ; GNF en Guinée). Montants réalistes (un repas au maquis ≠ un repas à Londres).
- Mobile money (paiement, transfert), espèces, virement bancaire, et en cadre international : dollars, livres sterling, euros, taux de change, notes de frais.

**Communication**
- WhatsApp (messages et vocaux) comme canal de travail courant, appels téléphoniques, visio (Zoom, Teams, Meet), email pour le formel.
- Réalités à intégrer naturellement, sans misérabilisme : coupure de courant, connexion instable (« Sorry, my connection dropped »), générateur, réunion décalée.

**Climat et calendrier**
- Saison sèche, saison des pluies, harmattan, forte chaleur. Pas de neige ni d'hiver en cadre local.
- Fêtes et rythmes : Tabaski, Ramadan, Maouloud, Noël, Pâques, fêtes nationales, prière du vendredi, horaires de bureau locaux.
- **Fuseaux horaires** (excellent support pour les exercices de planification) : Burkina, Côte d'Ivoire, Sénégal, Mali, Togo, Guinée, Ghana = GMT (UTC+0) ; Bénin, Niger, Nigeria = UTC+1 ; Londres = UTC+0 / +1 en été ; côte Est des États-Unis = UTC−5 / −4 en été ; Sydney = UTC+10 / +11 en été.

### 2.5 Monde professionnel

Secteurs prioritaires : ONG et projets de développement, bailleurs et fondations, banques et microfinance, agro-industrie et coopératives, start-ups, télécoms, mines, énergie solaire, santé publique, hôtellerie, administration et organisations internationales, commerce import-export.

Situations typiques : rapport à un bailleur, visio avec le siège à Washington ou Londres, accueil d'une délégation, négociation avec un fournisseur ghanéen, appel d'offres, salon professionnel, présentation de résultats, gestion d'un retard de projet, recrutement, atelier de formation.

Personnages : réutiliser le casting récurrent (`BUSINESS_ENGLISH_SYLLABUS.md`) et des noms locaux variés (Ouédraogo, Kaboré, Traoré, Koné, Diallo, Ndiaye, Sow, Kouassi, Yao, Agbodjan, Hounkpatin, Issoufou…). Les anglophones ont des noms plausibles pour leur pays.

**Image des apprenants** : des professionnels compétents, jamais des assistés. Les personnages africains dirigent, décident, négocient et ont l'expertise du terrain.

### 2.6 Interlocuteurs anglophones et variétés d'anglais

Chaque contenu porte un tag `english_variety` : `us`, `uk`, `au`, `ca`, `west_african` (Ghana, Nigeria), ou `international` (non-natifs, ex. un partenaire néerlandais).

- **Orthographe cohérente** dans un même contenu (*organize / organise*, *program / programme*), selon la variété.
- Exercices dédiés aux **différences de vocabulaire** utiles (*elevator / lift, cell phone / mobile, check / bill, schedule, Can I get… / Could I have…*), et à la compréhension de **l'anglais ouest-africain**, que les apprenants entendront le plus.
- Audio : la voix TTS correspond à la nationalité du personnage (accent américain, britannique, australien, ghanéen, nigérian…), selon les voix disponibles chez le fournisseur TTS. Si un accent n'est pas disponible, le Studio le signale au lieu de choisir une autre voix en silence.
- Codes culturels utiles en contexte professionnel : niveau de formalité, small talk, directivité des Américains, understatement britannique, prénoms ou titres.

### 2.7 Cadre `abroad`

Enseigné comme **préparation au voyage d'affaires** : visa et formalités, aéroport et contrôle des passeports, métro et tram, hôtel, conférence, dîner d'affaires, pourboire, paiement par carte, météo froide, réseautage. L'apprenant y est toujours un professionnel en mission (jamais un migrant en difficulté).

### 2.8 À éviter (liste de contrôle automatique)

- Éléments d'infrastructure absents du cadre (tram, métro, neige… en `local_francophone`).
- Plats, fêtes et références culturelles occidentales présentés comme la norme (Thanksgiving, sandwichs au beurre de cacahuète… hors cadre `abroad`).
- Monnaie incohérente (dollars dans un maquis de Ouagadougou).
- Clichés, misérabilisme, exotisme, humour fondé sur des stéréotypes.
- Sujets clivants : politique, religion présentée de manière polémique, conflits armés.
- Marques ou personnes réelles (sauf si Mael les ajoute lui-même).
- Copie de tests existants : **tout contenu est original**.

### 2.9 Fichier de charte

`context_guides` en base (section 8), avec une version courante. Contenu :

```json
{
  "version": 3,
  "setting_targets": { "local_francophone": 0.70, "regional_anglophone": 0.15, "abroad": 0.15 },
  "countries": ["BF", "CI", "SN", "ML", "TG", "BJ", "NE", "GN"],
  "cities": { "local": ["Ouagadougou", "Abidjan", "..."], "regional": ["Accra", "Lagos", "..."], "abroad": ["London", "New York", "..."] },
  "transport": { "allowed_local": ["motorbike taxi", "shared taxi", "..."], "abroad_only": ["tram", "subway", "..."] },
  "food": ["riz gras", "attiéké", "..."],
  "currencies": { "local": "FCFA", "abroad": ["USD", "GBP", "EUR", "AUD"] },
  "forbidden": ["snow in local setting", "alcohol as default drink", "..."],
  "prose_guidelines_fr": "Texte libre : ton, valeurs, ce que Mael veut transmettre…"
}
```

- Écran « Charte de contexte » dans le Studio : listes éditables + zone de texte libre.
- Toute modification crée une nouvelle version. Chaque contenu enregistre `context_guide_version`.
- Une charte initiale est fournie au déploiement, avec tout le contenu des sections 2.2 à 2.8.

---

## 3. Types de contenu

| `type` | Description | Correction |
|---|---|---|
| `gap_fill` | Texte ou phrases à trous (avec ou sans banque de mots) | Auto (réponses acceptées multiples) |
| `mcq` | QCM (format de `PLACEMENT_TEST_SPEC.md` 5.0) | Auto |
| `matching` | Apparier expressions et définitions, questions et réponses | Auto |
| `reorder` | Remettre un dialogue ou un email dans l'ordre | Auto |
| `error_correction` | Trouver et corriger l'erreur (erreurs typiques des francophones : *I am agree, since 3 years*, faux amis…) | Auto |
| `listening` | Script + audio TTS + questions (QCM, vrai/faux, réponse courte) | Auto |
| `dictation` | Phrase ou court message vocal à retranscrire | Auto (tolérance ponctuation et majuscules) |
| `explain_my_reality` | Expliquer en anglais une réalité locale à un partenaire étranger (transport, plat, fête, procédure) | Feedback IA + coach |
| `writing_task` | Email, message WhatsApp, résumé, rapport court | Feedback IA facultatif + coach |
| `roleplay_scenario` | Scénario de conversation (même schéma que la Conversation du Mode Histoire) | Bilan IA |
| `module_test` | Test de fin de module : assemblage de plusieurs items existants | Auto + parties notées par l'IA |

Champs communs : `id`, `type`, `title`, `instructions_fr`, `instructions_en`, `cefr`, `program_level` (1/2/3), `module_ref`, `grammar_tags`, `function_tags`, `key_phrases`, `setting`, `english_variety`, `country`, `city`, `characters`, `estimated_minutes`, `items`, `explanations_fr` (une par item, affichée après la réponse).

Chaque type a son **schéma zod** dans `lib/content/schema.ts`, partagé avec la validation existante (`npm run content:validate`).

---

## 4. Parcours de création

### 4.1 Écran « Nouveau contenu »

Formulaire en une page :
- **Type** (section 3) et **nombre d'items**
- **Niveau** : CECRL + niveau de programme ; **module** du syllabus (liste déroulante) ; points de grammaire et fonctions (pré-remplis depuis le module, modifiables)
- **Cadre** : `setting`, pays, ville, variété d'anglais. Bouton « Laisser l'IA choisir selon la charte » : le Studio propose le cadre le moins représenté dans le module
- **Personnages** (casting récurrent ou nouveaux)
- **Situation** en texte libre (« Aïcha prépare une visio avec Mark Bell pour présenter les résultats du trimestre »)
- **Difficulté** : `easier` / `standard` / `harder`
- Bouton **Générer**

Raccourcis :
- « Depuis une note de séance » ou « Depuis les priorités d'un apprenant » (lien avec `COACHING_SPEC.md`) : pré-remplit niveau, grammaire et situation.
- « Série » : générer d'un coup tout un pack pour un module (ex. 1 gap-fill + 1 écoute + 1 reorder + 1 writing task).
- « Variante » : à partir d'un contenu publié, générer la même activité dans un autre cadre ou à un autre niveau.

### 4.2 Écran d'édition

- **Aperçu apprenant** (mobile 375px) à côté de l'**éditeur** (champs du schéma, modifiables ligne par ligne).
- Sur chaque item : « Régénérer cet item », « Plus facile », « Plus difficile », « Changer le contexte », supprimer, réordonner.
- Instruction libre à l'IA sur tout le contenu (« remplace Londres par Accra », « ajoute un distracteur sur *since/for* »).
- Panneau **Contrôles** (section 5.3) : schéma, contexte, corrigé, niveau. Les problèmes sont cliquables et mènent à l'item concerné.
- Historique des versions du brouillon, avec retour arrière.
- Mode « Tester comme un apprenant » : faire l'exercice et voir la correction.

### 4.3 Bibliothèque

- Liste filtrable : type, niveau, module, cadre, pays, variété, statut, date.
- Tableau de **répartition** : cadres, pays, variétés d'anglais par module, comparés aux cibles de la charte.
- Actions : dupliquer, créer une variante, archiver, assigner à un apprenant (devoir `COACHING_SPEC.md` 7.3), ajouter à un épisode ou à un test de module.

---

## 5. Génération IA

### 5.1 Principes

- API Anthropic **côté serveur uniquement** (`ANTHROPIC_API_KEY`), comme le reste de la plateforme.
- Sortie **JSON structurée** conforme au schéma du type, demandée via tool use / sortie structurée ; jamais de texte libre à parser.
- Prompts stockés dans `lib/studio/prompts/` (un par type), versionnés, avec exemples (few-shot) issus du contenu publié par Mael pour reproduire son style.

### 5.2 Contenu du prompt

1. Rôle : concepteur pédagogique d'anglais professionnel pour des francophones d'Afrique de l'Ouest.
2. **Charte de contexte complète** (version courante, section 2).
3. Fiche du module (syllabus) : objectifs, grammaire, expressions clés, langue des consignes (Débutant = anglais + traduction française ; Intermédiaire = anglais + aide grammaticale en français ; Avancé = anglais uniquement).
4. Casting récurrent et personnages choisis.
5. Paramètres du formulaire.
6. Schéma de sortie et règles du type (ex. gap-fill : une seule réponse défendable par trou, ou liste complète des réponses acceptées).

### 5.3 Contrôles automatiques avant revue

Chaîne exécutée après chaque génération ou modification :

1. **Schéma** (zod) : bloquant.
2. **Contexte** : un second appel IA, plus une liste de mots interdits par cadre, vérifie la conformité à la charte (transport, monnaie, nourriture, météo, cohérence ville-pays, variété d'anglais, orthographe US/UK cohérente, clichés). Résultat : liste de problèmes avec item, extrait et suggestion de correction en un clic.
3. **Corrigé** : un appel IA indépendant résout l'exercice sans voir le corrigé ; tout écart (réponse ambiguë, deux bonnes réponses dans un QCM, trou impossible) est signalé.
4. **Niveau** : estimation CECRL du vocabulaire et de la grammaire employés ; alerte si l'écart dépasse un niveau.

Les contrôles 2 à 4 produisent des **avertissements**, non bloquants : Mael décide. Les avertissements ignorés sont enregistrés.

### 5.4 Coût et limites

- Journaliser les tokens consommés par génération (`studio_generations`). Afficher le coût estimé du mois dans le Studio.
- Limite configurable de générations par jour (`STUDIO_DAILY_GENERATION_LIMIT`) pour éviter les dépenses accidentelles.

---

## 6. Écoute et audio

1. L'IA génère le **script** (dialogue, message vocal, extrait de réunion, annonce) avec locuteurs, nationalités et indications de ton, plus les questions.
2. Mael relit et modifie le script.
3. Bouton **Générer l'audio** : moteur TTS du Mode Histoire, une voix par locuteur selon nationalité et genre (`STORY_MODE_SPEC.md`). Option vitesse normale / lente.
4. Mael écoute, régénère une réplique si besoin, ou **téléverse son propre enregistrement** (sa voix est un atout de marque personnelle).
5. Fichiers dans le bucket `studio-audio/`, compressés pour connexions lentes, durée calculée automatiquement.
6. Toute modification du script après génération marque l'audio comme « à régénérer » (impossible de publier un audio qui ne correspond plus au script).

Ambiances possibles (v2) : bruit de bureau, d'aéroport, connexion téléphonique dégradée, pour l'entraînement réaliste.

---

## 7. Revue, publication, versions

Statuts : `draft` → `in_review` → `published` → `archived`.

- Seul le rôle `coach` (Mael, ou un coach qu'il autorise plus tard) peut publier.
- Publier fige une **version** ; modifier un contenu publié crée une nouvelle version en brouillon. Les tentatives des apprenants enregistrent `content_version_id`.
- Un contenu publié peut être : rattaché à un module, intégré à une étape « Pratique » d'un épisode du Mode Histoire, ajouté à un test de module, ou assigné comme devoir.
- **Coexistence avec le contenu en fichiers** : les contenus actuels (`content/…` dans le dépôt) restent valides. Le lecteur de contenu de la plateforme charge les deux sources via une interface unique `ContentRepository` (fichiers + base). Une commande `npm run content:import` permet d'importer le contenu existant dans la base, pour l'éditer dans le Studio.
- Bouton « Signaler un problème » côté apprenant sur chaque exercice → notification au coach avec l'item concerné.

---

## 8. Données

| Table | Champs principaux |
|---|---|
| `context_guides` | id, version, data (jsonb), created_by, created_at, is_current |
| `content_items` | id, type, title, status, cefr, program_level, module_ref, setting, english_variety, country, city, tags (text[]), current_version_id, created_by, created_at, updated_at |
| `content_versions` | id, content_item_id, version, data (jsonb, conforme au schéma du type), context_guide_version, checks (jsonb : résultats des contrôles 5.3), ignored_warnings (jsonb), published_at, published_by |
| `content_audio` | id, content_version_id, segment_id, speaker, voice_id, source (`tts`/`upload`), audio_path, duration_seconds, script_hash |
| `studio_generations` | id, content_item_id, kind (`generate`/`regenerate_item`/`instruction`/`check_context`/`check_answers`/`check_level`), prompt_version, input (jsonb), output (jsonb), input_tokens, output_tokens, model, created_at |
| `content_placements` | id, content_version_id, target_type (`module`/`episode_practice`/`module_test`/`assignment`), target_ref, order |
| `content_reports` | id, content_version_id, item_id, learner_id, message, status, created_at |

- RLS : lecture des contenus `published` par les apprenants concernés ; tout le reste réservé au rôle `coach`.
- Les réponses et corrigés ne sont **jamais** envoyés au client avant la correction (même règle que le test de niveau).

## 9. Routes API

- `GET/PUT /api/studio/context-guide` — lire, enregistrer une nouvelle version de la charte
- `POST /api/studio/generate` — générer un brouillon
- `POST /api/studio/items/:id/regenerate-item` — régénérer un item (avec consigne facultative)
- `POST /api/studio/items/:id/instruction` — appliquer une consigne libre à tout le contenu
- `POST /api/studio/items/:id/checks` — relancer les contrôles
- `POST /api/studio/items/:id/audio` — générer ou téléverser l'audio
- `POST /api/studio/items/:id/publish`, `/archive`
- `GET /api/studio/library`, `GET /api/studio/coverage` — bibliothèque et répartition
- Toutes sous rôle `coach`, vérifié côté serveur + RLS.

---

## 10. Critères d'acceptation

- [ ] Mael crée un gap-fill de 10 items pour Intermédiaire, module 4 « Meetings », cadre Abidjan, en moins de 5 minutes, sans toucher au code.
- [ ] Un test d'écoute avec deux voix (ivoirienne et américaine) est généré, relu, sonorisé et publié depuis le Studio.
- [ ] Un brouillon qui mentionne un tram à Ouagadougou ou des dollars dans un maquis déclenche un avertissement de contexte avec correction proposée.
- [ ] Un QCM avec deux bonnes réponses défendables est signalé par le contrôle du corrigé.
- [ ] La charte est modifiable dans le Studio ; la génération suivante utilise la nouvelle version, enregistrée sur le contenu.
- [ ] Le tableau de répartition montre la part de chaque cadre par module et alerte en cas d'écart > 10 points.
- [ ] Un contenu publié peut être assigné comme devoir et apparaît chez l'apprenant.
- [ ] Modifier un contenu publié ne change pas ce que voient les apprenants avant la nouvelle publication.
- [ ] Le contenu existant en fichiers continue de fonctionner ; `npm run content:import` l'importe dans le Studio.
- [ ] Les coûts de génération sont visibles et la limite quotidienne est respectée.

## 11. Hors périmètre (v1)

- Génération d'images ou de vidéos d'illustration.
- Évaluation automatique de la prononciation (voir `PronunciationProvider`, Mode Histoire).
- Plusieurs auteurs simultanés sur un même brouillon.
- Recherche et import de tests trouvés sur le web (le contenu reste original).
