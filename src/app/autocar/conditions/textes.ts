/**
 * Les deux textes contractuels de la plateforme autocar, écrits UNE fois.
 *
 * Les pages /autocar/conditions et /autocar/conditions-autocaristes les
 * rendent ; les formulaires enregistrent la VERSION acceptée. Le réglage
 * `autocar_plateforme.cgu_transporteur_version` doit valoir
 * VERSION_AUTOCARISTES — scripts/test-autocar-conditions.mts le vérifie, ainsi
 * que chaque chiffre écrit ici contre les réglages en base : une condition qui
 * ne décrit pas ce que fait le logiciel est une pratique trompeuse.
 *
 * Relus le 2026-12-01 dans le rôle d'un avocat (rapport dans le dépôt privé,
 * AUTOCAR.md, journal). Changer un texte, c'est changer sa version — et, pour
 * les autocaristes, prévenir 15 jours avant (règlement (UE) 2019/1150, art. 3 ;
 * article 15 de leurs conditions).
 *
 * Identité publique : Owise, e-mail, téléphone, SIRET et la commune, déjà
 * déclarée par identite-owise.ts. Jamais le nom de l'exploitant ni la rue
 * (règle de CLAUDE.md, test-identite-privee.mjs).
 *
 * PROJET À FAIRE RELIRE PAR UN AVOCAT avant l'ouverture au public.
 *
 * VERSION 2026-12-08 (les deux textes). Délai de réponse indicatif porté à
 * 48 heures pour TOUTES les demandes — décision de l'exploitant du jour :
 * pendant le lancement, il cherche lui-même les coordonnées de chaque
 * autocariste (le registre national n'en donne aucune), et 24 h n'était pas
 * tenable. Entrée en vigueur immédiate, sans le préavis de 15 jours dû aux
 * autocaristes : mesuré le jour même, AUCUN autocariste inscrit, AUCUNE
 * demande, AUCUNE offre — personne n'avait accepté la version précédente.
 * Dès qu'un autocariste est inscrit, ce raccourci n'est plus permis.
 */

/** Un paragraphe, une liste, ou un encadré (clause à rendre « très apparente », art. 48 CPC). */
export type Bloc = string | { liste: string[] } | { encadre: string }
export type Article = { titre: string; blocs: Bloc[] }
export type TexteContractuel = { titre: string; version: string; enVigueurLe: string; chapeau: string; articles: Article[] }

export const VERSION_CLIENTS = '2026-12-08'
export const VERSION_AUTOCARISTES = '2026-12-08'

/** Adresse de contact publique. Elle figure AUSSI en clair dans trois articles
 *  ci-dessous : les y remplacer par cette constante reste à faire, et ce n'est pas
 *  anodin — le contrôle des conditions compare des phrases entières. */
export const CONTACT_OWISE = 'owise.entreprise@gmail.com'

export const IDENTITE = 'Owise, entreprise individuelle immatriculée sous le SIRET 477 534 135 00041, établie à Saint-Maximin (60740), joignable à owise.entreprise@gmail.com et au 06 19 10 63 56 (ci-après « Owise »)'

const MODERATION = 'Owise est joignable, pour les utilisateurs comme pour les autorités, à owise.entreprise@gmail.com, en français. Toute personne peut y signaler une offre, un message ou un avis qu’elle estime illicite, en indiquant ce qui est en cause et pourquoi. Owise examine chaque signalement avec diligence et informe son auteur de la suite donnée. Owise retire ou refuse un contenu contraire à la loi ou aux présentes conditions ; elle en indique la raison à la personne concernée, qui peut la contester à la même adresse. Les messages joints aux offres sont filtrés automatiquement pour en écarter les coordonnées ; les avis sont examinés par une personne avant leur refus.'
const DIVISIBILITE = 'Si une clause des présentes conditions est déclarée nulle ou réputée non écrite, les autres clauses restent applicables.'
const NOTIFICATIONS = 'Les communications prévues par les présentes conditions sont faites par e-mail, à l’adresse indiquée lors de la demande ou de l’inscription, que chacun s’engage à maintenir à jour ; elles sont réputées reçues le jour de leur envoi, sauf preuve d’un échec de remise.'

/* ═══════════════════════════════ CLIENTS ═══════════════════════════════ */

export const CONDITIONS_CLIENTS: TexteContractuel = {
  titre: 'Conditions d’utilisation du service de mise en relation autocar',
  version: VERSION_CLIENTS,
  enVigueurLe: '8 décembre 2026',
  chapeau: 'Owise vous met en relation avec des autocaristes professionnels. Owise ne transporte pas, ne vend pas le voyage et ne l’encaisse pas : votre contrat de transport est conclu avec l’autocariste que vous choisissez, qui vous facture et que vous payez directement. Vous ne payez rien à Owise : elle est rémunérée par une commission que lui verse l’autocariste retenu, si le voyage a lieu (article 5).',
  articles: [
    {
      titre: '1. Qui édite le service',
      blocs: [
        `Le service est édité par ${IDENTITE}. Les mentions légales du site sont consultables sur la page « Mentions légales ».`,
        'Les présentes conditions s’appliquent à toute personne qui dépose une demande de transport par autocar sur owise.fr (ci-après « le client »), qu’elle agisse pour elle-même ou pour un groupe, une entreprise, une association ou une personne publique. Elles sont acceptées par une case à cocher au moment de l’envoi de la demande ; la version acceptée, la date, l’heure et l’adresse IP sont conservées.',
        'La personne qui dépose une demande ou accepte une offre au nom d’une entreprise, d’une association, d’un établissement scolaire ou d’une personne publique déclare être habilitée à l’engager. Une personne publique reste seule responsable du respect des règles de la commande publique qui s’appliquent à son achat : Owise n’agit pas pour son compte et n’organise aucune procédure de mise en concurrence au sens du Code de la commande publique.',
      ],
    },
    {
      titre: '2. Ce que fait Owise, et ce qu’elle ne fait pas',
      blocs: [
        'Owise fournit un service d’intermédiation en ligne : une place de marché en ligne au sens de l’article liminaire du Code de la consommation, soumise à l’article L.111-7 de ce code. Son rôle se limite à :',
        { liste: [
          'calculer et afficher une estimation indicative du prix de votre voyage (article 3) ;',
          'transmettre votre demande à des autocaristes dont elle a vérifié l’autorisation d’exercer (articles 4 et 6) ;',
          'vous présenter les offres qu’ils vous adressent, et transmettre votre choix à l’autocariste retenu.',
        ] },
        'Owise n’est ni transporteur, ni agence de voyages, ni mandataire du client ou de l’autocariste. Owise ne signe aucun contrat de transport et n’émet aucun titre de transport, ni au nom du client ni au nom de l’autocariste. Elle ne vend aucun voyage, aucun forfait touristique, aucun hébergement ni aucune autre prestation. Elle ne choisit pas l’autocariste à votre place, ne fixe pas son prix et ne donne aucune consigne sur l’exécution du transport.',
      ],
    },
    {
      titre: '3. L’estimation Owise',
      blocs: [
        'Dès que vous décrivez votre voyage, le site affiche une « estimation Owise ». Elle est calculée par Owise, seule, à partir du trajet mesuré par un service de cartographie, du nombre de passagers, des dates et horaires indiqués et des règles applicables aux conducteurs (temps de conduite et de repos, découché, péages, frais de route).',
        'Cette estimation est donnée à titre indicatif, éventuellement sous forme de fourchette. Elle n’est pas une offre, n’engage ni Owise ni aucun autocariste, et ne constitue pas le prix du voyage. Elle n’est pas communiquée aux autocaristes. Le prix est fixé librement par chaque autocariste dans son offre ; il peut être supérieur ou inférieur à l’estimation.',
        'L’estimation n’est pas disponible pour certains voyages (circuits, mise à disposition, trajets hors de France) : ils restent ouverts à la demande d’offres. La plateforme ne porte que sur le transport en autocar avec conducteur. Owise ne transmet pas de demande d’hébergement, de restauration, de visite ou d’autre prestation touristique, et un autocariste ne peut proposer, par la plateforme, qu’un prix de transport. S’il vous propose en outre d’autres prestations, il le fait hors de la plateforme, sous sa seule responsabilité, et il doit alors être immatriculé au registre des opérateurs de voyages et de séjours.',
      ],
    },
    {
      titre: '4. Votre demande',
      blocs: [
        'Déposer une demande est gratuit et ne vous engage à rien. Vous vous engagez à décrire votre voyage de manière exacte et complète : nombre de passagers (enfants et personnes à mobilité réduite compris), lieux, dates, horaires, bagages et besoins particuliers. Les offres sont établies sur cette base ; un écart peut conduire l’autocariste à modifier son prix ou à refuser le voyage.',
        'Owise transmet votre demande, sans vos coordonnées, à des autocaristes autorisés à transporter votre groupe : licence communautaire en cours de validité au registre national, et nombre de copies de licence suffisant pour les véhicules nécessaires. Quand l’autocariste est inscrit sur la plateforme, il doit aussi desservir votre département de départ. Pendant la phase de lancement, Owise sollicite elle-même, par e-mail ou par téléphone, des autocaristes qui remplissent ces conditions. Elle les choisit d’après leur proximité du lieu de départ et la taille de leur flotte, jamais d’après la commission qu’ils lui verseraient, qui est la même pour toutes les offres faites sur une même demande. Une demande reçoit au plus 6 offres, dans leur ordre d’arrivée. Les autocaristes sont invités à répondre dans un délai indicatif de 48 heures. Owise ne garantit ni le nombre d’offres, ni leur délai, ni qu’une offre vous sera faite.',
        'Si le groupe comprend des mineurs, vous l’indiquez dans la demande. Pour un transport organisé principalement pour des mineurs, la réglementation et le contrat type des services occasionnels mettent à la charge de l’organisateur du groupe des obligations que l’autocariste ne peut pas remplir à sa place : désigner des accompagnateurs, déclarer à l’avance le nombre de mineurs et d’accompagnateurs, tenir la liste des passagers, compter les enfants à chaque montée et à chaque descente. Owise ne contrôle ni les conducteurs, ni les accompagnateurs, ni l’encadrement du groupe.',
        'Une demande reste ouverte jusqu’au jour du départ ou jusqu’à ce que vous acceptiez une offre. Vous pouvez l’abandonner à tout moment avant d’avoir accepté une offre, sans frais. Si aucune offre ne vous convient ou si aucune ne vous parvient, vous n’êtes engagé envers personne et rien ne vous est dû ni réclamé.',
      ],
    },
    {
      titre: '5. Les offres, et comment elles sont classées',
      blocs: [
        'Chaque offre est établie par un autocariste, sous sa seule responsabilité. Elle indique sa raison sociale, son numéro SIREN, son prix toutes taxes comprises pour le voyage décrit dans votre demande, sa date limite de validité, ce que ce prix comprend et ne comprend pas, les modalités de paiement (acompte, solde, moyens de paiement acceptés) et les conditions d’annulation. Si l’autocariste n’indique pas de conditions d’annulation pour un voyage en France, l’offre affiche celles du contrat type (article 7) ; pour un voyage hors de France, il doit indiquer les siennes. Owise ne modifie ni le prix ni le contenu d’une offre.',
        'L’offre détaille son prix sur des lignes dont Owise impose la forme — car et conducteurs, péages, stationnements, repas et hébergement des conducteurs, autres frais prévus au programme — et dont l’autocariste fixe seul les montants ; le prix de l’offre est leur somme. Elle indique les équipements du car proposé, que l’autocariste s’engage à fournir. Elle peut être accompagnée de photos des cars de l’autocariste, qu’il garantit être les siennes.',
        'À côté de chaque offre, Owise affiche ce qu’elle a elle-même constaté sur l’autocariste : sa note moyenne et le nombre d’avis, le nombre de voyages notés « car conforme » et « prix respecté » par les clients (article 11), et son délai de réponse habituel, c’est-à-dire la valeur médiane du temps qu’il a mis à répondre aux demandes, affichée à partir de trois réponses. Ces indications ne modifient pas le classement décrit ci-dessous, sauf la note, qui ne sert qu’à départager des prix égaux.',
        'Lorsqu’un autocariste a communiqué son prix à Owise par téléphone, l’offre ne vous est présentée qu’après qu’il l’a lui-même confirmée par écrit, prix et conditions compris, par un lien personnel ; il peut la corriger à ce moment.',
        'Les offres sont classées par prix toutes taxes comprises croissant ; à prix égal, par note moyenne des avis lorsqu’il en existe ; puis par ordre d’arrivée. Aucun autocariste ne paie pour être mieux classé ou pour recevoir plus de demandes.',
        'Owise est rémunérée par une commission versée par l’autocariste que vous retenez, uniquement si le voyage a lieu. Pour une même demande, son taux est le même pour toutes les offres, quel qu’en soit le prix ; il ne joue aucun rôle dans le classement. L’autocariste fixe librement son prix et peut tenir compte de cette commission.',
      ],
    },
    {
      titre: '6. Ce qu’Owise vérifie',
      blocs: [
        'Avant de transmettre une demande à un autocariste, Owise vérifie au registre national des entreprises de transport public routier de personnes, tenu par l’État, qu’il est titulaire d’une licence communautaire en cours de validité et que son nombre de copies de licence permet le nombre de véhicules nécessaires. Owise relit ce registre à ses mises à jour, en principe deux fois par semaine, et ne transmet aucune demande lorsque sa dernière lecture date de plus de sept jours. Un autocariste qui n’y figure plus est suspendu de la plateforme.',
        'Avant que vous puissiez accepter son offre, l’autocariste doit avoir remis à Owise une attestation d’assurance de responsabilité civile valable jusqu’au jour du retour. Owise contrôle que ce document est complet, à son nom et en cours de validité. Elle ne contrôle pas les garanties souscrites, ni que l’assureur n’a pas résilié le contrat depuis.',
        'Ces vérifications portent sur des documents et sur un registre public, à une date donnée. Owise y apporte le soin d’un professionnel diligent, mais elles ne valent pas garantie de la qualité du service, de l’état des véhicules, de la qualification des conducteurs ni du respect, par l’autocariste, de ses obligations le jour du voyage.',
      ],
    },
    {
      titre: '7. Accepter une offre : la conclusion du contrat de transport',
      blocs: [
        'Avant d’accepter, vous voyez le récapitulatif de l’offre : l’autocariste et son numéro SIREN, le voyage, le prix toutes taxes comprises et ce qu’il comprend, la date limite de validité, les modalités et moyens de paiement et les conditions d’annulation. Vous acceptez l’offre en cliquant sur le bouton « Accepter l’offre de [nom de l’autocariste] — commande avec obligation de paiement ».',
        'Ce clic conclut le contrat de transport directement entre vous et l’autocariste, aux conditions de l’offre telles qu’elles vous ont été présentées. Aucun autre document à signer n’est nécessaire pour que le contrat existe. L’autocariste vous adresse ensuite sa facture, ou sa demande d’acompte, et les informations pratiques du voyage ; il ne peut pas modifier le prix ni les conditions de l’offre sans votre accord. Owise n’est pas partie à ce contrat. Vous et l’autocariste convenez expressément que le contrat est formé par cette acceptation, et non par le versement d’un acompte : le contrat type rappelé à l’article 7 ne s’applique qu’à défaut de stipulations écrites contraires, et la règle qui y subordonne la conclusion au paiement de 30 % est ainsi écartée.',
        'Les autres offres cessent alors d’être disponibles, et Owise informe les autocaristes concernés qu’ils n’ont pas été retenus. Vous recevez par e-mail une confirmation qui reprend l’offre acceptée et ses conditions.',
        'Vos coordonnées (nom, e-mail, téléphone) sont alors transmises à l’autocariste retenu, et les siennes vous sont transmises, pour que vous organisiez ensemble le voyage.',
        'Le contrat de transport de passagers est exclu des règles de la vente à distance, et donc du droit de rétractation, sauf l’obligation d’information prévue à l’article L.221-14 du Code de la consommation (article L.221-2, 9°, du même code). Les conditions d’annulation et de modification sont celles de l’offre de l’autocariste. Si l’offre n’en prévoit pas et que le voyage a lieu en France, ce sont celles du contrat type applicable aux services occasionnels collectifs de transports publics routiers de personnes (annexe I à l’article D.3112-3 du Code des transports). En particulier, l’annulation de votre fait peut vous faire perdre de 30 % à 100 % du prix selon sa date, et elle doit être notifiée par lettre recommandée avec avis de réception. Lorsque le contrat type ne peut pas s’appliquer — voyage hors de France, ou itinéraire que nous ne mesurons pas de bout en bout, comme un circuit ou une mise à disposition — l’autocariste doit indiquer ses propres conditions d’annulation, et son offre ne vous est présentée que s’il l’a fait : vous les lisez donc toujours avant d’accepter.',
      ],
    },
    {
      titre: '8. Le paiement',
      blocs: [
        'Vous payez l’autocariste directement, selon les modalités de son offre (acompte, solde, moyen de paiement). Il vous remet sa facture.',
        'Owise ne vous facture rien et n’encaisse jamais le prix d’un voyage. Owise ne vous demandera jamais de lui payer un voyage, ni de payer sur un compte autre que celui de l’autocariste. Avant tout virement, vérifiez que le nom du titulaire du compte correspond à la raison sociale de l’autocariste indiquée dans votre confirmation ; votre banque vous signale une non-concordance. Si l’on vous demande un paiement à un autre nom, ou si les coordonnées de paiement changent par simple e-mail, ne payez pas et prévenez Owise à owise.entreprise@gmail.com ou au 06 19 10 63 56.',
      ],
    },
    {
      titre: '9. L’exécution du voyage',
      blocs: [
        'L’autocariste est seul responsable de l’exécution du transport : véhicule, conducteurs, respect des temps de conduite et de repos, sécurité, assurance des passagers, horaires, ainsi que de toute modification, annulation, réclamation ou indemnisation liée au voyage.',
        'Au plus tard la veille du départ, l’autocariste indique à Owise le prénom du conducteur, l’immatriculation du car et un numéro joignable le jour même, et le cas échéant le lieu précis de prise en charge. Owise vous les transmet par e-mail et sur votre page privée, ainsi que toute modification. Si l’autocariste ne les a pas donnés la veille, Owise le relance et cherche à le joindre ; elle ne peut toutefois pas garantir qu’il exécutera le voyage.',
        'Toute réclamation relative au voyage est à adresser à l’autocariste. Owise peut, à votre demande, la lui transmettre et vous aider à le joindre, sans que cela l’engage. En cas de litige non résolu, vous pouvez recourir au médiateur de la consommation dont l’autocariste doit vous communiquer les coordonnées.',
      ],
    },
    {
      titre: '10. La responsabilité d’Owise',
      blocs: [
        'Owise répond de l’exécution de ses propres obligations : calculer et afficher l’estimation conformément à l’article 3, transmettre fidèlement votre demande et votre choix, procéder avec diligence aux vérifications décrites à l’article 6, et protéger vos données. Ces obligations sont des obligations de moyens.',
        'Owise ne répond pas de l’exécution du transport, des engagements de l’autocariste, ni des agissements frauduleux d’un tiers qui usurperait l’identité d’un autocariste, sauf si elle a manqué à ses propres obligations. Rien dans les présentes conditions ne prive le client consommateur ou non professionnel des droits que la loi lui reconnaît.',
      ],
    },
    {
      titre: '11. Les avis',
      blocs: [
        'À partir du lendemain du retour, votre page privée vous propose de dire si le voyage a eu lieu, si le car était celui promis et si vous avez payé le prix de l’offre sans supplément imprévu, puis de noter l’autocariste de 1 à 5 et, si vous le souhaitez, le conducteur. Seul le client qui a accepté l’offre sur la plateforme peut répondre, une fois par voyage et après la date de retour : c’est ainsi qu’Owise contrôle que l’avis vient d’un client réel. Aucune contrepartie n’est accordée pour un avis. Votre réponse sur la réalisation du voyage sert aussi au constat prévu avec l’autocariste.',
        'Owise publie ces avis sous forme de chiffres, à côté des offres de l’autocariste : note moyenne et nombre d’avis, nombre de voyages notés « car conforme » et « prix respecté ». Votre commentaire écrit n’est pas publié ; il sert à Owise à traiter les difficultés signalées. Owise ne modifie pas un avis et n’en retire aucun en raison de sa note. Les avis sont conservés trois ans après le voyage. L’autocariste concerné peut signaler gratuitement à Owise un doute motivé sur l’authenticité d’un avis ; Owise l’examine et informe l’auteur de la suite donnée.',
        'La note moyenne d’un autocariste peut départager des offres de même prix (article 5). À partir de trois avis, une moyenne inférieure à 4 sur 5 conduit Owise à examiner le maintien de cet autocariste sur la plateforme.',
      ],
    },
    {
      titre: '12. Vos données personnelles',
      blocs: [
        'Le responsable du traitement est Owise, dont les coordonnées figurent à l’article 1. Pour toute question ou pour exercer vos droits : owise.entreprise@gmail.com.',
        'Ce qu’Owise traite, pourquoi et sur quelle base :',
        { liste: [
          'votre demande (identité, coordonnées, qualité dans laquelle vous agissez, description du voyage), pour la transmettre aux autocaristes, vous présenter leurs offres et transmettre votre choix ; base : l’exécution des présentes conditions ;',
          'l’horodatage, l’adresse IP et la version des conditions acceptées, l’estimation et les offres affichées, pour prouver ce qui a été proposé et accepté ; base : l’intérêt légitime d’Owise à se ménager la preuve ;',
          'les invitations à donner un avis, et vos avis, pour informer les autres clients ; base : l’intérêt légitime d’Owise ; vous pouvez vous opposer aux invitations à tout moment ;',
          'les pièces comptables, pour respecter les obligations comptables et fiscales d’Owise ; base : l’obligation légale.',
        ] },
        'Avant votre choix, les autocaristes reçoivent la description du voyage, sans vos coordonnées. Après votre choix, seul l’autocariste retenu reçoit vos nom, e-mail et téléphone ; il les traite alors sous sa propre responsabilité, pour l’exécution du voyage. Owise recourt à des prestataires techniques (hébergement du site et de la base de données, envoi des e-mails, cartographie) qui n’agissent que sur ses instructions. Certains peuvent traiter des données hors de l’Union européenne ; ces transferts sont encadrés par une décision d’adéquation de la Commission européenne ou par ses clauses contractuelles types.',
        'Les informations du conducteur et du car transmises la veille du départ sont effacées 30 jours après le retour. Les demandes restées sans suite sont conservées trois ans après leur dernier échange, puis supprimées. Les demandes qui ont abouti à un contrat et les éléments de preuve sont conservés cinq ans après le voyage. Les pièces comptables sont conservées dix ans.',
        'Vous disposez des droits d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité, en écrivant à owise.entreprise@gmail.com, ainsi que du droit d’introduire une réclamation auprès de la CNIL (www.cnil.fr). Les champs marqués comme obligatoires dans le formulaire sont nécessaires au traitement de votre demande ; sans eux, elle ne peut pas être transmise. Owise ne prend aucune décision fondée exclusivement sur un traitement automatisé qui produirait des effets juridiques à votre égard.',
      ],
    },
    {
      titre: '13. Preuve',
      blocs: [
        'Les enregistrements informatiques d’Owise (demande, estimation affichée, offres, horodatage des acceptations, version des conditions acceptée) sont conservés dans des conditions raisonnables de sécurité. Ils sont admis comme preuve des échanges intervenus sur la plateforme, sauf preuve contraire, que le client peut rapporter par tout moyen.',
      ],
    },
    {
      titre: '14. Modification des conditions, cession',
      blocs: [
        'Owise peut modifier les présentes conditions. Chaque version est datée. La version applicable à une demande est celle que vous avez acceptée en la déposant.',
        'Owise peut transférer l’exploitation du service à une autre personne, notamment à une société qu’elle contrôle, à condition que ce transfert ne diminue pas vos droits ; vous en êtes informé par e-mail.',
      ],
    },
    {
      titre: '15. Signalements, dispositions générales, droit applicable et litiges',
      blocs: [
        MODERATION,
        NOTIFICATIONS,
        DIVISIBILITE,
        'Les présentes conditions sont rédigées en français et soumises au droit français. Pour toute réclamation concernant le service d’Owise, écrivez à owise.entreprise@gmail.com ; Owise vous répond dans les meilleurs délais.',
        'À défaut d’accord, le litige est porté devant la juridiction compétente selon les règles de droit commun. Le client consommateur peut saisir, à son choix, l’une des juridictions territorialement compétentes en vertu du Code de procédure civile ou celle du lieu où il demeurait au moment de la conclusion du contrat ou de la survenance du fait dommageable (article R.631-3 du Code de la consommation).',
      ],
    },
  ],
}

/* ═════════════════════════════ AUTOCARISTES ════════════════════════════ */

export const CONDITIONS_AUTOCARISTES: TexteContractuel = {
  titre: 'Conditions d’utilisation de la plateforme par les autocaristes',
  version: VERSION_AUTOCARISTES,
  enVigueurLe: '8 décembre 2026',
  chapeau: 'Vous recevez gratuitement des demandes de transport de groupes. Vous fixez seul votre prix et vos conditions ; le client contracte et paie directement chez vous. Owise perçoit une commission, au taux affiché avant votre réponse, uniquement si le client vous choisit et que le voyage a lieu.',
  articles: [
    {
      titre: '1. Parties et objet',
      blocs: [
        `Les présentes conditions sont conclues entre ${IDENTITE}, et l’entreprise de transport public routier de personnes qui les accepte (ci-après « l’autocariste »), agissant à des fins professionnelles.`,
        'Elles définissent les conditions dans lesquelles Owise transmet à l’autocariste des demandes de transport de groupes déposées par des clients sur owise.fr, et la commission due à Owise. Elles constituent les conditions générales d’un service d’intermédiation en ligne au sens du règlement (UE) 2019/1150 du 20 juin 2019.',
        'Elles sont acceptées par une case à cocher lors de l’inscription, de la réponse à une demande ou de la confirmation d’un prix ; la version acceptée, la date, l’heure et l’adresse IP sont conservées. Elles sont rédigées en français et restent consultables à tout moment, sans connexion, sur owise.fr/autocar/conditions-autocaristes.',
        'Owise ne diffuse pas les offres des autocaristes par d’autres canaux que la plateforme et n’exploite aucun programme d’affiliation. L’autocariste conserve tous ses droits sur ses marques, logos et contenus ; il autorise seulement Owise à afficher sa raison sociale, son SIREN, son numéro d’inscription au registre, les photos de ses cars qu’il dépose et les indicateurs décrits à l’article 6, pour présenter ses offres.',
      ],
    },
    {
      titre: '2. Indépendance de l’autocariste et liberté de prix',
      blocs: [
        'L’autocariste exerce en entreprise indépendante. Il fixe librement et seul ses prix et ses conditions de vente. L’estimation affichée par Owise au client est calculée par Owise, seule, à titre indicatif ; elle n’est ni un prix conseillé, ni un prix minimum ou maximum, ni une référence que l’autocariste serait tenu de suivre.',
        'L’autocariste est libre de répondre ou non à une demande, de la refuser ou de proposer le prix qu’il veut, sans aucune conséquence sur son accès à la plateforme, son classement ou le nombre de demandes qui lui sont transmises.',
        'Owise ne donne à l’autocariste aucune consigne sur l’exécution du transport. Aucune exclusivité n’est demandée : l’autocariste reste libre de travailler avec d’autres plateformes et avec sa propre clientèle.',
        'Owise ne communique jamais à un autocariste, ni par écrit ni oralement, l’estimation qu’elle a calculée pour le client, l’identité des autres autocaristes sollicités, ni le contenu ou le prix de leurs offres. Elle ne lui communique aucune statistique de prix issue des offres d’autres autocaristes.',
      ],
    },
    {
      titre: '3. Conditions d’accès',
      blocs: [
        'Peut accéder à la plateforme l’entreprise qui, à l’inscription puis pendant toute la durée de sa participation :',
        { liste: [
          'est inscrite au registre des entreprises de transport public routier de personnes et titulaire d’une licence communautaire en cours de validité ; le nombre de copies conformes détermine le nombre de véhicules qu’elle peut engager simultanément sur une demande ;',
          'est couverte par une assurance de responsabilité civile adaptée au transport de personnes, dont elle remet l’attestation en cours de validité ;',
          'remet un extrait d’immatriculation de moins de trois mois et une attestation de vigilance URSSAF en cours de validité ; Owise peut subordonner la transmission des demandes à leur remise ;',
          'a accepté la version en vigueur des présentes conditions.',
        ] },
        'Owise vérifie l’inscription au registre à l’inscription, puis à chaque mise à jour du registre national, et les attestations remises. L’autocariste garantit l’exactitude des informations et documents fournis et informe Owise sans délai, et au plus tard sous 48 heures, de toute suspension ou retrait de licence, de toute résiliation ou suspension d’assurance et de toute procédure collective le concernant.',
        'Owise peut vérifier l’identité de l’autocariste et le pouvoir de la personne qui l’inscrit, notamment en le contactant par des coordonnées tirées d’une source officielle (registre, annuaire des entreprises, site internet de l’entreprise), et refuser ou suspendre l’inscription tant que cette vérification n’a pas abouti. La personne qui accepte les présentes conditions déclare avoir le pouvoir d’engager l’entreprise. L’autocariste se fait payer par ses clients sur un compte ouvert à son nom.',
      ],
    },
    {
      titre: '4. Transmission des demandes',
      blocs: [
        'Owise transmet une demande à l’autocariste lorsqu’il est autorisé à l’exécuter (licence valide, capacité suffisante) et, s’il s’est inscrit en ligne, lorsqu’elle part d’un département qu’il a déclaré. Pendant la phase de lancement, Owise peut aussi transmettre une demande par e-mail ou par téléphone à un autocariste inscrit au registre qui ne s’est pas encore inscrit sur la plateforme ; celui-ci n’est engagé par les présentes conditions que s’il les accepte en répondant.',
        'La demande est transmise sans les coordonnées du client. L’autocariste est invité à répondre dans un délai indicatif de 48 heures. Owise ne garantit aucun volume de demandes.',
        'Les informations d’une demande sont confidentielles. L’autocariste ne les utilise que pour établir son offre et ne les communique à personne, sauf à ses préposés qui en ont besoin.',
      ],
    },
    {
      titre: '5. L’offre de l’autocariste',
      blocs: [
        'L’offre est faite par l’autocariste au client, en son nom et sous sa seule responsabilité. Elle indique un prix toutes taxes comprises qui couvre la totalité du voyage tel que décrit dans la demande (conducteurs, carburant, péages, stationnements prévisibles, repas et hébergement des conducteurs) et une date limite de validité qui ne peut dépasser le jour du départ. L’autocariste y indique, dans les champs prévus à cet effet, ce que l’offre comprend et ne comprend pas et le tarif des dépassements éventuels, les modalités de paiement (acompte, solde, moyens de paiement acceptés) et ses conditions d’annulation et de modification. S’il n’indique pas de conditions d’annulation pour un voyage en France, l’offre est faite aux conditions du contrat type applicable aux services occasionnels collectifs de transports publics routiers de personnes, que la plateforme affiche au client ; pour un voyage hors de France, il doit indiquer les siennes. En cas de contradiction avec d’autres conditions de vente, les mentions de l’offre l’emportent.',
        'L’autocariste répartit son prix sur les lignes que la plateforme lui présente — car et conducteurs, péages, stationnements, repas et hébergement des conducteurs, autres frais prévus au programme. Il en fixe seul les montants ; le prix de l’offre est leur somme, et aucun frais prévisible ne peut s’y ajouter ensuite. Il coche les équipements du car proposé et s’engage à fournir un car qui les possède. Les photos qu’il dépose montrent ses propres véhicules ; il garantit en détenir les droits et qu’aucune personne n’y est reconnaissable. Owise peut retirer une photo qui ne respecte pas ces règles.',
        'L’offre ne porte que sur le transport, conducteurs et frais de route compris. Elle ne peut comprendre ni hébergement des passagers, ni repas, ni entrée, ni autre service touristique. L’autocariste qui propose de telles prestations au client le fait en dehors de la plateforme, sous sa seule responsabilité, et doit alors être immatriculé au registre des opérateurs de voyages et de séjours (article L.211-18 du Code du tourisme).',
        'Pendant sa validité, l’offre engage l’autocariste envers le client : si le client l’accepte, le contrat de transport est conclu à ce moment, aux conditions de l’offre, et l’autocariste exécute le voyage au prix et aux conditions de son offre, sans pouvoir subordonner le contrat à la signature d’un autre document ni au versement d’un acompte — les présentes conditions, acceptées par vous et portées à la connaissance du client avant son clic, valent stipulation écrite contraire au sens du contrat type, dont la règle de formation à l’acompte de 30 % est écartée. Il peut retirer son offre tant qu’elle n’a pas été acceptée.',
        'Les textes de l’offre ne peuvent contenir ni adresse e-mail, ni numéro de téléphone, ni adresse de site internet, ni aucune invitation à traiter en dehors de la plateforme. Owise filtre automatiquement ces mentions et refuse l’offre qui en contient.',
        'Lorsque l’autocariste communique son prix à Owise par téléphone, Owise l’enregistre et lui adresse un lien personnel. Le prix et les conditions ne sont présentés au client qu’après que l’autocariste les a confirmés ou corrigés par ce lien. Cette confirmation, son horodatage et l’adresse IP sont conservés et valent offre écrite de l’autocariste.',
      ],
    },
    {
      titre: '6. Choix des autocaristes et classement des offres',
      blocs: [
        'Une demande est transmise aux autocaristes qui remplissent les conditions de l’article 4. Pendant la phase de lancement, Owise choisit les autocaristes qu’elle sollicite d’après leur proximité du lieu de départ et la taille de leur flotte. Une demande reçoit au plus 6 offres, dans leur ordre d’arrivée ; au-delà, l’autocariste est prévenu que la demande est complète.',
        'Les offres sont présentées au client par prix toutes taxes comprises croissant ; à prix égal, par note moyenne des avis clients lorsqu’il en existe ; puis par ordre d’arrivée. Le prix est le critère déterminant, la note et l’ordre d’arrivée ne servant qu’à départager des prix égaux. Ces paramètres sont les seuls utilisés. Aucune rémunération ne permet d’améliorer son classement ni de recevoir davantage de demandes. Owise ne dépose elle-même aucune offre sur la plateforme.',
        'À côté de chaque offre, Owise affiche aussi des indicateurs qu’elle mesure : la note moyenne et le nombre d’avis, le nombre de voyages notés « car conforme » et « prix respecté » par les clients, et le délai de réponse habituel de l’autocariste (valeur médiane du temps écoulé entre la transmission d’une demande et son offre, ou la confirmation de son prix donné par téléphone), affiché à partir de trois réponses. Hormis la note, qui départage les prix égaux, ces indicateurs n’interviennent pas dans le classement.',
      ],
    },
    {
      titre: '7. Le contrat de transport',
      blocs: [
        'Le contrat de transport est conclu directement entre le client et l’autocariste lorsque le client accepte son offre. Owise n’y est pas partie. L’autocariste est le seul vendeur et le seul exécutant du voyage. Il facture le client, encaisse lui-même le prix, et ne demande jamais au client de payer Owise.',
        'Avant que le client puisse accepter son offre, l’autocariste doit avoir remis à Owise une attestation d’assurance de responsabilité civile valable jusqu’au jour du retour.',
        'L’autocariste exécute le voyage avec ses propres véhicules et conducteurs. Il ne le confie à un autre transporteur public routier de personnes, titulaire d’une licence communautaire, qu’avec l’accord préalable du client, que le contrat type impose déjà et que les présentes conditions exigent par écrit. Il reste alors seul responsable envers le client.',
        'Au plus tard la veille du départ, l’autocariste indique à Owise, par le lien personnel qu’il reçoit après l’acceptation, le prénom du conducteur, l’immatriculation du car, un numéro de téléphone joignable le jour du voyage et, le cas échéant, le lieu précis de prise en charge. Il signale par le même lien toute modification. Owise transmet ces informations au client. Le prénom suffit : l’autocariste n’indique ni le nom de famille ni les coordonnées personnelles du conducteur, et l’informe de cette transmission.',
        'Il respecte l’ensemble de la réglementation applicable au transport de personnes, notamment en matière de licence, de véhicules, de temps de conduite et de repos, de sécurité, d’accessibilité et de transport d’enfants. Lorsque la demande signale des mineurs, il rappelle au client les obligations que le contrat type met à la charge de l’organisateur du groupe et s’assure, avant le départ, que les conditions de sécurité du transport d’enfants sont réunies.',
      ],
    },
    {
      titre: '8. La commission',
      blocs: [
        'Pour chaque voyage dont le client a accepté l’offre sur la plateforme et qui a lieu, même partiellement, l’autocariste doit à Owise une commission égale au taux applicable multiplié par le prix toutes taxes comprises de l’offre acceptée. Si le prix est modifié d’un commun accord entre le client et l’autocariste pour le même voyage, l’autocariste en informe Owise et la commission est calculée sur le prix modifié. Si le voyage n’est exécuté qu’en partie et que l’autocariste rembourse ou ne facture pas une partie du prix, la commission est calculée sur le prix qu’il conserve, sur présentation de la facture rectificative ou de l’avoir remis au client. Les sommes que le client verse pour réparer un dommage ou une dégradation, et les indemnités d’annulation, n’entrent pas dans le calcul.',
        'Le taux par défaut est de 20 %. Owise peut appliquer un taux différent selon le département de départ ou le type de voyage ; la grille des taux, lorsqu’il en existe une, est publiée dans l’espace de l’autocariste. Le taux applicable à une offre est celui de la grille au moment où l’offre est déposée ou confirmée ; il est affiché à l’autocariste avant qu’il ne réponde et ne change plus ensuite. Toute hausse d’un taux est notifiée par e-mail au moins 15 jours avant de s’appliquer, dans les conditions de l’article 15 ; une baisse peut s’appliquer immédiatement.',
        'Pour une même demande, le taux est identique quel que soit le prix proposé et quel que soit l’autocariste.',
        'Aucune commission n’est due si le voyage n’a pas lieu, quelle qu’en soit la cause, ni pour une demande restée sans suite. L’inscription, la réception des demandes et le dépôt d’offres sont gratuits.',
        'Les montants de commission s’entendent hors taxe ; la taxe sur la valeur ajoutée s’y ajoute lorsque Owise en est redevable. À la date de la présente version, Owise bénéficie de la franchise en base de TVA (article 293 B du Code général des impôts) : ses factures portent la mention « TVA non applicable, article 293 B du CGI ». Si Owise devient redevable de la TVA, l’autocariste en est informé par e-mail, et la commission est majorée de la TVA au taux en vigueur pour les voyages dont le constat intervient après ce changement.',
      ],
    },
    {
      titre: '9. Constat du voyage, facturation et paiement',
      blocs: [
        'Après la date de retour, Owise demande à l’autocariste, par e-mail, si le voyage a eu lieu ; le client peut être interrogé de la même façon. Si aucun des deux n’a répondu, Owise relance l’autocariste au plus tard le cinquième jour après la date de retour. À défaut de réponse de l’un comme de l’autre dans un délai de 7 jours après la date de retour, le voyage est réputé avoir eu lieu, sauf preuve contraire apportée par l’autocariste ; cette preuve peut être apportée jusqu’à l’échéance de la facture et entraîne alors son annulation.',
        'Lorsque l’autocariste et le client font des déclarations contraires, Owise en informe les deux parties ; la commission n’est ni facturée ni exigible tant que le point n’a pas été éclairci. L’autocariste qui déclare que le voyage n’a pas eu lieu en indique la raison et, si un acompte a été versé, son sort.',
        'Owise émet alors sa facture de commission, adressée par e-mail. Elle est payable par virement dans un délai de 30 jours à compter de sa date d’émission, sans escompte pour paiement anticipé.',
        'Tout retard de paiement entraîne de plein droit, dès le lendemain de l’échéance et sans rappel préalable, des pénalités de retard au taux d’intérêt appliqué par la Banque centrale européenne à son opération de refinancement la plus récente, majoré de 10 points, le taux en vigueur au 1er janvier s’appliquant au premier semestre et celui en vigueur au 1er juillet au second (article L.441-10 du Code de commerce), ainsi qu’une indemnité forfaitaire pour frais de recouvrement de 40 € (article D.441-5 du même code). Si les frais de recouvrement exposés sont supérieurs, Owise peut demander une indemnisation complémentaire sur justification. Owise peut suspendre la transmission de nouvelles demandes tant qu’une facture échue reste impayée, après en avoir informé l’autocariste conformément à l’article 12.',
      ],
    },
    {
      titre: '10. Clients présentés par Owise',
      blocs: [
        'Un client est « présenté par Owise » lorsque sa demande a été transmise à l’autocariste par la plateforme, sauf si l’autocariste établit, par une facture, un devis ou un échange écrit antérieur à cette transmission, qu’il était déjà en relation avec ce client pour ce voyage.',
        'Pendant douze mois à compter de la première transmission d’une demande d’un client présenté par Owise, l’autocariste s’interdit de conclure avec ce client, en dehors de la plateforme, le voyage objet de cette demande, et de l’inciter à renoncer à l’offre faite sur la plateforme pour traiter ce voyage directement. Il reste libre de répondre à toute autre sollicitation de ce client, pour tout autre voyage.',
        'Tout voyage objet d’une demande transmise par Owise et conclu en dehors de la plateforme pendant cette période donne lieu à la commission prévue à l’article 8, calculée sur le prix effectivement convenu, comme si l’offre avait été acceptée sur la plateforme. L’autocariste informe Owise de tout voyage de ce type.',
        'Cette règle a pour seul motif de rémunérer le travail d’Owise lorsqu’il a abouti : la mise en relation est gratuite pour le client comme pour l’autocariste, et la commission en est la seule contrepartie. Elle ne limite ni les prix ni les conditions que l’autocariste pratique ailleurs, et ne porte que sur le voyage que la plateforme lui a fait connaître.',
      ],
    },
    {
      titre: '11. Données',
      blocs: [
        'Avant l’acceptation de son offre, l’autocariste ne reçoit aucune donnée personnelle du client. Après acceptation, il reçoit le nom, l’e-mail et le téléphone du client qui l’a choisi. Il les traite en qualité de responsable de traitement indépendant, pour l’exécution du voyage uniquement, dans le respect du règlement (UE) 2016/679, et ne les utilise pas à des fins de prospection sans le consentement du client lorsque la loi l’exige.',
        'L’autocariste a accès, dans son espace, aux demandes qui lui sont transmises, à ses propres offres et à leur état. Il n’a accès ni aux données d’un client qui ne l’a pas choisi, ni à celles des autres autocaristes. Owise conserve les données de la plateforme (demandes, offres, estimations, échanges, avis) et peut les utiliser, sous une forme agrégée qui ne permet d’identifier ni un autocariste ni un client, pour améliorer son service et son estimation. Owise ne cède ni ne communique ces données à des tiers, sauf à ses prestataires techniques agissant sur ses instructions et aux autorités qui les demandent légalement. Après la fin de sa participation, l’autocariste peut obtenir, sur demande dans les trois mois, l’export de ses offres, avis et factures ; il n’a plus accès à son espace.',
        'Obligations fiscales. Owise peut être tenue de déclarer chaque année à l’administration fiscale l’identité de l’autocariste et les sommes qu’il a perçues pour les voyages conclus par la plateforme (articles 1649 ter A et suivants du Code général des impôts). L’autocariste fournit à Owise, à l’inscription et sur demande, son numéro SIREN, l’adresse de son siège, son numéro de TVA intracommunautaire s’il en a un, et toute autre information requise pour ces déclarations ; à défaut, Owise peut suspendre la transmission des demandes. Owise lui adresse chaque année une copie des informations déclarées. À chaque offre acceptée, Owise rappelle à l’autocariste qu’il lui appartient de déclarer ses revenus et de s’acquitter des impôts et cotisations dont il est redevable, avec un lien vers impots.gouv.fr et urssaf.fr (article 242 bis du Code général des impôts).',
        'Données personnelles de l’autocariste. Owise traite les données de l’autocariste et des personnes qui agissent pour lui (identité, coordonnées professionnelles, inscription au registre, documents remis, offres, horodatages et adresses IP, avis, factures) pour gérer sa participation, transmettre les demandes, prouver les offres et acceptations, facturer les commissions et respecter ses obligations fiscales. Les bases de ces traitements sont l’exécution des présentes conditions, l’intérêt légitime d’Owise à se ménager la preuve et à développer la plateforme, et ses obligations légales. Certaines données sont tirées du registre national des entreprises de transport public routier de personnes et de l’annuaire des entreprises. Owise recourt à des prestataires techniques (hébergement du site et de la base de données, envoi des e-mails, encaissement) qui n’agissent que sur ses instructions ; certains peuvent traiter des données hors de l’Union européenne, et ces transferts sont encadrés par une décision d’adéquation de la Commission européenne ou par ses clauses contractuelles types. Ces données sont conservées pendant la participation, puis cinq ans, ou dix ans pour les pièces comptables ; les informations du conducteur et du car données pour un voyage sont effacées 30 jours après le retour. Les personnes concernées disposent des droits d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité, en écrivant à owise.entreprise@gmail.com, et du droit d’introduire une réclamation auprès de la CNIL. L’autocariste sollicité pendant la phase de lancement peut à tout moment demander à ne plus l’être.',
      ],
    },
    {
      titre: '12. Suspension et exclusion',
      blocs: [
        'Owise peut restreindre ou suspendre l’accès d’un autocariste à la plateforme, par une décision motivée qui lui est adressée par écrit au plus tard au moment où elle prend effet, dans les cas suivants :',
        { liste: [
          'il ne figure plus au registre ou sa licence n’est plus valide : la suspension est automatique, et levée automatiquement dès que le registre le fait de nouveau apparaître ;',
          'une pièce exigée à l’article 3 est expirée ou n’a pas été remise, ou une information exigée à l’article 11 n’a pas été fournie ;',
          'une facture de commission est échue et impayée ;',
          'un incident sérieux touchant à la sécurité des passagers est porté à la connaissance d’Owise : la suspension est alors provisoire, le temps d’examiner les faits avec l’autocariste, et ne peut excéder 30 jours sans décision motivée ;',
          'il a fourni une information ou un document inexact, ou commis une fraude ;',
          'il a manqué aux articles 4, 5, 7, 10 ou 11.',
        ] },
        'La décision indique les faits précis qui la fondent et, s’il y a lieu, le contenu des signalements reçus.',
        'Lorsque, à partir de trois avis, sa note moyenne est inférieure à 4 sur 5, Owise examine son maintien, l’invite à présenter ses observations et peut mettre fin à sa participation.',
        'La fin de la participation d’un autocariste lui est notifiée par écrit, avec ses motifs, au moins 30 jours à l’avance, sauf lorsqu’Owise y est tenue par une obligation légale ou réglementaire, en cas de manquements répétés aux présentes conditions, ou pour une raison impérieuse tenant à la sécurité des passagers. Dans tous les cas, l’autocariste peut demander des explications et contester la décision à l’adresse indiquée à l’article 16 ; Owise lui répond par écrit.',
        'Les voyages dont l’offre a été acceptée avant la suspension ou l’exclusion sont exécutés, et les commissions correspondantes restent dues.',
      ],
    },
    {
      titre: '13. Responsabilités',
      blocs: [
        'L’autocariste est seul responsable de l’exécution des voyages qu’il vend et de ses relations avec le client. Il garantit Owise contre toute réclamation, action ou condamnation d’un client ou d’un tiers fondée sur l’exécution du transport, sur un document ou une information inexacts qu’il a fournis, ou sur un manquement de sa part à la réglementation ou aux présentes conditions. Il indemnise Owise des sommes qu’elle aurait à supporter à ce titre, y compris les frais raisonnables de défense, sauf dans la mesure où le dommage résulte d’une faute d’Owise.',
        'Owise répond des dommages directs causés à l’autocariste par un manquement à ses propres obligations. Elle ne répond pas des erreurs ou retards du registre national, ni d’une indisponibilité de la plateforme ou d’un retard de transmission dû à un cas de force majeure au sens de l’article 1218 du Code civil, ou à une défaillance des réseaux ou des prestataires techniques qu’elle ne pouvait raisonnablement prévoir ni éviter. Sauf faute lourde ou dolosive, sa responsabilité est limitée, toutes causes confondues, au plus élevé des deux montants suivants : les commissions payées par l’autocariste au cours des douze mois précédant le fait générateur, ou 1 000 €.',
      ],
    },
    {
      titre: '14. Durée, résiliation et cession',
      blocs: [
        'Les présentes conditions s’appliquent pour une durée indéterminée à compter de leur acceptation. L’autocariste peut mettre fin à sa participation à tout moment, par e-mail. Owise peut y mettre fin dans les conditions de l’article 12.',
        'La fin de la participation laisse subsister les commissions dues, l’article 4 (confidentialité), l’article 10 pour les demandes déjà transmises, l’article 11 (données et obligations fiscales), l’article 13 et l’article 16.',
        'Owise peut céder les présentes conditions, et les créances de commission qui en résultent, à toute personne qui reprend l’exploitation de la plateforme, notamment à une société qu’elle contrôle ; l’autocariste y consent dès à présent. La cession lui est notifiée par e-mail et lui est opposable à compter de cette notification ; elle ne modifie ni le taux de commission ni ses autres droits. L’autocariste ne peut céder ses droits et obligations sans l’accord écrit d’Owise.',
      ],
    },
    {
      titre: '15. Modification des conditions',
      blocs: [
        'Owise informe l’autocariste de toute modification des présentes conditions par e-mail, support durable, au moins 15 jours avant son entrée en vigueur. Cela vaut aussi pour toute hausse de la grille des taux de commission (article 8). L’autocariste qui ne l’accepte pas peut mettre fin à sa participation avant cette date. Il peut renoncer à ce délai en acceptant expressément la nouvelle version, notamment en répondant à une demande après en avoir pris connaissance. Une nouvelle version ne s’applique pas aux offres déjà acceptées.',
      ],
    },
    {
      titre: '16. Réclamations, signalements, preuve, droit applicable',
      blocs: [
        'Toute réclamation relative au fonctionnement de la plateforme est adressée à owise.entreprise@gmail.com. Owise l’examine et répond par écrit dans un délai de 15 jours.',
        MODERATION,
        'Les enregistrements informatiques d’Owise (transmissions, offres, confirmations, acceptations, versions des conditions acceptées, horodatages et adresses IP) font foi entre les parties jusqu’à preuve contraire.',
        NOTIFICATIONS,
        DIVISIBILITE,
        'Les présentes conditions sont soumises au droit français.',
        { encadre: 'CLAUSE ATTRIBUTIVE DE COMPÉTENCE — Lorsque l’autocariste a contracté en qualité de commerçant, tout litige relatif à la formation, à l’exécution ou à la fin des présentes conditions est, à défaut de solution amiable, de la compétence exclusive du tribunal de commerce dans le ressort duquel se trouve Saint-Maximin (Oise), sous réserve des règles de compétence d’ordre public, notamment celles qui attribuent certains litiges à des juridictions spécialisées.' },
      ],
    },
  ],
}
