-- Runs on this computer only, after the migrations.

-- Where this computer's database reaches its own Edge Functions.
select vault.create_secret('http://supabase_kong_illdoit:8000/functions/v1', 'functions_url');
