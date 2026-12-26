// Quadratische Bühne mit Kreis: entweder Live-Kamera oder ein verschiebbares Foto aus einer Datei.
const KREIS_ANTEIL = 0.84; // muss zu --kreis in app.css passen
const FOTO_KANTE = 800;

export class Aufnahme {
  #video;
  #flaeche;
  #zoom;
  #strom = null;
  #startNr = 0;
  #bild = null;
  #mitte = { x: 0, y: 0 };

  constructor({ video, flaeche, zoom }) {
    this.#video = video;
    this.#flaeche = flaeche;
    this.#zoom = zoom;
    this.#bedienung();
  }

  get ausDatei() {
    return this.#bild !== null;
  }

  async kameraStarten() {
    this.kameraStoppen();
    this.#bild = null;
    const nr = ++this.#startNr;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Der Browser gibt die Kamera nur über HTTPS frei.');
    }
    let strom;
    try {
      strom = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
    } catch (fehler) {
      throw new Error(
        fehler.name === 'NotAllowedError'
          ? 'Kamerazugriff verweigert. Bitte in den Browser-Einstellungen erlauben oder ein Foto wählen.'
          : 'Keine Kamera verfügbar. Du kannst stattdessen ein Foto wählen.',
      );
    }
    // Zwischenzeitlich wurde gestoppt oder neu gestartet: diesen Strom sofort freigeben.
    if (nr !== this.#startNr) {
      strom.getTracks().forEach((spur) => spur.stop());
      return;
    }
    this.#strom = strom;
    this.#video.srcObject = strom;
    await this.#video.play().catch(() => {});
  }

  kameraStoppen() {
    this.#startNr++;
    this.#strom?.getTracks().forEach((spur) => spur.stop());
    this.#strom = null;
    this.#video.srcObject = null;
  }

  async dateiLaden(datei) {
    let bild;
    try {
      bild = await createImageBitmap(datei);
    } catch {
      throw new Error('Dieses Bildformat kann der Browser nicht lesen. Bitte JPEG oder PNG verwenden.');
    }
    this.kameraStoppen();
    this.#bild = bild;
    this.#mitte = { x: bild.width / 2, y: bild.height / 2 };
    this.#zoom.value = 1;
    this.#zeichnen();
  }

  /** Quadratischer Ausschnitt um den Kreis als Canvas, oder null, solange kein Bild da ist. */
  ausschneiden() {
    const quelle = this.#bild ?? this.#video;
    const breite = this.#bild?.width ?? this.#video.videoWidth;
    const hoehe = this.#bild?.height ?? this.#video.videoHeight;
    if (!breite) return null;

    const mitte = this.#bild ? this.#mitte : { x: breite / 2, y: hoehe / 2 };
    const seite = this.#sichtfeld(breite, hoehe) * KREIS_ANTEIL;
    const ziel = document.createElement('canvas');
    ziel.width = ziel.height = FOTO_KANTE;
    const ctx = ziel.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    // JPEG kennt keine Transparenz, deshalb weißer Grund.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, FOTO_KANTE, FOTO_KANTE);
    const m = FOTO_KANTE / seite;
    ctx.drawImage(quelle, FOTO_KANTE / 2 - mitte.x * m, FOTO_KANTE / 2 - mitte.y * m, breite * m, hoehe * m);
    return ziel;
  }

  /** Kantenlänge des sichtbaren Quadrats in Bildpixeln. */
  #sichtfeld(breite, hoehe) {
    return Math.min(breite, hoehe) / (this.#bild ? Number(this.#zoom.value) : 1);
  }

  #zeichnen() {
    const { width: b, height: h } = this.#bild;
    this.#mitte.x = Math.min(b, Math.max(0, this.#mitte.x));
    this.#mitte.y = Math.min(h, Math.max(0, this.#mitte.y));
    const ctx = this.#flaeche.getContext('2d');
    const kante = this.#flaeche.width;
    const m = kante / this.#sichtfeld(b, h);
    ctx.clearRect(0, 0, kante, kante);
    ctx.drawImage(this.#bild, kante / 2 - this.#mitte.x * m, kante / 2 - this.#mitte.y * m, b * m, h * m);
  }

  #bedienung() {
    const flaeche = this.#flaeche;
    this.#zoom.addEventListener('input', () => this.#bild && this.#zeichnen());
    flaeche.addEventListener('pointerdown', (e) => flaeche.setPointerCapture(e.pointerId));
    flaeche.addEventListener('pointermove', (e) => {
      if (!this.#bild || !flaeche.hasPointerCapture(e.pointerId)) return;
      const m = this.#sichtfeld(this.#bild.width, this.#bild.height) / flaeche.clientWidth;
      this.#mitte.x -= e.movementX * m;
      this.#mitte.y -= e.movementY * m;
      this.#zeichnen();
    });
    flaeche.addEventListener(
      'wheel',
      (e) => {
        if (!this.#bild) return;
        e.preventDefault();
        this.#zoom.value = Number(this.#zoom.value) * Math.exp(-e.deltaY / 500);
        this.#zeichnen();
      },
      { passive: false },
    );
  }
}
