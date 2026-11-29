/**
 * test-page-longue-distance.mts — la page /vtc-longue-distance dit-elle vrai ?
 *   npx tsx scripts/test-page-longue-distance.mts [url]     (défaut : http://localhost:3492)
 *
 * 1. Aucun montant écrit en dur dans le fichier de la page.
 * 2. Chaque prix affiché = calculerPrixKm(distance mesurée, berline) avec les
 *    tarifs RÉELS en base — la même fonction que la page de réservation.
 * 3. La page est reliée : plan du site, llms.txt, pied de page de la vitrine.
 * Lecture seule (base + page servie). N'écrit rien.
 */
import { readFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'
import { calculerPrixKm, type TarifCalc } from '../src/lib/calcPrix'
import { chargerParametres } from '../src/lib/tarification'
import { DESTINATIONS_LONGUE_DISTANCE } from '../src/data/distances-longue-distance'
import { formaterMontant } from '../src/lib/montant'

const BASE = (process.argv[2] || 'http://localhost:3492').replace(/\/$/, '')
const env: Record<string, string> = {}
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0) env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
let ok = 0, ko = 0
const V = '\x1b[32m', R = '\x1b[31m', B = '\x1b[1m', Z = '\x1b[0m'
const verifier = (c: boolean, m: string) => { if (c) { ok++; console.log(`${V}✓${Z} ${m}`) } else { ko++; console.log(`${R}✗ ${m}${Z}`) } }

console.log(`${B}Le fichier de la page${Z}`)
const source = readFileSync('src/app/vtc-longue-distance/page.tsx', 'utf8')
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
verifier(!/\d\s?(€|euros)|€\s?\d/.test(code), 'aucun montant écrit en dur (hors commentaires)')
verifier(/calculerPrixKm\(/.test(code) && /DESTINATIONS_LONGUE_DISTANCE/.test(code), 'les prix viennent de calculerPrixKm et des distances mesurées')

console.log(`\n${B}La page servie par ${BASE}${Z}`)
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const [{ data: tarifs }, params] = await Promise.all([sb.from('tarifs').select('*'), chargerParametres(sb)])
const html = await (await fetch(BASE + '/vtc-longue-distance', { headers: { 'user-agent': 'Mozilla/5.0 Chrome/131 (controle owise)' } })).text()
const texte = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;| | /g, ' ').replace(/\s+/g, ' ')
const norm = (s: string) => s.replace(/[  ]/g, ' ')
let trouves = 0
for (const d of DESTINATIONS_LONGUE_DISTANCE) {
  for (const dep of ['paris', 'chantilly'] as const) {
    const p = calculerPrixKm(d.km[dep], 'berline', '', (tarifs ?? []) as TarifCalc[], params)
    const attendu = norm(`${formaterMontant(p == null ? null : Math.round(p))} · ${d.km[dep]} km`)
    if (texte.includes(attendu)) trouves++
    else console.log(`  ${R}manque${Z} ${d.ville} depuis ${dep} : « ${attendu} »`)
  }
}
verifier(trouves === DESTINATIONS_LONGUE_DISTANCE.length * 2, `${trouves}/${DESTINATIONS_LONGUE_DISTANCE.length * 2} prix du tableau égaux au calcul de réservation`)
verifier(/<title>[^<]*longue distance/i.test(html) && /"@type":"FAQPage"/.test(html), 'titre et FAQ structurée présents')

console.log(`\n${B}La page est reliée au site${Z}`)
verifier(readFileSync('src/app/sitemap.ts', 'utf8').includes('/vtc-longue-distance'), 'déclarée dans le plan du site')
verifier(readFileSync('public/llms.txt', 'utf8').includes('https://www.owise.fr/vtc-longue-distance'), 'présente dans llms.txt')
verifier(/href="\/vtc-longue-distance"/.test(readFileSync('src/components/VitrineBody.tsx', 'utf8')), 'lien depuis le pied de page de la vitrine')

console.log(`\n${ko ? R : V}${B}${ok} contrôle(s) réussi(s), ${ko} échec(s)${Z}`)
process.exit(ko ? 1 : 0)
