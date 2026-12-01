-- Module AUTOCAR — estimation montrée au client : péage d'une VOITURE par km de route à péage.
-- Le moteur le convertit en tarif autocar (coefficients des classes 3 et 4 de la France : 2,5 et 3,4).
-- 0,11 € × 2,5 ≈ 0,27 €/km (classe 3) ; × 3,4 ≈ 0,37 €/km (classe 4) : ce que donnent les grilles
-- officielles 2026 (Chamant → Lille 39,80 / 55,30 € ; Fleury → Villefranche 101,00 / 139,10 €), arrondi au-dessus.
alter table public.autocar_plateforme
  add column peage_voiture_km numeric(5,3) not null default 0.11 check (peage_voiture_km > 0 and peage_voiture_km < 1);
