-- Give the ShopMore AI assistant a consistent customer-facing identity.
update public.support_settings
set assistant_name = 'Kitty',
    welcome_message = case
      when welcome_message is null or welcome_message = '' or welcome_message like 'Hello! 👋 Welcome to SHOPMORE.%'
        then 'Hello! 👋 I''m Kitty, your ShopMore shopping assistant. I''m here to help you find products, manage orders and answer your questions. What can I help you with today?'
      else welcome_message
    end,
    updated_at = now()
where id = 1
  and (assistant_name is null or assistant_name = '' or assistant_name = 'SHOPMORE virtual assistant'
       or welcome_message is null or welcome_message = '' or welcome_message like 'Hello! 👋 Welcome to SHOPMORE.%');
