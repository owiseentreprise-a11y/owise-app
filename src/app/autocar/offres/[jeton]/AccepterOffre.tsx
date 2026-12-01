'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { accepterOffreClientAction } from '../../actions'

/** Le bouton dit exactement ce qu'il engage (art. L.221-14 du Code de la consommation). */
export default function AccepterOffre({ jeton, offreId, autocariste }: { jeton: string; offreId: string; autocariste: string }) {
  const router = useRouter()
  const [e, setE] = useState<string[]>([])
  const [en, setEn] = useState(false)
  const [confirmer, setConfirmer] = useState(false)
  if (!confirmer) return <button type="button" className="ac-btn ac-btn-ligne" onClick={() => setConfirmer(true)}>Choisir cette offre</button>
  return (
    <div className="ac-pile" style={{ gap: 10 }}>
      <p className="ac-note" style={{ margin: 0 }}>Vous commandez le transport à <strong>{autocariste}</strong>, aux conditions de son offre. Vous paierez l&apos;autocariste directement ; les autres offres ne seront plus disponibles.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="ac-btn ac-btn-or" disabled={en} onClick={async () => {
          setEn(true); setE([])
          const r = await accepterOffreClientAction(jeton, offreId)
          setEn(false)
          if (r.ok) router.refresh(); else setE(r.erreurs)
        }}>{en ? 'Envoi…' : `Accepter l’offre de ${autocariste} — commande avec obligation de paiement`}</button>
        <button type="button" className="ac-btn ac-btn-ligne" onClick={() => setConfirmer(false)}>Annuler</button>
      </div>
      {e.length > 0 && <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div>}
    </div>
  )
}
