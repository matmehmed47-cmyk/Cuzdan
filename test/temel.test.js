import test from 'node:test';
import assert from 'node:assert/strict';
import { hareketToplami, kalanPara, paraCoz, paraYaz, yaklasikAralik } from '../para.js';
import { bugunTR, donemBul, ilkAyar, maasGunuDegistir, maasKaydir } from '../donem.js';
import { veriGecerliMi, yedekCoz } from '../depo.js';
import {
  atlamaGeriAl,
  ayAtla,
  ayrilanTutar,
  baslangicAyi,
  donemKalemleri,
  faturaGuncelle,
  faturaOde,
  faturaSil,
  ileriKalemler,
  odemeGeriAl,
} from '../fatura.js';
import {
  bekleyenTaksitler,
  donemTaksitleri,
  gelecekAylar,
  taksitBitisi,
  taksitDurumu,
  taksitOde,
  taksitOdemeGeriAl,
} from '../taksit.js';
import {
  VARSAYILAN_KATEGORILER,
  geriAldimEkle,
  gelirEkle,
  gelirListesi,
  gelirOzet,
  harcamaEkle,
  harcamaGuncelle,
  harcamaListesi,
  hareketSil,
  kategoriAdDegistir,
  kategoriEkle,
  kategoriSil,
  kategoriToplamlari,
  kaynakEkle,
  ortakListesi,
  ortakOzet,
  siraliKategoriler,
  siraliKaynaklar,
} from '../harcama.js';

test('para: Türkçe yazımları doğru çözer', () => {
  const ornekler = [
    ['1.250,50', 125050], ['25.000', 2500000], ['25000', 2500000], ['0,1', 10],
    ['0,10', 10], ['1250.5', 125050], ['1.250', 125000], ['25.000 TL', 2500000],
    ['₺ 100', 10000], ['0', 0], ['1.234.567,89', 123456789],
  ];
  for (const [metin, beklenen] of ornekler) assert.equal(paraCoz(metin), beklenen, metin);
});

test('para: yanlış girişi kabul etmez', () => {
  for (const metin of ['', 'abc', '-5', '1,234', '12.34.56', '1,2,3', '1..2', '99999999999999'])
    assert.equal(paraCoz(metin), null, metin);
});

test('para: yazma ve geri çözme aynı tutarı verir', () => {
  for (const kurus of [0, 1, 10, 99, 100, 125050, 2500000, 123456789]) {
    assert.equal(paraCoz(paraYaz(kurus)), kurus);
  }
  assert.equal(paraYaz(125050), '1.250,50 TL');
  assert.equal(paraYaz(-500), '-5,00 TL');
});

test('dönem: maaş gününden maaş gününe sayar', () => {
  const ayar = ilkAyar(15);
  assert.deepEqual(donemBul(ayar, '2026-10-31'), { baslangic: '2026-10-15', sonraki: '2026-11-15', bitis: '2026-11-14' });
  assert.equal(donemBul(ayar, '2026-11-15').baslangic, '2026-11-15');
  assert.equal(donemBul(ayar, '2026-11-14').baslangic, '2026-10-15');
});

test('dönem: yıl geçişi', () => {
  assert.deepEqual(donemBul(ilkAyar(15), '2027-01-03'), { baslangic: '2026-12-15', sonraki: '2027-01-15', bitis: '2027-01-14' });
});

test('dönem: kısa aylarda son gün sayılır', () => {
  const ayar = ilkAyar(31);
  assert.equal(donemBul(ayar, '2026-11-30').baslangic, '2026-11-30');
  assert.equal(donemBul(ayar, '2027-02-27').sonraki, '2027-02-28');
  assert.equal(donemBul(ayar, '2028-02-29').baslangic, '2028-02-29');
});

test('maaş günü değişimi başlamış dönemi bozmaz', () => {
  const eski = ilkAyar(15);
  const bugun = '2026-10-20';
  const baslangic = donemBul(eski, bugun).baslangic;

  const gec = maasGunuDegistir(eski, 28, bugun);
  assert.deepEqual(donemBul(gec, bugun), { baslangic, sonraki: '2026-10-28', bitis: '2026-10-27' });

  const erken = maasGunuDegistir(eski, 10, bugun);
  assert.deepEqual(donemBul(erken, bugun), { baslangic, sonraki: '2026-11-10', bitis: '2026-11-09' });

  const gecmis = donemBul(gec, '2026-09-20');
  assert.equal(gecmis.baslangic, '2026-09-15');
  assert.equal(gecmis.sonraki, '2026-10-15');
});

test('aynı gün iki kez değişimde son seçim geçerli olur', () => {
  const bugun = '2026-10-20';
  const ayar = maasGunuDegistir(maasGunuDegistir(ilkAyar(15), 28, bugun), 5, bugun);
  assert.equal(ayar.kurallar.length, 2);
  assert.equal(donemBul(ayar, bugun).sonraki, '2026-11-05');
});

test('sıradaki maaş kayınca sadece o dönem değişir', () => {
  const bugun = '2026-10-31';
  const ayar = maasKaydir(ilkAyar(15), bugun, '2026-11-13');
  assert.equal(donemBul(ayar, bugun).sonraki, '2026-11-13');
  assert.deepEqual(donemBul(ayar, '2026-11-20'), { baslangic: '2026-11-13', sonraki: '2026-12-15', bitis: '2026-12-14' });
});

test('kaydırılan maaş normal güne geri alınabilir', () => {
  const bugun = '2026-10-31';
  const kaymis = maasKaydir(ilkAyar(15), bugun, '2026-11-18');
  const geri = maasKaydir(kaymis, bugun, '2026-11-15');
  assert.deepEqual(geri.kaydirma, {});
  assert.equal(donemBul(geri, bugun).sonraki, '2026-11-15');
});

test('maaş bugün yatarsa yeni dönem bugün başlar; uygun olmayan tarih reddedilir', () => {
  const bugun = '2026-11-13';
  const ayar = maasKaydir(ilkAyar(15), bugun, bugun);
  assert.equal(donemBul(ayar, bugun).baslangic, bugun);
  assert.equal(maasKaydir(ilkAyar(15), bugun, '2026-11-12'), null);
  assert.equal(maasKaydir(ilkAyar(15), bugun, '2026-12-15'), null);
});

test('Türkiye tarihi kullanılır', () => {
  assert.equal(bugunTR(new Date('2026-10-30T21:30:00Z')), '2026-10-31');
  assert.equal(bugunTR(new Date('2026-10-30T20:59:00Z')), '2026-10-30');
});

test('yedek doğrulama', () => {
  const dogru = { surum: 1, ad: 'Ev', ayar: ilkAyar(15), donemler: { '2026-10-15': { para: 100 } } };
  assert.equal(veriGecerliMi(dogru), true);
  assert.deepEqual(yedekCoz(JSON.stringify(dogru)), dogru);
  assert.equal(yedekCoz('bozuk'), null);
  assert.equal(yedekCoz('null'), null);
  assert.equal(veriGecerliMi({ ...dogru, ad: '' }), false);
  assert.equal(veriGecerliMi({ ...dogru, donemler: { '2026-10-15': { para: 1.5 } } }), false);
  assert.equal(veriGecerliMi({ ...dogru, ayar: { kurallar: [{ gecerli: '0000-01-01', gun: 32 }], kaydirma: {} } }), false);
});

test('kalan para gelir ve harcamayı hesaba katar', () => {
  const donem = { para: 100000, hareketler: [{ tur: 'harcama', kurus: 30000 }, { tur: 'gelir', kurus: 5000 }] };
  assert.equal(kalanPara(donem), 75000);
  assert.equal(hareketToplami(donem, 'harcama'), 30000);
  assert.equal(kalanPara({ para: 100 }), 100);
  assert.deepEqual(yaklasikAralik(420000), [400000, 450000]);
});

const faturaVerisi = (faturalar) => ({
  surum: 1,
  ad: 'Ev',
  ayar: ilkAyar(15),
  faturalar,
  donemler: { '2026-10-15': { para: 1000000, hareketler: [] } },
});
const kira = { id: 'a', ad: 'Kira', tur: 'sabit', gun: 1, kurus: 500000, ilkAy: '2026-11' };
const elektrik = { id: 'b', ad: 'Elektrik', tur: 'degisken', gun: 20, ilkAy: '2026-10' };
const BUGUN = '2026-10-31';
const donem = donemBul(ilkAyar(15), BUGUN);

test('fatura: bekleyen tutar ayrılır, ödeyince paradan düşer, ayrılan sıfırlanır', () => {
  const veri = faturaVerisi([kira]);
  const [kalem] = donemKalemleri(veri, donem, BUGUN);
  assert.equal(kalem.vade, '2026-11-01');
  assert.equal(kalem.durum, 'bekliyor');
  assert.equal(ayrilanTutar([kalem]), 500000);

  const odendi = faturaOde(veri, donem.baslangic, kalem, kalem.kurus, BUGUN);
  assert.equal(kalanPara(odendi.donemler[donem.baslangic]), 500000);
  const sonra = donemKalemleri(odendi, donem, BUGUN);
  assert.equal(sonra[0].durum, 'odendi');
  assert.equal(ayrilanTutar(sonra), 0);

  assert.equal(faturaOde(odendi, donem.baslangic, kalem, kalem.kurus, BUGUN), odendi);
  const geri = odemeGeriAl(odendi, donem.baslangic, kalem);
  assert.equal(kalanPara(geri.donemler[donem.baslangic]), 1000000);
  assert.equal(donemKalemleri(geri, donem, BUGUN)[0].durum, 'bekliyor');
});

test('fatura: sonraki dönemin ödemesi erken ödenir, sonraki dönemde beklemez', () => {
  const su = { ...kira, gun: 20, ilkAy: '2026-11' };
  const veri = faturaVerisi([su]);
  assert.equal(donemKalemleri(veri, donem, BUGUN).length, 0);

  const kalem = ileriKalemler(veri, donem, BUGUN).find((k) => k.durum === 'bekliyor');
  assert.equal(kalem.vade, '2026-11-20');
  const odendi = faturaOde(veri, donem.baslangic, kalem, kalem.kurus, BUGUN);
  assert.equal(kalanPara(odendi.donemler[donem.baslangic]), 500000);

  const ileri = ileriKalemler(odendi, donem, BUGUN);
  assert.equal(ileri[0].vade, '2026-12-20');
  assert.ok(ileri.find((k) => k.ay === '2026-11').geriAlinabilir);
  const sonraki = donemBul(ilkAyar(15), '2026-11-16');
  assert.equal(donemKalemleri(odendi, sonraki, '2026-11-16')[0].durum, 'odendi');
});

test('verki: bugünkü, geciken ve haftalık ödemeler uygulamanın hesabıyla gelir', async () => {
  const { verkiCevabi } = await import('../verki.js');
  const veri = faturaVerisi([
    { id: 'a', ad: 'Kira', tur: 'sabit', gun: 31, kurus: 500000, ilkAy: '2026-10' },
    { id: 'b', ad: 'Su', tur: 'sabit', gun: 29, kurus: 30000, ilkAy: '2026-10' },
    { id: 'c', ad: 'Telefon', tur: 'sabit', gun: 3, kurus: 60000, ilkAy: '2026-11' },
    { id: 'd', ad: 'Gaz', tur: 'degisken', gun: 31, ilkAy: '2026-10' },
  ]);
  const bugun = verkiCevabi('bugun', veri, BUGUN);
  assert.equal(bugun.ozet, 'Bugün 2 ödemen var. Toplam 5.000,00 TL (tutarı belli olmayan hariç). Ayrıca 1 geciken ödemen var.');
  assert.deepEqual(bugun.satirlar.map((s) => s.ad), ['Kira', 'Gaz', 'Su']);
  assert.equal(verkiCevabi('geciken', veri, BUGUN).ozet, '1 geciken ödemen var. Toplam 300,00 TL.');
  assert.equal(verkiCevabi('hafta', veri, BUGUN).satirlar.at(-1).ad, 'Telefon');
  assert.equal(verkiCevabi('serbest', veri, BUGUN).ozet, 'Serbest paran 4.100,00 TL.');
  assert.equal(verkiCevabi('gunluk', veri, BUGUN).ozet, 'Maaşa 15 gün var. Günde en fazla 273,33 TL harcayabilirsin.');
  assert.match(verkiCevabi('kategori', veri, BUGUN).ozet, /henüz harcama girmedin/);
});

test('fatura: değişken tutar belli değilse ayrılan değişmez, gerçek tutar kaydedilir', () => {
  const veri = faturaVerisi([elektrik]);
  const [kalem] = donemKalemleri(veri, donem, BUGUN);
  assert.equal(kalem.kurus, null);
  assert.equal(kalem.durum, 'gecikti');
  assert.equal(ayrilanTutar([kalem]), 0);
  const odendi = faturaOde(veri, donem.baslangic, kalem, 75000, BUGUN);
  assert.equal(donemKalemleri(odendi, donem, BUGUN)[0].kurus, 75000);
});

test('fatura: ödenmeyen sonraki döneme geçer, ödenen bir daha çıkmaz', () => {
  const veri = faturaVerisi([kira]);
  const yeniBugun = '2026-11-20';
  const yeniDonem = donemBul(ilkAyar(15), yeniBugun);
  veri.donemler[yeniDonem.baslangic] = { para: 0, hareketler: [] };

  const kalemler = donemKalemleri(veri, yeniDonem, yeniBugun);
  assert.deepEqual(kalemler.map((k) => [k.ay, k.durum]), [['2026-11', 'gecikti'], ['2026-12', 'bekliyor']]);

  const odendi = faturaOde(veri, donem.baslangic, kalemler[0], 500000, yeniBugun);
  assert.deepEqual(donemKalemleri(odendi, yeniDonem, yeniBugun).map((k) => k.ay), ['2026-12']);
});

test('fatura: "bu ay yok" ayrılanı azaltır, geri alınabilir', () => {
  const veri = faturaVerisi([kira]);
  const atlandi = ayAtla(veri, 'a', '2026-11');
  const kalemler = donemKalemleri(atlandi, donem, BUGUN);
  assert.equal(kalemler[0].durum, 'atlandi');
  assert.equal(ayrilanTutar(kalemler), 0);
  assert.equal(donemKalemleri(atlamaGeriAl(atlandi, 'a', '2026-11'), donem, BUGUN)[0].durum, 'bekliyor');
});

test('fatura: düzenleme önceki ödemeyi değiştirmez, gün değişince aynı ay tekrar çıkmaz', () => {
  const veri = faturaVerisi([kira]);
  const [kalem] = donemKalemleri(veri, donem, BUGUN);
  const odendi = faturaOde(veri, donem.baslangic, kalem, kalem.kurus, BUGUN);
  const degisti = faturaGuncelle(odendi, 'a', { kurus: 600000, gun: 5 });
  const kalemler = donemKalemleri(degisti, donem, BUGUN);
  assert.equal(kalemler.length, 1);
  assert.equal(kalemler[0].durum, 'odendi');
  assert.equal(kalemler[0].kurus, 500000);
});

test('fatura: silinince ödenmiş kayıt dönemde kalır', () => {
  const veri = faturaVerisi([kira]);
  const [kalem] = donemKalemleri(veri, donem, BUGUN);
  const silindi = faturaSil(faturaOde(veri, donem.baslangic, kalem, kalem.kurus, BUGUN), 'a');
  assert.deepEqual(donemKalemleri(silindi, donem, BUGUN), []);
  assert.equal(hareketToplami(silindi.donemler[donem.baslangic], 'fatura'), 500000);
  assert.equal(veriGecerliMi(silindi), true);
});

test('fatura: kısa ayda son gün, ilk ödeme ayı seçimi', () => {
  const subat = donemBul(ilkAyar(15), '2027-02-20');
  const veri = faturaVerisi([{ ...kira, gun: 31, ilkAy: '2027-02' }]);
  assert.equal(donemKalemleri(veri, subat, '2027-02-20')[0].vade, '2027-02-28');

  assert.deepEqual(baslangicAyi(20, BUGUN, donem.baslangic), { ilkAy: '2026-11', gecmisAy: '2026-10', gecmisTarih: '2026-10-20' });
  assert.equal(baslangicAyi(31, BUGUN, donem.baslangic).ilkAy, '2026-10');
  assert.equal(baslangicAyi(5, BUGUN, donem.baslangic).gecmisAy, null);
});

const harcamaVerisi = () => ({
  surum: 1,
  ad: 'Ev',
  ayar: ilkAyar(15),
  donemler: { '2026-10-15': { para: 100000, hareketler: [] } },
});
const BAS = '2026-10-15';

test('harcama: ekleme, düzeltme ve silme parayı doğru değiştirir', () => {
  let veri = harcamaEkle(harcamaVerisi(), BAS, { kurus: 10000, kategori: 'Market', not: '2 kilo elma', tarih: '2026-10-20' });
  veri = harcamaEkle(veri, BAS, { kurus: 5000, tarih: '2026-10-25' });
  assert.equal(kalanPara(veri.donemler[BAS]), 85000);

  const liste = harcamaListesi(veri.donemler[BAS]);
  assert.deepEqual(liste.map((h) => h.kurus), [5000, 10000]);

  veri = harcamaGuncelle(veri, BAS, liste[1].sira, { kurus: 20000, kategori: 'Ev', not: undefined, tarih: '2026-10-21' });
  assert.equal(kalanPara(veri.donemler[BAS]), 75000);
  assert.equal(veri.donemler[BAS].hareketler[0].tur, 'harcama');
  assert.equal(veri.donemler[BAS].hareketler[0].kategori, 'Ev');

  veri = hareketSil(veri, BAS, 0);
  assert.equal(kalanPara(veri.donemler[BAS]), 95000);
  assert.equal(veriGecerliMi(JSON.parse(JSON.stringify(veri))), true);
});

test('harcama: kategori toplamları büyükten küçüğe, kategorisiz Diğer sayılır', () => {
  let veri = harcamaEkle(harcamaVerisi(), BAS, { kurus: 100, kategori: 'Market', tarih: BAS });
  veri = harcamaEkle(veri, BAS, { kurus: 200, kategori: 'Market', tarih: BAS });
  veri = harcamaEkle(veri, BAS, { kurus: 500, tarih: BAS });
  assert.deepEqual(kategoriToplamlari(veri.donemler[BAS]), [{ ad: 'Diğer', kurus: 500 }, { ad: 'Market', kurus: 300 }]);
});

test('kategori: sık kullanılan öne geçer, aynı ad çoğalmaz', () => {
  let veri = harcamaEkle(harcamaVerisi(), BAS, { kurus: 100, kategori: 'Giyim', tarih: BAS });
  assert.equal(siraliKategoriler(veri)[0], 'Giyim');
  assert.equal(siraliKategoriler(veri)[1], VARSAYILAN_KATEGORILER[0]);

  const ayni = kategoriEkle(veri, 'MARKET');
  assert.equal(ayni.ad, 'Market');
  assert.equal(ayni.veri, veri);
  assert.equal(kategoriEkle(veri, 'diğer').ad, undefined);

  const yeni = kategoriEkle(veri, 'Kırtasiye');
  assert.equal(yeni.veri.kategoriler.at(-1), 'Kırtasiye');
  assert.equal(VARSAYILAN_KATEGORILER.includes('Kırtasiye'), false);
});

test('kategori: ad değişince eski kayıtlar da değişir, silince kayıt kalır', () => {
  const veri = harcamaEkle(harcamaVerisi(), BAS, { kurus: 100, kategori: 'Market', tarih: BAS });

  const degisti = kategoriAdDegistir(veri, 'Market', 'Bakkal');
  assert.equal(degisti.donemler[BAS].hareketler[0].kategori, 'Bakkal');
  assert.equal(degisti.kategoriler.includes('Market'), false);

  const birlesti = kategoriAdDegistir(veri, 'Market', 'ev');
  assert.equal(birlesti.donemler[BAS].hareketler[0].kategori, 'Ev');
  assert.equal(birlesti.kategoriler.filter((k) => k === 'Ev').length, 1);

  const silindi = kategoriSil(veri, 'Market');
  assert.equal(silindi.kategoriler.includes('Market'), false);
  assert.equal(silindi.donemler[BAS].hareketler[0].kategori, 'Market');
});

test('ortak ev: tutar ana paradan düşer, kişi başı ve geri alınan doğru hesaplanır', () => {
  let veri = harcamaEkle(harcamaVerisi(), BAS, { kurus: 12000, not: 'Çamaşır suyu', ortak: true, tarih: BAS });
  veri = harcamaEkle(veri, BAS, { kurus: 30000, not: 'Deterjan', ortak: true, tarih: '2026-10-20' });
  veri = harcamaEkle(veri, BAS, { kurus: 5000, not: 'Elma', tarih: BAS });
  const kayit = veri.donemler[BAS];

  assert.equal(kalanPara(kayit), 53000);
  assert.deepEqual(ortakListesi(kayit).map((h) => h.not), ['Deterjan', 'Çamaşır suyu']);
  assert.deepEqual(ortakOzet(kayit, 3), { harcanan: 42000, geriAlinan: 0, kalan: 42000, kisiBasi: 14000 });
  assert.equal(ortakOzet(kayit, undefined).kisiBasi, null);

  const geri = geriAldimEkle(veri, BAS, { kurus: 14000, tarih: '2026-10-25' });
  assert.equal(kalanPara(geri.donemler[BAS]), 67000);
  assert.equal(ortakOzet(geri.donemler[BAS]).kalan, 28000);
  assert.equal(veriGecerliMi(JSON.parse(JSON.stringify(geri))), true);
});

test('gelir: kaynak sıklığa göre dizilir, geri alınan ek gelir sayılmaz', () => {
  let veri = gelirEkle(harcamaVerisi(), BAS, { kurus: 200000, kaynak: 'Hediye', tarih: BAS });
  veri = geriAldimEkle(veri, BAS, { kurus: 5000, tarih: BAS });
  const kayit = veri.donemler[BAS];
  assert.equal(kalanPara(kayit), 305000);
  assert.equal(gelirListesi(kayit).length, 1);
  assert.deepEqual(gelirOzet(kayit), { baslangic: 100000, ekGelir: 200000, toplam: 300000 });
  assert.equal(siraliKaynaklar(veri)[0], 'Hediye');
  assert.equal(kaynakEkle(veri, 'hediye').ad, 'Hediye');
  assert.equal(kaynakEkle(veri, 'Kermes').veri.kaynaklar.at(-1), 'Kermes');
  assert.equal(veriGecerliMi({ ...veri, kaynaklar: [''] }), false);
});

const tablet = { id: 't', ad: 'Tablet', tur: 'sabit', toplam: 2500000, sayi: 5, gun: 1, ilkAy: '2026-11' };
const taksitVerisi = (taksit = tablet) => ({ surum: 1, ad: 'Ev', ayar: ilkAyar(15), taksitler: [taksit], donemler: { '2026-10-15': { para: 3000000, hareketler: [] } } });

test('taksit: 25.000 TL 5 taksit, ödedikçe kalan azalır, ayrılan bu ayın tutarıdır', () => {
  let veri = taksitVerisi();
  const [kalem] = donemTaksitleri(veri, donem, BUGUN);
  assert.equal(kalem.kurus, 500000);
  assert.equal(ayrilanTutar([kalem]), 500000);
  assert.equal(taksitBitisi(veri, tablet, BUGUN), '2027-03');

  veri = taksitOde(veri, donem.baslangic, kalem, 500000, BUGUN);
  const durum = taksitDurumu(veri, tablet);
  assert.deepEqual([durum.odenen, durum.kalan, durum.odenenAdet], [500000, 2000000, 1]);
  assert.equal(kalanPara(veri.donemler[donem.baslangic]), 2500000);
  assert.deepEqual(donemTaksitleri(veri, donem, BUGUN), []);
  assert.equal(bekleyenTaksitler(veri, tablet, '2026-12-31', BUGUN)[0].ay, '2026-12');

  assert.equal(taksitDurumu(taksitOdemeGeriAl(veri, donem.baslangic, 't', '2026-11'), tablet).kalan, 2500000);
});

test('taksit: az ödenirse kalan yeniden bölünür, kuruş kaybolmaz, son taksitte biter', () => {
  let veri = taksitVerisi({ ...tablet, toplam: 100000, sayi: 3 });
  const t = veri.taksitler[0];
  assert.equal(donemTaksitleri(veri, donem, BUGUN)[0].kurus, 33334);
  assert.equal(bekleyenTaksitler(veri, t, '2027-12-31', BUGUN).reduce((s, k) => s + k.kurus, 0), 100000);

  const [kalem] = donemTaksitleri(veri, donem, BUGUN);
  veri = taksitOde(veri, donem.baslangic, kalem, 20000, BUGUN);
  const sonraki = bekleyenTaksitler(veri, t, '2027-12-31', BUGUN);
  assert.deepEqual(sonraki.map((k) => k.kurus), [40000, 40000]);
  assert.equal(taksitBitisi(veri, t, BUGUN), '2027-01');
});

test('taksit: ödenmeyen devreder ve gecikti olur; değişken taksitin tutarı sorulur', () => {
  const yeniBugun = '2026-12-20';
  const yeniDonem = donemBul(ilkAyar(15), yeniBugun);
  const kalemler = donemTaksitleri(taksitVerisi(), yeniDonem, yeniBugun);
  assert.deepEqual(kalemler.map((k) => [k.ay, k.durum]), [['2026-11', 'gecikti'], ['2026-12', 'gecikti'], ['2027-01', 'bekliyor']]);

  const degisken = { ...tablet, tur: 'degisken', sayi: undefined };
  const veri = taksitVerisi(degisken);
  assert.equal(donemTaksitleri(veri, donem, BUGUN)[0].kurus, null);
  assert.equal(taksitBitisi(veri, degisken, BUGUN), null);
  assert.equal(veriGecerliMi(JSON.parse(JSON.stringify(veri))), true);
});

test('taksit: önceki ödeme sayılır, gelecek aylar toplanır, bozuk kayıt reddedilir', () => {
  const eski = { ...tablet, onceki: 1000000 };
  const veri = taksitVerisi(eski);
  const durum = taksitDurumu(veri, eski);
  assert.deepEqual([durum.odenenAdet, durum.kalan], [2, 1500000]);
  assert.equal(taksitBitisi(veri, eski, BUGUN), '2027-01');
  assert.deepEqual(gelecekAylar(veri, BUGUN).map((a) => a.kurus), [0, 500000, 500000, 500000, 0, 0]);

  assert.equal(veriGecerliMi({ ...veri, taksitler: [{ ...tablet, sayi: undefined }] }), false);
  assert.equal(veriGecerliMi({ ...veri, taksitler: [{ ...tablet, onceki: 2500000 }] }), false);
});

test('ortak ev: yedek doğrulaması bozuk kişi sayısını reddeder', () => {
  const veri = harcamaVerisi();
  assert.equal(veriGecerliMi({ ...veri, ortakKisi: 3 }), true);
  assert.equal(veriGecerliMi({ ...veri, ortakKisi: 1 }), false);
  assert.equal(veriGecerliMi({ ...veri, ortakKisi: '3' }), false);
});

test('harcama: yedek doğrulaması uzun not ve bozuk kategoriyi reddeder', () => {
  const eski = harcamaVerisi();
  const hareket = (ek) => ({ ...eski, donemler: { [BAS]: { para: 0, hareketler: [{ tur: 'harcama', kurus: 1, tarih: BAS, ...ek }] } } });
  assert.equal(veriGecerliMi(hareket({ kategori: 'Market', not: 'elma' })), true);
  assert.equal(veriGecerliMi(hareket({ not: 'x'.repeat(81) })), false);
  assert.equal(veriGecerliMi(hareket({ kategori: 5 })), false);
  assert.equal(veriGecerliMi({ ...eski, kategoriler: ['Market', ''] }), false);
});

test('fatura: yedek doğrulaması bozuk faturayı reddeder, eski yedeği kabul eder', () => {
  const eski = { surum: 1, ad: 'Ev', ayar: ilkAyar(15), donemler: {} };
  assert.equal(veriGecerliMi(eski), true);
  assert.equal(veriGecerliMi({ ...eski, faturalar: [kira, elektrik] }), true);
  assert.equal(veriGecerliMi({ ...eski, faturalar: [{ ...kira, kurus: undefined }] }), false);
  assert.equal(veriGecerliMi({ ...eski, faturalar: [{ ...kira, ilkAy: '2020-13' }] }), false);
  assert.equal(veriGecerliMi({ ...eski, faturalar: [{ ...kira, gun: 32 }] }), false);
});

test('birikim miktarı: gram ondalıklı, adet tam, Türkçe yazım', async () => {
  const { miktarCoz, miktarYaz, bugunkuDeger } = await import('../birikim.js');
  assert.equal(miktarCoz('2,5', 'gram'), 2500);
  assert.equal(miktarCoz('0,125', 'gram'), 125);
  assert.equal(miktarCoz('1.250', 'dolar'), 1250000);
  assert.equal(miktarCoz('1,5', 'ceyrek'), null);
  assert.equal(miktarCoz('2', 'ceyrek'), 2000);
  assert.equal(miktarCoz('0', 'gram'), null);
  assert.equal(miktarCoz('abc', 'gram'), null);
  assert.equal(miktarYaz(2500, 'gram'), '2,5 gram');
  assert.equal(miktarYaz(1250000, 'dolar'), '1.250 dolar');
  assert.equal(bugunkuDeger(2500, 6000), 1500000);
});

test('ay ay özet üstüne ekleyerek gider, önceki yıl da sayılır', async () => {
  const { aylikOzet } = await import('../birikim.js');
  const birikimler = [
    { id: '1', tur: 'gram', islem: 'alis', miktar: 3000, tarih: '2026-12-05' },
    { id: '2', tur: 'gram', islem: 'alis', miktar: 2000, tarih: '2027-01-05' },
    { id: '3', tur: 'gram', islem: 'satis', miktar: 1000, tarih: '2027-02-05' },
    { id: '4', tur: 'dolar', islem: 'alis', miktar: 9000, tarih: '2027-02-06' },
  ];
  const ozet = aylikOzet({ birikimler }, 'gram', '2027');
  assert.deepEqual(ozet.aylar.map((a) => a.toplam), [5000, 4000]);
  assert.equal(ozet.alinan, 2000);
  assert.equal(ozet.satilan, 1000);
});

test('satış parayı artırır, birikim alışı azaltır', () => {
  const donem = { para: 1000, hareketler: [{ tur: 'birikim', kurus: 300 }, { tur: 'satis', kurus: 100 }] };
  assert.equal(kalanPara(donem), 800);
});

test('fiyat çözümü bozuk ve sıfır değerleri almaz, hafta sonu kapalıdır', async () => {
  const { fiyatCoz, tcmbCoz, piyasaDurumu } = await import('../piyasa.js');
  assert.equal(fiyatCoz({ USD: { Buying: 1, Selling: 2 } }), null);
  assert.equal(fiyatCoz('bozuk'), null);
  const sonuc = fiyatCoz({ Update_Date: '2026-10-30 10:52:01', USD: { Buying: 0, Selling: 2 }, GRA: { Buying: 5, Selling: 6, Change: 'x' } });
  assert.deepEqual(sonuc, { tarih: '2026-10-30', saat: '10:52', fiyatlar: { GRA: { alis: 5, satis: 6, degisim: null } } });
  assert.equal(tcmbCoz({ tarih: 'dün' }), null);
  assert.equal(piyasaDurumu(null, 0, '2026-10-30'), 'yok');
  const kayit = { tarih: '2026-10-30', alindi: 0 };
  assert.equal(piyasaDurumu(kayit, 60000, '2026-10-30'), 'guncel');
  assert.equal(piyasaDurumu(kayit, 3600000, '2026-10-30'), 'eski');
  assert.equal(piyasaDurumu(kayit, 60000, '2026-10-31'), 'kapali');
});

test('birikimli yedek geçerlidir, bozuk birikim reddedilir', () => {
  const temel = { surum: 1, ad: 'Ev', ayar: ilkAyar(15), donemler: { '2026-10-15': { para: 1, hareketler: [{ tur: 'birikim', kurus: 5, tarih: '2026-10-16', birikimId: 'b1', ad: 'Gram altın' }] } } };
  const kayit = { id: 'b1', tur: 'gram', islem: 'alis', miktar: 1000, tarih: '2026-10-16', kurus: 5, paradan: true };
  assert.equal(veriGecerliMi({ ...temel, birikimler: [kayit] }), true);
  assert.equal(veriGecerliMi({ ...temel, birikimler: [{ ...kayit, tur: 'gumus' }] }), false);
  assert.equal(veriGecerliMi({ ...temel, birikimler: [{ ...kayit, miktar: 0 }] }), false);
});

const hesapTuslari = async (metin) => {
  const { tusla, yeniDurum } = await import('../hesap.js');
  return [...metin].reduce(tusla, yeniDurum());
};

test('hesap makinesi: öğretmen örnekleri', async () => {
  const { hesapla, sonucYaz, ifadeYaz, SIFIRA_BOLME } = await import('../hesap.js');
  const sonuc = async (tuslar) => sonucYaz(hesapla((await hesapTuslari(tuslar)).parcalar).deger);
  const ornekler = [
    ['0,1+0,2', '0,3'], ['2+3×4', '14'], ['10-2-3', '5'], ['20÷2×5', '50'],
    ['1000+10%', '1.100'], ['1000-10%', '900'], ['200×10%', '20'], ['50%', '0,5'], ['200+10%+10%', '242'],
    ['2+3×10%', '2,3'], ['1÷3', '0,33333333'], ['2÷3', '0,66666667'], ['3×45', '135'], ['0,1×0,2', '0,02'],
    ['1,10+2,20', '3,3'], ['5-8', '-3'], ['1000000×1000000', '1.000.000.000.000'], ['0÷5', '0'], ['12,5×4', '50'],
  ];
  for (const [tuslar, beklenen] of ornekler) assert.equal(await sonuc(tuslar), beklenen, tuslar);
  assert.equal(hesapla((await hesapTuslari('5÷0')).parcalar).hata, SIFIRA_BOLME);
  assert.equal(hesapla((await hesapTuslari('5÷0,0')).parcalar).hata, SIFIRA_BOLME);
  assert.equal(await sonuc('1÷3=×3'), '1');
  const { sayidanParca, tusla } = await import('../hesap.js');
  const eksi = ['+', '⌫', '⌫', '⌫'].reduce(tusla, sayidanParca('-1.234,5'));
  assert.equal(hesapla(eksi.parcalar), null);
  assert.equal(await sonuc('2+3=×2'), '10');
  assert.equal(ifadeYaz((await hesapTuslari('1234,5+10%')).parcalar), '1.234,5 + %10');
});

test('hesap makinesi: tuş davranışı', async () => {
  const { hesapla, sonucYaz } = await import('../hesap.js');
  const sonuc = async (tuslar) => sonucYaz(hesapla((await hesapTuslari(tuslar)).parcalar).deger);
  assert.equal(await sonuc('12⌫'), '1');
  assert.equal(await sonuc('5+×3'), '15');
  assert.equal(await sonuc('5+'), '5');
  assert.equal(await sonuc('007'), '7');
  assert.equal(await sonuc('1,2,3'), '1,23');
  assert.equal(await sonuc(',5+,5'), '1');
  assert.equal(await sonuc('5%⌫'), '5');
  assert.equal(await sonuc('9=4'), '4');
  assert.equal(await sonuc('9C4'), '4');
  assert.equal(await sonuc('12%%'), '0,12');
  assert.equal(await sonuc('×5'), '5');
  assert.equal((await hesapTuslari('12=⌫')).parcalar.length, 0);
  assert.equal(hesapla((await hesapTuslari('')).parcalar), null);
  assert.equal(hesapla((await hesapTuslari('+')).parcalar), null);
  assert.equal(await sonuc('1234567890123456789'), '123.456.789.012.345');
});

test('hesap makinesi: kuruş yuvarlama ve sınırlar', async () => {
  const { hesapla, kurusaCevir } = await import('../hesap.js');
  const kurus = async (tuslar) => kurusaCevir(hesapla((await hesapTuslari(tuslar)).parcalar).deger);
  assert.equal(await kurus('3×45'), 13500);
  assert.equal(await kurus('10÷3'), 333);
  assert.equal(await kurus('1,005+0'), 101);
  assert.equal(await kurus('5-8'), null);
  assert.equal(await kurus('0'), null);
  assert.equal(await kurus('999999999×999999999'), null);
});

test('hesap makinesi: 1000 rastgele işlem kesin sonuçla aynı', async () => {
  const { hesapla, sonucYaz } = await import('../hesap.js');
  let tohum = 47;
  const sayi = (ust) => {
    tohum = (tohum * 1103515245 + 12345) % 2147483648;
    return tohum % ust;
  };
  for (let i = 0; i < 1000; i += 1) {
    const [a, b, c, d] = [sayi(99999) + 1, sayi(99999) + 1, sayi(99999) + 1, sayi(9999) + 1];
    const kuruslu = sayi(100);
    const tuslar = `${a}+${b}×${c}-${d}+0,${String(kuruslu).padStart(2, '0')}`;
    const yuzluk = (BigInt(a) + BigInt(b) * BigInt(c) - BigInt(d)) * 100n + BigInt(kuruslu);
    const sonuc = hesapla((await hesapTuslari(tuslar)).parcalar).deger;
    assert.equal(sonuc.pay * 100n, yuzluk * sonuc.payda, tuslar);
    assert.match(sonucYaz(sonuc), /^-?[\d.]+(,\d+)?$/);
  }
});

const ornekVeri = (ek = {}) => ({
  surum: 1,
  ad: 'Ev',
  ayar: ilkAyar(15),
  faturalar: [{ id: 'f1', ad: 'Elektrik', tur: 'sabit', gun: 20, ilkAy: '2026-11', kurus: 85000 }],
  donemler: { '2026-11-15': { para: 500000 } },
  ...ek,
});
const ornekDonem = { baslangic: '2026-11-15', bitis: '2026-12-14', sonraki: '2026-12-15' };

test('hatırlatma: tek ve net metin, önceden ve son gün', async () => {
  const { bildirimPlani, gelenler } = await import('../bildirim.js');
  const veri = ornekVeri();
  const plan = bildirimPlani(veri, ornekDonem, veri.donemler['2026-11-15'], '2026-11-16', { gunOnce: 1, saat: '09:00', maas: false, gunSonu: false, gunSonuSaat: '21:00' }).filter((k) => k.anahtar.includes('2026-11'));
  assert.deepEqual(plan.map((k) => k.anahtar).slice(0, 2), ['ozet:2026-11-19', 'ozet:2026-11-20']);
  assert.equal(plan[0].metin, 'Yarın son gün: 850,00 TL. Ödenince kalan: 4.150,00 TL.');
  assert.equal(plan[1].metin, 'Bugün son gün: 850,00 TL. Ödenince kalan: 4.150,00 TL.');
  assert.equal(plan[0].zaman, Date.parse('2026-11-19T09:00:00+03:00'));
  const saatten = Date.parse('2026-11-19T08:59:00+03:00');
  assert.equal(gelenler(plan, saatten, []).length, 0);
  assert.equal(gelenler(plan, saatten + 60000, []).length, 1);
  assert.equal(gelenler(plan, saatten + 60000, ['ozet:2026-11-19']).length, 0);
});

test('hatırlatma: ödenince durur, geciken ödeyene kadar her sabah yazar', async () => {
  const { bildirimPlani } = await import('../bildirim.js');
  const ayar = { gunOnce: 3, saat: '09:00', maas: false, gunSonu: false, gunSonuSaat: '21:00' };
  const veri = ornekVeri();
  const kayit = veri.donemler['2026-11-15'];
  const yaklasan = bildirimPlani(veri, ornekDonem, kayit, '2026-11-16', ayar).find((k) => k.anahtar === 'ozet:2026-11-17');
  assert.equal(yaklasan.metin, '3 gün kaldı: 850,00 TL. Ödenince kalan: 4.150,00 TL.');
  const geciken = bildirimPlani(veri, ornekDonem, kayit, '2026-11-25', ayar);
  assert.deepEqual(geciken.slice(0, 2).map((k) => k.anahtar), ['ozet:2026-11-25', 'ozet:2026-11-26']);
  assert.match(geciken[0].metin, /^Gecikti/);

  const odenmis = ornekVeri();
  odenmis.donemler['2026-11-15'].hareketler = [{ tur: 'fatura', faturaId: 'f1', ay: '2026-11', ad: 'Elektrik', kurus: 85000, tarih: '2026-11-18' }];
  assert.deepEqual(bildirimPlani(odenmis, ornekDonem, odenmis.donemler['2026-11-15'], '2026-11-19', ayar).filter((k) => k.anahtar.startsWith('ozet:2026-11')), []);
});

test('hatırlatma: aynı günün ödemeleri tek bildirimde toplanır, çanı kapalı olan girmez', async () => {
  const { bildirimPlani } = await import('../bildirim.js');
  const ayar = { gunOnce: 3, saat: '09:00', maas: false, gunSonu: false, gunSonuSaat: '21:00' };
  const veri = ornekVeri({
    faturalar: [
      { id: 'f1', ad: 'Kira', tur: 'sabit', gun: 20, ilkAy: '2026-11', kurus: 500000 },
      { id: 'f2', ad: 'Su', tur: 'sabit', gun: 20, ilkAy: '2026-11', kurus: 30000 },
      { id: 'f3', ad: 'Doğal gaz', tur: 'degisken', gun: 18, ilkAy: '2026-11' },
      { id: 'f4', ad: 'Telefon', tur: 'sabit', gun: 23, ilkAy: '2026-11', kurus: 60000 },
    ],
    taksitler: [{ id: 't1', ad: 'Tablet', tur: 'sabit', toplam: 2000000, sayi: 4, gun: 20, ilkAy: '2026-11', bildirimKapali: true }],
  });
  const plan = bildirimPlani(veri, ornekDonem, veri.donemler['2026-11-15'], '2026-11-16', ayar);
  const ozet = plan.find((k) => k.anahtar === 'ozet:2026-11-20');
  assert.equal(ozet.baslik, 'Bugünkü ödemeler');
  assert.equal(ozet.metin, 'Gecikti: Doğal gaz. Bugün: Kira 5.000,00 TL, Su 300,00 TL. 3 gün kaldı: Telefon 600,00 TL. Toplam: 5.900,00 TL.');
  assert.equal(plan.filter((k) => k.anahtar === 'ozet:2026-11-20').length, 1);
  const aksam = plan.find((k) => k.anahtar === 'aksam:2026-11-20');
  assert.equal(aksam.zaman, Date.parse('2026-11-20T20:00:00+03:00'));
  assert.equal(aksam.metin, 'Bugün son gün, henüz ödenmedi: Kira 5.000,00 TL, Su 300,00 TL. Toplam: 5.300,00 TL.');
  assert.equal(plan.some((k) => k.anahtar === 'aksam:2026-11-21'), false);
});

test('hatırlatma: tutarı belli olmayan fatura, maaş, gün sonu, para sınırı', async () => {
  const { bildirimPlani } = await import('../bildirim.js');
  const ayar = { gunOnce: 0, saat: '09:00', maas: true, gunSonu: true, gunSonuSaat: '21:00', altSinir: 1000000 };
  const veri = ornekVeri({ faturalar: [{ id: 'f1', ad: 'Su', tur: 'degisken', gun: 20, ilkAy: '2026-11' }] });
  const kayit = veri.donemler['2026-11-15'];
  const plan = bildirimPlani(veri, ornekDonem, kayit, '2026-11-15', ayar);
  const bul = (bas) => plan.find((k) => k.anahtar.startsWith(bas));
  assert.equal(plan.find((k) => k.anahtar === 'ozet:2026-11-20').metin, 'Bugün son gün. Tutarı henüz belli değil.');
  assert.ok(bul('maas:2026-11-15'));
  assert.ok(bul('maas:2026-12-15'));
  assert.equal(plan.filter((k) => k.anahtar.startsWith('gunsonu')).length, 3);
  assert.equal(bul('para:').metin, 'Serbest paran 10.000,00 TL altına indi: 5.000,00 TL.');
  kayit.hareketler = [{ tur: 'harcama', kurus: 100, tarih: '2026-11-15' }];
  const sonra = bildirimPlani(veri, ornekDonem, kayit, '2026-11-15', ayar);
  assert.equal(sonra.filter((k) => k.anahtar.startsWith('gunsonu')).length, 2);
});

test('hatırlatma ayarı yedekte doğrulanır', () => {
  const temel = { surum: 1, ad: 'Ev', ayar: ilkAyar(15), donemler: {} };
  const ayar = { gunOnce: 3, saat: '09:00', maas: true, gunSonu: false, gunSonuSaat: '21:00' };
  assert.equal(veriGecerliMi({ ...temel, bildirim: ayar }), true);
  assert.equal(veriGecerliMi({ ...temel, bildirim: { ...ayar, saat: '25:00' } }), false);
  assert.equal(veriGecerliMi({ ...temel, bildirim: { ...ayar, gunOnce: 9 } }), false);
});

test('uygulama kapalıyken: vakti gelen bir kez gösterilir, eski atlanır', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const dolap = new Map();
  const gosterilen = [];
  const dinleyiciler = {};
  const simdi = Date.now();
  const cache = {
    match: async (ad) => (dolap.has(ad) ? { json: async () => dolap.get(ad) } : undefined),
    put: async (ad, cevap) => dolap.set(ad, await cevap.json()),
  };
  dolap.set('bildirim-plan', [
    { anahtar: 'a', zaman: simdi - 1000, baslik: 'Elektrik', metin: 'Yarın' },
    { anahtar: 'b', zaman: simdi + 100000, baslik: 'Kira', metin: 'Sonra' },
    { anahtar: 'c', zaman: simdi - 9 * 86400000, baslik: 'Eski', metin: 'Eski' },
  ]);
  const self = {
    addEventListener: (ad, fn) => { dinleyiciler[ad] = fn; },
    registration: { showNotification: async (baslik) => gosterilen.push(baslik) },
    location: { origin: 'https://ornek.test' },
  };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), { self, caches: { open: async () => cache }, Response, URL, Date, JSON });
  const calistir = async () => {
    let bekle;
    dinleyiciler.periodicsync({ tag: 'cuzdan-hatirlat', waitUntil: (p) => { bekle = p; } });
    await bekle;
  };
  await calistir();
  await calistir();
  assert.deepEqual(gosterilen, ['Elektrik']);
});

test('takvim: ayın başı, ödeme, maaş ve işlem doğru güne düşer', async () => {
  const { ilkSutun, takvimAyi } = await import('../takvim.js');
  assert.equal(ilkSutun('2026-11'), 6);
  assert.equal(ilkSutun('2026-12'), 1);
  const veri = ornekVeri();
  veri.donemler['2026-11-15'].hareketler = [{ tur: 'harcama', kurus: 100, tarih: '2026-11-16' }];
  const gunler = takvimAyi(veri, '2026-11', '2026-11-16');
  assert.equal(gunler.length, 30);
  assert.equal(gunler[19].odemeler[0].ad, 'Elektrik');
  assert.equal(gunler[14].maas, true);
  assert.equal(gunler[15].hareketler.length, 1);
  assert.equal(takvimAyi(veri, '2027-02', '2026-11-16').length, 28);
});

test('sesli giriş: tutar, kategori ve not ayrılır', async () => {
  const { konusmaCoz } = await import('../ses.js');
  const adlar = ['Market', 'Meyve sebze', 'Ulaşım'];
  assert.deepEqual(konusmaCoz('market 250 lira', adlar), { kurus: 25000, kategori: 'Market', not: '' });
  assert.deepEqual(konusmaCoz('Markete iki yüz elli lira', adlar), { kurus: 25000, kategori: 'Market', not: '' });
  assert.deepEqual(konusmaCoz('meyve sebze 100 lira 2 kilo elma', adlar), { kurus: 10000, kategori: 'Meyve sebze', not: '2 kilo elma' });
  assert.deepEqual(konusmaCoz('bin beş yüz tl kırtasiye', adlar), { kurus: 150000, kategori: null, not: 'kırtasiye' });
  assert.equal(konusmaCoz('yüz yirmi beş lira elli kuruş', adlar).kurus, 12550);
  assert.equal(konusmaCoz('12 lira 50 kuruş', adlar).kurus, 1250);
  assert.equal(konusmaCoz('1.250 tl', adlar).kurus, 125000);
  assert.equal(konusmaCoz('bir şey aldım', adlar).kurus, 100);
  assert.equal(konusmaCoz('markete gittim', adlar).kurus, null);
  assert.equal(konusmaCoz('', adlar).kurus, null);
});

test('kart: bugünkü alışverişin ödeme tarihi', async () => {
  const { kartOdemeTarihi } = await import('../fatura.js');
  assert.equal(kartOdemeTarihi(5, 15, '2026-11-03'), '2026-11-15');
  assert.equal(kartOdemeTarihi(5, 15, '2026-11-06'), '2026-12-15');
  assert.equal(kartOdemeTarihi(25, 5, '2026-11-20'), '2026-12-05');
  assert.equal(kartOdemeTarihi(25, 5, '2026-12-26'), '2027-02-05');
});

test('abonelik üç ayda bir sorulur, köşedeki para serbest parayı azaltır', async () => {
  const { bildirimPlani } = await import('../bildirim.js');
  const ayar = { gunOnce: 0, saat: '09:00', maas: false, gunSonu: false, gunSonuSaat: '21:00' };
  const veri = ornekVeri({ faturalar: [{ id: 'a', ad: 'Dizi', tur: 'sabit', gun: 20, ilkAy: '2026-08', kurus: 10000, cesit: 'abonelik' }] });
  veri.donemler['2026-11-15'].hareketler = ['2026-08', '2026-09', '2026-10', '2026-11'].map((ay) => ({ tur: 'fatura', faturaId: 'a', ay, ad: 'Dizi', kurus: 10000, tarih: '2026-11-15' }));
  const kayit = veri.donemler['2026-11-15'];
  assert.deepEqual(bildirimPlani(veri, ornekDonem, kayit, '2026-11-16', ayar).filter((k) => k.anahtar.startsWith('abonelik')).map((k) => k.anahtar), ['abonelik:a:2026-11']);
  assert.deepEqual(bildirimPlani(veri, ornekDonem, kayit, '2026-12-16', ayar).filter((k) => k.anahtar.startsWith('abonelik')), []);
  const kose = bildirimPlani({ ...veri, kose: 495000 }, ornekDonem, kayit, '2026-11-16', { ...ayar, altSinir: 1000 });
  assert.ok(kose.some((k) => k.anahtar.startsWith('para:')));
});

test('hedef, köşe ve kart alanı yedekte doğrulanır', () => {
  const temel = { surum: 1, ad: 'Ev', ayar: ilkAyar(15), donemler: {} };
  assert.equal(veriGecerliMi({ ...temel, hedef: 500, kose: 100 }), true);
  assert.equal(veriGecerliMi({ ...temel, hedef: -1 }), false);
  assert.equal(veriGecerliMi({ ...temel, kose: 'çok' }), false);
  const fatura = { id: 'f', ad: 'Kart', tur: 'degisken', gun: 5, ilkAy: '2026-11', cesit: 'kart', kesim: 25 };
  assert.equal(veriGecerliMi({ ...temel, faturalar: [fatura] }), true);
  assert.equal(veriGecerliMi({ ...temel, faturalar: [{ ...fatura, kesim: 40 }] }), false);
  assert.equal(veriGecerliMi({ ...temel, faturalar: [{ ...fatura, cesit: 'x' }] }), false);
});

test('internetsiz çalışma: her uygulama dosyası önbellek listesinde', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const kok = new URL('../', import.meta.url);
  for (const ad of readdirSync(kok).filter((d) => d.endsWith('.js') && d !== 'sw.js')) {
    assert.ok(sw.includes(`'./${ad}'`), ad);
  }
  for (const ad of readdirSync(new URL('../ses/', import.meta.url))) assert.ok(sw.includes(`'./ses/${ad}'`), ad);
});

test('alacak-verecek: kalan, kısmi ödeme, para hareketi ve silme', async () => {
  const { defterDurumu, defterEkle, defterOde, defterOdemeSil, defterOzet, defterSil } = await import('../defter.js');
  const bas = '2026-11-15';
  let veri = { donemler: { [bas]: { para: 100000 } } };
  veri = defterEkle(veri, { id: 'a', kisi: 'Ali', yon: 'alacak', kurus: 30000, tarih: '2026-11-16' }, bas);
  assert.equal(kalanPara(veri.donemler[bas]), 70000);
  veri = defterEkle(veri, { id: 'b', kisi: 'Abim', yon: 'borc', kurus: 50000, tarih: '2026-11-16' }, bas);
  assert.equal(kalanPara(veri.donemler[bas]), 120000);
  veri = defterEkle(veri, { id: 'c', kisi: 'Eski', yon: 'borc', kurus: 1000, tarih: '2026-11-16' });
  assert.equal(kalanPara(veri.donemler[bas]), 120000);
  assert.deepEqual(defterOzet(veri), { borc: 51000, alacak: 30000 });

  assert.equal(defterOde(veri, 'a', { id: 'o', kurus: 99999, tarih: '2026-11-17' }, bas), null);
  veri = defterOde(veri, 'a', { id: 'o1', kurus: 10000, tarih: '2026-11-17' }, bas);
  assert.equal(kalanPara(veri.donemler[bas]), 130000);
  veri = defterOde(veri, 'b', { id: 'o2', kurus: 20000, tarih: '2026-11-17' }, bas);
  assert.equal(kalanPara(veri.donemler[bas]), 110000);
  assert.equal(defterDurumu(veri.defter[1]).kalan, 30000);

  veri = defterOdemeSil(veri, 'b', 'o2');
  assert.equal(kalanPara(veri.donemler[bas]), 130000);
  veri = defterSil(veri, 'a');
  assert.equal(kalanPara(veri.donemler[bas]), 150000);
  assert.equal(veri.defter.length, 2);
});

test('masraf planı: aylık tutar, serbest paradan ayrılma', async () => {
  const { kenardaPara, planAyir, planDurumu, planEkle, planKapat } = await import('../plan.js');
  let veri = planEkle({ kose: 1000 }, { id: 'p', ad: 'Okul', hedef: 3000000, ay: '2027-04' });
  assert.deepEqual(planDurumu(veri.planlar[0], '2026-11-20'), { kalan: 3000000, kalanAy: 6, aylik: 500000 });
  veri = planAyir(veri, 'p', 500000);
  assert.equal(kenardaPara(veri), 501000);
  assert.deepEqual(planDurumu(veri.planlar[0], '2026-11-20'), { kalan: 2500000, kalanAy: 6, aylik: 416667 });
  assert.equal(planDurumu(veri.planlar[0], '2027-09-01').kalanAy, 1);
  assert.equal(kenardaPara(planKapat(veri, 'p')), 1000);
});

test('kira uyarısı bir ay önce, oranla ya da oransız', async () => {
  const { bildirimPlani, yeniKira } = await import('../bildirim.js');
  assert.equal(yeniKira(3000000, 3149), 3944700);
  const ayar = { gunOnce: 0, saat: '09:00', maas: false, gunSonu: false, gunSonuSaat: '21:00' };
  const fatura = { id: 'k', ad: 'Kira', tur: 'sabit', gun: 5, ilkAy: '2026-11', kurus: 3000000, cesit: 'kira', yenileme: 12, oran: 3149 };
  const veri = ornekVeri({ faturalar: [fatura] });
  const kayit = veri.donemler['2026-11-15'];
  const bul = (v, g) => bildirimPlani(v, ornekDonem, kayit, g, ayar).find((k) => k.anahtar.startsWith('kira:'));
  assert.equal(bul(veri, '2026-11-20').metin, 'Aralık ayında kira yaklaşık 39.447,00 TL olabilir.');
  assert.equal(bul(veri, '2026-10-20'), undefined);
  const oransiz = ornekVeri({ faturalar: [{ ...fatura, oran: undefined }] });
  assert.match(bul(oransiz, '2026-11-20').metin, /yenileniyor/);
  assert.equal(bul(ornekVeri({ faturalar: [{ ...fatura, yenileme: 1 }] }), '2026-12-20').anahtar, 'kira:k:2026');
});

test('yeni kayıt türleri yedekte doğrulanır', () => {
  const temel = { surum: 1, ad: 'Ev', ayar: ilkAyar(15), donemler: {} };
  const defter = { id: 'd', kisi: 'Ali', yon: 'borc', kurus: 100, tarih: '2026-11-01' };
  const plan = { id: 'p', ad: 'Okul', hedef: 100, ayrilan: 0, ay: '2027-09' };
  assert.equal(veriGecerliMi({ ...temel, defter: [defter], planlar: [plan] }), true);
  assert.equal(veriGecerliMi({ ...temel, defter: [{ ...defter, yon: 'x' }] }), false);
  assert.equal(veriGecerliMi({ ...temel, planlar: [{ ...plan, ay: 'eylül' }] }), false);
  assert.equal(veriGecerliMi({ ...temel, faturalar: [{ id: 'f', ad: 'Kira', tur: 'sabit', gun: 5, ilkAy: '2026-11', kurus: 1, cesit: 'kira', yenileme: 13 }] }), false);
  assert.equal(veriGecerliMi({ ...temel, donemler: { '2026-11-15': { para: 1, hareketler: [{ tur: 'tahsil', kurus: 5, tarih: '2026-11-16', defterId: 'd', ad: 'Ali' }] } } }), true);
});

test('hareketler: sıra, gruplar, giren ve çıkan', async () => {
  const { gunlereAyir, hareketListesi, hareketToplamlari } = await import('../hareket.js');
  const kayit = { para: 1000, hareketler: [
    { tur: 'harcama', kurus: 100, tarih: '2026-11-16' },
    { tur: 'gelir', kurus: 500, tarih: '2026-11-18' },
    { tur: 'fatura', kurus: 200, tarih: '2026-11-17', ad: 'Su' },
    { tur: 'harcama', kurus: 50, tarih: '2026-11-18' },
    { tur: 'satis', kurus: 70, tarih: '2026-11-15', ad: 'Altın' },
    { tur: 'tahsil', kurus: 30, tarih: '2026-11-15', ad: 'Ali' },
    { tur: 'defter', kurus: 40, tarih: '2026-11-15', ad: 'Abim' },
  ] };
  assert.deepEqual(hareketListesi(kayit).map((h) => h.kurus), [50, 500, 200, 100, 40, 30, 70]);
  assert.equal(hareketListesi(kayit)[0].sira, 3);
  assert.deepEqual(hareketListesi(kayit, 'odeme').map((h) => h.kurus), [200]);
  assert.deepEqual(hareketListesi(kayit, 'borc').map((h) => h.kurus), [40, 30]);
  assert.deepEqual(hareketToplamlari(kayit), { giren: 600, cikan: 390 });
  assert.equal(kalanPara(kayit), 1000 + 600 - 390);
  assert.deepEqual(gunlereAyir(hareketListesi(kayit)).map(([g, l]) => [g, l.length]), [['2026-11-18', 2], ['2026-11-17', 1], ['2026-11-16', 1], ['2026-11-15', 3]]);
  assert.deepEqual(hareketListesi({ para: 1 }), []);
});

test('tutarı boş fatura geçen ayın tutarıyla ayrılır', () => {
  const veri = ornekVeri({
    faturalar: [{ id: 'e', ad: 'Elektrik', tur: 'degisken', gun: 20, ilkAy: '2026-10' }],
    donemler: { '2026-11-15': { para: 500000, hareketler: [{ tur: 'fatura', faturaId: 'e', ay: '2026-10', ad: 'Elektrik', kurus: 85000, tarih: '2026-10-20' }] } },
  });
  const kalem = donemKalemleri(veri, ornekDonem, '2026-11-16').find((k) => k.ay === '2026-11');
  assert.equal(kalem.kurus, 85000);
  assert.equal(kalem.tahmin, true);
  assert.equal(ayrilanTutar([kalem]), 85000);

  const ilk = ornekVeri({ faturalar: [{ id: 'e', ad: 'Elektrik', tur: 'degisken', gun: 20, ilkAy: '2026-11' }] });
  assert.equal(donemKalemleri(ilk, ornekDonem, '2026-11-16')[0].kurus, null);
  const sabit = ornekVeri();
  assert.equal(donemKalemleri(sabit, ornekDonem, '2026-11-16')[0].tahmin, false);
});

test('görünüm ve titreşim alanları doğrulanır', () => {
  const temel = { surum: 1, ad: 'Ev', ayar: ilkAyar(15), donemler: {} };
  assert.equal(veriGecerliMi({ ...temel, renk: 'gece', mod: 'koyu', titresim: false }), true);
  assert.equal(veriGecerliMi({ ...temel, renk: 'mor' }), false);
  assert.equal(veriGecerliMi({ ...temel, mod: 'gri' }), false);
  assert.equal(veriGecerliMi({ ...temel, titresim: 'evet' }), false);
});

test('çevirici: alış ve satış doğru yönde, gidiş-dönüş başlangıcı geçmez', async () => {
  const { cevir, gerekli } = await import('../cevirici.js');
  const fiyat = (kod) => ({ USD: { alis: 49.9256, satis: 49.9589 }, EUR: { alis: 55.715, satis: 55.8121 }, GRA: { alis: 6222.08, satis: 6222.9 }, CEYREKALTIN: { alis: 10042.08, satis: 10274.06 } }[kod] ?? null);
  const yakin = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ${b}`);
  yakin(cevir(100, 'USD', 'TL', fiyat), 4992.56);
  yakin(gerekli(100, 'USD', 'TL', fiyat), 4995.89);
  yakin(cevir(5000, 'TL', 'USD', fiyat), 100.08);
  yakin(gerekli(5000, 'TL', 'USD', fiyat), 100.15);
  yakin(cevir(100, 'USD', 'EUR', fiyat), 89.45);
  yakin(cevir(1, 'CEYREKALTIN', 'USD', fiyat), 201.01);
  assert.ok(Math.abs(cevir(5000, 'TL', 'GRA', fiyat) - 0.8035) < 0.0001);
  assert.ok(cevir(cevir(100, 'USD', 'TL', fiyat), 'TL', 'USD', fiyat) < 100);
  assert.equal(cevir(100, 'USD', 'YARIMALTIN', fiyat), null);
  assert.equal(gerekli(100, 'TAMALTIN', 'TL', fiyat), null);
});

test('güncellik fiyatın değişmesine bakar, saat ilerlese de durgun fiyat güncel sayılmaz', async () => {
  const { fiyatDegistiMi, piyasaDurumu } = await import('../piyasa.js');
  const a = { fiyatlar: { USD: { alis: 1, satis: 2 } } };
  assert.equal(fiyatDegistiMi(null, a), true);
  assert.equal(fiyatDegistiMi(a, { fiyatlar: { USD: { alis: 1, satis: 2 } } }), false);
  assert.equal(fiyatDegistiMi(a, { fiyatlar: { USD: { alis: 1, satis: 3 } } }), true);
  const saat = 3600000;
  assert.equal(piyasaDurumu({ tarih: '2026-10-30', alindi: 2 * saat, degisti: 1.5 * saat }, 2 * saat + 1000, '2026-10-30'), 'guncel');
  assert.equal(piyasaDurumu({ tarih: '2026-10-30', alindi: 3 * saat, degisti: saat }, 3 * saat + 1000, '2026-10-30'), 'eski');
});

test('verki: yazılan cümleden hazır soru bulunur', async () => {
  const { soruAnla } = await import('../verki.js');
  assert.equal(soruAnla('Bugün ödemem gereken fatura var mı?'), 'bugun');
  assert.equal(soruAnla('geciken borcum var mı'), 'geciken');
  assert.equal(soruAnla('Günde ne kadar harcayabilirim'), 'gunluk');
  assert.equal(soruAnla('SERBEST PARAM KAÇ'), 'serbest');
  assert.equal(soruAnla('Bu hafta ne var'), 'hafta');
  assert.equal(soruAnla('en çok nereye harcadım'), 'kategori');
  assert.equal(soruAnla('merhaba'), null);
});

test('kisaSoruMu: kısa soru yerelde, harcama bildirimi ve tavsiye yapay zekâya', async () => {
  const { kisaSoruMu } = await import('../verki.js');
  assert.equal(kisaSoruMu('Serbest param ne kadar?'), true);
  assert.equal(kisaSoruMu('50 TL market harcaması yaptım'), false);
  assert.equal(kisaSoruMu('bugün ne yapayım'), false);
  assert.equal(kisaSoruMu('bana Hocam de, param ne kadar'), false);
  assert.equal(kisaSoruMu('geçen ay marketten sonra kalan param ile ödemelerimi nasıl dengeleyebilirim'), false);
});

test('surum.js numarası sw.js önbellek sürümüyle aynı', async () => {
  const { readFileSync } = await import('node:fs');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const surum = readFileSync(new URL('../surum.js', import.meta.url), 'utf8');
  assert.equal(sw.match(/cuzdan-(\d+)/)[1], surum.match(/SURUM = (\d+)/)[1]);
});
