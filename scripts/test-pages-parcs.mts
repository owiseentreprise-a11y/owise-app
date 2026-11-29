/**
 * test-pages-parcs.mts — les pages Parc Astérix et Disneyland annoncent-elles
 * un prix que le paiement acceptera ?
 *
 *   npx tsx scripts/test-pages-parcs.mts            (+ --servi=<url> pour lire aussi la page servie)
 *
 * 1. Pour chaque départ et chaque véhicule, le prix de la page (prixParc) est
 *    comparé à celui que le GARDE-FOU du paiement calcule pour le même trajet
 *    (prixDeControle, géocodage serveur). Un écart hors tolérance voudrait dire
 *    qu'un client verrait un prix que le paiement refuserait.
 * 2. Aucun montant écrit à la main dans les fichiers des pages.
 * 3. Avec --servi : la page servie affiche bien ces montants.
 *
 * Lecture seule. Appelle Google (une cinquantaine de requêtes).
 */
import { readFileSync } from 'fs'
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const { createClient } = await import('@supabase/supabase-js')
const { prixDeControle, ecartAcceptable } = await import('../src/lib/controle-prix-reservation')
const { chargerTarification } = await import('../src/lib/tarification')
const { prixForfaitOuKm } = await import('../src/lib/calcPrix')
const { formaterMontant } = await import('../src/lib/montant')
const { TRAJETS_PARCS } = await import('../src/data/trajets-parcs')

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const tar = await chargerTarification(sb)
let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }

/* La règle de la page, réécrite ici à l'identique de prixParc (PageParc.tsx) :
   le test 2 vérifie que la page n'en a pas d'autre. */
const prixPage = (cle: 'asterix' | 'disney', t: { codePostal: string; saisie: string; km: number }, v: string) => {
  const parc = TRAJETS_PARCS[cle]
  const r = prixForfaitOuKm({ codePostal: t.codePostal, libelle: t.saisie }, { codePostal: parc.codePostal, libelle: parc.saisie }, t.km, v, '', tar)
  return r ? Math.round(r.prix) : null
}

console.log('\x1b[1m1. Prix de la page = prix accepté par le paiement\x1b[0m')
const attendus: Record<string, string[]> = { asterix: [], disney: [] }
for (const cle of ['asterix', 'disney'] as const) {
  const parc = TRAJETS_PARCS[cle]
  for (const t of parc.trajets) for (const v of ['berline', 'berline_premium', 'van']) {
    const page = prixPage(cle, t, v)
    const ctrl: any = await prixDeControle(sb, { adresseDepart: t.saisie, adresseArrivee: parc.saisie, vehicule: v, dateHeure: '' })
    if (page == null || ctrl.erreur) { verifier(false, `${parc.nom} ← ${t.nom} ${v} : page ${page} / contrôle ${ctrl.erreur ?? ctrl.prix}`); continue }
    verifier(ecartAcceptable(page, ctrl.prix), `${parc.nom} ← ${t.nom.padEnd(16)} ${v.padEnd(15)} page ${formaterMontant(page)} · paiement ${formaterMontant(Math.round(ctrl.prix))} (${ctrl.mode})`)
    attendus[cle].push(formaterMontant(page))
  }
}

console.log('\n\x1b[1m2. Aucun montant écrit à la main\x1b[0m')
for (const f of ['src/components/PageParc.tsx', 'src/app/vtc-parc-asterix/page.tsx', 'src/app/vtc-disneyland-paris/page.tsx']) {
  const src = readFileSync(f, 'utf8')
  const montants = src.match(/\d+\s?(€|euros?)\b/g) ?? []
  verifier(montants.length === 0, `${f} : ${montants.length ? 'montants en dur ' + montants.join(', ') : 'aucun montant en dur'}`)
}
const comp = readFileSync('src/components/PageParc.tsx', 'utf8')
verifier(/prixForfaitOuKm\(/.test(comp) && !/calculerPrixKm\(|calculerPrix\(/.test(comp), 'la page décide par prixForfaitOuKm, comme le paiement, et par rien d’autre')

const servi = process.argv.find(a => a.startsWith('--servi='))?.slice(8)
if (servi) {
  console.log(`\n\x1b[1m3. Page servie (${servi})\x1b[0m`)
  for (const [cle, chemin] of [['asterix', '/vtc-parc-asterix'], ['disney', '/vtc-disneyland-paris']] as const) {
    const r = await fetch(servi + chemin, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' } })
    const h = (await r.text()).replace(/&nbsp;| | /g, ' ')
    verifier(r.status === 200, `${chemin} répond ${r.status}`)
    const manquants = attendus[cle].map(m => m.replace(/ | /g, ' ')).filter(m => !h.includes(m))
    verifier(manquants.length === 0, `${chemin} affiche les ${attendus[cle].length} montants attendus${manquants.length ? ' — manquent : ' + [...new Set(manquants)].join(', ') : ''}`)
  }
}

console.log(`\n${ko === 0 ? '\x1b[32m' : '\x1b[31m'}\x1b[1m${ok} contrôle(s) réussi(s), ${ko} échec(s)\x1b[0m`)
process.exit(ko === 0 ? 0 : 1)
