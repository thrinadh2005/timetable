-- Section Default Room Assignment Support (2026-12-04)

ALTER TABLE public.sections ADD COLUMN IF NOT EXISTS default_room_id TEXT;
CREATE INDEX IF NOT EXISTS idx_sections_default_room ON public.sections(default_room_id);
