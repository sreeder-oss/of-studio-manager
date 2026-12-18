import {
  computeAreaTotals,
  formatFeetInches,
  inferSurfaceType,
  rowSqFt,
  type MeasurementRow,
  type MeasurementSurface,
  type TakeoffArea,
} from '@/lib/laserTakeoff';

export interface SketchOpening {
  row: MeasurementRow;
  surface: MeasurementSurface;
  sf: number;
}

export interface SketchWall {
  row: MeasurementRow;
  sf: number;
  openings: SketchOpening[];
  netWallSf: number;
}

export interface RoomSketchModel {
  areaName: string;
  walls: SketchWall[];
  ceilings: MeasurementRow[];
  unattachedOpenings: SketchOpening[];
  planWidthFt: number | null;
  planDepthFt: number | null;
  ceilingHeightFt: number | null;
  totals: ReturnType<typeof computeAreaTotals>;
  ceilingNetSf: number;
  hasPlan: boolean;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateLabel(s: string, max = 18): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Suggest a ceiling measurement from the current area's walls (when 2+ walls exist). */
export function suggestCeilingDimensions(area: TakeoffArea): { widthFt: number; lengthFt: number } | null {
  const walls = area.rows.filter((r) => {
    const surf = r.surface ?? inferSurfaceType(r.label, r.kind);
    return surf === 'wall' && r.kind === 'add';
  });
  if (walls.length < 2) return null;
  if (walls.length >= 4) {
    const w = Math.round(((walls[0].widthFt + walls[2].widthFt) / 2) * 100) / 100;
    const d = Math.round(((walls[1].widthFt + walls[3].widthFt) / 2) * 100) / 100;
    return { widthFt: w, lengthFt: d };
  }
  return {
    widthFt: Math.round(walls[0].widthFt * 100) / 100,
    lengthFt: Math.round(walls[1].widthFt * 100) / 100,
  };
}

/** Organize TakeoffArea rows into walls, attached windows/doors/openings, ceilings, and plan dimensions. */
export function buildRoomSketchModel(area: TakeoffArea): RoomSketchModel {
  const walls: SketchWall[] = [];
  const ceilings: MeasurementRow[] = [];
  const unattachedOpenings: SketchOpening[] = [];

  for (const row of area.rows) {
    const surface = row.surface ?? inferSurfaceType(row.label, row.kind);
    if (surface === 'ceiling') {
      ceilings.push(row);
      continue;
    }
    if (surface === 'wall' && row.kind === 'add') {
      walls.push({
        row,
        sf: rowSqFt(row),
        openings: [],
        netWallSf: rowSqFt(row),
      });
      continue;
    }
    const opening: SketchOpening = { row, surface, sf: rowSqFt(row) };
    if (walls.length > 0) {
      const parent = walls[walls.length - 1];
      parent.openings.push(opening);
      parent.netWallSf = Math.max(
        0,
        Math.round((parent.netWallSf + (row.kind === 'deduct' ? -opening.sf : opening.sf)) * 10) / 10,
      );
    } else {
      unattachedOpenings.push(opening);
    }
  }

  const ceilingDims = suggestCeilingDimensions(area);
  const ceilingHeightFt =
    area.lockedHeightFt ??
    (walls.length > 0 ? walls[0].row.heightFt : null);

  let ceilingNetSf = 0;
  for (const c of ceilings) {
    ceilingNetSf += c.kind === 'deduct' ? -rowSqFt(c) : rowSqFt(c);
  }
  ceilingNetSf = Math.round(ceilingNetSf * 10) / 10;

  return {
    areaName: area.name || 'Room',
    walls,
    ceilings,
    unattachedOpenings,
    planWidthFt: ceilingDims?.widthFt ?? null,
    planDepthFt: ceilingDims?.lengthFt ?? null,
    ceilingHeightFt,
    totals: computeAreaTotals(area),
    ceilingNetSf,
    hasPlan: walls.length >= 2 && ceilingDims !== null,
  };
}

/**
 * Generate a clean, to-scale 2D architectural SVG containing:
 * - Organic Finishes LLC studio title block
 * - Top-Down Floor Plan (with door/window perimeter markers & ceiling badge)
 * - Unfolded Wall Elevations (with floor-anchored doors, mullioned windows & hatched openings)
 */
export function buildRoomSketchSvg(
  area: TakeoffArea,
  options?: { projectName?: string; dateLabel?: string },
): string {
  const model = buildRoomSketchModel(area);
  const W = 960;
  const H = 640;
  const dateStr = options?.dateLabel || new Date().toLocaleDateString();
  const titleText = options?.projectName ? `${options.projectName} — ${model.areaName}` : model.areaName;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<defs>`,
    `<pattern id="deductHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">`,
    `<line x1="0" y1="0" x2="0" y2="8" stroke="#c87a3b" stroke-width="1.5" stroke-opacity="0.55" />`,
    `</pattern>`,
    `<pattern id="ceilingGrid" width="14" height="14" patternUnits="userSpaceOnUse">`,
    `<path d="M 14 0 L 0 0 0 14" fill="none" stroke="#46794e" stroke-width="0.6" stroke-opacity="0.25" />`,
    `</pattern>`,
    `</defs>`,
    // Limestone Mineral Canvas background
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#f4f1ea" />`,
    // Dark Navy Studio Header
    `<rect x="0" y="0" width="${W}" height="64" fill="#1a2332" />`,
    `<rect x="0" y="61" width="${W}" height="3" fill="#49a33d" />`,
    `<text x="28" y="28" fill="#f4f1ea" font-family="Georgia, serif" font-size="18" font-weight="700">${escapeXml(truncateLabel(titleText, 48))}</text>`,
    `<text x="28" y="48" fill="#9fb0c7" font-family="ui-monospace, monospace" font-size="11">ORGANIC FINISHES LLC · SITE-WALK 2D ARCHITECTURAL SKETCH · ${escapeXml(dateStr)}</text>`,
    // Right Net SF callout pill
    `<rect x="${W - 224}" y="12" width="196" height="40" rx="8" fill="#232f42" stroke="#49a33d" stroke-width="1.2" />`,
    `<text x="${W - 126}" y="29" text-anchor="middle" fill="#49a33d" font-family="ui-monospace, monospace" font-size="15" font-weight="700">NET ${model.totals.roundedNetSf.toLocaleString()} SQ FT</text>`,
    `<text x="${W - 126}" y="44" text-anchor="middle" fill="#cbd5e1" font-family="ui-monospace, monospace" font-size="9.5">GROSS ${model.totals.grossSf} · DED −${model.totals.deductSf}</text>`,
  );

  // --- SECTION 1: TOP-DOWN FLOOR PLAN (Top-left) & CEILING / SUMMARY PANEL (Top-right) ---
  const planBox = { x: 28, y: 82, w: 540, h: 224 };
  const summaryBox = { x: 588, y: 82, w: 344, h: 224 };

  parts.push(
    `<rect x="${planBox.x}" y="${planBox.y}" width="${planBox.w}" height="${planBox.h}" rx="10" fill="#ffffff" stroke="#d8d1c2" stroke-width="1.2" />`,
    `<text x="${planBox.x + 14}" y="${planBox.y + 20}" fill="#5a5a36" font-family="ui-monospace, monospace" font-size="10" font-weight="700">TOP-DOWN ROOM PLAN (PROPORTIONAL)</text>`,
  );

  if (model.hasPlan && model.planWidthFt && model.planDepthFt) {
    const innerPad = 56;
    const availW = planBox.w - innerPad * 2;
    const availH = planBox.h - innerPad * 2 - 12;
    const scale = Math.min(availW / model.planWidthFt, availH / model.planDepthFt);
    const rw = Math.max(80, model.planWidthFt * scale);
    const rh = Math.max(60, model.planDepthFt * scale);
    const rx = planBox.x + (planBox.w - rw) / 2;
    const ry = planBox.y + 18 + (planBox.h - 18 - rh) / 2;

    // Room floor/ceiling fill
    parts.push(
      `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${model.ceilings.length > 0 ? 'url(#ceilingGrid)' : '#f8f6f0'}" stroke="#1a2332" stroke-width="3" />`,
    );

    // Top wall (Wall 1) label & dimension
    const w0 = model.walls[0];
    parts.push(
      `<text x="${rx + rw / 2}" y="${ry - 10}" text-anchor="middle" fill="#1a2332" font-family="ui-monospace, monospace" font-size="11" font-weight="700">${escapeXml(truncateLabel(w0.row.label, 16))} · ${escapeXml(formatFeetInches(model.planWidthFt))}</text>`,
    );

    // Right wall (Wall 2) label & dimension
    const w1 = model.walls[1];
    parts.push(
      `<text x="${rx + rw + 12}" y="${ry + rh / 2}" dominant-baseline="middle" fill="#1a2332" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700">${escapeXml(formatFeetInches(model.planDepthFt))}</text>`,
      `<text x="${rx + rw + 12}" y="${ry + rh / 2 + 14}" dominant-baseline="middle" fill="#5a5a36" font-family="sans-serif" font-size="9.5">${escapeXml(truncateLabel(w1.row.label, 14))}</text>`,
    );

    // Bottom wall (Wall 3 if exists)
    if (model.walls[2]) {
      parts.push(
        `<text x="${rx + rw / 2}" y="${ry + rh + 18}" text-anchor="middle" fill="#5a5a36" font-family="ui-monospace, monospace" font-size="10">${escapeXml(truncateLabel(model.walls[2].row.label, 16))} · ${escapeXml(formatFeetInches(model.walls[2].row.widthFt))}</text>`,
      );
    }

    // Left wall (Wall 4 if exists)
    if (model.walls[3]) {
      parts.push(
        `<text x="${rx - 10}" y="${ry + rh / 2}" text-anchor="end" dominant-baseline="middle" fill="#5a5a36" font-family="ui-monospace, monospace" font-size="10">${escapeXml(formatFeetInches(model.walls[3].row.widthFt))}</text>`,
        `<text x="${rx - 10}" y="${ry + rh / 2 + 13}" text-anchor="end" dominant-baseline="middle" fill="#5a5a36" font-family="sans-serif" font-size="9">${escapeXml(truncateLabel(model.walls[3].row.label, 12))}</text>`,
      );
    }

    // Door / window indicator ticks on walls 0..3
    model.walls.slice(0, 4).forEach((w, idx) => {
      const hasDoor = w.openings.some((o) => o.surface === 'door');
      const hasWin = w.openings.some((o) => o.surface === 'window');
      if (hasDoor) {
        if (idx === 0) parts.push(`<path d="M ${rx + rw * 0.4} ${ry} A 18 18 0 0 1 ${rx + rw * 0.4 + 18} ${ry + 18}" fill="none" stroke="#c87a3b" stroke-width="1.5" stroke-dasharray="3,2" />`);
        if (idx === 1) parts.push(`<path d="M ${rx + rw} ${ry + rh * 0.4} A 18 18 0 0 1 ${rx + rw - 18} ${ry + rh * 0.4 + 18}" fill="none" stroke="#c87a3b" stroke-width="1.5" stroke-dasharray="3,2" />`);
        if (idx === 2) parts.push(`<path d="M ${rx + rw * 0.4} ${ry + rh} A 18 18 0 0 0 ${rx + rw * 0.4 + 18} ${ry + rh - 18}" fill="none" stroke="#c87a3b" stroke-width="1.5" stroke-dasharray="3,2" />`);
        if (idx === 3) parts.push(`<path d="M ${rx} ${ry + rh * 0.4} A 18 18 0 0 0 ${rx + 18} ${ry + rh * 0.4 + 18}" fill="none" stroke="#c87a3b" stroke-width="1.5" stroke-dasharray="3,2" />`);
      }
      if (hasWin) {
        if (idx === 0) parts.push(`<line x1="${rx + rw * 0.35}" y1="${ry}" x2="${rx + rw * 0.65}" y2="${ry}" stroke="#3b82f6" stroke-width="5" />`);
        if (idx === 1) parts.push(`<line x1="${rx + rw}" y1="${ry + rh * 0.35}" x2="${rx + rw}" y2="${ry + rh * 0.65}" stroke="#3b82f6" stroke-width="5" />`);
        if (idx === 2) parts.push(`<line x1="${rx + rw * 0.35}" y1="${ry + rh}" x2="${rx + rw * 0.65}" y2="${ry + rh}" stroke="#3b82f6" stroke-width="5" />`);
        if (idx === 3) parts.push(`<line x1="${rx}" y1="${ry + rh * 0.35}" x2="${rx}" y2="${ry + rh * 0.65}" stroke="#3b82f6" stroke-width="5" />`);
      }
    });

    // Center room callout
    parts.push(
      `<text x="${rx + rw / 2}" y="${ry + rh / 2 - 4}" text-anchor="middle" fill="#1a2332" font-family="Georgia, serif" font-size="14" font-weight="700">${escapeXml(truncateLabel(model.areaName, 20))}</text>`,
      `<text x="${rx + rw / 2}" y="${ry + rh / 2 + 14}" text-anchor="middle" fill="#46794e" font-family="ui-monospace, monospace" font-size="11">${model.ceilingHeightFt ? `H: ${escapeXml(formatFeetInches(model.ceilingHeightFt))}` : ''} · ${model.totals.roundedNetSf} SF Net</text>`,
    );
  } else {
    parts.push(
      `<text x="${planBox.x + planBox.w / 2}" y="${planBox.y + planBox.h / 2}" text-anchor="middle" fill="#7c7a6b" font-family="sans-serif" font-size="12">Add 2+ walls to render proportional top-down room plan</text>`,
    );
  }

  // --- RIGHT PANEL: CEILING & TAKEOFF SUMMARY ---
  parts.push(
    `<rect x="${summaryBox.x}" y="${summaryBox.y}" width="${summaryBox.w}" height="${summaryBox.h}" rx="10" fill="#ffffff" stroke="#d8d1c2" stroke-width="1.2" />`,
    `<text x="${summaryBox.x + 14}" y="${summaryBox.y + 20}" fill="#5a5a36" font-family="ui-monospace, monospace" font-size="10" font-weight="700">CEILING &amp; SURFACE BREAKDOWN</text>`,
  );

  let sy = summaryBox.y + 44;
  if (model.ceilings.length > 0) {
    parts.push(
      `<rect x="${summaryBox.x + 14}" y="${sy - 14}" width="${summaryBox.w - 28}" height="42" rx="6" fill="#eef6ee" stroke="#49a33d" stroke-width="1" />`,
      `<text x="${summaryBox.x + 24}" y="${sy + 2}" fill="#1a2332" font-family="sans-serif" font-size="11.5" font-weight="700">Ceiling Included (${model.ceilings.length})</text>`,
      `<text x="${summaryBox.x + 24}" y="${sy + 18}" fill="#46794e" font-family="ui-monospace, monospace" font-size="10">${model.ceilings.map((c) => `${formatFeetInches(c.widthFt)}×${formatFeetInches(c.heightFt)}`).join(' + ')} = ${model.ceilingNetSf >= 0 ? '+' : ''}${model.ceilingNetSf} SF</text>`,
    );
    sy += 54;
  } else {
    parts.push(
      `<rect x="${summaryBox.x + 14}" y="${sy - 14}" width="${summaryBox.w - 28}" height="34" rx="6" fill="#f8f6f0" stroke="#d8d1c2" stroke-dasharray="4,3" />`,
      `<text x="${summaryBox.x + 24}" y="${sy + 7}" fill="#7c7a6b" font-family="sans-serif" font-size="11">Ceiling: Not included (walls only)</text>`,
    );
    sy += 44;
  }

  const wallCount = model.walls.length;
  const doorCount = area.rows.filter((r) => (r.surface ?? inferSurfaceType(r.label, r.kind)) === 'door').length;
  const winCount = area.rows.filter((r) => (r.surface ?? inferSurfaceType(r.label, r.kind)) === 'window').length;

  const summaryLines = [
    `Walls Measured: ${wallCount}${model.ceilingHeightFt ? ` (Height ${formatFeetInches(model.ceilingHeightFt)})` : ''}`,
    `Doors: ${doorCount} · Windows: ${winCount}`,
    `Gross Surface: ${model.totals.grossSf} sq ft`,
    `Deductions: −${model.totals.deductSf} sq ft`,
    `Net Estimate Qty: ${model.totals.roundedNetSf} sq ft`,
  ];
  summaryLines.forEach((line, idx) => {
    parts.push(
      `<text x="${summaryBox.x + 16}" y="${sy + idx * 20}" fill="${idx === summaryLines.length - 1 ? '#1a2332' : '#475569'}" font-family="ui-monospace, monospace" font-size="${idx === summaryLines.length - 1 ? '12' : '10.5'}" font-weight="${idx === summaryLines.length - 1 ? '700' : '400'}">${escapeXml(line)}</text>`,
    );
  });

  // Legend at bottom of summary box
  const ly = summaryBox.y + summaryBox.h - 14;
  parts.push(
    `<rect x="${summaryBox.x + 16}" y="${ly - 9}" width="10" height="10" fill="url(#deductHatch)" stroke="#c87a3b" />`,
    `<text x="${summaryBox.x + 30}" y="${ly}" fill="#5a5a36" font-family="sans-serif" font-size="9.5">Deducted Opening</text>`,
    `<rect x="${summaryBox.x + 144}" y="${ly - 9}" width="10" height="10" fill="#dcfce7" stroke="#49a33d" />`,
    `<text x="${summaryBox.x + 158}" y="${ly}" fill="#5a5a36" font-family="sans-serif" font-size="9.5">Added Surface</text>`,
  );

  // --- SECTION 2: UNFOLDED WALL ELEVATIONS (Bottom full width) ---
  const elevBox = { x: 28, y: 324, w: W - 56, h: 292 };
  parts.push(
    `<rect x="${elevBox.x}" y="${elevBox.y}" width="${elevBox.w}" height="${elevBox.h}" rx="10" fill="#ffffff" stroke="#d8d1c2" stroke-width="1.2" />`,
    `<text x="${elevBox.x + 14}" y="${elevBox.y + 20}" fill="#5a5a36" font-family="ui-monospace, monospace" font-size="10" font-weight="700">UNFOLDED WALL ELEVATIONS (TO SCALE WITH DOORS, WINDOWS &amp; OPENINGS)</text>`,
  );

  if (model.walls.length > 0) {
    const gap = 16;
    const padX = 22;
    const topY = elevBox.y + 42;
    const floorY = elevBox.y + elevBox.h - 54;
    const availW = elevBox.w - padX * 2 - gap * Math.max(0, model.walls.length - 1);
    const availH = floorY - topY;
    const totalWallWidthFt = model.walls.reduce((sum, w) => sum + w.row.widthFt, 0);
    const maxWallHeightFt = Math.max(...model.walls.map((w) => w.row.heightFt), 1);
    const scale = Math.min(availW / Math.max(totalWallWidthFt, 1), availH / maxWallHeightFt);

    // Floor baseline
    parts.push(
      `<line x1="${elevBox.x + 14}" y1="${floorY}" x2="${elevBox.x + elevBox.w - 14}" y2="${floorY}" stroke="#1a2332" stroke-width="1.5" stroke-dasharray="6,3" />`,
    );

    let cursorX = elevBox.x + padX + (availW - totalWallWidthFt * scale) / 2;

    for (const w of model.walls) {
      const ww = Math.max(36, w.row.widthFt * scale);
      const wh = Math.max(36, w.row.heightFt * scale);
      const wy = floorY - wh;

      // Wall rectangle
      parts.push(
        `<rect x="${cursorX}" y="${wy}" width="${ww}" height="${wh}" fill="#f8f6f0" stroke="#1a2332" stroke-width="2" />`,
      );

      // Draw attached openings (doors, windows, vanities/niches)
      const count = w.openings.length;
      w.openings.forEach((op, i) => {
        const ow = Math.min(ww * 0.85, Math.max(16, op.row.widthFt * scale));
        const oh = Math.min(wh * 0.9, Math.max(16, op.row.heightFt * scale));
        const slotW = ww / count;
        const ox = cursorX + slotW * i + (slotW - ow) / 2;
        // Doors anchor to floor; windows float at sill height; others sit near lower-middle
        const oy =
          op.surface === 'door'
            ? floorY - oh
            : op.surface === 'window'
              ? wy + Math.max(8, (wh - oh) * 0.35)
              : floorY - oh;

        const isDeduct = op.row.kind === 'deduct';
        const fill = isDeduct ? 'url(#deductHatch)' : '#dcfce7';
        const stroke = isDeduct ? '#c87a3b' : '#49a33d';

        parts.push(
          `<rect x="${ox}" y="${oy}" width="${ow}" height="${oh}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" />`,
        );

        // Architectural detail: door handle dot or window mullion cross
        if (op.surface === 'door') {
          parts.push(`<circle cx="${ox + ow - 5}" cy="${oy + oh * 0.55}" r="2.2" fill="${stroke}" />`);
        } else if (op.surface === 'window') {
          parts.push(
            `<line x1="${ox + ow / 2}" y1="${oy}" x2="${ox + ow / 2}" y2="${oy + oh}" stroke="${stroke}" stroke-width="1" />`,
            `<line x1="${ox}" y1="${oy + oh / 2}" x2="${ox + ow}" y2="${oy + oh / 2}" stroke="${stroke}" stroke-width="1" />`,
          );
        }

        // Opening label if box is large enough
        if (ow >= 28 && oh >= 20) {
          parts.push(
            `<text x="${ox + ow / 2}" y="${oy + oh / 2 + 3}" text-anchor="middle" fill="#1a2332" font-family="ui-monospace, monospace" font-size="8.5" font-weight="700">${isDeduct ? '−' : '+'}${op.sf}</text>`,
          );
        }
      });

      // Wall label & dimensions below floor line
      const cx = cursorX + ww / 2;
      parts.push(
        `<text x="${cx}" y="${floorY + 16}" text-anchor="middle" fill="#1a2332" font-family="sans-serif" font-size="11" font-weight="700">${escapeXml(truncateLabel(w.row.label, 14))}</text>`,
        `<text x="${cx}" y="${floorY + 30}" text-anchor="middle" fill="#5a5a36" font-family="ui-monospace, monospace" font-size="9.5">${escapeXml(formatFeetInches(w.row.widthFt))} × ${escapeXml(formatFeetInches(w.row.heightFt))}</text>`,
        `<text x="${cx}" y="${floorY + 43}" text-anchor="middle" fill="#46794e" font-family="ui-monospace, monospace" font-size="9.5" font-weight="700">${w.netWallSf} SF</text>`,
      );

      cursorX += ww + gap;
    }
  } else {
    parts.push(
      `<text x="${elevBox.x + elevBox.w / 2}" y="${elevBox.y + elevBox.h / 2}" text-anchor="middle" fill="#7c7a6b" font-family="sans-serif" font-size="12">Speak or enter wall measurements to generate unfolded architectural elevations</text>`,
    );
  }

  parts.push(`</svg>`);
  return parts.join('');
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for sketch export'));
    img.src = src;
  });
}

/**
 * Render the 2D Architectural Sketch SVG + optional corner photo strip into a crisp PNG Blob
 * ready to download or upload straight to Supabase Project Photos (`of-photos`).
 */
export async function renderSketchCardPng(params: {
  area: TakeoffArea;
  projectName?: string;
  cornerPhotoUrls?: string[];
}): Promise<Blob> {
  const svgString = buildRoomSketchSvg(params.area, { projectName: params.projectName });
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const sketchImg = await loadImageElement(svgUrl);
    const photos = (params.cornerPhotoUrls ?? []).slice(0, 4);
    const hasPhotos = photos.length > 0;

    const canvasW = 1440;
    const sketchH = 960;
    const photoStripH = hasPhotos ? 260 : 0;
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = sketchH + photoStripH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(sketchImg, 0, 0, canvasW, sketchH);

    if (hasPhotos) {
      ctx.fillStyle = '#1a2332';
      ctx.fillRect(0, sketchH, canvasW, photoStripH);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 18px ui-monospace, monospace';
      ctx.fillText('CORNER SITE-WALK REFERENCE PHOTOS', 36, sketchH + 34);

      const loaded = await Promise.all(
        photos.map((url) => loadImageElement(url).catch(() => null)),
      );
      const slotW = (canvasW - 72 - (photos.length - 1) * 18) / photos.length;
      const slotH = 190;
      const topY = sketchH + 50;

      loaded.forEach((img, idx) => {
        const x = 36 + idx * (slotW + 18);
        ctx.fillStyle = '#232f42';
        ctx.fillRect(x, topY, slotW, slotH);
        if (img) {
          // Center-crop cover fit
          const ratio = Math.max(slotW / img.width, slotH / img.height);
          const sw = slotW / ratio;
          const sh = slotH / ratio;
          const sx = (img.width - sw) / 2;
          const sy = (img.height - sh) / 2;
          ctx.drawImage(img, sx, sy, sw, sh, x, topY, slotW, slotH);
        }
        ctx.fillStyle = 'rgba(26,35,50,0.75)';
        ctx.fillRect(x + 8, topY + 8, 92, 24);
        ctx.fillStyle = '#f4f1ea';
        ctx.font = 'bold 13px ui-monospace, monospace';
        ctx.fillText(`CORNER ${idx + 1}`, x + 16, topY + 25);
      });
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Failed to encode sketch PNG'))),
        'image/png',
      );
    });
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
