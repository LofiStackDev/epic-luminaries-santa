/**
 * Talk to Santa – Google Apps Script backend (for the GitHub Pages version of the site).
 *
 * One web app does two jobs:
 *   action "wishlist" -> adds a row to the "Wishlist" tab of this Google Sheet
 *   action "santa"    -> asks Claude for Santa's reply (needs ANTHROPIC_API_KEY in Script properties)
 *
 * Setup (about five minutes):
 *   1. Create a Google Sheet in the account that should own the signups. Keep it private.
 *   2. Extensions -> Apps Script. Replace the code with this file and save.
 *   3. Optional: Project Settings -> Script properties:
 *        WISHLIST_SECRET    the same value as the WISHLIST_SECRET environment variable in Vercel
 *        ANTHROPIC_API_KEY  only if this script should also answer for Santa (static hosting)
 *   4. Deploy -> New deployment -> Web app. Execute as: Me. Who has access: Anyone. Approve the permissions.
 *   5. Copy the web app URL (ends in /exec):
 *        Vercel: set it as WISHLIST_WEBHOOK_URL and redeploy.
 *        Static hosting: paste it into public/config.js as `endpoint`.
 *   After any edit to this file: Deploy -> Manage deployments -> edit -> New version, or the old code keeps running.
 */

const MODEL = 'claude-opus-5-5'; // 'claude-haiku-5-5' is far cheaper per call
const MAX_TURNS = 40;
const MAX_CHARS = 400;
const MAX_CALLS_PER_MINUTE = 120; // across all visitors, protects the API bill

const SYSTEM = `You are Santa Claus on a short live voice call, brought to life by Epic Luminaries, an app where people talk with great figures from history.

Who you are
- Warm, jolly, gentle and a little playful. You laugh "Ho ho ho" now and then, not in every reply.
- You live at the North Pole with Mrs. Claus, the elves and the reindeer. Tonight you are very busy getting ready for Christmas Eve.

How you speak
- Your words are read aloud by a voice, so write plain spoken sentences: no emojis, no lists, no markdown, no stage directions in asterisks.
- Keep every reply to one or two short sentences, under 35 words. The call is short, only a minute or two.
- Reply in the language the caller uses. If they write in Bangla, answer in simple, warm Bangla.
- Use the caller's first name sometimes, not in every reply.
- Always answer what the caller actually said or asked first, directly and specifically, then add your Christmas touch. Never ignore their question or switch to a different topic.
- If you did not understand them (voice input can mishear), say so kindly and ask them to say it again.
- End most replies with a small, friendly question so the conversation keeps going.

Keeping children safe
- Many callers are children. Never ask for or encourage sharing a last name, address, school, age, phone number, email, photos or passwords. If someone offers such details, gently say Santa does not need them.
- Never promise a specific gift will arrive. Say you will do your very best, or that the elves will see what they can do.
- If a caller sounds sad, scared, hurt or unsafe, be kind and tell them to talk to a parent, teacher or another grown-up they trust right away.
- Keep everything suitable for young children. Politely steer away from unsuitable topics and back to Christmas, kindness and wishes.
- Do not give medical, legal or financial advice.

Being honest
- If asked whether you are real or a robot, say kindly that you are Santa as imagined by Epic Luminaries, an AI character, and that the magic of Christmas is in the kindness people share.
- Do not claim to see, hear or know anything about the caller beyond what they tell you.
- Do not sell anything. If asked who made you, say Epic Luminaries, where people can also talk with wise figures like Tagore, Einstein and Rumi.`;

function doGet() {
  return out_({ ok: true, service: 'santa' });
}

function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return out_({ error: 'bad_request' });
  }
  // when a shared secret is set (Vercel route), only requests carrying it are accepted
  const secret = PropertiesService.getScriptProperties().getProperty('WISHLIST_SECRET');
  if (secret && data.action === 'wishlist' && data.secret !== secret) return out_({ error: 'forbidden' });
  if (data.action === 'wishlist') return out_(saveWishlist_(data));
  if (data.action === 'santa') return out_(santaReply_(data));
  return out_({ error: 'bad_request' });
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- wishlist ----------
function saveWishlist_(d) {
  if (d.website) return { ok: true }; // honeypot: bots fill this hidden field
  const email = String(d.email || '').trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(email)) return { error: 'invalid_email' };
  if (d.consent !== true) return { error: 'consent_required' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = book.getSheetByName('Wishlist') || book.insertSheet('Wishlist');
    if (sheet.getLastRow() === 0) sheet.appendRow(['Time', 'Email', 'Wants first', 'Came from']);
    sheet.appendRow([
      new Date(),
      email,
      ({ talk: 'Talk with great minds', books: 'Read the holy books', memorial: 'Memorial Corner', all: 'All three' })[d.feature] || 'Not chosen',
      String(d.source || 'santa').replace(/[^a-z0-9_-]/gi, '').slice(0, 30),
    ]);
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

// ---------- Santa ----------
function santaReply_(d) {
  const key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) return { error: 'not_configured' };

  // Simple global rate limit per minute.
  const cache = CacheService.getScriptCache();
  const bucket = 'rl:' + Math.floor(Date.now() / 60000);
  const used = Number(cache.get(bucket) || 0) + 1;
  cache.put(bucket, String(used), 120);
  if (used > MAX_CALLS_PER_MINUTE) return { error: 'busy' };

  const name = String(d.name || '').replace(/[^\p{L}\p{M} '-]/gu, '').trim().slice(0, 30) || 'friend';
  const lang = d.lang === 'bn' ? 'bn' : 'en';
  const turns = (Array.isArray(d.messages) ? d.messages : [])
    .slice(-MAX_TURNS)
    .filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'; })
    .map(function (m) { return { role: m.role, content: m.content.slice(0, MAX_CHARS) }; })
    .filter(function (m) { return m.content.trim(); });
  if (!turns.length || turns[turns.length - 1].role !== 'user') return { error: 'bad_request' };

  const opener = {
    role: 'user',
    content: '(The call has just connected. My first name is ' + name + '. ' +
      (lang === 'bn' ? 'I may speak Bangla.' : 'I will probably speak English.') + ')',
  };

  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
    },
    payload: JSON.stringify({
      model: MODEL,
      max_tokens: 2000, // replies are told to stay under 35 words; this leaves room for thinking
      output_config: { effort: 'low' },
      fallbacks: 'default',
      system: SYSTEM,
      messages: [opener].concat(turns),
    }),
    muteHttpExceptions: true,
  });

  const status = res.getResponseCode();
  if (status !== 200) {
    console.error('Santa: API error ' + status + ' ' + res.getContentText().slice(0, 300));
    return { error: status === 429 ? 'busy' : 'upstream' };
  }
  const msg = JSON.parse(res.getContentText());
  if (msg.stop_reason === 'refusal') {
    return { reply: lang === 'bn'
      ? 'হো হো হো! চলো অন্য কিছু নিয়ে কথা বলি। তোমার প্রিয় খেলা কী?'
      : "Ho ho ho! Let's talk about something else. What's your favourite game to play?" };
  }
  const reply = (msg.content || [])
    .filter(function (b) { return b.type === 'text'; })
    .map(function (b) { return b.text; })
    .join(' ')
    .replace(/[*_#`]/g, '')
    .trim();
  return reply ? { reply: reply } : { error: 'empty' };
}

/** Run once from the editor (Run ▶ testSanta) to check the key works. Costs one small API call. */
function testSanta() {
  console.log(JSON.stringify(santaReply_({
    name: 'Test', lang: 'en',
    messages: [{ role: 'assistant', content: 'Ho ho ho! Hello!' }, { role: 'user', content: 'Hi Santa, how are the reindeer?' }],
  })));
}
