/**
 * test-situations-risque.mts — les trajets les plus demandés et les situations à risque,
 * rejoués comme un VRAI client sur /reserver, puis contrôlés comme le serveur le fait.
 *   npx tsx scripts/test-situations-risque.mts
 *
 * Pour chaque trajet : (1) le client tape son adresse, prend la 1re suggestion
 * Google (mêmes requêtes que /api/places et /api/places/details, repli du code
 * postal compris) ; (2) zones, forfait ou distance → prix affiché ; (3) le
 * serveur refait le prix depuis les libellés (prixDeControle) ; (4) verdict du
 * garde-fou. Plus : les forfaits publiés doivent tomber juste, les prix doivent
 * être plausibles (>0, ordre des véhicules), l'aller-retour le même jour aussi.
 * Lecture seule (base + Google). N'écrit rien.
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
const { pointRetenu, TOLERANCE_POINT_KM } = await import('../src/lib/controle-prix-reservation')
const KEY = process.env.GOOGLE_MAPS_KEY!
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const tar = await chargerTarification(sb)
let ok = 0, ko = 0
const V = '\x1b[32m', R = '\x1b[31m', B = '\x1b[1m', Z = '\x1b[0m', G = '\x1b[90m'
const verifier = (c: boolean, m: string) => { if (c) { ok++; console.log(`${V}✓${Z} ${m}`) } else { ko++; console.log(`${R}✗ ${m}${Z}`) } }

type Lieu = { label: string; codePostal: string; lat: number; lng: number }
const memo = new Map<string, Lieu | null>()
async function commeLeClient(saisie: string): Promise<Lieu | null> {
  if (memo.has(saisie)) return memo.get(saisie)!
  let res: Lieu | null = null
  const lieu = LIEUX_CONNUS.find(l => l.label.toLowerCase() === saisie.trim().toLowerCase() && l.lat != null)
  if (lieu) res = { label: lieu.label, codePostal: lieu.codePostal, lat: lieu.lat!, lng: lieu.lng! }
  else {
    const a = new URL('https://maps.googleapis.com/maps/api/place/autocomplete/json')
    a.searchParams.set('input', saisie); a.searchParams.set('key', KEY); a.searchParams.set('language', 'fr')
    a.searchParams.set('components', 'country:fr|country:be'); a.searchParams.set('types', 'geocode|establishment')
    const pr = (await (await fetch(a)).json()).predictions?.[0]
    const pid = pr?.place_id
    if (pid) {
      const d = new URL('https://maps.googleapis.com/maps/api/place/details/json')
      d.searchParams.set('place_id', pid); d.searchParams.set('key', KEY); d.searchParams.set('fields', 'geometry,formatted_address,address_components'); d.searchParams.set('language', 'fr')
      const r = (await (await fetch(d)).json()).result
      if (r?.geometry) {
        const lat = r.geometry.location.lat as number, lng = r.geometry.location.lng as number
        let cp = (r.address_components ?? []).find((c: { types: string[] }) => c.types.includes('postal_code'))?.long_name ?? ''
        if (!cp) {
          const g = new URL('https://maps.googleapis.com/maps/api/geocode/json')
          g.searchParams.set('latlng', `${lat},${lng}`); g.searchParams.set('key', KEY); g.searchParams.set('language', 'fr'); g.searchParams.set('result_type', 'postal_code')
          cp = ((await (await fetch(g)).json()).results?.[0]?.address_components ?? []).find((c: { types: string[] }) => c.types.includes('postal_code'))?.long_name ?? ''
        }
        // Comme la page (2026-11-29) : la suggestion est gardée si elle nomme un aéroport que l'adresse officielle a perdu.
        res = { label: libelleChoisi(pr.description, r.formatted_address), codePostal: cp, lat, lng }
      }
    }
  }
  memo.set(saisie, res)
  return res
}

/** Le prix que la page de réservation affiche, et le verdict du garde-fou. */
async function essai(dep: string, arr: string, v: string, o: { sansRetourAVide?: boolean } = {}) {
  const [cd, ca] = await Promise.all([commeLeClient(dep), commeLeClient(arr)])
  if (!cd || !ca) return { erreur: 'pas de suggestion Google' as const }
  const zd = detectZone(cd.codePostal, tar.zones, cd.label), za = detectZone(ca.codePostal, tar.zones, ca.label)
  let prix = zd && za ? calculerPrix(zd.id, za.id, v, '', tar.grille, tar.tarifs, tar.zones, tar.params) : null
  let mode = 'forfait', km: number | null = null
  if (!prix) {
    km = await distanceRoutiereKm(cd, ca); mode = 'km'
    prix = km == null ? null : calculerPrixKm(km, v, '', tar.tarifs, tar.params, o)
  }
  const srv = await prixDeControle(sb, { adresseDepart: cd.label, adresseArrivee: ca.label, vehicule: v, dateHeure: '', sansRetourAVide: o.sansRetourAVide, pointDepart: cd, pointArrivee: ca })
  return { cd, ca, zd: zd?.code ?? '—', za: za?.code ?? '—', prix: prix == null ? null : Math.round(prix), mode, km, srv,
    accepte: prix != null && !('erreur' in srv) && ecartAcceptable(Math.round(prix), srv.prix) }
}
const court = (s: string) => s.replace(/, France$/, '').slice(0, 34)

// ── 1. Les trajets les plus demandés (estimations, 90 derniers jours) ────────
console.log(`${B}1. Les trajets les plus demandés — berline et van${Z}`)
const DEMANDES: [string, string][] = [
  ['Chantilly', 'Aéroport Paris-Charles de Gaulle (CDG)'], ['Versailles', 'Aéroport de Paris-Orly (ORY)'],
  ['100 Rue de Livilliers, Osny', 'Aéroport de Paris-Orly (ORY)'], ['Paris 4e', 'Lyon'], ['Paris 4e', 'Lille'],
  ['Cormeilles-en-Parisis', 'Aéroport Paris-Charles de Gaulle (CDG)'], ['Aéroport Paris-Beauvais Tillé (BVA)', 'Boulevard de Brandebourg, Ivry-sur-Seine'],
  ['Laigneville', 'Aéroport de Paris-Orly (ORY)'], ['Versailles', 'Paris 16e'], ['Saint-Ouen-sur-Seine', 'Aéroport Paris-Beauvais Tillé (BVA)'],
  ['Aéroport Paris-Charles de Gaulle (CDG)', '4 Rue du Connétable, Chantilly'], ['Aéroport Paris-Beauvais Tillé (BVA)', '10 Rue de Creil, Nogent-sur-Oise'],
  ['ADRESSE-RETIREE, Saint-Maximin', 'Aéroport Paris-Beauvais Tillé (BVA)'], ['Aéroport Paris-Beauvais Tillé (BVA)', 'Viroflay'],
  ['Luzarches', 'Aéroport Paris-Charles de Gaulle (CDG)'], ['Chantilly', 'La Chapelle-en-Serval'], ['Creil', 'Aéroport de Paris-Orly (ORY)'],
  ['Aéroport Paris-Beauvais Tillé (BVA)', 'Aéroport Paris-Charles de Gaulle (CDG)'], ['4 Rue du Connétable, Chantilly', 'Terminal 2A Aéroport CDG'],
  ['23 Rue Chaptal, Paris', 'Venette'], ['Vitry-sur-Seine', 'Aéroport Paris-Charles de Gaulle (CDG)'], ['Compiègne', 'Aéroport Paris-Charles de Gaulle (CDG)'],
]
let bloques = 0, faux: string[] = []
for (const [d, a] of DEMANDES) {
  for (const v of ['berline', 'van']) {
    const r = await essai(d, a, v)
    if ('erreur' in r) { console.log(`  ${G}? ${d} → ${a} : ${r.erreur}${Z}`); continue }
    if (!r.accepte) { bloques++; faux.push(`${d} → ${a} (${v})`) }
    if (v === 'berline') console.log(`  ${r.accepte ? V + '✓' : R + '✗'}${Z} ${court(d).padEnd(30)} → ${court(a).padEnd(32)} ${String(r.prix).padStart(5)} € ${r.mode.padEnd(7)} ${r.zd}>${r.za}${r.km ? ' ' + Math.round(r.km) + ' km' : ''}  ${G}serveur ${'erreur' in r.srv ? r.srv.erreur : Math.round(r.srv.prix) + ' €'}${Z}`)
  }
}
verifier(bloques === 0, `aucun trajet demandé bloqué par le garde-fou (berline + van)${faux.length ? ' — ' + faux.join(' ; ') : ''}`)

// ── 2. Les forfaits publiés tombent juste ─────────────────────────────────────
console.log(`\n${B}2. Les forfaits publiés${Z}`)
for (const [d, a, attendu] of [
  ['Chantilly', 'Aéroport Paris-Charles de Gaulle (CDG)', 59], ['Creil', 'Aéroport Paris-Charles de Gaulle (CDG)', 59],
  ['Creil', 'Aéroport de Paris-Orly (ORY)', 145], ['Paris 1er', 'Aéroport de Paris-Orly (ORY)', 59], ['Paris 1er', 'Aéroport Paris-Charles de Gaulle (CDG)', 69],
  ['Chantilly', 'Aéroport Paris-Beauvais Tillé (BVA)', 79], ['Creil', 'Aéroport Paris-Beauvais Tillé (BVA)', 69],
] as [string, string, number][]) {
  const r = await essai(d, a, 'berline')
  verifier(!('erreur' in r) && r.prix === attendu && r.mode === 'forfait' && r.accepte, `${d} → ${court(a)} : ${'erreur' in r ? r.erreur : r.prix + ' € (' + r.mode + ')'} — publié ${attendu} €`)
}

// ── 3. Les situations à risque ─────────────────────────────────────────────────
console.log(`\n${B}3. Les situations à risque${Z}`)
const RISQUES: [string, string, string, (r: any) => boolean][] = [
  ['« Beauvais » = la VILLE, pas l’aéroport', 'Beauvais', 'Paris 1er', r => r.zd !== 'BVA'],
  ['« Gare de Lyon » = la gare à Paris, pas Lyon', 'Gare de Lyon, Paris', 'Chantilly', r => r.km == null || r.km < 80],
  ['« Avenue Charles de Gaulle » à Creil ≠ l’aéroport CDG', 'Avenue Charles de Gaulle, Creil', 'Gare du Nord, Paris', r => r.zd !== 'CDG'],
  ['« Place de la Bastille » ≠ Beauvais-Tillé', 'Place de la Bastille, Paris', 'Aéroport de Paris-Orly (ORY)', r => r.zd !== 'BVA'],
  ['« Roissy-en-Brie » (77) ≠ Roissy-CDG', 'Roissy-en-Brie', 'Paris 1er', r => r.zd !== 'CDG'],
  ['Terminal écrit à la main : « Terminal 2E CDG »', 'Terminal 2E Aéroport Charles de Gaulle', 'Chantilly', r => r.za === 'CHA' && r.zd === 'CDG' && r.mode === 'forfait'],
  ['« Orly 4 »', 'Orly 4', 'Paris 1er', r => r.zd === 'ORY'],
  ['Belgique : Compiègne → aéroport de Bruxelles', 'Compiègne', 'Aéroport de Bruxelles-National, Zaventem', r => r.mode === 'km' && r.km > 200],
  ['Belgique : Chantilly → aéroport de Charleroi', 'Chantilly', 'Aéroport de Charleroi Bruxelles-Sud', r => r.mode === 'km' && r.km > 200],
  ['Au-delà de l’ancien plafond : Paris → Marseille', 'Paris 1er', 'Marseille', r => r.km > 700 && r.prix > 1200],
  ['Juste sous le seuil : Paris → Compiègne', 'Paris 1er', 'Compiègne', r => r.prix > 0],
  ['Juste au-dessus : Paris → Amiens', 'Paris 1er', 'Amiens', r => r.km > 100],
  ['Beauvais aéroport → Lille (sans forfait)', 'Aéroport Paris-Beauvais Tillé (BVA)', 'Lille', r => r.mode === 'km'],
  ['Le Bourget (aéroport d’affaires) → Chantilly', 'Aéroport Paris-Le Bourget', 'Chantilly', r => r.prix > 0],
  ['Disneyland → CDG', 'Disneyland Paris', 'Aéroport Paris-Charles de Gaulle (CDG)', r => r.prix > 0],
  ['Trajet très court : Chantilly → Gouvieux', 'Chantilly', 'Gouvieux', r => r.prix > 0],
  ['Terminal 2A (adresse officielle sans « CDG ») : forfait', 'Chantilly', 'Terminal 2A Aéroport CDG', r => r.za === 'CDG' && r.mode === 'forfait' && r.prix === 59],
  ['« CDG terminal 1 » (adresse officielle : Mauregard)', 'CDG terminal 1', 'Chantilly', r => r.zd === 'CDG' && r.mode === 'forfait'],
  ['« Orly Sud » (adresse officielle : rue de Paray-Vieille-Poste)', 'Orly Sud', 'Paris 1er', r => r.zd === 'ORY' && r.mode === 'forfait'],
  ['Vitry-sur-Seine → CDG (points à 570 m d’écart)', 'Vitry-sur-Seine', 'Aéroport Paris-Charles de Gaulle (CDG)', r => r.accepte],
]
for (const [titre, d, a, attente] of RISQUES) {
  const r = await essai(d, a, 'berline')
  if ('erreur' in r) { verifier(false, `${titre} : ${r.erreur}`); continue }
  verifier(r.accepte && attente(r), `${titre} : ${r.prix} € (${r.mode}, ${r.zd}>${r.za}${r.km ? ', ' + Math.round(r.km) + ' km' : ''}) · garde-fou ${r.accepte ? 'accepte' : 'BLOQUE'} · ${G}${court(r.cd.label)} → ${court(r.ca.label)}${Z}`)
}

// ── 4. Véhicules et aller-retour ───────────────────────────────────────────────
console.log(`\n${B}4. Véhicules et aller-retour${Z}`)
for (const [d, a] of [['Paris 4e', 'Lille'], ['Chantilly', 'Aéroport Paris-Charles de Gaulle (CDG)'], ['Versailles', 'Aéroport de Paris-Orly (ORY)']] as [string, string][]) {
  const p = await Promise.all(['berline', 'berline_premium', 'van', 'grand_van'].map(v => essai(d, a, v)))
  const prix = p.map(x => ('erreur' in x ? null : x.prix))
  verifier(prix.every((x, i) => x != null && (i === 0 || x >= prix[i - 1]!)) && p.every(x => !('erreur' in x) && x.accepte),
    `${d} → ${court(a)} : berline ${prix[0]} ≤ premium ${prix[1]} ≤ van ${prix[2]} ≤ grand van ${prix[3]} €, tous acceptés`)
}
{
  const simple = await essai('Paris 4e', 'Lille', 'berline'), ar = await essai('Paris 4e', 'Lille', 'berline', { sansRetourAVide: true })
  verifier(!('erreur' in simple) && !('erreur' in ar) && ar.prix! < simple.prix! && ar.accepte,
    `aller-retour le même jour : ${'erreur' in ar ? '?' : ar.prix} € par trajet (au lieu de ${'erreur' in simple ? '?' : simple.prix} €), accepté par le garde-fou`)
}

// ── 5. Fraude par les coordonnées ───────────────────────────────────────────────
console.log(`\n${B}5. Fraude par les coordonnées${Z}`)
{
  const paris = { lat: 48.8606, lng: 2.3376 }, marseille = { lat: 43.2965, lng: 5.3698 }, pres = { lat: 48.8606 + 0.009, lng: 2.3376 } // ~1 km
  verifier(pointRetenu(pres, paris) === pres && pointRetenu(marseille, paris) === paris && pointRetenu(null, paris) === paris && pointRetenu({ lat: NaN, lng: 2 }, paris) === paris,
    `un point à ~1 km de l'adresse est repris ; un point à des centaines de km, absent ou invalide est ignoré (tolérance ${TOLERANCE_POINT_KM} km)`)
  const vrai = await prixDeControle(sb, { adresseDepart: 'Châtelet, 75001 Paris, France', adresseArrivee: 'Marseille, France', vehicule: 'berline', dateHeure: '' })
  const truque = await prixDeControle(sb, { adresseDepart: 'Châtelet, 75001 Paris, France', adresseArrivee: 'Marseille, France', vehicule: 'berline', dateHeure: '',
    pointDepart: { lat: 48.8606, lng: 2.3376 }, pointArrivee: { lat: 48.88, lng: 2.36 } }) // arrivée « déplacée » à Paris
  verifier(!('erreur' in vrai) && !('erreur' in truque) && Math.abs(vrai.prix - truque.prix) < 30 && truque.prix > 1200,
    `arrivée trafiquée en plein Paris pour un Paris → Marseille : point ignoré, prix serveur ${'erreur' in truque ? '?' : Math.round(truque.prix)} € (vrai ${'erreur' in vrai ? '?' : Math.round(vrai.prix)} €)`)
}

console.log(`\n${ko ? R : V}${B}${ok} contrôle(s) réussi(s), ${ko} échec(s)${Z}`)
process.exit(ko ? 1 : 0)
