// CROSSWIRE — Original tactical military SVG weapon silhouettes.

export function getWeaponSvg(weaponId) {
  switch (weaponId) {
    case 'pistol':
      return `<svg viewBox="0 0 220 110" class="weapon-svg" aria-hidden="true">
        <defs>
          <linearGradient id="gSlide" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#475569"/>
            <stop offset="50%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
        </defs>
        <path d="M55 24h118l8 8v15h-36l-10 8H84l-6 10-8 40H42l12-49-6-6 7-26z" fill="url(#gSlide)" stroke="#0f172a" stroke-width="2"/>
        <rect x="64" y="28" width="96" height="10" rx="2" fill="#334155"/>
        <rect x="130" y="39" width="38" height="4" rx="1" fill="#f59e0b" opacity="0.8"/>
        <path d="M88 55h22l-4 14H84z" fill="none" stroke="#334155" stroke-width="4"/>
        <rect x="52" y="20" width="8" height="5" fill="#cbd5e1"/>
        <rect x="163" y="20" width="6" height="5" fill="#22c55e"/>
        <line x1="72" y1="30" x2="72" y2="41" stroke="#0f172a" stroke-width="2"/>
        <line x1="78" y1="30" x2="78" y2="41" stroke="#0f172a" stroke-width="2"/>
        <line x1="84" y1="30" x2="84" y2="41" stroke="#0f172a" stroke-width="2"/>
      </svg>`;

    case 'rifle':
      return `<svg viewBox="0 0 280 110" class="weapon-svg" aria-hidden="true">
        <path d="M12 46l36-8h40l8-10h54l6 8h64v-4h12v4h34l4 6-4 5h-42l-10 8h-58l-4 40h-19l2-38h-18l-8 34H89l7-34H74l-8 10H12z" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
        <rect x="96" y="22" width="44" height="8" rx="2" fill="#334155"/>
        <rect x="158" y="39" width="54" height="7" rx="2" fill="#475569"/>
        <rect x="108" y="38" width="38" height="10" rx="1" fill="#0f172a"/>
        <rect x="115" y="40" width="24" height="3" fill="#38bdf8" opacity="0.85"/>
        <circle cx="110" cy="24" r="3" fill="#ef4444"/>
      </svg>`;

    case 'shotgun':
      return `<svg viewBox="0 0 280 110" class="weapon-svg" aria-hidden="true">
        <path d="M14 58l44-22h20l8-6h104l8 3h66v10h-62v9l-14 4H106l-10 10-8 24H66l9-28-40 24L14 70z" fill="#1f2937" stroke="#090d16" stroke-width="2"/>
        <rect x="148" y="48" width="52" height="12" rx="3" fill="#52525b"/>
        <line x1="156" y1="49" x2="156" y2="59" stroke="#18181b" stroke-width="2"/>
        <line x1="165" y1="49" x2="165" y2="59" stroke="#18181b" stroke-width="2"/>
        <line x1="174" y1="49" x2="174" y2="59" stroke="#18181b" stroke-width="2"/>
        <line x1="183" y1="49" x2="183" y2="59" stroke="#18181b" stroke-width="2"/>
        <rect x="104" y="33" width="28" height="6" rx="1" fill="#ef4444" opacity="0.9"/>
        <rect x="255" y="31" width="7" height="5" fill="#f59e0b"/>
      </svg>`;

    case 'emp':
      return `<svg viewBox="0 0 260 110" class="weapon-svg" aria-hidden="true">
        <path d="M22 48l34-14h70l10-8h58l8 8h38l8 12-8 14h-42l-10 8h-44l-8 30h-20l4-28H88l-10 12H36L22 64z" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
        <rect x="94" y="34" width="66" height="16" rx="4" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
        <rect x="102" y="38" width="12" height="8" rx="1" fill="#38bdf8"/>
        <rect x="118" y="38" width="12" height="8" rx="1" fill="#38bdf8"/>
        <rect x="134" y="38" width="12" height="8" rx="1" fill="#0ea5e9" opacity="0.65"/>
        <circle cx="222" cy="46" r="10" fill="none" stroke="#38bdf8" stroke-width="2.5"/>
        <circle cx="222" cy="46" r="4" fill="#7dd3fc"/>
        <line x1="170" y1="46" x2="210" y2="46" stroke="#38bdf8" stroke-width="3"/>
      </svg>`;

    case 'sniper':
    default:
      return `<svg viewBox="0 0 320 110" class="weapon-svg" aria-hidden="true">
        <path d="M10 54l44-12h54l8-8h72l8 10h108l4 4-4 5H194l-12 8h-34l-3 28h-18l2-26h-14l-9 26H86l8-28H68l-14 14L10 66z" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
        <rect x="96" y="16" width="84" height="14" rx="5" fill="#0f172a" stroke="#475569" stroke-width="2"/>
        <rect x="114" y="30" width="8" height="8" fill="#334155"/>
        <rect x="154" y="30" width="8" height="8" fill="#334155"/>
        <rect x="92" y="14" width="10" height="18" rx="2" fill="#334155"/>
        <rect x="176" y="13" width="12" height="20" rx="2" fill="#334155"/>
        <circle cx="188" cy="23" r="4" fill="#38bdf8" opacity="0.85"/>
        <rect x="296" y="42" width="14" height="12" rx="1" fill="#0f172a"/>
        <line x1="210" y1="53" x2="210" y2="82" stroke="#475569" stroke-width="3"/>
        <line x1="224" y1="53" x2="216" y2="82" stroke="#475569" stroke-width="3"/>
      </svg>`;
  }
}
