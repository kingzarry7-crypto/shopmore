-- Restore the six existing built-in homepage promotions to the admin-managed list.
-- This is deliberately idempotent: existing admin banners are never overwritten or deleted.
insert into public.homepage_hero_banners
  (eyebrow, title, description, button_label, button_url, image_url, badge_text, sort_order, active)
select legacy.eyebrow, legacy.title, legacy.description, legacy.button_label, legacy.button_url,
       legacy.image_url, legacy.badge_text, legacy.sort_order, true
from (values
  ('WELCOME TO SHOPMORE', 'More to Love. More to Discover.',
   'Everything You Need. One Easy Shop. Fashion, technology, home and everyday essentials — all in one easy shop.',
   'Explore ShopMore →', '/shop',
   'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?fit=crop&w=1800&q=88&fm=jpg',
   'ONE EASY SHOP More of what you love', 0),
  ('FRESH FINDS', 'Discover More. Love Every Find.',
   'Discover everyday essentials, fresh styles and useful finds. Shop fresh picks across fashion, technology, home and everyday living.',
   'Explore Fresh Finds →', '/shop',
   'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?fit=crop&w=1800&q=88&fm=jpg',
   'FRESH FINDS More to love, every day', 1),
  ('SHOP MORE FASHION', 'Find your next favourite.',
   'Fresh styles and everyday picks, all in one place.',
   'Shop Fashion →', '/shop?category=Fashion',
   'https://images.unsplash.com/photo-1441986300917-64674bd600d8?fit=crop&w=1800&q=88&fm=jpg',
   'NEW FINDS Shop the latest', 2),
  ('SHOP MORE TECH', 'Smart picks. Smarter living.',
   'Explore useful tech and accessories for every day.',
   'Shop Tech →', '/shop?category=Phones%20%26%20Accessories',
   'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?fit=crop&w=1800&q=85&fm=jpg',
   'TECH FINDS Upgrade your everyday', 3),
  ('SHOP MORE HOME', 'Make room for comfort.',
   'Little upgrades that make your space feel like home.',
   'Shop Home Finds →', '/shop?category=Kitchen%20%26%20Dining',
   'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?fit=crop&w=1800&q=85&fm=jpg',
   'HOME ESSENTIALS Refresh your space', 4),
  ('SHOP MORE FAMILY', 'For little moments and big smiles.',
   'Discover fun, useful finds for kids and growing families.',
   'Shop Kids & Baby →', '/shop?category=Baby%20%26%20Kids',
   'https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?fit=crop&w=1800&q=85&fm=jpg',
   'FAMILY FAVOURITES Made for everyday joy', 5)
) as legacy(eyebrow, title, description, button_label, button_url, image_url, badge_text, sort_order)
where not exists (
  select 1 from public.homepage_hero_banners existing
  where existing.title = legacy.title and existing.image_url = legacy.image_url
);
