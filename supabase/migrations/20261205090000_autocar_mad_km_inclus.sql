-- Module AUTOCAR — kilomètres compris dans une journée de mise à disposition.
--
-- POURQUOI. Une mise à disposition ne recevait AUCUNE estimation : le client remplissait
-- son formulaire et n'obtenait aucun prix. Le moteur sait pourtant chiffrer une journée
-- (heures d'amplitude × prix de l'heure + kilomètres × prix du km + plancher journalier) ;
-- il lui manquait seulement un nombre de kilomètres, que le client ne connaît pas.
--
-- Le métier répond par un forfait annoncé — « journée, 200 km inclus » — que l'autocariste
-- ajuste ensuite dans sa vraie offre. 200 km est une valeur de DÉPART proposée le
-- 2026-12-05 : elle fixe directement le prix d'une mise à disposition et doit être validée
-- par l'exploitant (cahier § 4). Elle se change ici, et vaut partout.
alter table public.autocar_parametres
  add column if not exists mad_km_inclus_par_jour integer not null default 200
  check (mad_km_inclus_par_jour >= 0 and mad_km_inclus_par_jour <= 2000);
comment on column public.autocar_parametres.mad_km_inclus_par_jour is
  'Kilomètres compris dans une journée de mise à disposition, annoncés au client. Au-delà, l''autocariste facture le kilomètre supplémentaire dans son offre.';
