-- Module AUTOCAR — Vinci (ASF) ajouté (2026-12-01) : trajets complets du tableau « principales liaisons »
-- du guide ASF au 1er juin 2026 (montants dans donnees/peages-sanef-sapn.json, réseau « asf »).
insert into public.autocar_liaisons_peage (code, nom, passages) values
  ('paris_bordeaux', 'Paris ↔ Bordeaux (A10, La Folie-Bessin → Virsac)', '[{"barriere": "asf-paris-la-folie-bessin-bordeaux-virsac"}]'),
  ('paris_nantes', 'Paris ↔ Nantes (A11, La Folie-Bessin → Nantes)', '[{"barriere": "asf-paris-la-folie-bessin-nantes"}]'),
  ('paris_tours', 'Paris ↔ Tours (A10, La Folie-Bessin → Tours centre)', '[{"barriere": "asf-paris-la-folie-bessin-tours-centre"}]'),
  ('lyon_marseille', 'Lyon ↔ Marseille (A7/A8)', '[{"barriere": "asf-lyon-marseille-aix"}]'),
  ('lyon_montpellier', 'Lyon ↔ Montpellier (A7/A9)', '[{"barriere": "asf-lyon-montpellier"}]');
