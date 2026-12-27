/** Zeichnet die Tischplatte. belegung: [{ platz, korken }], korken ist null bei freiem Platz, korken.bild null ohne Foto. */
export function tischZeichnen(flaeche, masse, belegung) {
  const ctx = flaeche.getContext('2d');
  const kante = flaeche.width;
  const m = (kante * 0.98) / masse.tisch;
  const radius = (masse.korken / 2) * m;
  ctx.fillStyle = '#fff'; // JPEG kennt keine Transparenz
  ctx.fillRect(0, 0, kante, kante);
  ctx.imageSmoothingQuality = 'high';
  kreis(ctx, kante / 2, kante / 2, (masse.tisch / 2) * m);
  ctx.fillStyle = '#3a2a1f';
  ctx.fill();
  for (const { platz, korken } of belegung) {
    const x = kante / 2 + platz.x * m;
    const y = kante / 2 + platz.y * m;
    kreis(ctx, x, y, radius);
    if (!korken) {
      ctx.strokeStyle = 'rgba(255,255,255,.28)';
      ctx.lineWidth = Math.max(1, kante / 1000);
      ctx.stroke();
    } else if (!korken.bild) {
      ctx.fillStyle = '#999';
      ctx.fill();
    } else {
      ctx.save();
      ctx.clip();
      ctx.drawImage(korken.bild, x - radius, y - radius, 2 * radius, 2 * radius);
      ctx.restore();
    }
  }
}

function kreis(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
}
