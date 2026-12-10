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
var CAMINHO = /^(players|tasks|duels|seasons|goals)\/[A-Za-z0-9_.~:@+-]{1,80}$/;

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

  if (b.op === 'photo' || b.op === 'photoDel') {
    if (!autenticado) return { ok: false, code: 'forbidden', msg: 'Entre na disputa antes' };
    return b.op === 'photo' ? foto_(b, pid) : apagarFoto_(b, pid);
  }

  var p = String(b.p || '');
  if (!CAMINHO.test(p)) return { ok: false, code: 'forbidden', msg: 'Caminho inválido' };
  var ehJogador = p.indexOf('players/') === 0;
  if (ehJogador && p !== 'players/' + pid) return { ok: false, code: 'forbidden', msg: 'Só dá para mudar os próprios dados' };
  if (ehJogador && eu && !autenticado) return { ok: false, code: 'forbidden', msg: 'Chave de acesso errada' };
  if (!ehJogador && !autenticado) return { ok: false, code: 'forbidden', msg: 'Entre na disputa antes' };

  var atual = linhas.filter(function (r) { return r.p === p })[0];
  var ts = proximoTs_(), json;
  if (b.op === 'delete') json = '';
  else if (b.op === 'set') {
    var obj = JSON.parse(b.d);
    if (ehJogador && !(obj && typeof obj.nick === 'string' && obj.nick.trim())) return { ok: false, code: 'bad', msg: 'Jogador sem apelido' };
    json = String(b.d);
  }
  else if (b.op === 'update') {
    if (!atual || !atual.d) return { ok: false, code: 'bad', msg: 'Documento não existe' };
    json = JSON.stringify(mesclar_(JSON.parse(atual.d), JSON.parse(b.d)));
  } else return { ok: false, code: 'bad', msg: 'Operação desconhecida' };
  if (json.length > 400000) return { ok: false, code: 'bad', msg: 'Dados grandes demais' };

  var row = atual ? atual.row : s.getLastRow() + 1;
  var chave = ehJogador ? tok : '';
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
