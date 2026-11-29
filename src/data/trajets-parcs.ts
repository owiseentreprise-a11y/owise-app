/**
 * Trajets des pages Parc Astérix et Disneyland — FICHIER GÉNÉRÉ, ne pas modifier à la main.
 * Mesurés par Google le 2026-11-29 par scripts/mesurer-parcs.mts.
 * Aucun prix ici : la page décide forfait ou km à l'affichage, avec la grille du moment.
 */
export const TRAJETS_PARCS_MESURES_LE = '2026-11-29'

export type TrajetParc = { nom: string; saisie: string; codePostal: string; km: number }
export type Parc = { nom: string; saisie: string; codePostal: string; trajets: TrajetParc[] }

export const TRAJETS_PARCS: Record<'asterix' | 'disney', Parc> = {
  "asterix": {
    "nom": "Parc Astérix",
    "saisie": "Parc Astérix, 60128 Plailly, France",
    "codePostal": "60128",
    "trajets": [
      {
        "nom": "Paris (centre)",
        "saisie": "Châtelet, 75001 Paris, France",
        "codePostal": "75001",
        "km": 46
      },
      {
        "nom": "Gare du Nord",
        "saisie": "Gare du Nord, Paris",
        "codePostal": "75010",
        "km": 37
      },
      {
        "nom": "Aéroport CDG",
        "saisie": "Aéroport Charles de Gaulle (CDG), Roissy-en-France",
        "codePostal": "95700",
        "km": 18
      },
      {
        "nom": "Aéroport d’Orly",
        "saisie": "Aéroport de Paris-Orly (ORY), Orly",
        "codePostal": "94390",
        "km": 55
      },
      {
        "nom": "Chantilly",
        "saisie": "Chantilly 60500, France",
        "codePostal": "60500",
        "km": 24
      },
      {
        "nom": "Senlis",
        "saisie": "Senlis 60300, France",
        "codePostal": "60300",
        "km": 13
      },
      {
        "nom": "Creil",
        "saisie": "Creil 60100, France",
        "codePostal": "60100",
        "km": 23
      },
      {
        "nom": "Compiègne",
        "saisie": "Compiègne 60200, France",
        "codePostal": "60200",
        "km": 44
      }
    ]
  },
  "disney": {
    "nom": "Disneyland Paris",
    "saisie": "Disneyland Paris, 77700 Chessy, France",
    "codePostal": "77700",
    "trajets": [
      {
        "nom": "Paris (centre)",
        "saisie": "Châtelet, 75001 Paris, France",
        "codePostal": "75001",
        "km": 42
      },
      {
        "nom": "Gare du Nord",
        "saisie": "Gare du Nord, Paris",
        "codePostal": "75010",
        "km": 51
      },
      {
        "nom": "Aéroport CDG",
        "saisie": "Aéroport Charles de Gaulle (CDG), Roissy-en-France",
        "codePostal": "95700",
        "km": 48
      },
      {
        "nom": "Aéroport d’Orly",
        "saisie": "Aéroport de Paris-Orly (ORY), Orly",
        "codePostal": "94390",
        "km": 47
      },
      {
        "nom": "Chantilly",
        "saisie": "Chantilly 60500, France",
        "codePostal": "60500",
        "km": 71
      },
      {
        "nom": "Senlis",
        "saisie": "Senlis 60300, France",
        "codePostal": "60300",
        "km": 73
      },
      {
        "nom": "Creil",
        "saisie": "Creil 60100, France",
        "codePostal": "60100",
        "km": 83
      },
      {
        "nom": "Compiègne",
        "saisie": "Compiègne 60200, France",
        "codePostal": "60200",
        "km": 82
      }
    ]
  }
}
