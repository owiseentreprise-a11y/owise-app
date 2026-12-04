'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  solliciterParEmailAction, saisirPrixRecuAction, noterRefusAction, verifierPieceAction, lienPieceAction,
  fermerDemandeAction, facturerCommissionAction, envoyerFactureCommissionAction, marquerCommissionPayeeAction,
  noterVoyageAction, adresseSiegeAction, changerStatutAutocaristeAction, retirerPhotoAdminAction,
} from './actions'
import ChampsOffre, { lireConditionsOffre } from '../../autocar/ChampsOffre'

type R = { ok: true; message?: string } | { ok: false; erreurs: string[] }
function Retour({ r }: { r: R | null }) {
  if (!r) return null
  return r.ok ? (r.message ? <p className="ac-ok" role="status">{r.message}</p> : null) : <div className="ac-erreurs" role="alert"><ul>{r.erreurs.map(x => <li key={x}>{x}</li>)}</ul></div>
}

export function Solliciter({ demandeId, siren }: { demandeId: string; siren: string }) {
  const router = useRouter(); const [r, setR] = useState<R | null>(null); const [en, setEn] = useState(false)
  return (
    <form className="ac-champs" onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget); setEn(true)
      const res = await solliciterParEmailAction(demandeId, siren, String(fd.get('email')), String(fd.get('tel') ?? ''))
      setEn(false); setR(res); if (res.ok) router.refresh()
    }}>
      <h3>Envoyer la demande par e-mail</h3>
      <label>E-mail de l&apos;autocariste<input name="email" type="email" required /></label>
      <label>Téléphone (facultatif)<input name="tel" type="tel" /></label>
      <div><button type="submit" className="ac-btn ac-btn-or" disabled={en}>{en ? 'Envoi…' : 'Envoyer'}</button></div>
      <Retour r={r} />
    </form>
  )
}

export function SaisirPrix({ demandeId, siren, jourDepart, annulationRequise }: { demandeId: string; siren: string; jourDepart: string; annulationRequise: boolean }) {
  const router = useRouter(); const [r, setR] = useState<R | null>(null); const [en, setEn] = useState(false)
  return (
    <form className="ac-champs" onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget); setEn(true)
      const res = await saisirPrixRecuAction(demandeId, siren, String(fd.get('email')), String(fd.get('tel') ?? ''), String(fd.get('prix')), String(fd.get('validite')), String(fd.get('message') ?? ''), lireConditionsOffre(fd))
      setEn(false); setR(res); if (res.ok) router.refresh()
    }}>
      <h3>Prix reçu par téléphone</h3>
      <label>E-mail de l&apos;autocariste (pour sa confirmation)<input name="email" type="email" required /></label>
      <label>Téléphone<input name="tel" type="tel" /></label>
      <label>Son prix TTC (€)<input name="prix" inputMode="decimal" required /></label>
      <label>Valable jusqu&apos;au<input name="validite" type="date" max={jourDepart} required /></label>
      <ChampsOffre annulationRequise={annulationRequise} pourAutrui avecDetail={false} />
      <p className="ac-petit" style={{ margin: 0 }}>Le client ne verra ce prix et ces conditions qu&apos;après leur confirmation par l&apos;autocariste, par le lien qu&apos;il va recevoir ; il pourra les corriger.</p>
      <div><button type="submit" className="ac-btn ac-btn-ligne" disabled={en}>{en ? 'Envoi…' : 'Enregistrer et demander confirmation'}</button></div>
      <Retour r={r} />
    </form>
  )
}

export function Refus({ demandeId, transporteurId }: { demandeId: string; transporteurId: string }) {
  const router = useRouter()
  return <button type="button" className="ac-btn ac-btn-ligne" onClick={async () => { await noterRefusAction(demandeId, transporteurId); router.refresh() }}>A refusé</button>
}

export function Piece({ documentId }: { documentId: string }) {
  const router = useRouter(); const [r, setR] = useState<R | null>(null); const [note, setNote] = useState('')
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
      <button type="button" className="ac-btn ac-btn-ligne" onClick={async () => { const l = await lienPieceAction(documentId); if (l.ok) window.open(l.url, '_blank'); else setR(l) }}>Ouvrir</button>
      <input placeholder="Note (motif d'un refus)" value={note} onChange={e => setNote(e.target.value)} style={{ maxWidth: 260 }} />
      <button type="button" className="ac-btn ac-btn-or" onClick={async () => { const x = await verifierPieceAction(documentId, true, note); setR(x); if (x.ok) router.refresh() }}>Valide</button>
      <button type="button" className="ac-btn ac-btn-ligne" onClick={async () => { const x = await verifierPieceAction(documentId, false, note); setR(x); if (x.ok) router.refresh() }}>Refusée</button>
      <Retour r={r} />
    </div>
  )
}

/**
 * La commission, de bout en bout : ce que chacun a dit du voyage, puis la facture
 * (établie seulement quand elle est due), l'exemplaire de contrôle, l'envoi, le virement.
 * `etat` est l'état CALCULÉ (etatCommission), pas seulement celui stocké.
 */
export function Commission({ commissionId, etat, facturee, transporteurDit, clientDit, adresseManquante, transporteurId }: {
  commissionId: string; etat: string; facturee: boolean; transporteurDit: string | null; clientDit: string | null; adresseManquante: boolean; transporteurId: string
}) {
  const router = useRouter(); const [r, setR] = useState<R | null>(null); const [en, setEn] = useState(false)
  const agir = async (f: () => Promise<R>) => { setEn(true); const x = await f(); setEn(false); setR(x); if (x.ok) router.refresh() }
  const dit = (qui: 'transporteur' | 'client', v: string | null) => (
    <select aria-label={qui === 'transporteur' ? 'Ce que dit l’autocariste' : 'Ce que dit le client'} value={v ?? ''} disabled={facturee || en}
      onChange={e => agir(() => noterVoyageAction(commissionId, qui, (e.target.value || null) as 'realise' | 'non_realise' | null))} style={{ maxWidth: 220 }}>
      <option value="">{qui === 'transporteur' ? 'Autocariste : pas de réponse' : 'Client : pas de réponse'}</option>
      <option value="realise">{qui === 'transporteur' ? 'Autocariste : voyage fait' : 'Client : voyage fait'}</option>
      <option value="non_realise">{qui === 'transporteur' ? 'Autocariste : pas eu lieu' : 'Client : pas eu lieu'}</option>
    </select>
  )
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', width: '100%', marginTop: 8 }}>
      {!facturee && <>{dit('transporteur', transporteurDit)}{dit('client', clientDit)}</>}
      {!facturee && etat === 'due' && adresseManquante && <AdresseSiege transporteurId={transporteurId} />}
      {!facturee && etat === 'due' && !adresseManquante && (
        <button type="button" className="ac-btn ac-btn-or" disabled={en} onClick={() => agir(() => facturerCommissionAction(commissionId))}>Établir la facture</button>
      )}
      {facturee && <>
        <button type="button" className="ac-btn ac-btn-ligne" disabled={en} onClick={() => agir(() => envoyerFactureCommissionAction(commissionId, 'moi'))}>M&apos;envoyer un exemplaire</button>
        <button type="button" className="ac-btn ac-btn-ligne" disabled={en} onClick={() => { if (confirm('Envoyer la facture à l’autocariste ?')) agir(() => envoyerFactureCommissionAction(commissionId, 'autocariste')) }}>Envoyer à l&apos;autocariste</button>
        <button type="button" className="ac-btn ac-btn-or" disabled={en} onClick={() => { if (confirm('Le virement est-il bien arrivé sur le compte ?')) agir(() => marquerCommissionPayeeAction(commissionId)) }}>Virement reçu</button>
      </>}
      <Retour r={r} />
    </div>
  )
}

export function AdresseSiege({ transporteurId }: { transporteurId: string }) {
  const router = useRouter(); const [r, setR] = useState<R | null>(null)
  return (
    <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }} onSubmit={async ev => {
      ev.preventDefault(); const x = await adresseSiegeAction(transporteurId, String(new FormData(ev.currentTarget).get('adresse'))); setR(x); if (x.ok) router.refresh()
    }}>
      <input name="adresse" placeholder="Adresse du siège (obligatoire sur la facture)" required style={{ minWidth: 280 }} />
      <button type="submit" className="ac-btn ac-btn-ligne">Enregistrer</button>
      <Retour r={r} />
    </form>
  )
}

/** Suspendre, mettre fin (avec ou sans préavis), rétablir : le motif part par e-mail à l'autocariste. */
export function Decision({ transporteurId, statut }: { transporteurId: string; statut: string }) {
  const router = useRouter(); const [r, setR] = useState<R | null>(null); const [en, setEn] = useState(false)
  return (
    <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }} onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget)
      const choix = String(fd.get('choix'))
      const sans = fd.get('sans_preavis') === 'on'
      const texte = choix === 'verifie' ? 'Valider ou rétablir l’accès ?'
        : choix === 'suspendu' ? 'Suspendre ? Le motif est envoyé à l’autocariste.'
        : sans ? 'Fin SANS préavis : réservée à une obligation légale, des manquements répétés ou la sécurité des passagers. Confirmer ?'
        : 'Notifier la fin de participation avec 30 jours de préavis ?'
      if (!confirm(texte)) return
      setEn(true)
      const x = await changerStatutAutocaristeAction(transporteurId, choix as 'verifie' | 'suspendu' | 'exclu', String(fd.get('motif') ?? ''), sans)
      setEn(false); setR(x); if (x.ok) router.refresh()
    }}>
      <select name="choix" defaultValue={statut === 'verifie' ? 'suspendu' : 'verifie'} aria-label="Décision" style={{ width: 'auto', flex: '0 0 auto' }}>
        <option value="verifie">{statut === 'en_attente' ? 'Valider' : 'Rétablir'}</option>
        <option value="suspendu">Suspendre</option>
        <option value="exclu">Mettre fin</option>
      </select>
      <input name="motif" placeholder="Motif (envoyé à l’autocariste)" style={{ flex: '1 1 240px', width: 'auto', minWidth: 0 }} />
      <label className="ac-petit" style={{ display: 'flex', gap: 6, alignItems: 'center', whiteSpace: 'nowrap', flex: '0 0 auto' }}><input type="checkbox" name="sans_preavis" style={{ width: 'auto' }} /> sans préavis</label>
      <button type="submit" className="ac-btn ac-btn-ligne" disabled={en}>Appliquer</button>
      <Retour r={r} />
    </form>
  )
}

export function Fermer({ demandeId }: { demandeId: string }) {
  const router = useRouter()
  return <button type="button" className="ac-btn ac-btn-ligne" onClick={async () => { if (!confirm('Clore cette demande sans suite ?')) return; await fermerDemandeAction(demandeId); router.refresh() }}>Clore sans suite</button>
}

/** Une photo de car récente : l'exploitant la regarde, et la retire si elle n'est pas une vraie photo des cars de l'autocariste. */
export function PhotoCar({ photoId, url, autocariste }: { photoId: string; url: string; autocariste: string }) {
  const router = useRouter(); const [r, setR] = useState<R | null>(null); const [motif, setMotif] = useState('')
  return (
    <figure style={{ margin: 0, display: 'grid', gap: 6 }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- lien signé et temporaire du stockage privé */}
      <img src={url} alt={`Photo de car déposée par ${autocariste}`} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 8 }} />
      <figcaption className="ac-petit">{autocariste}</figcaption>
      <input placeholder="Motif du retrait" value={motif} onChange={e => setMotif(e.target.value)} />
      <button type="button" className="ac-btn ac-btn-ligne" onClick={async () => { const x = await retirerPhotoAdminAction(photoId, motif); setR(x); if (x.ok) router.refresh() }}>Retirer</button>
      <Retour r={r} />
    </figure>
  )
}
