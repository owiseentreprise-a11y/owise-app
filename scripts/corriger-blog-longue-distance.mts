/**
 * corriger-blog-longue-distance.mts — 5 articles citaient les forfaits Lille /
 * Belgique / Charleroi, coupés le 2026-11-22 (décision de l'exploitant).
 * Même correction que sauvegarde-tarifs/CORRIGER-blog-longue-distance-2026-11-29.sql,
 * autorisée par l'exploitant le 2026-11-29.
 *
 *   npx tsx scripts/corriger-blog-longue-distance.mts            → simulation (n'écrit rien)
 *   npx tsx scripts/corriger-blog-longue-distance.mts ecrire     → écrit
 *
 * Garde-fou : chaque remplacement doit trouver sa phrase EXACTEMENT, et plus
 * aucun ancien montant ni « tarif fixe garanti » ne doit rester ; sinon RIEN
 * n'est écrit. Sauvegarde : sauvegarde-tarifs/AVANT-blog-longue-distance-2026-11-23.json.
 */
import { readFileSync } from 'fs'
const env: Record<string, string> = {}
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0) env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const { createClient } = await import('@supabase/supabase-js')
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ECRIRE = process.argv.includes('ecrire')

const PRIX = (trajet: string) => `Le prix Owise pour ${trajet} se calcule à votre adresse exacte et s'affiche immédiatement sur la page de réservation (des exemples figurent sur notre page VTC longue distance). Annoncé avant la réservation, il ne change plus ensuite`
const PRIX_COURT = (trajet: string) => `Le prix Owise pour ${trajet} se calcule à votre adresse exacte (exemples sur notre page VTC longue distance) ; annoncé avant la réservation, il ne change plus ensuite`
type R = { slug: string; col: 'faq' | 'intro' | 'meta_desc' | 'paragraphes'; de: string; vers: string }
const REMPLACEMENTS: R[] = [
  { slug: 'vtc-cdg-bruxelles', col: 'faq', de: "Le tarif Owise pour CDG → Bruxelles en berline est de 588 € TTC. C'est un tarif fixe, garanti dès la réservation", vers: PRIX('CDG → Bruxelles') },
  { slug: 'vtc-paris-bruxelles', col: 'faq', de: "Le tarif Owise pour Paris → Bruxelles en berline est de 640 € TTC. C'est un tarif fixe, garanti dès la réservation", vers: PRIX('Paris → Bruxelles') },
  { slug: 'vtc-paris-lille', col: 'faq', de: "Le tarif Owise pour Paris → Lille en berline est de 488 € TTC. C'est un tarif fixe, garanti dès la réservation", vers: PRIX('Paris → Lille') },
  { slug: 'vtc-compiegne-bruxelles', col: 'faq', de: 'Le tarif Owise pour Compiègne → Bruxelles en berline est de 539 € TTC, tarif fixe garanti dès la réservation', vers: PRIX_COURT('Compiègne → Bruxelles') },
  { slug: 'vtc-compiegne-charleroi', col: 'faq', de: 'Le tarif Owise pour Compiègne → Charleroi en berline est de 459 € TTC, tarif fixe garanti dès la réservation', vers: PRIX_COURT('Compiègne → Charleroi') },
  { slug: 'vtc-paris-lille', col: 'intro', de: 'à tarif fixe garanti', vers: 'à un prix annoncé avant la réservation' },
  { slug: 'vtc-paris-bruxelles', col: 'intro', de: 'à tarif fixe garanti', vers: 'à un prix annoncé avant la réservation' },
  { slug: 'vtc-cdg-bruxelles', col: 'meta_desc', de: 'tarif fixe 588 €', vers: 'prix annoncé à la réservation' },
  { slug: 'vtc-paris-bruxelles', col: 'meta_desc', de: 'Tarif fixe 640 €', vers: 'Prix annoncé à la réservation' },
  { slug: 'vtc-paris-lille', col: 'meta_desc', de: 'Tarif fixe 488 €', vers: 'Prix annoncé à la réservation' },
  { slug: 'vtc-compiegne-bruxelles', col: 'meta_desc', de: '539 € en berline, chauffeur professionnel', vers: 'prix annoncé à la réservation, chauffeur professionnel' },
  { slug: 'vtc-compiegne-charleroi', col: 'meta_desc', de: '459 € en berline, chauffeur professionnel', vers: 'prix annoncé à la réservation, chauffeur professionnel' },
  { slug: 'vtc-compiegne-bruxelles', col: 'paragraphes', de: 'comptez 539 € TTC, tout compris', vers: 'le prix se calcule à votre adresse et reste tout compris' },
  { slug: 'vtc-compiegne-charleroi', col: 'paragraphes', de: 'comptez 459 € TTC, tout compris', vers: 'le prix se calcule à votre adresse et reste tout compris' },
  { slug: 'vtc-paris-lille', col: 'paragraphes', de: 'le tarif berline est de 488 € TTC, confirmé dès la réservation', vers: 'le prix en berline se calcule à votre adresse et est confirmé dès la réservation' },
]
const SLUGS = [...new Set(REMPLACEMENTS.map(r => r.slug))]
const { data, error } = await sb.from('blog_posts').select('id, slug, titre, meta_titre, meta_desc, intro, paragraphes, conclusion, faq').in('slug', SLUGS)
if (error) throw error
const lignes = new Map((data ?? []).map(d => [d.slug, { ...d }]))
if (lignes.size !== SLUGS.length) throw new Error(`articles trouvés : ${lignes.size}/${SLUGS.length}`)

const enJson = (c: string) => c === 'faq' || c === 'paragraphes'
for (const r of REMPLACEMENTS) {
  const l = lignes.get(r.slug)! as Record<string, unknown>
  const texte = enJson(r.col) ? JSON.stringify(l[r.col]) : String(l[r.col] ?? '')
  // En JSON, l'apostrophe reste telle quelle ; les guillemets ne figurent dans aucune phrase remplacée.
  const n = texte.split(r.de).length - 1
  if (n < 1) throw new Error(`${r.slug}.${r.col} : phrase introuvable — « ${r.de.slice(0, 60)} » — RIEN n'est écrit`)
  const neuf = texte.split(r.de).join(r.vers)
  l[r.col] = enJson(r.col) ? JSON.parse(neuf) : neuf
  console.log(`✓ ${r.slug}.${r.col} : ${n} remplacement(s)`)
}
const RESTE = /\b(588|539|459|640|488) ?€|tarif fixe,? garanti/i
for (const [slug, l] of lignes) {
  const tout = [l.titre, l.meta_titre, l.meta_desc, l.intro, JSON.stringify(l.paragraphes), l.conclusion, JSON.stringify(l.faq)].join(' ')
  if (RESTE.test(tout)) throw new Error(`${slug} : il reste « ${tout.match(RESTE)![0]} » — RIEN n'est écrit`)
}
console.log(`\nAucun ancien forfait ni « tarif fixe garanti » ne reste dans les ${lignes.size} articles.`)
if (!ECRIRE) { console.log('— simulation : rien n’a été écrit —'); process.exit(0) }

for (const [slug, l] of lignes) {
  const { data: maj, error: e } = await sb.from('blog_posts')
    .update({ meta_desc: l.meta_desc, intro: l.intro, paragraphes: l.paragraphes, faq: l.faq })
    .eq('id', l.id).select('slug')
  if (e || !maj?.length) throw new Error(`${slug} : écriture refusée (${e?.message ?? 'aucune ligne'})`)
  console.log(`écrit : ${slug}`)
}
