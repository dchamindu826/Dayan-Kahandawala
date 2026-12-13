import { qrSvg } from "@/lib/qr";

export default function QR({ text, size = 120, className }: { text: string; size?: number; className?: string }) {
  return <span className={className} style={{ display: "inline-block", width: size, height: size, lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: qrSvg(text, size) }} />;
}
