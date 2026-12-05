-- Module AUTOCAR — les précisions que le client donne APRÈS avoir envoyé sa demande.
--
-- POURQUOI UNE SEULE COLONNE, et en jsonb. Ces réponses sont facultatives, et la liste
-- des questions bougera : une colonne par question ferait une migration à chaque idée.
-- Les valeurs sont contrôlées par le code (listes fermées, erreursQualification), pas par
-- la base ; ce sont des renseignements commerciaux, pas des pièces contractuelles.
--
-- POURQUOI APRÈS L'ENVOI. Chaque champ ajouté au formulaire d'accueil fait perdre des
-- demandes. Posées sur la page privée, pendant que le client attend ses offres, les mêmes
-- questions ne coûtent rien : il est déjà engagé.
--
-- CE QU'ELLES SERVENT : savoir qui rappeler en premier (celui qui décide et dont
-- l'échéance approche), repérer les groupes qui reviennent chaque année, et proposer une
-- date voisine quand elle libère un car moins cher.
alter table public.autocar_demandes add column if not exists qualification jsonb;
comment on column public.autocar_demandes.qualification is
  'Réponses facultatives du client, après l''envoi : recurrence, decideur, decision_avant, souplesse, fonction, canal. Null tant qu''il n''a rien répondu.';
