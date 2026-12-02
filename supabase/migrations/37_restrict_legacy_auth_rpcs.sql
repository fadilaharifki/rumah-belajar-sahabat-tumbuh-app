BEGIN;

REVOKE EXECUTE ON FUNCTION public.reset_user_password(TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_user_email(TEXT, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;

COMMIT;
