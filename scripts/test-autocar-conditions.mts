/**
 * Les conditions de la plateforme autocar disent-elles ce que fait VRAIMENT la plateforme ?
 *
 * Une condition qui annonce 15 % quand la base en applique 13, ou 24 h quand le
 * site promet 48, est une pratique commerciale trompeuse (L.121-2 C. conso) et,
 * pour les autocaristes, une clause inopposable. Ce contrôle lit les RÉGLAGES EN
 * BASE et vérifie que chaque chiffre écrit dans textes.ts leur correspond, que la
 * version acceptée par les formulaires est celle publiée, et que les deux pages
 * et la facture parlent le même langage (taux de pénalités).
 *
 * Usage : npx tsx scripts/test-autocar-conditions.mts   (lit la base, n'écrit rien)
 */
import { readFileSync, existsSync } from 'node:fs'
import { CONDITIONS_CLIENTS, CONDITIONS_AUTOCARISTES, VERSION_AUTOCARISTES, VERSION_CLIENTS, type TexteContractuel } from '../src/app/autocar/conditions/textes'

let ok = 0
const echecs: string[] = []
const verifier = (c: boolean, m: string) => { if (c) ok++; else echecs.push(m) }

for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const { createClient } = await import('@supabase/supabase-js')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const { lirePlateforme } = await import('../src/modules/autocar/adaptateurs/supabase')
const r = await lirePlateforme(db as never)

const texte = (t: TexteContractuel) => t.articles.flatMap(a => [a.titre, ...a.blocs.flatMap(b => typeof b === 'string' ? [b] : 'liste' in b ? b.liste : [b.encadre])]).join('\n')
const article = (t: TexteContractuel, n: number) => { const a = t.articles.find(x => x.titre.startsWith(`${n}.`)); return a ? texte({ ...t, articles: [a] }) : '' }
const C = texte(CONDITIONS_CLIENTS)
const A = texte(CONDITIONS_AUTOCARISTES)
const nombre = (n: number) => String(n).replace('.', ',')
const EN_LETTRES: Record<number, string> = { 3: 'trois', 12: 'douze' }

/* La version publiée est celle qu'on fait accepter. */
verifier(r.cgu_transporteur_version === VERSION_AUTOCARISTES, `version autocaristes en base (${r.cgu_transporteur_version}) = version publiée (${VERSION_AUTOCARISTES})`)
verifier(CONDITIONS_CLIENTS.version === VERSION_CLIENTS && CONDITIONS_AUTOCARISTES.version === VERSION_AUTOCARISTES, 'chaque texte porte sa version')
verifier(readFileSync('src/app/autocar/actions.ts', 'utf8').includes('cgu_version: VERSION_CLIENTS'), 'la demande enregistre la version des conditions clients acceptée')

/* Les chiffres. */
verifier(article(CONDITIONS_AUTOCARISTES, 8).includes(`${nombre(r.commission_taux_defaut)} %`), `commission : ${r.commission_taux_defaut} % écrit à l'article 8 des autocaristes`)
verifier(!/\b(1[0-9]|20) %/.test(article(CONDITIONS_AUTOCARISTES, 8).replace(`${nombre(r.commission_taux_defaut)} %`, '')), 'aucun autre taux de commission dans l’article 8')
for (const [nom, t] of [['clients', C], ['autocaristes', A]] as const) {
  verifier(t.includes(`${r.delai_reponse_heures} heures`), `${nom} : délai de réponse ${r.delai_reponse_heures} h`)
  verifier(t.includes(`${r.delai_reponse_circuit_heures} heures`), `${nom} : délai circuit / plusieurs jours ${r.delai_reponse_circuit_heures} h`)
}
verifier(article(CONDITIONS_AUTOCARISTES, 9).includes(`délai de ${r.confirmation_tacite_jours} jours après la date de retour`), `constat tacite : ${r.confirmation_tacite_jours} jours`)
verifier(article(CONDITIONS_AUTOCARISTES, 9).includes(`délai de ${r.commission_delai_paiement_jours} jours`), `paiement de la commission : ${r.commission_delai_paiement_jours} jours`)
verifier(article(CONDITIONS_AUTOCARISTES, 12).includes(`à partir de ${EN_LETTRES[r.exclusion_avis_min] ?? r.exclusion_avis_min} avis, sa note moyenne est inférieure à ${nombre(r.exclusion_note_min)} sur 5`), `exclusion : sous ${r.exclusion_note_min}/5 à partir de ${r.exclusion_avis_min} avis`)
for (const [nom, t] of [['clients', C], ['autocaristes', A]] as const) verifier(t.includes(`au plus ${r.offres_max} offres`), `${nom} : au plus ${r.offres_max} offres par demande`)
verifier(C.includes(`ne transmet aucune demande lorsque sa dernière lecture date de plus de ${({ 7: 'sept' } as Record<number, string>)[r.registre_age_max_jours] ?? r.registre_age_max_jours} jours`), `registre : ${r.registre_age_max_jours} jours au plus`)
verifier(!/signer (son|votre) contrat/.test(readFileSync('src/lib/email.ts', 'utf8') + readFileSync('src/app/autocar/offres/[jeton]/page.tsx', 'utf8')), 'aucun écran ni e-mail n’annonce un contrat « à signer » après le clic (conditions clients, art. 7)')
verifier(readFileSync('src/app/autocar/actions.ts', 'utf8').includes('envoyerOffreNonRetenue'), 'les autocaristes non retenus sont prévenus (conditions clients, art. 7)')
verifier(r.carte_obligatoire || readFileSync('src/app/autocar/partenaire/[jeton]/page.tsx', 'utf8').includes('{r.carte_obligatoire && <section'), 'carte non prévue au contrat : l’espace autocariste ne la propose pas')
verifier(CONDITIONS_AUTOCARISTES.articles.some(a => a.blocs.some(b => typeof b === 'object' && 'encadre' in b && b.encadre.startsWith('CLAUSE ATTRIBUTIVE'))), 'clause de compétence encadrée (art. 48 CPC)')
verifier(CONDITIONS_CLIENTS.articles.some(a => a.titre.startsWith('11.') && texte({ ...CONDITIONS_CLIENTS, articles: [a] }).includes(`${EN_LETTRES[r.exclusion_avis_min] ?? r.exclusion_avis_min} avis`)), 'clients : même seuil d’avis')
verifier(article(CONDITIONS_AUTOCARISTES, 10).includes(`${EN_LETTRES[r.anti_contournement_mois] ?? r.anti_contournement_mois} mois`), `clients présentés : ${r.anti_contournement_mois} mois`)

/* Ce que le texte promet que la plateforme fait. */
verifier(r.pieces_avant_signature.includes('assurance_rc') && C.includes('attestation d’assurance de responsabilité civile valable jusqu’au jour du retour'), 'assurance vérifiée avant acceptation : réglage ET texte client')
verifier(A.includes('attestation d’assurance de responsabilité civile valable jusqu’au jour du retour'), 'assurance avant acceptation : texte autocaristes')
verifier(!r.carte_obligatoire || A.includes('carte'), 'si la carte devient obligatoire, les conditions doivent le dire')
verifier(r.carte_obligatoire || !/carte bancaire|prélèvement/i.test(A), 'carte non obligatoire : les conditions n’annoncent ni carte ni prélèvement')
verifier(C.includes('prix toutes taxes comprises croissant') && C.includes('note moyenne') && C.includes('ordre d’arrivée'), 'clients : les trois critères de classement, dans l’ordre du logiciel')
{
  /* Ce que les conditions promettent de montrer AVANT le bouton est bien rendu, AVANT le bouton. */
  const page = readFileSync('src/app/autocar/offres/[jeton]/page.tsx', 'utf8')
  const bouton = page.indexOf('<AccepterOffre')
  for (const [champ, mot] of [['o.inclus', 'ce qu’il comprend'], ['o.paiement', 'modalités et moyens de paiement'], ['o.annulation || ANNULATION_CONTRAT_TYPE', 'conditions d’annulation']] as const) {
    verifier(article(CONDITIONS_CLIENTS, 7).includes(mot) && page.indexOf(champ) > 0 && page.indexOf(champ) < bouton, `récapitulatif avant le bouton : ${mot}`)
  }
  const mail = readFileSync('src/lib/email.ts', 'utf8')
  verifier(/envoyerOffreAccepteeClient[\s\S]{0,2500}row\('Paiement'[\s\S]{0,200}row\('Annulation'/.test(mail), 'l’e-mail de confirmation au client reprend paiement et annulation')
  const champs = readFileSync('src/app/autocar/ChampsOffre.tsx', 'utf8')
  for (const f of ['src/app/autocar/partenaire/[jeton]/Interactions.tsx', 'src/app/autocar/repondre/[jeton]/FormulaireReponse.tsx', 'src/app/autocar/confirmer/[jeton]/FormulaireConfirmation.tsx', 'src/app/admin/autocar/Pilotage.tsx']) {
    verifier(readFileSync(f, 'utf8').includes('<ChampsOffre') && readFileSync(f, 'utf8').includes('lireConditionsOffre(fd)'), `les conditions de l’offre se saisissent dans ${f.split('/').slice(-2).join('/')}`)
  }
  verifier(champs.includes('name="inclus" required') && champs.includes('name="paiement" required') && champs.includes('required={horsFrance}'), 'champs obligatoires : comprend, paiement ; annulation hors de France')
}
verifier(A.includes('prix toutes taxes comprises croissant') && A.includes('note moyenne') && A.includes('ordre d’arrivée'), 'autocaristes : les mêmes critères')
verifier(C.includes('Accepter l’offre de [nom de l’autocariste] — commande avec obligation de paiement'), 'clients : le libellé du bouton est cité')
const bouton = readFileSync('src/app/autocar/offres/[jeton]/AccepterOffre.tsx', 'utf8')
verifier(bouton.includes('commande avec obligation de paiement'), 'le bouton réel porte bien « commande avec obligation de paiement »')

/* Durées de conservation : ce que le texte promet est ce que le cron applique. */
{
  const { CONSERVATION_SANS_SUITE_ANS, CONSERVATION_ABOUTIE_ANS, CONSERVATION_AUTOCARISTE_ANS } = await import('../src/modules/autocar/conservation')
  const ANS: Record<number, string> = { 3: 'trois ans', 5: 'cinq ans' }
  verifier(article(CONDITIONS_CLIENTS, 12).includes(`Les demandes restées sans suite sont conservées ${ANS[CONSERVATION_SANS_SUITE_ANS]}`), `clients : sans suite ${CONSERVATION_SANS_SUITE_ANS} ans`)
  verifier(article(CONDITIONS_CLIENTS, 12).includes(`sont conservés ${ANS[CONSERVATION_ABOUTIE_ANS]} après le voyage`), `clients : aboutie ${CONSERVATION_ABOUTIE_ANS} ans`)
  verifier(article(CONDITIONS_AUTOCARISTES, 11).includes(`pendant la participation, puis ${ANS[CONSERVATION_AUTOCARISTE_ANS]}`), `autocaristes : ${CONSERVATION_AUTOCARISTE_ANS} ans`)
  verifier(readFileSync('src/app/api/cron/autocar-relances/route.ts', 'utf8').includes('appliquerConservation(jour)'), 'le cron quotidien applique les durées')
}

/* Pénalités de retard : un seul taux, partout. */
const BCE = /Banque centrale européenne|BCE/
verifier(BCE.test(article(CONDITIONS_AUTOCARISTES, 9)) && article(CONDITIONS_AUTOCARISTES, 9).includes('10 points'), 'conditions : taux BCE + 10 points')
const doc = readFileSync('src/lib/facture-document.ts', 'utf8')
verifier(doc.includes('majoré de 10 points') && !doc.includes("pénalités au taux légal en vigueur"), 'facture : même taux, plus de « taux légal »')

/* Identité publique : Owise, SIRET, commune, e-mail, téléphone — jamais de rue (CLAUDE.md). */
for (const [nom, t] of [['clients', CONDITIONS_CLIENTS], ['autocaristes', CONDITIONS_AUTOCARISTES]] as const) {
  const tout = (texte(t) + t.chapeau).replace(/ /g, ' ')
  verifier(tout.includes('477 534 135 00041') && tout.includes('Saint-Maximin (60740)'), `${nom} : SIRET et commune présents`)
  verifier(!/\b(rue|avenue|chemin|impasse|allée|boulevard)\b/i.test(tout), `${nom} : aucune adresse de rue`)
}

/* Les pages existent, et les formulaires y renvoient. */
verifier(existsSync('src/app/autocar/conditions/page.tsx') && existsSync('src/app/autocar/conditions-autocaristes/page.tsx'), 'les deux pages existent')
verifier(readFileSync('src/app/autocar/FormulaireDemande.tsx', 'utf8').includes('/autocar/conditions'), 'le formulaire client renvoie aux conditions clients')
verifier(readFileSync('src/app/autocar/partenaires/FormulaireInscription.tsx', 'utf8').includes('/autocar/conditions-autocaristes'), 'l’inscription renvoie aux conditions autocaristes')

console.log(`${ok} contrôles au vert${echecs.length ? `, ${echecs.length} ÉCHEC(S)` : ''}`)
for (const e of echecs) console.log('  ✗ ' + e)
process.exit(echecs.length ? 1 : 0)
