/**
 * VTC longue distance — les trajets de plus de 100 km, depuis Paris et l'Oise.
 *
 * POURQUOI CETTE PAGE EXISTE (2026-11-23)
 *
 * Demande réelle mesurée : des visiteurs chiffraient Marseille → CDG,
 * Luzarches → Maubeuge, Compiègne → Bruxelles, Beauvais → Lille ; Google
 * montrait Owise sur « taxi longue distance » (17e), « vtc longue distance »
 * (17e), « trajet paris lyon chauffeur » (11e) — seuls des articles de blog y
 * répondaient. Le même jour, l'exploitant a posé la règle longue distance
 * (calcPrix.ts) : cette page l'explique et l'affiche.
 *
 * AUCUN PRIX N'EST ÉCRIT DANS CE FICHIER
 *
 * Les distances viennent de src/data/distances-longue-distance.ts (mesurées
 * par Google, datées). Les prix sont calculés à l'affichage par
 * `calculerPrixKm`, avec les tarifs et le seuil du moment — exactement la
 * fonction de la page de réservation. Changer un tarif dans /admin/tarifs
 * change cette page à la prochaine reconstruction (au plus une heure).
 * Si la règle est coupée (seuil à 0), la page le dit sans rien inventer.
 * Contrôle : scripts/test-page-longue-distance.mts.
 */
import type { Metadata } from 'next'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { GAMME } from '@/lib/gamme'
import { BASE_OWISE, IDENTITE_OWISE, ficheAvis, lireAvis } from '@/lib/identite-owise'
import { EMAIL_DEVIS, telephoneLisible } from '@/lib/devis-et-tarifs'
import { calculerPrixKm, regleLongueDistance, tarifPourVehicule, type TarifCalc, type ParamsCalc } from '@/lib/calcPrix'
import { chargerParametres } from '@/lib/tarification'
import { formaterMontant } from '@/lib/montant'
import { DESTINATIONS_LONGUE_DISTANCE, DEPARTS_LONGUE_DISTANCE, DISTANCES_MESUREES_LE, type CleDepartLD } from '@/data/distances-longue-distance'
import '../vitrine.css'

export const revalidate = 3600

const CHEMIN = '/vtc-longue-distance'
const URL_FR = `${BASE_OWISE}${CHEMIN}`

type Lecture = { tarifs: TarifCalc[]; params: ParamsCalc | null; avis: { nombre: number; note: number } }

async function lire(): Promise<Lecture> {
  const admin = createAdminClient()
  const [{ data: tarifs }, params, avis] = await Promise.all([
    admin.from('tarifs').select('*'),   /* '*' et pas une liste : voir la note dans tarification.ts */
    chargerParametres(admin),
    lireAvis(admin),
  ])
  return { tarifs: (tarifs ?? []) as TarifCalc[], params, avis }
}

/** Le prix d'un trajet, arrondi à l'euro comme partout sur le site ; null si incalculable. */
const prix = (l: Lecture, km: number, vehicule: string, sansRetourAVide = false): number | null => {
  const p = calculerPrixKm(km, vehicule, '', l.tarifs, l.params, { sansRetourAVide })
  return p == null ? null : Math.round(p)
}
const kmDe = (ville: string, depart: CleDepartLD) => DESTINATIONS_LONGUE_DISTANCE.find(d => d.ville === ville)?.km[depart] ?? null
const prixVille = (l: Lecture, ville: string, depart: CleDepartLD = 'paris', vehicule = 'berline') => {
  const km = kmDe(ville, depart)
  return km == null ? null : prix(l, km, vehicule)
}
const lienReserver = (depart: string, arrivee: string) =>
  `/reserver?depart=${encodeURIComponent(depart)}&arrivee=${encodeURIComponent(arrivee)}`

export async function generateMetadata(): Promise<Metadata> {
  const l = await lire()
  const lille = prixVille(l, 'Lille'), lyon = prixVille(l, 'Lyon')
  const titre = 'VTC longue distance depuis Paris et l’Oise — prix fixe annoncé d’avance'
  const description = lille && lyon
    ? `Chauffeur privé pour vos longs trajets : Paris → Lille environ ${formaterMontant(lille)}, Paris → Lyon environ ${formaterMontant(lyon)} en berline, péages compris. Prix fixe à la réservation, aller-retour dans la journée sans frais de retour.`
    : 'Chauffeur privé pour vos longs trajets depuis Paris et l’Oise : Lille, Bruxelles, Lyon, Normandie. Prix fixe annoncé à la réservation, péages compris.'
  return {
    title: titre,
    description,
    alternates: { canonical: URL_FR },
    openGraph: { title: titre, description, url: URL_FR, type: 'website', locale: 'fr_FR' },
  }
}

export default async function Page() {
  const l = await lire()
  const regle = regleLongueDistance('berline', l.tarifs, l.params)
  const berline = tarifPourVehicule('berline', l.tarifs, l.params).tarif
  const pec = berline ? Number(berline.prise_en_charge) : null
  const kmNormal = berline ? Number(berline.prix_km) : null

  /* L'exemple détaillé : Paris → Bruxelles, le trajet expliqué à l'exploitant. */
  const kmBxl = kmDe('Bruxelles', 'paris')
  const bxl = kmBxl != null ? prixVille(l, 'Bruxelles') : null
  const bxlAR = kmBxl != null ? prix(l, kmBxl, 'berline', true) : null

  const vehicules = GAMME.filter(v => tarifPourVehicule(v.cle, l.tarifs, l.params).tarif)

  const FAQ = [
    ...(['Lille', 'Bruxelles', 'Lyon'] as const).flatMap(v => {
      const p = prixVille(l, v)
      return p == null ? [] : [{
        q: `Combien coûte un chauffeur privé Paris → ${v} ?`,
        a: `Environ ${formaterMontant(p)} en berline depuis le centre de Paris (${kmDe(v, 'paris')} km), pour la voiture entière, péages compris. `
          + `Le prix exact se calcule à votre adresse sur la page de réservation et ne change plus une fois confirmé.`,
      }]
    }),
    {
      q: 'Comment le prix d’un long trajet est-il calculé ?',
      a: regle && pec != null && kmNormal != null
        ? `Prise en charge ${formaterMontant(pec)}, puis ${formaterMontant(kmNormal)} par km jusqu’à ${regle.seuilKm} km. `
          + `Au-delà, chaque km compte ${formaterMontant(regle.prixKm)} en berline : votre chauffeur rentre à vide, et ce retour fait partie du prix. Les autres véhicules ont leur propre tarif, affiché plus haut.`
        : 'Le prix dépend de la distance et du véhicule ; il s’affiche avant toute réservation.',
    },
    {
      q: 'Et si je fais l’aller-retour dans la journée ?',
      a: bxl != null && bxlAR != null && bxlAR !== bxl
        ? `Le chauffeur ne rentre pas à vide : chaque trajet est alors facturé au prix normal, sans le supplément longue distance. Exemple : Paris → Bruxelles ${formaterMontant(bxl)} en aller simple, ${formaterMontant(bxlAR)} par trajet en aller-retour le même jour. Sur deux jours différents, chaque trajet est un aller simple.`
        : 'Indiquez-le à la réservation : un aller-retour le même jour est facturé sans retour à vide.',
    },
    {
      q: 'Le prix change-t-il avec les bouchons ?',
      a: 'Non. Le prix est fixé à la réservation et ne bouge plus, quels que soient le trafic ou la durée du trajet.',
    },
    {
      q: 'Peut-on faire des pauses ?',
      a: 'Oui. Sur un long trajet, votre chauffeur s’arrête à votre demande sur une aire de service, le temps d’une pause ou d’un repas.',
    },
    {
      q: 'Partez-vous aussi de l’Oise ?',
      a: 'Oui, de Chantilly, Senlis, Creil, Compiègne et toute l’Oise. Le tableau donne les prix depuis Chantilly ; pour une autre commune, le prix s’affiche à votre adresse sur la page de réservation.',
    },
  ]

  const exemples = DESTINATIONS_LONGUE_DISTANCE.map(d => ({ ...d, berlineParis: prix(l, d.km.paris, 'berline') }))
    .filter(d => d.berlineParis != null)

  const serviceLd = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    serviceType: 'Transport longue distance avec chauffeur (VTC)',
    provider: { '@type': 'LocalBusiness', ...IDENTITE_OWISE },
    areaServed: [{ '@type': 'City', name: 'Paris' }, { '@type': 'AdministrativeArea', name: 'Oise' }, { '@type': 'Country', name: 'France' }, { '@type': 'Country', name: 'Belgique' }],
    url: URL_FR,
    offers: exemples.map(d => ({
      '@type': 'Offer',
      name: `Paris → ${d.ville} en berline`,
      price: String(d.berlineParis),
      priceCurrency: 'EUR',
      availability: 'https://schema.org/LimitedAvailability',
    })),
    aggregateRating: ficheAvis(l.avis.nombre, l.avis.note),
  }
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }
  const filAriane = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Owise', item: BASE_OWISE },
      { '@type': 'ListItem', position: 2, name: 'VTC longue distance', item: URL_FR },
    ],
  }

  const or = 'var(--gold)', creme = 'var(--t1)', doux = 'var(--t2)'
  const titreSerif = 'var(--font-cormorant, Georgia), serif'
  const carte = { background: 'var(--papier)', border: '1px solid rgba(var(--contraste-rvb),.08)', borderRadius: 14 } as const

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(filAriane) }} />
      <style>{`
        @media (max-width: 560px) { .ld-lien-secondaire { display: none; } .ld-entete { gap: 10px; padding-left: 16px; padding-right: 16px; } }
        .ld-table { border-collapse: collapse; width: 100%; font-size: 14px; }
        .ld-table th { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: var(--t2); font-weight: 500; text-align: left; padding: 10px 12px; border-bottom: 1px solid rgba(var(--contraste-rvb),.1); white-space: nowrap; }
        .ld-table td { padding: 11px 12px; border-bottom: 1px solid rgba(var(--contraste-rvb),.06); color: var(--t1); }
        .ld-table .n { text-align: right; font-family: var(--font-jetbrains), monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .ld-table .km { color: var(--t2); font-size: 12.5px; }
        .ld-lien { color: var(--gold); text-decoration: none; font-weight: 600; font-size: 13px; white-space: nowrap; border-radius: 6px; transition: color .15s; }
        .ld-lien:hover { color: var(--gold-bright, #DDB95A); text-decoration: underline; text-underline-offset: 3px; }
        .ld-lien:focus-visible { outline: 2px solid var(--gold); outline-offset: 3px; }
        .ld-lien:active { opacity: .75; }
        .ld-tw { overflow-x: auto; }
        .ld-ville { color: inherit; text-decoration: none; }
        .ld-ville:hover { color: var(--gold); }
        .ld-ville:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; border-radius: 4px; }
        /* Téléphone (mesuré à 390 px) : la colonne « Depuis Chantilly » était coupée.
           On masque les km et la colonne de lien — la ville devient le lien. */
        @media (max-width: 560px) {
          .ld-table .km, .ld-table .ld-col-lien { display: none; }
          .ld-table th, .ld-table td { padding-left: 8px; padding-right: 8px; }
          .ld-table-prix { min-width: 0 !important; }
        }
      `}</style>

      <main className="vt vt-palette-a" style={{ minHeight: '100vh', fontFamily: "var(--font-dm-sans), 'DM Sans', sans-serif" }}>

        {/* En-tête : téléphoner, réserver, l'autre service. Un <div role="navigation">
            et non un <nav> : vitrine.css style l'ÉLÉMENT nav (barre fixe du site). */}
        <header className="ld-entete" style={{
          background: 'var(--nuit)', borderBottom: '1px solid rgba(var(--contraste-rvb),.08)', padding: '13px 20px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap',
        }}>
          <Link href="/" style={{ color: or, textDecoration: 'none', fontSize: 17, fontWeight: 600, letterSpacing: '.14em' }}>OWISE</Link>
          <div role="navigation" aria-label="Liens utiles" style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
            <Link href="/mise-a-disposition" className="ld-lien-secondaire" style={{ color: doux, textDecoration: 'none' }}>Chauffeur à l’heure</Link>
            <Link href="/reserver" className="ld-lien-secondaire" style={{ color: doux, textDecoration: 'none' }}>Réserver</Link>
            <a href={`tel:${IDENTITE_OWISE.telephone}`} data-contact="Appeler · en-tête longue distance" style={{
              display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 44, padding: '0 13px', borderRadius: 8, textDecoration: 'none',
              color: creme, background: 'rgba(var(--contraste-rvb),.06)', border: '1px solid rgba(var(--contraste-rvb),.12)', fontWeight: 500,
            }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
              </svg>
              {telephoneLisible(IDENTITE_OWISE.telephone)}
            </a>
          </div>
        </header>

        {/* Bandeau */}
        <section style={{ background: 'var(--nuit)', padding: 'clamp(26px, 5vw, 48px) 20px clamp(34px, 5vw, 50px)' }}>
          <div style={{ maxWidth: 940, margin: '0 auto' }}>
            <p style={{ fontSize: 12, letterSpacing: '.22em', textTransform: 'uppercase', color: or, marginBottom: 18 }}>
              Longue distance · depuis Paris et l’Oise
            </p>
            <h1 style={{ fontFamily: titreSerif, fontSize: 'clamp(29px, 6vw, 56px)', fontWeight: 500, lineHeight: 1.08, color: creme, margin: '0 0 20px', textWrap: 'balance' }}>
              Vos longs trajets en voiture avec chauffeur, au prix annoncé d’avance
            </h1>
            <p style={{ fontSize: 16.5, lineHeight: 1.75, color: doux, maxWidth: 660, margin: '0 0 22px' }}>
              Lille, Bruxelles, la Normandie, Lyon ou plus loin : un chauffeur vous prend à votre porte et vous dépose à votre adresse,
              sans changement ni correspondance. Le prix est fixé à la réservation, pour la voiture entière, et ne bouge plus.
            </p>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {['Prix fixe à la réservation', 'Péages compris', 'Aller-retour dans la journée sans frais de retour', 'Berline, Premium ou van'].map(t => (
                <li key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: creme, lineHeight: 1.4, padding: '8px 14px', borderRadius: 999, background: 'rgba(var(--contraste-rvb),.05)', border: '1px solid rgba(var(--contraste-rvb),.10)' }}>
                  <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', background: or, flexShrink: 0 }} />{t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Les prix */}
        <section id="prix" style={{ padding: '36px 20px 44px', maxWidth: 940, margin: '0 auto' }}>
          <h2 style={{ fontFamily: titreSerif, fontSize: 'clamp(23px, 3.4vw, 32px)', fontWeight: 500, color: creme, margin: '0 0 6px' }}>
            Exemples de prix indicatifs, voiture entière
          </h2>
          <p style={{ fontSize: 14, color: doux, margin: '0 0 18px', maxWidth: 680, lineHeight: 1.65 }}>
            Depuis le centre de Paris et depuis Chantilly, en berline (jusqu’à 3 passagers), péages compris. Le prix exact se calcule à votre
            adresse : choisissez une destination pour l’obtenir et réserver.
            Ces exemples sont calculés sur la distance mesurée le jour indiqué sous le tableau ; l’itinéraire peut varier de quelques kilomètres.
          </p>
          <div className="ld-tw" style={{ ...carte, padding: '4px 6px' }}>
            <table className="ld-table ld-table-prix" style={{ minWidth: 560 }}>
              <thead><tr><th>Destination</th><th className="n">Depuis Paris</th><th className="n">Depuis Chantilly</th><th className="ld-col-lien"></th></tr></thead>
              <tbody>
                {exemples.map(d => {
                  const ch = prix(l, d.km.chantilly, 'berline')
                  return (
                    <tr key={d.ville}>
                      <td style={{ fontWeight: 500 }}><Link className="ld-ville" href={lienReserver(DEPARTS_LONGUE_DISTANCE[0].adresse, d.saisie)}>{d.ville}</Link></td>
                      <td className="n">{formaterMontant(d.berlineParis)} <span className="km">· {d.km.paris} km</span></td>
                      <td className="n">{formaterMontant(ch)} <span className="km">· {d.km.chantilly} km</span></td>
                      <td className="ld-col-lien" style={{ textAlign: 'right' }}>
                        <Link className="ld-lien" href={lienReserver(DEPARTS_LONGUE_DISTANCE[0].adresse, d.saisie)} aria-label={`Prix exact Paris → ${d.ville}`}>Prix exact →</Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Les autres véhicules, sur trois trajets représentatifs */}
          <h3 style={{ fontSize: 15, fontWeight: 600, color: creme, margin: '28px 0 10px' }}>Selon le véhicule, depuis Paris</h3>
          <div className="ld-tw" style={{ ...carte, padding: '4px 6px' }}>
            <table className="ld-table" style={{ minWidth: 560 }}>
              <thead><tr><th>Destination</th>{vehicules.map(v => <th key={v.cle} className="n">{v.nom}</th>)}</tr></thead>
              <tbody>
                {(['Lille', 'Bruxelles', 'Lyon'] as const).map(ville => (
                  <tr key={ville}>
                    <td style={{ fontWeight: 500 }}>{ville}</td>
                    {vehicules.map(v => <td key={v.cle} className="n">{formaterMontant(prixVille(l, ville, 'paris', v.cle))}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 12.5, color: doux, margin: '12px 0 0', lineHeight: 1.6 }}>
            Distances mesurées par la route le {new Date(DISTANCES_MESUREES_LE + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })}.
            Berline jusqu’à 3 passagers, Premium jusqu’à 4, van jusqu’à 7, grand van 8.
          </p>
        </section>

        {/* Le calcul, dit simplement */}
        {regle && pec != null && kmNormal != null && kmBxl != null && bxl != null && (
          <section style={{ padding: '0 20px 44px', maxWidth: 940, margin: '0 auto' }}>
            <h2 style={{ fontFamily: titreSerif, fontSize: 'clamp(23px, 3.4vw, 32px)', fontWeight: 500, color: creme, margin: '0 0 14px' }}>
              Comment le prix est calculé
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              {[
                { t: `Jusqu’à ${regle.seuilKm} km`, d: `${formaterMontant(pec)} de prise en charge, puis ${formaterMontant(kmNormal)} par km en berline — le même prix que pour tous vos trajets.` },
                { t: `Au-delà de ${regle.seuilKm} km`, d: `Chaque km compte ${formaterMontant(regle.prixKm)} en berline : votre chauffeur rentre à vide, et ce retour est compris dans le prix. Pas de supplément caché.` },
                { t: 'Aller-retour dans la journée', d: `Le chauffeur ne rentre pas à vide : chaque trajet est facturé au prix normal, sans le supplément longue distance.` },
              ].map(b => (
                <div key={b.t} style={{ ...carte, padding: '16px 18px' }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: creme, marginBottom: 6 }}>{b.t}</div>
                  <div style={{ fontSize: 13.5, lineHeight: 1.6, color: doux }}>{b.d}</div>
                </div>
              ))}
            </div>
            <div style={{ ...carte, padding: '16px 18px', marginTop: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: creme, marginBottom: 8 }}>Exemple : Paris → Bruxelles, {kmBxl} km, en berline</div>
              <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 13, lineHeight: 1.8, color: doux, fontVariantNumeric: 'tabular-nums' }}>
                {formaterMontant(pec)} + {regle.seuilKm} km × {formaterMontant(kmNormal)} + {kmBxl - regle.seuilKm} km × {formaterMontant(regle.prixKm)} = <strong style={{ color: or }}>{formaterMontant(bxl)}</strong>
                {bxlAR != null && <><br />Aller-retour le même jour : {formaterMontant(bxlAR)} par trajet</>}
              </div>
            </div>
          </section>
        )}

        {/* Questions */}
        <section style={{ padding: '0 20px 56px', maxWidth: 760, margin: '0 auto' }}>
          <h2 style={{ fontFamily: titreSerif, fontSize: 'clamp(23px, 3.4vw, 32px)', fontWeight: 500, color: creme, margin: '0 0 18px' }}>Questions fréquentes</h2>
          {FAQ.map(f => (
            <div key={f.q} style={{ borderTop: '1px solid rgba(var(--contraste-rvb),.08)', padding: '18px 0' }}>
              <h3 style={{ fontSize: 15.5, fontWeight: 600, color: creme, margin: '0 0 7px' }}>{f.q}</h3>
              <p style={{ fontSize: 14.5, lineHeight: 1.7, color: doux, margin: 0 }}>{f.a}</p>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 22 }}>
            <Link href="/reserver" className="ld-lien" style={{ padding: '12px 20px', border: '1px solid rgba(var(--or-rvb),.4)', borderRadius: 10 }}>Calculer mon prix et réserver →</Link>
            <a href={`https://wa.me/${IDENTITE_OWISE.telephone.replace(/\D/g, '')}?text=${encodeURIComponent('Bonjour, je souhaite un prix pour un long trajet')}`} data-contact="WhatsApp · page longue distance" target="_blank" rel="noopener" className="ld-lien" style={{ padding: '12px 20px', border: '1px solid rgba(var(--contraste-rvb),.15)', borderRadius: 10 }}>Demander par WhatsApp</a>
          </div>
        </section>

        <footer style={{ borderTop: '1px solid rgba(var(--contraste-rvb),.08)', padding: '26px 20px 40px', maxWidth: 940, margin: '0 auto', fontSize: 13, color: doux, lineHeight: 1.8 }}>
          <div style={{ marginBottom: 8 }}>
            <Link href="/" style={{ color: or, textDecoration: 'none' }}>Owise</Link>{' · '}
            <Link href="/reserver" style={{ color: doux, textDecoration: 'none' }}>Réserver un transfert</Link>{' · '}
            <Link href="/mise-a-disposition" style={{ color: doux, textDecoration: 'none' }}>Chauffeur à l’heure</Link>{' · '}
            <Link href="/mentions-legales" style={{ color: doux, textDecoration: 'none' }}>Mentions légales</Link>
          </div>
          <div>
            <a href={`tel:${IDENTITE_OWISE.telephone}`} style={{ color: doux, textDecoration: 'none' }}>{telephoneLisible(IDENTITE_OWISE.telephone)}</a>{' · '}
            <a href={`mailto:${EMAIL_DEVIS}`} style={{ color: doux, textDecoration: 'none' }}>{EMAIL_DEVIS}</a>
          </div>
        </footer>
      </main>
    </>
  )
}
