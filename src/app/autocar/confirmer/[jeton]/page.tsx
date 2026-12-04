import type { Metadata } from 'next'
import Link from 'next/link'
import { aujourdhuiParis, decalerJour } from '@/lib/heure'
import { admin, empreinte, versDemande, LIBELLE_PRESTATION, type LigneDemande } from '../../serveur'
import FormulaireConfirmation from './FormulaireConfirmation'
import type { DetailPrix } from '@/modules/autocar/plateforme'
import { annulationObligatoire } from '@/modules/autocar/plateforme'

export const metadata: Metadata = { title: 'Confirmer votre prix | Owise Autocar', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function PageConfirmer({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const { data: o } = /^[A-Za-z0-9_-]{40,60}$/.test(jeton)
    ? await admin().from('autocar_offres').select('*, demande:autocar_demandes(*), transporteur:autocar_transporteurs(raison_sociale)').eq('jeton_confirmation_hash', empreinte(jeton)).maybeSingle()
    : { data: null }
  if (!o) return <main className="ac-carte" style={{ maxWidth: 560 }}><h2>Lien invalide</h2></main>
  const d = o.demande as LigneDemande
  const p = d.programme as { depart?: string; arrivee?: string }
  return (
    <main className="ac-pile" style={{ maxWidth: 720 }}>
      <div>
        <p className="ac-sur">Demande {d.reference} · {(o.transporteur as { raison_sociale: string }).raison_sociale}</p>
        <h1 style={{ fontSize: 'clamp(28px,4vw,40px)' }}>Confirmez votre prix et vos conditions</h1>
        <p className="ac-note">{LIBELLE_PRESTATION[d.type_prestation]}, {d.passagers} passagers · {p.depart} → {p.arrivee} · {d.jour_depart.split('-').reverse().join('/')}</p>
      </div>
      <section className="ac-carte">
        {o.confirmee_le ? <div className="ac-ok">Prix confirmé : il est présenté au client.</div>
          : d.etat !== 'ouverte' ? <p className="ac-note">Le client a déjà choisi : cette demande est close.</p>
          : <FormulaireConfirmation jeton={jeton} detail={(o.detail_prix as DetailPrix | null) ?? { transport: o.prix_ttc_centimes }} equipements={(o.equipements as string[] | null) ?? []} validite={o.valable_jusqu_au} demain={decalerJour(aujourdhuiParis(), 1)} jourDepart={d.jour_depart} annulationRequise={annulationObligatoire(versDemande(d))}
              conditions={{ inclus: o.inclus ?? '', paiement: o.paiement ?? '', annulation: o.annulation ?? '', message: o.message ?? '' }} />}
        <p className="ac-petit" style={{ marginTop: 14 }}>Vous restez libre de corriger ce prix avant de le confirmer. <Link href="/autocar/conditions-autocaristes" style={{ color: 'var(--gold, #C9A84C)' }}>Conditions des autocaristes</Link></p>
      </section>
    </main>
  )
}
