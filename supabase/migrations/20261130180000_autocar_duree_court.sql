-- Module AUTOCAR — seuil du « minimum court » (2026-11-30).
-- Un voyage d'un seul jour dont l'amplitude (dépôt → dépôt) ne dépasse pas ce
-- seuil est facturé au minimum « court » (transfert, demi-journée) ; au-delà,
-- au minimum « journée ». Réglage commercial, donc en base et modifiable.
alter table public.autocar_parametres
  add column duree_max_court_minutes integer not null default 300 check (duree_max_court_minutes > 0);
comment on column public.autocar_parametres.duree_max_court_minutes is
  'Amplitude maximale (min) d''un voyage d''un jour facturé au minimum court. Départ : 5 h.';
