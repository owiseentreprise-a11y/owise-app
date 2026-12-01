'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  solliciterParEmailAction, saisirPrixRecuAction, noterRefusAction, verifierPieceAction, lienPieceAction,
  marquerCommissionAction, fermerDemandeAction,
} from './actions'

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

export function SaisirPrix({ demandeId, siren, jourDepart }: { demandeId: string; siren: string; jourDepart: string }) {
  const router = useRouter(); const [r, setR] = useState<R | null>(null); const [en, setEn] = useState(false)
  return (
    <form className="ac-champs" onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget); setEn(true)
      const res = await saisirPrixRecuAction(demandeId, siren, String(fd.get('email')), String(fd.get('tel') ?? ''), String(fd.get('prix')), String(fd.get('validite')), String(fd.get('message') ?? ''))
      setEn(false); setR(res); if (res.ok) router.refresh()
    }}>
      <h3>Prix reçu par téléphone</h3>
      <label>E-mail de l&apos;autocariste (pour sa confirmation)<input name="email" type="email" required /></label>
      <label>Téléphone<input name="tel" type="tel" /></label>
      <label>Son prix TTC (€)<input name="prix" inputMode="decimal" required /></label>
      <label>Valable jusqu&apos;au<input name="validite" type="date" max={jourDepart} required /></label>
      <label>Ce qu&apos;il comprend (selon lui)<textarea name="message" maxLength={2000} /></label>
      <p className="ac-petit" style={{ margin: 0 }}>Le client ne le verra qu&apos;après confirmation par l&apos;autocariste, par le lien qu&apos;il va recevoir.</p>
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

export function Commission({ commissionId, etat, retourPasse }: { commissionId: string; etat: string; retourPasse: boolean }) {
  const router = useRouter()
  if ((etat === 'due' || (etat === 'a_confirmer' && retourPasse))) return <button type="button" className="ac-btn ac-btn-ligne" onClick={async () => { await marquerCommissionAction(commissionId, 'facturee'); router.refresh() }}>Facturée</button>
  if (etat === 'facturee') return <button type="button" className="ac-btn ac-btn-or" onClick={async () => { await marquerCommissionAction(commissionId, 'payee'); router.refresh() }}>Virement reçu</button>
  return null
}

export function Fermer({ demandeId }: { demandeId: string }) {
  const router = useRouter()
  return <button type="button" className="ac-btn ac-btn-ligne" onClick={async () => { if (!confirm('Clore cette demande sans suite ?')) return; await fermerDemandeAction(demandeId); router.refresh() }}>Clore sans suite</button>
}
