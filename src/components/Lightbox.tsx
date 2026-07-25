import { useEffect } from "react";
import { X } from "lucide-react";
import { StoredImage } from "@/components/StoredImage";

export function Lightbox({ src, onClose }: { src: string | null; onClose: () => void }) {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [src, onClose]);
  if (!src) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[2147483646] flex items-center justify-center bg-black/90 p-4"
    >
      <button
        onClick={onClose}
        className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
        aria-label="Close"
      >
        <X className="h-6 w-6" />
      </button>
      <StoredImage
        src={src}
        alt=""
        onClick={(e) => e.stopPropagation()}
        className="max-h-[95vh] max-w-[95vw] rounded shadow-2xl"
      />
    </div>
  );
}
