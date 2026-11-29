/**
 * mesurer-longue-distance.mts — les distances de la page /vtc-longue-distance.
 *
 * Mesurées par Google (même géocodage et même distance routière que le site :
 * src/lib/geo.ts), depuis le centre de Paris et depuis Chantilly, puis écrites
 * dans src/data/distances-longue-distance.ts avec leur date. AUCUN PRIX n'est
 * écrit : la page les calcule à l'affichage avec calculerPrixKm et les tarifs
 * du moment. Une distance change rarement ; un tarif, souvent.
 *
 *   npx tsx scripts/mesurer-longue-distance.mts            → affiche
 *   npx tsx scripts/mesurer-longue-distance.mts ecrire     → écrit le fichier
 *
 * Lecture seule côté base. Appelle Google (une trentaine de requêtes).
 */
import { readFileSync, writeFileSync } from 'fs'
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const { geocoderAdresse, distanceRoutiereKm } = await import('../src/lib/geo')

const DEPARTS = [
  { cle: 'paris', nom: 'Paris', adresse: 'Châtelet, 75001 Paris, France' },
  { cle: 'chantilly', nom: 'Chantilly', adresse: 'Chantilly 60500, France' },
] as const
/* La saisie qui sert à la mesure est celle qu'un client taperait. */
const DESTINATIONS = [
  { ville: 'Rouen', saisie: 'Rouen, France' },
  { ville: 'Reims', saisie: 'Reims, France' },
  { ville: 'Amiens', saisie: 'Amiens, France' },
  { ville: 'Lille', saisie: 'Lille, France' },
  { ville: 'Le Havre', saisie: 'Le Havre, France' },
  { ville: 'Caen', saisie: 'Caen, France' },
  { ville: 'Deauville', saisie: 'Deauville, France' },
  { ville: 'Tours', saisie: 'Tours, France' },
  { ville: 'Bruxelles', saisie: 'Bruxelles, Belgique' },
  { ville: 'Nantes', saisie: 'Nantes, France' },
  { ville: 'Lyon', saisie: 'Lyon, France' },
  { ville: 'Strasbourg', saisie: 'Strasbourg, France' },
  { ville: 'Bordeaux', saisie: 'Bordeaux, France' },
  { ville: 'Marseille', saisie: 'Marseille, France' },
]

const lignes: { ville: string; saisie: string; km: Record<string, number> }[] = []
for (const d of DESTINATIONS) {
  const gd = await geocoderAdresse(d.saisie)
  if ('error' in gd) throw new Error(`${d.ville} : géocodage impossible (${gd.error})`)
  const km: Record<string, number> = {}
  for (const dep of DEPARTS) {
    const gp = await geocoderAdresse(dep.adresse)
    if ('error' in gp) throw new Error(`${dep.nom} : géocodage impossible`)
    const k = await distanceRoutiereKm(gp, gd)
    if (k == null) throw new Error(`${dep.nom} → ${d.ville} : distance impossible`)
    km[dep.cle] = Math.round(k)
  }
  lignes.push({ ville: d.ville, saisie: d.saisie, km })
  console.log(`${d.ville.padEnd(12)} Paris ${String(km.paris).padStart(4)} km · Chantilly ${String(km.chantilly).padStart(4)} km`)
}

if (process.argv.includes('ecrire')) {
  const jour = new Date().toISOString().slice(0, 10)
  const corps = `/**
 * Distances de la page /vtc-longue-distance — FICHIER GÉNÉRÉ, ne pas modifier à la main.
 * Mesurées par Google le ${jour} par scripts/mesurer-longue-distance.mts
 * (centre de Paris = Châtelet ; Chantilly = centre-ville).
 * Aucun prix ici : la page les calcule avec calculerPrixKm et les tarifs du moment.
 */
export const DISTANCES_MESUREES_LE = '${jour}'

export const DEPARTS_LONGUE_DISTANCE = ${JSON.stringify(DEPARTS.map(d => ({ cle: d.cle, nom: d.nom, adresse: d.adresse })), null, 2)} as const

export type CleDepartLD = (typeof DEPARTS_LONGUE_DISTANCE)[number]['cle']

export const DESTINATIONS_LONGUE_DISTANCE: { ville: string; saisie: string; km: Record<CleDepartLD, number> }[] = ${JSON.stringify(lignes, null, 2)}
`
  writeFileSync('src/data/distances-longue-distance.ts', corps)
  console.log('écrit : src/data/distances-longue-distance.ts')
}
