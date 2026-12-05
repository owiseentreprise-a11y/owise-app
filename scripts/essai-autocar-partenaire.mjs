/**
 * essai-autocar-partenaire.mjs — ESSAI RÉEL de l'espace autocariste, dans un navigateur.
 *
 *   node scripts/essai-autocar-partenaire.mjs http://localhost:3151
 *
 * ÉCRIT EN BASE (tables autocar_* uniquement) un autocariste, une demande et une offre d'ESSAI,
 * puis EFFACE exactement ce qu'il a créé (identifiants relevés à la création), même en cas d'échec.
 * À lancer avec un serveur démarré SANS clé d'envoi d'e-mails (RESEND_API_KEY vide).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import puppeteer from '../../node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js'
import { createClient } from '@supabase/supabase-js'

for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const BASE = process.argv[2] ?? 'http://localhost:3151'
if (!/localhost|127\.0\.0\.1/.test(BASE)) { console.error('Essai réservé à un serveur local.'); process.exit(1) }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const DOSSIER = '../temporary screenshots/autocar'; mkdirSync(DOSSIER, { recursive: true })
const SIREN = '414125559' // Cars STEPA : réellement au registre, avec licence communautaire (lu le 2026-12-01)
const EMAIL = `essai-autocar-${Date.now()}@exemple.invalid`

let ok = 0, ko = 0
const verifier = (c, m) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }
const cree = { transporteur: null, demande: null, fichiers: [] }

const { data: avant } = await db.from('autocar_transporteurs').select('id').eq('siren', SIREN).maybeSingle()
if (avant) { console.error('Un autocariste avec ce SIREN existe déjà : essai annulé pour ne rien toucher.'); process.exit(1) }

const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  const erreursJs = []; page.on('pageerror', e => erreursJs.push(e.message))

  console.log('\n— Inscription')
  await page.goto(`${BASE}/autocar/partenaires`, { waitUntil: 'networkidle0', timeout: 120000 })
  await page.screenshot({ path: `${DOSSIER}/1-inscription.png`, fullPage: true })
  await page.click('button[type="submit"]')
  await page.waitForSelector('.ac-erreurs', { timeout: 30000 })
  const erreursVides = await page.$eval('.ac-erreurs', e => e.textContent)
  verifier(erreursVides.includes('SIREN') && erreursVides.includes('conditions'), 'formulaire vide : les erreurs sont dites en clair (SIREN, conditions…)')
  await page.type('input[name=siren]', '414 125 559')
  await page.type('input[name=raison_sociale]', 'ESSAI AUTOMATIQUE')
  await page.type('input[name=email]', EMAIL)
  await page.type('input[name=telephone]', '03 44 00 00 00')
  await page.$eval('input[name=places_max]', e => { e.value = '' }); await page.type('input[name=places_max]', '57')
  await page.$eval('input[name=nb_vehicules]', e => { e.value = '' }); await page.type('input[name=nb_vehicules]', '3')
  await page.type('input[name=departements]', '60, 95')
  await page.type('input[name=adresse_siege]', '12 rue des Tilleuls, 60000 Beauvais')
  /* Volontairement en minuscules et espacé : il doit être normalisé à l'enregistrement. */
  await page.type('input[name=tva_intracom]', 'fr 123 456 789 01')
  await page.click('input[name=cgu]')
  await page.click('button[type="submit"]')
  await page.waitForFunction(() => document.querySelector('.ac-ok') || document.querySelector('.ac-erreurs')?.textContent.includes('autocar') || document.querySelector('.ac-erreurs')?.textContent.includes('invalide'), { timeout: 120000 })
  const refus = await page.$eval('.ac-erreurs', e => e.textContent).catch(() => null)
  if (refus) throw new Error('inscription refusée : ' + refus)
  verifier(true, 'inscription acceptée, message de confirmation affiché')

  const { data: t } = await db.from('autocar_transporteurs').select('*').eq('siren', SIREN).single()
  cree.transporteur = t.id
  verifier(t.statut === 'en_attente', 'nouvel autocariste : en attente de validation')
  verifier(t.au_registre && t.copies_lc > 0 && t.numero_registre, `registre lu à l'inscription : licence ${t.numero_registre}, ${t.copies_lc} copies`)
  verifier(t.departements.join() === '60,95' && t.places_max === 57 && t.nb_vehicules === 3, 'départements, places et nombre de cars enregistrés')
  verifier(!!t.jeton_hash && t.jeton_hash.length === 64, 'seule une empreinte du lien privé est stockée')
  /* Données de plateforme promises à l'article 11 des conditions autocaristes comme
     recueillies À L'INSCRIPTION (DAC7, 1649 ter A et s. CGI ; facture, L441-9 C. com.). */
  verifier(t.adresse_siege === '12 rue des Tilleuls, 60000 Beauvais', `adresse du siège recueillie dès l'inscription (${t.adresse_siege})`)
  verifier(t.tva_intracom === 'FR12345678901', `numéro de TVA normalisé à l'enregistrement : « fr 123 456 789 01 » devient « ${t.tva_intracom} »`)

  /* Le jeton n'est envoyé que par e-mail (désactivé ici) : on en pose un connu sur la ligne d'essai. */
  const jeton = randomBytes(32).toString('base64url')
  await db.from('autocar_transporteurs').update({ jeton_hash: createHash('sha256').update(jeton).digest('hex') }).eq('id', t.id)

  console.log('\n— Espace autocariste')
  await page.goto(`${BASE}/autocar/partenaire/${'x'.repeat(43)}`, { waitUntil: 'networkidle0' })
  verifier((await page.content()).includes('Lien invalide'), 'un faux lien n\'ouvre aucun espace')
  await page.goto(`${BASE}/autocar/partenaire/${jeton}`, { waitUntil: 'networkidle0', timeout: 120000 })
  const txt = await page.evaluate(() => document.body.innerText)
  verifier(txt.includes('ESSAI AUTOMATIQUE') && txt.includes('Avant de recevoir des demandes'), 'l\'espace s\'ouvre et dit ce qui manque')
  verifier(txt.includes('Licence communautaire vérifiée au registre'), 'la licence vérifiée est affichée comme faite')
  const robots = await (await fetch(`${BASE}/autocar/partenaire/${jeton}`)).headers.get('x-robots-tag')
  verifier(robots?.includes('noindex'), `page privée marquée noindex (${robots})`)
  await page.screenshot({ path: `${DOSSIER}/2-espace-a-completer.png`, fullPage: true })

  /* Dépôt d'une pièce. */
  const pdf = '../temporary screenshots/autocar/essai.pdf'
  writeFileSync(pdf, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
  await page.select('select[name=type]', 'assurance_rc')
  const champ = await page.$('input[name=fichier]'); await champ.uploadFile(pdf)
  await page.click('form button.ac-btn-ligne')
  await page.waitForFunction(() => document.body.innerText.includes('fin de validité'), { timeout: 30000 })
  verifier(true, 'attestation d\'assurance sans date de fin : refusée, la date est exigée')
  await page.evaluate(() => { const d = document.querySelector('input[name=expire_le]'); const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(d, '2027-12-31'); d.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.click('form button.ac-btn-ligne')
  await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('en vérification'), { timeout: 30000 })
  const { data: docs } = await db.from('autocar_transporteur_documents').select('*').eq('transporteur_id', t.id)
  cree.fichiers = docs.map(d => d.fichier)
  verifier(docs.length === 1 && !docs[0].valide && docs[0].expire_le === '2027-12-31', 'pièce déposée, NON valide tant qu\'Owise ne l\'a pas vérifiée')

  /* Carte : seulement si le réglage la rend obligatoire. Sinon, les conditions (art. 9) ne
     prévoient que le virement, et l'espace ne doit PAS proposer d'enregistrer une carte. */
  const { data: plat } = await db.from('autocar_plateforme').select('carte_obligatoire').single()
  const boutonCarte = await page.evaluate(() => [...document.querySelectorAll('button')].some(b => b.textContent.includes('Enregistrer une carte')))
  if (plat.carte_obligatoire) {
    await Promise.all([page.waitForNavigation({ timeout: 60000 }), page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer une carte')).click())])
    verifier(page.url().startsWith('https://checkout.stripe.com/'), `enregistrement de la carte : page sécurisée de Stripe ouverte`)
  } else {
    verifier(!boutonCarte, 'carte non prévue aux conditions : l’espace ne propose pas d’en enregistrer une')
  }

  console.log('\n— Une fois tout vérifié (simulé ici : pièces validées, compte validé, carte présente)')
  const types = ['registre', 'licence', 'assurance_rc', 'urssaf', 'kbis']
  const { data: ajoutes } = await db.from('autocar_transporteur_documents').insert(types.filter(x => x !== 'assurance_rc').map(type => ({ transporteur_id: t.id, type, valide: true, expire_le: '2027-12-31', verifie_le: new Date().toISOString() }))).select('id')
  await db.from('autocar_transporteur_documents').update({ valide: true, verifie_le: new Date().toISOString() }).eq('transporteur_id', t.id)
  await db.from('autocar_transporteurs').update({ statut: 'verifie', moyen_paiement_ok: true }).eq('id', t.id)
  verifier(ajoutes.length === 4, 'pièces d\'essai ajoutées')
  const { data: dem, error: ed } = await db.from('autocar_demandes').insert({
    reference: `ESSAI-${Date.now()}`, jeton_acces: randomBytes(24).toString('base64url'), type_prestation: 'aller_retour', departement_depart: '60',
    passagers: 50, jour_depart: '2027-03-10', jour_retour: '2027-03-12', programme: { depart: 'Creil', arrivee: 'Mont-Saint-Michel', resume: 'Sortie de club, 2 jours' },
    estimation_ttc_centimes: 380000, client_type: 'association', client_nom: 'Club d\'essai', client_email: 'club@exemple.invalid', client_telephone: '0600000000',
  }).select('*').single()
  if (ed) throw new Error(ed.message)
  cree.demande = dem.id

  await page.goto(`${BASE}/autocar/partenaire/${jeton}`, { waitUntil: 'networkidle0' })
  const txt2 = await page.evaluate(() => document.body.innerText)
  verifier(txt2.includes('Demandes à chiffrer') && txt2.includes(dem.reference), 'la demande de l\'Oise apparaît')
  verifier(!txt2.includes('club@exemple.invalid') && !txt2.includes('0600000000'), 'les coordonnées du client sont CACHÉES avant l\'acceptation')
  verifier(txt2.includes('20 % du prix TTC'), 'la commission de 20 % est annoncée sur la demande')
  await page.screenshot({ path: `${DOSSIER}/3-demande-a-chiffrer.png`, fullPage: true })

  /* Lot 1 (2026-12-02) : le champ « prix » n'existe plus. L'autocariste répartit son prix
     sur les lignes imposées, et le prix EST leur somme, recalculée par le serveur :
     1 500 + 200 + 70 + 80 = 1 850 €. */
  for (const [poste, montant] of [['transport', '1 500'], ['peages', '200'], ['stationnements', '70'], ['frais_conducteurs', '80'], ['autres', '0']]) {
    await page.$eval(`input[name=detail_${poste}]`, (e, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })) }, montant)
  }
  verifier((await page.evaluate(() => document.body.innerText.replace(/[\u00a0\u202f]/g, ' '))).includes('1 850,00'), 'le total de l’offre se recalcule en direct pendant la saisie : 1 850,00 €')
  /* Les équipements du car proposé (lot 1). */
  for (const eq of ['toilettes', 'wifi']) await page.click(`input[name=equipement][value=${eq}]`)
  await page.evaluate(() => { const d = document.querySelector('input[name=validite]'); const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(d, '2026-12-20'); d.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.type('textarea[name=message]', 'Appelez au 06 12 34 56 78')
  await page.type('textarea[name=inclus]', 'Deux conducteurs, péages, parkings et hôtel des conducteurs compris.')
  await page.type('textarea[name=paiement]', '30 % à la commande, solde 8 jours avant le départ, par virement.')
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('Envoyer mon offre')).click())
  await page.waitForFunction(() => document.body.innerText.includes('Pas d\'adresse e-mail, de site ni de téléphone'), { timeout: 30000 })
  verifier(true, 'téléphone glissé dans le message : offre refusée (contournement)')
  await page.evaluate(() => { const t = document.querySelector('textarea[name=message]'); const s = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; s.call(t, 'Car de 2024, 2 conducteurs, péages compris.'); t.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('Envoyer mon offre')).click())
  /* L'ancienne attente cherchait « 1 850,00 € » dans la page. Depuis le lot 1, le
     FORMULAIRE affiche lui-même ce total en direct : l'attente se validait donc sur la
     saisie, pas sur l'enregistrement. On attend désormais un vrai signal — le formulaire
     disparaît au succès (router.refresh) — et en cas d'échec on DIT l'erreur. */
  await page.waitForFunction(() => !document.querySelector('input[name=detail_transport]') || document.querySelector('.ac-erreurs'), { timeout: 30000 }).catch(() => {})
  const refusOffre = await page.$eval('.ac-erreurs', e => e.textContent).catch(() => null)
  if (refusOffre) throw new Error('offre refusée au second envoi : ' + refusOffre)
  const { data: offres } = await db.from('autocar_offres').select('*').eq('demande_id', dem.id)
  verifier(offres.length === 1 && offres[0].prix_ttc_centimes === 185000 && offres[0].etat === 'envoyee', 'offre enregistrée : 1 850,00 € TTC, envoyée')
  /* Deux promesses du contrat, vérifiées sur une offre réelle déposée depuis l'espace. */
  const somme = ['transport', 'peages', 'stationnements', 'frais_conducteurs', 'autres'].reduce((s, p) => s + (offres[0].detail_prix?.[p] ?? 0), 0)
  verifier(somme === 185000, `le prix EST la somme des lignes, recalculée par le serveur (${somme / 100} €)`)
  verifier(Number(offres[0].taux) === 20, `le taux est FIGÉ sur l'offre dès son dépôt (art. 8) : ${offres[0].taux} %`)
  verifier((offres[0].equipements ?? []).includes('toilettes') && (offres[0].equipements ?? []).includes('wifi'), `les équipements du car sont enregistrés (${(offres[0].equipements ?? []).join(', ')})`)
  await page.screenshot({ path: `${DOSSIER}/4-offre-envoyee.png`, fullPage: true })

  await page.setViewport({ width: 390, height: 844, isMobile: true })
  await page.reload({ waitUntil: 'networkidle0' })
  const large = await page.evaluate(() => document.documentElement.scrollWidth)
  verifier(large <= 390, `téléphone : pas de défilement horizontal (${large} px)`)
  await page.screenshot({ path: `${DOSSIER}/5-telephone.png`, fullPage: true })
  verifier(erreursJs.length === 0, `aucune erreur JavaScript (${erreursJs.join(' | ')})`)
} catch (e) {
  ko++; console.log('\x1b[31m✗\x1b[0m essai interrompu :', e.message)
} finally {
  await browser.close()
  /* Ménage : uniquement ce que l'essai a créé. */
  if (cree.demande) { await db.from('autocar_offres').delete().eq('demande_id', cree.demande); await db.from('autocar_demandes').delete().eq('id', cree.demande) }
  if (cree.transporteur) {
    const { data: f } = await db.from('autocar_transporteur_documents').select('fichier').eq('transporteur_id', cree.transporteur)
    const fichiers = (f ?? []).map(x => x.fichier).filter(Boolean)
    if (fichiers.length) await db.storage.from('autocar-documents').remove(fichiers)
    await db.from('autocar_transporteur_documents').delete().eq('transporteur_id', cree.transporteur)
    await db.from('autocar_transporteurs').delete().eq('id', cree.transporteur)
  }
  const { count } = await db.from('autocar_transporteurs').select('id', { count: 'exact', head: true }).eq('siren', SIREN)
  console.log(`Ménage : ${count === 0 ? 'fait, rien ne reste' : 'INCOMPLET'}`)
  console.log(`\n${ok} contrôles au vert, ${ko} au rouge`)
  process.exit(ko ? 1 : 0)
}
