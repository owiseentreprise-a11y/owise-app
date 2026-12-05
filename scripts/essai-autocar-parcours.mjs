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
  await page.type('input[name=nom]', 'Martin Dupont'); await page.type('input[name=structure]', 'Club d\'essai'); await page.type('input[name=email]', EMAIL); await page.type('input[name=telephone]', '06 00 00 00 00')
  await clic(page, 'Envoyer ma demande')
  await page.waitForFunction(() => document.querySelector('.ac-erreurs'), { timeout: 15000 }).catch(() => {})
  verifier((await texte(page)).includes('conditions de la plateforme doivent'), 'conditions non cochées : demande refusée')
  await page.click('input[name=conditions]')
  await Promise.all([page.waitForNavigation({ timeout: 120000 }), clic(page, 'Envoyer ma demande')])
  verifier(/\/autocar\/offres\/[A-Za-z0-9_-]+$/.test(page.url()), 'demande envoyée : le client arrive sur sa page privée')
  await page.waitForFunction(() => /votre demande nous est bien parvenue|Demande transmise à /i.test(document.body.innerText), { timeout: 60000 })
  verifier(true, 'la page dit l’état réel de la transmission, avec le délai indicatif')
  const { data: dem } = await db.from('autocar_demandes').select('*').eq('client_email', EMAIL).single()
  cree.demande = dem.id
  verifier(dem.departement_depart === '60' && dem.estimation_ttc_centimes > 0, `demande en base : départ dans l'Oise, estimation ${dem.estimation_ttc_centimes / 100} €`)
  /* On sait désormais À QUI on parle : la personne et sa structure, séparément. Vérifié
     ici et non dans un contrôle à part, parce que c'est le chemin RÉEL du formulaire à la
     base qui compte — l'oubli du 2026-12-05 sur l'heure de fin l'a rappelé. */
  verifier(dem.client_nom === 'Martin Dupont' && dem.client_structure === "Club d'essai", `la personne et sa structure sont enregistrées séparément (${dem.client_nom} — ${dem.client_structure})`)

  console.log('\n— L\'exploitant sollicite A par e-mail (simulé en base), A répond par son lien')
  const ta = await db.from('autocar_transporteurs').insert({ siren: A.siren, raison_sociale: A.nom, email: 'a@exemple.invalid', origine: 'invitation', departements: ['60'], au_registre: true, copies_lc: 28, numero_registre: 'ESSAI', registre_lu_le: new Date().toISOString().slice(0, 10) }).select('id').single()
  cree.transporteurs.push(ta.data.id)
  const ja = jeton()
  await db.from('autocar_sollicitations').insert({ demande_id: dem.id, transporteur_id: ta.data.id, canal: 'email', jeton_hash: ja.h })
  await page.goto(`${BASE}/autocar/repondre/${ja.j}`, { waitUntil: 'networkidle0', timeout: 120000 })
  const t2 = await texte(page)
  verifier(t2.includes('20 % du prix TTC') && !t2.includes(EMAIL) && !t2.includes('06 00 00 00 00'), 'A voit la demande et la commission, PAS les coordonnées du client')
  /* Lot 1 (2026-12-02) : le champ « prix » n'existe plus. L'autocariste répartit son
     prix sur les lignes imposées, et le prix EST leur somme, recalculée par le serveur.
     1 000 + 150 + 60 + 80 = 1 290 €. */
  for (const [poste, montant] of [['transport', '1 000'], ['peages', '150'], ['stationnements', '60'], ['frais_conducteurs', '80'], ['autres', '0']]) {
    await valeur(page, `input[name=detail_${poste}]`, montant)
  }
  verifier((await texte(page)).includes('1 290,00'), 'le total de l’offre se recalcule en direct pendant la saisie : 1 290,00 €')
  /* Les équipements du car proposé (lot 1), que le client verra avant de choisir. */
  for (const eq of ['toilettes', 'climatisation', 'prises']) await page.click(`input[name=equipement][value=${eq}]`)
  await valeur(page, 'input[name=validite]', demain)
  await page.type('textarea[name=message]', 'Car de 2023, conducteur expérimenté.')
  await page.type('textarea[name=inclus]', 'Conducteur, carburant, péages et parking compris. Heures en plus : 80 € l’heure.')
  await page.type('textarea[name=paiement]', '30 % à la commande, solde 8 jours avant le départ, par virement.')
  await clic(page, 'Envoyer mon offre')
  await page.waitForFunction(() => document.querySelector('.ac-erreurs'), { timeout: 15000 }).catch(() => {})
  verifier((await texte(page)).includes('conditions des autocaristes doivent'), 'A n\'a pas coché les conditions : offre refusée')
  await page.click('input[name=cgu]'); await clic(page, 'Envoyer mon offre')
  await page.waitForFunction(() => document.body.innerText.includes('Votre offre est enregistrée'), { timeout: 30000 })
  verifier(true, 'offre de A enregistrée')
  await page.screenshot({ path: `${DOSSIER}/7-reponse-autocariste.png`, fullPage: true })

  console.log('\n— B donne son prix par téléphone : saisi pour lui, invisible tant qu\'il ne l\'a pas confirmé')
  const tb = await db.from('autocar_transporteurs').insert({ siren: B.siren, raison_sociale: B.nom, email: 'b@exemple.invalid', origine: 'invitation', departements: ['60'], au_registre: true, copies_lc: 16, numero_registre: 'ESSAI', registre_lu_le: new Date().toISOString().slice(0, 10) }).select('id').single()
  cree.transporteurs.push(tb.data.id)
  const jb = jeton()
  await db.from('autocar_offres').insert({ demande_id: dem.id, transporteur_id: tb.data.id, prix_ttc_centimes: 125000, valable_jusqu_au: demain, origine: 'saisie_exploitant', jeton_confirmation_hash: jb.h, inclus: 'Car 57 places, conducteur, péages compris', paiement: 'Solde à la commande par virement' })
  await page.goto(`${BASE}/autocar/offres/${dem.jeton_acces}`, { waitUntil: 'networkidle0' })
  let t3 = await texte(page)
  verifier(t3.includes(A.nom) && !t3.includes(B.nom), 'le client voit A, PAS le prix de B non confirmé')
  await page.goto(`${BASE}/autocar/confirmer/${jb.j}`, { waitUntil: 'networkidle0', timeout: 120000 })
  /* B corrige en répartissant : 1 100 + 100 + 40 = 1 240 €. La ligne « transport » est
     pré-remplie avec le prix noté au téléphone (1 250 €), faute de détail connu. */
  for (const [poste, montant] of [['transport', '1 100'], ['peages', '100'], ['stationnements', '40'], ['frais_conducteurs', '0'], ['autres', '0']]) {
    await valeur(page, `input[name=detail_${poste}]`, montant)
  }
  verifier((await texte(page)).includes('1 240,00'), 'B voit son nouveau total avant de confirmer : 1 240,00 €')
  const pre = await page.evaluate(() => [document.querySelector('textarea[name=inclus]')?.value, document.querySelector('textarea[name=paiement]')?.value])
  verifier(pre[0] === 'Car 57 places, conducteur, péages compris' && pre[1] === 'Solde à la commande par virement', 'B retrouve les conditions notées au téléphone, à confirmer ou corriger')
  await valeur(page, 'textarea[name=paiement]', '30 % à la commande, solde 15 jours avant, virement ou chèque.')
  await page.click('input[name=cgu]'); await clic(page, 'Je confirme mon prix')
  await page.waitForFunction(() => document.body.innerText.includes('Prix confirmé'), { timeout: 30000 })
  const { data: ob } = await db.from('autocar_offres').select('*').eq('transporteur_id', tb.data.id).single()
  verifier(ob.prix_ttc_centimes === 124000 && !!ob.confirmee_le, 'B a corrigé et confirmé LUI-MÊME son prix : 1 240 €')
  /* Le détail du prix et le taux figé : deux promesses du contrat, vérifiées sur une
     offre réelle et non plus seulement en théorie. */
  const somme = ['transport', 'peages', 'stationnements', 'frais_conducteurs', 'autres'].reduce((s, p) => s + (ob.detail_prix?.[p] ?? 0), 0)
  verifier(somme === ob.prix_ttc_centimes, `le prix EST la somme des lignes, recalculée par le serveur (détail ${somme / 100} € = prix ${ob.prix_ttc_centimes / 100} €)`)
  verifier(ob.detail_prix?.peages === 10000 && ob.detail_prix?.stationnements === 4000, 'chaque ligne est enregistrée telle que B l’a saisie (péages 100 €, stationnements 40 €)')
  verifier(Number(ob.taux) === 20, `le taux de commission est FIGÉ sur l’offre dès son dépôt (art. 8) : ${ob.taux} %`)
  verifier(ob.paiement === '30 % à la commande, solde 15 jours avant, virement ou chèque.' && ob.annulation === null, `B a corrigé ses modalités de paiement ; annulation laissée au contrat type (paiement=« ${ob.paiement} », annulation=${JSON.stringify(ob.annulation)})`)

  console.log('\n— Le client compare et choisit')
  await page.goto(`${BASE}/autocar/offres/${dem.jeton_acces}`, { waitUntil: 'networkidle0' })
  t3 = await texte(page)
  verifier(t3.indexOf(B.nom) > -1 && t3.indexOf(B.nom) < t3.indexOf(A.nom), 'deux offres, la moins chère (B, 1 240 €) en premier')
  verifier(t3.includes('Aucun autocariste ne paie pour être mieux classé'), 'critères de classement affichés')
  /* Lot 1 : le client voit le prix décomposé, et les équipements du car proposé. */
  verifier(t3.includes('Péages') && t3.includes('Stationnements'), 'le client voit le prix décomposé, ligne par ligne')
  verifier(t3.includes('Toilettes') && t3.includes('Climatisation'), 'le client voit les équipements du car proposé par A')
  /* Dans la carte de B : ses conditions sont rendues AVANT son bouton « Choisir cette offre ». */
  const carteB = await page.evaluate(nom => {
    const li = [...document.querySelectorAll('li')].find(x => x.querySelector('h3')?.textContent === nom)
    if (!li) return null
    const dl = li.querySelector('dl'), bouton = [...li.querySelectorAll('button')].find(b => /choisir cette offre/i.test(b.textContent))
    return { texte: (dl?.innerText ?? '').replace(/\s+/g, ' '), avant: !!dl && !!bouton && !!(dl.compareDocumentPosition(bouton) & Node.DOCUMENT_POSITION_FOLLOWING) }
  }, B.nom)
  verifier(!!carteB && carteB.avant && carteB.texte.includes('solde 15 jours avant') && carteB.texte.includes('contrat type') && carteB.texte.includes('100 % le jour du départ') && carteB.texte.includes('péages compris'), `avant de choisir, le client voit ce que comprend le prix, le paiement et l’annulation (barème du contrat type pour B) — ${carteB ? carteB.texte.slice(0, 200) : 'carte introuvable'}`)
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
  verifier(com.montant_centimes === 24800 && Number(com.taux) === 20 && com.moyen === 'virement', `commission : 20 % de 1 240 € = 248,00 €, par virement (obtenu ${com.montant_centimes / 100} €)`)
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
