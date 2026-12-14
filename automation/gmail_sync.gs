const SUPABASE_URL = 'https://bwztfzjysblxigrdggau.supabase.co';
const SUPABASE_SERVICE_KEY = 'ISI_SERVICE_ROLE_KEY_SUPABASE';
const TARGET_USER_ID = 'ISI_USER_UID_SUPABASE';

function syncMutasiToSupabase() {
  const query = '(subject:(transaksi OR pembayaran OR berhasil OR transfer OR mutasi OR QRIS OR "top up" OR "dana masuk")) -label:TabunganKu-Synced newer_than:1d';
  const threads = GmailApp.search(query, 0, 15);
  if (threads.length === 0) return;

  let label = GmailApp.getUserLabelByName('TabunganKu-Synced');
  if (!label) label = GmailApp.createLabel('TabunganKu-Synced');

  threads.forEach(thread => {
    const messages = thread.getMessages();

    messages.forEach(msg => {
      const msgId = msg.getId();
      const subject = msg.getSubject() || '';
      const body = msg.getPlainBody() || '';
      const fullText = `${subject}\n${body}`;

      if (/otp|kode verifikasi|promo|diskon|gagal|dibatalkan|kadaluarsa/i.test(fullText)) {
        return;
      }

      const amount = extractAmount(fullText);
      if (!amount || amount <= 0) return;

      const parsed = classifyTransaction(fullText, subject);
      const msgDate = msg.getDate();

      const payload = {
        user_id: TARGET_USER_ID,
        type: parsed.type,
        amount: amount,
        date: Utilities.formatDate(msgDate, 'Asia/Jakarta', 'yyyy-MM-dd'),
        cat: parsed.cat,
        note: parsed.note.substring(0, 120),
        source_msg_id: msgId,
        ts: msgDate.getTime()
      };

      sendToSupabase(payload);
    });

    thread.addLabel(label);
  });
}

function extractAmount(text) {
  const match = text.match(/(?:Rp|IDR)\.?\s*([\d.,]+)/i);
  if (!match) return 0;

  let cleaned = match[1]
    .replace(/[.,]00\b/, '')
    .replace(/[^\d]/g, '');

  return parseInt(cleaned, 10) || 0;
}

function classifyTransaction(fullText, subject) {
  const lower = fullText.toLowerCase();

  let source = 'Mutasi';
  if (/bri|brimo/i.test(lower)) source = 'BRImo';
  else if (/jago/i.test(lower)) source = 'Bank Jago';
  else if (/gopay|gojek/i.test(lower)) source = 'GoPay';
  else if (/shopeepay|shopee/i.test(lower)) source = 'ShopeePay';
  else if (/dana/i.test(lower)) source = 'DANA';
  else if (/bca/i.test(lower)) source = 'BCA';
  else if (/mandiri|livin/i.test(lower)) source = 'Mandiri';

  const merchantMatch = fullText.match(/(?:Merchant|Penerima|Kepada|Tujuan|Ke)\s*[:\-]\s*([^\n\r]+)/i);
  const detail = merchantMatch ? merchantMatch[1].trim() : subject.trim();
  const note = `[${source}] ${detail}`;

  const isIncoming = /(dana masuk|uang masuk|transfer masuk|berhasil diterima|pembayaran diterima|cashback|bunga|dividen|imbal hasil)/i.test(lower);

  if (isIncoming) {
    let catIn = 'Lainnya';
    if (/gaji|payroll/i.test(lower)) catIn = 'Gaji';
    else if (/bonus|cashback/i.test(lower)) catIn = 'Bonus';
    else if (/bunga|dividen|imbal hasil|profit|kupon/i.test(lower)) catIn = 'Hasil Investasi';
    else if (/hadiah/i.test(lower)) catIn = 'Hadiah';

    return { type: 'in', cat: catIn, note };
  }

  let catOut = 'Lainnya';
  if (/bibit|pluang|stockbit|indodax|reksadana|emas|investasi|saham/i.test(lower)) {
    catOut = 'Alokasi Investasi';
  } else if (/spotify|netflix|youtube|bioskop|xxi|cgv|steam|game|playstation|vidio/i.test(lower)) {
    catOut = 'Hiburan';
  } else if (/udemy|coursera|gramedia|buku|spp|ukt|kampus|kursus/i.test(lower)) {
    catOut = 'Pendidikan';
  } else if (/qris|alfamart|indomaret|gofood|shopeefood|grab|gojek|tokopedia|shopee|pln|listrik|pulsa|paket data|kuota|air|pdam|warung|kopi|makan/i.test(lower)) {
    catOut = 'Kebutuhan';
  }

  return { type: 'out', cat: catOut, note };
}

function sendToSupabase(data) {
  const url = `${SUPABASE_URL}/rest/v1/pending_tx?on_conflict=user_id,source_msg_id`;
  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'apikey': SUPABASE_SERVICE_KEY,
      'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
      'Prefer': 'resolution=ignore-duplicates'
    },
    payload: JSON.stringify(data),
    muteHttpExceptions: true
  };

  const res = UrlFetchApp.fetch(url, options);
  const code = res.getResponseCode();
  if (code >= 400) {
    Logger.log(`Gagal kirim (${code}): ${res.getContentText()}`);
  }
}
