import "./kandyan-dancer.css";

/**
 * Original SVG illustration of a Kandyan (ves) dancer, animated with CSS only.
 * Silver ves headdress with rays, beaded chest net, bangles, white frilled cloth
 * and ankle bells (geejja), dancing to a drum beat. Motion stops for users who
 * prefer reduced motion.
 */
export default function KandyanDancer({ className = "" }: { className?: string }) {
  const rays = Array.from({ length: 11 }, (_, i) => -75 + i * 15);
  const beads: [number, number][] = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7 - (r > 3 ? r - 3 : 0); c++) beads.push([131 + c * 6.3 + (r % 2) * 3 + (r > 3 ? (r - 3) * 3 : 0), 158 + r * 9]);
  const halo = Array.from({ length: 28 }, (_, i) => (i / 28) * Math.PI * 2);

  return (
    <svg className={`kd ${className}`} viewBox="0 0 300 430" role="img" aria-label="Kandyan ves dancer">
      <defs>
        <linearGradient id="kd-silver" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".5" stopColor="#d9d6e3" />
          <stop offset="1" stopColor="#9d98b0" />
        </linearGradient>
        <linearGradient id="kd-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe08a" />
          <stop offset="1" stopColor="#c9962b" />
        </linearGradient>
        <linearGradient id="kd-skin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b9774f" />
          <stop offset="1" stopColor="#965a39" />
        </linearGradient>
        <radialGradient id="kd-glow">
          <stop offset="0" stopColor="#ffe7b0" stopOpacity=".9" />
          <stop offset="1" stopColor="#ffe7b0" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* stage light and drum-beat rings */}
      <ellipse cx="150" cy="200" rx="140" ry="170" fill="url(#kd-glow)" className="kd-glow" />
      <g className="kd-halo">
        {halo.map((a, i) => (
          <circle key={i} cx={150 + Math.cos(a) * 118} cy={150 + Math.sin(a) * 118} r={i % 2 ? 1.6 : 2.6} fill="#ffe08a" />
        ))}
      </g>
      <ellipse cx="150" cy="404" rx="70" ry="9" fill="rgba(40,10,50,.28)" className="kd-shadow" />
      <ellipse cx="150" cy="404" rx="60" ry="8" fill="none" stroke="#ffe08a" strokeWidth="1.5" className="kd-ring" />
      <ellipse cx="150" cy="404" rx="60" ry="8" fill="none" stroke="#ffe08a" strokeWidth="1.5" className="kd-ring kd-ring2" />

      <g className="kd-body">
        {/* legs in a deep stance */}
        <g className="kd-legs" fill="url(#kd-skin)">
          <path d="M138 262 C122 300 104 318 112 352 L118 392 L130 392 L126 352 C124 324 140 304 150 278 Z" />
          <path d="M162 262 C178 300 196 318 188 352 L182 392 L170 392 L174 352 C176 324 160 304 150 278 Z" />
          {/* feet */}
          <path d="M104 392 Q118 386 134 394 L132 399 L102 399 Z" />
          <path d="M196 392 Q182 386 166 394 L168 399 L198 399 Z" />
        </g>
        {/* ankle bells */}
        <g className="kd-bells" fill="url(#kd-gold)">
          {[110, 116, 122, 128].map((x) => <circle key={`l${x}`} cx={x} cy={384} r="3" />)}
          {[172, 178, 184, 190].map((x) => <circle key={`r${x}`} cx={x} cy={384} r="3" />)}
        </g>

        {/* white frilled cloth with red and gold border */}
        <path
          className="kd-cloth"
          d="M122 226 L178 226 C192 252 206 282 214 314 Q206 320 198 314 Q190 322 182 314 Q174 322 166 314 Q158 322 150 314 Q142 322 134 314 Q126 322 118 314 Q110 322 102 314 Q94 320 86 314 C94 282 108 252 122 226 Z"
          fill="#fbf8f2"
          stroke="#e9e1d4"
        />
        <path d="M95 300 Q150 312 205 300" fill="none" stroke="#b3202c" strokeWidth="4" className="kd-cloth" />
        <path d="M97 306 Q150 318 203 306" fill="none" stroke="url(#kd-gold)" strokeWidth="2" className="kd-cloth" />
        {/* waist sash ends */}
        <path d="M126 232 Q112 262 116 290 L124 288 Q122 262 134 236 Z" fill="#b3202c" className="kd-sash" />
        <path d="M174 232 Q188 262 184 290 L176 288 Q178 262 166 236 Z" fill="#b3202c" className="kd-sash kd-sash2" />

        {/* torso */}
        <path d="M124 148 Q150 138 176 148 L180 226 L120 226 Z" fill="url(#kd-skin)" />
        {/* beaded chest net (ves) */}
        <path d="M126 150 Q150 142 174 150 L170 205 Q150 214 130 205 Z" fill="#2b1838" opacity=".55" />
        <g fill="url(#kd-silver)">
          {beads.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="2.1" />
          ))}
        </g>
        <path d="M126 150 Q150 142 174 150" fill="none" stroke="url(#kd-gold)" strokeWidth="3" />
        <path d="M130 205 Q150 214 170 205" fill="none" stroke="url(#kd-gold)" strokeWidth="3" />
        {/* belt */}
        <rect x="118" y="220" width="64" height="11" rx="3" fill="#b3202c" />
        <rect x="118" y="223" width="64" height="4" fill="url(#kd-gold)" />

        {/* arms: shoulder -> elbow -> hand, each part turns at its joint */}
        <g className="kd-arm kd-arm-l">
          <path d="M128 152 L98 168 L102 178 L132 164 Z" fill="url(#kd-skin)" />
          <circle cx="112" cy="164" r="5" fill="url(#kd-silver)" />
          <g className="kd-fore kd-fore-l">
            <path d="M100 172 L74 150 L80 143 L104 166 Z" fill="url(#kd-skin)" />
            <rect x="79" y="147" width="9" height="4" rx="2" fill="url(#kd-gold)" transform="rotate(-40 83 149)" />
            <rect x="84" y="152" width="9" height="4" rx="2" fill="url(#kd-gold)" transform="rotate(-40 88 154)" />
            <path d="M76 146 Q66 132 70 128 Q74 132 80 140 Q80 130 84 128 Q84 138 80 146 Z" fill="url(#kd-skin)" />
          </g>
        </g>
        <g className="kd-arm kd-arm-r">
          <path d="M172 152 L202 168 L198 178 L168 164 Z" fill="url(#kd-skin)" />
          <circle cx="188" cy="164" r="5" fill="url(#kd-silver)" />
          <g className="kd-fore kd-fore-r">
            <path d="M200 172 L226 150 L220 143 L196 166 Z" fill="url(#kd-skin)" />
            <rect x="212" y="147" width="9" height="4" rx="2" fill="url(#kd-gold)" transform="rotate(40 217 149)" />
            <rect x="207" y="152" width="9" height="4" rx="2" fill="url(#kd-gold)" transform="rotate(40 212 154)" />
            <path d="M224 146 Q234 132 230 128 Q226 132 220 140 Q220 130 216 128 Q216 138 220 146 Z" fill="url(#kd-skin)" />
          </g>
        </g>
        {/* shoulder ornaments */}
        <path d="M118 146 Q128 138 138 146 Q128 156 118 146 Z" fill="url(#kd-silver)" />
        <path d="M162 146 Q172 138 182 146 Q172 156 162 146 Z" fill="url(#kd-silver)" />

        {/* head */}
        <g className="kd-head">
          <rect x="143" y="126" width="14" height="16" fill="url(#kd-skin)" />
          <ellipse cx="150" cy="114" rx="17" ry="20" fill="url(#kd-skin)" />
          {/* face details */}
          <path d="M141 112 q3 -2 6 0 M153 112 q3 -2 6 0" stroke="#2b1a14" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <path d="M146 124 q4 3 8 0" stroke="#5a2a1d" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          <circle cx="150" cy="104" r="1.8" fill="#b3202c" />
          {/* ear ornaments */}
          <circle cx="133" cy="118" r="5" fill="url(#kd-silver)" />
          <circle cx="167" cy="118" r="5" fill="url(#kd-silver)" />
          <path d="M131 123 l-2 16 M135 123 l1 14 M165 123 l-1 14 M169 123 l2 16" stroke="#e8e5ef" strokeWidth="1.5" />
          {/* ves headdress: rays fanning out from a silver crown plate */}
          <g className="kd-rays">
            {rays.map((deg, i) => (
              <path
                key={deg}
                d={i === 5 ? "M150 92 L146 40 L150 30 L154 40 Z" : "M150 92 L147 56 L150 48 L153 56 Z"}
                fill="url(#kd-silver)"
                stroke="#8f89a6"
                strokeWidth=".6"
                transform={`rotate(${deg} 150 96)`}
              />
            ))}
          </g>
          <path d="M128 100 Q150 80 172 100 L170 106 Q150 92 130 106 Z" fill="url(#kd-silver)" stroke="#8f89a6" strokeWidth=".8" />
          <path d="M131 103 Q150 90 169 103" fill="none" stroke="url(#kd-gold)" strokeWidth="2" />
          {[136, 143, 150, 157, 164].map((x) => (
            <circle key={x} cx={x} cy={x === 150 ? 92 : 96 + Math.abs(x - 150) * 0.12} r="2" fill="#b3202c" />
          ))}
          {/* side tassels */}
          <path d="M128 104 q-8 10 -6 26 M172 104 q8 10 6 26" stroke="url(#kd-silver)" strokeWidth="3" fill="none" className="kd-tassel" />
        </g>
      </g>
    </svg>
  );
}
