-- ============================================================
--  Espace livreur (2/2) — renvoyer une commande hors secteur
--  À exécuter dans Supabase → SQL Editor, APRÈS espace_livreur.sql.
--
--  Un livreur peut rendre une commande qui n'est pas dans son secteur :
--  elle repart en « Confirmé » chez l'administration avec un autre livreur
--  (Ozon Express ou KARIM). Il ne peut rien faire d'autre avec une commande
--  qui n'est pas à lui.
-- ============================================================
begin;
drop policy if exists "livreur : ses commandes" on orders;
create policy "livreur : ses commandes" on orders
  as restrictive for all to authenticated
  using (
    livreur_du_compte() is null
    or lower(trim(recipient ->> 'delivery')) = lower(trim(livreur_du_compte()))
  )
  with check (
    livreur_du_compte() is null
    or lower(trim(recipient ->> 'delivery')) = lower(trim(livreur_du_compte()))
    or (status = 'confirme' and lower(trim(recipient ->> 'delivery')) in ('ozon express', 'karim'))
  );
commit;
