// Draws the WhatsApp share image with Canvas 2D so the page's loaded fonts are used directly.
export interface CardRow { phrase: string; ingredient: string; amount: string }

export async function drawShareCard(title: string, titleHi: string, rows: CardRow[]): Promise<Blob> {
  await Promise.all([
    document.fonts.load('600 48px "Fraunces Variable"'), document.fonts.load('40px "Kalam"'), document.fonts.load('30px "Mukta"'),
    document.fonts.load('40px "Tiro Devanagari Hindi"', "गाजर"), document.fonts.load('40px "Kalam"', "थोड़ा"),
  ]);
  const W = 1080, H = 1350;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c4175f"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#fff3dc"; g.fillRect(60, 60, W - 120, H - 120);
  g.strokeStyle = "#22112f"; g.lineWidth = 6; g.strokeRect(60, 60, W - 120, H - 120);
  g.strokeStyle = "#e8c987"; g.lineWidth = 3; g.strokeRect(84, 84, W - 168, H - 168);

  // paper bunting along the top, like the app
  const FLAGS = ["#ffb300", "#0b6f7a", "#fff3dc", "#1b7a49", "#ff8a1f", "#6a2c91"];
  g.strokeStyle = "#22112f"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 14); g.quadraticCurveTo(W / 2, 34, W, 14); g.stroke();
  for (let i = 0; i < 18; i++) { const x = 30 + i * ((W - 60) / 17); const yy = 14 + 20 * Math.sin((Math.PI * (x / W))); g.fillStyle = FLAGS[i % FLAGS.length]; g.beginPath(); g.moveTo(x - 20, yy); g.lineTo(x + 20, yy); g.lineTo(x, yy + 34); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke(); }
  g.fillStyle = "#22112f"; g.textBaseline = "alphabetic";
  g.font = '84px "Yatra One", serif'; g.fillText(titleHi, 120, 230);
  g.font = '600 48px "Fraunces Variable", "Tiro Devanagari Hindi", serif'; g.fillStyle = "#c4175f"; g.fillText(title, 120, 300);
  g.fillStyle = "#5b4670"; g.font = '600 30px "Mukta", sans-serif';
  g.fillText("Dadi's andaaz, in her own measure", 120, 352);

  let y = 440;
  g.strokeStyle = "#e8c987"; g.lineWidth = 2;
  for (const r of rows.slice(0, 6)) {
    g.fillStyle = "#22112f"; g.font = '44px "Kalam", cursive'; g.fillText(r.phrase, 120, y);
    g.font = '600 30px "Mukta", sans-serif'; g.fillStyle = "#5b4670"; g.fillText(r.ingredient, 120, y + 42);
    g.font = '700 46px "Mukta", sans-serif'; g.fillStyle = "#22112f"; g.textAlign = "right"; g.fillText(r.amount, W - 130, y + 10);
    g.textAlign = "left";
    g.beginPath(); g.moveTo(120, y + 68); g.lineTo(W - 120, y + 68); g.stroke();
    y += 130;
  }

  // stamp
  g.save(); g.translate(W - 250, 235); g.rotate(-0.16);
  g.strokeStyle = "#d3202f"; g.fillStyle = "#d3202f"; g.globalAlpha = 0.92;
  g.lineWidth = 10; g.beginPath(); g.arc(0, 0, 130, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 112, 0, Math.PI * 2); g.stroke();
  g.textAlign = "center"; g.font = '46px "Yatra One", serif'; g.fillText("DADI", 0, -34); g.fillText("VERIFIED", 0, 76);
  g.font = '36px "Yatra One", "Kalam", serif'; g.fillText("दादी की मुहर", 0, 22);
  g.restore();

  g.fillStyle = "#5b4670"; g.font = '600 26px "Mukta", sans-serif'; g.textAlign = "left";
  g.fillText("Thoda Sa: Dadi's Winter Kitchen Quest", 120, H - 130);
  g.fillText("Curated sample, scripted by the team", 120, H - 96);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("canvas export failed"))), "image/png"));
}
