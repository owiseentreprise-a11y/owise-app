'use client'
/**
 * Photos des cars (lot 1). La photo est RÉDUITE dans le navigateur (1 600 px, JPEG) avant
 * l'envoi : une photo de téléphone (3 à 8 Mo) dépasserait la limite d'un envoi vers une
 * action serveur (1 Mo par défaut, Next 16). Le serveur revérifie tout (erreursPhoto).
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

type R = { ok: true } | { ok: false; erreurs: string[] }

async function reduire(f: File): Promise<File> {
  const img = await createImageBitmap(f)
  const echelle = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * echelle); c.height = Math.round(img.height * echelle)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  for (const q of [0.82, 0.7, 0.55]) {
    const b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', q))
    if (b && b.size <= 900_000) return new File([b], 'car.jpg', { type: 'image/jpeg' })
  }
  throw new Error('trop lourde')
}

export default function DepotPhotos({ depot, retirer, photos }: {
  depot: (fd: FormData) => Promise<R>
  retirer?: (photoId: string) => Promise<R>
  photos: { id: string; url: string }[]
}) {
  const router = useRouter()
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false); const [ok, setOk] = useState(0)
  return (
    <div className="ac-pile" style={{ gap: 10 }}>
      {photos.length > 0 && (
        <div className="ac-photos">
          {photos.map((p, i) => (
            <figure key={p.id} style={{ margin: 0, display: 'grid', gap: 4 }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- lien signé et temporaire du stockage privé */}
              <img src={p.url} alt={`Votre car, photo ${i + 1}`} />
              {retirer && <button type="button" className="ac-btn ac-btn-ligne" style={{ padding: '6px 10px', fontSize: 12 }}
                onClick={async () => { if (!confirm('Retirer cette photo ?')) return; const r = await retirer(p.id); if (r.ok) router.refresh(); else setE(r.erreurs) }}>Retirer</button>}
            </figure>
          ))}
        </div>
      )}
      <label>Ajouter des photos de vos cars (6 au plus)
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={en} onChange={async ev => {
          const fichiers = [...(ev.target.files ?? [])]; ev.target.value = ''
          if (!fichiers.length) return
          setEn(true); setE([]); setOk(0)
          let envoyees = 0; const err: string[] = []
          for (const f of fichiers) {
            try {
              const fd = new FormData(); fd.append('photo', await reduire(f))
              const r = await depot(fd)
              if (r.ok) envoyees++; else err.push(...r.erreurs)
            } catch { err.push(`« ${f.name} » n’a pas pu être lue comme une photo.`) }
          }
          setEn(false); setOk(envoyees); setE([...new Set(err)]); if (envoyees) router.refresh()
        }} />
      </label>
      <p className="ac-petit" style={{ margin: 0 }}>De vraies photos de VOS cars (extérieur, sièges, soutes) : le client les voit à côté de votre offre. Pas de photo trouvée sur internet, pas de visage reconnaissable.</p>
      {en && <p className="ac-note" role="status">Envoi en cours…</p>}
      {ok > 0 && <div className="ac-ok" role="status">{ok} photo{ok > 1 ? 's' : ''} ajoutée{ok > 1 ? 's' : ''}.</div>}
      {e.length > 0 && <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div>}
    </div>
  )
}
