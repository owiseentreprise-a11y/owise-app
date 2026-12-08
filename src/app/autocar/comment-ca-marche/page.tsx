import type { Metadata } from 'next'
import Link from 'next/link'
import { reglagesPlateforme } from '../serveur'
import { IDENTITE, CONTACT_OWISE } from '../conditions/textes'

/**
 * La rubrique imposée par l'article D.111-8 I du Code de la consommation à tout
 * fournisseur de place de marché en ligne : sept informations, accessibles depuis
 * TOUTES les pages et sans se connecter (d'où le lien dans le pied de page du gabarit).
 *
 * Jusqu'au 2026-12-04 ces informations existaient — mais seulement enfouies dans les
 * conditions, et aucun lien ne les portait depuis les pages du service. C'était le
 * manquement le plus facile à constater de l'extérieur : il suffisait d'ouvrir une page
 * et de chercher le lien (relecture juridique du 2026-12-04, point 2).
 *
 * Les chiffres sont LUS dans les réglages, jamais recopiés : une rubrique qui annonce
 * 24 h quand le logiciel en applique 48 serait une pratique commerciale trompeuse
 * (L.121-2 C. conso) — exactement le défaut que cette page est censée éviter.
 */
export const metadata: Metadata = {
  title: 'Comment fonctionne Owise Autocar',
  description: 'Ce que fait Owise, ce qu’elle ne fait pas, comment les offres sont classées, qui encaisse votre paiement et ce qui n’est pas garanti.',
  robots: { index: false, follow: false },
}
export const dynamic = 'force-dynamic'

function Bloc({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section className="ac-carte" style={{ marginBottom: 14 }}>
      <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>{titre}</h2>
      {children}
    </section>
  )
}

export default async function PageCommentCaMarche() {
  const r = await reglagesPlateforme()
  const taux = String(r.commission_taux_defaut).replace('.', ',')

  return (
    <main>
      <h1>Comment fonctionne Owise Autocar</h1>
      <p className="ac-intro">
        Cette page rassemble ce que la loi nous impose de vous dire avant que vous
        n’utilisiez le service (article D.111-8 du Code de la consommation). Elle est
        volontairement courte et sans détour. Le détail est dans les{' '}
        <Link href="/autocar/conditions">conditions d’utilisation</Link>.
      </p>

      <Bloc titre="Ce que fait Owise — et ce qu’elle ne fait pas">
        <p>
          Owise est une <b>place de marché en ligne</b>. Elle reçoit votre demande de
          transport de groupe, la transmet à des autocaristes, et vous présente leurs
          offres. Elle vous donne aussi une <b>estimation indicative</b> de prix, qui
          n’est pas une offre et n’engage personne.
        </p>
        <p>
          <b>Owise n’est pas transporteur et n’est pas partie à votre contrat.</b> Elle
          ne fixe aucun prix : chaque autocariste établit librement le sien. Elle ne
          vend pas de voyage, ne délivre aucun titre de transport, et ne propose ni
          hébergement, ni repas, ni visite — uniquement le transport en autocar avec
          conducteur.
        </p>
      </Bloc>

      <Bloc titre="Qui sont les autocaristes">
        <p>
          Ce sont tous des <b>professionnels</b> : des entreprises de transport routier
          de voyageurs. Avant toute sollicitation, Owise vérifie leur présence au{' '}
          <b>registre national des transporteurs</b> tenu par l’État et la validité de
          leur <b>licence communautaire</b>. Aucun particulier ne peut proposer une offre.
        </p>
        <p>
          Owise n’a <b>aucun lien de capital</b> avec eux et n’en détient aucun. Un
          autocariste n’est ni mandataire, ni salarié, ni franchisé d’Owise.
        </p>
      </Bloc>

      <Bloc titre="Comment les offres sont classées">
        <p>Dans cet ordre, et rien d’autre :</p>
        <ol className="ac-liste">
          <li>le <b>prix toutes taxes comprises</b>, du moins cher au plus cher ;</li>
          <li>à prix égal, la <b>note moyenne</b> de l’autocariste ;</li>
          <li>puis l’<b>ordre d’arrivée</b> des offres.</li>
        </ol>
        <p>
          <b>La commission n’entre jamais dans le classement</b>, et payer davantage
          n’achète aucune place. Le délai de réponse habituel d’un autocariste est
          affiché, mais ne compte pas non plus.
        </p>
        <p>
          Pendant la phase de lancement, c’est Owise qui sollicite les autocaristes, en
          fonction de leur <b>proximité du lieu de départ</b> et de la <b>taille de leur
          flotte</b>. Une demande reçoit <b>au plus {r.offres_max} offres</b>, dans leur
          ordre d’arrivée. Une réponse est annoncée sous <b>{r.delai_reponse_heures} h</b>
          {r.delai_reponse_circuit_heures > r.delai_reponse_heures
            ? <>, ou <b>{r.delai_reponse_circuit_heures} h</b> pour un circuit ou un voyage de plusieurs jours</>
            : null}. Ce délai est <b>indicatif</b> et court à compter du jour où la
          demande est transmise à l’autocariste, pas du jour où le client l’a déposée.
        </p>
      </Bloc>

      <Bloc titre="Ce que ça vous coûte, et qui encaisse">
        <p>
          <b>Le service est gratuit pour vous.</b> Déposer une demande, recevoir des
          offres et en accepter une ne vous coûte rien, et vous n’êtes engagé à rien
          jusqu’à votre acceptation.
        </p>
        <p>
          <b>Owise n’encaisse jamais le prix d’un voyage.</b> Vous payez l’autocariste
          directement, par les moyens qu’il indique dans son offre. Aucun euro du prix
          du transport ne passe par Owise, à aucun moment.
        </p>
        <p>
          Owise est rémunérée par une <b>commission de {taux} %</b> facturée à
          l’autocariste sur le prix qu’il a lui-même fixé. Elle est payée par lui, jamais
          par vous.
        </p>
      </Bloc>

      <Bloc titre="Ce qui n’est PAS garanti">
        <p>
          Owise vérifie l’existence, la licence et les attestations de l’autocariste.
          Elle <b>ne garantit pas</b> pour autant :
        </p>
        <ul className="ac-liste">
          <li>la <b>bonne exécution du voyage</b> — ponctualité, confort, état du car ;</li>
          <li>la <b>qualité du service</b> rendu ; les notes et les avis sont ceux de
            clients précédents et ne valent pas garantie ;</li>
          <li>le <b>meilleur prix du marché</b> : vous voyez les offres reçues, pas tout
            le marché ;</li>
          <li>la <b>solvabilité</b> de l’autocariste.</li>
        </ul>
        <p>
          Owise ne répond pas de l’exécution du transport ni des engagements de
          l’autocariste, sauf si elle a manqué à ses propres obligations.
        </p>
      </Bloc>

      <Bloc titre="En cas de problème">
        <p>
          <b>Pour le voyage</b> — retard, car différent, prix non respecté : la
          réclamation s’adresse à l’<b>autocariste</b>, qui est votre cocontractant.
          Owise peut la lui transmettre et vous aider à le joindre. Si le litige persiste,
          vous pouvez recourir au <b>médiateur de la consommation dont l’autocariste doit
          vous communiquer les coordonnées</b>.
        </p>
        <p>
          <b>Pour le service d’Owise</b> — un dysfonctionnement du site, une offre mal
          présentée, vos données : écrivez à{' '}
          <a href={`mailto:${CONTACT_OWISE}`}>{CONTACT_OWISE}</a>. Owise répond dans un
          délai raisonnable. Vous conservez en toute hypothèse le droit de saisir les
          tribunaux, y compris celui du lieu où vous demeuriez à la conclusion du contrat
          (article R.631-3 du Code de la consommation).
        </p>
      </Bloc>

      <Bloc titre="Qui édite ce service">
        <p>{IDENTITE}</p>
        <p style={{ fontSize: 13, color: '#AFA496' }}>
          <Link href="/mentions-legales">Mentions légales</Link>{' · '}
          <Link href="/autocar/conditions">Conditions clients</Link>{' · '}
          <Link href="/autocar/conditions-autocaristes">Conditions autocaristes</Link>
        </p>
      </Bloc>
    </main>
  )
}

