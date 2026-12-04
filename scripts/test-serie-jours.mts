/**
 * Contrôle : un graphique « N derniers jours » de l'administration montre N jours
 * du calendrier de Paris, jours vides compris.
 *
 *   npx tsx scripts/test-serie-jours.mts
 *
 * Lancer AUSSI sous TZ=UTC (le serveur Vercel tourne en temps universel).
 * Ne lit ni n'écrit aucune base.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { derniersJours, serieParJour, completerSerie } from '../src/lib/serie-jours'

let ok = 0, ko = 0
const verifier = (nom: string, cond: boolean, detail = '') => {
  if (cond) { ok++ } else { ko++; console.log(`  ✗ ${nom}${detail ? ' — ' + detail : ''}`) }
}

/* 1. Le calcul */
const j = derniersJours(14, '2026-12-03')
verifier('14 jours exactement', j.length === 14, String(j.length))
verifier('commence au 20/11', j[0] === '2026-11-20', j[0])
verifier('finit aujourd\'hui', j[13] === '2026-12-03', j[13])
verifier('aucun jour sauté', j.every((d, i) => i === 0 || (Date.parse(d) - Date.parse(j[i - 1])) === 86400000))
verifier('passage de mois', derniersJours(3, '2026-03-01').join() === '2026-02-27,2026-02-28,2026-03-01')
verifier('changement d\'heure (29/03)', derniersJours(3, '2026-03-30').join() === '2026-03-28,2026-03-29,2026-03-30')

/* Le cas réel du 3 décembre : activité le 26, 27 et 29 novembre, rien depuis. */
const s = serieParJour(['2026-11-26T16:41:31Z', '2026-11-27T10:26:08Z', '2026-11-29T01:37:58Z'], 14, '2026-12-03')
verifier('les jours vides restent affichés', s.length === 14 && s[13].jour === '2026-12-03' && s[13].n === 0)
verifier('4 jours vides en fin de série', s.slice(-4).every(d => d.n === 0))
/* 23:30 à Paris le 30/11 = 22:30 UTC : doit compter le 30, pas la veille ni le lendemain ; 00:30 Paris le 1er = 23:30 UTC le 30. */
const nuit = serieParJour(['2026-11-30T22:30:00Z', '2026-11-30T23:30:00Z'], 3, '2026-12-01')
verifier('jour lu à Paris, pas en UTC', nuit.find(d => d.jour === '2026-11-30')?.n === 1 && nuit.find(d => d.jour === '2026-12-01')?.n === 1,
  JSON.stringify(nuit))
const c = completerSerie(new Map([['2026-12-01', 5]]), 3, '2026-12-03')
verifier('série PostHog complétée', c.map(d => d.n).join() === '5,0,0', JSON.stringify(c))

/* 2. Le code : aucun écran de mesure ne refait la série à la main. */
const racine = join(import.meta.dirname, '..', 'src', 'app', 'admin')
const fichiers: string[] = []
const parcourir = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? parcourir(p) : /\.tsx?$/.test(f) && fichiers.push(p) } }
parcourir(racine)
const INTERDITS: [RegExp, string][] = [
  [/Object\.entries\([^)]*\)\s*\.sort\([^)]*\)[^;\n]*\.slice\(-\d+\)/, 'série coupée aux N derniers jours ACTIFS — utiliser serieParJour / completerSerie'],
  [/created_at\.slice\(0,\s*10\)/, 'jour lu en temps universel — utiliser jourParis ou serieParJour'],
]
for (const f of fichiers) {
  const texte = readFileSync(f, 'utf8')
  for (const [motif, raison] of INTERDITS) {
    /* Le texte cité entre accents graves est une explication, pas du code. */
    texte.split('\n').forEach((l, i) => { if (motif.test(l.replace(/`[^`]*`/g, ''))) verifier(`${relative(racine, f)}:${i + 1}`, false, raison) })
  }
}
verifier('les écrans de mesure lus', fichiers.some(f => f.includes('funnel')) && fichiers.length > 10, String(fichiers.length))

console.log(ko === 0 ? `\n✓ ${ok} contrôles au vert (TZ=${process.env.TZ ?? 'local'})` : `\n✗ ${ko} en échec, ${ok} au vert`)
process.exit(ko === 0 ? 0 : 1)
