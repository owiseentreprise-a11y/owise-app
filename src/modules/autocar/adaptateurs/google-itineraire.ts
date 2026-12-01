/**
 * Branchement : mesure d'un trajet en voiture par Google (Directions), pour l'estimation.
 *
 * Rend les km, la durée en voiture (le moteur la convertit en durée autocar), les km signalés
 * « Route à péage » dans les étapes (Google ne donne pas le montant des péages en France ;
 * le montant vient du réglage peage_voiture_km et des coefficients autocar), et si le trajet
 * reste en France. La clé est passée par l'appelant : le module ne lit aucune variable.
 */
import type { MesureTrajet } from '../estimation'

export async function mesurerTrajet(cle: string, depart: string, arrivee: string): Promise<MesureTrajet | { erreur: string }> {
  if (!cle) return { erreur: 'clé Google absente' }
  const u = new URL('https://maps.googleapis.com/maps/api/directions/json')
  u.searchParams.set('origin', depart)
  u.searchParams.set('destination', arrivee)
  u.searchParams.set('language', 'fr')
  u.searchParams.set('region', 'fr')
  u.searchParams.set('key', cle)
  let j: any
  try { j = await (await fetch(u, { cache: 'no-store' })).json() } catch { return { erreur: 'Google injoignable' } }
  const leg = j?.routes?.[0]?.legs?.[0]
  if (j?.status !== 'OK' || !leg) return { erreur: `itinéraire introuvable (${j?.status ?? 'sans réponse'})` }
  const steps: { html_instructions?: string; distance?: { value: number } }[] = leg.steps ?? []
  const kmPeage = steps.filter(s => /péage/i.test(s.html_instructions ?? '')).reduce((a, s) => a + (s.distance?.value ?? 0), 0) / 1000
  const enFrance = (adresse: string) => /,\s*France$/i.test(adresse.trim())
  /* Un trajet qui passe une frontière a une étape « Entrée dans … » : on le traite comme hors de France. */
  const frontiere = steps.some(s => /Entrée (en|dans|au)/i.test(s.html_instructions ?? ''))
  /* « 95700 Roissy-en-France, France » ou simplement « Lille, France ». */
  const cp = /(?:\b(\d{5})\s+)?([^,]+),\s*France$/.exec(leg.end_address ?? '')
  return {
    km: Math.round(leg.distance.value / 100) / 10,
    minutesVoiture: Math.round(leg.duration.value / 60),
    kmPeage: Math.round(kmPeage * 10) / 10,
    franceSeulement: enFrance(leg.start_address ?? '') && enFrance(leg.end_address ?? '') && !frontiere,
    codePostalArrivee: cp?.[1] ?? null,
    communeArrivee: cp?.[2]?.trim() ?? null,
    codePostalDepart: /(\d{5})[^,]*,\s*France$/.exec(leg.start_address ?? '')?.[1] ?? null,
    libelleDepart: leg.start_address ?? depart,
    libelleArrivee: leg.end_address ?? arrivee,
  }
}
