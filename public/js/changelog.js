/** Liest die Versionen aus CHANGELOG.md: "## 1.2.3 – 2026-12-27", darunter Punkte mit "- ". */
export function changelogLesen(text) {
  const versionen = [];
  for (const zeile of text.split(/\r?\n/)) {
    const kopf = zeile.match(/^## (\S+) – (\d{4})-(\d{2})-(\d{2})$/);
    if (kopf) versionen.push({ version: kopf[1], datum: `${kopf[4]}.${kopf[3]}.${kopf[2]}`, punkte: [] });
    else if (zeile.startsWith('- ')) versionen.at(-1)?.punkte.push(zeile.slice(2));
  }
  return versionen;
}
