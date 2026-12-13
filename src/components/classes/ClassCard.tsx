import QR from "@/components/QR";

/** Student class card, ID-card size (85.6 × 54 mm). The QR holds the STU code. */
export default function ClassCard({ code, name, grade, branch }: { code: string; name: string; grade: string | null; branch: string }) {
  return (
    <div className="ccard">
      <div className="ccard-top">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" />
        <span>DANCE ACADEMY · CLASS CARD</span>
      </div>
      <div className="ccard-body">
        <QR text={code} size={92} />
        <div>
          <div className="ccard-name">{name}</div>
          <div className="ccard-code">{code}</div>
          <div className="ccard-meta">{[grade, branch].filter(Boolean).join(" · ")}</div>
        </div>
      </div>
      <div className="ccard-foot">Show this card at every class</div>
    </div>
  );
}
