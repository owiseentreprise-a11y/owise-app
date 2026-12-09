import type { Metadata } from 'next'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import VitrineBody from '@/components/VitrineBody'
import './vitrine.css'
import { IDENTITE_OWISE, ficheAvis, lireAvis } from '@/lib/identite-owise'
import { chargerParametres, paramsPourNavigateur } from '@/lib/tarification'
import { COLONNES_GRILLE } from '@/lib/calcPrix'
import { chauffeurPrive, libelleLien } from '@/lib/libelle-visible'

const BASE = 'https://www.owise.fr'

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: 'Owise — Chauffeur Privé VTC · Paris, IDF & Oise',
  description:
    'Chauffeurs VTC professionnels à Paris, Île-de-France et Oise. Transferts aéroport CDG, Orly, Beauvais. Tarif fixe garanti, disponible 24h/24. Réservation en ligne immédiate.',
  keywords: [
    'VTC Paris',
    'chauffeur privé Paris',
    'transfert aéroport CDG',
    'transfert aéroport Orly',
    'VTC Île-de-France',
    'VTC Oise',
    'taxi luxe Paris',
    'chauffeur entreprise Paris',
    'VTC Compiègne',
    'VTC Chantilly',
    'réservation VTC en ligne',
  ],
  robots: { index: true, follow: true },
  authors: [{ name: 'Owise', url: BASE }],
  alternates: { canonical: `${BASE}/` },
  openGraph: {
    type: 'website',
    url: `${BASE}/`,
    title: 'Owise — Chauffeur Privé VTC · Paris & IDF',
    description:
      "Chauffeurs professionnels, tarif fixe garanti, disponible 24h/24. Réservez votre VTC à Paris, en IDF et dans l'Oise.",
    locale: 'fr_FR',
    siteName: 'Owise',
    images: [{ url: `${BASE}/brand_assets/hero-paris-night.webp`, width: 1920, height: 1080, alt: 'Avenue des Champs-Élysées de nuit avec l\'Arc de Triomphe illuminé, Paris' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Owise — Chauffeur Privé VTC',
    description: 'VTC haut de gamme à Paris. Tarif fixe, chauffeurs certifiés, disponible 24h/24.',
    images: [`${BASE}/brand_assets/hero-paris-night.webp`],
  },
  icons: {
    icon: '/brand_assets/favicon.svg',
    apple: '/brand_assets/favicon.svg',
  },
}

// JSON-LD structuré pour les moteurs de recherche
const jsonLd = {
  '@context': 'https://schema.org',
  '@type': ['TaxiService', 'LocalBusiness'],
  // Nom, image, adresse, position, téléphone : une seule définition pour tout
  // le site, dans src/lib/identite-owise.ts.
  ...IDENTITE_OWISE,
  description: 'Service VTC de prestige à Paris, Île-de-France et Oise. Transferts aéroport CDG, Orly, Beauvais. Tarif fixe garanti, disponible 24h/24. Creil, Chantilly, Senlis, Compiègne.',
  url: BASE,
  areaServed: [
    { '@type': 'City', name: 'Paris' },
    { '@type': 'State', name: 'Île-de-France' },
    { '@type': 'City', name: 'Creil' },
    { '@type': 'City', name: 'Chantilly' },
    { '@type': 'City', name: 'Senlis' },
    { '@type': 'City', name: 'Compiègne' },
    { '@type': 'City', name: 'Beauvais' },
    { '@type': 'City', name: 'Gouvieux' },
    { '@type': 'City', name: 'Lamorlaye' },
    { '@type': 'City', name: 'Pontoise' },
    { '@type': 'City', name: 'Cergy' },
    { '@type': 'City', name: 'Versailles' },
    { '@type': 'AdministrativeArea', name: 'Oise' },
    { '@type': 'AdministrativeArea', name: 'Val-d\'Oise' },
  ],
  priceRange: '€€',
  openingHoursSpecification: {
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],
    opens: '00:00',
    closes: '23:59',
  },
  potentialAction: {
    '@type': 'ReserveAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: `${BASE}/reserver`,
      actionPlatform: [
        'http://schema.org/DesktopWebPlatform',
        'http://schema.org/MobileWebPlatform',
      ],
    },
    result: { '@type': 'Reservation', name: 'Réservation VTC Owise' },
  },
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'Services VTC Owise',
    itemListElement: [
      // Ces quatre descriptions partent à Google. Elles annoncaient encore les
      // montants d'avant les corrections des etapes 37 a 49 : les cartes
      // visibles avaient ete corrigees, ce bloc-ci non. Trois d'entre elles
      // annoncaient MOINS que le prix reel — un client arrivait avec un prix en
      // tete plus bas que celui qu'il paierait.
      //
      // Chaque montant est un forfait de la grille, confirme par calculerPrix()
      // en berline : contrôle `verifier-offres-jsonld.mjs`.
      //
      // Deux regles tirees de l'erreur d'origine :
      //   — pas de « des » : ces offres nomment UN trajet precis, donc un prix
      //     exact, pas un minimum. « Oise → BVA des 40 € » promettait a tout un
      //     departement un prix qui n'existait nulle part (le vrai minimum, 59 €,
      //     part de Beauvais-VILLE, a 5 km de son propre aeroport ; depuis
      //     Compiegne le meme trajet vaut 139 €, soit 80 € d'ecart).
      //   — le vehicule est nomme : premium et van coutent 1,5x et 1,7x.
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Transfert aéroport CDG', description: 'Paris → CDG 69 € en berline, tarif fixe' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Transfert aéroport Orly', description: 'Paris → Orly 59 € en berline, tarif fixe' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Transfert aéroport Beauvais-Tillé (BVA)', description: 'Creil → Beauvais-Tillé 69 € en berline, tarif fixe' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'VTC Creil → CDG', description: 'Creil → CDG 59 € en berline, tarif fixe' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Compte entreprise VTC', description: 'Facturation mensuelle, multi-collaborateurs' } },
    ],
  },
  sameAs: ['https://owise.fr', 'https://facebook.com/Owise.vtc', 'https://www.tiktok.com/@owise857'],
  // La note est ajoutee au rendu, depuis le compteur reel (voir plus bas).
}

const jsonLdWebSite = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Owise',
  url: BASE,
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: `${BASE}/reserver?q={search_term_string}` },
    'query-input': 'required name=search_term_string',
  },
}

const jsonLdOrganization = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  ...IDENTITE_OWISE,
  // L'entite juridique porte le nom court ; la fiche commerciale garde le nom
  // complet. L'ordre compte : ces deux lignes doivent rester apres le socle.
  name: 'Owise',
  legalName: 'Owise',
  url: BASE,
  sameAs: [
    'https://owise.fr',
    'https://www.owise.fr',
    'https://facebook.com/Owise.vtc',
    'https://www.tiktok.com/@owise857',
  ],
  description: 'Plateforme de chauffeur privé VTC — Oise, Île-de-France et Paris. Tarif fixe garanti, disponible 24h/24.',
}

export const revalidate = 3600


export default async function VitrinePage() {
  const admin = createAdminClient()
  const [{ data: tarifs }, { data: zones }, { data: grille }, { data: params }] = await Promise.all([
    admin.from('tarifs').select('*')   /* '*' et pas une liste : voir la note dans tarification.ts */,
    admin.from('zones').select('id,code,type,prefixes_postaux').neq('code','HORS').eq('active', true),
    admin.from('grilles_tarifaires').select(COLONNES_GRILLE),
    chargerParametres(admin).then(d => ({ data: d })),
  ])
  // Le nombre d'avis vient de la base, jamais du code : le site a annonce
  // « 5 avis » alors que la fiche Google en portait 7.
  const avis = await lireAvis(admin)
  const jsonLdAvecAvis = { ...jsonLd, aggregateRating: ficheAvis(avis.nombre, avis.note) }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdAvecAvis) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdWebSite) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdOrganization) }}
      />
      {/* `palette="a"` : la palette A, sur l'accueil et nulle part ailleurs.
          Les 38 pages villes ne passent pas cette prop — voir VitrineBody. */}
      {/* La section de maillage interne est passée en `avantPied`.
          Rendue telle quelle APRÈS <VitrineBody/>, elle s'affichait sous le
          pied de page et son copyright — mesuré le 2026-12-06 : le pied
          commençait à 11 724 px et 1 656 px de contenu le suivaient.
          Le pied de page vit à l'intérieur de VitrineBody ; `avantPied` est
          le seul point d'accroche qui permette de passer devant lui. */}
      <VitrineBody
        tarifs={tarifs ?? []} zones={zones ?? []} grille={grille ?? []}
        params={paramsPourNavigateur(params)} palette="a"
        avantPied={
      <>
      {/* Maillage interne — rendu côté serveur, lu par Google.
          Raccourci le 2026-12-09 (lot B) : 34 cartes avec prix et descriptif
          faisaient 4 000 px sur téléphone, soit 5 écrans. Les mêmes liens
          tiennent en pastilles, sans prix : des prix écrits à la main ici
          ont déjà contredit leurs pages (« dès 59 € » contre 69 €). Chaque
          page de ville donne son prix. */}
      <section className="ed-section ed-claire" style={{ background: 'var(--ed-fond-clair)', padding: '56px 24px 48px' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto' }}>
          <h2 style={{ fontFamily: 'var(--font-cormorant, Georgia), serif', fontSize: 36, fontWeight: 500, color: 'var(--ed-titre)', margin: '0 0 8px', textAlign: 'center' }}>
            Nos zones desservies
          </h2>
          <p style={{ textAlign: 'center', color: 'var(--ed-texte-2)', fontSize: 15, maxWidth: 560, margin: '0 auto 28px' }}>
            Chauffeur privé disponible 24h/24 à Paris, en Île-de-France et dans l&apos;Oise. Tarif fixe depuis votre adresse.
          </p>
          {([
            ['Villes et aéroports', [
              ['vtc-aeroport-cdg', 'VTC Aéroport CDG'],
              ['vtc-aeroport-orly', 'VTC Aéroport Orly'],
              ['vtc-paris', 'VTC Paris'],
              ['vtc-aeroport-beauvais', 'VTC Aéroport Beauvais-Tillé'],
              ['vtc-creil', 'VTC Creil & Oise Sud'],
              ['vtc-chantilly', 'VTC Chantilly'],
              ['vtc-senlis', 'VTC Senlis & Environs'],
              ['vtc-gouvieux', 'VTC Gouvieux & Lamorlaye'],
              ['vtc-lamorlaye', 'VTC Lamorlaye'],
              ['vtc-compiegne', 'VTC Compiègne'],
              ['vtc-pontoise', 'VTC Pontoise & Cergy'],
              ['vtc-versailles', 'VTC Versailles & Yvelines'],
              ['vtc-coye-la-foret', 'VTC Coye-la-Forêt'],
              ['vtc-orry-la-ville', 'VTC Orry-la-Ville'],
              ['vtc-la-chapelle-en-serval', 'VTC La Chapelle-en-Serval'],
              ['vtc-boran-sur-oise', 'VTC Boran-sur-Oise'],
              ['vtc-precy-sur-oise', 'VTC Précy-sur-Oise'],
              ['vtc-luzarches', 'VTC Luzarches'],
              ['vtc-clermont', 'VTC Clermont (Oise)'],
              ['vtc-liancourt', 'VTC Liancourt · Rantigny'],
              ['vtc-chambly', 'VTC Chambly'],
              ['vtc-meru', 'VTC Méru · Oise Ouest'],
              ['vtc-verberie', 'VTC Verberie'],
              ['vtc-noyon', 'VTC Noyon · Oise Nord'],
            ]],
            ['Trajets Oise → aéroports', [
              ['vtc-chantilly-cdg', 'VTC Chantilly → CDG'],
              ['vtc-creil-cdg', 'VTC Creil → CDG'],
              ['vtc-senlis-cdg', 'VTC Senlis → CDG'],
              ['vtc-compiegne-cdg', 'VTC Compiègne → CDG'],
              ['vtc-chantilly-orly', 'VTC Chantilly → Orly'],
              ['vtc-creil-orly', 'VTC Creil → Orly'],
              ['vtc-senlis-orly', 'VTC Senlis → Orly'],
              ['vtc-compiegne-orly', 'VTC Compiègne → Orly'],
              ['vtc-chantilly-beauvais', 'VTC Chantilly → Beauvais-Tillé'],
              ['vtc-creil-beauvais', 'VTC Creil → Beauvais-Tillé'],
            ]],
          ] as [string, [string, string][]][]).map(([titre, liens]) => (
            <div key={titre} style={{ marginTop: 24 }}>
              <h3 style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 16, fontWeight: 600, color: 'var(--ed-titre)', margin: '0 0 12px', textAlign: 'center' }}>{titre}</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                {liens.map(([slug, titreLien]) => (
                  <Link key={slug} href={`/${slug}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', borderRadius: 999, background: 'var(--ed-carte)', border: '1px solid rgba(var(--ed-filet-rvb),.1)', color: 'var(--ed-titre)', fontSize: 14, textDecoration: 'none' }}>
                    {libelleLien(titreLien)}
                  </Link>
                ))}
              </div>
            </div>
          ))}
          <div style={{ textAlign: 'center', marginTop: 28 }}>
            <Link href="/blog" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, fontSize: 14, color: 'var(--ed-accent)', textDecoration: 'none', fontWeight: 500 }}>
              Voir nos guides et conseils →
            </Link>
          </div>
        </div>
      </section>
      </>
        }
      />
    </>
  )
}
