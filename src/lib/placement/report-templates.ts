import { LEVELS, type PlacementResult, type PriorityId, type ProgrammeId, type ProgrammeNote } from "./scoring";

/*
 * Placement test report texts (PLACEMENT_TEST_SPEC.md §8, French — the public site is French).
 * Templates only, no AI. Programmes = MaelEnglish Essentials Beginner / Intermediate / Advanced
 * (owner decision 2026-12-08), all on the Essentials programme page.
 */

export const LEVEL_LABEL: Record<string, string> = {
  "Pré-A1": "Grand débutant",
  A1: "Débutant",
  A2: "Élémentaire",
  B1: "Intermédiaire",
  B2: "Intermédiaire avancé",
  C1: "Avancé",
};
export const levelLabel = (level: string) => LEVEL_LABEL[level.replace("+", "")] ?? "";

export const LEVEL_DESCRIPTION: Record<string, string> = {
  "Pré-A1": "Vous découvrez les bases de l'anglais. Bonne nouvelle : tout reste à construire, avec une méthode adaptée dès le départ.",
  A1: "Vous comprenez et utilisez des expressions très simples du quotidien et du travail.",
  A2: "Vous gérez des échanges simples et courants : vous présenter, parler de votre travail, organiser un rendez-vous.",
  B1: "Vous vous débrouillez dans la plupart des situations professionnelles connues, avec encore des hésitations.",
  B2: "Vous participez à des réunions et défendez vos idées avec une certaine aisance.",
  C1: "Vous vous exprimez avec aisance et précision, même dans des situations complexes.",
};

export const PRIORITY_TEXT: Record<PriorityId, { title: string; why: string; what: string }> = {
  grammar_foundations: { title: "Consolider les bases", why: "Certaines structures de base (être, présent, questions, articles, prépositions) ne sont pas encore automatiques.", what: "Des phrases-modèles du monde du travail, répétées à l'oral jusqu'à devenir naturelles." },
  verb_tenses: { title: "Maîtriser les temps", why: "Passé, présent parfait et futur se mélangent encore : c'est ce qui rend un compte rendu ou une mise à jour difficile.", what: "Des situations réelles (rapport d'activité, point projet) pour pratiquer chaque temps en contexte." },
  complex_structures: { title: "Gagner en précision", why: "Les conditionnels, le discours rapporté et les structures complexes sont votre prochaine marche.", what: "Des exercices ciblés puis des mises en situation (négociation, propositions) qui les exigent." },
  core_vocabulary: { title: "Le vocabulaire professionnel essentiel", why: "Il vous manque une partie du vocabulaire courant du travail (réunions, emails, chiffres, voyages).", what: "Chaque jour, des mots clés de votre métier, réutilisés à l'oral et à l'écrit." },
  advanced_vocabulary: { title: "Un vocabulaire plus riche et plus formel", why: "Les expressions idiomatiques, les collocations et le registre formel feront la différence face aux partenaires et bailleurs.", what: "Des textes et échanges authentiques (propositions, négociations) et un travail sur les collocations." },
  listening_details: { title: "Saisir les détails à l'oral", why: "Les chiffres, dates et informations précises vous échappent encore à l'écoute.", what: "Des écoutes courtes et répétées (messages, appels) avec des accents variés." },
  listening_gist_inference: { title: "Comprendre l'essentiel et l'implicite", why: "Saisir l'idée générale et ce qui est sous-entendu demande encore un effort.", what: "Des écoutes de réunions et d'interventions avec des questions de compréhension globale." },
  listening_gap: { title: "Votre oreille est en retard sur vos connaissances", why: "Vous comprenez mieux l'anglais écrit que l'anglais parlé : c'est très fréquent quand on a appris surtout par la grammaire.", what: "Beaucoup d'écoute en contexte professionnel, à débit et accents variés (Ghana, Nigeria, international)." },
  speaking_practice: { title: "Passer de la connaissance à la parole", why: "Pendant votre conversation avec Team Ish, vous avez parlé moins facilement que vos réponses écrites ne le laissaient prévoir.", what: "Des conversations régulières avec Team Ish, à votre niveau, et un retour précis après chacune." },
  pronunciation_sounds: { title: "Les sons de l'anglais", why: "Certains sons absents du français (th, h aspiré, voyelles longues/courtes) sont encore difficiles à distinguer.", what: "Des exercices courts de discrimination et de répétition, intégrés à chaque semaine." },
  pronunciation_stress: { title: "L'accent des mots et les terminaisons", why: "L'accent tonique des mots et les terminaisons en -ed sont des pièges classiques pour les francophones.", what: "Un point de prononciation par semaine et des enregistrements commentés." },
  speaking_confidence: { title: "Prendre confiance à l'oral", why: "Vous avez des connaissances, mais vous ne vous sentez pas encore à l'aise pour parler.", what: "Des mises en situation à faible enjeu et des petites victoires régulières." },
  next_level: { title: "Aller plus loin", why: "Vos résultats sont homogènes : la prochaine étape est de gagner en aisance au niveau supérieur.", what: "Le programme du niveau recommandé, avec des missions de plus en plus exigeantes." },
};

export const PROGRAMMES: Record<ProgrammeId, { name: string; goal: string; level: string }> = {
  beginner: { name: "MaelEnglish Essentials Beginner", goal: "A1 → A2", level: "Débutant" },
  intermediate: { name: "MaelEnglish Essentials Intermediate", goal: "B1 → B1+", level: "Intermédiaire" },
  advanced: { name: "MaelEnglish Essentials Advanced", goal: "B2 → C1", level: "Avancé" },
};
export const PROGRAMME_HREF = "/programmes/essentials";
export const PROGRAMME_LENGTH = "8 semaines";

export const PROGRAMME_NOTE: Record<Exclude<ProgrammeNote, null>, string> = {
  basics: "Nous vous conseillons de commencer avec un accompagnement renforcé sur les bases (appel conseil offert).",
  near_intermediate: "Vous êtes proche du niveau Intermediate : un court appel permettra de confirmer le bon point de départ.",
  near_advanced: "Vous êtes proche du niveau Advanced : un court appel permettra de confirmer.",
  coaching: "Votre niveau est déjà élevé : un coaching individuel ciblé sur vos objectifs peut être plus adapté.",
};
export const COACHING_HINT = "Le coaching individuel est particulièrement utile pour transformer vos connaissances en aisance à l'oral.";

const GROUP_STRENGTH: Record<string, string> = {
  foundations: "Les bases de la grammaire sont solides.",
  verb_tenses: "Vous maîtrisez bien les temps des verbes.",
  complex_structures: "Les structures complexes ne vous font pas peur.",
  core_business: "Le vocabulaire courant du travail est acquis.",
  advanced_business: "Vous avez un vocabulaire professionnel riche.",
  listening_details: "Vous saisissez bien les détails à l'écoute (chiffres, dates, informations précises).",
  listening_gist_inference: "Vous comprenez l'essentiel et l'implicite à l'oral.",
};
const SECTION_NAME: Record<string, string> = { grammar: "grammaire", vocabulary: "vocabulaire", listening: "compréhension orale" };

export function strengthText(id: string): string {
  if (id.startsWith("section:")) return `Votre ${SECTION_NAME[id.slice(8)] ?? ""} est au-dessus de votre niveau global.`;
  if (id.startsWith("group:")) return GROUP_STRENGTH[id.slice(6)] ?? "";
  if (id === "pronunciation") return "Votre prononciation est déjà claire et facile à comprendre.";
  if (id === "speaking") return "À l'oral, vous vous débrouillez mieux que vos réponses écrites ne le montrent.";
  return "Votre motivation : vous avez fait le test jusqu'au bout.";
}

export const PRON_LABEL = { good: "Bon", to_work: "À travailler", priority: "Priorité" } as const;

export function perceptionText(kind: "under" | "over", sa1Level: string, global: string): string {
  return kind === "under"
    ? `Vous situiez votre oral au niveau ${sa1Level}. Vos résultats montrent un niveau ${global} : vous en savez plus que vous ne le pensez. L'enjeu est de le transformer en aisance à l'oral.`
    : `Vous situiez votre oral au niveau ${sa1Level}. Ce test mesure surtout la grammaire, le vocabulaire et l'écoute : votre oral peut être plus avancé que ces résultats. La conversation avec Team Ish (ou un appel) permettra de le confirmer.`;
}

export const DISCLAIMER = "Résultat indicatif, calculé automatiquement à partir de vos réponses. Ce test ne remplace pas une certification officielle (TOEIC, IELTS).";

/** The scale used by the bars (Pré-A1 → C1). */
export const SCALE = LEVELS;

export type ReportPriority = { id: PriorityId; title: string; why: string; what: string };
export const prioritiesOf = (r: PlacementResult): ReportPriority[] => r.priorities.map((id) => ({ id, ...PRIORITY_TEXT[id] }));
