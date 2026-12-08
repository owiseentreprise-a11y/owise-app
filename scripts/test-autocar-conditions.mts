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
  /* AJOUT DU 2026-12-08. Les deux vérifications ci-dessus regardent si le texte
     CONTIENT le bon délai — pas s'il n'en contient AUCUN autre. Avec un seul
     délai (48 h pour tout), elles passaient au vert même avec un « 24 heures »
     oublié à côté. On isole donc la PHRASE du délai de réponse et on y refuse
     toute durée qui n'est pas un réglage. Les autres « N heures » des
     conditions (par exemple « informe Owise sous 48 heures » d'un retrait de
     licence) ne sont pas dans cette phrase et ne sont pas concernées. */
  const phrases = t.split(/(?<=.)s/).filter(p => /délai indicatif/.test(p))
  verifier(phrases.length > 0, `${nom} : la phrase du délai de réponse existe`)
  const permis = new Set([r.delai_reponse_heures, r.delai_reponse_circuit_heures])
  const intrus = phrases.flatMap(p => [...p.matchAll(/(d+) heures/g)].map(m => Number(m[1]))).filter(h => !permis.has(h))
  verifier(intrus.length === 0, `${nom} : aucune autre durée dans la phrase du délai${intrus.length ? ` (trouvé : ${intrus.join(', ')} h)` : ''}`)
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
  verifier(champs.includes('name="inclus" required') && champs.includes('name="paiement" required') && champs.includes('required={annulationRequise}'), 'champs obligatoires : comprend, paiement ; annulation quand le contrat type ne peut pas s’appliquer')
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

/* ───── LES PROMESSES DE COMPORTEMENT ─────────────────────────────────────────
   Ajouté le 2026-12-04, après la relecture juridique.

   Tous les contrôles ci-dessus vérifient des CHIFFRES et des LIBELLÉS. Aucun ne
   vérifiait un ACTE. La réécriture des conditions du 2026-12-03 a donc pu écrire
   sept engagements précis que le logiciel ne savait pas accomplir, sans qu'un seul
   contrôle s'en plaigne.

   Une protection écrite qu'on ne peut pas tenir est PIRE que pas de protection :
   sans la clause il n'y a qu'une lacune ; avec la clause il y a une promesse non
   tenue (L.121-2 C. conso) et une clause dont le professionnel se réserve en fait
   l'inexécution (L.442-1 I 2° C. com.).

   Règle de lecture : un contrôle échoue SI le texte promet l'acte ET que le logiciel
   ne sait pas l'accomplir. Deux réparations possibles, au choix — faire faire l'acte
   au logiciel, ou retirer la promesse du texte. Jamais garder les deux. */
{
  const relances = readFileSync('src/modules/autocar/relances-plateforme.ts', 'utf8')
  const pilotage = readFileSync('src/app/admin/autocar/actions.ts', 'utf8')
  const regles = readFileSync('src/modules/autocar/plateforme.ts', 'utf8')
  const conservation = readFileSync('src/modules/autocar/conservation.ts', 'utf8')
  const inscription = readFileSync('src/app/autocar/partenaires/FormulaireInscription.tsx', 'utf8')

  /** Échoue seulement si le texte le promet et que le logiciel ne le fait pas. */
  const promesse = (promis: boolean, tenue: boolean, quoi: string) =>
    verifier(!promis || tenue, 'promesse tenue — ' + quoi)

  /* 1. La seconde relance, avant que le silence rende la commission due (autocaristes, art. 9). */
  const clesVoyage = new Set([...relances.matchAll(/voy:\$\{[^}]+\}:([a-z-]+)/g)].map(m => m[1]))
  promesse(A.includes('cinquième jour'), clesVoyage.size >= 3,
    'la relance de l’autocariste au cinquième jour existe (une seule part aujourd’hui, le lendemain du retour)')

  /* 2. La commission sur le prix réellement conservé, non sur 100 % de l’offre (art. 8). */
  promesse(A.includes('qu’il conserve'), /update\(\{[^}]*assiette_ttc_centimes/.test(pilotage),
    'le poste de pilotage peut corriger l’assiette de la commission')

  /* 3. L’annulation d’une facture de commission (art. 9). */
  promesse(A.includes('son annulation'), /annulee/.test(pilotage),
    'une facture de commission peut être annulée')

  /* 4. Le taux figé au dépôt de l’offre, pas recalculé à l’acceptation (art. 8). */
  const AVEC_TAUX = /from\('autocar_offres'\)\.insert\(\{[^}]*\btaux\b/
  const naissances = ['src/app/admin/autocar/actions.ts', 'src/app/autocar/partenaire/actions.ts', 'src/app/autocar/repondre/actions.ts']
  promesse(A.includes('ne change plus ensuite'), naissances.every(p => AVEC_TAUX.test(readFileSync(p, 'utf8'))),
    'le taux est enregistré sur l’offre dès son dépôt, aux trois endroits où une offre naît')
  /* « déposée OU CONFIRMÉE » : un prix pris au téléphone ne reçoit son taux qu'à la
     confirmation. Oubli du 2026-12-04 matin, trouvé par l'essai réel du soir. */
  promesse(A.includes('déposée ou confirmée'), /confirmerPrixAction[\s\S]{0,1800}update\(\{ \.\.\.conf, taux/.test(readFileSync('src/app/autocar/repondre/actions.ts', 'utf8')),
    'le taux est aussi figé à la CONFIRMATION d’un prix pris au téléphone')

  /* 5. Les avis effacés au bout de trois ans (clients, art. 11). */
  promesse(C.includes('conservés trois ans'), conservation.includes('CONSERVATION_AVIS_ANS'),
    'le module de conservation efface les avis')

  /* 6. Les données fiscales de plateforme recueillies à l’inscription (DAC7 ; autocaristes, art. 11). */
  promesse(A.includes('TVA intracommunautaire'), /tva_intra/.test(inscription) && /tva_intra/.test(regles),
    'l’inscription demande le numéro de TVA intracommunautaire')

  /* 7. Le préavis de 15 jours avant qu’une version s’applique (art. 15 ; P2B art. 3 § 2). */
  promesse(A.includes('15 jours avant'), /version_en_vigueur_le/.test(regles),
    'une version des conditions porte sa date d’entrée en vigueur (elle s’applique à la seconde aujourd’hui)')
}

/* ───── LES SIX DÉFAUTS CORRIGÉS LE 2026-12-04 ────────────────────────────────
   Chacun de ces contrôles échouait avant sa correction. Ils sont là pour qu'aucun
   ne revienne en silence. */
{
  const gabarit = readFileSync('src/app/autocar/layout.tsx', 'utf8')
  const rubrique = existsSync('src/app/autocar/comment-ca-marche/page.tsx') ? readFileSync('src/app/autocar/comment-ca-marche/page.tsx', 'utf8') : ''
  const mails = readFileSync('src/lib/email.ts', 'utf8')
  const espace = readFileSync('src/app/autocar/partenaire/[jeton]/page.tsx', 'utf8')
  const actionsPartenaire = readFileSync('src/app/autocar/partenaire/actions.ts', 'utf8')

  /* 0. Le formulaire transmet ce que le calcul attend. Mesure du 2026-12-05 : il
     n envoyait l heure de fin que pour un aller-retour, et l ecran repondait « Heure de
     fin invalide » sur une mise a disposition, champ rempli. Un controle qui appelle le
     calcul directement ne peut pas voir ca. */
  {
    const form = readFileSync('src/app/autocar/FormulaireDemande.tsx', 'utf8')
    verifier(/heure_retour: type === 'aller_retour' || type === 'mise_a_disposition'/.test(form), 'le formulaire transmet l heure de fin d une mise a disposition')
    verifier(/name="heure_retour"/.test(form), 'le champ de l heure de fin existe')
  }

  /* 1. La rubrique imposée par D.111-8 I, et le lien depuis TOUTES les pages. */
  verifier(!!rubrique, 'la rubrique « Comment fonctionne Owise » existe (D.111-8 I C. conso)')
  for (const lien of ['/autocar/comment-ca-marche', '/autocar/conditions', '/autocar/conditions-autocaristes', '/mentions-legales']) {
    verifier(gabarit.includes(lien), `le gabarit de TOUTES les pages autocar renvoie à ${lien}`)
  }
  /* Une rubrique qui ne dirait pas qui encaisse, ni ce qui n'est pas garanti, ne
     remplirait pas le décret : ce sont les deux informations que le client cherche. */
  verifier(/n’encaisse jamais le prix/.test(rubrique), 'la rubrique dit qu’Owise n’encaisse jamais le prix d’un voyage')
  verifier(/ne garantit pas/.test(rubrique), 'la rubrique dit ce qui n’est PAS garanti')
  verifier(/gratuit pour vous/.test(rubrique), 'la rubrique dit que le service est gratuit pour le client')
  /* Les chiffres de la rubrique sont LUS en base, jamais recopiés : sinon elle
     dériverait comme le reste (L.121-2 C. conso). */
  verifier(rubrique.includes('reglagesPlateforme()') && rubrique.includes('{r.delai_reponse_heures}') && rubrique.includes('{r.offres_max}'), 'la rubrique lit les réglages au lieu de recopier les délais et le nombre d’offres')

  /* 2. La dérogation expresse au contrat type, des DEUX côtés (B1). */
  verifier(/n’est pas partie à ce contrat\. Vous et l’autocariste convenez expressément/.test(C), 'clients : la formation du contrat à l’acceptation est convenue expressément')
  verifier(/valent stipulation écrite contraire au sens du contrat type/.test(A), 'autocaristes : la même dérogation, en miroir')
  verifier(!/demandez à l’autocariste ses conditions d’annulation/.test(C), 'clients : le texte ne demande plus au client ce que le logiciel exige déjà')

  /* 3. Les transferts hors UE, des deux côtés (RGPD art. 13 et 14). */
  for (const [nom, t] of [['clients', C], ['autocaristes', A]] as const) {
    verifier(/hors de l’Union européenne/.test(t), `${nom} : les transferts hors UE sont mentionnés`)
  }

  /* 4. L'information due à la PREMIÈRE communication (RGPD art. 14). */
  verifier(/envoyerDemandeAutocariste[\s\S]{0,2600}registre national des entreprises de transport/.test(mails), 'le premier e-mail dit d’où vient l’adresse de l’autocariste')
  verifier(/envoyerDemandeAutocariste[\s\S]{0,2600}ne plus être sollicité/.test(mails), 'le premier e-mail dit qu’il peut demander à ne plus être sollicité')

  /* 5. Le droit d'opposition sur l'invitation à donner un avis (RGPD art. 21.4). */
  verifier(/envoyerVoyageADeclarer[\s\S]{0,2200}vous opposer à ces invitations/.test(mails), 'l’invitation à donner un avis porte le droit d’opposition')

  /* 6. Plus aucun écran ne promet un débit de carte, et l'action est gardée. */
  verifier(!/sera débitée|Débitée seulement/.test(espace), 'l’espace de l’autocariste ne promet plus un prélèvement sur sa carte')
  verifier(/lancerEnregistrementCarteAction[\s\S]{0,700}carte_obligatoire/.test(actionsPartenaire), 'l’enregistrement de carte est refusé si le réglage ne l’exige pas')
}

console.log(`${ok} contrôles au vert${echecs.length ? `, ${echecs.length} ÉCHEC(S)` : ''}`)
for (const e of echecs) console.log('  ✗ ' + e)
process.exit(echecs.length ? 1 : 0)
