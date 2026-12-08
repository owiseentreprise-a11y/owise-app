/**
 * Page « VTC vers un parc de loisirs » — Parc Astérix et Disneyland Paris.
 *
 * POURQUOI (2026-11-29) : demande de l'exploitant, à mettre en avant l'été.
 * Des familles de 4 à 7 personnes, donc souvent un van : les courses les
 * mieux payées. Deux pages distinctes, parce que les deux recherches le sont
 * (« vtc parc astérix », « vtc disneyland »), et un texte propre à chaque
 * parc : le même jour, Search Console montrait que Google laisse de côté les
 * pages trop semblables sur un même sujet.
 *
 * AUCUN PRIX N'EST ÉCRIT ICI. Les distances viennent de
 * src/data/trajets-parcs.ts (mesurées par Google, datées) ; chaque prix est
 * décidé à l'affichage par prixForfaitOuKm (calcPrix.ts) — la même décision
 * que le garde-fou du paiement : forfait de la grille si les deux zones en
 * ont un, sinon prix au km. Un tarif changé dans /admin/tarifs change ces
 * pages à la reconstruction suivante (au plus une heure).
 * Contrôle : scripts/test-pages-parcs.mts.
 */
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { GAMME } from '@/lib/gamme'
import { BASE_OWISE, IDENTITE_OWISE, ficheAvis, lireAvis } from '@/lib/identite-owise'
import { EMAIL_DEVIS, telephoneLisible } from '@/lib/devis-et-tarifs'
import { prixForfaitOuKm } from '@/lib/calcPrix'
import { chargerTarification, type Tarification } from '@/lib/tarification'
import { formaterMontant } from '@/lib/montant'
import { TRAJETS_PARCS, TRAJETS_PARCS_MESURES_LE, type TrajetParc } from '@/data/trajets-parcs'

export type CleParc = 'asterix' | 'disney'

/** Ce qui change d'un parc à l'autre : le texte. Les prix, eux, sont calculés. */
export type ContenuParc = {
  cle: CleParc
  chemin: string
  /** L'autre parc, pour le lien de bas de page. */
  autre: { chemin: string; nom: string }
  surtitre: string
  h1: string
  intro: string
  /** Les départs mis en avant dans le titre et la description (noms de trajets-parcs.ts). */
  vedettes: [string, string]
  pratique: { titre: string; texte: string }[]
  /** Questions propres au parc ; les questions communes sont ajoutées par la page. */
  faq: { q: string; a: string }[]
}

type Lecture = { tar: Tarification; avis: { nombre: number; note: number } }

export async function lireParc(): Promise<Lecture> {
  const admin = createAdminClient()
  const [tar, avis] = await Promise.all([chargerTarification(admin), lireAvis(admin)])
  return { tar, avis }
}

/** Le prix affiché d'un trajet, arrondi à l'euro comme partout sur le site ; null si incalculable. */
export function prixParc(l: Lecture, cle: CleParc, t: TrajetParc, vehicule: string): number | null {
  const parc = TRAJETS_PARCS[cle]
  const r = prixForfaitOuKm(
    { codePostal: t.codePostal, libelle: t.saisie },
    { codePostal: parc.codePostal, libelle: parc.saisie },
    t.km, vehicule, '', l.tar,
  )
  return r ? Math.round(r.prix) : null
}

export function trajetParNom(cle: CleParc, nom: string): TrajetParc | undefined {
  return TRAJETS_PARCS[cle].trajets.find(t => t.nom === nom)
}

const lienReserver = (depart: string, arrivee: string) =>
  `/reserver?depart=${encodeURIComponent(depart)}&arrivee=${encodeURIComponent(arrivee)}`

/** Titre et description de la page, avec les prix du moment. */
export async function metaParc(c: ContenuParc) {
  const l = await lireParc()
  const parc = TRAJETS_PARCS[c.cle]
  const [a, b] = c.vedettes.map(n => {
    const t = trajetParNom(c.cle, n)
    return t ? { nom: n, prix: prixParc(l, c.cle, t, 'berline') } : null
  })
  const url = `${BASE_OWISE}${c.chemin}`
  const titre = `VTC ${parc.nom} — chauffeur privé, prix fixe pour toute la famille`
  const description = a?.prix && b?.prix
    ? `Chauffeur privé jusqu’au ${parc.nom} : depuis ${a.nom} ${formaterMontant(a.prix)}, depuis ${b.nom} ${formaterMontant(b.prix)} en berline, voiture entière. Van 7 places pour les familles, prix fixe annoncé à la réservation.`
    : `Chauffeur privé jusqu’au ${parc.nom} depuis Paris, les aéroports et l’Oise. Van 7 places pour les familles, prix fixe annoncé à la réservation.`
  return {
    title: titre,
    description,
    alternates: { canonical: url },
    openGraph: { title: titre, description, url, type: 'website' as const, locale: 'fr_FR' },
  }
}

export async function PageParc({ c }: { c: ContenuParc }) {
  const l = await lireParc()
  const parc = TRAJETS_PARCS[c.cle]
  const url = `${BASE_OWISE}${c.chemin}`
  const vehicules = GAMME.filter(v => ['berline', 'berline_premium', 'van'].includes(v.cle))
  const lignes = parc.trajets
    .map(t => ({ t, prix: Object.fromEntries(vehicules.map(v => [v.cle, prixParc(l, c.cle, t, v.cle)])) as Record<string, number | null> }))
    .filter(x => x.prix.berline != null)
  const params = l.tar.params
  const siege = params?.supplement_siege_enfant_actif && params.supplement_siege_enfant_prix != null
    ? Number(params.supplement_siege_enfant_prix) : null

  const prixDe = (nom: string, v = 'berline') => lignes.find(x => x.t.nom === nom)?.prix[v] ?? null
  const FAQ = [
    ...c.vedettes.flatMap(nom => {
      const b = prixDe(nom), van = prixDe(nom, 'van')
      return b == null ? [] : [{
        q: `Combien coûte un chauffeur privé ${nom} → ${parc.nom} ?`,
        a: `Environ ${formaterMontant(b)} en berline (jusqu’à 3 passagers)${van != null ? ` et ${formaterMontant(van)} en van 7 places` : ''}, pour la voiture entière et non par personne. `
          + `Le prix exact se calcule à votre adresse sur la page de réservation et ne change plus une fois confirmé.`,
      }]
    }),
    ...c.faq,
    {
      q: 'Peut-on faire l’aller le matin et le retour le soir ?',
      a: 'Oui. Réservez deux trajets : l’aller à l’heure de votre choix, le retour à l’heure de fermeture ou plus tôt. Chaque trajet est au prix du tableau. Si vous préférez garder le chauffeur avec vous toute la journée, voyez notre formule de chauffeur à l’heure.',
    },
    {
      q: 'Avez-vous des sièges pour les enfants ?',
      a: siege != null
        ? `Oui, sur demande, pour ${formaterMontant(siege)} par siège. Précisez l’âge des enfants par WhatsApp ou par téléphone après votre réservation, pour que le chauffeur arrive équipé.`
        : 'Précisez l’âge des enfants par WhatsApp ou par téléphone avant le trajet : nous vous dirons ce que le chauffeur peut prévoir.',
    },
    {
      q: 'Le prix change-t-il avec les bouchons ?',
      a: 'Non. Le prix est fixé à la réservation et ne bouge plus, quels que soient le trafic ou la durée du trajet.',
    },
  ]

  const serviceLd = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    serviceType: `Transfert avec chauffeur (VTC) vers ${parc.nom}`,
    provider: { '@type': 'LocalBusiness', ...IDENTITE_OWISE },
    areaServed: [{ '@type': 'City', name: 'Paris' }, { '@type': 'AdministrativeArea', name: 'Oise' }, { '@type': 'AdministrativeArea', name: 'Île-de-France' }],
    url,
    offers: lignes.map(x => ({
      '@type': 'Offer',
      name: `${x.t.nom} → ${parc.nom} en berline`,
      price: String(x.prix.berline),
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
      { '@type': 'ListItem', position: 2, name: `VTC ${parc.nom}`, item: url },
    ],
  }

  const or = 'var(--gold)', creme = 'var(--t1)', doux = 'var(--t2)'
  const titreSerif = 'var(--font-cormorant, Georgia), serif'
  const carte = { background: 'var(--papier)', border: '1px solid rgba(var(--contraste-rvb),.08)', borderRadius: 14 } as const
  const whatsapp = `https://wa.me/${IDENTITE_OWISE.telephone.replace(/\D/g, '')}?text=${encodeURIComponent(`Bonjour, je souhaite un prix pour aller au ${parc.nom}`)}`

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(filAriane) }} />
      <style>{`
        .pk-table { border-collapse: collapse; width: 100%; font-size: 14px; }
        .pk-table th { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: var(--t2); font-weight: 500; text-align: left; padding: 10px 12px; border-bottom: 1px solid rgba(var(--contraste-rvb),.1); white-space: nowrap; }
        .pk-table td { padding: 11px 12px; border-bottom: 1px solid rgba(var(--contraste-rvb),.06); color: var(--t1); }
        .pk-table .n { text-align: right; font-family: var(--font-jetbrains), monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .pk-table .km { display: block; color: var(--t2); font-size: 12px; font-family: var(--font-dm-sans), sans-serif; font-weight: 400; }
        .pk-lien { color: var(--gold); text-decoration: none; font-weight: 600; font-size: 13px; white-space: nowrap; border-radius: 6px; transition: color .15s; }
        .pk-lien:hover { color: var(--gold-bright, #DDB95A); text-decoration: underline; text-underline-offset: 3px; }
        .pk-lien:focus-visible { outline: 2px solid var(--gold); outline-offset: 3px; }
        .pk-lien:active { opacity: .75; }
        .pk-depart { color: inherit; text-decoration: none; font-weight: 500; }
        .pk-depart:hover { color: var(--gold); }
        .pk-depart:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; border-radius: 4px; }
        .pk-depart:active { opacity: .75; }
        .pk-tw { overflow-x: auto; }
        .pk-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
        /* Téléphone (390 px) : la Premium et la colonne de lien cèdent la place,
           le départ devient le lien. Berline et van restent : ce sont les deux
           choix d'une famille. */
        @media (max-width: 560px) {
          .pk-table .pk-premium, .pk-table .pk-col-lien { display: none; }
          .pk-table th, .pk-table td { padding-left: 8px; padding-right: 8px; }
          .pk-lien-secondaire { display: none; }
          .pk-entete { gap: 10px; padding-left: 16px; padding-right: 16px; }
        }
      `}</style>

      <main className="vt vt-palette-a" style={{ minHeight: '100vh', fontFamily: "var(--font-dm-sans), 'DM Sans', sans-serif" }}>

        {/* Un <div role="navigation"> et non un <nav> : vitrine.css style l'ÉLÉMENT nav. */}
        <header className="pk-entete" style={{
          background: 'var(--nuit)', borderBottom: '1px solid rgba(var(--contraste-rvb),.08)', padding: '13px 20px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap',
        }}>
          <Link href="/" style={{ color: or, textDecoration: 'none', fontSize: 17, fontWeight: 600, letterSpacing: '.14em' }}>OWISE</Link>
          <div role="navigation" aria-label="Liens utiles" style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
            <Link href={c.autre.chemin} className="pk-lien-secondaire" style={{ color: doux, textDecoration: 'none' }}>{c.autre.nom}</Link>
            <Link href="/reserver" className="pk-lien-secondaire" style={{ color: doux, textDecoration: 'none' }}>Réserver</Link>
            <a href={`tel:${IDENTITE_OWISE.telephone}`} data-contact={`Appeler · en-tête ${parc.nom}`} style={{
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

        <section style={{ background: 'var(--nuit)', padding: 'clamp(26px, 5vw, 48px) 20px clamp(34px, 5vw, 50px)' }}>
          <div style={{ maxWidth: 940, margin: '0 auto' }}>
            <p style={{ fontSize: 12, letterSpacing: '.22em', textTransform: 'uppercase', color: or, marginBottom: 18 }}>{c.surtitre}</p>
            <h1 style={{ fontFamily: titreSerif, fontSize: 'clamp(29px, 6vw, 56px)', fontWeight: 500, lineHeight: 1.08, color: creme, margin: '0 0 20px', textWrap: 'balance' }}>
              {c.h1}
            </h1>
            <p style={{ fontSize: 16.5, lineHeight: 1.75, color: doux, maxWidth: 660, margin: '0 0 22px' }}>{c.intro}</p>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {['Prix fixe pour la voiture entière', 'Van 7 places pour la famille', 'Prise en charge à votre porte', siege != null ? 'Siège enfant sur demande' : 'Bagages et poussettes'].map(t => (
                <li key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: creme, lineHeight: 1.4, padding: '8px 14px', borderRadius: 999, background: 'rgba(var(--contraste-rvb),.05)', border: '1px solid rgba(var(--contraste-rvb),.10)' }}>
                  <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', background: or, flexShrink: 0 }} />{t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="prix" style={{ padding: '36px 20px 44px', maxWidth: 940, margin: '0 auto' }}>
          <h2 style={{ fontFamily: titreSerif, fontSize: 'clamp(23px, 3.4vw, 32px)', fontWeight: 500, color: creme, margin: '0 0 6px' }}>
            Prix jusqu’au {parc.nom}, voiture entière
          </h2>
          <p style={{ fontSize: 14, color: doux, margin: '0 0 18px', maxWidth: 680, lineHeight: 1.65 }}>
            Aller simple, péages compris, quel que soit le nombre de passagers dans la limite du véhicule. Le prix exact se calcule à votre adresse :
            touchez un départ pour l’obtenir et réserver.
          </p>
          <div className="pk-tw" style={{ ...carte, padding: '4px 6px' }}>
            <table className="pk-table">
              <thead>
                <tr>
                  <th>Départ</th>
                  {vehicules.map(v => <th key={v.cle} className={`n${v.cle === 'berline_premium' ? ' pk-premium' : ''}`}>{v.nom}</th>)}
                  <th className="pk-col-lien"></th>
                </tr>
              </thead>
              <tbody>
                {lignes.map(x => (
                  <tr key={x.t.nom}>
                    <td>
                      <Link className="pk-depart" href={lienReserver(x.t.saisie, parc.saisie)}>{x.t.nom}</Link>
                      {/* Le trajet est écrit en entier, pas seulement le départ : dans
                          llms-full.txt le tableau devient une ligne de texte, et
                          « Aéroport CDG 18 km 59,00 € » s'y lisait comme le prix
                          d'un trajet VERS CDG (verifier-llms-full, 2026-11-29). */}
                      <span className="km">→ {parc.nom}, {x.t.km} km</span>
                    </td>
                    {vehicules.map((v, i) => (
                      <td key={v.cle} className={`n${v.cle === 'berline_premium' ? ' pk-premium' : ''}`}>
                        {formaterMontant(x.prix[v.cle])}
                        {/* Fin de ligne : un point que seuls les lecteurs d'écran et
                            llms-full.txt voient. Sans lui, la ligne aplatie collait ses
                            prix au départ de la ligne suivante (« 116 € … Aéroport CDG »). */}
                        {i === vehicules.length - 1 && <span className="pk-sr">.</span>}
                      </td>
                    ))}
                    <td className="pk-col-lien" style={{ textAlign: 'right' }}>
                      <Link className="pk-lien" href={lienReserver(x.t.saisie, parc.saisie)} aria-label={`Prix exact ${x.t.nom} → ${parc.nom}`}>Prix exact</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 12.5, color: doux, margin: '12px 0 0', lineHeight: 1.6 }}>
            Berline jusqu’à 3 passagers, Premium jusqu’à 4, van jusqu’à 7. Distances mesurées par la route le{' '}
            {new Date(TRAJETS_PARCS_MESURES_LE + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })} ;
            l’itinéraire peut varier de quelques kilomètres. Majorations éventuelles de nuit ou de week-end affichées avant la réservation.
          </p>
        </section>

        <section style={{ padding: '0 20px 44px', maxWidth: 940, margin: '0 auto' }}>
          <h2 style={{ fontFamily: titreSerif, fontSize: 'clamp(23px, 3.4vw, 32px)', fontWeight: 500, color: creme, margin: '0 0 14px' }}>
            Bon à savoir
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            {c.pratique.map(b => (
              <div key={b.titre} style={{ ...carte, padding: '16px 18px' }}>
                <h3 style={{ fontSize: 14, fontWeight: 600, color: creme, margin: '0 0 6px' }}>{b.titre}</h3>
                <p style={{ fontSize: 13.5, lineHeight: 1.6, color: doux, margin: 0 }}>{b.texte}</p>
              </div>
            ))}
          </div>
        </section>

        <section style={{ padding: '0 20px 56px', maxWidth: 760, margin: '0 auto' }}>
          <h2 style={{ fontFamily: titreSerif, fontSize: 'clamp(23px, 3.4vw, 32px)', fontWeight: 500, color: creme, margin: '0 0 18px' }}>Questions fréquentes</h2>
          {FAQ.map(f => (
            <div key={f.q} style={{ borderTop: '1px solid rgba(var(--contraste-rvb),.08)', padding: '18px 0' }}>
              <h3 style={{ fontSize: 15.5, fontWeight: 600, color: creme, margin: '0 0 7px' }}>{f.q}</h3>
              <p style={{ fontSize: 14.5, lineHeight: 1.7, color: doux, margin: 0 }}>{f.a}</p>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 22 }}>
            <Link href={`/reserver?arrivee=${encodeURIComponent(parc.saisie)}`} className="pk-lien" style={{ padding: '12px 20px', border: '1px solid rgba(var(--or-rvb),.4)', borderRadius: 10 }}>Calculer mon prix et réserver →</Link>
            <a href={whatsapp} data-contact={`WhatsApp · page ${parc.nom}`} target="_blank" rel="noopener" className="pk-lien" style={{ padding: '12px 20px', border: '1px solid rgba(var(--contraste-rvb),.15)', borderRadius: 10 }}>Demander par WhatsApp</a>
          </div>
        </section>

        <footer style={{ borderTop: '1px solid rgba(var(--contraste-rvb),.08)', padding: '26px 20px 40px', maxWidth: 940, margin: '0 auto', fontSize: 13, color: doux, lineHeight: 1.8 }}>
          <div style={{ marginBottom: 8 }}>
            <Link href="/" style={{ color: or, textDecoration: 'none' }}>Owise</Link>{' · '}
            <Link href={c.autre.chemin} style={{ color: doux, textDecoration: 'none' }}>Chauffeur privé {c.autre.nom}</Link>{' · '}
            <Link href="/mise-a-disposition" style={{ color: doux, textDecoration: 'none' }}>Chauffeur à l’heure</Link>{' · '}
            <Link href="/reserver" style={{ color: doux, textDecoration: 'none' }}>Réserver un transfert</Link>{' · '}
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
