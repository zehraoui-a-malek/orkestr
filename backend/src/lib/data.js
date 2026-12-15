/**
 * Reference data used by the seed and the demo generator.
 * Wilaya names are the 58 real Algerian wilayas.
 */

export const WILAYAS = [
  "Adrar", "Chlef", "Laghouat", "Oum El Bouaghi", "Batna", "Béjaïa", "Biskra",
  "Béchar", "Blida", "Bouira", "Tamanrasset", "Tébessa", "Tlemcen", "Tiaret",
  "Tizi Ouzou", "Alger", "Djelfa", "Jijel", "Sétif", "Saïda", "Skikda",
  "Sidi Bel Abbès", "Annaba", "Guelma", "Constantine", "Médéa", "Mostaganem",
  "M'Sila", "Mascara", "Ouargla", "Oran", "El Bayadh", "Illizi",
  "Bordj Bou Arréridj", "Boumerdès", "El Tarf", "Tindouf", "Tissemsilt",
  "El Oued", "Khenchela", "Souk Ahras", "Tipaza", "Mila", "Aïn Defla", "Naâma",
  "Aïn Témouchent", "Ghardaïa", "Relizane", "Timimoun", "Bordj Badji Mokhtar",
  "Ouled Djellal", "Béni Abbès", "In Salah", "In Guezzam", "Touggourt", "Djanet",
  "El M'Ghair", "El Meniaa",
];

export const FIRST_NAMES = [
  "Karim", "Sofiane", "Amine", "Rachid", "Mehdi", "Nabil", "Yacine", "Bilal",
  "Walid", "Samir", "Hocine", "Mourad", "Toufik", "Réda", "Anis", "Farid",
  "Djamel", "Omar", "Idris", "Ayoub", "Amina", "Nadia", "Leïla", "Sara",
];

export const LAST_NAMES = [
  "Zeroual", "Boukhalfa", "Belkacem", "Ferhat", "Amrani", "Bensalem", "Taleb",
  "Haddad", "Bouzid", "Hamdi", "Cherif", "Saidi", "Merabet", "Kaddour",
  "Boudjemaa", "Larbi", "Meziane", "Slimani", "Bouazza", "Mansouri",
];

/** Vehicle catalogue. `capacity` is a daily payload in kg. */
export const VEHICLE_TYPES = {
  small: { label: "Small van", capacity: 300 },
  medium: { label: "Medium truck", capacity: 900 },
  large: { label: "Large truck", capacity: 2000 },
};

export const PRIORITIES = ["High", "Medium", "Low"];

export const DEMO_PASSWORD = "orkestr123";
