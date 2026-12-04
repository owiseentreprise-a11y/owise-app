-- Module AUTOCAR — Lot 1 « Vous savez exactement qui vient » (décision de l'exploitant du 2026-12-02).
-- Cahier : docs/superpowers/specs/2026-12-02-autocar-lot1-qui-vient-design.md
-- Uniquement des AJOUTS : aucune colonne existante n'est modifiée, sauf autocar_avis.note qui devient
-- facultative quand le voyage n'a pas eu lieu (rien à noter). Accès fermé (RLS sans politique), comme le reste.

/* ───── L'offre : détail du prix et équipements du car proposé ───── */
alter table public.autocar_offres add column if not exists detail_prix jsonb;
alter table public.autocar_offres add column if not exists equipements text[] not null default '{}';
comment on column public.autocar_offres.detail_prix is 'Prix réparti par l''autocariste sur les lignes imposées (centimes TTC) ; la somme = prix_ttc_centimes. Null pour un prix saisi au téléphone pas encore confirmé, et pour les offres antérieures au lot 1.';
alter table public.autocar_offres drop constraint if exists autocar_offres_detail_somme;
alter table public.autocar_offres add constraint autocar_offres_detail_somme check (
  detail_prix is null or (
    jsonb_typeof(detail_prix) = 'object'
    and coalesce((detail_prix->>'transport')::int, 0) > 0
    and coalesce((detail_prix->>'transport')::int, 0) + coalesce((detail_prix->>'peages')::int, 0)
      + coalesce((detail_prix->>'stationnements')::int, 0) + coalesce((detail_prix->>'frais_conducteurs')::int, 0)
      + coalesce((detail_prix->>'autres')::int, 0) = prix_ttc_centimes
  )
);

/* ───── La veille du départ : qui conduit, quel car, quel numéro ───── */
alter table public.autocar_offres add column if not exists jeton_voyage_hash text unique;
alter table public.autocar_offres add column if not exists voyage_conducteur text;
alter table public.autocar_offres add column if not exists voyage_plaque text;
alter table public.autocar_offres add column if not exists voyage_modele text;
alter table public.autocar_offres add column if not exists voyage_telephone text;
alter table public.autocar_offres add column if not exists voyage_lieu text;
alter table public.autocar_offres add column if not exists voyage_donne_le timestamptz;
alter table public.autocar_offres add column if not exists voyage_client_prevenu_le timestamptz;
alter table public.autocar_offres add column if not exists voyage_efface_le timestamptz;
comment on column public.autocar_offres.voyage_conducteur is 'Prénom du conducteur, donné par l''autocariste avant le départ. Effacé 30 jours après le retour (conservation.ts).';

/* ───── Après le voyage : l'avis du client ───── */
alter table public.autocar_avis add column if not exists car_conforme boolean;
alter table public.autocar_avis add column if not exists prix_conforme boolean;
alter table public.autocar_avis add column if not exists note_conducteur int check (note_conducteur between 1 and 5);
alter table public.autocar_avis alter column note drop not null;
alter table public.autocar_avis drop constraint if exists autocar_avis_note_si_realise;
alter table public.autocar_avis add constraint autocar_avis_note_si_realise check (voyage_realise = false or note is not null);

/* ───── Les photos des cars de l'autocariste ───── */
create table if not exists public.autocar_transporteur_photos (
  id uuid primary key default gen_random_uuid(),
  transporteur_id uuid not null references public.autocar_transporteurs(id) on delete restrict,
  fichier text not null,
  ajoutee_le timestamptz not null default now(),
  retiree_le timestamptz,
  retiree_motif text
);
alter table public.autocar_transporteur_photos enable row level security;
create index if not exists autocar_transporteur_photos_t on public.autocar_transporteur_photos (transporteur_id) where retiree_le is null;
comment on table public.autocar_transporteur_photos is 'Photos des cars, déposées par l''autocariste (qui garantit qu''elles montrent ses véhicules). Jamais supprimées en base : retirées (retiree_le).';

/* ───── Nouvelle version des conditions des autocaristes (textes.ts, VERSION_AUTOCARISTES) ───── */
-- Aucun autocariste inscrit au 2026-12-03 : aucun préavis de 15 jours à servir (art. 15 ; règlement (UE) 2019/1150, art. 3).
update public.autocar_plateforme set cgu_transporteur_version = '2026-12-03' where id = 1;
