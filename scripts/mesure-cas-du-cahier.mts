/**
 * Que sort le moteur, aujourd'hui, sur les voyages que le cahier (§ 1) demande de
 * savoir chiffrer ? Lecture seule : rien n'est écrit, ni en base ni sur disque.
 *
 *   npx tsx scripts/mesure-sejours-temporaire.mts
 */
import { readFileSync } from 'node:fs'
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }

const { createClient } = await import('@supabase/supabase-js')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const { lireReglagesAutocar } = await import('../src/modules/autocar/adaptateurs/supabase')
const { lirePlateforme } = await import('../src/modules/autocar/adaptateurs/supabase')
const { estimer } = await import('../src/modules/autocar/estimation')

const r = await lireReglagesAutocar(db as never)
const rp = await lirePlateforme(db as never)

/** Un trajet mesuré, comme Google le rendrait. Valeurs plausibles, pas mesurées : le but
 *  est de voir le COMPORTEMENT du moteur, pas de publier un prix. */
const trajet = (km: number, minutes: number, kmPeage: number, cpArrivee: string, communeArrivee: string) => ({
  km, minutesVoiture: minutes, kmPeage, franceSeulement: true,
  codePostalDepart: '60100', communeDepart: 'Creil',
  codePostalArrivee: cpArrivee, communeArrivee,
  libelleDepart: 'Creil', libelleArrivee: communeArrivee,
})

const CAS = [
  { nom: 'Sortie à la journée — Creil → Parc Astérix', type: 'aller_retour', pax: 50,
    aller: trajet(45, 40, 20, '60128', 'Plailly'), jours: 0, hAller: 8 * 60, hRetour: 18 * 60 },
  { nom: 'Deux nuits — Creil → Bruges', type: 'aller_retour', pax: 50,
    aller: trajet(300, 210, 250, '8000', 'Bruges'), jours: 2, hAller: 7 * 60, hRetour: 16 * 60 },
  { nom: 'Lourdes, 4 jours — Creil → Lourdes', type: 'aller_retour', pax: 50,
    aller: trajet(930, 540, 850, '65100', 'Lourdes'), jours: 4, hAller: 6 * 60, hRetour: 14 * 60 },
  { nom: 'Ski une semaine — Creil → Bourg-Saint-Maurice', type: 'aller_retour', pax: 50,
    aller: trajet(720, 450, 650, '73700', 'Bourg-Saint-Maurice'), jours: 7, hAller: 6 * 60, hRetour: 9 * 60 },
  { nom: 'Circuit 7 jours', type: 'circuit', pax: 50,
    aller: trajet(400, 300, 350, '21000', 'Dijon'), jours: 7, hAller: 8 * 60, hRetour: 17 * 60 },
  { nom: 'Mise à disposition une journée', type: 'mise_a_disposition', pax: 50,
    aller: trajet(60, 50, 0, '60200', 'Compiègne'), jours: 0, hAller: 8 * 60, hRetour: 18 * 60 },
] as const

const jourPlus = (j: string, n: number) => { const d = new Date(j + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const DEPART = jourPlus(new Date().toISOString().slice(0, 10), 60)
const euro = (c: number) => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

console.log(`Départ simulé le ${DEPART}, 60 jours devant — hors pointe de réservation tardive.\n`)
for (const c of CAS) {
  const f = {
    type_prestation: c.type as never, passagers: c.pax, enfants: false,
    jour_aller: DEPART, heure_aller: c.hAller,
    jour_retour: jourPlus(DEPART, c.jours), heure_retour: c.hRetour,
  }
  const e = estimer(r, rp, f, c.aller as never, c.aller as never, new Date().toISOString().slice(0, 10))
  console.log('— ' + c.nom)
  if (!e.ok) { console.log('   AUCUN PRIX : ' + e.raison + '\n'); continue }
  console.log('   ' + euro(e.totalTtcCentimes) + ' TTC   · solution retenue : « ' + e.solution + ' »')
  /* Les lignes vivent dans chaque vehicule : un voyage peut en demander plusieurs. */
  const toutes = e.devis.vehicules.flatMap(v => v.lignes)
  const nuits = toutes.filter(l => l.code === 'nuit').reduce((a, l) => a + l.quantite, 0)
  const repas = toutes.filter(l => l.code === 'repas').reduce((a, l) => a + l.quantite, 0)
  const mini = toutes.find(l => l.code === 'minimum')
  console.log('   nuits d’hôtel facturées : ' + nuits + ' · repas : ' + repas + (mini ? ' · complément au minimum : ' + euro(Math.round(mini.montant * 100)) : ' · pas de complément au minimum'))
  console.log('')
}
