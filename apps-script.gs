/**
 * Farm de Aura · servidor na planilha do Google
 *
 * Como usar (passo a passo completo no README):
 * 1. Crie uma planilha nova no Google Sheets.
 * 2. Extensões > Apps Script. Apague o que tiver e cole este arquivo inteiro.
 * 3. Implantar > Nova implantação > tipo "App da Web".
 *    Executar como: Eu. Quem pode acessar: Qualquer pessoa.
 * 4. Autorize, copie a URL que termina em /exec e cole em config.js.
 *
 * 5. Depois, rode a função instalar() uma vez (botão Executar). Ela liga o lembrete das 21h,
 *    o backup semanal e cria a sua chave de administrador (aparece no registro de execução).
 *
 * A aba "dados" guarda tudo. Não edite à mão a coluna E (chaves de acesso).
 */

// Se o script não foi criado por Extensões > Apps Script dentro da planilha, cole aqui o ID dela (o trecho da URL entre /d/ e /edit).
var PLANILHA_ID = '';
var ABA = 'dados';
var PEDACO = 45000;                 // limite de texto por célula fica em 50 mil
var PASTA_FOTOS = 'Farm de Aura - fotos';
var TAREFAS_INICIAIS = [
  ['missa', 'Ir à missa', 50, 'semanal', 'igreja'],
  ['cama', 'Arrumar a cama', 10, 'diaria', 'cama'],
  ['treino', 'Fazer atividade física', 25, 'diaria', 'treino'],
  ['terco', 'Rezar o terço', 20, 'diaria', 'terco'],
  ['biblia', 'Ler um capítulo da Bíblia', 15, 'diaria', 'biblia'],
  ['agua', 'Beber 2 litros de água', 10, 'diaria', 'agua'],
  ['sono', 'Dormir antes da meia-noite', 10, 'diaria', 'sono'],
  ['caridade', 'Ajudar alguém sem ninguém pedir', 30, 'semanal', 'coracao'],
  ['confissao', 'Confissão', 80, 'mensal', 'coracao']
];
var PASTA_BACKUP = 'Farm de Aura - backups';
var BACKUPS_GUARDADOS = 8;
var CAMINHO = /^(players|tasks|duels|seasons|goals|comments|adj|voids|years)\/[A-Za-z0-9_.~:@+-]{1,80}$/;

function aba_() {
  var ss = PLANILHA_ID ? SpreadsheetApp.openById(PLANILHA_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var s = ss.getSheetByName(ABA);
  if (!s) {
    s = ss.insertSheet(ABA);
    s.getRange(1, 1, 1, 5).setValues([['caminho', 'json', 'ts', 'dono', 'chave']]);
    s.getRange('A:Z').setNumberFormat('@');
    s.setFrozenRows(1);
    var ts = proximoTs_();
    TAREFAS_INICIAIS.forEach(function (t, i) {
      s.getRange(i + 2, 1, 1, 5).setValues([['tasks/' + t[0], JSON.stringify({ title: t[1], aura: t[2], freq: t[3], ic: t[4], by: '', t: ts }), String(ts), '', '']]);
    });
  }
  return s;
}

function saida_(obj, cb) {
  var txt = JSON.stringify(obj);
  if (cb && /^[A-Za-z_$][\w$]*$/.test(cb)) return ContentService.createTextOutput(cb + '(' + txt + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(txt).setMimeType(ContentService.MimeType.JSON);
}

function lerLinhas_() {
  var s = aba_(), n = s.getLastRow(), larg = Math.max(5, s.getLastColumn());
  if (n < 2) return [];
  var v = s.getRange(2, 1, n - 1, larg).getValues(), out = [];
  for (var i = 0; i < v.length; i++) {
    var json = String(v[i][1] || '');
    for (var c = 5; c < larg; c++) { if (v[i][c] === '' || v[i][c] == null) break; json += String(v[i][c]) }
    out.push({ row: i + 2, p: String(v[i][0]), d: json, ts: Number(v[i][2]) || 0, dono: String(v[i][3] || ''), chave: String(v[i][4] || '') });
  }
  return out;
}

function proximoTs_() {
  var pr = PropertiesService.getScriptProperties();
  var ts = Math.max(Date.now(), (Number(pr.getProperty('ultimoTs')) || 0) + 1);
  pr.setProperty('ultimoTs', String(ts));
  return ts;
}

function gravar_(s, row, p, json, ts, dono, chave) {
  var partes = json ? json.match(new RegExp('[\\s\\S]{1,' + PEDACO + '}', 'g')) : [''];
  s.getRange(row, 1, 1, 5).setValues([[p, partes[0], String(ts), dono, chave]]);
  var larg = s.getLastColumn();
  if (larg > 5) s.getRange(row, 6, 1, larg - 5).clearContent();
  if (partes.length > 1) {
    s.getRange(row, 6, 1, partes.length - 1).setNumberFormat('@').setValues([partes.slice(1)]);
  }
}

function mesclar_(a, b) {
  var o = {}, k;
  for (k in a) o[k] = a[k];
  for (k in b) {
    var x = b[k];
    o[k] = (x && typeof x === 'object' && !Array.isArray(x) && a && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) ? mesclar_(a[k], x) : x;
  }
  return o;
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.op === 'pushKey') return saida_({ ok: true, key: PropertiesService.getScriptProperties().getProperty('vapidPub') || '' }, p.callback);
  if ((p.op || 'pull') !== 'pull') return saida_({ ok: false, code: 'bad' }, p.callback);
  var since = Number(p.since) || 0, max = since, rows = [];
  lerLinhas_().forEach(function (r) {
    if (r.ts > since) rows.push({ p: r.p, d: r.d, ts: r.ts });
    if (r.ts > max) max = r.ts;
  });
  return saida_({ ok: true, rows: rows, now: max }, p.callback);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return saida_(tratar_(b));
  } catch (err) {
    return saida_({ ok: false, code: 'erro', msg: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function tratar_(b) {
  var pid = String(b.pid || ''), tok = String(b.tok || '');
  if (!/^p[a-z0-9]{6,20}$/.test(pid) || !/^[a-z0-9]{16,40}$/.test(tok)) return { ok: false, code: 'forbidden', msg: 'Acesso inválido' };
  var s = aba_(), linhas = lerLinhas_();
  var eu = linhas.filter(function (r) { return r.p === 'players/' + pid })[0];
  var autenticado = !!(eu && eu.chave === tok);
  var chaveAdm = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY') || '';
  var admin = !!(chaveAdm && b.adm && String(b.adm) === chaveAdm);
  if (b.op === 'adminCheck') return { ok: true, admin: admin };
  if (b.op === 'pushSub' || b.op === 'pushDel') {
    if (!autenticado) return { ok: false, code: 'forbidden', msg: 'Entre na disputa antes' };
    return pushSalvar_(pid, b);
  }

  if (b.op === 'photo' || b.op === 'photoDel') {
    if (!autenticado) return { ok: false, code: 'forbidden', msg: 'Entre na disputa antes' };
    return b.op === 'photo' ? foto_(b, pid) : apagarFoto_(b, pid);
  }

  var p = String(b.p || '');
  if (!CAMINHO.test(p)) return { ok: false, code: 'forbidden', msg: 'Caminho inválido' };
  var col = p.split('/')[0], ehJogador = col === 'players';
  if (admin && (b.op === 'delete' || col === 'adj' || col === 'voids' || col === 'tasks' || col === 'comments')) {
    // administrador pode corrigir qualquer coisa dessas coleções e remover jogadores
  } else {
    if ((col === 'adj' || col === 'voids')) return { ok: false, code: 'forbidden', msg: 'Só o administrador' };
    if (ehJogador && p !== 'players/' + pid) return { ok: false, code: 'forbidden', msg: 'Só dá para mudar os próprios dados' };
    if (col === 'comments' && p !== 'comments/' + pid) return { ok: false, code: 'forbidden', msg: 'Só dá para mudar os próprios comentários' };
    if (ehJogador && eu && !autenticado) return { ok: false, code: 'forbidden', msg: 'Chave de acesso errada' };
    if (!ehJogador && !autenticado) return { ok: false, code: 'forbidden', msg: 'Entre na disputa antes' };
  }

  var atual = linhas.filter(function (r) { return r.p === p })[0];
  var ts = proximoTs_(), json;
  if (b.op === 'delete') json = '';
  else if (b.op === 'set') {
    var obj = JSON.parse(b.d);
    if (ehJogador && !admin && !(obj && typeof obj.nick === 'string' && obj.nick.trim())) return { ok: false, code: 'bad', msg: 'Jogador sem apelido' };
    json = String(b.d);
  }
  else if (b.op === 'update') {
    if (!atual || !atual.d) return { ok: false, code: 'bad', msg: 'Documento não existe' };
    json = JSON.stringify(mesclar_(JSON.parse(atual.d), JSON.parse(b.d)));
  } else return { ok: false, code: 'bad', msg: 'Operação desconhecida' };
  if (json.length > 400000) return { ok: false, code: 'bad', msg: 'Dados grandes demais' };

  var row = atual ? atual.row : s.getLastRow() + 1;
  var chave = ehJogador ? (atual && atual.chave ? atual.chave : tok) : '';
  var dono = atual ? atual.dono : pid;
  gravar_(s, row, p, json, ts, dono, chave);
  return { ok: true, ts: ts };
}

function pasta_() {
  var pr = PropertiesService.getScriptProperties(), id = pr.getProperty('pastaFotos');
  if (id) { try { return DriveApp.getFolderById(id) } catch (e) {} }
  var f = DriveApp.createFolder(PASTA_FOTOS);
  pr.setProperty('pastaFotos', f.getId());
  return f;
}

function foto_(b, pid) {
  var bytes = Utilities.base64Decode(String(b.b64 || ''));
  if (!bytes.length || bytes.length > 3 * 1024 * 1024) return { ok: false, code: 'bad', msg: 'Foto inválida ou grande demais' };
  var arq = pasta_().createFile(Utilities.newBlob(bytes, 'image/jpeg', 'aura-' + pid + '-' + Date.now() + '.jpg'));
  arq.setDescription(pid);
  arq.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, id: arq.getId() };
}

function apagarFoto_(b, pid) {
  try {
    var arq = DriveApp.getFileById(String(b.id || ''));
    if (arq.getDescription() !== pid) return { ok: false, code: 'forbidden', msg: 'A foto não é sua' };
    arq.setTrashed(true);
  } catch (e) {}
  return { ok: true };
}

/** Rode uma vez pelo editor (botão Executar) para autorizar Planilha e Drive antes de implantar. */
function autorizar() {
  aba_();
  pasta_();
  Logger.log('Tudo certo. Agora vá em Implantar > Nova implantação.');
}

// ---------- lembrete das 21h ----------
function abaPush_() {
  var ss = PLANILHA_ID ? SpreadsheetApp.openById(PLANILHA_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var s = ss.getSheetByName('push');
  if (!s) { s = ss.insertSheet('push'); s.getRange(1, 1, 1, 3).setValues([['jogador', 'endereco', 'ts']]); s.getRange('A:C').setNumberFormat('@'); s.setFrozenRows(1) }
  return s;
}
function pushSalvar_(pid, b) {
  var ep = String(b.endpoint || '');
  if (b.op === 'pushSub' && !/^https:\/\/[A-Za-z0-9.-]+\/\S{10,700}$/.test(ep)) return { ok: false, code: 'bad', msg: 'Endereço inválido' };
  var s = abaPush_(), n = s.getLastRow(), v = n > 1 ? s.getRange(2, 1, n - 1, 2).getValues() : [];
  for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]) === pid && (b.op === 'pushDel' || String(v[i][1]) === ep)) s.deleteRow(i + 2);
  if (b.op === 'pushSub') s.appendRow([pid, ep, String(Date.now())]);
  return { ok: true };
}
/** Roda todo dia às 21h (gatilho criado por instalar). Avisa quem ainda não marcou nada hoje. */
function lembrete() {
  var pr = PropertiesService.getScriptProperties(), priv = pr.getProperty('vapidPriv'), pub = pr.getProperty('vapidPub');
  if (!priv || !pub) return;
  var hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'), marcou = {};
  lerLinhas_().forEach(function (r) {
    if (r.p.indexOf('players/') !== 0 || !r.d) return;
    try {
      var done = JSON.parse(r.d).done || {};
      for (var k in done) if (k.indexOf('bonus~') !== 0 && done[k] && Utilities.formatDate(new Date(Number(done[k].t) || 0), 'America/Sao_Paulo', 'yyyy-MM-dd') === hoje) { marcou[r.p.slice(8)] = 1; break }
    } catch (e) {}
  });
  var s = abaPush_(), n = s.getLastRow(); if (n < 2) return;
  var v = s.getRange(2, 1, n - 1, 2).getValues(), apagar = [];
  v.forEach(function (x, i) {
    var pid = String(x[0]), ep = String(x[1]);
    if (marcou[pid]) return;
    try {
      var res = UrlFetchApp.fetch(ep, { method: 'post', payload: '', muteHttpExceptions: true, headers: { TTL: '7200', Urgency: 'normal', Authorization: 'vapid t=' + vapidJwt_(ep, priv) + ', k=' + pub } });
      var c = res.getResponseCode(); if (c === 404 || c === 410) apagar.push(i + 2);
    } catch (e) {}
  });
  apagar.reverse().forEach(function (r) { s.deleteRow(r) });
}

// ---------- backup semanal ----------
function backup() {
  var ss = PLANILHA_ID ? SpreadsheetApp.openById(PLANILHA_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var pr = PropertiesService.getScriptProperties(), id = pr.getProperty('pastaBackup'), pasta = null;
  if (id) { try { pasta = DriveApp.getFolderById(id) } catch (e) {} }
  if (!pasta) { pasta = DriveApp.createFolder(PASTA_BACKUP); pr.setProperty('pastaBackup', pasta.getId()) }
  DriveApp.getFileById(ss.getId()).makeCopy('Farm de Aura - backup ' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'), pasta);
  var it = pasta.getFiles(), arqs = [];
  while (it.hasNext()) arqs.push(it.next());
  arqs.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated() });
  arqs.slice(BACKUPS_GUARDADOS).forEach(function (f) { f.setTrashed(true) });
}

/** Rode uma vez pelo editor. Pode rodar de novo sem problema: não duplica nada. */
function instalar() {
  aba_(); pasta_(); abaPush_();
  var pr = PropertiesService.getScriptProperties();
  if (!pr.getProperty('ADMIN_KEY')) pr.setProperty('ADMIN_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 16));
  if (!pr.getProperty('vapidPriv')) { var k = vapidGerar_(); pr.setProperty('vapidPriv', k.priv); pr.setProperty('vapidPub', k.pub) }
  ScriptApp.getProjectTriggers().forEach(function (t) { var f = t.getHandlerFunction(); if (f === 'lembrete' || f === 'backup') ScriptApp.deleteTrigger(t) });
  ScriptApp.newTrigger('lembrete').timeBased().everyDays(1).atHour(21).nearMinute(0).inTimezone('America/Sao_Paulo').create();
  ScriptApp.newTrigger('backup').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(4).inTimezone('America/Sao_Paulo').create();
  backup();
  Logger.log('Pronto! Sua chave de administrador é: ' + pr.getProperty('ADMIN_KEY') + '  (guarde e não mande no grupo)');
}

// ---------- Web Push (VAPID, ES256 em P-256 com BigInt) ----------
var EC_P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
var EC_N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
var EC_A = EC_P - BigInt(3);
var EC_G = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
function ecMod_(a, m) { var r = a % m; return r < BigInt(0) ? r + m : r }
function ecInv_(a, m) { var t = BigInt(0), nt = BigInt(1), r = m, nr = ecMod_(a, m); while (nr !== BigInt(0)) { var q = r / nr, x = t - q * nt; t = nt; nt = x; x = r - q * nr; r = nr; nr = x } return ecMod_(t, m) }
function ecAdd_(P, Q) {
  if (!P) return Q; if (!Q) return P;
  var l;
  if (P[0] === Q[0]) {
    if (ecMod_(P[1] + Q[1], EC_P) === BigInt(0)) return null;
    l = ecMod_((BigInt(3) * P[0] * P[0] + EC_A) * ecInv_(BigInt(2) * P[1], EC_P), EC_P);
  } else l = ecMod_((Q[1] - P[1]) * ecInv_(Q[0] - P[0], EC_P), EC_P);
  var x = ecMod_(l * l - P[0] - Q[0], EC_P);
  return [x, ecMod_(l * (P[0] - x) - P[1], EC_P)];
}
function ecMul_(k, P) { var R = null, A = P; while (k > BigInt(0)) { if (k & BigInt(1)) R = ecAdd_(R, A); A = ecAdd_(A, A); k >>= BigInt(1) } return R }
function bytesToBig_(b) { var h = '0x'; for (var i = 0; i < b.length; i++) h += ('0' + (b[i] & 255).toString(16)).slice(-2); return BigInt(h === '0x' ? '0' : h) }
function bigToBytes_(n) { var h = n.toString(16); while (h.length < 64) h = '0' + h; var o = []; for (var i = 0; i < 64; i += 2) { var v = parseInt(h.substr(i, 2), 16); o.push(v > 127 ? v - 256 : v) } return o }
function b64u_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '') }
function b64uStr_(s) { return Utilities.base64EncodeWebSafe(s, Utilities.Charset.UTF_8).replace(/=+$/, '') }
function sha256_(bytes) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes) }
function hmac_(key, bytes) { return Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, bytes, key) }
function vapidGerar_() {
  var seed = []; for (var i = 0; i < 8; i++) seed = seed.concat(Utilities.newBlob(Utilities.getUuid() + Math.random() + Date.now()).getBytes());
  var d = ecMod_(bytesToBig_(sha256_(seed)), EC_N - BigInt(1)) + BigInt(1);
  var Q = ecMul_(d, EC_G);
  return { priv: b64u_(bigToBytes_(d)), pub: b64u_([4].concat(bigToBytes_(Q[0]), bigToBytes_(Q[1]))) };
}
function es256_(dB64, dataStr) {
  var d = bytesToBig_(Utilities.base64DecodeWebSafe(dB64 + '==='.slice((dB64.length + 3) % 4)));
  var data = Utilities.newBlob(dataStr).getBytes(), hb = sha256_(data), e = bytesToBig_(hb), dk = bigToBytes_(d);
  for (var c = 0; c < 50; c++) {
    var k = ecMod_(bytesToBig_(hmac_(dk.concat(hb, [c]), hb)), EC_N);
    if (k === BigInt(0)) continue;
    var R = ecMul_(k, EC_G), r = ecMod_(R[0], EC_N);
    if (r === BigInt(0)) continue;
    var s = ecMod_(ecInv_(k, EC_N) * (e + r * d), EC_N);
    if (s === BigInt(0)) continue;
    return b64u_(bigToBytes_(r).concat(bigToBytes_(s)));
  }
  throw new Error('assinatura falhou');
}
function vapidJwt_(endpoint, priv) {
  var aud = endpoint.match(/^https:\/\/[^\/]+/)[0];
  var head = b64uStr_(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  var body = b64uStr_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:' + (Session.getEffectiveUser().getEmail() || 'farm@example.com') }));
  return head + '.' + body + '.' + es256_(priv, head + '.' + body);
}
