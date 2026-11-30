-- Module AUTOCAR — un minimum facturé à chaque passage dans un aéroport (2026-12-01).
-- Décision de l'exploitant : « il faut surtout pas perdre d'argent, il faut facturer un minimum
-- quand on n'est pas sûr ». Même une simple dépose (0 min d'attente) paie ce minimum ; au-delà,
-- la grille officielle s'applique si elle est plus chère (CDG 3 h → 75 €).
-- CDG et Orly : 60 € (grille ADP : dépose gratuite, 18 € l'heure — l'écart couvre le retard
-- d'un vol, une erreur de parking, un tarif qui change). Beauvais : 40 € (déjà le premier palier).
-- Lyon, Bruxelles, Schiphol : 60 € (règles étrangères ou anciennes, pénalités possibles).
alter table public.autocar_stationnements
  add column minimum_ht numeric check (minimum_ht >= 0);
comment on column public.autocar_stationnements.minimum_ht is
  'Montant HT facturé au moins à chaque passage, même pour une dépose sans attente. Décision de l''exploitant, sans source.';
update public.autocar_stationnements set minimum_ht = 60 where code in ('cdg', 'orly', 'lyon_saint_exupery', 'bruxelles_zaventem', 'schiphol');
update public.autocar_stationnements set minimum_ht = 40 where code = 'beauvais_aeroport';
