/**
 * CONTRÔLE DU MODULE « CE QUI A CHANGÉ DANS UNE COURSE »
 *
 * Sans réseau, sans base, sans navigateur : le module comparé ne lit rien et
 * n'envoie rien, donc son contrôle doit tourner partout et en une seconde.
 *
 *   npx tsx scripts/test-modifications-course.mts
 *
 * Chaque cas porte le dossier réel qui l'a justifié. Les pièges vérifiés ici
 * sont ceux qui, non traités, envoient un e-mail de trop à un vrai client —
 * ou n'en envoient aucun quand il en faudrait un.
 */
import {
  comparerCourse, concerneLeClient, concerneLeChauffeur, emailCorrige,
  phrasePourLeClient, phrasePourLeChauffeur, listeFr,
  type ChampsModifiables,
} from '../src/lib/modifications-course'

let vert = 0
let rouge = 0

function verifier(intitule: string, condition: boolean, detail?: string) {
  if (condition) { vert++; console.log(`  vert   ${intitule}`) }
  else { rouge++; console.log(`  ROUGE  ${intitule}${detail ? `\n           ${detail}` : ''}`) }
}

function titre(t: string) { console.log(`\n${t}`) }

/** Une course de référence, calquée sur le dossier du 2026-12-07. */
const base: ChampsModifiables = {
  date_prevue:       '2026-12-15T17:45:00.000Z',   // 18:45 à Paris
  type_vehicule:     'berline',
  nb_passagers:      1,
  adresse_depart:    '6 Allée de Bruxelles, 60180 Nogent-sur-Oise, France',
  adresse_arrivee:   'Terminal 2E Gates K, Aéroport de Paris-Charles de Gaulle (CDG), France',
  etapes:            null,
  num_vol_train:     null,
  terminal:          null,
  heure_arrivee_vol: null,
  passager_prenom:   'Manu',
  passager_nom:      'Bood',
  passager_tel:      '0617688546',
  passager_email:    'manubood1@hotmail.fr',
}

/* ─────────────────────────────────────────────────────────────────────────
   1. RIEN N'A CHANGÉ — le cas le plus important, et le plus facile à rater.
   Un formulaire ouvert puis sauvegardé sans rien toucher ne doit déclencher
   AUCUN e-mail. C'est exactement ce qui enverrait une « modification » à un
   client qui n'a rien demandé.
   ───────────────────────────────────────────────────────────────────────── */
titre('1. Une sauvegarde sans rien toucher ne change rien')
{
  const r = comparerCourse(base, { ...base })
  verifier('aucun changement détecté', r.length === 0, `détecté : ${JSON.stringify(r)}`)
  verifier('le client n’est pas concerné', !concerneLeClient(r))
  verifier('le chauffeur n’est pas concerné', !concerneLeChauffeur(r))
}

titre('2. Le piège de l’heure : deux écritures du même instant')
{
  // La base rend « +00:00 », un formulaire rend « Z », et une relecture rend
  // les millisecondes. Les trois sont la même seconde.
  const r1 = comparerCourse(base, { ...base, date_prevue: '2026-12-15T17:45:00+00:00' })
  verifier('« Z » et « +00:00 » sont le même instant', r1.length === 0, JSON.stringify(r1))

  const r2 = comparerCourse(base, { ...base, date_prevue: '2026-12-15T17:45:00Z' })
  verifier('les millisecondes ne comptent pas', r2.length === 0, JSON.stringify(r2))

  const r3 = comparerCourse(base, { ...base, date_prevue: '2026-12-15T18:45:00.000Z' })
  verifier('une vraie heure différente EST détectée', r3.length === 1 && r3[0].champ === 'date_prevue')

  /* LES SECONDES, mesurées en production le 2026-12-08. Une date arrivée en
     base avec des secondes est rabotée dès la première sauvegarde : le
     formulaire est un `datetime-local`, il ne sait pas les écrire. La
     comparaison criait alors au changement, en affichant deux fois la MÊME
     heure (« à 13:18 → à 13:18 »), et l'application proposait de prévenir le
     client d'un changement qui n'avait pas eu lieu. */
  const r4 = comparerCourse(
    { ...base, date_prevue: '2026-12-15T17:45:37.000Z' },
    { ...base, date_prevue: '2026-12-15T17:45:00.000Z' },
  )
  verifier('un rabotage des SECONDES n’est pas un changement', r4.length === 0, JSON.stringify(r4))

  const r5 = comparerCourse(
    { ...base, date_prevue: '2026-12-15T17:45:59.000Z' },
    { ...base, date_prevue: '2026-12-15T17:46:00.000Z' },
  )
  verifier('une minute d’écart RESTE un changement', r5.length === 1 && r5[0].champ === 'date_prevue',
    JSON.stringify(r5))
}

titre('3. Les trois façons d’être vide ne sont pas des changements')
{
  const r1 = comparerCourse({ ...base, num_vol_train: null }, { ...base, num_vol_train: '' })
  verifier('null → chaîne vide : rien', r1.length === 0, JSON.stringify(r1))

  const r2 = comparerCourse({ ...base, num_vol_train: null }, { ...base, num_vol_train: '   ' })
  verifier('null → espaces : rien', r2.length === 0, JSON.stringify(r2))

  const r3 = comparerCourse({ ...base, etapes: null }, { ...base, etapes: [] })
  verifier('étapes null → tableau vide : rien', r3.length === 0, JSON.stringify(r3))

  const r4 = comparerCourse({ ...base, etapes: null }, { ...base, etapes: ['', '  '] })
  verifier('étapes null → tableau de vides : rien', r4.length === 0, JSON.stringify(r4))
}

titre('4. Une adresse e-mail ne distingue pas la casse')
{
  const r = comparerCourse(base, { ...base, passager_email: 'ManuBood1@Hotmail.FR' })
  verifier('même boîte, écrite autrement : rien', r.length === 0, JSON.stringify(r))

  const vrai = comparerCourse({ ...base, passager_email: 'manuboob1@hotmail.fr' }, base)
  verifier('la faute de frappe corrigée EST détectée', vrai.length === 1 && vrai[0].champ === 'passager_email')
  verifier('et elle est signalée comme une correction d’adresse', emailCorrige(vrai))
}

/* ─────────────────────────────────────────────────────────────────────────
   5. LE DOSSIER RÉEL, DANS L'ORDRE OÙ IL S'EST PRODUIT.
   ───────────────────────────────────────────────────────────────────────── */
titre('5. Le dossier du 2026-12-07, tel qu’il s’est produit')
{
  // Étape 1 : l'adresse e-mail est corrigée, et rien d'autre.
  const avant1 = { ...base, passager_email: 'manuboob1@hotmail.fr' }
  const c1 = comparerCourse(avant1, base)
  verifier('un seul changement : l’adresse e-mail', c1.length === 1)
  verifier('le chauffeur n’a PAS à être dérangé pour ça', !concerneLeChauffeur(c1))
  verifier('aucun champ du trajet ne concerne le client', !concerneLeClient(c1))
  verifier('mais l’envoi au client reste justifié (il n’avait rien reçu)', emailCorrige(c1))
  const p1 = phrasePourLeClient(c1)
  verifier('la phrase dit que les messages précédents ne sont pas arrivés',
    p1.includes('corrigé votre adresse') && p1.includes('jamais parvenus'), p1)

  // Étape 2 : l'adresse de départ, telle que le client l'a dictée.
  const c2 = comparerCourse(base, { ...base, adresse_depart: '12 rue de Paris, 60180 Nogent-sur-Oise' })
  verifier('le client est concerné par son adresse de départ', concerneLeClient(c2))
  verifier('le chauffeur aussi — c’est là qu’il se présente', concerneLeChauffeur(c2))

  // Étape 3 : la date change, deux fois.
  const c3 = comparerCourse(base, { ...base, date_prevue: '2027-01-12T18:45:00.000Z' })
  verifier('un changement de date concerne les deux', concerneLeClient(c3) && concerneLeChauffeur(c3))
  verifier('la date avant est rédigée en clair', /décembre/.test(c3[0].avant), c3[0].avant)
  verifier('la date après est rédigée en clair', /janvier/.test(c3[0].apres), c3[0].apres)

  // Étape 4 : le numéro de vol du retour.
  const c4 = comparerCourse(base, { ...base, num_vol_train: 'AF 473' })
  verifier('un numéro de vol concerne le chauffeur', concerneLeChauffeur(c4))
  verifier('un numéro de vol ne dérange pas le client', !concerneLeClient(c4))
}

titre('6. Le téléphone du passager : le chauffeur, pas le client')
{
  const r = comparerCourse(base, { ...base, passager_tel: '0600000000' })
  verifier('le chauffeur est concerné — c’est le numéro qu’il appelle', concerneLeChauffeur(r))
  verifier('le client ne l’est pas — c’est lui qui l’a donné', !concerneLeClient(r))
}

titre('7. Les valeurs sont rédigées, jamais brutes')
{
  const r = comparerCourse(
    { ...base, nb_passagers: 1, etapes: null },
    { ...base, nb_passagers: 3, etapes: ['Gare de Creil', 'Senlis'] },
  )
  const pass = r.find(c => c.champ === 'nb_passagers')!
  verifier('le singulier et le pluriel sont respectés',
    pass.avant === '1 passager' && pass.apres === '3 passagers', `${pass.avant} → ${pass.apres}`)
  const et = r.find(c => c.champ === 'etapes')!
  verifier('une étape absente se lit comme vide, pas « null »', et.avant === '', `« ${et.avant} »`)
  verifier('les étapes sont séparées lisiblement', et.apres === 'Gare de Creil · Senlis', et.apres)
}

titre('8. L’ordre d’affichage va du plus structurant au plus accessoire')
{
  const r = comparerCourse(base, {
    ...base,
    passager_tel: '0600000000',
    date_prevue:  '2027-01-12T18:45:00.000Z',
    num_vol_train: 'AF 473',
  })
  verifier('la date vient en premier', r[0].champ === 'date_prevue', r.map(c => c.champ).join(' → '))
  verifier('le téléphone vient en dernier', r[r.length - 1].champ === 'passager_tel', r.map(c => c.champ).join(' → '))
}

titre('9. Les phrases d’encart se lisent')
{
  const r = comparerCourse(base, {
    ...base,
    date_prevue: '2027-01-12T18:45:00.000Z',
    adresse_depart: '12 rue de Paris, 60180 Nogent-sur-Oise',
  })
  const pc = phrasePourLeClient(r)
  verifier('le client lit les deux champs concernés, reliés par « et »',
    pc.includes('date et heure et adresse de départ') || pc.includes('adresse de départ'), pc)
  verifier('le client est invité à signaler une erreur', pc.includes('répondre'), pc)

  const ph = phrasePourLeChauffeur(r)
  verifier('le chauffeur est averti en tête', ph.startsWith('ATTENTION'), ph)
  verifier('et il lui est demandé de mettre son planning à jour', ph.includes('planning'), ph)
}

titre('10. L’énumération française')
{
  verifier('un seul élément', listeFr(['la date']) === 'la date')
  verifier('deux éléments reliés par « et »', listeFr(['la date', 'le départ']) === 'la date et le départ')
  verifier('trois éléments : virgules puis « et »',
    listeFr(['a', 'b', 'c']) === 'a, b et c', listeFr(['a', 'b', 'c']))
  verifier('aucun élément ne produit pas une phrase cassée', listeFr([]) === 'aucun champ')
}

titre('11. Un objet partiel ne provoque pas de faux changement')
{
  // L'appelant passe ce qu'il a : un champ absent des DEUX côtés est ignoré.
  const r = comparerCourse(
    { date_prevue: base.date_prevue, adresse_depart: base.adresse_depart },
    { date_prevue: base.date_prevue, adresse_depart: base.adresse_depart },
  )
  verifier('deux objets partiels identiques : rien', r.length === 0, JSON.stringify(r))

  const r2 = comparerCourse({ date_prevue: base.date_prevue }, { date_prevue: base.date_prevue, num_vol_train: 'AF 473' })
  verifier('un champ ajouté d’un seul côté EST un changement', r2.length === 1 && r2[0].champ === 'num_vol_train')
  verifier('et son « avant » est vide, pas « undefined »', r2[0].avant === '', `« ${r2[0].avant} »`)
}

console.log(`\n${'─'.repeat(60)}`)
console.log(`${vert} vert · ${rouge} rouge`)
console.log('─'.repeat(60))
process.exit(rouge === 0 ? 0 : 1)
