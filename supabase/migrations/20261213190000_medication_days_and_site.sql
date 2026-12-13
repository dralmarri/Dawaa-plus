-- Dawaa+: weekdays for "Specific days" and where a drop/ointment is used.
-- Both columns are nullable and additive; existing rows are unchanged.
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS days_of_week jsonb;
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS application_site text;
