/**
 * test-controle-prix-reservation.mts — le garde-fou du paiement bloque-t-il de VRAIS clients ?
 *   npx tsx scripts/test-controle-prix-reservation.mts [nombre]   (défaut : 40 trajets)
 *
 * Pour les trajets réellement tapés par les visiteurs (table `estimations`,
 * adresses saisies), on rejoue le PARCOURS DU CLIENT sur /reserver :
 * suggestion Google (même requête que /api/places) → détails du lieu choisi
 * (mêmes champs que /api/places/details) → zones, forfait ou distance → prix.
 * Puis le calcul du SERVEUR (prixDeControle), depuis le libellé que la page
 * envoie. Le garde-fou ne doit bloquer AUCUN de ces trajets honnêtes.
 *
 * Et dans l'autre sens : il DOIT refuser une distance ou des zones trafiquées.
 * Lecture seule (base + Google, quelques centaines de requêtes). N'écrit rien.
 */
import { readFileSync } from 'fs'
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const { createClient } = await import('@supabase/supabase-js')
const { prixDeControle, ecartAcceptable } = await import('../src/lib/controle-prix-reservation')
const { calculerPrix, calculerPrixKm, detectZone } = await import('../src/lib/calcPrix')
const { chargerTarification } = await import('../src/lib/tarification')
const { distanceRoutiereKm } = await import('../src/lib/geo')
const { LIEUX_CONNUS } = await import('../src/lib/lieux')
const { libelleChoisi } = await import('../src/lib/addressSearch')
const KEY = process.env.GOOGLE_MAPS_KEY!
const N = Number(process.argv[2] ?? 40)
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const tar = await chargerTarification(sb)
let ok = 0, ko = 0
const V = '\x1b[32m', R = '\x1b[31m', B = '\x1b[1m', Z = '\x1b[0m', G = '\x1b[90m'
const verifier = (c: boolean, m: string) => { if (c) { ok++; console.log(`${V}✓${Z} ${m}`) } else { ko++; console.log(`${R}✗ ${m}${Z}`) } }

/** Le lieu que le client obtient en tapant `saisie` puis en prenant la 1re suggestion. */
async function commeLeClient(saisie: string) {
  const lieu = LIEUX_CONNUS.find(l => l.label.toLowerCase() === saisie.trim().toLowerCase() && l.lat != null)
  if (lieu) return { label: lieu.label, codePostal: lieu.codePostal, lat: lieu.lat!, lng: lieu.lng! }
  const a = new URL('https://maps.googleapis.com/maps/api/place/autocomplete/json')
  a.searchParams.set('input', saisie); a.searchParams.set('key', KEY); a.searchParams.set('language', 'fr')
  a.searchParams.set('components', 'country:fr|country:be'); a.searchParams.set('types', 'geocode|establishment')
  const pr = (await (await fetch(a)).json()).predictions?.[0]
  const pid = pr?.place_id
  if (!pid) return null
  const d = new URL('https://maps.googleapis.com/maps/api/place/details/json')
  d.searchParams.set('place_id', pid); d.searchParams.set('key', KEY); d.searchParams.set('fields', 'geometry,formatted_address,address_components'); d.searchParams.set('language', 'fr')
  const r = (await (await fetch(d)).json()).result
  if (!r?.geometry) return null
  let cp = (r.address_components ?? []).find((c: { types: string[] }) => c.types.includes('postal_code'))?.long_name ?? ''
  const lat = r.geometry.location.lat as number, lng = r.geometry.location.lng as number
  if (!cp) {
    // Même repli que /api/places/details : sans code postal, géocodage inverse.
    const g = new URL('https://maps.googleapis.com/maps/api/geocode/json')
    g.searchParams.set('latlng', `${lat},${lng}`); g.searchParams.set('key', KEY); g.searchParams.set('language', 'fr'); g.searchParams.set('result_type', 'postal_code')
    cp = ((await (await fetch(g)).json()).results?.[0]?.address_components ?? []).find((c: { types: string[] }) => c.types.includes('postal_code'))?.long_name ?? ''
  }
  return { label: libelleChoisi(pr.description, r.formatted_address), codePostal: cp, lat, lng }
}

console.log(`${B}1. Des trajets honnêtes ne sont jamais bloqués${Z}`)
const { data: est } = await sb.from('estimations').select('adresse_depart_saisie, adresse_arrivee_saisie, vehicule')
  .not('adresse_depart_saisie', 'is', null).not('adresse_arrivee_saisie', 'is', null).order('created_at', { ascending: false }).limit(400)
const vus = new Set<string>(); const paires: { d: string; a: string; v: string }[] = []
for (const e of est ?? []) {
  const cle = `${e.adresse_depart_saisie}|${e.adresse_arrivee_saisie}`.toLowerCase()
  if (vus.has(cle)) continue
  vus.add(cle); paires.push({ d: e.adresse_depart_saisie!, a: e.adresse_arrivee_saisie!, v: e.vehicule ?? 'berline' })
  if (paires.length >= N) break
}
let acceptes = 0, bloques = 0, impossibles = 0, ignores = 0
for (const p of paires) {
  const [cd, ca] = await Promise.all([commeLeClient(p.d), commeLeClient(p.a)])
  if (!cd || !ca) { ignores++; continue }
  const zd = detectZone(cd.codePostal, tar.zones, cd.label), za = detectZone(ca.codePostal, tar.zones, ca.label)
  let prixClient = zd && za ? calculerPrix(zd.id, za.id, p.v, '', tar.grille, tar.tarifs, tar.zones, tar.params) : null
  if (!prixClient) {
    const km = await distanceRoutiereKm(cd, ca)
    if (km == null) { ignores++; continue }
    prixClient = calculerPrixKm(km, p.v, '', tar.tarifs, tar.params)
  }
  if (!prixClient) { ignores++; continue }
  const srv = await prixDeControle(sb, { adresseDepart: cd.label, adresseArrivee: ca.label, vehicule: p.v, dateHeure: '', pointDepart: cd, pointArrivee: ca })
  if ('erreur' in srv) { impossibles++; console.log(`  ${G}? ${cd.label.slice(0, 40)} → ${ca.label.slice(0, 40)} : contrôle impossible (${srv.erreur}) — le paiement passerait${Z}`); continue }
  if (ecartAcceptable(Math.round(prixClient), srv.prix)) acceptes++
  else { bloques++; console.log(`  ${R}✗ ${cd.label.slice(0, 45)} → ${ca.label.slice(0, 45)} : client ${Math.round(prixClient)} € · serveur ${Math.round(srv.prix)} € (${srv.mode})${Z}`) }
}
console.log(`  ${G}${paires.length} trajets réels : ${acceptes} acceptés, ${bloques} bloqués, ${impossibles} contrôle impossible, ${ignores} sans suggestion Google${Z}`)
verifier(bloques === 0, `aucun trajet honnête bloqué (${acceptes + bloques} comparés)`)

console.log(`\n${B}2. Une fraude est refusée${Z}`)
{
  const d = 'Châtelet, 75001 Paris, France', a = 'Marseille, France'
  const srv = await prixDeControle(sb, { adresseDepart: d, adresseArrivee: a, vehicule: 'berline', dateHeure: '' })
  const vrai = 'erreur' in srv ? null : srv.prix
  const plafonne = calculerPrixKm(600, 'berline', '', tar.tarifs, tar.params)!   // l'ancien plafond de 600 km
  const triche = calculerPrixKm(5, 'berline', '', tar.tarifs, tar.params)!       // distance déclarée : 5 km
  verifier(vrai != null && !ecartAcceptable(Math.round(plafonne), vrai), `Paris → Marseille encaissé au plafond de 600 km (${Math.round(plafonne)} €) : refusé (vrai prix ${vrai} €)`)
  verifier(vrai != null && !ecartAcceptable(Math.round(triche), vrai), `distance trafiquée à 5 km (${Math.round(triche)} €) : refusé`)
  const z1 = tar.zones.find(z => z.code === 'Z1'), ory = tar.zones.find(z => z.code === 'ORY')
  const forfait = z1 && ory ? calculerPrix(z1.id, ory.id, 'berline', '', tar.grille, tar.tarifs, tar.zones, tar.params) : null
  verifier(forfait != null && vrai != null && !ecartAcceptable(Math.round(forfait), vrai), `zones trafiquées en Paris → Orly (${forfait} €) pour un Paris → Marseille : refusé`)
}

console.log(`\n${B}3. Le garde-fou est bien sur le chemin du paiement${Z}`)
{
  const src = readFileSync('src/app/reserver/actions.ts', 'utf8')
  const iControle = src.indexOf('prixDeControle('), iRefus = src.indexOf("'prix_reservation_refuse')"), iStripe = src.indexOf('unit_amount')
  verifier(iControle > 0 && iRefus > iControle && iStripe > iRefus, 'le contrôle et le refus arrivent AVANT la création du paiement Stripe')
  verifier(!/Math\.min\(Math\.max\(data\.distance_km, 1\), 600\)/.test(src), 'plus de plafond à 600 km')
  verifier(/pointDepart:/.test(src) && /pointArrivee:/.test(src), 'le serveur reçoit les coordonnées choisies par le client')
  const page = readFileSync('src/app/reserver/ReserverClient.tsx', 'utf8')
  verifier(/depart_lat:\s*depart\.lat/.test(page) && /arrivee_lat:\s*arrivee\.lat/.test(page), 'la page de réservation les envoie')
  for (const f of ['src/app/reserver/ReserverClient.tsx', 'src/components/VitrineBody.tsx', 'src/app/admin/courses/nouvelle/NouvelleCourseForm.tsx']) {
    const t = readFileSync(f, 'utf8')
    verifier(/libelleChoisi\(s\.label,/.test(t) && !/label:\s*(details|det)\.label \|\| s\.label/.test(t), `${f.split('/').pop()} garde le nom de l'aéroport choisi (libelleChoisi)`)
  }
  const vit = readFileSync('src/components/VitrineBody.tsx', 'utf8')
  verifier(/bcArrivee\.cp, bcArrivee\.lat/.test(vit) && /bcDepart\.cp, bcDepart\.lat/.test(vit), "le simulateur de l'accueil se recalcule quand la position exacte arrive")
  verifier(/desisDest\.cp, desisDest\.lat/.test(vit) && /devisOrig\.cp, devisOrig\.lat/.test(vit), 'le formulaire de devis aussi')
}

console.log(`\n${B}4. La tolérance${Z}`)
verifier(ecartAcceptable(100, 104) && ecartAcceptable(100, 96) && !ecartAcceptable(100, 106), '5 € d’écart acceptés sur 100 €, pas 6 €')
verifier(ecartAcceptable(1000, 1049) && !ecartAcceptable(1000, 1060), '5 % sur les grands montants (49 € sur 1 000 € acceptés, 60 € non)')

console.log(`\n${ko ? R : V}${B}${ok} contrôle(s) réussi(s), ${ko} échec(s)${Z}`)
process.exit(ko ? 1 : 0)
