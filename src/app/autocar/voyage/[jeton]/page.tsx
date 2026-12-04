import type { Metadata } from 'next'
import { aujourdhuiParis } from '@/lib/heure'
import { offreParJetonVoyage, LIBELLE_PRESTATION, type LigneDemande } from '../../serveur'
import FormulaireVoyage from './FormulaireVoyage'

export const metadata: Metadata = { title: 'Conducteur et car | Owise Autocar', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

const jourFr = (j: string) => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Lien personnel de l'autocariste choisi : qui conduit, quel car, quel numéro le jour même. */
export default async function PageVoyage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const o = await offreParJetonVoyage(jeton)
  if (!o) return (
    <main className="ac-carte" style={{ maxWidth: 560 }}>
      <h2>Lien invalide ou remplacé</h2>
      <p className="ac-note">Ce lien n&apos;ouvre aucun voyage. Chaque rappel envoie un nouveau lien : utilisez celui du dernier e-mail reçu.</p>
    </main>
  )
  const d = o.demande as LigneDemande
  const prog = d.programme as { depart?: string; arrivee?: string; heure_aller?: string }
  const parti = d.jour_depart < aujourdhuiParis()
  return (
    <main className="ac-pile" style={{ maxWidth: 720 }}>
      <div>
        <p className="ac-sur">{(o.transporteur as { raison_sociale: string }).raison_sociale} · voyage {d.reference}</p>
        <h1 style={{ fontSize: 'clamp(28px,4vw,40px)' }}>Qui conduit, <em>quel car</em> ?</h1>
        <p className="ac-note">{LIBELLE_PRESTATION[d.type_prestation]} · {d.passagers} passagers · départ le {jourFr(d.jour_depart)}{prog.heure_aller ? ` à ${prog.heure_aller.replace(':', ' h ')}` : ''}{prog.depart ? ` — ${prog.depart}` : ''}{prog.arrivee ? ` → ${prog.arrivee}` : ''}</p>
      </div>
      <section className="ac-carte">
        {parti
          ? <p className="ac-note">Ce voyage est parti : ces informations ne se modifient plus ici.</p>
          : <FormulaireVoyage jeton={jeton} valeurs={{
              conducteur: o.voyage_conducteur ?? '', plaque: o.voyage_plaque ?? '', modele: o.voyage_modele ?? '',
              telephone: o.voyage_telephone ?? '', lieu: o.voyage_lieu ?? '',
            }} dejaDonne={!!o.voyage_donne_le} clientPrevenu={!!o.voyage_client_prevenu_le} />}
      </section>
      <p className="ac-petit">Ces informations sont transmises uniquement à votre client pour ce voyage, puis effacées 30 jours après le retour. Le prénom suffit : n&apos;indiquez pas le nom de famille du conducteur.</p>
    </main>
  )
}
