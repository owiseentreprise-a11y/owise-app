-- L'offre de l'autocariste porte ses conditions, montrees au client AVANT le
-- bouton « commande avec obligation de paiement » (L.221-14 C. conso ;
-- conditions clients art. 5 et 7, autocaristes art. 5). Relecture juridique du
-- 2026-12-01 : un seul champ libre ne permettait pas de les presenter.
alter table public.autocar_offres
  add column if not exists inclus text,
  add column if not exists paiement text,
  add column if not exists annulation text;
