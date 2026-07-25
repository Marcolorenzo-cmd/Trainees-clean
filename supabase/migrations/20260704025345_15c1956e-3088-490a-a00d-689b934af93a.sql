UPDATE public.app_settings
SET value = (
  SELECT jsonb_agg(elem)
  FROM jsonb_array_elements(value) elem
  WHERE elem->>'id' <> 'tu-persona'
)
WHERE key = 'manage_assignments_v1'
  AND jsonb_typeof(value) = 'array';