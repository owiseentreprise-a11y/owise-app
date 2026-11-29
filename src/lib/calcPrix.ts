import { heureMuraleParis, jourParis } from './heure'
import { NOM_PAR_CLE, CLE_PAR_NOM, vehiculeParCle } from './gamme'
export type ZoneCalc   = { id: string; code: string; type: string; prefixes_postaux: string[] }
/**
 * Une ligne de la grille : un trajet, et ses prix.
 *
 * `prix_berline` est obligatoire — c'est le prix de référence du trajet.
 * Les trois autres sont FACULTATIFS, et c'est tout le principe :
 *   · `null`     → le prix découle du prix berline par coefficient, comme
 *                  depuis toujours ;
 *   · un montant → sur CE trajet, ce véhicule coûte exactement ce prix.
 *
 * L'exploitant ne remplit donc que ce qui compte pour lui. Remplir 3 × 127
 * cases à la main ne serait jamais fait, et une grille à moitié saisie
 * serait pire qu'un coefficient appliqué partout.
 */
export type GrilleCalc = {
  zone_depart_id: string
  zone_arrivee_id: string
  prix_berline: number
  prix_berline_premium?: number | null
  prix_van?: number | null
  prix_grand_van?: number | null
}

/**
 * Les colonnes de `grilles_tarifaires` que toute page doit lire.
 *
 * Pourquoi une liste, et pourquoi ici. Mesuré le 2026-11-07 : neuf endroits
 * lisent cette table, et CINQ d'entre eux nommaient trois colonnes à la main
 * — dont la page d'accueil, les 38 pages villes, les deux pages anglaises et
 * `reserver/actions.ts`. Les quatre autres lisent `*`.
 *
 * Tant que la table n'a qu'une colonne de prix, les deux formes donnent le
 * même résultat et la divergence est invisible. Le jour où une colonne de
 * prix s'ajoute, les cinq `select` nommés ne la voient pas : /reserver
 * afficherait le prix fixé et l'accueil le prix calculé, pour le même
 * trajet, sans qu'aucune erreur ne se produise nulle part.
 *
 * C'est exactement le défaut que `supplement_etape` a laissé courir des mois
 * — « une colonne oubliée fait silencieusement retomber le code sur sa
 * valeur de repli ». On ne le reproduit pas : une seule liste, et le
 * contrôle `scripts/test-colonnes-grille.mts` refuse tout `select` qui ne
 * l'emploie pas.
 */
export const COLONNES_GRILLE =
  'zone_depart_id,zone_arrivee_id,prix_berline,prix_berline_premium,prix_van,prix_grand_van'

/**
 * Le prix que l'exploitant a FIXÉ à la main pour ce véhicule sur ce trajet,
 * ou `null` s'il n'en a pas fixé.
 *
 * Exportée parce que deux endroits ont besoin de la même réponse, et qu'ils
 * doivent l'obtenir au même endroit :
 *   · le moteur de prix, pour appliquer le montant ;
 *   · la page du client, pour savoir si elle annonce un prix FERME ou une
 *     simple estimation. Dire « prix ferme » sur un montant calculé serait
 *     une promesse qu'Owise n'a pas faite.
 *
 * Zéro n'est pas un prix : une case vidée revient au calcul. La règle est
 * ici, une seule fois, plutôt que répétée à chaque appel.
 */
const COLONNE_FIXE = {
  berline_premium: 'prix_berline_premium',
  van: 'prix_van',
  grand_van: 'prix_grand_van',
} as const

export function prixFixePour(
  zoneDepId: string,
  zoneArrId: string,
  vehiculeKey: string,
  grille: GrilleCalc[],
): number | null {
  const colonne = COLONNE_FIXE[vehiculeKey as keyof typeof COLONNE_FIXE]
  if (!colonne) return null
  const cell = grille.find(g =>
    (g.zone_depart_id === zoneDepId && g.zone_arrivee_id === zoneArrId) ||
    (g.zone_depart_id === zoneArrId && g.zone_arrivee_id === zoneDepId))
  const v = cell?.[colonne]
  return v != null && Number(v) > 0 ? Number(v) : null
}
export type TarifCalc  = {
  vehicule: string
  prise_en_charge: number
  prix_km: number
  cdg_fixe: number
  orly_fixe: number
  beauvais_fixe: number
  /** Mise a disposition : euros par heure ENTAMEE. `null` = sur devis. */
  prix_heure?: number | null
  /** Mise a disposition : euros du km AU-DELA du forfait. `null` = non facture. */
  prix_km_sup?: number | null
  /** Longue distance : euros du km AU-DELA du seuil `seuil_longue_distance_km`.
   *  `null` = pas de regle longue distance pour ce vehicule (prix_km partout). */
  prix_km_longue_distance?: number | null
}
export type ParamsCalc = {
  /* Pas de `coef_berline` ici, et c'est voulu. Voir la note sous les replis. */
  coef_berline_premium?: number | null
  coef_van?: number | null
  /** Colonne optionnelle ; a defaut, SUPPLEMENT_GRAND_VAN. */
  supplement_grand_van?: number | null
  /** Colonne optionnelle ; a defaut, SURCOUT_KM_GRAND_VAN. */
  surcout_km_grand_van?: number | null
  supplement_nuit?: number | null
  supplement_weekend?: number | null
  supplement_etape?: number | null
  /** Longue distance : au-dela de ce nombre de km, chaque km se paie
   *  `prix_km_longue_distance`. 0 ou vide = regle coupee. (2026-11-23) */
  seuil_longue_distance_km?: number | null
  tarif_pec_actif?: boolean | null
  tarif_frais_pec?: number | null
  // Options du formulaire de devis (bagages/panneau/animaux/siège enfant) —
  // non utilisées par les fonctions de calcul de ce fichier, juste
  // transportées jusqu'à VitrineBody pour piloter l'affichage des cases à cocher.
  supplement_bagages_actif?: boolean | null
  supplement_bagages_prix?: number | null
  supplement_panneau_actif?: boolean | null
  supplement_panneau_prix?: number | null
  supplement_animaux_actif?: boolean | null
  supplement_animaux_prix?: number | null
  supplement_siege_enfant_actif?: boolean | null
  supplement_siege_enfant_prix?: number | null
}

/**
 * Valeurs de repli, si la lecture de `parametres` echoue entierement.
 *
 * Elles doivent rester EGALES aux valeurs reellement en base. Elles valaient
 * 1,25 et 1,5 face a 1,5 et 1,7 en base : une page qui n'aurait pas charge ses
 * parametres aurait facture une Premium 17 % trop bas sans que rien ne le
 * signale. `scripts/audit-sources-tarifs.mts` echoue si elles divergent a
 * nouveau.
 */
export const DEFAULT_COEF_PREMIUM = 1.5
export const DEFAULT_COEF_VAN     = 1.7

/**
 * Pourquoi la berline n'a PAS de coefficient — et pourquoi il ne faut pas en
 * ajouter un.
 *
 * La colonne de la grille s'appelle `prix_berline` : le montant qui y est
 * saisi EST le prix de la berline. Le multiplier par un coefficient serait le
 * compter deux fois. Les coefficients Premium et Van existent precisement
 * parce que ces deux vehicules n'ont pas de colonne a eux.
 *
 * La table `parametres` porte pourtant une colonne `coef_berline`, et
 * /admin/tarifs en affichait le champ. Personne ne la lisait. Le 2026-11-03,
 * en branchant les reglages oublies, elle a failli le devenir : elle vaut
 * 1.5 en production — quelqu'un l'a saisie un jour sans effet. La lire aurait
 * augmente de 50 % le prix de TOUTES les berlines (Chantilly -> CDG :
 * 59 EUR devenus 88,50 EUR), sans qu'aucune decision ne soit prise.
 *
 * Le champ a donc ete retire d'/admin/tarifs plutot que branche. Un reglage
 * sans effet est un defaut ; le corriger en le rendant actif sur une valeur
 * que personne n'a choisie en serait un pire.
 */

/**
 * Le Grand Van 8 places : le prix du Van 7 places, plus un supplement fixe.
 *
 * Decision de l'exploitant, 2026-11-03 : « le 8 places est plus cher que le
 * 7 places ; au moins 20 EUR de plus sur le forfait, au moins 10 centimes de
 * plus du kilometre ».
 *
 * Pourquoi un supplement et pas un coefficient : le moteur ne sait faire que
 * des multiplications, et « +20 EUR » ne s'exprime pas ainsi. Il faudrait
 * 2,039 sur Chantilly -> CDG et 1,874 sur Compiegne -> CDG.
 *
 * Pourquoi en dur ici : ces deux valeurs devraient vivre dans `parametres`,
 * reglables depuis /admin/tarifs comme les coefficients. La colonne reste a
 * creer — le code lit deja `params.supplement_grand_van` s'il la trouve.
 */
export const SUPPLEMENT_GRAND_VAN   = 20
const SURCOUT_KM_GRAND_VAN   = 0.10

export const AIRPORT_COL: Record<string, keyof TarifCalc> = {
  CDG: 'cdg_fixe',
  ORY: 'orly_fixe',
  BVA: 'beauvais_fixe',
}

/**
 * `berline_premium` → « Berline Premium ». Vient de `gamme.ts`, qui est la
 * seule declaration de la gamme.
 */
export const VEHICULE_NOM: Record<string, string> = NOM_PAR_CLE

/**
 * « Berline Premium » → `berline_premium`. L'inverse exact de `VEHICULE_NOM`.
 *
 * Elle etait ecrite a la main et incomplete : elle connaissait « Grand Van »
 * quand le reste du projet disait « Grand Van 8 places ». Le badge
 * « des X EUR » du simulateur cherchait donc une cle introuvable et retombait
 * sur la berline — a 8 passagers, le client lisait un prix de berline.
 */
export const NOM_VERS_CLE: Record<string, string> = CLE_PAR_NOM

/**
 * Le nom de la ligne de `tarifs` qui chiffre ce vehicule.
 *
 * Le grand van n'a pas de ligne a lui : il derive de celle du van 7 places.
 * C'est `gamme.ts` qui le dit, et plus une condition eparpillee dans ce
 * fichier.
 */
function nomTarifPour(vehiculeKey: string): string {
  return vehiculeParCle(vehiculeKey)?.nomTarif ?? VEHICULE_NOM[vehiculeKey] ?? vehiculeKey
}

/**
 * La ligne de tarif d'un véhicule, et le surcoût au kilomètre à ajouter si
 * l'on a dû se rabattre sur celle d'un autre.
 *
 * UNE SEULE écriture de ce repli, pour les trois endroits qui chiffrent au
 * kilomètre (trajet direct, détour d'étape, et tout ce qui viendra).
 *
 * Pourquoi un repli : le Grand Van 8 places a reçu sa propre ligne le
 * 2026-11-09, pour que l'exploitant puisse enfin régler son prix. Le code
 * part en production et la ligne est créée en base à deux moments
 * différents. Entre les deux, sans repli, `tarifs.find` échouerait et le
 * calcul retomberait sur 15 EUR + 2 EUR/km — c'est-à-dire MOINS CHER que le
 * van 7 places, exactement le défaut corrigé le 2026-11-03.
 *
 * Le repli reproduit donc à l'identique l'ancien comportement : la ligne du
 * van, plus 0,10 EUR du kilomètre.
 */
/* ════════════════════════════════════════════════════════════════════════
   LA MISE A DISPOSITION — un chauffeur reserve a l'heure, sans destination
   ════════════════════════════════════════════════════════════════════════
   Ajoutee le 2026-11-12. Ce n'est pas un trajet : il n'y a ni distance, ni
   zone, ni forfait aeroport. Le prix ne depend que du vehicule et de la
   duree, et il n'emprunte RIEN au calcul kilometrique — les melanger serait
   recreer la divergence que `calcPrix.ts` existe pour empecher.

   « UNE HEURE ENTAMEE EST FACTUREE », regle de l'exploitant du 2026-11-12.
   D'ou l'arrondi au superieur : 3 h 15 se facturent 4 h. Le client le lit en
   toutes lettres sur la page, il n'y a pas de surprise a l'arrivee.

   Les majorations de nuit et de week-end ne s'y appliquent PAS : le tarif
   horaire est deja un tarif de disponibilite. L'y ajouter reviendrait a
   compter deux fois la meme contrainte. Si l'exploitant veut l'inverse un
   jour, ce sera une decision explicite, pas un effet de bord.
   ════════════════════════════════════════════════════════════════════════ */

/**
 * Kilometres compris dans une mise a disposition, par heure RESERVEE.
 *
 * 20 km/h est le standard francais, mesure le 2026-11-13 sur le marche
 * parisien (chauffeurs-vtc.fr 20, VTChal 25, Blacklane 40 mais c'est un
 * acteur international haut de gamme). Valide par l'exploitant ce jour-la.
 *
 * Ils se COMPTENT SUR LE TOTAL, pas heure par heure : 4 h donnent 80 km a
 * depenser comme on veut, et non 20 km a ne pas depasser chaque heure. C'est
 * la pratique du marche, et la seule lisible pour un client.
 *
 * Ce nombre vit ICI, dans le moteur de prix, et pas dans la table `tarifs` :
 * ce n'est pas un tarif par vehicule mais une regle commerciale unique. S'il
 * devait un jour varier par vehicule, il deviendrait une colonne.
 */
export const KM_PAR_HEURE_MAD = 20

/** Duree minimale d'une mise a disposition, en heures. */
export const DUREE_MIN_MAD = 3

/** Les kilometres compris pour une duree donnee. */
export function kmInclusMAD(heures: number): number {
  return heuresFacturees(heures) * KM_PAR_HEURE_MAD
}

/** Le nombre d'heures reellement facturees pour une duree demandee. */
export function heuresFacturees(heuresDemandees: number): number {
  if (!Number.isFinite(heuresDemandees) || heuresDemandees <= 0) return 0
  return Math.ceil(heuresDemandees - 1e-9)   // 4.0 reste 4, 4.01 devient 5
}

/**
 * Le prix d'une mise a disposition, ou `null` quand le vehicule n'en a pas.
 *
 * `null` n'est pas un echec : le Grand Van 8 places n'a volontairement pas de
 * tarif horaire, et la page doit alors afficher « sur devis » plutot qu'un
 * prix invente. Ne jamais remplacer ce `null` par une valeur de repli.
 */
export function prixMiseADisposition(
  vehiculeKey: string,
  heuresDemandees: number,
  tarifs: TarifCalc[],
): {
  prix: number
  heures: number
  prixHeure: number
  kmInclus: number
  /** Prix du km au-dela du forfait. `null` : le vehicule n'en facture pas. */
  prixKmSup: number | null
} | null {
  const tarif = tarifs.find(t => t.vehicule === nomTarifPour(vehiculeKey))
  const prixHeure = tarif?.prix_heure == null ? null : Number(tarif.prix_heure)
  if (prixHeure == null || !Number.isFinite(prixHeure) || prixHeure <= 0) return null

  const heures = heuresFacturees(heuresDemandees)
  if (heures <= 0) return null

  const brutSup = tarif?.prix_km_sup
  const prixKmSup = brutSup == null ? null : Number(brutSup)

  return {
    prix: Math.round(heures * prixHeure),
    heures,
    prixHeure,
    kmInclus: heures * KM_PAR_HEURE_MAD,
    prixKmSup: prixKmSup != null && Number.isFinite(prixKmSup) && prixKmSup > 0 ? prixKmSup : null,
  }
}

export function tarifPourVehicule(
  vehiculeKey: string,
  tarifs: TarifCalc[],
  params?: ParamsCalc | null,
): { tarif: TarifCalc | undefined; surcoutKm: number } {
  const propre = tarifs.find(t => t.vehicule === nomTarifPour(vehiculeKey))
  if (propre) return { tarif: propre, surcoutKm: 0 }

  if (vehiculeKey === 'grand_van') {
    const van = tarifs.find(t => t.vehicule === 'Van 7 places')
    if (van) {
      return {
        tarif: van,
        surcoutKm: Number(params?.surcout_km_grand_van ?? SURCOUT_KM_GRAND_VAN),
      }
    }
  }
  return { tarif: undefined, surcoutKm: 0 }
}

/**
 * Vocabulaire des destinations belges desservies.
 *
 * Sert à deux choses qui doivent rester d'accord : la détection de zone
 * ci-dessous, et le géocodage (`/api/geocode`), qui doit chercher en Belgique
 * plutôt qu'en France pour ces adresses. La France compte des homonymes —
 * « Bruxelles » est un hameau de Dammarie-sur-Loing (45230), « Tournai » une
 * commune de l'Orne, « Mouscron » un lieu-dit de Willems — et Google renvoyait
 * ces lieux-là, à 400-500 km de la vraie destination (constaté le 2026-09-19).
 */
export const TERMES_CHARLEROI = ['charleroi', 'gosselies'] as const
export const TERMES_BELGIQUE  = [
  'belgique', 'belgium', 'bruxelles', 'brussels', 'zaventem',
  'mouscron', 'kortrijk', 'courtrai', 'tournai',
] as const

/** Vrai si le libellé désigne une destination belge desservie. */
export function estAdresseBelge(label: string): boolean {
  const l = (label ?? '').toLowerCase()
  return TERMES_CHARLEROI.some(t => l.includes(t)) || TERMES_BELGIQUE.some(t => l.includes(t))
}

/**
 * Détecte la zone tarifaire d'une adresse.
 * Libellé en priorité (aéroports, gares, Paris), code postal en fallback
 * (préfixe le plus long gagne — ex: "60550" > "60").
 */
export function detectZone<T extends ZoneCalc>(codePostal: string, zones: T[], addressLabel?: string): T | null {
  if (addressLabel) {
    // Les traits d'union sont neutralisés avant toute comparaison : Google
    // réécrit les libellés qu'on lui envoie, et « Aéroport Paris-Charles de
    // Gaulle (CDG) » revient en « Aéroport Charles-de-Gaulle, Rue du Luxembourg,
    // 93290 Tremblay-en-France ». Le mot « CDG » a disparu, « Charles de Gaulle »
    // a pris des traits d'union, et 93290 n'appartient à aucune zone : le
    // forfait aéroport ne s'appliquait plus sur les liens pré-remplis.
    const lower = addressLabel.toLowerCase().replace(/[-‐‑–—]/g, ' ')
    const marqueurAeroport = /a[ée]roport|terminal/.test(lower)

    // « Charles de Gaulle » est l'un des noms de rue les plus répandus de
    // France : sans marqueur d'aéroport, une adresse de Creil ou de Neuilly
    // était facturée comme un transfert CDG. « Roissy en Brie » (77) est une
    // commune de Seine-et-Marne, à 40 km de l'aéroport.
    const estRoissyAeroport = lower.includes('roissy') && !lower.includes('roissy en brie')
    if (/\bcdg\b/.test(lower)
        || estRoissyAeroport
        || (lower.includes('charles de gaulle') && marqueurAeroport)) {
      const z = zones.find(z => z.code === 'CDG'); if (z) return z
    }
    if (lower.includes('orly')) {
      const z = zones.find(z => z.code === 'ORY'); if (z) return z
    }
    // Aéroport de Beauvais-Tillé : on exige « Tillé » comme mot entier, ou
    // « Beauvais » accompagné d'un marqueur d'aéroport — sinon une adresse dans
    // la ville de Beauvais (zone BEA) est absorbée par la zone aéroport.
    // Le mot entier est indispensable : « bastille » contient « tille », si bien
    // que « Place de la Bastille, 75011 Paris » était facturée comme un départ
    // de l'aéroport de Beauvais.
    // À noter : la ville et l'aéroport partagent le code postal 60000 (l'aéroport
    // est sur la commune de Tillé). Seul le libellé peut donc les distinguer —
    // la zone BVA n'a d'ailleurs aucun préfixe postal en base.
    if (/\btill[ée]\b/.test(lower)
        || (lower.includes('beauvais') && marqueurAeroport)) {
      const z = zones.find(z => z.code === 'BVA'); if (z) return z
    }
    // Charleroi : aéroport belge distinct de Bruxelles, sensiblement plus proche
    // de l'Oise (~45 km de moins) — mérite son propre tarif, pas celui de "BEL".
    if (TERMES_CHARLEROI.some(t => lower.includes(t))) {
      const z = zones.find(z => z.code === 'CHR'); if (z) return z
    }
    // Belgique (reste) : pas de code postal français exploitable, donc détection
    // uniquement par libellé (nom de pays ou grandes villes du trajet longue distance).
    if (TERMES_BELGIQUE.some(t => lower.includes(t))) {
      const z = zones.find(z => z.code === 'BEL'); if (z) return z
    }
    // "gare" dans l'adresse → zone gare uniquement si Paris intramuros (CP 75xxx)
    if ((lower.includes('gare ') || lower.startsWith('gare') || lower.includes(' gare')) && /^75/.test(codePostal)) {
      const z = zones.find(z => z.type === 'gare'); if (z) return z
    }
    // "paris" dans le libellé → Z1 uniquement si le code postal connu confirme
    // Paris intramuros (75xxx) — évite de faire matcher "Disneyland Paris"
    // (77700) ou "Aéroport Paris-Le Bourget" (93350) sur la zone Paris.
    if (/\bparis\b/.test(lower) && (!codePostal || /^75/.test(codePostal))) {
      const z = zones.find(z => z.code === 'Z1'); if (z) return z
    }
  }
  if (!codePostal) return null
  const sorted = [...zones].sort((a, b) => {
    const maxA = Math.max(0, ...(a.prefixes_postaux as string[]).map(p => p.trim().length))
    const maxB = Math.max(0, ...(b.prefixes_postaux as string[]).map(p => p.trim().length))
    return maxB - maxA
  })
  return sorted.find(z =>
    (z.prefixes_postaux as string[]).some(p => p.trim() && codePostal.startsWith(p.trim()))
  ) ?? null
}

/** Forfait si l'une des zones est un aéroport, une gare, ou Paris intramuros (Z1) */
export function isForfaitZone(zone: ZoneCalc): boolean {
  return zone.type === 'aeroport' || zone.type === 'gare' || zone.code === 'Z1'
}

/**
 * Majorations nuit (22h-6h) et weekend, appliquées multiplicativement sur le prix de base.
 *
 * L'heure et le jour se lisent **à Paris**, jamais sur l'horloge de la machine.
 * `new Date(x).getHours()` donnait deux résultats : juste quand `x` était la
 * saisie brute d'un formulaire (les deux erreurs s'annulent), faux quand `x`
 * venait de la base — sur le serveur Vercel, en temps universel, une course du
 * mardi 23:30 perdait sa majoration de nuit, une course de 07:30 en gagnait une
 * qu'elle ne devait pas, et un lundi 00:30 était facturé comme un dimanche.
 * `heureMuraleParis` rend les deux formes correctes sur toutes les machines.
 * (Mesuré le 2026-09-27, en remontant l'écart d'heure de la course #F9557D.)
 */
export function appliquerSupplements(prix: number, dateHeure: string, params?: ParamsCalc | null): number {
  if (!dateHeure) return prix
  const d = heureMuraleParis(dateHeure)
  if (isNaN(d.getTime())) return prix
  const h = d.getHours()
  const j = d.getDay()
  let p = prix
  if (h >= 22 || h < 6)   p *= 1 + (params?.supplement_nuit    ?? 0) / 100
  if (j === 0 || j === 6) p *= 1 + (params?.supplement_weekend ?? 0) / 100
  return p
}

/**
 * Calcule le prix forfait pour un trajet entre deux zones.
 * Priorité 1 : matrice zone-à-zone (grilles_tarifaires) — la plus spécifique.
 * Priorité 2 : tarif fixe aéroport (tarifs.cdg_fixe/orly_fixe/beauvais_fixe),
 * utilisé seulement si aucune entrée de grille n'existe pour cette paire.
 */
export function calculerPrix(
  zoneDepId: string,
  zoneArrId: string,
  vehiculeKey: string,
  dateHeure: string,
  grille: GrilleCalc[],
  tarifs: TarifCalc[],
  zones: ZoneCalc[],
  params?: ParamsCalc | null,
): number | null {
  // Priorité 1 : matrice zone-à-zone (dans les deux sens)
  const cell = grille.find(g =>
    (g.zone_depart_id === zoneDepId  && g.zone_arrivee_id === zoneArrId) ||
    (g.zone_depart_id === zoneArrId  && g.zone_arrivee_id === zoneDepId)
  )
  if (cell?.prix_berline) {
    /* ── Un prix fixé pour CE véhicule sur CE trajet l'emporte ───────────
       Depuis le 2026-11-07, l'exploitant peut écrire un montant par
       véhicule dans la grille. Quand il l'a fait, ce montant EST le prix :
       aucun coefficient, aucun supplément de gamme.
       Ce qui s'applique encore par-dessus, et c'est voulu : les frais de
       prise en charge et les majorations nuit/week-end. Ce sont des règles
       de la course, pas du véhicule, et elles s'appliquent déjà de la même
       façon au prix berline — les soustraire ici créerait deux façons de
       calculer une majoration, donc deux vérités. (Au 2026-11-07 les trois
       valent 0 ou sont inactives : la question ne se pose pas encore en
       pratique, mais la règle est posée avant qu'elle se pose.) */
    const prixFixe = prixFixePour(zoneDepId, zoneArrId, vehiculeKey, grille)
    if (prixFixe != null) {
      let prix = Number(prixFixe)
      if (params?.tarif_pec_actif) prix += params.tarif_frais_pec ?? 0
      return Math.round(appliquerSupplements(prix, dateHeure, params) * 100) / 100
    }

    /* 1 pour la berline, par definition : `prix_berline` est deja son prix.
       Voir la note sur `coef_berline` en tete de fichier. */
    let coef = 1
    let supplement = 0
    if (vehiculeKey === 'berline_premium') coef = params?.coef_berline_premium ?? DEFAULT_COEF_PREMIUM
    if (vehiculeKey === 'van')             coef = params?.coef_van ?? DEFAULT_COEF_VAN
    /* Le grand van partait sans coefficient : il retombait a 1, donc au prix
       d'une berline — 101 liaisons sur 127 ou il coutait moins cher que le
       van 7 places. Mesure du 2026-11-03. */
    if (vehiculeKey === 'grand_van') {
      coef = params?.coef_van ?? DEFAULT_COEF_VAN
      supplement = Number(params?.supplement_grand_van ?? SUPPLEMENT_GRAND_VAN)
    }
    let prix = Number(cell.prix_berline) * coef + supplement
    if (params?.tarif_pec_actif) prix += params.tarif_frais_pec ?? 0
    return Math.round(appliquerSupplements(prix, dateHeure, params) * 100) / 100
  }

  // Plus de forfait aéroport « global » en repli : un prix unique appliqué dès
  // qu'une zone aéroport était impliquée, quelle que soit la distance. Il
  // facturait Orly → Charleroi 59 € pour 300 km, et CDG → Charleroi 69 € pour
  // 262 km. Sans ligne de grille, on passe désormais au kilomètre, ce que les
  // trois points d'entrée savent faire.
  return null
}

/**
 * Base sur laquelle un « dès … € » est annoncé au public.
 *
 * Deux réponses légitimes, et ce n'est pas une question technique :
 *
 *   `minimum-technique`      le forfait le moins cher de toute la grille.
 *                            Exact au sens littéral de « dès », mais c'est
 *                            Paris intramuros → Paris intramuros, atypique
 *                            pour une entreprise basée à Saint-Maximin.
 *   `aeroport-le-moins-cher` le forfait aéroport le moins cher. C'est le
 *                            cœur de métier, et ce montant est DÉJÀ publié
 *                            ailleurs sur le site (tableau des forfaits de
 *                            /reserver, pages villes).
 *
 * Le choix appartient à l'exploitant. Voir `audit-owise/13-CONTRE-AUDIT-PRIORITES.md`.
 */
export type BaseAffichage = 'minimum-technique' | 'aeroport-le-moins-cher'

/**
 * Base retenue pour les cartes véhicules de la vitrine.
 *
 * **Décision commerciale en attente de validation.** `aeroport-le-moins-cher`
 * est posé par défaut pour une raison précise : ce montant (59 € en berline)
 * est DÉJÀ publié ailleurs sur le site — tableau « Nos forfaits les plus
 * demandés » de /reserver, pages villes, llms.txt. Le retenir n'introduit donc
 * aucun tarif nouveau ; il aligne la page d'accueil sur le reste.
 *
 * L'autre option, `minimum-technique`, afficherait 29 € : exact, mais c'est un
 * trajet Paris → Paris, et un visiteur de Chantilly y lirait une promesse que
 * son trajet ne tiendra pas.
 *
 * Changer cette seule ligne change les quatre cartes.
 */
export const BASE_AFFICHAGE_VITRINE: BaseAffichage = 'aeroport-le-moins-cher'

/**
 * Le prix d'appel d'un véhicule, dérivé de la grille réelle.
 *
 * Ne définit aucune règle de calcul : il appelle `calculerPrix()` sur les
 * paires éligibles et garde la plus basse. Un prix affiché ne peut donc pas
 * diverger de celui que le client paiera, puisqu'ils sortent de la même
 * fonction.
 *
 * La date-heure passée est vide volontairement : `appliquerSupplements` rend
 * alors le prix inchangé. C'est bien un tarif de base qu'on annonce, pas
 * celui d'un créneau de nuit ou de week-end.
 *
 * Rend `null` plutôt qu'un montant de repli si aucune paire n'est éligible :
 * mieux vaut une carte sans prix qu'une carte avec un prix faux.
 */
export function prixAPartirDe(
  vehiculeKey: string,
  base: BaseAffichage,
  grille: GrilleCalc[],
  tarifs: TarifCalc[],
  zones: ZoneCalc[],
  params?: ParamsCalc | null,
): number | null {
  const estAeroport = (id: string) => zones.find(z => z.id === id)?.type === 'aeroport'

  let min: number | null = null
  for (const ligne of grille) {
    if (base === 'aeroport-le-moins-cher'
      && !estAeroport(ligne.zone_depart_id) && !estAeroport(ligne.zone_arrivee_id)) continue

    const prix = calculerPrix(ligne.zone_depart_id, ligne.zone_arrivee_id, vehiculeKey, '', grille, tarifs, zones, params)
    if (prix === null || prix <= 0) continue
    if (min === null || prix < min) min = prix
  }
  /* Arrondi à l'euro, convention d'affichage de tout le site. */
  return min === null ? null : Math.round(min)
}

/**
 * Le prix à AFFICHER pour une liaison entre deux zones, pour un véhicule.
 *
 * Ne définit aucune règle de calcul : comme `prixAPartirDe` juste au-dessus,
 * elle appelle `calculerPrix()`. C'est tout son objet — l'affichage et la
 * facturation sortent de la même fonction, donc ils ne peuvent plus diverger.
 *
 * Deux conventions, reprises telles quelles de `prixAPartirDe` :
 *
 *   — **date-heure vide** : `appliquerSupplements` rend alors le prix inchangé.
 *     C'est un tarif de base qu'on annonce, pas celui d'un créneau de nuit ou
 *     de week-end.
 *   — **arrondi à l'euro par `Math.round`**, qui est exactement l'arrondi du
 *     paiement : `reserver/actions.ts` fait `Math.round(prixServeur)` avant de
 *     remplir `unit_amount` pour Stripe. Le montant affiché est donc au centime
 *     celui qui sera débité — par exemple 103,50 € de forfait premium s'affiche
 *     et se facture 104 €.
 *
 * Rend `null` quand la paire n'a aucun forfait. L'appelant doit alors écrire
 * « prix calculé selon le trajet », jamais inventer un montant.
 *
 * ── Pourquoi cette fonction existe ─────────────────────────────────────────
 *
 * Le tableau comparatif et les cartes aéroport de la vitrine lisaient
 * `tarifs.cdg_fixe / orly_fixe / beauvais_fixe`. Ces trois colonnes étaient
 * l'ancien repli du moteur, retiré le 2026-09-19 parce qu'il facturait
 * Orly → Charleroi 59 € pour 300 km. Plus rien ne les mettait à jour, et
 * **sept des neuf cellules affichaient MOINS que le prix facturé** — jusqu'à
 * 42 € d'écart sur un van Paris → Beauvais-Tillé, sous un titre « Prix fixe
 * garanti, zéro surprise à l'arrivée ».
 *
 * Les six valeurs premium et van valaient le forfait berline multiplié par les
 * ANCIENS coefficients (1,25 et 1,5) au lieu de ceux réglés en base. Changer un
 * coefficient dans /admin/tarifs élargissait donc l'écart sans aucune alerte,
 * puisque ces colonnes n'y sont même pas modifiables.
 */
export function prixAffiche(
  codeDepart: string,
  codeArrivee: string,
  vehiculeKey: string,
  grille: GrilleCalc[],
  tarifs: TarifCalc[],
  zones: ZoneCalc[],
  params?: ParamsCalc | null,
): number | null {
  const depart  = zones.find(z => z.code === codeDepart)
  const arrivee = zones.find(z => z.code === codeArrivee)
  if (!depart || !arrivee) return null

  const prix = calculerPrix(depart.id, arrivee.id, vehiculeKey, '', grille, tarifs, zones, params)
  if (prix === null || prix <= 0) return null
  return Math.round(prix)
}

/**
 * Frais par étape appliqués si /admin/tarifs n'a jamais été configuré, ou si
 * la page qui calcule le prix a oublié de charger `supplement_etape`.
 * Valeur de repli volontairement égale au tarif en vigueur : une page mal
 * câblée facture le bon prix au lieu d'offrir l'étape au client.
 */
export const SUPPLEMENT_ETAPE_DEFAUT = 15

/**
 * Prix d'une course qui comporte une ou plusieurs étapes intermédiaires.
 *
 * Règle unique, la même pour tous les clients et tous les parcours :
 *
 *     prix du trajet direct
 *   + kilomètres réellement ajoutés par le détour
 *   + frais fixes, une fois par étape
 *
 * Le détour est ce que les étapes rallongent vraiment le trajet : la somme
 * des tronçons parcourus moins le trajet direct, arrondie au kilomètre
 * supérieur. Une étape qui se trouve déjà sur la route ne rallonge rien et
 * ne coûte donc que les frais fixes ; un détour ne réduit jamais le prix.
 *
 * `prixDirect` est le prix normal de A→B, qu'il vienne d'un forfait de zone
 * ou du calcul au kilomètre : la règle s'applique identiquement aux deux.
 * Les majorations nuit/weekend portent sur les kilomètres du détour, qui
 * sont du transport, mais pas sur les frais fixes.
 */
export function calculerPrixEtapes(
  prixDirect: number,
  distanceDirecteKm: number,
  distancesTronconsKm: number[],
  vehiculeKey: string,
  dateHeure: string,
  tarifs: TarifCalc[],
  params?: ParamsCalc | null,
): number {
  const nbEtapes = Math.max(0, distancesTronconsKm.length - 1)
  if (nbEtapes === 0) return Math.round(prixDirect * 100) / 100

  /* `tarifPourVehicule` et non une recherche directe : le détour d'un grand
     van était chiffré à 2 EUR/km — une valeur inventée, inférieure à celle du
     van 7 places (constaté le 2026-11-03). Le détour doit coûter le même
     kilomètre que le trajet. */
  const { tarif, surcoutKm } = tarifPourVehicule(vehiculeKey, tarifs, params)
  const prixKm = tarif ? Number(tarif.prix_km) + surcoutKm : 2
  const frais  = params?.supplement_etape ?? SUPPLEMENT_ETAPE_DEFAUT

  const totalTroncons = distancesTronconsKm.reduce((t, d) => t + d, 0)
  const detourKm = Math.ceil(Math.max(0, totalTroncons - distanceDirecteKm))

  const prixDetour = appliquerSupplements(detourKm * prixKm, dateHeure, params)
  return Math.round((prixDirect + prixDetour + nbEtapes * frais) * 100) / 100
}

/* ────────────────────────────────────────────────────────────────────────────
 * LA LONGUE DISTANCE — decision de l'exploitant du 2026-11-23.
 *
 * Au-dela d'un seuil (100 km), le chauffeur rentre a vide : chaque km
 * supplementaire se paie donc aller ET retour. « Chaque kilometre doit etre
 * comptabilise 2 EUR : 1 EUR pour l'aller et 1 EUR pour le retour. » C'est la
 * logique du taxi traditionnel (tarif C/D, « retour a vide »), en restant
 * sous son prix. Prix decides : berline 2,00 · Premium 2,40 · Van 2,50 ·
 * Grand Van 2,65 EUR/km au-dela du seuil ; en dessous, rien ne change.
 *
 *   prix = prise en charge + min(km, seuil) x prix_km
 *                          + max(0, km - seuil) x prix_km_longue_distance
 *
 * Une seule ecriture : ici. Les forfaits de la grille ne sont PAS concernes
 * (ils sont calcules par `calculerPrix`). Les km d'un detour par une etape
 * restent au prix normal (`calculerPrixEtapes`).
 *
 * EXCEPTION : un aller-retour LE MEME JOUR ne laisse pas le chauffeur rentrer
 * a vide — chaque trajet est alors au prix normal (`sansRetourAVide`). Sur
 * deux jours differents, chaque trajet paie son retour a vide (exploitant,
 * 2026-11-23). Voir `allerRetourMemeJour`.
 * Controle : scripts/test-longue-distance.mts.
 * ──────────────────────────────────────────────────────────────────────── */
export function regleLongueDistance(
  vehiculeKey: string,
  tarifs: TarifCalc[],
  params?: ParamsCalc | null,
): { seuilKm: number; prixKm: number } | null {
  const seuil = Number(params?.seuil_longue_distance_km ?? 0)
  if (!Number.isFinite(seuil) || seuil <= 0) return null
  const { tarif, surcoutKm } = tarifPourVehicule(vehiculeKey, tarifs, params)
  const brut = tarif?.prix_km_longue_distance
  const prix = brut == null ? NaN : Number(brut)
  if (!Number.isFinite(prix) || prix <= 0) return null
  return { seuilKm: seuil, prixKm: prix + surcoutKm }
}

/** Vrai si l'aller et le retour ont lieu le meme jour, a Paris. */
export function allerRetourMemeJour(dateAller: string, dateRetour: string): boolean {
  if (!dateAller || !dateRetour) return false
  const a = jourParis(dateAller), r = jourParis(dateRetour)
  return a !== '' && a === r
}

/** Calcule le prix au kilomètre — utilisé quand aucun forfait n'est disponible */
export function calculerPrixKm(
  distanceKm: number,
  vehiculeKey: string,
  dateHeure: string,
  tarifs: TarifCalc[],
  params?: ParamsCalc | null,
  /** `sansRetourAVide` : aller-retour le meme jour, pas de regle longue distance. */
  options?: { sansRetourAVide?: boolean },
): number | null {
  /* Une seule porte pour trouver le tarif, repli du grand van compris —
     voir `tarifPourVehicule`. Sans elle, la recherche échouait pour le grand
     van et le calcul retombait sur 15 EUR + 2 EUR/km, deux valeurs
     inventées, moins chères que le van 7 places sur 50 km. */
  const { tarif, surcoutKm } = tarifPourVehicule(vehiculeKey, tarifs, params)
  const base  = tarif ? Number(tarif.prise_en_charge) : 15
  const km    = (tarif ? Number(tarif.prix_km) : 2) + surcoutKm
  // Arrondir la distance à l'entier le plus proche pour absorber les
  // écarts de géocodage entre sources (BAN, LIEUX_CONNUS, Google Maps)
  const dist  = Math.round(distanceKm)
  const ld = options?.sansRetourAVide ? null : regleLongueDistance(vehiculeKey, tarifs, params)
  let prix = ld && dist > ld.seuilKm
    ? base + ld.seuilKm * km + (dist - ld.seuilKm) * ld.prixKm
    : base + dist * km
  if (params?.tarif_pec_actif) prix += params.tarif_frais_pec ?? 0
  return Math.round(appliquerSupplements(prix, dateHeure, params) * 100) / 100
}

/**
 * Le prix d'un trajet dont on connaît les deux lieux et la distance : forfait
 * si les deux zones en ont un, sinon prix au km. C'est LA décision du site —
 * le garde-fou du paiement (controle-prix-reservation.ts) et les pages qui
 * affichent des exemples de prix (parcs) la prennent ici, pour ne jamais
 * annoncer un prix que le paiement refuserait.
 */
export function prixForfaitOuKm(
  depart: { codePostal: string; libelle: string },
  arrivee: { codePostal: string; libelle: string },
  distanceKm: number | null,
  vehiculeKey: string,
  dateHeure: string,
  tar: { zones: ZoneCalc[]; grille: GrilleCalc[]; tarifs: TarifCalc[]; params?: ParamsCalc | null },
  options?: { sansRetourAVide?: boolean },
): { prix: number; mode: 'forfait' | 'km'; zoneDepart: string | null; zoneArrivee: string | null } | null {
  const zd = detectZone(depart.codePostal ?? '', tar.zones, depart.libelle)
  const za = detectZone(arrivee.codePostal ?? '', tar.zones, arrivee.libelle)
  if (zd && za) {
    const f = calculerPrix(zd.id, za.id, vehiculeKey, dateHeure, tar.grille, tar.tarifs, tar.zones, tar.params)
    if (f !== null && f > 0) return { prix: f, mode: 'forfait', zoneDepart: zd.code ?? null, zoneArrivee: za.code ?? null }
  }
  if (distanceKm === null) return null
  const p = calculerPrixKm(distanceKm, vehiculeKey, dateHeure, tar.tarifs, tar.params, options)
  if (p === null || p <= 0) return null
  return { prix: p, mode: 'km', zoneDepart: zd?.code ?? null, zoneArrivee: za?.code ?? null }
}

/* ────────────────────────────────────────────────────────────────────────────
 * Le partage d'un aller-retour entre ses deux trajets.
 *
 * Un aller-retour est encaisse en UNE fois par Stripe. Les deux courses
 * enregistrees doivent donc se partager ce montant exactement : ni plus, ni
 * moins. C'est l'invariant que ces deux fonctions garantissent —
 *
 *     partAller(total) + partRetour(total) === Math.round(total)
 *
 * — et qui n'etait garanti par personne avant le 2026-11-04. Le formulaire
 * donnait la moitie au retour, le webhook Stripe donnait le TOTAL a l'aller,
 * et les deux ne se parlaient pas.
 *
 * Constate sur la course de M. Soter Ranguin, reservee le 2026-11-02 — le
 * premier aller-retour jamais paye en ligne : 283 EUR encaisses par Stripe,
 * 283 EUR sur l'aller et 142 EUR sur le retour, soit 425 EUR enregistres.
 * 142 EUR de chiffre d'affaires qui n'ont jamais ete encaisses. Les six autres
 * allers-retours du projet, tous saisis a la main, etaient justes : le defaut
 * ne touchait que la reservation en ligne, et il a suffi du premier client.
 *
 * Le partage est volontairement asymetrique d'un euro quand le total est
 * impair — 283 donne 141 et 142 — parce que la somme prime sur la symetrie :
 * mieux vaut deux montants dont l'un differe d'un euro qu'un total faux.
 *
 * `surcoutEtapes` est retire avant le partage : un arret demande sur l'aller
 * ne se facture pas a moitie sur le retour.
 * ──────────────────────────────────────────────────────────────────────────── */

/** La part du retour dans un aller-retour encaisse en une fois. */
export function partRetour(total: number, surcoutEtapes = 0): number {
  return Math.round((total - surcoutEtapes) / 2)
}

/** La part de l'aller : le reste, pour que la somme tombe juste. */
export function partAller(total: number, surcoutEtapes = 0): number {
  return Math.round(total) - partRetour(total, surcoutEtapes)
}
