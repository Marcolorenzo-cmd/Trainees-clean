
CREATE POLICY "chat bucket public read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'chat');

CREATE POLICY "chat bucket public insert"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'chat');

CREATE POLICY "chat bucket public update"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'chat');

CREATE POLICY "chat bucket public delete"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'chat');
