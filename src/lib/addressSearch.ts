import { searchLieux, LieuSuggestion } from './lieux'

export type AddressSuggestion = {
  label:      string
  sublabel:   string
  isLieu:     boolean
  placeId?:   string       // Google place_id (pour fetchDetails)
  isGoogle:   boolean
  lat?:       number
  lng?:       number
  codePostal?: string
}

export type AddressDetails = {
  label:      string
  codePostal: string
  lat?:       number
  lng?:       number
}

let _sessionToken = ''
function getSessionToken() {
  if (!_sessionToken) _sessionToken = Math.random().toString(36).slice(2)
  return _sessionToken
}
function resetSessionToken() { _sessionToken = '' }

// ── Recherche principale ────────────────────────────────────────────────────
/**
 * `zone` dit JUSQU'OU chercher. Par defaut « fr-be », c'est-a-dire le comportement
 * historique du VTC, inchange. « europe » leve la restriction de pays, pour l'autocar
 * dont les voyages de groupe sortent de France. Voir /api/places.
 */
export type ZoneRecherche = 'fr-be' | 'europe'

export async function searchAddresses(q: string, zone: ZoneRecherche = 'fr-be'): Promise<AddressSuggestion[]> {
  if (q.length < 2) return []

  // 1. Landmarks locaux en priorité (instantané, pas d'API)
  const lieux: AddressSuggestion[] = searchLieux(q).map(l => ({
    label:      l.label,
    sublabel:   l.sublabel,
    isLieu:     true,
    isGoogle:   false,
    lat:        l.lat,
    lng:        l.lng,
    codePostal: l.codePostal,
  }))

  // 2. Google Places via proxy
  const googleResults = await fetchGooglePlaces(q, zone)
  return [...lieux, ...googleResults].slice(0, 7)
}

// ── Récupérer lat/lng + code postal d'un lieu Google ───────────────────────
/**
 * Le libellé à retenir quand le client choisit une suggestion Google.
 *
 * Google remplace la suggestion par son adresse « officielle », et le nom de
 * l'aéroport peut y disparaître : « Aéroport Charles-de-Gaulle (CDG),
 * Terminal 2A, Tremblay-en-France » devient « Terminal 2A, 93290
 * Tremblay-en-France ». 93290 n'appartient à aucune zone (c'est aussi une
 * ville habitée) : le forfait CDG ne s'appliquait plus — Chantilly →
 * Terminal 2A affiché 83 € au lieu de 59 € (mesuré le 2026-11-29, libellé
 * réellement saisi par des visiteurs). On garde donc la suggestion quand ELLE
 * nomme un aéroport et que l'adresse officielle ne le nomme plus. Limité aux
 * aéroports : les gares ne sont pas concernées (leurs prix ne changent pas).
 * Contrôle : scripts/test-situations-risque.mts.
 */
export function libelleChoisi(suggestion: string, officiel: string | null | undefined): string {
  /* La suggestion nomme un aéroport (« terminal » compris) ; l’adresse officielle n’est
     reconnue comme aéroport que par les mots que detectZone lit vraiment. */
  const suggestionAeroport = /a[ée]roport|\bcdg\b|\borly\b|\broissy\b|\bterminal\b/i
  const officielReconnu = /a[ée]roport|\bcdg\b|\borly\b|\broissy\b/i
  if (officiel && suggestionAeroport.test(suggestion) && !officielReconnu.test(officiel)) return suggestion
  return officiel || suggestion
}

export async function fetchPlaceDetails(placeId: string): Promise<AddressDetails | null> {
  try {
    const token = getSessionToken()
    resetSessionToken()  // Nouveau token après sélection (billing session)
    const res  = await fetch(`/api/places/details?place_id=${encodeURIComponent(placeId)}&sessiontoken=${token}`)
    const json = await res.json()
    if (json.error) return null
    return { label: json.address, codePostal: json.codePostal ?? '', lat: json.lat, lng: json.lng }
  } catch {
    return null
  }
}

// ── Google Places Autocomplete (via proxy) ──────────────────────────────────
async function fetchGooglePlaces(q: string, zone: ZoneRecherche = 'fr-be'): Promise<AddressSuggestion[]> {
  try {
    const token = getSessionToken()
    const portee = zone === 'europe' ? '&zone=europe' : ''
    const res   = await fetch(`/api/places?q=${encodeURIComponent(q)}&sessiontoken=${token}${portee}`)
    const json  = await res.json()
    if (json.error === 'no_key' || !json.predictions?.length) return []

    return json.predictions.map((p: any) => ({
      label:    p.description,
      sublabel: p.secondary ?? '',
      isLieu:   isLieuType(p.types),
      placeId:  p.place_id,
      isGoogle: true,
    }))
  } catch {
    return []
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────
function isLieuType(types: string[]): boolean {
  return types?.some(t => ['airport', 'train_station', 'transit_station', 'stadium',
    'amusement_park', 'point_of_interest', 'establishment'].includes(t)) ?? false
}

export function getSuggestionIcon(s: AddressSuggestion): string {
  if (!s.isGoogle && s.isLieu) {
    const l = s.label.toLowerCase()
    if (l.includes('aéroport') || l.includes('aeroport')) return '✈️'
    if (l.includes('gare')) return '🚆'
    return '📍'
  }
  if (s.isGoogle && s.isLieu) return '📍'
  return '📍'
}
