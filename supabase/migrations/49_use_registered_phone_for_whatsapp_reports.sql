BEGIN;

DROP TRIGGER IF EXISTS trg_reset_report_whatsapp_consent ON public.parents;
DROP FUNCTION IF EXISTS public.reset_report_whatsapp_consent();
DROP TABLE IF EXISTS public.learning_report_whatsapp_consents;

-- Also support databases where the earlier draft of migration 49 was applied.
DROP TRIGGER IF EXISTS trg_guard_parent_report_whatsapp_consent ON public.parents;
DROP FUNCTION IF EXISTS public.guard_parent_report_whatsapp_consent();
ALTER TABLE public.parents
    DROP COLUMN IF EXISTS report_whatsapp_confirmed_at,
    DROP COLUMN IF EXISTS report_whatsapp_confirmed_by;

COMMIT;
