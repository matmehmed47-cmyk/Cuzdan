// Açılış: telefonun kendi açılış ekranı (simge) yeterli. Kod yüklenene kadar duran düz yeşil perde, uygulama hazır olunca yumuşakça kalkar.

export function acilisGoster() {
  const perde = document.getElementById('acilis');
  if (!perde) return;
  perde.classList.add('bitti');
  const sil = setTimeout(() => perde.remove(), 250);
  sil.unref?.();
}
