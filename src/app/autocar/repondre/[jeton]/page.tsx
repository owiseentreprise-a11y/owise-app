import type { Metadata } from 'next'
import { aujourdhuiParis, decalerJour } from '@/lib/heure'
import { annulationObligatoire, tauxCommission } from '@/modules/autocar/plateforme'
import { admin, empreinte, reglagesPlateforme, versDemande, photosDe, LIBELLE_PRESTATION, type LigneDemande } from '../../serveur'
import FormulaireReponse from './FormulaireReponse'
import DepotPhotos from '../../DepotPhotos'
import { deposerPhotoSollicitationAction } from '../actions'

export const metadata: Metadata = { title: 'Répondre à une demande | Owise Autocar', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

const jourFr = (j: string) => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export default async function PageRepondre({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const db = admin()
  const { data: s } = /^[A-Za-z0-9_-]{40,60}$/.test(jeton)
    ? await db.from('autocar_sollicitations').select('*, demande:autocar_demandes(*), transporteur:autocar_transporteurs(raison_sociale)').eq('jeton_hash', empreinte(jeton)).maybeSingle()
    : { data: null }
  if (!s) return <main className="ac-carte" style={{ maxWidth: 560 }}><h2>Lien invalide</h2><p className="ac-note">Ce lien ne correspond à aucune demande.</p></main>
  const d = s.demande as LigneDemande
  const p = d.programme as { depart?: string; arrivee?: string; heure_aller?: string; heure_retour?: string | null; resume?: string | null; enfants?: boolean }
  const rp = await reglagesPlateforme()
  const jour = aujourdhuiParis()
  const { data: deja } = await db.from('autocar_offres').select('id').eq('demande_id', d.id).eq('transporteur_id', s.transporteur_id).maybeSingle()
  return (
    <main className="ac-pile" style={{ maxWidth: 760 }}>
      <div>
        <p className="ac-sur">Demande {d.reference} · pour {(s.transporteur as { raison_sociale: string }).raison_sociale}</p>
        <h1 style={{ fontSize: 'clamp(28px,4vw,40px)' }}>{LIBELLE_PRESTATION[d.type_prestation]}, {d.passagers} passagers</h1>
      </div>
      <section className="ac-carte">
        <dl className="ac-kv">
          <dt>Départ</dt><dd>{jourFr(d.jour_depart)}{p.heure_aller ? ` à ${p.heure_aller}` : ''} — {p.depart}</dd>
          <dt>Destination</dt><dd>{p.arrivee}</dd>
          {(d.jour_retour !== d.jour_depart || p.heure_retour) && <><dt>Retour</dt><dd>{jourFr(d.jour_retour)}{p.heure_retour ? ` à ${p.heure_retour}` : ''}</dd></>}
          {p.enfants && <><dt>Groupe</dt><dd>comprend des mineurs</dd></>}
          {p.resume && <><dt>Programme</dt><dd>{p.resume}</dd></>}
          <dt>Commission</dt><dd>{String(tauxCommission(rp, versDemande(d))).replace('.', ',')} % du prix TTC, seulement si le client vous choisit et que le voyage a lieu ; facturée après le voyage, payable par virement à {rp.commission_delai_paiement_jours} jours</dd>
        </dl>
        <p className="ac-petit">Les coordonnées du client vous sont transmises s&apos;il choisit votre offre.</p>
      </section>
      <section className="ac-carte">
        {d.etat !== 'ouverte' ? <p className="ac-note">Le client a déjà choisi : cette demande est close. Merci pour votre réactivité.</p>
          : deja ? <div className="ac-ok">Votre offre est enregistrée et présentée au client. Vous serez prévenu s&apos;il la choisit.</div>
          : <FormulaireReponse jeton={jeton} demain={decalerJour(jour, 1)} jourDepart={d.jour_depart} annulationRequise={annulationObligatoire(versDemande(d))} />}
      </section>
      <section className="ac-carte">
        <h2>Photos de vos cars</h2>
        <p className="ac-note">Facultatif, mais les offres avec de vraies photos rassurent davantage les groupes. Elles servent pour toutes vos offres.</p>
        <DepotPhotos depot={deposerPhotoSollicitationAction.bind(null, jeton)} photos={await photosDe(s.transporteur_id)} />
      </section>
    </main>
  )
}
