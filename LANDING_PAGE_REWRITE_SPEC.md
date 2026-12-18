# Refonte de la page d'accueil — Spécification d'implémentation

> Document destiné à Claude Code. Il décrit la refonte de la page d'accueil de **maelenglish.com** (et les corrections liées sur `/coaching`) pour que le site serve la stratégie de **marque personnelle premium** : Ismaël Zerbo, « Coach Ish », au centre.
> Langue du site : **français** (titres de marque en anglais). Identifiants techniques en anglais.
> Conserver la charte graphique actuelle (bleu marine, corail, typographie, composants, cartes de phrases bilingues). Il s'agit d'une refonte du **contenu et de l'ordre**, pas du design system.

---

## 0. Règles pour Claude Code

1. **Ne jamais inventer** de témoignage, de résultat, de prix, de chiffre, de nom d'organisation ou de logo. Tout ce qui est marqué `[À COMPLÉTER : …]` est une donnée que Mael fournira. Tant qu'elle manque, le bloc concerné est **masqué** (drapeau de configuration), pas rempli avec un exemple.
2. Les textes entre guillemets dans ce document sont le **texte final** à intégrer tel quel (ponctuation française : espace avant `: ; ? !`, guillemets « »).
3. Ne supprimer **aucune URL** existante (`/programmes/*`, `/test-de-niveau`, `/coaching`, `/inscription`, `/connexion`, `/confidentialite`, diagnostic). On change ce qui est mis en avant, pas ce qui existe.
4. Centraliser les contenus variables (chiffres, prix, témoignages, organisations, lien vidéo, numéro WhatsApp) dans un seul fichier de configuration : `content/site/landing.ts` (ou `.json`), typé et validé (zod), pour que Mael les modifie sans toucher aux composants.

---

## 1. Problèmes à corriger (résumé)

| # | Problème | Correction |
|---|---|---|
| 1 | Ismaël n'apparaît qu'après les 10 programmes et le test ; le hero montre une photo de banque d'images. | Ismaël dans le hero (portrait ou vidéo) et section « Votre coach » remontée en 3e position. |
| 2 | « Coach Ish » désigne Ismaël sur le site, mais l'IA dans les témoignages. | Règle de nommage unique (section 2). |
| 3 | Témoignages sans photo, construits sur le même modèle, centrés sur les fonctionnalités ; statistique « cité par 5 apprenants sur 5 ». | Nouveau format orienté résultats (section 4.6) ; suppression de la statistique. |
| 4 | 10 programmes mis au même niveau → dilue l'image premium. | 3 programmes en vedette, les autres regroupés (section 4.5). |
| 5 | Trop de portes d'entrée concurrentes (programmes, diagnostic, test, « diagnostic » qui ouvre WhatsApp). | Une entrée gratuite principale : le **test de niveau**. Une action secondaire : **WhatsApp**. |
| 6 | Mélange « tu » / « vous ». | « vous » partout. |
| 7 | Aucun repère de prix. | Bloc « Formules » avec « à partir de » (section 4.7). |
| 8 | Rien pour les organisations (ONG, mines, banques). | Bloc Organisations + nouvelle page `/organisations` (section 6). |
| 9 | Écran de chargement (logo) avant tout contenu. | Supprimer le splash ; hero rendu côté serveur (section 7). |

---

## 2. Architecture de marque et nommage

| Nom | Désigne | Exemples d'usage |
|---|---|---|
| **MaelEnglish** | La marque, l'école, la plateforme | « MaelEnglish Essentials », « MaelEnglish for Business » |
| **Ismaël Zerbo** / **Coach Ish** | Le coach humain, fondateur. **Uniquement lui.** | « Parler à Coach Ish », « Votre coach corrige votre enregistrement » |
| **Team Ish** | Le partenaire de conversation IA | « Talk with Team Ish », « une conversation avec Team Ish, notre IA » |

- Rechercher dans tout le site (pages, composants, textes alternatifs, emails transactionnels, plateforme apprenant) chaque occurrence de « Coach Ish » qui désigne l'IA et la remplacer par « Team Ish ».
- Exception : les **citations de témoignages** ne doivent pas être réécrites sans accord. Voir 4.6.
- Première mention de Team Ish sur une page : toujours accompagnée de « notre IA de conversation », pour qu'aucun visiteur ne confonde l'IA et le coach.
- Le nom « Mael Professional English » (utilisé dans les documents internes) n'apparaît pas sur le site public : la marque publique est **MaelEnglish**.

### Ton
- **Vouvoiement partout.** Corriger notamment « Découvre ce qui freine ton anglais ».
- Ismaël parle à la première personne dans le hero, la section coach et les CTA WhatsApp (« Écrivez-moi »). Le reste du site peut dire « nous » pour la plateforme.
- Ton : chaleureux, précis, professionnel. Pas de promesse chiffrée de progression (« bilingue en 30 jours »), pas de pression commerciale.

---

## 3. Nouvelle structure de la page d'accueil

```
1. Hero (Ismaël + promesse + test gratuit)
2. Le problème (vous vous reconnaissez ?)
3. Votre coach (Ismaël, remonté)
4. La méthode (Speaking Challenge avec Coach Ish + Talk with Team Ish)
5. Programmes (3 en vedette + autres secteurs)
6. Preuves (résultats, avant/après audio, organisations)
7. Formules et tarifs (avec bloc Organisations)
8. Test de niveau (CTA)
9. FAQ
10. CTA final
```

Navigation : `Programmes` · `Méthode` · `Coaching` · `Organisations` · `Tarifs` · bouton `Connexion`. Bouton d'action dans l'en-tête (desktop) : « Test gratuit ».

---

## 4. Contenu section par section

### 4.1 Hero

**Surtitre** (petit, corail) :
« Coach Ish · contrôleur aérien et formateur certifié TEFL »

**Titre (H1)** : conserver
« Speak the Language of Your Profession »

**Sous-titre** :
« Je suis Ismaël Zerbo, contrôleur aérien. Chaque jour, je parle anglais avec des pilotes du monde entier, là où chaque mot doit être compris du premier coup. J'aide les professionnels francophones à parler l'anglais de leur métier avec la même clarté : en réunion, face à un partenaire, en entretien. »

**CTA principal** : « Tester mon niveau gratuitement » → `/test-de-niveau`
Sous le bouton : « 25 minutes · sans compte · résultat immédiat »

**CTA secondaire** (style contour) : « Écrire à Coach Ish sur WhatsApp » → lien WhatsApp avec message pré-rempli : « Bonjour Coach Ish, je souhaite améliorer mon anglais professionnel. »

**Bande de preuves** (sous les CTA) :
- « 40+ professionnels formés »
- « ONG, secteur minier, aviation »
- « Certifié TEFL »
- « 100 % en ligne, sur téléphone »

**Visuel** : remplacer la photo de banque d'images par :
- v1 : portrait d'Ismaël `[À COMPLÉTER : photo professionnelle d'Ismaël, idéalement en situation (casque, poste de travail, ou en séance)]`, avec la carte de phrase bilingue existante en superposition : « Could you walk me through this part? » / « Pouvez-vous m'expliquer cette partie ? ».
- v2 (si `landing.heroVideoUrl` est défini) : vignette vidéo avec bouton lecture « Ismaël se présente (1 min) ». Lecture au clic seulement, jamais en lecture automatique (données mobiles). Sous-titres français obligatoires.

**Supprimer du hero** : le bouton « Nos programmes » et le bouton « Diagnostic gratuit ».

### 4.2 Le problème

**Surtitre** : « Vous vous reconnaissez ? »
**Titre** : « Des années d'anglais. Et pourtant, au moment de parler… »

Trois cartes :
1. **« La visio avec le siège »** : « Vous comprenez presque tout, mais quand vient votre tour, les mots ne sortent pas. »
2. **« Le rapport au partenaire »** : « Vous écrivez correctement, mais présenter vos résultats à l'oral vous fait peur. »
3. **« L'entretien décisif »** : « Embauche, bourse, visa : une seule chance, et vous voulez être prêt. »

Phrase de transition : « Le problème n'est pas votre grammaire. C'est que personne ne vous a fait pratiquer l'anglais de votre travail. C'est exactement ce que nous faisons. »

### 4.3 Votre coach

Reprendre la section existante, **remontée en 3e position**, avec ces changements :

**Titre** : « Bonjour, je suis Ismaël. Mes apprenants m'appellent Coach Ish. »

**Encadré mis en avant** (citation large) :
« Dans une tour de contrôle, une phrase mal comprise n'est pas une option. J'enseigne l'anglais avec la même exigence : clair, précis, utile dès demain au travail. »

**Trois points de crédibilité** (cartes) :
- « **Contrôleur aérien** — l'anglais est mon outil de travail quotidien avec des pilotes du monde entier. »
- « **Certifié TEFL** — Teaching English as a Foreign Language, institut de formation accrédité aux États-Unis. »
- « **Ancré en Afrique de l'Ouest** — immergé dans l'anglais depuis l'enfance au Ghana et au Nigeria, formé en Afrique du Sud. »

**Mon parcours / Mes résultats / Pourquoi MaelEnglish** : conserver les textes actuels (ils sont bons), en accordéon sur mobile.

**Citation** : conserver « L'anglais n'est pas une matière, c'est un outil de travail. »

**CTA** : « Écrivez-moi sur WhatsApp »

### 4.4 La méthode

**Titre** : « Parler d'abord. La grammaire au service de la parole. »

Deux cartes, avec rôles clairement distincts :

**Speaking Challenge — corrigé par Coach Ish**
« À la fin de chaque unité, vous vous enregistrez dans une situation de votre métier. Ismaël écoute et vous répond personnellement, par écrit ou en message vocal. »
Badge : « Humain »

**Talk with Team Ish — notre IA de conversation**
« Entre deux corrections, entraînez-vous autant que vous voulez : Team Ish joue votre interlocuteur (client, partenaire, recruteur) à voix haute, puis vous donne un bilan de vos erreurs. Sans jugement, à toute heure. »
Badge : « IA · 24 h/24 »

Phrase sous les cartes : « L'IA vous fait pratiquer. Votre coach vous fait progresser. »

Les 3 étapes (« On fait le point », « Vous apprenez et pratiquez », « Feedback immédiat ») : conserver.

Ajouter un `alt` explicite à l'image Team Ish (actuellement vide) : « Team Ish, l'IA de conversation de MaelEnglish ».

### 4.5 Programmes

**Titre** : « L'anglais de votre métier »
**Sous-titre** : « Commencez par les bases ou allez directement à l'anglais de votre secteur. »

**3 cartes en vedette**, grandes, dans cet ordre :
1. **MaelEnglish for Business** — « ONG, banques, entreprises, entrepreneurs : réunions, rapports, présentations, négociations avec vos partenaires internationaux. » Badge : « Le plus demandé » `[À COMPLÉTER : confirmer avec Mael]`
2. **MaelEnglish Essentials** — reprendre le texte actuel. Badge : « Pour commencer »
3. **MaelEnglish for Aviation** — « Créé par un contrôleur aérien en activité : phraséologie, sécurité, passagers, opérations. » Badge : « Expertise du fondateur »

**Bloc « Autres secteurs »** (compact, en dessous) :
« Nous adaptons aussi le programme à votre secteur : »
puis une liste de puces cliquables vers les pages existantes : Health · Tech · Finance · Lawyers · Civil Engineering · Logistics · Fitness.
Mention : « Programme adapté à votre secteur, construit avec vous lors du bilan de départ. »

Les durées (12 semaines, 50 h) restent sur les pages programmes, pas sur ces puces.

### 4.6 Preuves

**Titre** : « Ils parlent l'anglais de leur métier »

**Supprimer** : la statistique « Conversations avec Coach Ish — cité par 5 apprenants sur 5 » et « Shadowing — cité par 4 apprenants sur 5 ».

**Nouveau format de témoignage** (3 maximum en vedette, carrousel optionnel pour les autres) :

```ts
{
  name: string;            // nom complet, avec accord écrit
  photo?: string;          // photo réelle, avec accord ; sinon initiales
  role: string;            // ex. « Chargée de suivi-évaluation »
  organization?: string;   // seulement avec accord
  country: string;
  program: string;
  situation: string;       // le défi de départ, 1 phrase
  result: string;          // le résultat concret, 1 phrase (titre de la carte)
  quote: string;           // citation exacte de l'apprenant
  audioBefore?: string;    // extrait audio avant (avec accord)
  audioAfter?: string;     // extrait audio après (avec accord)
  consentDate: string;     // date de l'accord, non affichée
}
```

- Le **résultat** est le titre de la carte (ex. « A présenté son rapport annuel au bailleur en anglais »), la citation vient en dessous.
- `[À COMPLÉTER : 3 témoignages orientés résultats, fournis par Mael]`. Tant que le fichier n'en contient pas au moins 2 au nouveau format, afficher les témoignages existants **sans modification de leur texte**.
- Témoignages existants : ils emploient « Coach Ish » pour l'IA. Ne pas modifier la citation ; ajouter `[Team Ish]` entre crochets après la mention, **ou** la remplacer seulement si `consentToEdit: true` est indiqué dans la configuration.
- Composant **« Avant / Après »** : deux lecteurs audio côte à côte (« Semaine 1 » / « Semaine 12 ») pour un même apprenant. Affiché seulement si `audioBefore` et `audioAfter` existent. Lien avec `COACHING_SPEC.md` (comparaison audio avant/maintenant) et `testimonial_consents`.
- **Bandeau organisations** : « Ils ont formé leurs équipes avec MaelEnglish » + logos `[À COMPLÉTER : seulement avec autorisation écrite]`. Masqué si la liste est vide. Ne pas afficher de logos génériques.

### 4.7 Formules et tarifs

**Titre** : « Choisissez votre formule »
**Sous-titre** : « Chaque parcours commence par un bilan gratuit. »

Quatre cartes :

| Carte | Contenu | Prix |
|---|---|---|
| **Programme en ligne** | Leçons, exercices, Talk with Team Ish illimité, Speaking Challenges corrigés par Coach Ish. | « À partir de `[À COMPLÉTER]` FCFA » |
| **Programme + coaching** | Le programme en ligne + séances individuelles régulières avec Ismaël. Mettre en avant (« Recommandé »). | « À partir de `[À COMPLÉTER]` FCFA » |
| **Coaching premium** | Préparation intensive pour une échéance : entretien, présentation, négociation, examen. | « Sur devis » ou « À partir de `[À COMPLÉTER]` FCFA » |
| **Organisations** | Formation d'équipes, suivi des progrès, rapport pour le service RH ou le bailleur. | « Sur devis » → `/organisations` |

- Si un prix n'est pas renseigné, afficher « Tarif sur demande » (jamais un prix d'exemple).
- Mention sous les cartes : « Paiement par mobile money, virement ou carte. Possibilité de paiement en plusieurs fois. » `[À COMPLÉTER : confirmer les moyens de paiement réellement acceptés]`
- Chaque carte : bouton « En parler sur WhatsApp » avec message pré-rempli indiquant la formule.

### 4.8 Test de niveau

Conserver la section actuelle, avec :
- Titre : « Quel est votre niveau d'anglais professionnel ? »
- Bouton : « Tester mon niveau gratuitement »
- Corriger « Team Ish » : « En Premium : une conversation avec Team Ish, notre IA, et votre feuille de route sur 3 mois. »
- Le **diagnostic de parcours** n'est plus une entrée de la page d'accueil. Il reste proposé à la fin du rapport du test de niveau (déjà prévu dans `PLACEMENT_TEST_SPEC.md` section 11).

### 4.9 FAQ (nouvelle sur l'accueil)

Accordéon, 6 questions. Réponses `[À COMPLÉTER : valider avec Mael]` sauf indication :
1. « Quel niveau faut-il pour commencer ? » — reprendre la réponse de `/coaching`.
2. « Les cours sont-ils en direct ou en autonomie ? »
3. « Combien de temps faut-il par semaine ? »
4. « Qui corrige mes enregistrements ? » — « Ismaël lui-même. Team Ish, notre IA, vous aide à pratiquer entre deux corrections, mais ne remplace jamais votre coach. »
5. « Mon employeur peut-il payer ma formation ? » — renvoi vers `/organisations`.
6. « Comment se passe le paiement ? »

### 4.10 CTA final

**Titre** : « Prêt à parler l'anglais de votre métier ? »
**Texte** : « Commencez par le test gratuit, ou écrivez-moi directement : je vous réponds personnellement sur WhatsApp. — Ismaël »
**Boutons** : « Tester mon niveau gratuitement » · « Écrire à Coach Ish sur WhatsApp »

---

## 5. Page `/coaching` — corrections

- CTA « Demander mon diagnostic » → **« Parler de mon objectif sur WhatsApp »** (le mot « diagnostic » est réservé au questionnaire de parcours).
- Ajouter en haut le même surtitre que le hero : « Avec Ismaël Zerbo · contrôleur aérien et formateur certifié TEFL », et le portrait d'Ismaël.
- FAQ « Quel est le tarif ? » : afficher le prix « à partir de » de la carte Coaching premium (même source de configuration que 4.7).
- Ajouter un bloc témoignages « coaching » (format 4.6), masqué tant qu'il est vide.
- Vouvoiement vérifié sur toute la page.

---

## 6. Nouvelle page `/organisations`

**Titre** : « Formez vos équipes à l'anglais de leur métier »
**Sous-titre** : « ONG, entreprises minières, banques, institutions : vos équipes travaillent avec des partenaires anglophones. Nous les préparons à leurs situations réelles. »

Sections :
1. **Situations couvertes** : réunions avec les bailleurs et le siège, rapports et présentations, missions de partenaires, négociation fournisseurs, recrutement international.
2. **Comment ça marche** : test de niveau de chaque collaborateur → programme par groupe de niveau → séances avec Coach Ish + pratique sur la plateforme → rapport de progression pour l'organisation.
3. **Ce que l'organisation reçoit** : niveaux de départ et d'arrivée (CECRL), taux de participation, rapport final. `[À COMPLÉTER : confirmer ce que la plateforme peut fournir]`
4. **Références** : logos et témoignages de responsables (masqués si vides).
5. **CTA** : « Demander une proposition » → formulaire court (organisation, nombre de personnes, secteur, échéance, contact) + bouton WhatsApp. Stocker les demandes dans la table `leads` avec `source = 'organisations'`.

Lien « Organisations » dans la navigation et le pied de page.

---

## 7. Performance et technique

- **Supprimer l'écran de chargement (logo plein écran)**. Le hero doit être visible immédiatement, rendu côté serveur.
- Objectif mobile (4G lente, 375px) : LCP < 2,5 s, CLS < 0,1. Images en WebP/AVIF, dimensions explicites, `loading="lazy"` sous la ligne de flottaison, portrait du hero en `priority`.
- Vidéo : jamais chargée avant le clic (vignette statique seulement).
- SEO :
  - `<title>` : « MaelEnglish — Anglais professionnel avec Coach Ish, contrôleur aérien et formateur TEFL »
  - meta description : « Parlez l'anglais de votre métier : réunions, rapports, entretiens. Programmes en ligne et coaching avec Ismaël Zerbo, contrôleur aérien certifié TEFL. Test de niveau gratuit. »
  - Données structurées `Organization` et `Person` (Ismaël Zerbo).
- Textes alternatifs : renseigner tous les `alt` vides.
- Suivi des conversions (si un outil d'analyse est en place) : clics « Tester mon niveau », clics WhatsApp par emplacement (`hero`, `coach`, `pricing`, `final`), envois du formulaire Organisations.

---

## 8. Critères d'acceptation

- [ ] Le visage et le nom d'Ismaël sont visibles sans défiler, sur mobile 375px.
- [ ] Aucune occurrence de « Coach Ish » ne désigne l'IA (hors citations de témoignages non modifiables, signalées `[Team Ish]`).
- [ ] Aucun « tu / ton / ta / tes » sur le site public.
- [ ] Le hero propose exactement deux actions : test de niveau (principal) et WhatsApp (secondaire).
- [ ] Trois programmes en vedette ; les sept autres accessibles via « Autres secteurs » ; toutes les anciennes URL fonctionnent.
- [ ] La statistique « cité par 5 apprenants sur 5 » a disparu.
- [ ] Aucun témoignage, prix, logo ou chiffre inventé : les blocs sans données sont masqués ou affichent « Tarif sur demande ».
- [ ] Le bloc Formules affiche 4 cartes, dont Organisations, et `/organisations` existe avec son formulaire relié à `leads`.
- [ ] L'écran de chargement a disparu ; LCP mobile < 2,5 s.
- [ ] Les contenus variables sont modifiables dans `content/site/landing.ts` sans toucher aux composants.

---

## 9. Données à fournir par Mael (liste de contrôle)

- [ ] Photo professionnelle d'Ismaël (et vidéo d'1 minute, facultative)
- [ ] 3 témoignages orientés résultats, avec accord écrit (nom, photo, rôle, organisation si autorisé)
- [ ] 1 paire d'extraits audio avant / après, avec accord
- [ ] Logos d'organisations clientes, avec autorisation écrite
- [ ] Prix « à partir de » pour chaque formule (ou décision « sur demande »)
- [ ] Moyens de paiement acceptés
- [ ] Réponses de la FAQ
- [ ] Confirmation du programme « le plus demandé »
