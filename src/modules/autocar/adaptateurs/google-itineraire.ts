/**
 * Branchement : mesure d'un trajet en voiture par Google (Directions), pour l'estimation.
 *
 * Rend les km, la durée en voiture (le moteur la convertit en durée autocar), les km signalés
 * « Route à péage » dans les étapes (Google ne donne pas le montant des péages en France ;
 * le montant vient du réglage peage_voiture_km et des coefficients autocar), et si le trajet
 * reste en France. La clé est passée par l'appelant : le module ne lit aucune variable.
 */
import type { MesureTrajet } from '../estimation'

/* Google signale les frontières dans ses instructions, en français :
   « Entrée sur le territoire&nbsp;: Espagne ». Relevé sur un vrai itinéraire
   Creil → Barcelone le 2026-12-05 — un premier motif écrit d'après l'intuition
   (« Entrée en Espagne ») ne trouvait RIEN, et laissait les 1 092 km en France.
   On marche les étapes DANS L'ORDRE et on change de pays à chaque passage, ce qui donne
   les kilomètres faits dans chacun — le moteur en a besoin pour les péages (tarif au km
   en Espagne et en Autriche) et pour la TVA.

   APPROXIMATION ASSUMÉE : l'étape qui franchit la frontière est longue (121 km sur
   Creil → Barcelone) et Google ne dit pas où, dedans, se trouve la ligne. On la coupe
   en deux parts égales : sans biais, là où tout attribuer au pays d'arrivée le
   surestimait à chaque fois. L'écart restant vaut au plus une demi-étape, et ne touche
   que le péage au kilomètre : la TVA est nulle sur un voyage étranger, estimé hors
   taxes. Pour une ESTIMATION c'est tenable ; l'offre de l'autocariste porte les vrais
   montants.
   Un pays absent de cette table laisse les kilomètres au pays précédent ; le moteur dira
   alors « pays absent des réglages », ce qui est plus clair qu'un kilomètre mal attribué. */
const PAYS: Record<string, string> = {
  France: 'FR', Espagne: 'ES', Allemagne: 'DE', Belgique: 'BE', Italie: 'IT', Suisse: 'CH',
  Autriche: 'AT', Luxembourg: 'LU', 'Pays-Bas': 'NL', Portugal: 'PT', 'Royaume-Uni': 'GB',
  Andorre: 'AD', Monaco: 'MC',
}
const paysDe = (adresse: string): string => PAYS[/,\s*([^,]+)$/.exec(adresse.trim())?.[1]?.trim() ?? ''] ?? 'FR'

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

  /* Les kilomètres, pays par pays. On part du pays de départ et on bascule à chaque
     « Entrée en … ». Les arrondis sont recalés sur le total pour que la somme tombe juste :
     le moteur répartit la TVA au prorata des kilomètres, un écart y serait visible. */
  const km = Math.round(leg.distance.value / 100) / 10
  let courant = paysDe(leg.start_address ?? '')
  const brut: Record<string, number> = {}
  for (const s of steps) {
    const texte = (s.html_instructions ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
    const e = /Entr[ée]e sur le territoire\s*:\s*([^<\n;]+)/i.exec(texte)
    const code = e ? PAYS[e[1].trim()] : undefined
    const d = (s.distance?.value ?? 0) / 1000
    if (code && code !== courant) {
      /* L'étape qui FRANCHIT la frontière commence dans un pays et finit dans l'autre,
         et Google ne dit pas où, dedans, se trouve la ligne. Tout lui attribuer au pays
         d'arrivée le surestime systématiquement : mesuré le 2026-12-05, Creil → Bruxelles
         donnait 171 km en Belgique pour 103 en France, soit l'inverse de la réalité.
         On la coupe donc en deux : sans biais, plutôt que faux du même côté à chaque fois.
         L'écart restant ne touche que le péage au kilomètre — la TVA est nulle sur un
         voyage étranger, estimé hors taxes. */
      brut[courant] = (brut[courant] ?? 0) + d / 2
      courant = code
      brut[courant] = (brut[courant] ?? 0) + d / 2
    } else {
      brut[courant] = (brut[courant] ?? 0) + d
    }
  }
  const kmParPays: Record<string, number> = {}
  for (const [c, v] of Object.entries(brut)) kmParPays[c] = Math.round(v * 10) / 10
  const somme = Object.values(kmParPays).reduce((a, b) => a + b, 0)
  const principal = Object.entries(kmParPays).sort((a, b) => b[1] - a[1])[0]?.[0]
  if (principal && Math.abs(somme - km) > 0.001) kmParPays[principal] = Math.round((kmParPays[principal] + km - somme) * 10) / 10

  return {
    km,
    kmParPays: Object.keys(kmParPays).length ? kmParPays : undefined,
    paysArrivee: paysDe(leg.end_address ?? ''),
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
