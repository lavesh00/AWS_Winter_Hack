// Draws the "Dadi score" ticket: a stamped kitchen receipt. Canvas 2D, so the page's own loaded fonts are used.
export interface TicketRow { ingredient: string; phrase: string; poured: string; target: string; fromDadi: boolean; band: string; mastered: boolean; fill: number }

export async function drawScoreTicket(title: string, pct: number, points: string, rows: TicketRow[], who: string): Promise<Blob> {
  await Promise.all([document.fonts.load('48px "Fraunces Variable"'), document.fonts.load('30px "DM Mono"'), document.fonts.load('40px "Kalam"'), document.fonts.load('40px "Yatra One"'), document.fonts.load('40px "Tiro Devanagari Hindi"', "दादी")]);
  const rowH = 120, W = 1080, H = 560 + rows.slice(0, 8).length * rowH + 330;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e2d3ae"; g.fillRect(0, 0, W, H);
  // the receipt, with a torn lower edge
  const x0 = 70, x1 = W - 70, top = 60, bot = H - 60;
  g.fillStyle = "#f3e9d2"; g.beginPath(); g.moveTo(x0, top); g.lineTo(x1, top); g.lineTo(x1, bot);
  for (let x = x1; x > x0; x -= 24) { g.lineTo(x - 12, bot + 16); g.lineTo(x - 24, bot); }
  g.closePath(); g.fill(); g.strokeStyle = "#96711f"; g.lineWidth = 3; g.stroke();
  g.fillStyle = "#1c1511"; g.textBaseline = "alphabetic";
  g.font = '700 28px "DM Mono", monospace'; g.fillText("THODA SA  ·  RASOI ARCADE", 120, 140);
  g.font = '500 24px "DM Mono", monospace'; g.fillStyle = "#5f5347"; g.fillText(new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) + "  ·  " + who, 120, 182);
  g.fillStyle = "#1c1511"; g.font = '500 76px "Fraunces Variable", serif'; g.fillText(title, 120, 290);
  g.font = '40px "Tiro Devanagari Hindi", serif'; g.fillStyle = "#a85a32"; g.fillText("दादी के अंदाज़ का स्कोर", 120, 350);
  g.strokeStyle = "#96711f"; g.setLineDash([10, 8]); g.lineWidth = 2; g.beginPath(); g.moveTo(120, 392); g.lineTo(W - 120, 392); g.stroke(); g.setLineDash([]);
  g.fillStyle = "#1c1511"; g.font = '500 150px "Fraunces Variable", serif'; g.fillText(`${pct}%`, 120, 540);
  g.font = '500 28px "DM Mono", monospace'; g.fillStyle = "#5f5347"; g.fillText(`of Dadi's amounts · ${points}`, 120, 584);
  let y = 650;
  for (const r of rows.slice(0, 8)) {
    // a vessel filled to the line
    g.save(); g.translate(120, y - 40);
    g.strokeStyle = "#1c1511"; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(2, 44, 30, 46); g.quadraticCurveTo(58, 44, 60, 0); g.stroke();
    g.save(); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(2, 44, 30, 46); g.quadraticCurveTo(58, 44, 60, 0); g.closePath(); g.clip();
    g.fillStyle = "#e5a11c"; g.fillRect(0, 46 - 40 * Math.max(0.08, Math.min(1, r.fill)), 60, 50); g.restore(); g.restore();
    g.fillStyle = "#1c1511"; g.font = '600 32px "Mukta", sans-serif'; g.fillText(r.ingredient, 210, y - 8);
    g.font = '30px "Kalam", cursive'; g.fillStyle = "#ab2f18"; g.fillText(`"${r.phrase}"`, 210, y + 30);
    g.textAlign = "right"; g.font = '500 26px "DM Mono", monospace'; g.fillStyle = "#1c1511"; g.fillText(`you ${r.poured}`, x1 - 100, y - 8);
    g.fillStyle = "#5f5347"; g.fillText(`${r.fromDadi ? "Dadi" : "AI ~"} ${r.target}`, x1 - 100, y + 28); g.textAlign = "left";
    if (r.mastered) { g.strokeStyle = "#41603b"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(x1 - 82, y - 16); g.lineTo(x1 - 72, y - 4); g.lineTo(x1 - 56, y - 30); g.stroke(); }
    g.strokeStyle = "rgba(150,113,31,.45)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(120, y + 52); g.lineTo(W - 120, y + 52); g.stroke();
    y += rowH;
  }
  const mastered = rows.filter((r) => r.mastered).length;
  g.fillStyle = "#5f5347"; g.font = '500 26px "DM Mono", monospace'; g.fillText(`${mastered} of ${rows.length} learned within 25%. "AI ~" = estimate, not yet checked by Dadi.`, 120, y + 30);
  // stamp
  g.save(); g.translate(W - 280, H - 220); g.rotate(-0.16); g.strokeStyle = "#41603b"; g.fillStyle = "#41603b"; g.globalAlpha = 0.9;
  g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 118, 0, Math.PI * 2); g.stroke(); g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 100, 0, Math.PI * 2); g.stroke();
  g.textAlign = "center"; g.font = '40px "Yatra One", serif'; g.fillText("DADI KA", 0, -22); g.font = '36px "Tiro Devanagari Hindi", serif'; g.fillText("अंदाज़ सीखा", 0, 30); g.font = '600 20px "DM Mono", monospace'; g.fillText(`${mastered}/${rows.length} MASTERED`, 0, 72); g.restore();
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not draw the ticket."))), "image/png"));
}
