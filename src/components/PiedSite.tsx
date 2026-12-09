'use client'

/* ── LE MÊME PIED DE PAGE SUR TOUT LE SITE (lot B, 2026-12-09) ───────────
 * Sorti de `VitrineBody` tel quel, pour être rendu aussi par la FAQ, le
 * blog, les articles, la mise à disposition, la longue distance, les parcs
 * et les mentions légales — qui n'en avaient pas, ou un autre.
 * Les quatre boutons qui faisaient défiler l'accueil (« Réservation
 * immédiate », « Transferts aéroport »…) sont devenus de vrais liens :
 * hors de l'accueil, ils n'auraient mené nulle part. */

import Link from 'next/link'
import { demanderPanneauConsentement } from '@/lib/consentement'

export default function PiedSite({ lienAnglais = '/en/book' }: { lienAnglais?: string }) {
  return (
  <footer id="contact">
    <div className="footer-inner">
      <div className="footer-brand">
        <div className="brand-name" style={{alignItems:'center',gap:12,marginBottom:12}}>
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none" style={{flexShrink:0}}>
            <rect width="36" height="36" rx="8" style={{fill:'var(--encre)'}}/>
            <text x="18" y="26" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="18" fontWeight="800" fill="var(--sur-encre)">O</text>
          </svg>
          <div>
            <div style={{fontFamily:"'Plus Jakarta Sans',sans-serif",fontSize:22,fontWeight:800,letterSpacing:'.2em',color:'var(--encre)'}}>OWISE</div>
            <div style={{fontSize:12,letterSpacing:'.32em',textTransform:'uppercase',color:'rgba(var(--contraste-rvb),0.59)',marginTop:2}}>Chauffeur privé</div>
          </div>
        </div>
        <div className="brand-sub">Paris, Île-de-France & Oise.</div>
        <span className="footer-social-label">Suivez-nous</span>
        <div className="footer-social">
          <a href="https://www.facebook.com/Owise.vtc" className="fs-link" title="Facebook" target="_blank" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z"/></svg></a>
          <a href="#" className="fs-link soon" title="Instagram" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" fill="currentColor" strokeWidth="0"/></svg></a>
          <a href="https://www.tiktok.com/@owise857" className="fs-link" title="TikTok" target="_blank" rel="noopener"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.79 1.53V6.77a4.85 4.85 0 01-1.02-.08z"/></svg></a>
          <a href="https://wa.me/33619106356" className="fs-link fs-wa" title="WhatsApp" target="_blank" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.126.556 4.118 1.524 5.847L.053 23.693a.5.5 0 00.612.67l5.988-1.568A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.6a9.6 9.6 0 01-4.975-1.381l-.354-.21-3.684.964.984-3.59-.23-.37A9.6 9.6 0 1112 21.6z"/></svg></a>
        </div>
      </div>
      <div>
        <div className="footer-col-title">Services</div>
        <div className="footer-links">
          <Link href="/reserver" className="footer-link">Réservation immédiate</Link>
          <Link href="/aeroports" className="footer-link">Transferts aéroport</Link>
          {/* Un VRAI lien, pas un bouton qui fait defiler : la mise a
              disposition est une page a elle, et le pied de page est rendu
              sur ~170 pages publiques. C'est le chemin le plus sur pour
              qu'elle cesse d'etre orpheline. */}
          <Link href="/mise-a-disposition" className="footer-link footer-link-phare">Mise à disposition à l’heure</Link>
          {/* Même raison : une page à elle, rendue orpheline sans ce lien (2026-11-23). */}
          <Link href="/vtc-longue-distance" className="footer-link footer-link-phare">Longue distance</Link>
          {/* Le pied de page est rendu sur ~170 pages publiques : c'est lui qui
              empêche une page de rester orpheline. Libellé long ici, parce que
              c'est la requête réelle (« location autocar avec chauffeur »). */}
          <Link href="/autocar" className="footer-link footer-link-phare">Location d’autocar avec chauffeur</Link>
          {/* Familles, à mettre en avant l'été (2026-11-29). */}
          <Link href="/vtc-parc-asterix" className="footer-link">Parc Astérix</Link>
          <Link href="/vtc-disneyland-paris" className="footer-link">Disneyland Paris</Link>
          <Link href="/#devis" className="footer-link">Comptes entreprises</Link>
          <Link href="/#devis" className="footer-link">Événements & soirées</Link>
        </div>
      </div>
      <div>
        <div className="footer-col-title">Informations</div>
        <div className="footer-links">
          <Link href="/blog" className="footer-link">Blog & guides</Link>
          {/* /faq etait ORPHELINE elle aussi, et depuis bien plus
              longtemps : le menu porte une ancre #faq qui fait defiler
              l'accueil, mais la page autonome n'etait citee par aucun
              lien du site. Trouvee le 2026-11-13 par
              `audit-pages-orphelines.mjs`, en cherchant la mienne. */}
          <Link href="/faq" className="footer-link">Questions fréquentes</Link>
          <Link href={lienAnglais} className="footer-link" lang="en" hrefLang="en" prefetch={false}>English</Link>
          {/* Chaque lien mène à SON document : depuis le 2026-12-09, les
              quatre sont dans la page, chacun sous une ancre stable.
              « Conditions générales » ouvre sur les CGU, que les CGV suivent
              immédiatement. */}
          <Link href="/mentions-legales#cgu" className="footer-link">Conditions générales</Link>
          <Link href="/mentions-legales#confidentialite" className="footer-link">Politique de confidentialité</Link>
          <Link href="/mentions-legales#mentions" className="footer-link">Mentions légales</Link>
          {/* Plus de lien vers /admin ici (2026-09-21). Ce pied de page est
              rendu sur ~170 pages publiques ; robots.txt interdisant /admin,
              Google decouvrait l'adresse sans pouvoir la lire et la listait a
              vide — c'est l'avertissement « Indexee malgre le blocage par le
              fichier robots.txt » recu le 2026-09-20. L'acces se fait
              desormais en tapant owise.fr/admin. */}
        </div>
      </div>
      <div>
        <div className="footer-col-title">Contact</div>
        <div className="footer-contact">
          <div className="fc-item">
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>
            +33 6 19 10 63 56
          </div>
          <div className="fc-item">
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
            owise.entreprise@gmail.com
          </div>
          <div className="fc-item" style={{alignItems:'flex-start'}}>
            <svg style={{marginTop:2,flexShrink:0}} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/></svg>
            Paris · IDF · Oise · Aéroports<br/>Disponible 24h/24, 7j/7
          </div>
        </div>
      </div>
    </div>
    <div className="footer-bottom">
      <span>© 2026 Owise — Tous droits réservés</span>
      {/* Revenir sur son choix. Avant l'étape 88, la réponse donnée à la
          bannière était définitive : rien ne rouvrait le panneau. */}
      <button
        type="button"
        className="lien-cookies"
        onClick={demanderPanneauConsentement}
      >
        Gérer mes cookies
      </button>
      <span>SIRET : 477 534 135 00041</span>
    </div>
  </footer>
  )
}
