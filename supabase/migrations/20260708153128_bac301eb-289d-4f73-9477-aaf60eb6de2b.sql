CREATE TABLE public.attendance_report_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  day_number int NOT NULL,
  day_date date,
  payload jsonb NOT NULL,
  finalized_at timestamptz NOT NULL DEFAULT now(),
  finalized_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, day_number)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_report_snapshots TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_report_snapshots TO anon;
GRANT ALL ON public.attendance_report_snapshots TO service_role;

ALTER TABLE public.attendance_report_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read attendance report snapshots"
  ON public.attendance_report_snapshots FOR SELECT
  USING (true);

CREATE POLICY "Anyone can write attendance report snapshots"
  ON public.attendance_report_snapshots FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can update attendance report snapshots"
  ON public.attendance_report_snapshots FOR UPDATE
  USING (true) WITH CHECK (true);

CREATE POLICY "Anyone can delete attendance report snapshots"
  ON public.attendance_report_snapshots FOR DELETE
  USING (true);

CREATE TRIGGER attendance_report_snapshots_touch_updated_at
  BEFORE UPDATE ON public.attendance_report_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.attendance_touch_updated_at();

CREATE INDEX attendance_report_snapshots_ws_day_idx
  ON public.attendance_report_snapshots (workspace_id, day_number);