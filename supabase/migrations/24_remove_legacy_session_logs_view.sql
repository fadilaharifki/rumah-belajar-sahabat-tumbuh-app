BEGIN;

-- Deploy the application that uses learning_sessions before removing the old view.
DROP VIEW public.session_logs RESTRICT;

NOTIFY pgrst, 'reload schema';

COMMIT;