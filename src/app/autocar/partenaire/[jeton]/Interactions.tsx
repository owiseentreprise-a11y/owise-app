'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import ChampsOffre, { lireConditionsOffre, lireDetailOffre } from '../../ChampsOffre'
import {
  accepterConditionsAction, lancerEnregistrementCarteAction, deposerDocumentAction, deposerOffreAction,
  retirerOffreAction, declarerVoyageAction, ouvrirVoyageAction,
} from '../actions'

function Erreurs({ e }: { e: string[] }) {
  return e.length ? <div className="ac-erreurs" role="alert" style={{ marginTop: 10 }}><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div> : null
}

export function BoutonConditions({ jeton }: { jeton: string }) {
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false); const router = useRouter()
  return (<>
    {/* `Link` et non `<a>` : un `<a>` rechargeait toute l'application pour
        lire les conditions, puis une seconde fois pour revenir. */}
    <p className="ac-petit"><Link href="/autocar/conditions-autocaristes" style={{ color: 'var(--gold, #E8713C)' }}>Lire les conditions</Link></p>
    <button className="ac-btn ac-btn-or" disabled={en} onClick={async () => { setEn(true); const r = await accepterConditionsAction(jeton); setEn(false); if (r.ok) router.refresh(); else setE(r.erreurs) }}>J&apos;accepte</button>
    <Erreurs e={e} />
  </>)
}

export function BoutonCarte({ jeton, libelle }: { jeton: string; libelle: string }) {
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false)
  return (<>
    <button className="ac-btn ac-btn-ligne" disabled={en} onClick={async () => {
      setEn(true); const r = await lancerEnregistrementCarteAction(jeton)
      if (r.ok) window.location.href = r.url; else { setEn(false); setE(r.erreurs) }
    }}>{en ? 'Ouverture…' : libelle}</button>
    <Erreurs e={e} />
  </>)
}

export function FormulaireDocument({ jeton, types }: { jeton: string; types: { code: string; libelle: string }[] }) {
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false); const [ok, setOk] = useState(false); const router = useRouter()
  return (
    <form style={{ marginTop: 14 }} className="ac-champs" onSubmit={async ev => {
      ev.preventDefault(); const form = ev.currentTarget; setEn(true); setE([]); setOk(false)
      const r = await deposerDocumentAction(jeton, new FormData(form)); setEn(false)
      if (r.ok) { setOk(true); form.reset(); router.refresh() } else setE(r.erreurs)
    }}>
      <label>Pièce<select name="type">{types.map(t => <option key={t.code} value={t.code}>{t.libelle}</option>)}</select></label>
      <label>Fichier (PDF, JPEG ou PNG, 4 Mo au plus)<input name="fichier" type="file" accept="application/pdf,image/jpeg,image/png" required /></label>
      <label>Fin de validité (si la pièce en a une)<input name="expire_le" type="date" /></label>
      <div><button type="submit" className="ac-btn ac-btn-ligne" disabled={en}>{en ? "Envoi…" : "Déposer"}</button></div>
      {ok && <p className="ac-note" role="status">Pièce reçue : elle sera vérifiée par Owise.</p>}
      <Erreurs e={e} />
    </form>
  )
}

export function FormulaireOffre({ jeton, demandeId, jourDepart, demain, annulationRequise }: { jeton: string; demandeId: string; jourDepart: string; demain: string; annulationRequise: boolean }) {
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false); const router = useRouter()
  return (
    <form className="ac-champs" style={{ marginTop: 12 }} onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget); setEn(true); setE([])
      const r = await deposerOffreAction(jeton, demandeId, { valable_jusqu_au: String(fd.get('validite')), ...lireConditionsOffre(fd), ...lireDetailOffre(fd) })
      setEn(false); if (r.ok) router.refresh(); else setE(r.erreurs)
    }}>
      <ChampsOffre annulationRequise={annulationRequise} />
      <label>Offre valable jusqu&apos;au<input name="validite" type="date" min={demain} max={jourDepart} required /></label>
      <div><button type="submit" className="ac-btn ac-btn-or" disabled={en}>{en ? "Envoi…" : "Envoyer mon offre"}</button></div>
      <Erreurs e={e} />
    </form>
  )
}

export function BoutonRetirer({ jeton, offreId }: { jeton: string; offreId: string }) {
  const [e, setE] = useState<string[]>([]); const router = useRouter()
  return (<>
    <button className="ac-btn ac-btn-ligne" onClick={async () => { if (!confirm('Retirer cette offre ?')) return; const r = await retirerOffreAction(jeton, offreId); if (r.ok) router.refresh(); else setE(r.erreurs) }}>Retirer l&apos;offre</button>
    <Erreurs e={e} />
  </>)
}

export function DeclarationVoyage({ jeton, offreId }: { jeton: string; offreId: string }) {
  const [e, setE] = useState<string[]>([]); const router = useRouter()
  const declarer = async (realise: boolean) => {
    if (!confirm(realise ? 'Confirmer que le voyage a eu lieu ?' : 'Déclarer que le voyage n\'a PAS eu lieu ? Le client sera interrogé.')) return
    const r = await declarerVoyageAction(jeton, offreId, realise); if (r.ok) router.refresh(); else setE(r.erreurs)
  }
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
      <span className="ac-note" style={{ width: '100%' }}>Le voyage a-t-il eu lieu ?</span>
      <button className="ac-btn ac-btn-or" onClick={() => declarer(true)}>Oui, réalisé</button>
      <button className="ac-btn ac-btn-ligne" onClick={() => declarer(false)}>Non, annulé</button>
      <Erreurs e={e} />
    </div>
  )
}

export function BoutonVoyage({ jeton, offreId, fait }: { jeton: string; offreId: string; fait: boolean }) {
  const [e, setE] = useState<string[]>([]); const router = useRouter()
  return (<>
    <button className={`ac-btn ${fait ? 'ac-btn-ligne' : 'ac-btn-or'}`} onClick={async () => { const r = await ouvrirVoyageAction(jeton, offreId); if (r.ok) router.push(r.url); else setE(r.erreurs) }}>
      {fait ? 'Modifier le conducteur ou le car' : 'Indiquer le conducteur et le car'}
    </button>
    <Erreurs e={e} />
  </>)
}
