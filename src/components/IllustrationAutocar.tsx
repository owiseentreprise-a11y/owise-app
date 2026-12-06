/**
 * ILLUSTRATION — autocar de tourisme, vue de profil.
 *
 * Pourquoi un dessin et pas une photographie : décidé le 2026-12-06. Les
 * banques d'images ne proposent que des cars qui appartiennent à quelqu'un —
 * la livrée d'un concurrent, un nom peint sur la carrosserie, une plaque
 * lisible. Les poser sur la page d'accueil d'Owise reviendrait à montrer le
 * car d'un autre. Un dessin n'appartient à personne, ne promet pas « voici
 * VOTRE car », et se tient dans la palette du site.
 *
 * Il est volontairement NEUTRE : aucune marque, aucune plaque, aucun logo.
 * Owise ne possède pas d'autocar — elle met en relation avec des autocaristes.
 * Montrer un véhicule marqué Owise serait un fait inventé.
 *
 * TROIS ESSAIS, ET CE QUI A ÉTÉ APPRIS EN LES REGARDANT (2026-12-06) :
 *
 * 1. Rapport longueur / hauteur. Un autocar fait ~12 m pour ~3,4 m, soit
 *    3,6 : 1. Le premier jet était à 5 : 1 et donnait un autobus de ville.
 * 2. Les roues. Elles font près du tiers de la hauteur et la caisse les
 *    ENTOURE : sans passage de roue creusé, le véhicule semble posé sur son
 *    ventre. Elles sont donc découpées dans la silhouette elle-même.
 * 3. Porte-à-faux avant. À 256 px pour 224 px de hauteur, l'avant devenait
 *    une dalle vide. Ramené à 246 px, avec un bouclier et un bloc optique
 *    qui lui donnent une arête.
 * 4. Les détails qu'on doit expliquer. Une girouette inclinée à 41° se
 *    lisait comme une tache de travers ; un bloc de climatisation posé sur
 *    le toit, comme une barre blanche détachée. Les deux sont partis.
 *    Ce qui ne se lit pas en une seconde dessert le dessin.
 */
type Props = { className?: string; style?: React.CSSProperties }

/* Repères géométriques, nommés pour qu'on puisse ajuster l'ensemble sans
   relire chaque coordonnée. */
const AV = 290           // centre de l'essieu avant
const AR = 830           // centre de l'essieu arrière
const SOL = 270          // bas de caisse
const RAYON_ROUE = 52    // ~1,10 m de diamètre à l'échelle du dessin
const RAYON_PASSAGE = 57

export default function IllustrationAutocar({ className, style }: Props) {
  /* La silhouette : bas de caisse, les deux passages de roue creusés,
     l'arrière arrondi, le pavillon, puis la chute du pare-brise. */
  const silhouette = [
    `M 56 ${SOL}`,
    `L ${AV - RAYON_PASSAGE} ${SOL}`,
    `A ${RAYON_PASSAGE} ${RAYON_PASSAGE} 0 0 1 ${AV + RAYON_PASSAGE} ${SOL}`,
    `L ${AR - RAYON_PASSAGE} ${SOL}`,
    `A ${RAYON_PASSAGE} ${RAYON_PASSAGE} 0 0 1 ${AR + RAYON_PASSAGE} ${SOL}`,
    `L 916 ${SOL}`,
    'C 931 270 940 258 940 241',
    'L 940 80',
    'C 940 60 925 46 905 46',
    'L 168 46',
    'C 152 46 138 53 128 66',
    'L 58 154',
    'C 49 165 44 177 44 192',
    'L 44 250',
    'C 44 261 49 270 56 270',
    'Z',
  ].join(' ')

  const pareBrise =
    'M 58 182 L 58 170 C 58 160 61 152 68 144 L 133 68 C 140 60 149 57 159 57 L 174 57 L 174 182 Z'

  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 980 352"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Illustration d’un autocar de tourisme vu de profil"
    >
      <defs>
        {/* Carrosserie : crème chaud, plus dense vers le bas — la lumière
            vient d'en haut, comme sur les photos de la flotte. */}
        <linearGradient id="ac-carrosserie" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FEFCF8" />
          <stop offset="28%" stopColor="#F6F0E6" />
          <stop offset="60%" stopColor="#EADFCE" />
          <stop offset="88%" stopColor="#D5C7B1" />
          <stop offset="100%" stopColor="#C0B096" />
        </linearGradient>

        {/* Vitrage : presque noir, le ciel s'y reflète en haut. */}
        <linearGradient id="ac-vitre" x1="0" y1="0" x2="0.18" y2="1">
          <stop offset="0%" stopColor="#4B4B66" />
          <stop offset="32%" stopColor="#1F1E2F" />
          <stop offset="100%" stopColor="#0B0B14" />
        </linearGradient>

        {/* Reflet oblique qui balaie les vitres. */}
        <linearGradient id="ac-reflet" x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="34%" stopColor="#FFFFFF" stopOpacity="0.05" />
          <stop offset="68%" stopColor="#FFFFFF" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        {/* Bas de caisse, dans l'ombre du véhicule. Opacités volontairement
            faibles : à 0,30 la moitié basse virait au kaki et la carrosserie
            n'avait plus l'air crème, mais sale. */}
        <linearGradient id="ac-bas" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1A1308" stopOpacity="0" />
          <stop offset="60%" stopColor="#1A1308" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#120D06" stopOpacity="0.24" />
        </linearGradient>

        <linearGradient id="ac-jante" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#F0EAE0" />
          <stop offset="52%" stopColor="#C2B8AA" />
          <stop offset="100%" stopColor="#7C7469" />
        </linearGradient>

        <radialGradient id="ac-pneu" cx="0.38" cy="0.3" r="0.8">
          <stop offset="0%" stopColor="#2C2A35" />
          <stop offset="100%" stopColor="#0F0F16" />
        </radialGradient>

        {/* Ombre au sol : dense sous les roues, diffuse aux extrémités. */}
        <radialGradient id="ac-ombre" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.46" />
          <stop offset="55%" stopColor="#000000" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>

        <radialGradient id="ac-phare" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#FFF2D6" stopOpacity="0.9" />
          <stop offset="46%" stopColor="#E8A24C" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#E8A24C" stopOpacity="0" />
        </radialGradient>

        {/* La silhouette sert de masque : tout ce qui est peint à
            l'intérieur s'y arrête net, y compris au-dessus des roues. */}
        <clipPath id="ac-silhouette">
          <path d={silhouette} />
        </clipPath>
      </defs>

      {/* Ombre portée */}
      <ellipse cx="500" cy="328" rx="440" ry="16" fill="url(#ac-ombre)" />
      <ellipse cx={AV} cy="325" rx="60" ry="10" fill="#000" opacity="0.32" />
      <ellipse cx={AR} cy="325" rx="60" ry="10" fill="#000" opacity="0.32" />

      {/* Carrosserie */}
      <path d={silhouette} fill="url(#ac-carrosserie)" />

      <g clipPath="url(#ac-silhouette)">
        {/* Bas de caisse assombri + jupe */}
        <rect x="20" y="198" width="940" height="88" fill="url(#ac-bas)" />
        <rect x="20" y="240" width="940" height="46" fill="#1C1509" opacity="0.15" />

        {/* Ceinture de caisse dorée — le rappel de la charte, et la ligne
            qui coupe la hauteur en deux et allonge le regard. */}
        <rect x="20" y="188" width="940" height="5" rx="2.5" fill="var(--gold)" />
        <rect x="20" y="196" width="940" height="1.6" rx="0.8" fill="var(--gold)" opacity="0.32" />

        {/* Galbe : lumière rasante sur le pavillon, arête sous les vitres */}
        <rect x="20" y="46" width="940" height="12" fill="#FFFFFF" opacity="0.42" />
        <rect x="20" y="180" width="940" height="2" fill="#FFFFFF" opacity="0.26" />

        {/* Bouclier avant : il donne une arête au nez, qui sans lui
            n'était qu'une dalle crème. */}
        <rect x="20" y="243" width="222" height="40" fill="#2F2619" opacity="0.34" />
        <rect x="20" y="243" width="222" height="2.2" rx="1.1" fill="#FFFFFF" opacity="0.34" />

        {/* Pare-brise */}
        <path d={pareBrise} fill="url(#ac-vitre)" />
        <path d={pareBrise} fill="url(#ac-reflet)" />
        <path d="M 72 174 L 128 124" stroke="#2B2A33" strokeWidth="3" strokeLinecap="round" opacity="0.6" />

        {/* Porte d'accès, entre le pare-brise et l'essieu avant */}
        <rect x="182" y="62" width="48" height="172" rx="9" fill="#241F18" opacity="0.34" />
        <rect x="187" y="68" width="38" height="116" rx="6" fill="url(#ac-vitre)" />
        <rect x="187" y="68" width="38" height="116" rx="6" fill="url(#ac-reflet)" />
        <rect x="205" y="68" width="2.2" height="116" fill="#0A0A10" opacity="0.75" />

        {/* Bandeau vitré des passagers */}
        <rect x="246" y="62" width="676" height="114" rx="18" fill="url(#ac-vitre)" />
        <rect x="246" y="62" width="676" height="114" rx="18" fill="url(#ac-reflet)" />

        {/* Montants entre les baies */}
        {[358, 470, 582, 694, 806].map(x => (
          <rect key={x} x={x} y="62" width="8" height="114" fill="url(#ac-carrosserie)" opacity="0.95" />
        ))}
        {/* Rideaux entrouverts, pour que la vitre ne soit pas un trou noir */}
        {[262, 374, 486, 598, 710, 822].map(x => (
          <rect key={x} x={x} y="68" width="15" height="102" rx="5" fill="#F2E9DA" opacity="0.11" />
        ))}

        {/* Soutes à bagages : une ligne creusée, pas deux rectangles gris.
            Les rectangles pleins du deuxième essai se lisaient comme deux
            autocollants posés sur le flanc. */}
        <rect x="352" y="204" width="398" height="30" rx="7" fill="none" stroke="#6B5C45" strokeOpacity="0.30" strokeWidth="1.6" />
        <rect x="550" y="206" width="1.6" height="26" fill="#6B5C45" opacity="0.26" />
        <rect x="352" y="205" width="398" height="1.4" rx="0.7" fill="#FFFFFF" opacity="0.22" />

        {/* Bloc optique avant */}
        <ellipse cx="74" cy="214" rx="34" ry="24" fill="url(#ac-phare)" />
        <rect x="50" y="205" width="44" height="16" rx="7" fill="#FFF7E7" opacity="0.95" />
        <rect x="50" y="246" width="34" height="9" rx="4.5" fill="var(--gold)" opacity="0.6" />

        {/* Feu arrière, rentré dans le flanc : collé au bord, il se
            confondait avec la tranche du véhicule. */}
        <rect x="898" y="204" width="19" height="32" rx="7" fill="#A33B24" opacity="0.85" />
        <rect x="898" y="204" width="19" height="10" rx="5" fill="#E0A24A" opacity="0.55" />
      </g>

      {/* Rétroviseur — hors silhouette, il dépasse de la caisse */}
      <rect x="169" y="78" width="6" height="28" rx="3" fill="#39342C" />
      <rect x="153" y="66" width="24" height="16" rx="5" fill="#39342C" />

      {/* Roues */}
      {[AV, AR].map(cx => (
        <g key={cx}>
          <circle cx={cx} cy={SOL} r={RAYON_ROUE} fill="url(#ac-pneu)" />
          <circle cx={cx} cy={SOL} r={RAYON_ROUE - 1} fill="none" stroke="#3C3A48" strokeWidth="2" />
          <circle cx={cx} cy={SOL} r="29" fill="url(#ac-jante)" />
          <circle cx={cx} cy={SOL} r="29" fill="none" stroke="#6B6459" strokeWidth="1.2" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
            <ellipse
              key={a}
              cx={cx}
              cy={SOL - 18}
              rx="4"
              ry="9"
              fill="#8D8475"
              opacity="0.8"
              transform={`rotate(${a} ${cx} ${SOL})`}
            />
          ))}
          <circle cx={cx} cy={SOL} r="8.5" fill="#554E45" />
          <circle cx={cx} cy={SOL} r="8.5" fill="none" stroke="#9C9385" strokeWidth="1" />
        </g>
      ))}

      {/* Liseré du pavillon, pour détacher le véhicule d'un fond sombre */}
      <path
        d="M 168 46 L 905 46 C 925 46 940 60 940 80"
        stroke="#FFFFFF"
        strokeOpacity="0.55"
        strokeWidth="1.6"
        fill="none"
      />
    </svg>
  )
}
