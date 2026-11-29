/**
 * controle-prix-reservation.ts — LE SERVEUR REFAIT LE CALCUL LUI-MÊME.
 *
 * POURQUOI (trouvé le 2026-11-29, en vérifiant la règle longue distance)
 *
 * `createReservationCheckout` recalculait bien le prix côté serveur… mais à
 * partir de la DISTANCE et des ZONES envoyées par le navigateur. Deux effets :
 *   - la distance était plafonnée à 600 km : Paris → Marseille (775 km),
 *     affiché ~1 355 €, aurait été encaissé ~1 049 € ;
 *   - un navigateur modifié pouvait déclarer 5 km, ou les zones d'un forfait
 *     à 59 €, et payer un long trajet au prix d'un court.
 *
 * CE QUE FAIT CE MODULE : à partir des seules ADRESSES (celles que le
 * chauffeur suivra), il retrouve les zones (detectZone), le forfait s'il en
 * existe un, sinon mesure la distance par la route (Google) et applique
 * calculerPrixKm — la même chaîne que la page de réservation. L'appelant
 * compare ensuite ce prix à celui qui va être encaissé.
 *
 * La TOLÉRANCE absorbe les petites différences honnêtes (le navigateur a
 * mesuré depuis la suggestion choisie, le serveur depuis le libellé) ; au-delà,
 * le paiement est refusé et l'exploitant prévenu. Un contrôle IMPOSSIBLE
 * (Google muet) ne bloque pas un client : il est signalé, sans plus.
 * Contrôle : scripts/test-controle-prix-reservation.mts.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { chargerTarification } from './tarification'
import { geocoderAdresse, distanceRoutiereKm } from './geo'
import { prixForfaitOuKm } from './calcPrix'
import { LIEUX_CONNUS } from './lieux'

/* Un lieu de la liste interne (aéroports, gares) choisi dans les suggestions a
   des coordonnées FIXES dans le navigateur : le serveur prend les mêmes, sinon
   il mesurerait depuis un autre point et compterait un écart qui n'existe pas. */
async function point(label: string) {
  const l = label.trim().toLowerCase()
  const lieu = LIEUX_CONNUS.find(x => x.label.toLowerCase() === l && x.lat != null && x.lng != null)
  if (lieu) return { lat: lieu.lat as number, lng: lieu.lng as number, codePostal: lieu.codePostal, label: lieu.label }
  return geocoderAdresse(label)
}

/* Le point CHOISI par le client (coordonnées de la suggestion Google) et le
   point du LIBELLÉ géocodé par le serveur peuvent différer de quelques
   centaines de mètres — et Google choisir alors un autre itinéraire :
   Vitry-sur-Seine → CDG, 570 m d'écart entre les points, 33,1 km contre
   37,5 km, soit 7 € (mesuré le 2026-11-29). Le serveur reprend donc le point
   du client, mais SEULEMENT s'il est à moins de TOLERANCE_POINT_KM de
   l'adresse indiquée : un point trafiqué plus loin est ignoré. */
export const TOLERANCE_POINT_KM = 3
type Point = { lat: number; lng: number }
export function ecartKm(a: Point, b: Point): number {
  const r = (x: number) => (x * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
const valide = (p?: Point | null): p is Point =>
  !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180
/** Le point qui sert à mesurer la distance : celui du client s'il est fidèle à l'adresse, sinon celui du serveur. */
export function pointRetenu(client: Point | null | undefined, serveur: Point): Point {
  return valide(client) && ecartKm(client, serveur) <= TOLERANCE_POINT_KM ? client : serveur
}

/** Écart toléré entre le prix encaissé et le prix recalculé : 5 € ou 5 %, le plus grand. */
export const TOLERANCE_EUROS = 5
export const TOLERANCE_PART = 0.05

export function ecartAcceptable(encaisse: number, controle: number): boolean {
  return Math.abs(encaisse - controle) <= Math.max(TOLERANCE_EUROS, TOLERANCE_PART * controle)
}

export type PrixControle =
  | { prix: number; mode: 'forfait' | 'km'; distanceKm: number | null; zoneDepart: string | null; zoneArrivee: string | null }
  | { erreur: string }

/**
 * Le prix d'UN trajet (sans aller-retour, sans étape, sans parrainage),
 * retrouvé depuis les adresses seules.
 */
export async function prixDeControle(
  sb: SupabaseClient,
  t: {
    adresseDepart: string; adresseArrivee: string; vehicule: string; dateHeure: string; sansRetourAVide?: boolean
    /** Coordonnées du lieu choisi par le client, si la page les a envoyées. */
    pointDepart?: Point | null; pointArrivee?: Point | null
  },
): Promise<PrixControle> {
  const [tar, gd, ga] = await Promise.all([
    chargerTarification(sb),
    point(t.adresseDepart),
    point(t.adresseArrivee),
  ])
  if ('error' in gd) return { erreur: `départ introuvable (${gd.error})` }
  if ('error' in ga) return { erreur: `arrivée introuvable (${ga.error})` }

  /* Le libellé reçu (celui que le client a choisi) sert à la détection, comme
     dans le navigateur ; le code postal vient du géocodage serveur. La
     décision forfait / km est celle de calcPrix.ts (prixForfaitOuKm) : on ne
     mesure la distance que si aucun forfait ne s'applique. */
  const dep = { codePostal: gd.codePostal ?? '', libelle: t.adresseDepart }
  const arr = { codePostal: ga.codePostal ?? '', libelle: t.adresseArrivee }
  const forfait = prixForfaitOuKm(dep, arr, null, t.vehicule, t.dateHeure, tar)
  if (forfait) return { prix: forfait.prix, mode: 'forfait', distanceKm: null, zoneDepart: forfait.zoneDepart, zoneArrivee: forfait.zoneArrivee }
  const km = await distanceRoutiereKm(pointRetenu(t.pointDepart, gd), pointRetenu(t.pointArrivee, ga))
  if (km === null) return { erreur: 'distance introuvable' }
  const r = prixForfaitOuKm(dep, arr, km, t.vehicule, t.dateHeure, tar, { sansRetourAVide: t.sansRetourAVide })
  if (!r) return { erreur: 'aucun tarif pour ce véhicule' }
  return { prix: r.prix, mode: 'km', distanceKm: km, zoneDepart: r.zoneDepart, zoneArrivee: r.zoneArrivee }
}

/**
 * Le refus, enregistré et signalé. L'incident reste en base (visible par la
 * réconciliation des paiements) ; l'e-mail n'est que le signal.
 */
export async function signalerPrixRefuse(
  sb: SupabaseClient,
  detail: Record<string, unknown>,
  type: 'prix_reservation_refuse' | 'controle_prix_impossible',
): Promise<void> {
  const { signalerIncident } = await import('./paiement')
  const reference = `${new Date().toISOString()}-${Math.random().toString(36).slice(2, 7)}`
  await signalerIncident(sb, { type, gravite: type === 'prix_reservation_refuse' ? 'elevee' : 'info', reference, detail })
  if (type !== 'prix_reservation_refuse') return
  try {
    const { Resend } = await import('resend')
    const { IDENTITE_OWISE } = await import('./identite-owise')
    if (!process.env.RESEND_API_KEY) return
    const lignes = Object.entries(detail).map(([k, v]) => `<li><strong>${k}</strong> : ${String(v ?? '—')}</li>`).join('')
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: 'OWISE <noreply@owise.fr>',
      to: process.env.ADMIN_EMAIL ?? IDENTITE_OWISE.email,
      subject: '[OWISE] Réservation refusée : le prix ne correspond pas au trajet',
      html: `<p>Un paiement en ligne a été <strong>refusé</strong> : le prix envoyé par la page ne correspond pas au prix recalculé par le serveur depuis les adresses. Le client a été invité à vous appeler.</p><ul>${lignes}</ul><p style="color:#848499">Si c'est un vrai client, rappelez-le : c'est peut-être une adresse ambiguë. Si c'est une tentative de fraude, rien n'a été encaissé.</p>`,
    })
  } catch (e) {
    console.error('[controle-prix] e-mail non envoyé', e)
  }
}
