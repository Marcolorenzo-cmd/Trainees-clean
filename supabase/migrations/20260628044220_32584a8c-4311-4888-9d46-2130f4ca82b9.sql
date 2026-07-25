
CREATE POLICY "open read screenshots" ON storage.objects FOR SELECT USING (bucket_id = 'screenshots');
CREATE POLICY "open write screenshots" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'screenshots');
CREATE POLICY "open update screenshots" ON storage.objects FOR UPDATE USING (bucket_id = 'screenshots');
CREATE POLICY "open delete screenshots" ON storage.objects FOR DELETE USING (bucket_id = 'screenshots');

CREATE POLICY "open read mistakes" ON storage.objects FOR SELECT USING (bucket_id = 'mistakes');
CREATE POLICY "open write mistakes" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'mistakes');
CREATE POLICY "open update mistakes" ON storage.objects FOR UPDATE USING (bucket_id = 'mistakes');
CREATE POLICY "open delete mistakes" ON storage.objects FOR DELETE USING (bucket_id = 'mistakes');
