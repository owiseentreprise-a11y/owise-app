import { NextRequest, NextResponse } from 'next/server'
import { refuser, adresseVisiteur } from '@/lib/quota'

const GOOGLE_KEY = process.env.GOOGLE_MAPS_KEY ?? ''

// Rate limiting simple en mémoire (réinitialisé à chaque cold start — suffisant pour limiter les abus)

export async function GET(req: NextRequest) {
  const ip = adresseVisiteur(req)
  if (refuser('places', ip)) {
    return NextResponse.json({ predictions: [], error: 'rate_limited' }, { status: 429 })
  }

  const q     = req.nextUrl.searchParams.get('q') ?? ''
  const token = req.nextUrl.searchParams.get('sessiontoken') ?? ''
  /* PORTEE DE LA RECHERCHE (ajoutee le 2026-12-05).

     Le champ etait restreint a la France et a la Belgique pour TOUT le site. Pour le VTC
     c'est juste : Owise conduit a Paris, en Ile-de-France et dans l'Oise. Mais l'autocar
     est une plateforme de voyages en groupe, et son moteur sait deja chiffrer un voyage
     hors de France : il le facture HORS TAXES et impose des conditions d'annulation
     (`estimation.ts` ligne 247, `annulationObligatoire`). Autrement dit tout etait pret
     SAUF le champ d'adresse, qui rendait la demande impossible a saisir : un car pour
     Barcelone ne pouvait meme pas etre demande.

     `zone=europe` leve donc la restriction de pays. Elle ne « deborde » pas sur le VTC :
     sans ce parametre, le comportement est celui d'avant, au caractere pres. */
  const zone  = req.nextUrl.searchParams.get('zone') ?? ''

  if (!q || q.length < 2) {
    return NextResponse.json({ predictions: [] })
  }

  if (!GOOGLE_KEY) {
    return NextResponse.json({ predictions: [], error: 'no_key' }, { status: 200 })
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/place/autocomplete/json')
    url.searchParams.set('input',       q)
    url.searchParams.set('key',         GOOGLE_KEY)
    url.searchParams.set('language',    'fr')
    if (zone === 'europe') {
      /* Aucune restriction de pays : `components` n'accepte que CINQ pays, ce qui ne
         couvre pas l'Europe. On garde donc la France PRIORITAIRE au classement par un
         biais geographique (non contraignant), pour que « Creil » reste « Creil » et ne
         se fasse pas doubler par une homonymie lointaine. Un lieu non joignable par la
         route reste demandable, mais l'itineraire Google n'en donnera pas de distance :
         la demande part alors « sans estimation », cas deja prevu. */
      url.searchParams.set('location', '46.6,2.4')
      url.searchParams.set('radius',   '800000')
    } else {
      // FR + BE : élargi pour les trajets longue distance Nord/Belgique (zones LILLE/BXL)
      url.searchParams.set('components',  'country:fr|country:be')
    }
    url.searchParams.set('types',       'geocode|establishment')
    if (token) url.searchParams.set('sessiontoken', token)

    const res  = await fetch(url.toString(), { next: { revalidate: 0 } })
    const json = await res.json()

    if (json.status !== 'OK' && json.status !== 'ZERO_RESULTS') {
      return NextResponse.json({ predictions: [], error: json.status }, { status: 200 })
    }

    return NextResponse.json({
      predictions: (json.predictions ?? []).map((p: any) => ({
        place_id:     p.place_id,
        description:  p.description,
        main:         p.structured_formatting?.main_text ?? p.description,
        secondary:    p.structured_formatting?.secondary_text ?? '',
        types:        p.types ?? [],
      })),
    })
  } catch {
    return NextResponse.json({ predictions: [], error: 'fetch_error' }, { status: 200 })
  }
}
