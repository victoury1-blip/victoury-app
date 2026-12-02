-- ============================================================
--  Sécurité — décembre 2026
--  À exécuter dans Supabase → SQL Editor, APRÈS la mise en ligne du code
--  (commit « Sécurité : commandes et stock écrits par le serveur »), et après
--  avoir vérifié qu'une commande test passe bien sur le site.
-- ============================================================
begin;

-- 1) Le public (clé anon, visible dans le site) ne peut plus créer de
--    commande directement : sinon n'importe qui insérait une commande à 1 DH
--    sans passer par /api/commande (recalcul des prix, IP/tél bloqués…).
--    Les commandes du site sont désormais écrites par le serveur (clé de service).
drop policy if exists "creation depuis la boutique" on orders;

-- 2) Baisse de stock : quantité obligatoirement positive (une quantité
--    négative AJOUTAIT du stock) et fonction fermée au public.
create or replace function shop_decrement_stock(p_slug text, p_size text, p_qty int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_qty is null or p_qty < 1 or p_qty > 100 then
    raise exception 'quantite invalide';
  end if;
  update shop_product_sizes s
  set stock = greatest(0, s.stock - p_qty)
  from shop_products p
  where s.product_id = p.id and p.slug = p_slug and s.size = p_size;
end;
$$;
revoke execute on function shop_decrement_stock(text, text, int) from anon, public;
grant execute on function shop_decrement_stock(text, text, int) to authenticated, service_role;

commit;

-- ── Vérification (doit renvoyer 0 ligne) : aucune règle d'écriture publique sur orders
select policyname, cmd, roles from pg_policies
where tablename = 'orders' and ('anon' = any(roles) or 'public' = any(roles));
