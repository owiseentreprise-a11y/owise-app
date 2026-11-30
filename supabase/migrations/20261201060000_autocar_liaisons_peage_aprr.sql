-- Module AUTOCAR — grilles APRR et AREA ajoutées (2026-12-01) : premiers trajets vers le sud-est.
-- Montants dans src/modules/autocar/donnees/peages-aprr-area.json (PDF officiels APRR/AREA au 01/02/2026).
insert into public.autocar_liaisons_peage (code, nom, passages) values
  ('paris_lyon', 'Paris ↔ Lyon (A6, partie APRR : Fleury-en-Bière → Villefranche-Limas)', '[{"entree": "aprr-fleury-en-biere", "sortie": "aprr-villefranche-limas"}]'),
  ('paris_dijon', 'Paris ↔ Dijon (A6, Fleury-en-Bière → Dijon Sud)', '[{"entree": "aprr-fleury-en-biere", "sortie": "aprr-dijon-sud"}]');
