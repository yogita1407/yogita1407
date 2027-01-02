#!/usr/bin/env node
/**
 * Generates BOTH dark and light variants of the real-data GitHub commit
 * heatmap SVG matching site/index.html's #activity (.heatmap) card design:
 *   - assets/readme/github-commit-heatmap.svg       (dark)
 *   - assets/readme/github-commit-heatmap-light.svg (light)
 *
 * Env:
 *   GH_USERNAME   (default: yogita1407)
 *   GH_TOKEN      (optional; uses public calendar fallback when omitted)
 *   OUTPUT_PATH   (default: assets/readme/github-commit-heatmap.svg)
 *   OUTPUT_LIGHT  (default: assets/readme/github-commit-heatmap-light.svg)
 */

import fs from "node:fs";
import path from "node:path";

const LOGIN = process.env.GH_USERNAME || "yogita1407";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const OUTPUT_DARK = process.env.OUTPUT_PATH || "assets/readme/github-commit-heatmap.svg";
const OUTPUT_LIGHT = process.env.OUTPUT_LIGHT || "assets/readme/github-commit-heatmap-light.svg";

const FONT = `"Fraunces", Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif`;

const THEMES = {
  dark: {
    heat: ["#1C0C15", "#45122A", "#6E1738", "#A12556", "#E09AB4"],
    bg0: "#270D19", bg1: "#190B12", bg2: "#14080E",
    glowBg: "#6E1738", glowBgOp: ".46", glowBgEnd: "#190B12",
    orbA: "#941F4D", orbAOp: ".38", orbB: "#D88CA8", orbBOp: ".2",
    trace0: "#F6EDF0", trace1: "#D88CA8",
    line0: "#D88CA8", line1: "#6E1738",
    sheen: "#E9B9CA", sheenOp: ".14",
    scan: "#D88CA8", scanOp: ".09",
    pulse0: "#F6EDF0", pulse1: "#E9B9CA", pulse2: "#D88CA8",
    border: "#D88CA8", borderOp: ".2",
    pillBg: "#10070C", pillBgOp: ".68", pillStrokeOp: ".18",
    activePill: "#6E1738", activePillText: "#F6EDF0",
    badgeBg: "#D88CA8", badgeBgOp: ".14", badgeText: "#E9B9CA",
    text: "#F6EDF0", muted: "#B7A5AE", accent: "#E9B9CA",
    emptyStroke: "#F6EDF0", emptyStrokeOp: ".06",
    halo: "#E09AB4", glowStd: "3.8",
  },
  light: {
    heat: ["#F0DFE5", "#DFACC0", "#BF6C8C", "#941F4D", "#6E1738"],
    bg0: "#FFFFFF", bg1: "#FDF6F8", bg2: "#F6E8EE",
    glowBg: "#D88CA8", glowBgOp: ".28", glowBgEnd: "#FFFFFF",
    orbA: "#D88CA8", orbAOp: ".22", orbB: "#941F4D", orbBOp: ".08",
    trace0: "#6E1738", trace1: "#941F4D",
    line0: "#941F4D", line1: "#D88CA8",
    sheen: "#D88CA8", sheenOp: ".16",
    scan: "#941F4D", scanOp: ".08",
    pulse0: "#6E1738", pulse1: "#941F4D", pulse2: "#D88CA8",
    border: "#6E1738", borderOp: ".18",
    pillBg: "#F4E4EB", pillBgOp: "1", pillStrokeOp: ".16",
    activePill: "#6E1738", activePillText: "#F6EDF0",
    badgeBg: "#941F4D", badgeBgOp: ".12", badgeText: "#6E1738",
    text: "#2A0C19", muted: "#6B4554", accent: "#6E1738",
    emptyStroke: "#6E1738", emptyStrokeOp: ".08",
    halo: "#941F4D", glowStd: "3.4",
  },
};

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const fmtShort = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const fmtLong = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function viaGraphQL() {
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{weeks{contributionDays{date contributionCount contributionLevel}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  if (!res.ok) throw new Error(`GraphQL ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  const levels = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  return json.data.user.contributionsCollection.contributionCalendar.weeks.flatMap((w) =>
    w.contributionDays.map((d) => ({
      date: d.date,
      count: d.contributionCount,
      level: levels[d.contributionLevel] ?? 0,
    }))
  );
}

async function viaPublicCalendar() {
  const res = await fetch(`https://github.com/users/${LOGIN}/contributions`, {
    headers: { "User-Agent": "portfolio-commit-heatmap" },
  });
  if (!res.ok) throw new Error(`Calendar ${res.status}`);
  const html = await res.text();
  const counts = new Map();
  for (const m of html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)</g)) {
    const n = m[2].trim().match(/^(\d+)\s+contribution/);
    counts.set(m[1], n ? Number(n[1]) : 0);
  }
  const days = [];
  for (const m of html.matchAll(/<td[^>]*class="ContributionCalendar-day"[^>]*>/g)) {
    const tag = m[0];
    const date = tag.match(/data-date="([^"]+)"/)?.[1];
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    const level = Number(tag.match(/data-level="(\d)"/)?.[1] ?? 0);
    if (date) days.push({ date, count: counts.get(id) ?? 0, level });
  }
  if (days.length === 0) throw new Error("No contribution days parsed");
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

function computeStats(days) {
  let total = 0, active = 0, run = 0, best = 0, peak = null;
  for (const d of days) {
    total += d.count;
    if (d.count > 0) {
      active++;
      run++;
      best = Math.max(best, run);
      if (!peak || d.count > peak.count) peak = d;
    } else {
      run = 0;
    }
  }
  return { total, active, best, peak };
}

function renderSVG(days, mode) {
  const t = THEMES[mode];
  const stats = computeStats(days);
  const firstDate = days[0].date;
  const lastDate = days[days.length - 1].date;
  const rangeLabel = `${fmtShort(firstDate)} – ${fmtShort(lastDate)}`;
  const snapLabel = fmtShort(lastDate);
  const peakValue = stats.peak ? stats.peak.count.toLocaleString("en-GB") : "0";
  const peakShort = stats.peak ? fmtShort(stats.peak.date) : "—";
  const peakLong = stats.peak ? fmtLong(stats.peak.date) : "No contributions yet";
  const peakText = stats.peak
    ? `${stats.peak.count.toLocaleString("en-GB")} contribution${stats.peak.count === 1 ? "" : "s"}`
    : "No contributions";

  const startDow = new Date(`${firstDate}T00:00:00Z`).getUTCDay();
  const padded = Array.from({ length: startDow }, () => null).concat(days);
  const weeks = [];
  for (let i = 0; i < padded.length; i += 7) weeks.push(padded.slice(i, i + 7));

  const cell = 16;
  const gap = 4;
  const step = cell + gap;
  const totalW = weeks.length * step - gap;
  const gridX = Math.max(96, 1152 - totalW);
  const gridY = 266;

  let monthLabels = "";
  let lastMonth = -1;
  let lastCol = -99;
  weeks.forEach((w, col) => {
    const firstOfMonth = w.find((d) => d && d.date.endsWith("-01")) || (col === 0 ? w.find(Boolean) : null);
    if (!firstOfMonth) return;
    const m = new Date(`${firstOfMonth.date}T00:00:00Z`).getUTCMonth();
    if (m === lastMonth || col - lastCol < 2) return;
    const lbl = m === 8 ? "Sept" : MONTHS_SHORT[m];
    monthLabels += `<text class="hm-mono" x="${gridX + col * step}" y="${gridY - 14}" font-size="11" fill="${t.muted}">${lbl}</text>\n    `;
    lastMonth = m;
    lastCol = col;
  });

  let cells = "";
  weeks.forEach((w, col) => {
    w.forEach((d, row) => {
      if (!d) return;
      const x = gridX + col * step;
      const y = gridY + row * step;
      const lvl = Math.max(0, Math.min(4, d.level || 0));
      const color = t.heat[lvl];
      const stroke = lvl === 0 ? ` stroke="${t.emptyStroke}" stroke-opacity="${t.emptyStrokeOp}" stroke-width="1"` : "";
      const glow = lvl === 4 ? ` filter="url(#hm-glow)"` : "";
      const label = `${d.count} contribution${d.count === 1 ? "" : "s"} · ${fmtLong(d.date)}`;
      if (lvl === 4) {
        cells += `    <rect class="hm-anim" x="${x - 4}" y="${y - 4}" width="${cell + 8}" height="${cell + 8}" rx="6" fill="none" stroke="${t.halo}" stroke-width="1.4" opacity="0"><animate attributeName="opacity" values="0;.7;0" dur="2.8s" repeatCount="indefinite"/></rect>\n`;
      }
      cells += `    <rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${color}"${stroke}${glow}><title>${esc(label)}</title></rect>\n`;
    });
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 504" width="1200" height="504" role="img" aria-labelledby="hm-title hm-desc">
  <title id="hm-title">GitHub contributions for @${esc(LOGIN)}</title>
  <desc id="hm-desc">${stats.total} contributions from ${fmtShort(firstDate)} to ${fmtShort(lastDate)}: ${stats.active} active days of ${days.length}, longest streak ${stats.best} days, busiest day ${peakValue} (${peakShort}). Source: public GitHub contribution calendar for @${esc(LOGIN)}.</desc>
  <defs>
    <linearGradient id="hm-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${t.bg0}"/>
      <stop offset=".55" stop-color="${t.bg1}"/>
      <stop offset="1" stop-color="${t.bg2}"/>
    </linearGradient>
    <radialGradient id="hm-glow-bg" cx="12%" cy="8%" r="65%">
      <stop offset="0" stop-color="${t.glowBg}" stop-opacity="${t.glowBgOp}"/>
      <stop offset="1" stop-color="${t.glowBgEnd}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="hm-orb-a" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${t.orbA}" stop-opacity="${t.orbAOp}"/>
      <stop offset="1" stop-color="${t.orbA}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="hm-orb-b" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${t.orbB}" stop-opacity="${t.orbBOp}"/>
      <stop offset="1" stop-color="${t.orbB}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hm-trace" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${t.trace0}"/>
      <stop offset=".45" stop-color="${t.trace1}"/>
      <stop offset="1" stop-color="#D88CA8" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="hm-line" gradientUnits="userSpaceOnUse" x1="52" y1="0" x2="1148" y2="0">
      <stop offset="0" stop-color="${t.line0}" stop-opacity=".45"/>
      <stop offset=".55" stop-color="${t.line1}" stop-opacity=".4"/>
      <stop offset="1" stop-color="${t.line0}" stop-opacity=".12"/>
    </linearGradient>
    <linearGradient id="hm-stat-sheen" gradientUnits="userSpaceOnUse" x1="-260" y1="0" x2="0" y2="0">
      <stop offset="0" stop-color="${t.sheen}" stop-opacity="0"/>
      <stop offset=".5" stop-color="${t.sheen}" stop-opacity="${t.sheenOp}"/>
      <stop offset="1" stop-color="${t.sheen}" stop-opacity="0"/>
      <animateTransform attributeName="gradientTransform" type="translate" values="0 0;1500 0;1500 0" keyTimes="0;.45;1" dur="7.5s" begin="1.2s" repeatCount="indefinite"/>
    </linearGradient>
    <linearGradient id="hm-grid-scan" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${t.scan}" stop-opacity="0"/>
      <stop offset=".5" stop-color="${t.scan}" stop-opacity="${t.scanOp}"/>
      <stop offset="1" stop-color="${t.scan}" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="hm-pulse">
      <stop offset="0" stop-color="${t.pulse0}"/>
      <stop offset=".45" stop-color="${t.pulse1}" stop-opacity=".6"/>
      <stop offset="1" stop-color="${t.pulse2}" stop-opacity="0"/>
    </radialGradient>
    <filter id="hm-glow" x="-80%" y="-80%" width="260%" height="260%">
      <feGaussianBlur stdDeviation="${t.glowStd}" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="hm-clip"><rect width="1200" height="504" rx="24"/></clipPath>
    <clipPath id="hm-grid-clip"><rect x="96" y="266" width="1060" height="140" rx="4"/></clipPath>
  </defs>
  <style>
    .hm-serif { font-family: ${FONT}; }
    .hm-mono { font-family: ${FONT}; }
    .hm-sans { font-family: ${FONT}; }
    .hm-fade { animation: hm-fade .9s ease both; }
    .hm-d2 { animation-delay: .18s; }
    .hm-d3 { animation-delay: .36s; }
    .hm-trace { stroke-dasharray: 320 3020; stroke-dashoffset: 3340; animation: hm-trace 9s linear infinite; }
    .hm-draw { stroke-dasharray: 1120; stroke-dashoffset: 1120; animation: hm-draw 1.8s cubic-bezier(.65,0,.35,1) .3s forwards; }
    @keyframes hm-fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes hm-trace { to { stroke-dashoffset: 0; } }
    @keyframes hm-draw { to { stroke-dashoffset: 0; } }
    @media (prefers-reduced-motion: reduce) {
      .hm-fade { animation: none; }
      .hm-trace, .hm-anim { display: none; }
      .hm-draw { animation: none; stroke-dashoffset: 0; }
    }
  </style>

  <g clip-path="url(#hm-clip)">
    <rect width="1200" height="504" rx="24" fill="url(#hm-bg)"/>
    <rect width="1200" height="504" rx="24" fill="url(#hm-glow-bg)"/>
    <g class="hm-anim">
      <ellipse cx="260" cy="140" rx="340" ry="200" fill="url(#hm-orb-a)">
        <animateTransform attributeName="transform" type="translate" values="0 0;160 30;0 0" dur="18s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"/>
      </ellipse>
      <ellipse cx="980" cy="360" rx="320" ry="180" fill="url(#hm-orb-b)">
        <animateTransform attributeName="transform" type="translate" values="0 0;-140 -40;0 0" dur="22s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"/>
      </ellipse>
    </g>
    <rect x="48" y="106" width="1104" height="106" rx="14" fill="url(#hm-stat-sheen)" class="hm-anim"/>
    <rect x=".5" y=".5" width="1199" height="503" rx="23.5" fill="none" stroke="${t.border}" stroke-opacity="${t.borderOp}"/>
    <rect class="hm-trace" x=".5" y=".5" width="1199" height="503" rx="23.5" fill="none" stroke="url(#hm-trace)" stroke-width="1.8" stroke-linecap="round"/>

    <g class="hm-fade">
      <g transform="translate(52 44)">
        <rect width="268" height="44" rx="22" fill="${t.pillBg}" fill-opacity="${t.pillBgOp}" stroke="${t.border}" stroke-opacity="${t.pillStrokeOp}"/>
        <rect x="4" y="4" width="88" height="36" rx="18" fill="${t.activePill}"/>
        <text class="hm-sans" x="48" y="27" text-anchor="middle" font-size="13.5" font-weight="500" fill="${t.activePillText}">Full year</text>
        <text class="hm-sans" x="136" y="27" text-anchor="middle" font-size="13.5" fill="${t.muted}">6 months</text>
        <text class="hm-sans" x="220" y="27" text-anchor="middle" font-size="13.5" fill="${t.muted}">90 days</text>
      </g>

      <g transform="translate(885 50)">
        <rect x="0" y="-12" width="76" height="20" rx="4" fill="${t.badgeBg}" fill-opacity="${t.badgeBgOp}"/>
        <text class="hm-mono" x="38" y="2" text-anchor="middle" font-size="9.5" letter-spacing="1.2" fill="${t.badgeText}">REAL DATA</text>
        <text class="hm-mono" x="86" y="2" font-size="11.5" fill="${t.muted}">Public GitHub calendar for</text>
        <text class="hm-mono" x="263" y="22" text-anchor="end" font-size="11.5" fill="${t.accent}">@${esc(LOGIN)}<tspan fill="${t.muted}"> · snapshot ${esc(snapLabel)}</tspan></text>
      </g>
    </g>

    <g class="hm-fade hm-d2">
      <g transform="translate(52 132)">
        <text class="hm-mono" x="0" y="0" font-size="10.5" letter-spacing="1.8" fill="${t.muted}">CONTRIBUTIONS</text>
        <text class="hm-serif" x="0" y="48" font-size="46" font-weight="300" fill="${t.text}">${stats.total.toLocaleString("en-GB")}</text>
        <text class="hm-mono" x="0" y="70" font-size="11.5" fill="${t.muted}">${esc(rangeLabel)}</text>
      </g>
      <g transform="translate(332 132)">
        <text class="hm-mono" x="0" y="0" font-size="10.5" letter-spacing="1.8" fill="${t.muted}">ACTIVE DAYS</text>
        <text class="hm-serif" x="0" y="48" font-size="46" font-weight="300" fill="${t.text}">${stats.active.toLocaleString("en-GB")}</text>
        <text class="hm-mono" x="0" y="70" font-size="11.5" fill="${t.muted}">of ${days.length} days</text>
      </g>
      <g transform="translate(600 132)">
        <text class="hm-mono" x="0" y="0" font-size="10.5" letter-spacing="1.8" fill="${t.muted}">LONGEST STREAK</text>
        <text class="hm-serif" x="0" y="48" font-size="46" font-weight="300" fill="${t.text}">${stats.best}</text>
        <text class="hm-mono" x="0" y="70" font-size="11.5" fill="${t.muted}">consecutive days</text>
      </g>
      <g transform="translate(868 132)">
        <text class="hm-mono" x="0" y="0" font-size="10.5" letter-spacing="1.8" fill="${t.muted}">BUSIEST DAY</text>
        <text class="hm-serif" x="0" y="48" font-size="46" font-weight="300" fill="${t.text}">${peakValue}</text>
        <text class="hm-mono" x="0" y="70" font-size="11.5" fill="${t.muted}">${esc(peakShort)}</text>
      </g>
    </g>

    <path class="hm-draw" d="M52 224 H1148" stroke="url(#hm-line)" stroke-width="1"/>
    <circle class="hm-anim" cx="52" cy="224" r="8" fill="url(#hm-pulse)" opacity="0">
      <animate attributeName="cx" values="52;1148" dur="6.5s" begin="1.8s" repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .55 1"/>
      <animate attributeName="opacity" values="0;1;0" keyTimes="0;.15;1" dur="6.5s" begin="1.8s" repeatCount="indefinite"/>
    </circle>

    <g class="hm-fade hm-d2">
      ${monthLabels}
    </g>

    <g class="hm-mono" font-size="10.5" fill="${t.muted}" text-anchor="end">
      <text x="${gridX - 12}" y="${gridY + 1 * step + 12}">Mon</text>
      <text x="${gridX - 12}" y="${gridY + 3 * step + 12}">Wed</text>
      <text x="${gridX - 12}" y="${gridY + 5 * step + 12}">Fri</text>
    </g>

    <g class="hm-fade hm-d3">
${cells}      <g clip-path="url(#hm-grid-clip)" class="hm-anim">
        <rect x="-180" y="266" width="180" height="140" fill="url(#hm-grid-scan)">
          <animate attributeName="x" values="-180;1220" dur="9s" begin="1s" repeatCount="indefinite"/>
        </rect>
      </g>
    </g>

    <g class="hm-fade hm-d3">
      <text class="hm-sans" x="52" y="458" font-size="14" fill="${t.muted}"><tspan font-weight="600" fill="${t.text}">${esc(peakText)}</tspan> · ${esc(peakLong)}</text>
      <g transform="translate(996 446)">
        <text class="hm-mono" x="0" y="11" font-size="11" fill="${t.muted}">Less</text>
        <rect x="36" y="0" width="13" height="13" rx="3" fill="${t.heat[0]}" stroke="${t.emptyStroke}" stroke-opacity=".08"/>
        <rect x="53" y="0" width="13" height="13" rx="3" fill="${t.heat[1]}"/>
        <rect x="70" y="0" width="13" height="13" rx="3" fill="${t.heat[2]}"/>
        <rect x="87" y="0" width="13" height="13" rx="3" fill="${t.heat[3]}"/>
        <rect x="104" y="0" width="13" height="13" rx="3" fill="${t.heat[4]}"/>
        <text class="hm-mono" x="125" y="11" font-size="11" fill="${t.muted}">More</text>
      </g>
    </g>
  </g>
</svg>
`;
}

async function main() {
  let days;
  try {
    if (!TOKEN) throw new Error("no token");
    days = await viaGraphQL();
  } catch (err) {
    if (TOKEN) console.warn(`GraphQL failed (${err.message}); falling back to public calendar`);
    days = await viaPublicCalendar();
  }

  for (const [mode, outPath] of [["dark", OUTPUT_DARK], ["light", OUTPUT_LIGHT]]) {
    const out = path.resolve(outPath);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, renderSVG(days, mode), "utf8");
  }
  const total = days.reduce((s, d) => s + d.count, 0);
  console.log(`Wrote ${days.length} days (${total} contributions) → ${OUTPUT_DARK} & ${OUTPUT_LIGHT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
