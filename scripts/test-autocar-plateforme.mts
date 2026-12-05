/**
 * test-autocar-plateforme.mts — la plateforme de mise en relation applique-t-elle ses règles ?
 *
 *   npx tsx scripts/test-autocar-plateforme.mts           (réglages de départ, recopiés de la migration)
 *   npx tsx scripts/test-autocar-plateforme.mts --base    (+ les réglages RÉELS lus en base, comparés)
 *
 * Lecture seule. Chaque cas dit, en clair, ce qui doit arriver à un client ou à un autocariste.
 */
const P = await import('../src/modules/autocar/plateforme')
type T = Parameters<typeof P.raisonsInadmissible>[1]
type O = Parameters<typeof P.classerOffres>[0][number]

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }
const leve = (f: () => unknown, motif: string) => { try { f(); return false } catch (e) { return String((e as Error).message).includes(motif) } }

/* Recopié de la migration 20261201080000 (réglages de départ, décision de l'exploitant du 2026-12-01). */
const BRUT = {
  parametres: {
    commission_taux_defaut: 15, offres_max: 6, delai_reponse_heures: 24, confirmation_tacite_jours: 7,
    exclusion_note_min: 4, exclusion_avis_min: 3, registre_age_max_jours: 7, cgu_transporteur_version: '2026-12-01',
    documents_obligatoires: ['registre', 'licence', 'assurance_rc', 'urssaf', 'kbis'],
    estimation_ecart_bas_pourcent: 20, anti_contournement_mois: 12,
    mode: 'lancement', delai_reponse_circuit_heures: 48, carte_obligatoire: false,
    pieces_avant_signature: ['assurance_rc'], commission_delai_paiement_jours: 30, peage_voiture_km: 0.11,
  },
  taux: [] as Record<string, unknown>[],
}
const R = P.normaliserPlateforme(BRUT)

console.log('\n— Réglages de départ')
verifier(P.problemesPlateforme(R).length === 0, `réglages de départ sans problème (${P.problemesPlateforme(R).join(' ; ') || 'aucun'})`)
verifier(R.commission_taux_defaut === 15, 'commission par défaut : 15 % (décision du 2026-12-01)')
verifier(P.problemesPlateforme({ ...R, commission_taux_defaut: 0 }).length > 0, 'une commission à 0 % est refusée')
verifier(P.problemesPlateforme({ ...R, commission_taux_defaut: 60 }).length > 0, 'une commission à 60 % est refusée')
verifier(P.problemesPlateforme({ ...R, documents_obligatoires: ['licence', 'assurance_rc'] }).some(x => x.includes('registre')), "on ne peut pas rendre l'inscription au registre facultative")
verifier(P.problemesPlateforme({ ...R, documents_obligatoires: ['registre', 'licence'] }).some(x => x.includes('assurance')), "on ne peut pas rendre l'assurance facultative")
verifier(P.problemesPlateforme({ ...R, taux: [{ type_prestation: null, departement: '75', taux: 18 }, { type_prestation: null, departement: '75', taux: 20 }] }).some(x => x.includes('deux taux')), 'deux taux pour le même cas sont refusés')
verifier(P.problemesPlateforme({ ...R, cgu_transporteur_version: ' ' }).length > 0, 'version des conditions vide refusée')

console.log('\n— Commission')
const RT = { ...R, taux: [
  { type_prestation: null, departement: '75', taux: 18 },
  { type_prestation: 'circuit' as const, departement: null, taux: 12 },
  { type_prestation: 'circuit' as const, departement: '75', taux: 14 },
] }
verifier(P.tauxCommission(RT, { type_prestation: 'aller_retour', departement_depart: '60' }) === 15, 'Oise, aller-retour : taux par défaut 15 %')
verifier(P.tauxCommission(RT, { type_prestation: 'aller_retour', departement_depart: '75' }) === 18, 'Paris, aller-retour : taux de Paris 18 %')
verifier(P.tauxCommission(RT, { type_prestation: 'circuit', departement_depart: '60' }) === 12, 'Oise, circuit : taux circuit 12 %')
verifier(P.tauxCommission(RT, { type_prestation: 'circuit', departement_depart: '75' }) === 14, 'Paris, circuit : le cas le plus précis gagne, 14 %')
verifier(P.commissionCentimes(150000, 15) === 22500, '15 % de 1 500,00 € TTC = 225,00 €')
verifier(P.commissionCentimes(123457, 15) === 18519, '15 % de 1 234,57 € = 185,19 € (arrondi au centime : 185,1855)')
verifier(leve(() => P.commissionCentimes(-1, 15), 'prix invalide'), 'un prix négatif est refusé')
verifier(leve(() => P.commissionCentimes(10.5, 15), 'prix invalide'), 'un prix qui n\'est pas en centimes entiers est refusé')

console.log('\n— Qui reçoit une demande ?')
const AUJ = '2026-12-01'
const docs = (expire: string | null = '2027-12-31') => (['registre', 'licence', 'assurance_rc', 'urssaf', 'kbis'] as const).map(type => ({ type, expire_le: expire, valide: true }))
const bon: T = {
  id: 't1', raison_sociale: 'Cars Test', statut: 'verifie', au_registre: true, registre_lu_le: '2026-11-30',
  cgu_version: '2026-12-01', departements: ['60', '95'], places_max: 57, nb_vehicules: 2, copies_lc: 5, documents: docs(), moyen_paiement_ok: true,
}
const dem = { id: 'd1', type_prestation: 'aller_retour' as const, departement_depart: '60', passagers: 50, jour_depart: '2027-03-10', jour_retour: '2027-03-12' }
verifier(P.raisonsInadmissible(R, bon, dem, AUJ).length === 0, `autocariste en règle de l'Oise : reçoit la demande (${P.raisonsInadmissible(R, bon, dem, AUJ).join(' ; ') || 'rien à redire'})`)
const raison = (t: Partial<T>, d = dem) => P.raisonsInadmissible(R, { ...bon, ...t }, d, AUJ).join(' ; ')
verifier(raison({ statut: 'en_attente' }).includes('en_attente'), 'autocariste pas encore vérifié : écarté')
verifier(raison({ statut: 'suspendu' }).includes('suspendu'), 'autocariste suspendu : écarté')
verifier(raison({ au_registre: false }).includes('registre'), 'absent du registre des transporteurs : écarté')
verifier(raison({ registre_lu_le: '2026-11-20' }).includes('registre non relu'), 'registre relu il y a 11 jours (> 7) : écarté par prudence')
verifier(raison({ registre_lu_le: '2026-11-24' }) === '', 'registre relu il y a 7 jours pile : accepté')
verifier(raison({ cgu_version: '2026-06-01' }).includes('conditions'), 'anciennes conditions acceptées : écarté tant qu\'il n\'a pas accepté les nouvelles')
verifier(P.raisonsInadmissible({ ...R, carte_obligatoire: true }, { ...bon, moyen_paiement_ok: false }, dem, AUJ).join().includes('paiement'), 'carte exigée (mode automatique) et pas de carte : écarté')
verifier(raison({ moyen_paiement_ok: false }) === '', 'lancement : pas de carte exigée, commission par virement')
verifier(raison({ documents: docs().filter(x => x.type !== 'assurance_rc') }).includes('assurance_rc'), 'attestation d\'assurance manquante : écarté')
verifier(raison({ documents: docs().map(x => x.type === 'urssaf' ? { ...x, valide: false } : x) }).includes('urssaf'), 'attestation URSSAF refusée à la vérification : écarté')
verifier(raison({ documents: docs().map(x => x.type === 'assurance_rc' ? { ...x, expire_le: '2027-03-11' } : x) }).includes('expirée'), 'assurance qui expire LE 11 mars, au milieu du voyage (retour le 12) : écarté')
verifier(raison({ documents: docs().map(x => x.type === 'assurance_rc' ? { ...x, expire_le: '2027-03-12' } : x) }) === '', 'assurance valable jusqu\'au jour du retour inclus : accepté')
verifier(raison({ departements: ['80'] }).includes('département 60'), 'ne dessert pas l\'Oise : écarté')
verifier(raison({ places_max: 57, nb_vehicules: 1 }, { ...dem, passagers: 90 }).includes('capacité'), '90 passagers, un seul car de 57 places : écarté')
verifier(raison({}, { ...dem, passagers: 114 }) === '', '114 passagers, 2 cars de 57 places : accepté')
verifier(raison({ nb_vehicules: 3, copies_lc: 1 }, { ...dem, passagers: 100 }).includes('capacité'), '3 cars déclarés mais 1 seule copie de licence : il ne peut en aligner qu\'un, 100 passagers refusés')
verifier(raison({}, { ...dem, jour_depart: '2026-11-30' }).includes('commencé'), 'voyage déjà parti : personne ne le reçoit')
verifier(P.destinataires(R, [bon, { ...bon, id: 't2', statut: 'exclu' }, { ...bon, id: 't3', departements: ['75'] }], dem, AUJ).map(t => t.id).join() === 't1', 'sur 3 autocaristes, seul celui en règle et de la bonne zone reçoit')

console.log('\n— Offres')
const o = (id: string, tid: string, prix: number, extra: Partial<O> = {}): O => ({ id, transporteur_id: tid, prix_ttc_centimes: prix, valable_jusqu_au: '2026-12-31', etat: 'envoyee', note: null, nb_avis: 0, recue_le: '2026-12-01T10:00', ...extra })
const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((x, i) => o(x, 't' + x, 100000 + i))
verifier(!P.peutDeposerOffre(R, six, 'tz').ok, '6 offres déjà reçues : la 7e est refusée')
verifier(P.peutDeposerOffre(R, six.map((x, i) => i === 0 ? { ...x, etat: 'retiree' as const } : x), 'tz').ok, 'une offre retirée libère une place')
verifier(!P.peutDeposerOffre(R, [o('a', 't1', 1000)], 't1').ok, 'un autocariste ne dépose pas deux offres pour la même demande')
const classees = P.classerOffres([
  o('cher', 't1', 200000), o('moins_cher_note3', 't2', 150000, { note: 3 }), o('moins_cher_note5', 't3', 150000, { note: 5 }),
  o('perimee', 't4', 90000, { valable_jusqu_au: '2026-11-30' }), o('refusee', 't5', 80000, { etat: 'refusee' }),
], AUJ)
verifier(classees.map(x => x.id).join() === 'moins_cher_note5,moins_cher_note3,cher', 'classement : prix, puis note ; offre périmée et offre refusée cachées')
verifier(P.CRITERES_CLASSEMENT.includes('prix') && P.CRITERES_CLASSEMENT.includes('note'), 'les critères de classement sont écrits pour être affichés (L.111-7)')
const apres = P.accepterOffre([o('a', 't1', 1000), o('b', 't2', 2000), o('c', 't3', 3000, { etat: 'retiree' })], 'b', AUJ)
verifier(apres.map(x => x.etat).join() === 'refusee,acceptee,retiree', 'accepter B : B acceptée, A refusée, C reste retirée')
verifier(leve(() => P.accepterOffre(apres, 'a', AUJ), 'déjà acceptée'), 'impossible d\'accepter une seconde offre')
verifier(leve(() => P.accepterOffre([o('a', 't1', 1000, { valable_jusqu_au: '2026-11-30' })], 'a', AUJ), 'expirée'), 'impossible d\'accepter une offre expirée')

console.log('\n— Coordonnées du client')
const client = { nom: 'Club', email: 'club@exemple.fr', telephone: '0600000000' }
verifier(P.coordonneesClientPour('t1', [o('a', 't1', 1000)], client) === null, 'offre pas encore acceptée : coordonnées CACHÉES')
verifier(P.coordonneesClientPour('t2', apres, client)?.email === client.email, 'offre acceptée : l\'autocariste choisi voit les coordonnées')
verifier(P.coordonneesClientPour('t1', apres, client) === null, 'autocariste non retenu : ne les voit jamais')

console.log('\n— Commission après le voyage')
const c = (x: Partial<Parameters<typeof P.etatCommission>[1]>, jour: string) =>
  P.etatCommission(R, { offre_acceptee: true, jour_retour: '2027-03-12', transporteur_dit: null, client_dit: null, ...x }, jour)
verifier(c({ offre_acceptee: false }, '2027-04-01').etat === 'sans_objet', 'aucune offre acceptée : pas de commission')
verifier(c({}, '2027-03-12').etat === 'attente_voyage', 'le jour du retour : on attend')
const ac = c({}, '2027-03-13')
verifier(ac.etat === 'a_confirmer' && ac.tacite_le === '2027-03-19', 'le lendemain : à confirmer, réputé fait le 19 mars (7 jours)')
verifier(c({}, '2027-03-19').etat === 'due', 'au 7e jour sans réponse : commission due (tacite)')
verifier(c({ transporteur_dit: 'realise' }, '2027-03-13').etat === 'due', 'l\'autocariste confirme : due')
verifier(c({ client_dit: 'realise' }, '2027-03-13').etat === 'due', 'le client confirme dans son avis : due, même si l\'autocariste se tait')
verifier(c({ transporteur_dit: 'non_realise' }, '2027-04-01').etat === 'sans_objet', 'voyage annulé selon l\'autocariste, rien de contraire : pas de commission')
verifier(c({ transporteur_dit: 'non_realise', client_dit: 'realise' }, '2027-03-14').etat === 'litige', 'l\'autocariste dit « pas eu lieu », le client dit « eu lieu » : LITIGE pour l\'administrateur')
verifier(c({ transporteur_dit: 'realise', client_dit: 'non_realise' }, '2027-03-14').etat === 'litige', 'l’autocariste dit « eu lieu », le client dit « pas eu lieu » : LITIGE aussi (conditions, art. 9)')

console.log('\n— Avis et exclusion')
verifier(!P.exclusionProposee(R, [1, 1]).proposee, '2 avis à 1/5 : pas encore d\'exclusion (3 avis minimum)')
verifier(P.exclusionProposee(R, [1, 3, 5]).proposee, '3 avis, moyenne 3 : exclusion proposée')
verifier(!P.exclusionProposee(R, [4, 4, 4]).proposee, '3 avis, moyenne 4 pile : pas d\'exclusion (sous 4 seulement)')
verifier(P.exclusionProposee(R, [5, 4, 3, 3]).proposee, '4 avis, moyenne 3,75 : exclusion proposée')
verifier(leve(() => P.exclusionProposee(R, [6]), 'note invalide'), 'une note de 6 est refusée')

console.log('\n— Estimation montrée au client')
const f = P.fourchetteEstimation(R, 187654)
verifier(f.bas === 150100 && f.haut === 187700, `estimation 1 876,54 € : fourchette 1 501 € à 1 877 € (obtenu ${f.bas / 100} à ${f.haut / 100})`)
verifier(P.MENTION_INTERMEDIAIRE.includes('seul responsable'), 'la mention d\'intermédiaire dit que l\'autocariste est seul responsable')

console.log('\n— Inscription d\'un autocariste')
verifier(P.sirenValide('414125559'), 'SIREN de Cars STEPA (lu dans le registre) : valide')
verifier(P.sirenValide('732829320'), 'SIREN 732 829 320 : valide (clé de Luhn)')
verifier(!P.sirenValide('414125558'), 'un chiffre changé : invalide')
verifier(!P.sirenValide('41412555'), '8 chiffres : invalide')
verifier(P.departementValide('60') && P.departementValide('2A') && P.departementValide('974'), 'départements 60, 2A et 974 reconnus')
verifier(!P.departementValide('20') && !P.departementValide('96') && !P.departementValide('975'), 'départements 20, 96 et 975 refusés')
const insc = { siren: '414 125 559', raison_sociale: 'Cars Test', email: 'contact@cars-test.fr', telephone: '03 44 00 00 00', departements: ['60', '95'], places_max: 57, nb_vehicules: 12, adresse_siege: '12 rue des Tilleuls, 60000 Beauvais', tva_intracom: 'FR12345678901', accepte_cgu: true }
verifier(P.erreursInscription(insc).length === 0, `inscription complète acceptée (${P.erreursInscription(insc).join(' ') || 'rien'})`)
verifier(P.erreursInscription({ ...insc, places_max: 8 }).some(x => x.includes('autocar')), 'plus grand véhicule de 8 places : refusé, ce n\'est pas un autocar')
verifier(P.erreursInscription({ ...insc, accepte_cgu: false }).some(x => x.includes('conditions')), 'conditions non cochées : refusé')
verifier(P.erreursInscription({ ...insc, departements: ['60', '99'] }).some(x => x.includes('99')), 'département 99 : refusé')
verifier(P.erreursInscription({ ...insc, email: 'contact@' }).length === 1, 'e-mail incomplet : refusé')
/* Données fiscales de plateforme (DAC7, 1649 ter A et s. CGI), promises à l'article 11
   des conditions autocaristes comme recueillies à l'inscription. */
verifier(P.erreursInscription({ ...insc, adresse_siege: '' }).some(x => x.includes('siège')), 'adresse du siège vide : refusée (obligatoire sur la facture, art. L441-9 C. com.)')
verifier(P.erreursInscription({ ...insc, adresse_siege: '2 rue' }).some(x => x.includes('siège')), 'adresse du siège trop courte : refusée')
verifier(P.erreursInscription({ ...insc, tva_intracom: '' }).length === 0, 'TVA vide : ACCEPTÉE — un autocariste en franchise n\'en a pas')
verifier(P.erreursInscription({ ...insc, tva_intracom: 'fr 123 456 789 01' }).length === 0, 'TVA en minuscules et espacée : acceptée, elle est normalisée')
verifier(P.erreursInscription({ ...insc, tva_intracom: '12345678901' }).some(x => x.includes('TVA')), 'TVA sans code pays : refusée')
verifier(P.erreursInscription({ ...insc, tva_intracom: 'FR1' }).some(x => x.includes('TVA')), 'TVA trop courte : refusée')


console.log('\n— Quand l’autocariste DOIT écrire ses conditions d’annulation')
/* `hors_france` ne regarde que le départ et l’arrivée. Pour un circuit ou une mise à
   disposition, les étapes sont du texte libre : un voyage Creil → Belgique → Creil était
   noté « France », et l’écran affichait le barème du contrat type FRANÇAIS — qui ne vise
   que les transports intérieurs (D.3112-3 C. transports). Défaut trouvé le 2026-12-04. */
verifier(!P.annulationObligatoire({ type_prestation: 'aller_retour', hors_france: false }), 'aller-retour mesuré en France : le contrat type suffit, annulation facultative')
verifier(P.annulationObligatoire({ type_prestation: 'aller_retour', hors_france: true }), 'aller-retour hors de France : conditions de l’autocariste exigées')
verifier(P.annulationObligatoire({ type_prestation: 'circuit', hors_france: false }), 'CIRCUIT noté « France » : conditions EXIGÉES quand même, l’itinéraire n’est pas mesuré')
verifier(P.annulationObligatoire({ type_prestation: 'mise_a_disposition', hors_france: false }), 'mise à disposition : conditions exigées, personne ne sait où va le car')
verifier(P.annulationObligatoire({ type_prestation: 'circuit' }), 'circuit sans information de pays : conditions exigées (le doute profite au client)')

console.log('\n— Qualification du prospect (questions posées APRÈS l’envoi)')
{
  const AUJ2 = '2027-03-10'
  verifier(P.erreursQualification({}, AUJ2).length === 0, 'tout est facultatif : une réponse vide ne gêne pas')
  verifier(P.qualificationVide({}), 'rien de répondu : la page sait qu’il faut encore demander')
  verifier(P.qualificationVide(null) && P.qualificationVide(undefined), 'aucune réponse du tout : idem')
  verifier(!P.qualificationVide({ recurrence: 'mensuel' }), 'une seule réponse suffit à faire disparaître le bloc')
  verifier(!P.qualificationVide({ decideur: false }), '« il faut un accord » compte comme une réponse, même si c’est un non')

  /* Listes fermées : on n’enregistre que des valeurs connues, jamais ce qu’un visiteur
     aurait pu glisser à la main dans la requête. */
  verifier(P.erreursQualification({ recurrence: 'tous_les_jours' as never }, AUJ2).length === 1, 'répétition inconnue : refusée')
  verifier(P.erreursQualification({ souplesse: 'peut_etre' as never }, AUJ2).length === 1, 'souplesse inconnue : refusée')
  verifier(P.erreursQualification({ canal: 'pigeon' as never }, AUJ2).length === 1, 'moyen de contact inconnu : refusé')
  for (const r of P.RECURRENCES) verifier(P.erreursQualification({ recurrence: r }, AUJ2).length === 0 && !!P.LIBELLE_RECURRENCE[r], `répétition « ${r} » acceptée et nommée en clair`)

  /* La date de décision sert à savoir QUAND rappeler : une date passée n’apprend rien. */
  verifier(P.erreursQualification({ decision_avant: '2027-03-20' }, AUJ2).length === 0, 'décision avant une date à venir : acceptée')
  verifier(P.erreursQualification({ decision_avant: '2027-03-01' }, AUJ2).some(x => x.includes('passée')), 'date de décision déjà passée : refusée')
  verifier(P.erreursQualification({ decision_avant: '20 mars' }, AUJ2).some(x => x.includes('invalide')), 'date mal écrite : refusée')
  verifier(P.erreursQualification({ decision_avant: '' }, AUJ2).length === 0, 'date laissée vide : acceptée, c’est facultatif')

  verifier(P.erreursQualification({ fonction: 'x'.repeat(121) }, AUJ2).length === 1, 'fonction trop longue : refusée')
  verifier(P.erreursQualification({ fonction: 'Trésorier' }, AUJ2).length === 0, 'fonction normale : acceptée')
}
console.log('\n— Préavis de 15 jours sur les conditions (art. 15 ; P2B art. 3 § 2)')
{
  const base = { ...R, cgu_transporteur_version: '2026-12-03' }
  verifier(P.versionCguEnVigueur(base, '2026-12-20') === '2026-12-03', 'sans version annoncée : la version en vigueur ne change pas')
  const annonce = { ...base, cgu_transporteur_version_suivante: '2027-01-05', cgu_transporteur_version_en_vigueur_le: '2027-01-05' }
  verifier(P.versionCguEnVigueur(annonce, '2027-01-04') === '2026-12-03', 'la veille de l\'entrée en vigueur : c\'est encore l\'ANCIENNE qui s\'applique')
  verifier(P.versionCguEnVigueur(annonce, '2027-01-05') === '2027-01-05', 'le jour dit : la nouvelle s\'applique')
  verifier(P.versionCguEnVigueur(annonce, '2027-02-01') === '2027-01-05', 'après : la nouvelle reste')
  verifier(P.versionCguEnVigueur({ ...base, cgu_transporteur_version_suivante: '2027-01-05' }, '2027-06-01') === '2026-12-03', 'version annoncée SANS date : jamais appliquée (la base l\'interdit aussi)')
}

console.log('\n— Offre d\'un autocariste')
const so = { prix_ttc_centimes: 185000, valable_jusqu_au: '2026-12-15', message: 'Car de 2024, Wi-Fi, prises USB.', inclus: 'Conducteurs, carburant, péages ; hors heures en plus (90 €/h)', paiement: '30 % à la commande, solde 8 jours avant, par virement', annulation: '' }
verifier(P.erreursOffre(so, dem, AUJ).length === 0, `offre correcte acceptée (${P.erreursOffre(so, dem, AUJ).join(' ') || 'rien'})`)
verifier(P.erreursOffre({ ...so, valable_jusqu_au: AUJ }, dem, AUJ).length === 1, 'offre valable seulement aujourd\'hui : refusée')
verifier(P.erreursOffre({ ...so, valable_jusqu_au: '2027-03-11' }, dem, AUJ).length === 1, 'offre valable après le départ (10 mars) : refusée')
verifier(P.erreursOffre({ ...so, prix_ttc_centimes: 4999 }, dem, AUJ).length === 1, 'prix de 49,99 € : refusé')
verifier(P.erreursOffre({ ...so, message: 'Appelez-moi au 06 12 34 56 78' }, dem, AUJ).some(x => x.includes('coordonnées')), 'téléphone dans le message : refusé (contournement)')
verifier(P.erreursOffre({ ...so, message: 'Écrivez à resa@cars.fr' }, dem, AUJ).some(x => x.includes('coordonnées')), 'e-mail dans le message : refusé')
verifier(P.erreursOffre({ ...so, message: 'Voir www.cars-test.fr' }, dem, AUJ).some(x => x.includes('coordonnées')), 'site internet dans le message : refusé')
verifier(P.erreursOffre({ ...so, message: 'Car de 57 places, 2 conducteurs, départ 7 h 30' }, dem, AUJ).length === 0, 'chiffres ordinaires (places, heures) : acceptés')
verifier(P.erreursOffre({ ...so, inclus: '' }, dem, AUJ).some(x => x.includes('comprend')), 'sans « ce que comprend le prix » : refusée')
verifier(P.erreursOffre({ ...so, paiement: 'virement' }, dem, AUJ).some(x => x.includes('paiement')), 'modalités de paiement trop vagues : refusée')
verifier(P.erreursOffre({ ...so, annulation: '' }, { ...dem, hors_france: true }, AUJ).some(x => x.includes('hors de France')), 'voyage hors de France sans conditions d’annulation : refusée (le contrat type ne s’applique pas)')
verifier(P.erreursOffre({ ...so, annulation: 'Gratuite jusqu’à 15 jours, puis 50 %' }, { ...dem, hors_france: true }, AUJ).length === 0, 'hors de France avec ses conditions : acceptée')
verifier(P.erreursOffre({ ...so, annulation: '' }, dem, AUJ).length === 0, 'en France sans conditions : acceptée (contrat type)')
verifier(P.erreursOffre({ ...so, paiement: 'Acompte par virement, IBAN sur demande à resa@cars.fr' }, dem, AUJ).some(x => x.includes('coordonnées')), 'coordonnées cachées dans les modalités de paiement : refusée')
verifier(P.ANNULATION_CONTRAT_TYPE.includes('30 %') && P.ANNULATION_CONTRAT_TYPE.includes('100 % le jour du départ') && P.ANNULATION_CONTRAT_TYPE.includes('recommandée'), 'barème du contrat type cité complet (art. 11)')

console.log('\n— Phase de lancement')
verifier(P.delaiAnnonceHeures(R, dem) === 48, 'voyage de 3 jours : offres annoncées sous 48 h')
verifier(P.delaiAnnonceHeures(R, { ...dem, jour_retour: dem.jour_depart }) === 24, 'aller-retour dans la journée : sous 24 h')
verifier(P.delaiAnnonceHeures(R, { ...dem, type_prestation: 'circuit', jour_retour: dem.jour_depart }) === 48, 'circuit, même sur un jour : sous 48 h')
verifier(P.problemesPlateforme({ ...R, delai_reponse_circuit_heures: 12 }).length > 0, 'un délai circuit plus court que le délai simple est refusé')
verifier(P.problemesPlateforme({ ...R, commission_delai_paiement_jours: 90 }).some(x => x.includes('L.441-10')), 'commission payable à 90 jours : refusé (60 jours au plus)')
verifier(P.problemesPlateforme({ ...R, pieces_avant_signature: [] }).some(x => x.includes('assurance')), "on ne peut pas laisser signer sans l'assurance")
verifier(P.echeanceCommission(R, '2027-03-31') === '2027-04-30', 'commission facturée le 31 mars : due le 30 avril (30 jours)')
const invite = { statut: 'en_attente' as const, au_registre: true, registre_lu_le: '2026-11-30', places_max: 0, nb_vehicules: 0, copies_lc: 2 }
verifier(P.raisonsNonSollicitable(R, invite, dem, AUJ).length === 0, 'autocariste jamais inscrit mais licencié (2 cars) : on peut le solliciter')
verifier(P.raisonsNonSollicitable(R, { ...invite, au_registre: false }, dem, AUJ).length > 0, 'pas de licence communautaire : on ne le sollicite pas')
verifier(P.raisonsNonSollicitable(R, { ...invite, statut: 'exclu' }, dem, AUJ).length > 0, 'exclu : on ne le sollicite pas')
verifier(P.raisonsNonSollicitable(R, { ...invite, places_max: 50, copies_lc: 1 }, { ...dem, passagers: 90 }, AUJ).some(x => x.includes('capacité')), '90 passagers, 1 seul car de 50 autorisé : non sollicitable')
const os = (x: Partial<Parameters<typeof P.offreVisibleClient>[0]>) => P.offreVisibleClient({ ...o('a', 't1', 100000), origine: 'transporteur', confirmee_le: null, ...x }, AUJ)
verifier(os({}), "offre déposée par l'autocariste : visible")
verifier(!os({ origine: 'saisie_exploitant' }), "prix saisi par l'exploitant, PAS ENCORE confirmé par l'autocariste : invisible pour le client")
verifier(os({ origine: 'saisie_exploitant', confirmee_le: '2026-12-01T15:00' }), "prix saisi puis confirmé par l'autocariste : visible")
verifier(!os({ valable_jusqu_au: '2026-11-30' }), 'offre expirée : invisible')
const tsig = { ...bon, documents: [{ type: 'assurance_rc' as const, expire_le: '2027-12-31', valide: true }] }
verifier(P.raisonsAvantSignature(R, tsig, dem, AUJ).length === 0, `lancement : licence + assurance vérifiée + conditions acceptées suffisent pour signer (${P.raisonsAvantSignature(R, tsig, dem, AUJ).join(' ; ') || 'rien'})`)
verifier(P.raisonsAvantSignature(R, { ...tsig, documents: [] }, dem, AUJ).some(x => x.includes('assurance_rc')), "pas d'attestation d'assurance vérifiée : le client ne peut pas encore signer")
verifier(P.raisonsAvantSignature(R, { ...tsig, cgu_version: null }, dem, AUJ).some(x => x.includes('conditions')), "conditions non acceptées par l'autocariste : pas de signature")
verifier(P.raisonsAvantSignature(R, { ...tsig, documents: [{ type: 'assurance_rc', expire_le: '2027-03-11', valide: true }] }, dem, AUJ).some(x => x.includes('expirée')), 'assurance qui expire pendant le voyage : pas de signature')

console.log('\n— Département de départ')
verifier(P.departementDuCodePostal('60100') === '60' && P.departementDuCodePostal('75008') === '75', '60100 → 60, 75008 → 75')
verifier(P.departementDuCodePostal('20090') === '2A' && P.departementDuCodePostal('20200') === '2B', 'Ajaccio 20090 → 2A, Bastia 20200 → 2B')
verifier(P.departementDuCodePostal('97400') === '974' && P.departementDuCodePostal(null) === null && P.departementDuCodePostal('6010') === null, 'La Réunion 97400 → 974 ; code absent ou faux → rien')

console.log('\n— Lot 1 : détail du prix, équipements, informations de la veille, délai de réponse')
{
  const d = { transport: 150000, peages: 12000, stationnements: 0, frais_conducteurs: 8000 }
  verifier(P.sommeDetail(d) === 170000, 'somme du détail : 1 500 + 120 + 0 + 80 = 1 700 €')
  verifier(P.erreursDetailPrix(d).length === 0, `détail correct accepté (${P.erreursDetailPrix(d).join(' ') || 'rien'})`)
  verifier(P.erreursDetailPrix({ peages: 12000 }).some(x => x.includes('transport')), 'sans ligne « transport » : refusé')
  verifier(P.erreursDetailPrix({ transport: 0 }).some(x => x.includes('transport')), 'transport à 0 € : refusé')
  verifier(P.erreursDetailPrix({ transport: 150000, peages: -100 }).length > 0, 'montant négatif : refusé')
  verifier(P.erreursDetailPrix({ transport: 150000.5 }).length > 0, 'montant non entier (en centimes) : refusé')
  verifier(P.erreursDetailPrix({ transport: 150000, pourboire: 500 } as never).some(x => x.includes('inconnue')), 'ligne inventée hors liste : refusée')
  verifier(P.lignesDetailVisibles(d).map(l => l.poste).join(',') === 'transport,peages,frais_conducteurs', 'au client : seules les lignes non nulles, dans l’ordre imposé')
  verifier(P.POSTES_PRIX.every(p => P.LIBELLE_POSTE[p].length > 3), 'chaque ligne a un libellé')
  verifier(P.erreursEquipements(['toilettes', 'wifi']).length === 0, 'équipements de la liste : acceptés')
  verifier(P.erreursEquipements(['jacuzzi']).length === 1, 'équipement hors liste : refusé')
  verifier(P.erreursEquipements(['wifi', 'wifi']).length === 1, 'équipement en double : refusé')

  const iv = { conducteur: 'Karim', plaque: 'ab-123-cd', modele: 'Setra 517 HD', telephone: '06 12 34 56 78', lieu: 'Parking de la gare, côté taxis' }
  verifier(P.erreursInfosVoyage(iv).length === 0, `informations de la veille correctes (${P.erreursInfosVoyage(iv).join(' ') || 'rien'})`)
  verifier(P.normaliserPlaque('ab 123-cd') === 'AB-123-CD', 'plaque française remise en forme : AB-123-CD')
  verifier(P.normaliserPlaque('b-xy 1234') === 'B-XY 1234', 'plaque étrangère : gardée telle quelle, en majuscules')
  verifier(P.erreursInfosVoyage({ ...iv, conducteur: '' }).some(x => x.includes('conducteur')), 'sans prénom du conducteur : refusé')
  verifier(P.erreursInfosVoyage({ ...iv, plaque: 'X' }).some(x => x.includes('immatriculation')), 'immatriculation trop courte : refusée')
  verifier(P.erreursInfosVoyage({ ...iv, telephone: '1234' }).some(x => x.includes('téléphone')), 'téléphone faux : refusé')
  verifier(P.erreursInfosVoyage({ ...iv, telephone: '+32 470 12 34 56' }).length === 0, 'téléphone étranger : accepté')

  verifier(P.centimesDepuisSaisie('1 234,50') === 123450 && P.centimesDepuisSaisie('1500') === 150000 && P.centimesDepuisSaisie('') === 0, 'saisie en euros lue en centimes (« 1 234,50 », « 1500 », vide)')
  verifier(Number.isNaN(P.centimesDepuisSaisie('12,345')) && Number.isNaN(P.centimesDepuisSaisie('douze')), 'saisie illisible (3 décimales, lettres) : NaN')
  const dd = P.detailDepuisSaisie({ transport: '1 500', peages: '', autres: 'abc' })
  verifier(dd.transport === 150000 && !('peages' in dd) && P.erreursDetailPrix(dd).length > 0, 'détail saisi : ligne vide ignorée, ligne illisible REFUSÉE (jamais lue comme 0)')
  const sd = { detail: { transport: '1500', peages: '120', stationnements: '', frais_conducteurs: '80', autres: '' }, equipements: ['wifi'], valable_jusqu_au: '2027-03-05', message: '', inclus: 'Car de 57 places, 2 conducteurs.', paiement: '30 % à la commande, solde au départ.', annulation: '' }
  const pr = P.preparerOffreDetaillee(sd, dem, AUJ)
  verifier(pr.erreurs.length === 0 && pr.offre.prix_ttc_centimes === 170000, `offre détaillée : prix = somme des lignes, 1 700 € (${pr.erreurs.join(' ') || 'rien'})`)
  const pr2 = P.preparerOffreDetaillee({ ...sd, detail: { ...sd.detail, transport: '' } }, dem, AUJ)
  verifier(pr2.erreurs.some(x => x.includes('transport')) && !pr2.erreurs.some(x => x.startsWith('Prix TTC')), 'sans ligne transport : UNE explication claire, pas une erreur de prix en plus')
  verifier(P.preparerOffreDetaillee({ ...sd, equipements: ['piscine'] }, dem, AUJ).erreurs.length === 1, 'équipement inventé : refusé')
  verifier(P.preparerOffreDetaillee({ ...sd, detail: { transport: '30' } }, dem, AUJ).erreurs.some(x => x.startsWith('Prix TTC')), 'total sous 50 € : refusé par la règle du prix minimum')
  const av = { realise: true, carConforme: true, prixConforme: false, note: 4, noteConducteur: null, texte: 'Très bien.' }
  verifier(P.erreursAvis(av).length === 0, 'avis complet accepté (note du conducteur facultative)')
  verifier(P.erreursAvis({ ...av, note: null }).length === 1, 'voyage réalisé sans note : refusé')
  verifier(P.erreursAvis({ ...av, carConforme: null }).length === 1, 'voyage réalisé sans dire si le car était conforme : refusé')
  verifier(P.erreursAvis({ ...av, note: 6 }).length === 1 && P.erreursAvis({ ...av, noteConducteur: 0 }).length === 1, 'note hors de 1 à 5 : refusée')
  verifier(P.erreursAvis({ realise: false, carConforme: null, prixConforme: null, note: null, noteConducteur: null, texte: 'Le car n’est jamais venu.' }).length === 0, 'voyage NON réalisé : rien à noter, accepté')
  verifier(P.erreursPhoto({ type: 'image/jpeg', size: 300000 }, 2).length === 0, 'photo JPEG de 300 Ko, 2 déjà en ligne : acceptée')
  verifier(P.erreursPhoto({ type: 'application/pdf', size: 300000 }, 0).length === 1, 'PDF au lieu d’une photo : refusé')
  verifier(P.erreursPhoto({ type: 'image/jpeg', size: 2000000 }, 0).length === 1, 'photo de 2 Mo (non réduite) : refusée avant d’atteindre la limite du serveur')
  verifier(P.erreursPhoto({ type: 'image/jpeg', size: 300000 }, 6).length === 1, '7e photo : refusée')
  const h = (de: string, a: string) => ({ demandeLe: de, offreLe: a })
  verifier(P.delaiReponseMedianHeures([h('2027-01-01T10:00:00Z', '2027-01-01T14:00:00Z'), h('2027-01-02T10:00:00Z', '2027-01-02T12:00:00Z')]).heures === null, 'moins de 3 réponses : aucun délai affiché')
  const trois = [h('2027-01-01T10:00:00Z', '2027-01-01T14:00:00Z'), h('2027-01-02T10:00:00Z', '2027-01-02T12:00:00Z'), h('2027-01-03T10:00:00Z', '2027-01-05T10:00:00Z')]
  verifier(P.delaiReponseMedianHeures(trois).heures === 4 && P.delaiReponseMedianHeures(trois).nb === 3, 'médiane de 2 h, 4 h, 48 h = 4 h (un retard isolé ne fausse pas le chiffre)')
  verifier(P.delaiReponseMedianHeures([...trois, h('2027-01-04T10:00:00Z', '2027-01-04T08:00:00Z')]).nb === 3, 'offre datée AVANT la demande (saisie fausse) : écartée')
}

if (process.argv.includes('--base')) {
  console.log('\n— Réglages RÉELS en base')
  const { readFileSync } = await import('node:fs')
  for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
  const { createClient } = await import('@supabase/supabase-js')
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const { lirePlateforme } = await import('../src/modules/autocar/adaptateurs/supabase')
  const base = await lirePlateforme(db as never)
  verifier(P.problemesPlateforme(base).length === 0, `réglages en base sans problème (${P.problemesPlateforme(base).join(' ; ') || 'aucun'})`)
  verifier(JSON.stringify(base) === JSON.stringify(R), 'réglages en base = réglages de départ de ce contrôle')
}


console.log('\n— Une offre sans conditions d’annulation, selon la prestation')
verifier(P.erreursOffre({ ...so, annulation: '' }, { ...dem, type_prestation: 'circuit', hors_france: false }, AUJ).some(x => x.includes('itinéraire')), 'offre de circuit sans conditions d’annulation : REFUSÉE, avec la bonne raison')
verifier(P.erreursOffre({ ...so, annulation: '' }, { ...dem, type_prestation: 'aller_retour', hors_france: false }, AUJ).length === 0, 'offre d’aller-retour en France sans conditions : acceptée, le contrat type s’applique')
console.log(`\n${ok} contrôles au vert, ${ko} au rouge`)
process.exit(ko ? 1 : 0)
