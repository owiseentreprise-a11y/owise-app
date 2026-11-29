/**
 * mesurer-parcs.mts — les trajets des pages /vtc-parc-asterix et /vtc-disneyland-paris.
 *
 * Pour chaque départ, on garde ce que le site lui-même verrait : le code postal
 * et le libellé géocodés par Google (src/lib/geo.ts, la fonction du site), et la
 * distance routière. AUCUN PRIX n'est écrit : la page décide à l'affichage,
 * avec la grille et les tarifs du moment, exactement comme le garde-fou du
 * paiement (controle-prix-reservation.ts) — forfait si les deux zones en ont un,
 * sinon prix au km sur cette distance.
 *
 *   npx tsx scripts/mesurer-parcs.mts            → affiche
 *   npx tsx scripts/mesurer-parcs.mts ecrire     → écrit src/data/trajets-parcs.ts
 *
 * Lecture seule côté base. Appelle Google (une vingtaine de requêtes).
 */
import { readFileSync, writeFileSync } from 'fs'
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const { geocoderAdresse, distanceRoutiereKm } = await import('../src/lib/geo')

/* La saisie est celle qu'un client taperait ; c'est elle qui part sur /reserver. */
const PARCS = [
  { cle: 'asterix', nom: 'Parc Astérix', saisie: 'Parc Astérix, 60128 Plailly, France' },
  { cle: 'disney', nom: 'Disneyland Paris', saisie: 'Disneyland Paris, 77700 Chessy, France' },
] as const
const DEPARTS = [
  { nom: 'Paris (centre)', saisie: 'Châtelet, 75001 Paris, France' },
  { nom: 'Gare du Nord', saisie: 'Gare du Nord, Paris' },
  { nom: 'Aéroport CDG', saisie: 'Aéroport Charles de Gaulle (CDG), Roissy-en-France' },
  { nom: 'Aéroport d’Orly', saisie: 'Aéroport de Paris-Orly (ORY), Orly' },
  { nom: 'Chantilly', saisie: 'Chantilly 60500, France' },
  { nom: 'Senlis', saisie: 'Senlis 60300, France' },
  { nom: 'Creil', saisie: 'Creil 60100, France' },
  { nom: 'Compiègne', saisie: 'Compiègne 60200, France' },
]

const point = async (q: string) => {
  const g = await geocoderAdresse(q)
  if ('error' in g) throw new Error(`${q} : géocodage impossible (${g.error})`)
  return g
}

const sortie: Record<string, { nom: string; saisie: string; codePostal: string; trajets: { nom: string; saisie: string; codePostal: string; km: number }[] }> = {}
for (const p of PARCS) {
  const gp = await point(p.saisie)
  const trajets = []
  for (const d of DEPARTS) {
    const gd = await point(d.saisie)
    const k = await distanceRoutiereKm(gd, gp)
    if (k == null) throw new Error(`${d.nom} → ${p.nom} : distance impossible`)
    trajets.push({ nom: d.nom, saisie: d.saisie, codePostal: gd.codePostal ?? '', km: Math.round(k) })
    console.log(`${p.nom.padEnd(17)} ← ${d.nom.padEnd(16)} ${String(Math.round(k)).padStart(4)} km · cp ${gd.codePostal}`)
  }
  sortie[p.cle] = { nom: p.nom, saisie: p.saisie, codePostal: gp.codePostal ?? '', trajets }
}

if (process.argv.includes('ecrire')) {
  const jour = new Date().toISOString().slice(0, 10)
  writeFileSync('src/data/trajets-parcs.ts', `/**
 * Trajets des pages Parc Astérix et Disneyland — FICHIER GÉNÉRÉ, ne pas modifier à la main.
 * Mesurés par Google le ${jour} par scripts/mesurer-parcs.mts.
 * Aucun prix ici : la page décide forfait ou km à l'affichage, avec la grille du moment.
 */
export const TRAJETS_PARCS_MESURES_LE = '${jour}'

export type TrajetParc = { nom: string; saisie: string; codePostal: string; km: number }
export type Parc = { nom: string; saisie: string; codePostal: string; trajets: TrajetParc[] }

export const TRAJETS_PARCS: Record<'asterix' | 'disney', Parc> = ${JSON.stringify(sortie, null, 2)}
`)
  console.log('écrit : src/data/trajets-parcs.ts')
}
