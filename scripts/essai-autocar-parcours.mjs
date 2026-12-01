/**
 * essai-autocar-parcours.mjs — ESSAI RÉEL du parcours complet de la plateforme autocar.
 *
 *   node scripts/essai-autocar-parcours.mjs http://localhost:3151
 *
 * Client : demande, estimation, envoi. Autocariste A : répond par le lien de sollicitation.
 * Autocariste B : prix donné « par téléphone », saisi pour lui, puis CONFIRMÉ par lui.
 * Client : compare, choisit ; la signature est bloquée tant que l'assurance n'est pas vérifiée.
 *
 * ÉCRIT EN BASE (tables autocar_* seulement) puis EFFACE exactement ce qu'il a créé.
 * Serveur à lancer SANS clé d'e-mail (RESEND_API_KEY vide). L'étape « exploitant sollicite »
 * est simulée en base (l'écran d'administration demande une connexion).
 */
import { readFileSync, mkdirSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import puppeteer from '../../node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js'
import { createClient } from '@supabase/supabase-js'

for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const BASE = process.argv[2] ?? 'http://localhost:3151'
if (!/localhost|127\.0\.0\.1/.test(BASE)) { console.error('Essai réservé à un serveur local.'); process.exit(1) }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const DOSSIER = '../temporary screenshots/autocar'; mkdirSync(DOSSIER, { recursive: true })
const EMAIL = `essai-client-${Date.now()}@exemple.invalid`
const A = { siren: '414125559', nom: 'ESSAI A (STEPA)' }, B = { siren: '341806602', nom: 'ESSAI B (CHARTER CAR)' }
const jeton = () => { const j = randomBytes(32).toString('base64url'); return { j, h: createHash('sha256').update(j).digest('hex') } }
const texte = p => p.evaluate(() => document.body.innerText.replace(/[\u00a0\u202f]/g, ' '))
const valeur = (p, sel, v) => p.$eval(sel, (e, v) => { const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : e.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })) }, v)
const clic = (p, libelle) => p.evaluate(l => [...document.querySelectorAll('button')].find(b => b.textContent.includes(l)).click(), libelle)

let ok = 0, ko = 0
const verifier = (c, m) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }
const cree = { demande: null, transporteurs: [] }
for (const s of [A.siren, B.siren]) { const { data } = await db.from('autocar_transporteurs').select('id').eq('siren', s).maybeSingle(); if (data) { console.error(`SIREN ${s} déjà en base : essai annulé pour ne rien toucher.`); process.exit(1) } }

const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 900 })
  const erreursJs = []; page.on('pageerror', e => erreursJs.push(e.message))

  console.log('\n— Le client demande')
  await page.goto(`${BASE}/autocar`, { waitUntil: 'networkidle0', timeout: 180000 })
  const demain = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10)
  await page.type('input[name=depart]', 'Gare de Creil'); await page.type('input[name=arrivee]', 'Beauvais')
  await valeur(page, 'input[name=jour_aller]', demain); await valeur(page, 'input[name=jour_retour]', demain)
  await valeur(page, 'input[name=heure_aller]', '09:00'); await valeur(page, 'input[name=heure_retour]', '17:00')
  await clic(page, 'Voir mon estimation')
  await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('estimation owise') || document.querySelector('.ac-erreurs'), { timeout: 60000 })
  const t1 = await texte(page)
  const montant = /estimation owise\s*([\d ]+,\d{2} €)/i.exec(t1)?.[1]
  verifier(!!montant, `estimation affichée tout de suite : ${montant ?? '(aucune) ' + t1.slice(0, 200)}`)
  verifier(t1.includes('Estimation indicative') && t1.includes('propose librement son prix'), 'présentée comme indicative : l\'autocariste fixe son prix')
  verifier(t1.includes('le car attend sur place'), 'solution retenue expliquée (le car attend sur place)')
  await page.screenshot({ path: `${DOSSIER}/6-estimation.png`, fullPage: true })
  await page.type('input[name=nom]', 'Club d\'essai'); await page.type('input[name=email]', EMAIL); await page.type('input[name=telephone]', '06 00 00 00 00')
  await clic(page, 'Envoyer ma demande')
  await page.waitForFunction(() => document.querySelector('.ac-erreurs'), { timeout: 15000 }).catch(() => {})
  verifier((await texte(page)).includes('conditions de la plateforme doivent'), 'conditions non cochées : demande refusée')
  await page.click('input[name=conditions]')
  await Promise.all([page.waitForNavigation({ timeout: 120000 }), clic(page, 'Envoyer ma demande')])
  verifier(/\/autocar\/offres\/[A-Za-z0-9_-]+$/.test(page.url()), 'demande envoyée : le client arrive sur sa page privée')
  await page.waitForFunction(() => document.body.innerText.includes('Nous sollicitons'), { timeout: 60000 })
  verifier(true, 'la page dit que les autocaristes sont sollicités, avec le délai')
  const { data: dem } = await db.from('autocar_demandes').select('*').eq('client_email', EMAIL).single()
  cree.demande = dem.id
  verifier(dem.departement_depart === '60' && dem.estimation_ttc_centimes > 0, `demande en base : départ dans l'Oise, estimation ${dem.estimation_ttc_centimes / 100} €`)

  console.log('\n— L\'exploitant sollicite A par e-mail (simulé en base), A répond par son lien')
  const ta = await db.from('autocar_transporteurs').insert({ siren: A.siren, raison_sociale: A.nom, email: 'a@exemple.invalid', origine: 'invitation', departements: ['60'], au_registre: true, copies_lc: 28, numero_registre: 'ESSAI', registre_lu_le: new Date().toISOString().slice(0, 10) }).select('id').single()
  cree.transporteurs.push(ta.data.id)
  const ja = jeton()
  await db.from('autocar_sollicitations').insert({ demande_id: dem.id, transporteur_id: ta.data.id, canal: 'email', jeton_hash: ja.h })
  await page.goto(`${BASE}/autocar/repondre/${ja.j}`, { waitUntil: 'networkidle0', timeout: 120000 })
  const t2 = await texte(page)
  verifier(t2.includes('15 % du prix TTC') && !t2.includes(EMAIL) && !t2.includes('06 00 00 00 00'), 'A voit la demande et la commission, PAS les coordonnées du client')
  await page.type('input[name=prix]', '1 290'); await valeur(page, 'input[name=validite]', demain)
  await page.type('textarea[name=message]', 'Car de 2023, conducteur expérimenté, parking compris.')
  await clic(page, 'Envoyer mon offre')
  await page.waitForFunction(() => document.querySelector('.ac-erreurs'), { timeout: 15000 }).catch(() => {})
  verifier((await texte(page)).includes('conditions des autocaristes partenaires doivent'), 'A n\'a pas coché les conditions : offre refusée')
  await page.click('input[name=cgu]'); await clic(page, 'Envoyer mon offre')
  await page.waitForFunction(() => document.body.innerText.includes('Votre offre est enregistrée'), { timeout: 30000 })
  verifier(true, 'offre de A enregistrée')
  await page.screenshot({ path: `${DOSSIER}/7-reponse-autocariste.png`, fullPage: true })

  console.log('\n— B donne son prix par téléphone : saisi pour lui, invisible tant qu\'il ne l\'a pas confirmé')
  const tb = await db.from('autocar_transporteurs').insert({ siren: B.siren, raison_sociale: B.nom, email: 'b@exemple.invalid', origine: 'invitation', departements: ['60'], au_registre: true, copies_lc: 16, numero_registre: 'ESSAI', registre_lu_le: new Date().toISOString().slice(0, 10) }).select('id').single()
  cree.transporteurs.push(tb.data.id)
  const jb = jeton()
  await db.from('autocar_offres').insert({ demande_id: dem.id, transporteur_id: tb.data.id, prix_ttc_centimes: 125000, valable_jusqu_au: demain, origine: 'saisie_exploitant', jeton_confirmation_hash: jb.h })
  await page.goto(`${BASE}/autocar/offres/${dem.jeton_acces}`, { waitUntil: 'networkidle0' })
  let t3 = await texte(page)
  verifier(t3.includes(A.nom) && !t3.includes(B.nom), 'le client voit A, PAS le prix de B non confirmé')
  await page.goto(`${BASE}/autocar/confirmer/${jb.j}`, { waitUntil: 'networkidle0', timeout: 120000 })
  await page.click('input[name=prix]', { clickCount: 3 }); await valeur(page, 'input[name=prix]', '1 240')
  await page.click('input[name=cgu]'); await clic(page, 'Je confirme mon prix')
  await page.waitForFunction(() => document.body.innerText.includes('Prix confirmé'), { timeout: 30000 })
  const { data: ob } = await db.from('autocar_offres').select('*').eq('transporteur_id', tb.data.id).single()
  verifier(ob.prix_ttc_centimes === 124000 && !!ob.confirmee_le, 'B a corrigé et confirmé LUI-MÊME son prix : 1 240 €')

  console.log('\n— Le client compare et choisit')
  await page.goto(`${BASE}/autocar/offres/${dem.jeton_acces}`, { waitUntil: 'networkidle0' })
  t3 = await texte(page)
  verifier(t3.indexOf(B.nom) > -1 && t3.indexOf(B.nom) < t3.indexOf(A.nom), 'deux offres, la moins chère (B, 1 240 €) en premier')
  verifier(t3.includes('Aucun autocariste ne paie pour être mieux classé'), 'critères de classement affichés')
  await page.screenshot({ path: `${DOSSIER}/8-offres-client.png`, fullPage: true })
  await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.textContent.includes('Choisir cette offre'))[0].click())
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent.includes('commande avec obligation de paiement')), { timeout: 10000 })
  verifier(true, 'bouton explicite : « Accepter l\'offre de … — commande avec obligation de paiement »')
  await clic(page, 'commande avec obligation de paiement')
  await page.waitForFunction(() => document.querySelector('.ac-erreurs'), { timeout: 30000 })
  verifier((await texte(page)).includes('dernières pièces'), 'assurance de B pas encore vérifiée : le client ne peut pas encore signer')
  await db.from('autocar_transporteur_documents').insert({ transporteur_id: tb.data.id, type: 'assurance_rc', valide: true, expire_le: '2028-12-31', verifie_le: new Date().toISOString() })
  await clic(page, 'commande avec obligation de paiement')
  await page.waitForFunction(() => document.body.innerText.includes('Vous avez choisi'), { timeout: 30000 })
  const { data: offres } = await db.from('autocar_offres').select('transporteur_id, etat').eq('demande_id', dem.id)
  const { data: com } = await db.from('autocar_commissions').select('*').eq('offre_id', ob.id).single()
  const { data: dem2 } = await db.from('autocar_demandes').select('etat').eq('id', dem.id).single()
  verifier(offres.find(o => o.transporteur_id === tb.data.id).etat === 'acceptee' && offres.find(o => o.transporteur_id === ta.data.id).etat === 'refusee', 'B acceptée, A déclinée')
  verifier(com.montant_centimes === 18600 && Number(com.taux) === 15 && com.moyen === 'virement', `commission : 15 % de 1 240 € = 186,00 €, par virement (obtenu ${com.montant_centimes / 100} €)`)
  verifier(dem2.etat === 'offre_acceptee', 'demande marquée « offre acceptée »')
  await page.screenshot({ path: `${DOSSIER}/9-offre-choisie.png`, fullPage: true })

  await page.setViewport({ width: 390, height: 844, isMobile: true })
  await page.goto(`${BASE}/autocar`, { waitUntil: 'networkidle0' })
  verifier(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'téléphone : formulaire sans défilement horizontal')
  await page.screenshot({ path: `${DOSSIER}/10-formulaire-telephone.png`, fullPage: true })
  for (const chemin of [`/autocar/offres/${dem.jeton_acces}`, `/autocar/repondre/${ja.j}`, `/autocar/confirmer/${jb.j}`]) {
    const x = (await fetch(BASE + chemin)).headers.get('x-robots-tag')
    verifier(x?.includes('noindex'), `${chemin.split('/').slice(0, 3).join('/')} : noindex`)
  }
  verifier(erreursJs.length === 0, `aucune erreur JavaScript (${erreursJs.join(' | ')})`)
} catch (e) {
  ko++; console.log('\x1b[31m✗\x1b[0m essai interrompu :', e.message)
} finally {
  await browser.close()
  if (cree.demande) {
    const { data: off } = await db.from('autocar_offres').select('id').eq('demande_id', cree.demande)
    for (const o of off ?? []) await db.from('autocar_commissions').delete().eq('offre_id', o.id)
    await db.from('autocar_offres').delete().eq('demande_id', cree.demande)
    await db.from('autocar_sollicitations').delete().eq('demande_id', cree.demande)
    await db.from('autocar_demandes').delete().eq('id', cree.demande)
  }
  for (const id of cree.transporteurs) { await db.from('autocar_transporteur_documents').delete().eq('transporteur_id', id); await db.from('autocar_transporteurs').delete().eq('id', id) }
  const { count } = await db.from('autocar_demandes').select('id', { count: 'exact', head: true }).eq('client_email', EMAIL)
  console.log(`Ménage : ${count === 0 ? 'fait, rien ne reste' : 'INCOMPLET'}`)
  console.log(`\n${ok} contrôles au vert, ${ko} au rouge`)
  process.exit(ko ? 1 : 0)
}
