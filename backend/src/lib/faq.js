/**
 * FAQ content for the in-app / landing chatbot.
 *
 * This is deliberately a rule-based knowledge base, not an LLM. The answers
 * are written by hand so they stay honest about what this MVP does and does
 * not do (simulated positions, informational rewards, launch pricing).
 *
 * Each entry can be matched by any of its keywords. Longer phrases score
 * higher than single words, so "combien ça coûte" beats a stray "combien".
 */

export const FAQ = [
  {
    id: "pricing",
    question: "Combien coûte Orkestr ?",
    keywords: [
      "prix", "tarif", "tarifs", "combien", "coût", "cout", "coute", "combien ca coute",
      "pricing", "abonnement",
      "essentiel", "croissance", "entreprise", "da", "dinar",
    ],
    answer:
      "Prix de lancement, en dinars algériens :\n" +
      "• Essentiel — 9 900 DA/mois, jusqu'à 5 chauffeurs.\n" +
      "• Croissance — 2 500 DA/chauffeur/mois (15 chauffeurs ≈ 37 500 DA/mois).\n" +
      "• Entreprise — sur devis, à partir d'environ 2 000 DA/chauffeur/mois, avec mise en place.\n\n" +
      "Ces tarifs sont une hypothèse de lancement, sujets à ajustement selon les retours terrain. " +
      "Ils ne sont pas encore validés par des clients payants.",
    quickReplies: ["Demander une démo", "Quelles fonctionnalités ?"],
  },
  {
    id: "demo",
    question: "Comment voir une démonstration ?",
    keywords: [
      "démo", "demo", "essayer", "essai", "tester", "rendez-vous", "contact",
      "appeler", "rencontrer", "présentation", "presentation",
    ],
    answer:
      "Laissez vos coordonnées dans le formulaire « Demander une démo » : le nom, la société, " +
      "un email ou un téléphone et la taille de la flotte. La demande est enregistrée dans l'application " +
      "et l'équipe vous recontacte.\n\n" +
      "Aucun paiement ni engagement n'est demandé. Une démo guidée dure environ 20 minutes.",
    quickReplies: ["Voir les tarifs", "Quelles fonctionnalités ?"],
  },
  {
    id: "gps",
    question: "Est-ce que le suivi est du vrai GPS ?",
    keywords: [
      "gps", "suivi", "carte", "map", "position", "temps réel", "temps reel", "télémétrie",
      "telemetrie", "trace", "localisation", "véhicule", "vehicule",
    ],
    answer:
      "Non — et c'est assumé. Il n'y a ni boîtier GPS ni télématique dans ce projet. " +
      "La carte rejoue le plan sur une horloge de démonstration : les positions sont simulées " +
      "à partir des arrêts, des ETA et du modèle de temps du moteur de planification.\n\n" +
      "En production, les positions viendraient de l'application mobile du chauffeur ou d'un boîtier " +
      "télématique. L'interface et le README le disent explicitement.",
    quickReplies: ["Les règles de conformité", "Demander une démo"],
  },
  {
    id: "compliance",
    question: "Quelles règles de conformité sont surveillées ?",
    keywords: [
      "conformité", "conformite", "règle", "regle", "repos", "nuit", "heures", "légal",
      "legal", "pause", "4 heures", "9 heures", "20h", "sécurité", "securite",
    ],
    answer:
      "Le moteur vérifie :\n" +
      "• 9 heures de repos avant la prise de service (calculées depuis le plan, dès sa génération) ;\n" +
      "• 4 heures de conduite continue sans pause de 30 minutes ;\n" +
      "• l'interdiction de conduire entre 20h00 et 05h00, avec un rappel souple vers 19h45 ;\n" +
      "• les déviations de l'itinéraire approuvé et les excès de vitesse.\n\n" +
      "Les deux derniers signaux sont des événements scriptés de démonstration, pas des calculs GPS. " +
      "Le niveau d'une alerte de repos est renforcé quand la journée est longue.",
    quickReplies: ["Voir les inspections", "Demander une démo"],
  },
  {
    id: "inspection",
    question: "Comment fonctionne l'inspection des véhicules ?",
    keywords: [
      "inspection", "contrôle technique", "controle technique", "sécurité véhicule",
      "securite vehicule", "pneus", "extincteur", "trousse", "documents", "assurance",
    ],
    answer:
      "L'admin remplit une checklist humaine à six points : contrôle technique, documents, pneus, " +
      "trousse de secours, extincteur et carrosserie. Le score est la moyenne simple des contrôles.\n\n" +
      "Un score sous le seuil (80 par défaut), un document expiré ou une inspection absente bloque " +
      "le véhicule : le chauffeur n'est pas proposé par le moteur de planification. Ce n'est pas " +
      "un simple avertissement.",
    quickReplies: ["Les règles de conformité", "Demander une démo"],
  },
  {
    id: "rewards",
    question: "Comment marchent les étoiles et les primes ?",
    keywords: [
      "étoile", "etoile", "étoiles", "etoiles", "prime", "récompense", "recompense",
      "reward", "bonus", "rating", "note", "classement",
    ],
    answer:
      "Une livraison notée commence à 5 étoiles : −2 si elle dépasse la date limite, −1 par règle " +
      "de conformité violée ce jour-là, −2 si le véhicule a échoué à l'inspection au départ. " +
      "Le total ne descend pas sous 0.\n\n" +
      "Les étoiles s'agrègent par mois et par chauffeur. L'admin configure des paliers, par exemple " +
      "50 étoiles → 5 000 DA. C'est informatif : l'application enregistre le palier atteint et ne " +
      "traite aucun paiement.",
    quickReplies: ["Voir les tarifs", "Demander une démo"],
  },
  {
    id: "planning",
    question: "Que fait le moteur de planification ?",
    keywords: [
      "planification", "planning", "optimisation", "optimiser", "tournée", "tournee",
      "itinéraire", "itineraire", "multi", "arrêt", "arret", "capacité", "capacite",
      "priorité", "priorite", "deadline",
    ],
    answer:
      "Il affecte les commandes aux chauffeurs jour par jour, en respectant la capacité du véhicule, " +
      "les heures légales et les disponibilités. Il favorise les tournées multi-arrêts cohérentes : " +
      "les arrêts sont ordonnés le long de la route et les ETA sont chaînées d'un arrêt au suivant.\n\n" +
      "L'écran de plan compare la version optimisée à une version FIFO, pour montrer l'apport de " +
      "l'ordonnancement plutôt que de l'affirmer.",
    quickReplies: ["Quelles fonctionnalités ?", "Demander une démo"],
  },
  {
    id: "camion",
    question: "Est-ce que ça marche pour une petite flotte ?",
    keywords: [
      "petite", "flotte", "pme", "tpe", "5", "chauffeur", "chauffeurs", "société",
      "societe", "transporteur", "sous-traitant", "prestataire",
    ],
    answer:
      "Oui. L'offre Essentiel couvre jusqu'à 5 chauffeurs, et plusieurs chauffeurs peuvent être " +
      "rattachés à un transporteur externe. Les rôles admin, dispatcher et chauffeur sont séparés.\n\n" +
      "Le stockage reste un fichier JSON pour cette phase : suffisant pour une démonstration et " +
      "une petite flotte, pas pour une exploitation multi-sites à grande échelle.",
    quickReplies: ["Voir les tarifs", "Demander une démo"],
  },
  {
    id: "data",
    question: "Où sont stockées les données ?",
    keywords: [
      "donnée", "donnee", "stockage", "base de données", "base de donnees", "json",
      "sécurité", "securite", "hébergement", "hebergement", "serveur",
    ],
    answer:
      "Cette version utilise un fichier JSON local, sans base de données externe. C'est un choix " +
      "de MVP : tout l'état est inspectable et sauvegardable, mais ce n'est pas une architecture " +
      "de production.\n\n" +
      "Pour un déploiement réel : base transactionnelle, sauvegardes, chiffrement au repos, " +
      "journal d'audit et hébergement conforme aux exigences du client.",
    quickReplies: ["Les règles de conformité", "Demander une démo"],
  },
  {
    id: "chatbot",
    question: "Le chatbot utilise-t-il une IA ?",
    keywords: [
      "chatbot", "ia", "intelligence artificielle", "llm", "gpt", "modèle", "modele",
      "robot", "assistant",
    ],
    answer:
      "Pas pour l'instant : ce chatbot est un moteur de règles avec une base de réponses écrites " +
      "à la main. Il reconnaît des mots-clés et propose des réponses courtes.\n\n" +
      "Une évolution vers un LLM est prévue en phase 4, via un proxy serveur pour ne jamais exposer " +
      "de clé dans le navigateur. Ce n'est pas encore implémenté.",
    quickReplies: ["Voir les tarifs", "Demander une démo"],
  },
];

/** Quick replies shown when the user has not asked anything yet. */
export const DEFAULT_QUICK_REPLIES = [
  "Voir les tarifs",
  "Comment fonctionne le suivi ?",
  "Les règles de conformité",
  "Demander une démo",
];

export function findEntry(id) {
  return FAQ.find((entry) => entry.id === id) || null;
}
