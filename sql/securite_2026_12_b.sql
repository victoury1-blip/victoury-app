-- ============================================================
--  Sécurité — décembre 2026 (2/2)
--  Découvert en exécutant securite_2026_12.sql : la table `orders` avait
--  une règle « Allow all » pour le rôle PUBLIC (donc aussi anon, la clé
--  visible dans le site) — n'importe qui pouvait LIRE, MODIFIER et SUPPRIMER
--  toutes les commandes (noms, téléphones, adresses).
--  On la remplace par un accès réservé aux comptes connectés de l'équipe.
--  PRÉREQUIS : inscriptions publiques désactivées (Authentication →
--  Sign In / Providers → « Allow new users to sign up » = OFF).
-- ============================================================
begin;
drop policy if exists "Allow all" on orders;
create policy "equipe connectee" on orders
  for all to authenticated using (true) with check (true);
commit;

-- Contrôle : toutes les règles encore ouvertes au public, toutes tables.
select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public' and ('anon' = any(roles) or 'public' = any(roles))
order by tablename;
