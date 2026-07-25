import { useEffect, useState } from "react";
import { refreshSignedUrl } from "@/lib/signedUrl";

/**
 * <img> wrapper that transparently refreshes expired Supabase Storage
 * signed URLs. Use everywhere a stored image URL is rendered — especially
 * archived-batch views where the original signed URL may be years old.
 */
export function StoredImage(props: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const { src, ...rest } = props;
  const [resolved, setResolved] = useState<string>(src);
  useEffect(() => {
    let cancelled = false;
    setResolved(src);
    refreshSignedUrl(src).then((u) => { if (!cancelled) setResolved(u); });
    return () => { cancelled = true; };
  }, [src]);
  return <img {...rest} src={resolved} />;
}