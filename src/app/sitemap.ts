import type { MetadataRoute } from 'next'
import { createAdminClient } from '@/lib/supabase/admin'
import { DESTINATION_SLUGS, JUMEAUX_EN } from './[destination]/page'

const BASE = 'https://www.owise.fr'

/**
 * Le sitemap dit à Google quelles pages existent. Deux défauts y vivaient
 * jusqu'au 2026-09-21, tous deux invisibles sans compter les lignes :
 *
 * 1. La liste des pages villes était recopiée ici à la main. Elle comptait 37
 *    entrées quand `[destination]/page.tsx` en définissait 38 — la page
 *    vtc-goussainville, créée la veille, manquait. Elle vient désormais de
 *    DESTINATION_SLUGS, dérivé de l'objet qui crée réellement les pages.
 *
 * 2. Les articles de blog étaient plafonnés à 60 par un `.limit(60)` sans
 *    justification, alors que 129 étaient publiés : 69 articles absents du
 *    sitemap. Google accepte jusqu'à 50 000 URL par sitemap.
 */

// Garde-fou très au-dessus du nombre d'articles publiés (129 au 2026-09-21),
// très en dessous de la limite de 50 000 URL d'un sitemap. Sert uniquement à
// éviter une requête non bornée si la table grossissait anormalement.
const MAX_ARTICLES = 2000

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createAdminClient()
  let posts: { slug: string; published_at: string | null }[] = []
  try {
    const { data } = await supabase
      .from('blog_posts')
      .select('slug, published_at')
      .eq('statut', 'publie')
      .order('published_at', { ascending: false })
      .limit(MAX_ARTICLES)
    posts = data ?? []
  } catch { /* table absente au build */ }

  return [
    { url: BASE, lastModified: new Date(), changeFrequency: 'weekly', priority: 1 },
    { url: `${BASE}/faq`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/reserver`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.9 },
    /* Mise à disposition, ajoutée le 2026-11-13. Priorité 0.9 comme
       /reserver : c'est une seconde porte d'entrée commerciale, pas une page
       d'information. La demande est mesurée — « private chauffeur in paris
       for a full day, how much » montrait le site en position 9,4 sans
       qu'aucune page ne réponde. */
    { url: `${BASE}/mise-a-disposition`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.9 },
    { url: `${BASE}/aeroports`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.9 },
    /* Longue distance, ajoutée le 2026-11-23 avec la règle du même nom
       (calcPrix.ts). Seconde porte commerciale, même priorité. */
    { url: `${BASE}/vtc-longue-distance`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.9 },
    /* Parcs de loisirs, ajoutés le 2026-11-29 : familles, souvent en van. */
    { url: `${BASE}/vtc-parc-asterix`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/vtc-disneyland-paris`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    ...(posts.length > 0 ? [{ url: `${BASE}/blog`, lastModified: new Date(), changeFrequency: 'daily' as const, priority: 0.7 }] : []),
    ...DESTINATION_SLUGS.map(slug => ({
      url: `${BASE}/${slug}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    // Pages en anglais. La liste vient de JUMEAUX_EN, l'objet qui porte déjà
    // les hreflang : une page anglaise ajoutée là entre d'elle-même ici.
    ...Object.values(JUMEAUX_EN).map(chemin => ({
      url: `${BASE}${chemin}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...posts.map(p => ({
      url: `${BASE}/blog/${p.slug}`,
      lastModified: new Date(p.published_at ?? Date.now()),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ]
}
