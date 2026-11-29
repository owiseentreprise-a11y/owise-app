/**
 * Distances de la page /vtc-longue-distance — FICHIER GÉNÉRÉ, ne pas modifier à la main.
 * Mesurées par Google le 2026-11-23 par scripts/mesurer-longue-distance.mts
 * (centre de Paris = Châtelet ; Chantilly = centre-ville).
 * Aucun prix ici : la page les calcule avec calculerPrixKm et les tarifs du moment.
 */
export const DISTANCES_MESUREES_LE = '2026-11-23'

export const DEPARTS_LONGUE_DISTANCE = [
  {
    "cle": "paris",
    "nom": "Paris",
    "adresse": "Châtelet, 75001 Paris, France"
  },
  {
    "cle": "chantilly",
    "nom": "Chantilly",
    "adresse": "Chantilly 60500, France"
  }
] as const

export type CleDepartLD = (typeof DEPARTS_LONGUE_DISTANCE)[number]['cle']

export const DESTINATIONS_LONGUE_DISTANCE: { ville: string; saisie: string; km: Record<CleDepartLD, number> }[] = [
  {
    "ville": "Rouen",
    "saisie": "Rouen, France",
    "km": {
      "paris": 136,
      "chantilly": 137
    }
  },
  {
    "ville": "Reims",
    "saisie": "Reims, France",
    "km": {
      "paris": 144,
      "chantilly": 139
    }
  },
  {
    "ville": "Amiens",
    "saisie": "Amiens, France",
    "km": {
      "paris": 169,
      "chantilly": 112
    }
  },
  {
    "ville": "Lille",
    "saisie": "Lille, France",
    "km": {
      "paris": 230,
      "chantilly": 186
    }
  },
  {
    "ville": "Le Havre",
    "saisie": "Le Havre, France",
    "km": {
      "paris": 198,
      "chantilly": 239
    }
  },
  {
    "ville": "Caen",
    "saisie": "Caen, France",
    "km": {
      "paris": 235,
      "chantilly": 277
    }
  },
  {
    "ville": "Deauville",
    "saisie": "Deauville, France",
    "km": {
      "paris": 200,
      "chantilly": 242
    }
  },
  {
    "ville": "Tours",
    "saisie": "Tours, France",
    "km": {
      "paris": 240,
      "chantilly": 291
    }
  },
  {
    "ville": "Bruxelles",
    "saisie": "Bruxelles, Belgique",
    "km": {
      "paris": 317,
      "chantilly": 273
    }
  },
  {
    "ville": "Nantes",
    "saisie": "Nantes, France",
    "km": {
      "paris": 384,
      "chantilly": 435
    }
  },
  {
    "ville": "Lyon",
    "saisie": "Lyon, France",
    "km": {
      "paris": 466,
      "chantilly": 516
    }
  },
  {
    "ville": "Strasbourg",
    "saisie": "Strasbourg, France",
    "km": {
      "paris": 491,
      "chantilly": 486
    }
  },
  {
    "ville": "Bordeaux",
    "saisie": "Bordeaux, France",
    "km": {
      "paris": 584,
      "chantilly": 634
    }
  },
  {
    "ville": "Marseille",
    "saisie": "Marseille, France",
    "km": {
      "paris": 775,
      "chantilly": 824
    }
  }
]
