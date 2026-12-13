import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const configured = /^https:\/\/[\w.-]+\.supabase\.co$/.test(SUPABASE_URL) && SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.startsWith('PASTE_');
const supabase = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
const $ = (id) => document.getElementById(id);
$('year').textContent = new Date().getFullYear();
if (!configured) $('setup-warning').classList.remove('hidden');

function notify(message, error = false) {
  const el = $('notice'); el.textContent = message;
  el.className = `rounded-lg p-3 text-sm ${error ? 'bg-red-50 text-red-800' : 'bg-blue-50 text-blue-800'}`;
  el.classList.remove('hidden');
}
function requireBackend() { if (!supabase) { notify('Backend configure nahi hai. Setup guide follow karein.', true); return false; } return true; }
function tokenFor(id) { return `TKN-${id.replaceAll('-', '').toUpperCase()}`; }
function idForToken(token) {
  const normalized = token.trim().toUpperCase();
  if (!/^TKN-[A-F0-9]{32}$/.test(normalized)) return null;
  const hex = normalized.slice(4).toLowerCase();
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20,32)}`;
}

document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
  ['customer','track','admin'].forEach(name => $(`view-${name}`).classList.toggle('hidden', name !== button.dataset.view));
}));

$('request-form').addEventListener('submit', async (event) => {
  event.preventDefault(); if (!requireBackend()) return;
  const files = [...$('files').files];
  if (!files.length || files.length > 5) return notify('1 से 5 दस्तावेज़ चुनें।', true);
  const allowed = new Set(['image/jpeg','image/png','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
  if (files.some(file => !allowed.has(file.type) || file.size > 2.5 * 1024 * 1024)) return notify('फाइल का प्रकार या आकार सीमा से बाहर है।', true);
  const button = $('submit'); button.disabled = true; button.textContent = 'जमा हो रहा है…';
  const id = crypto.randomUUID(); let requestInserted = false;
  try {
    const { error: insertError } = await supabase.from('requests').insert({
      id, name: $('name').value.trim(), mobile: $('mobile').value.trim(), email: $('email').value.trim() || null,
      service: $('service').value, note: $('note').value.trim() || null, urgent: false
    });
    if (insertError) throw insertError;
    requestInserted = true;
    for (const file of files) {
      const safeName = file.name.replace(/[^\w.-]/g, '_').slice(-100) || 'document';
      const path = `${id}/${crypto.randomUUID()}-${safeName}`;
      const { error } = await supabase.storage.from('customer-documents').upload(path, file, { upsert: false, contentType: file.type });
      if (error) throw error;
    }
    $('submit-result').replaceChildren();
    const label = document.createElement('span'); label.textContent = `आवेदन और दस्तावेज़ जमा हो गए। आपका Token ID: ${tokenFor(id)} — इसे सुरक्षित रखें।`;
    $('submit-result').append(label); $('submit-result').classList.remove('hidden'); $('request-form').reset();
  } catch (error) {
    console.error(error);
    if (requestInserted) {
      $('submit-result').replaceChildren();
      const label = document.createElement('span'); label.textContent = `आवेदन दर्ज हुआ, लेकिन एक या अधिक फाइलें अपलोड नहीं हुईं। Token ID: ${tokenFor(id)}. इस ID के साथ ऑपरेटर से संपर्क करें। विवरण: ${error.message || 'अपलोड त्रुटि'}`;
      $('submit-result').append(label); $('submit-result').className = 'mt-4 rounded-lg bg-amber-50 p-4 text-amber-950'; $('submit-result').classList.remove('hidden');
    } else notify(`आवेदन जमा नहीं हो पाया: ${error.message || 'कृपया पुनः प्रयास करें।'}`, true);
  } finally { button.disabled = false; button.textContent = 'आवेदन जमा करें'; }
});

$('track-form').addEventListener('submit', async (event) => {
  event.preventDefault(); if (!requireBackend()) return;
  const id = idForToken($('track-token').value);
  if (!id) return notify('Token ID सही format में दर्ज करें।', true);
  const { data, error } = await supabase.rpc('lookup_request_status', { p_id: id, p_mobile: $('track-mobile').value.trim() });
  if (error) return notify(`स्टेटस नहीं मिला: ${error.message}`, true);
  const box = $('track-result'); box.className = 'mt-4 rounded-lg bg-slate-50 p-4'; box.textContent = data?.length ? `वर्तमान स्थिति: ${data[0].status} · जमा: ${new Date(data[0].created_at).toLocaleString('hi-IN')}` : 'रिकॉर्ड नहीं मिला; Token और आवेदन वाला मोबाइल नंबर जांचें।';
});

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault(); if (!requireBackend()) return;
  const { error } = await supabase.auth.signInWithPassword({ email: $('admin-email').value, password: $('admin-password').value });
  if (error) return notify(`लॉगिन विफल: ${error.message}`, true);
  $('admin-login').classList.add('hidden'); $('admin-panel').classList.remove('hidden'); await loadRequests();
});
$('logout').addEventListener('click', async () => { await supabase.auth.signOut(); $('admin-panel').classList.add('hidden'); $('admin-login').classList.remove('hidden'); });

async function loadRequests() {
  const { data, error } = await supabase.from('requests').select('id,name,mobile,email,service,note,status,urgent,created_at').order('created_at', { ascending: false }).limit(100);
  if (error) { $('admin-error').textContent = `आवेदन नहीं लोड हुए: ${error.message}`; $('admin-error').classList.remove('hidden'); return; }
  $('admin-error').classList.add('hidden'); const root = $('requests'); root.replaceChildren();
  for (const req of data || []) {
    const card = document.createElement('article'); card.className = 'rounded-xl border p-4';
    const heading = document.createElement('h3'); heading.className = 'font-bold'; heading.textContent = `${tokenFor(req.id)} · ${req.name} · ${req.mobile}`;
    const details = document.createElement('p'); details.className = 'mt-1 text-sm text-slate-600'; details.textContent = `${req.service} · ${new Date(req.created_at).toLocaleString('hi-IN')}${req.note ? ` · ${req.note}` : ''}`;
    const status = document.createElement('select'); status.className = 'mt-3 rounded-lg border p-2';
    ['Pending','In Progress','Completed'].forEach(value => { const option = document.createElement('option'); option.value = value; option.textContent = value; option.selected = req.status === value; status.append(option); });
    status.addEventListener('change', async () => { const { error } = await supabase.from('requests').update({ status: status.value }).eq('id', req.id); if (error) notify(`स्टेटस अपडेट नहीं हुआ: ${error.message}`, true); });
    const docs = document.createElement('button'); docs.type = 'button'; docs.className = 'ml-2 mt-3 rounded-lg bg-blue-700 px-3 py-2 text-sm text-white'; docs.textContent = 'दस्तावेज़ देखें'; docs.addEventListener('click', () => showDocuments(req.id, card));
    card.append(heading, details, status, docs); root.append(card);
  }
}
async function showDocuments(id, container) {
  const { data, error } = await supabase.storage.from('customer-documents').list(id);
  if (error) return notify(`दस्तावेज़ नहीं खुले: ${error.message}`, true);
  const old = container.querySelector('.doc-links'); if (old) old.remove();
  const links = document.createElement('div'); links.className = 'doc-links mt-3 space-y-2';
  for (const file of data || []) {
    const path = `${id}/${file.name}`;
    const { data: signed, error: signedError } = await supabase.storage.from('customer-documents').createSignedUrl(path, 60);
    if (signedError) continue;
    const link = document.createElement('a'); link.href = signed.signedUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.className = 'mr-3 text-sm text-blue-700 underline'; link.textContent = `फाइल खोलें: ${file.name}`; links.append(link);
  }
  container.append(links);
}
